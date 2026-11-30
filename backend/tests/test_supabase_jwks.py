import time
import unittest
from unittest.mock import patch

from cryptography.hazmat.primitives.asymmetric import ec
from jose import jwk, jwt

from app.core.security import decode_supabase_token


class SupabaseJwksVerificationTests(unittest.TestCase):
    def _es256_token_and_jwk(self):
        private_key = ec.generate_private_key(ec.SECP256R1())
        signing_key = jwk.ECKey(private_key, algorithm="ES256")
        kid = "test-signing-key"
        claims = {
            "sub": "11111111-1111-1111-1111-111111111111",
            "email": "owner@example.com",
            "aud": "authenticated",
            "exp": int(time.time()) + 300,
        }
        token = jwt.encode(
            claims,
            signing_key,
            algorithm="ES256",
            headers={"kid": kid},
        )

        public_jwk = signing_key.to_dict()
        for private_field in ("d", "p", "q", "dp", "dq", "qi"):
            public_jwk.pop(private_field, None)
        public_jwk.update({"kid": kid, "alg": "ES256", "use": "sig"})
        return token, kid, public_jwk, claims

    def test_es256_token_verified_with_project_jwks(self):
        token, kid, public_jwk, claims = self._es256_token_and_jwk()

        with patch("app.core.security._load_jwks", return_value={kid: public_jwk}):
            decoded = decode_supabase_token(token)

        self.assertIsNotNone(decoded)
        self.assertEqual(decoded["sub"], claims["sub"])
        self.assertEqual(decoded["email"], claims["email"])

    def test_es256_token_with_invalid_signature_rejected(self):
        token, kid, public_jwk, _ = self._es256_token_and_jwk()
        tampered = token[:-4] + ("aaaa" if not token.endswith("aaaa") else "bbbb")

        with patch("app.core.security._load_jwks", return_value={kid: public_jwk}):
            self.assertIsNone(decode_supabase_token(tampered))

    def test_unknown_signing_key_rejected(self):
        token, _, _, _ = self._es256_token_and_jwk()

        with patch("app.core.security._load_jwks", return_value={}):
            self.assertIsNone(decode_supabase_token(token))


if __name__ == "__main__":
    unittest.main()
