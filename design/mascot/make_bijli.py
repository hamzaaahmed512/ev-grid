# Generates "Bijli", a compact electric micro-SUV mascot seen from the front three-quarter view, plus its sheet.
# Inspired by small Indian/Pakistani-market EV crossovers: boxy stance, LED bar, triangular lamp pods, black roof, cladding.
# Run: python make_bijli.py
DEEP, DARK, MINT, INK, GOLD, GLOW = '#005b57', '#00302d', '#ddf5ef', '#102a36', '#f5a524', '#2de0c8'
PAINT = {  # name: (front/hood light, side darker)
    'teal': ('#13a196', '#00736b'),
    'copper': ('#b8562c', '#86391a'),
    'pearl': ('#ffffff', '#d9e4e2'),
}
ROOF, CLAD, TYRE = '#1c262c', '#56636a', '#151d22'

def car(eyes, extra='', back='', paint='teal', uid='b'):
    light, side = PAINT[paint]
    edge = '#b3c6c3' if paint == 'pearl' else 'none'
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 240" role="img" aria-label="Bijli, the EV Grid car mascot">
  <defs>
    <linearGradient id="{uid}f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{light}"/><stop offset="1" stop-color="{side}"/></linearGradient>
    <linearGradient id="{uid}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{side}" stop-opacity=".92"/><stop offset="1" stop-color="{side}"/></linearGradient>
    <linearGradient id="{uid}g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4c6670"/><stop offset="1" stop-color="#18262d"/></linearGradient>
    <filter id="{uid}x" x="-20%" y="-200%" width="140%" height="500%"><feGaussianBlur stdDeviation="2.2"/></filter>
  </defs>
  <ellipse cx="180" cy="220" rx="150" ry="9" fill="{DARK}" opacity=".15"/>
  {back}
  <g transform="translate(166 0) scale(.8 1) translate(-166 0)">
  <!-- far-side wheel -->
  <ellipse cx="284" cy="192" rx="22" ry="25" fill="{TYRE}"/><ellipse cx="286" cy="192" rx="13" ry="16" fill="#3d4950"/>
  <!-- side of the body -->
  <path d="M166 116 L300 108 C309 108 313 114 313 122 L311 170 C311 177 306 181 299 181 L170 192 Z" fill="url(#{uid}s)" stroke="{edge}" stroke-width="1.5"/>
  <!-- grey cladding along the sill and arches -->
  <path d="M172 192 L300 181 C306 181 310 177 311 172 L311 162 L172 176 Z" fill="{CLAD}"/>
  <path d="M266 182 C266 158 300 156 302 180 Z" fill="{CLAD}"/>
  <!-- door shut lines, flush handle -->
  <path d="M236 112 L236 182" stroke="{DARK}" stroke-width="1.6" opacity=".35"/>
  <rect x="220" y="124" width="12" height="4" rx="2" fill="{DARK}" opacity=".45"/>
  <!-- glasshouse with black pillars and roof -->
  <path d="M168 116 L194 64 L296 58 L308 110 Z" fill="{ROOF}"/>
  <path d="M184 110 L202 72 L240 70 L240 106 Z" fill="url(#{uid}g)"/><path d="M248 105 L248 69 L288 66 L298 102 Z" fill="url(#{uid}g)"/>
  <path d="M196 60 L292 54 L298 58 L194 64 Z" fill="#2a363d"/>
  <path d="M206 54 L284 49" stroke="#3a474e" stroke-width="3" stroke-linecap="round"/>
  </g>
  <path d="M178 193 C178 164 218 160 222 189 Z" fill="{CLAD}"/>
  <!-- windscreen and bonnet (front plane) -->
  <path d="M70 102 L174 98 L194 64 L100 62 Z" fill="url(#{uid}g)"/>
  <path d="M70 102 L100 62 L194 64 L174 98" stroke="{ROOF}" stroke-width="5" fill="none" stroke-linejoin="round"/>
  <path d="M112 70 L96 94 M128 70 L116 88" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".25"/>
  <path d="M36 122 L168 116 L174 98 L70 102 Z" fill="{light}" stroke="{edge}" stroke-width="1.5"/>
  <!-- front face -->
  <path d="M36 122 L168 116 L172 190 L46 198 C39 198 34 194 34 187 Z" fill="url(#{uid}f)" stroke="{edge}" stroke-width="1.5"/>
  <!-- mirrors -->
  <path d="M176 104 L192 100 C196 100 197 108 192 110 L178 112 Z" fill="{ROOF}"/><path d="M64 104 L50 102 C45 102 44 110 49 111 L62 112 Z" fill="{ROOF}"/>
  <!-- full-width LED light bar -->
  <path d="M40 123 L166 117" stroke="{GLOW}" stroke-width="7" stroke-linecap="round" opacity=".55" filter="url(#{uid}x)"/>
  <path d="M40 123 L166 117" stroke="#f4fffd" stroke-width="3.2" stroke-linecap="round"/>
  <!-- triangular lamp pods = eyes -->
  <path d="M42 138 L76 136 L62 166 Z" fill="{ROOF}" stroke="{ROOF}" stroke-width="7" stroke-linejoin="round"/>
  <path d="M132 133 L166 131 L154 160 Z" fill="{ROOF}" stroke="{ROOF}" stroke-width="7" stroke-linejoin="round"/>
  {eyes}
  <!-- bolt badge -->
  <circle cx="104" cy="134" r="9" fill="{GOLD}"/><path d="M106 126.5 L99.5 135.5 H104 L101.5 141.5 L109 132 H104.5 Z" fill="#fff"/>
  <!-- slatted lower grille, shaped like a smile -->
  <path d="M58 170 L152 164 C150 177 130 191 104 191 C80 191 62 183 58 170 Z" fill="{ROOF}"/>
  {''.join(f'<path d="M{x} {170 - 6*(x-58)/94 + 3.5:.1f} V{190 - 21*((x-104)/48)**2 - 3.5:.1f}" stroke="#8d9aa1" stroke-width="2.4" stroke-linecap="round"/>' for x in range(66, 147, 8))}
  <!-- skid plate -->
  <path d="M40 190 L170 183 L171 192 L46 199 C42 199 40 196 40 194 Z" fill="{CLAD}"/>
  <!-- near wheels -->
  <ellipse cx="66" cy="204" rx="17" ry="22" fill="{TYRE}"/><ellipse cx="68" cy="204" rx="9" ry="13" fill="#3d4950"/>
  <ellipse cx="198" cy="198" rx="21" ry="27" fill="{TYRE}"/><ellipse cx="201" cy="198" rx="13" ry="18" fill="#3d4950"/>
  <ellipse cx="201" cy="198" rx="13" ry="18" fill="none" stroke="{GLOW}" stroke-width="2" opacity=".75"/><ellipse cx="202" cy="198" rx="4" ry="5.5" fill="{GLOW}" opacity=".9"/>
  {extra}
