# Generates "Nova", a sleek modern-EV mascot (Chinese fastback-saloon style), plus its preview sheet. Run: python make_nova.py
DEEP, DARK, MINT, INK, GOLD, GLOW = '#005b57', '#00302d', '#ddf5ef', '#102a36', '#f5a524', '#2de0c8'
COLOURS = {  # name: (top, bottom, lower trim)
    'pearl': ('#ffffff', '#dfe9e7', '#c3d3d0'),
    'teal': ('#14a398', '#00665f', '#004d49'),
    'midnight': ('#3a4f5c', '#14232c', '#0b161c'),
}

def car(face, extra='', back='', paint='pearl', uid='n'):
    top, bottom, trim = COLOURS[paint]
    line = DEEP if paint == 'pearl' else GLOW
    edge = '#b5c8c5' if paint == 'pearl' else trim
    wheel = lambda x: f'''<path d="M{x-29} 122 A29 29 0 0 1 {x+29} 122 Z" fill="{trim}" opacity=".8"/><circle cx="{x}" cy="122" r="23" fill="#16232b"/><circle cx="{x}" cy="122" r="16" fill="url(#{uid}r)"/>
  {''.join(f'<path d="M{x} 122 L{x} 108" stroke="{DEEP}" stroke-width="3.2" stroke-linecap="round" transform="rotate({a} {x} 122)"/>' for a in range(0, 360, 72))}
  <circle cx="{x}" cy="122" r="5" fill="{DEEP}"/><circle cx="{x}" cy="122" r="16" fill="none" stroke="{GLOW}" stroke-width="1.5" opacity=".7"/>'''
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 330 160" role="img" aria-label="Nova, the EV Grid car mascot">
  <defs>
    <linearGradient id="{uid}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{top}"/><stop offset=".75" stop-color="{bottom}"/><stop offset="1" stop-color="{trim}"/></linearGradient>
    <linearGradient id="{uid}g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2c5a5e"/><stop offset="1" stop-color="#0c2328"/></linearGradient>
    <radialGradient id="{uid}r"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#c7d4d6"/></radialGradient>
    <filter id="{uid}f" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.5"/></filter>
  </defs>
  <ellipse cx="168" cy="146" rx="140" ry="6" fill="{DARK}" opacity=".16"/>
  <path d="M70 140 H272" stroke="{GLOW}" stroke-width="3" stroke-linecap="round" opacity=".45" filter="url(#{uid}f)"/>
  {back}
  <!-- low fastback body -->
  <path d="M48 122 C36 122 31 114 32 104 C33 94 40 88 52 86 C72 82 94 72 116 60 C140 47 164 41 190 41 C210 41 224 47 238 58 L258 74 C282 78 300 84 308 96 C313 108 309 122 296 122 Z" fill="url(#{uid}b)" stroke="{edge}" stroke-width="1.6"/>
  <!-- panoramic glass, blacked-out pillars -->
  <path d="M90 84 C110 72 130 58 152 49 C170 44 190 44 206 46 C222 49 238 60 252 76 L249 81 H90 Z" fill="url(#{uid}g)"/>
  <path d="M118 66 C140 54 162 49 186 49" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".35"/>
  <!-- character line, flush handles, charge flap -->
  <path d="M44 100 C110 94 200 92 292 96" stroke="{line}" stroke-width="2" fill="none" opacity=".55"/>
  <rect x="150" y="86" width="20" height="3.5" rx="1.75" fill="{trim}"/><rect x="206" y="86" width="20" height="3.5" rx="1.75" fill="{trim}"/>
  <rect x="58" y="88" width="14" height="10" rx="3" fill="none" stroke="{trim}" stroke-width="1.5"/><path d="M66 89.5 L62 94 H65 L63.5 97" stroke="{DEEP if paint == 'pearl' else GLOW}" stroke-width="1.4" fill="none"/>
  <!-- full-width rear light bar -->
  <path d="M33 96 C38 92 46 89 54 88" stroke="#ff4d5e" stroke-width="3.5" stroke-linecap="round"/>
  <path d="M33 96 C38 92 46 89 54 88" stroke="#ff4d5e" stroke-width="6" stroke-linecap="round" opacity=".4" filter="url(#{uid}f)"/>
  <!-- face: slim LED eye and a small smile on the nose -->
  {face}
  <path d="M286 110 Q296 116 306 108" stroke="{INK if paint == 'pearl' else '#e6fffa'}" stroke-width="3" fill="none" stroke-linecap="round"/>
  {wheel(92)}{wheel(256)}
  {extra}
