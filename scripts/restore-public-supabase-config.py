"""Restore only public browser settings from the existing deployed frontend."""
import base64
import json
import re
from pathlib import Path
from urllib.parse import urljoin, urlparse
import requests

origin = 'https://ev-grid-eta.vercel.app'
response = requests.get(origin, timeout=30)
response.raise_for_status()
sources = re.findall(r'<script[^>]+src="([^"]+)"', response.text)
bundles = []
for source in sources:
    address = urljoin(origin, source)
    if urlparse(address).netloc != urlparse(origin).netloc or '/_next/' not in address:
        continue
    result = requests.get(address, timeout=30)
    result.raise_for_status()
    bundles.append(result.text)
text = '\n'.join(bundles)
urls = set(re.findall(r'https://[a-z0-9-]+\.supabase\.co', text))
credentials = []
for key in set(re.findall(r'eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+', text)):
    try:
        part = key.split('.')[1]
        payload = json.loads(base64.urlsafe_b64decode(part + '=' * (-len(part) % 4)))
        if payload.get('role') == 'anon' and f"https://{payload.get('ref')}.supabase.co" in urls:
            credentials.append((f"https://{payload['ref']}.supabase.co", key))
    except (ValueError, UnicodeError):
        continue
if len(credentials) != 1:
    raise SystemExit('A unique public Supabase configuration could not be recovered. No local settings changed.')
url, key = credentials[0]
# Validate the public key against its project without accessing user data.
check = requests.get(url + '/auth/v1/settings', headers={'apikey': key}, timeout=30)
check.raise_for_status()
if not check.json().get('external', {}).get('google'):
    raise SystemExit('The recovered project does not have Google authentication enabled. No local settings changed.')
path = Path('frontend/.env.local')
current = path.read_text(encoding='utf-8') if path.exists() else ''
for name, value in {'NEXT_PUBLIC_SUPABASE_URL': url, 'NEXT_PUBLIC_SUPABASE_ANON_KEY': key}.items():
    pattern = rf'(?m)^{name}=.*$'
    current = re.sub(pattern, lambda _: f'{name}={value}', current) if re.search(pattern, current) else current.rstrip() + f'\n{name}={value}\n'
path.write_text(current, encoding='utf-8')
print('Restored the verified public Supabase URL and anon key to frontend/.env.local.')
print('Google provider is enabled. No secret/service-role key was retrieved or printed.')