</svg>'''

def eyes(kind):
    if kind == 'open':
        return f'''<ellipse cx="58" cy="146" rx="8" ry="9" fill="#fff"/><circle cx="60" cy="147" r="4.3" fill="{INK}"/><circle cx="61.5" cy="145.2" r="1.5" fill="#fff"/>
  <ellipse cx="148" cy="141" rx="8" ry="9" fill="#fff"/><circle cx="150" cy="142" r="4.3" fill="{INK}"/><circle cx="151.5" cy="140.2" r="1.5" fill="#fff"/>'''
    d = (lambda x, y: f'M{x-8} {y+3} Q{x} {y-8} {x+8} {y+3}') if kind == 'happy' else (lambda x, y: f'M{x-8} {y} Q{x} {y+7} {x+8} {y}')
    return f'<path d="{d(58, 146)}" stroke="{GLOW}" stroke-width="3.5" fill="none" stroke-linecap="round"/><path d="{d(148, 141)}" stroke="{GLOW}" stroke-width="3.5" fill="none" stroke-linecap="round"/>'

battery = f'''<g transform="translate(196 6)"><rect x="0" y="2" width="56" height="26" rx="8" fill="#fff" stroke="{DEEP}" stroke-width="3.5"/><rect x="56" y="10" width="5" height="10" rx="2" fill="{DEEP}"/>
  <rect x="6" y="8" width="34" height="14" rx="3" fill="{GLOW}"/><text x="68" y="21" font-family="Manrope, Arial, sans-serif" font-size="12" font-weight="800" fill="{DEEP}">72%</text></g>'''
charger = f'''<rect x="300" y="96" width="16" height="110" rx="6" fill="{DEEP}"/><rect x="303.5" y="104" width="9" height="16" rx="3" fill="{GLOW}"/>
  <path d="M300 124 C290 124 286 130 272 130" stroke="{DARK}" stroke-width="4" fill="none" stroke-linecap="round"/>'''
check = f'''<g transform="translate(226 4)"><circle cx="18" cy="18" r="17" fill="{GOLD}"/><path d="M10 18 L16 24 L27 12" stroke="#fff" stroke-width="4.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>'''
zz = f'<text x="20" y="62" font-family="Manrope, Arial, sans-serif" font-size="20" font-weight="800" fill="{DEEP}">z</text><text x="8" y="44" font-family="Manrope, Arial, sans-serif" font-size="13" font-weight="800" fill="{DEEP}" opacity=".7">z</text>'

