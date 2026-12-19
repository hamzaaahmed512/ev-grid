#!/usr/bin/env bash
set -euo pipefail

# Native Render build script for EV Grid hybrid backend (Python/FastAPI + C# DSA Engine)
# NO Docker, NO second Render service.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="${SCRIPT_DIR}"
DSA_DIR="${BACKEND_DIR}/dsa-engine"
BIN_DIR="${BACKEND_DIR}/bin"
PUBLISH_TMP="${DSA_DIR}/bin/publish"
TARGET_BIN="${BIN_DIR}/dsa-engine"

echo "==> EV Grid Backend Native Build starting in ${BACKEND_DIR}"
echo "==> Host OS: $(uname -s) | Arch: $(uname -m)"

# 1. Determine Linux RID
ARCH="$(uname -m)"
case "${ARCH}" in
  x86_64|amd64)
    RID="linux-x64"
    ;;
  aarch64|arm64)
    RID="linux-arm64"
    ;;
  *)
    echo "ERROR: Unsupported Linux architecture '${ARCH}' for .NET publish." >&2
    exit 1
    ;;
esac
echo "==> Target .NET Runtime Identifier: ${RID}"

# 2. Verify or install .NET 10 SDK (user-local, no root/Docker required)
DOTNET_INSTALL_DIR="${HOME}/.dotnet"
export PATH="${DOTNET_INSTALL_DIR}:${DOTNET_INSTALL_DIR}/tools:${PATH}"
export DOTNET_ROOT="${DOTNET_INSTALL_DIR}"

if ! command -v dotnet >/dev/null 2>&1 || ! dotnet --list-sdks | grep -qE '^10\.'; then
  echo "==> Compatible .NET 10 SDK not found; installing via official dotnet-install.sh..."
  curl -fsSL https://dot.net/v1/dotnet-install.sh -o /tmp/dotnet-install.sh
  chmod +x /tmp/dotnet-install.sh
  /tmp/dotnet-install.sh --channel 10.0 --install-dir "${DOTNET_INSTALL_DIR}"
  rm -f /tmp/dotnet-install.sh
fi

echo "==> Using dotnet: $(command -v dotnet)"
dotnet --list-sdks

# 3. Check NativeAOT native toolchain prerequisites (clang/gcc + zlib headers)
HAS_AOT_COMPILER=0
if command -v clang >/dev/null 2>&1 || command -v gcc >/dev/null 2>&1; then
  if [ -f /usr/include/zlib.h ] || [ -f /usr/include/x86_64-linux-gnu/zlib.h ] || [ -f /usr/include/aarch64-linux-gnu/zlib.h ]; then
    HAS_AOT_COMPILER=1
  fi
fi

mkdir -p "${BIN_DIR}"
rm -rf "${PUBLISH_TMP}"

if [ "${HAS_AOT_COMPILER}" -eq 1 ]; then
  echo "==> NativeAOT toolchain detected; attempting NativeAOT publish for ${RID}..."
  if dotnet publish "${DSA_DIR}/DsaEngine.csproj" \
    -c Release \
    -r "${RID}" \
    -p:EnableAot=true \
    -p:PublishAot=true \
    -p:StripSymbols=true \
    -o "${PUBLISH_TMP}"; then
    echo "==> NativeAOT publish succeeded."
  else
    echo "==> NativeAOT publish failed; falling back to self-contained single-file publish..."
    rm -rf "${PUBLISH_TMP}"
    dotnet publish "${DSA_DIR}/DsaEngine.csproj" \
      -c Release \
      -r "${RID}" \
      --self-contained true \
      -p:PublishSingleFile=true \
      -p:PublishTrimmed=true \
      -o "${PUBLISH_TMP}"
  fi
else
  echo "==> NativeAOT native toolchain (clang/zlib headers) unavailable in native build image."
  echo "==> Falling back to self-contained single-file .NET publish for ${RID} (no .NET runtime required at runtime)."
  dotnet publish "${DSA_DIR}/DsaEngine.csproj" \
    -c Release \
    -r "${RID}" \
    --self-contained true \
    -p:PublishSingleFile=true \
    -p:PublishTrimmed=true \
    -o "${PUBLISH_TMP}"
fi

# 4. Copy compiled binary to predictable path inside backend/bin/
if [ ! -f "${PUBLISH_TMP}/DsaEngine" ]; then
  echo "ERROR: Expected compiled binary '${PUBLISH_TMP}/DsaEngine' was not produced." >&2
  exit 1
fi

cp "${PUBLISH_TMP}/DsaEngine" "${TARGET_BIN}"
chmod +x "${TARGET_BIN}"

# 5. Verify binary exists, is executable, and responds cleanly to health check
echo "==> Verifying compiled C# DSA engine binary at ${TARGET_BIN}..."
ls -lh "${TARGET_BIN}"
HEALTH_OUT="$(printf '{"operation":"health","request_id":"build-check"}\n' | "${TARGET_BIN}")"
echo "==> Engine health response: ${HEALTH_OUT}"
echo "${HEALTH_OUT}" | grep -q '"success":true'

# 6. Run C# DSA engine unit tests
echo "==> Running C# DSA engine unit tests..."
dotnet run --project "${DSA_DIR}/Tests/DsaEngine.Tests.csproj" -c Release

# 7. Install Python dependencies
echo "==> Installing Python dependencies from ${BACKEND_DIR}/requirements.txt..."
pip install --upgrade pip
pip install -r "${BACKEND_DIR}/requirements.txt"

echo "==> EV Grid Backend Native Build completed successfully."