</svg>'''

def eye(kind):
    if kind == 'open':
        return f'''<path d="M268 90 Q286 79 304 88 Q288 98 268 90 Z" fill="#effffb" stroke="{GLOW}" stroke-width="2"/>
  <path d="M268 90 Q286 79 304 88 Q288 98 268 90 Z" fill="none" stroke="{GLOW}" stroke-width="5" opacity=".45" filter="url(#{{uid}}f)"/>
  <circle cx="291" cy="88.5" r="4.6" fill="{INK}"/><circle cx="292.5" cy="87" r="1.6" fill="#fff"/>'''
    curve = 'M270 90 Q286 80 302 88' if kind == 'happy' else 'M270 87 Q286 94 302 87'
    return f'''<path d="{curve}" stroke="{GLOW}" stroke-width="3.5" fill="none" stroke-linecap="round"/>
  <path d="{curve}" stroke="{GLOW}" stroke-width="7" fill="none" stroke-linecap="round" opacity=".45" filter="url(#{{uid}}f)"/>'''

charger = f'''<rect x="2" y="44" width="16" height="96" rx="6" fill="{DEEP}"/><rect x="5.5" y="52" width="9" height="16" rx="3" fill="{GLOW}"/>
  <path d="M18 70 C40 70 44 96 58 93" stroke="{DARK}" stroke-width="4" fill="none" stroke-linecap="round"/>'''
battery = f'''<g transform="translate(150 4)"><rect x="0" y="2" width="58" height="26" rx="8" fill="#fff" stroke="{DEEP}" stroke-width="3.5"/><rect x="58" y="10" width="5" height="10" rx="2" fill="{DEEP}"/>
  <rect x="6" y="8" width="35" height="14" rx="3" fill="{GLOW}"/><text x="70" y="20" text-anchor="start" font-family="Manrope, Arial, sans-serif" font-size="11" font-weight="800" fill="{DEEP}">72%</text></g>'''
pin = f'''<g transform="translate(176 0)"><circle cx="18" cy="18" r="17" fill="{GOLD}"/><path d="M10 18 L16 24 L27 12" stroke="#fff" stroke-width="4.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>'''
speed = f'<path d="M0 72 H22 M4 106 H26 M10 124 H28" stroke="{GLOW}" stroke-width="4" stroke-linecap="round"/>'

poses = {
  'hello': ('Hello', 'Default. Hero, sign-in and headers.', 'open', '', speed, 'pearl'),
  'charging': ('Charging', 'Loading states and live sessions.', 'happy', battery, charger, 'pearl'),
  'booked': ('Booked!', 'Booking confirmed, success messages.', 'happy', pin, '', 'pearl'),
  'resting': ('Resting', 'Empty states and offline.', 'closed', f'<text x="304" y="62" font-family="Manrope, Arial, sans-serif" font-size="18" font-weight="800" fill="{DEEP}">z</text><text x="316" y="46" font-family="Manrope, Arial, sans-serif" font-size="12" font-weight="800" fill="{DEEP}" opacity=".7">z</text>', '', 'pearl'),
}
for name, (title, text, e, extra, back, paint) in poses.items():
    open(f'nova-{name}.svg', 'w', encoding='utf-8').write(car(eye(e).replace('{uid}', name[:2]), extra, back, paint, uid=name[:2]))
for paint in COLOURS:
    open(f'nova-{paint}.svg', 'w', encoding='utf-8').write(car(eye('open').replace('{uid}', 'c' + paint[:2]), '', '', paint, uid='c' + paint[:2]))
read = lambda n: open(f'nova-{n}.svg', encoding='utf-8').read()
cards = ''.join(f'<figure><div class="art">{read(n)}</div><figcaption><strong>{t}</strong><span>{d}</span></figcaption></figure>' for n, (t, d, *_) in poses.items())
paints = ''.join(f'<figure><div class="art">{read(p)}</div><figcaption><strong>{p.title()}</strong></figcaption></figure>' for p in COLOURS)
chips = ''.join(f'<div class="chip" style="background:{bg}">{read("pearl")}</div>' for bg in ['#ffffff', MINT, DEEP, INK])
open('nova.html', 'w', encoding='utf-8').write(f'''<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Nova, the EV Grid mascot</title>
<style>body{{margin:0;padding:44px;background:#f7faf9;color:{INK};font-family:Manrope,"Segoe UI",Arial,sans-serif}}
h1{{margin:0;font-size:40px;letter-spacing:-.04em}} h1 span{{color:{DEEP}}} p.lead{{max-width:700px;color:#526173;font-size:17px;line-height:1.6}}
.row{{display:grid;grid-template-columns:repeat(2,1fr);gap:18px;margin-top:24px}} .row3{{grid-template-columns:repeat(3,1fr)}} figure{{margin:0;padding:18px;border:1px solid #e1e9e7;border-radius:24px;background:#fff}}
.art{{background:linear-gradient(160deg,{MINT},#fff);border-radius:18px;padding:16px 14px}} figcaption{{display:grid;gap:4px;margin-top:12px}} figcaption span{{color:#526173;font-size:14px}}
h2{{margin:32px 0 0;font-size:20px}} .chips{{display:flex;gap:16px;margin-top:16px}} .chip{{width:110px;height:70px;border-radius:20px;display:grid;place-items:center;border:1px solid #e1e9e7}} .chip svg{{width:92px}}</style></head><body>
<h1>Meet <span>Nova</span></h1>
<p class="lead">A sleek, modern electric saloon in the style of today’s Chinese EVs: a low fastback with a long glass roof, a slim LED headlight that doubles as its eye, flush door handles, aero wheels and a full-width rear light bar. It glows in EV Grid teal.</p>
<div class="row">{cards}</div>
<h2>Paint options</h2><div class="row row3">{paints}</div>
<h2>Small sizes and backgrounds</h2><div class="chips">{chips}</div>
</body></html>''')
print('ok')