poses = {
  'hello': ('Hello', 'Default. Hero, sign-in and headers.', 'open', '', ''),
  'charging': ('Charging', 'Loading states and live sessions.', 'happy', battery, charger),
  'booked': ('Booked!', 'Booking confirmed, success messages.', 'happy', check, ''),
  'resting': ('Resting', 'Empty states and offline.', 'closed', zz, ''),
}
for name, (t, d, e, extra, back) in poses.items():
    open(f'bijli-{name}.svg', 'w', encoding='utf-8').write(car(eyes(e), extra, back, 'teal', uid=name[:2]))
for p in PAINT:
    open(f'bijli-{p}.svg', 'w', encoding='utf-8').write(car(eyes('open'), '', '', p, uid='p' + p[:2]))
read = lambda n: open(f'bijli-{n}.svg', encoding='utf-8').read()
cards = ''.join(f'<figure><div class="art">{read(n)}</div><figcaption><strong>{t}</strong><span>{d}</span></figcaption></figure>' for n, (t, d, *_) in poses.items())
paints = ''.join(f'<figure><div class="art">{read(p)}</div><figcaption><strong>{p.title()}</strong></figcaption></figure>' for p in PAINT)
chips = ''.join(f'<div class="chip" style="background:{bg}">{read("teal")}</div>' for bg in ['#ffffff', MINT, DEEP, INK])
open('bijli.html', 'w', encoding='utf-8').write(f'''<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Bijli, the EV Grid mascot</title>
<style>body{{margin:0;padding:44px;background:#f7faf9;color:{INK};font-family:Manrope,"Segoe UI",Arial,sans-serif}}
h1{{margin:0;font-size:40px;letter-spacing:-.04em}} h1 span{{color:{DEEP}}} p.lead{{max-width:700px;color:#526173;font-size:17px;line-height:1.6}}
.row{{display:grid;grid-template-columns:repeat(2,1fr);gap:18px;margin-top:24px}} .row3{{grid-template-columns:repeat(3,1fr)}} figure{{margin:0;padding:18px;border:1px solid #e1e9e7;border-radius:24px;background:#fff}}
.art{{background:linear-gradient(160deg,{MINT},#fff);border-radius:18px;padding:12px}} figcaption{{display:grid;gap:4px;margin-top:12px}} figcaption span{{color:#526173;font-size:14px}}
h2{{margin:32px 0 0;font-size:20px}} .chips{{display:flex;gap:16px;margin-top:16px}} .chip{{width:96px;height:80px;border-radius:20px;display:grid;place-items:center;border:1px solid #e1e9e7}} .chip svg{{width:84px}}</style></head><body>
<h1>Meet <span>Bijli</span></h1>
<p class="lead">A compact electric SUV with a big personality. It has a tall, boxy stance, a full-width LED light bar across the bonnet, triangular lamp pods for eyes, a slatted grille that smiles, a contrast black roof and rugged grey cladding. “Bijli” means electricity in Urdu.</p>
<div class="row">{cards}</div>
<h2>Paint options</h2><div class="row row3">{paints}</div>
<h2>Small sizes and backgrounds</h2><div class="chips">{chips}</div>
</body></html>''')
print('ok')
