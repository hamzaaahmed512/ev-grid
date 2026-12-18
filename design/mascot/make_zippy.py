# Generates "Zippy", the side-view EV Grid car mascot, and its preview sheet. Run: python make_zippy.py
TEAL, DEEP, DARK, MINT, INK, GOLD = '#00726c', '#005b57', '#00302d', '#ddf5ef', '#102a36', '#f5a524'

def car(eye, extra='', back='', uid='z'):
    wheel = lambda x: f'''<circle cx="{x}" cy="150" r="24" fill="{INK}"/><circle cx="{x}" cy="150" r="11" fill="{MINT}"/>
  <path d="M{x+2} 142 L{x-4} 151 H{x+1} L{x-2} 158 L{x+5} 148 H{x} Z" fill="{DEEP}"/>'''
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 200" role="img" aria-label="Zippy, the EV Grid car mascot">
  <defs><linearGradient id="{uid}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#11a095"/><stop offset=".6" stop-color="{TEAL}"/><stop offset="1" stop-color="{DEEP}"/></linearGradient></defs>
  <ellipse cx="150" cy="176" rx="112" ry="7" fill="{DARK}" opacity=".14"/>
  {back}
  <!-- charging cable tail -->
  <path d="M46 122 C24 122 16 104 26 92 C34 82 48 86 46 98" stroke="{DARK}" stroke-width="6" fill="none" stroke-linecap="round"/>
  <g transform="rotate(-30 46 98)"><rect x="38" y="86" width="16" height="14" rx="4" fill="{GOLD}"/><path d="M42 86 V80 M50 86 V80" stroke="{DARK}" stroke-width="3.5" stroke-linecap="round"/></g>
  <!-- body -->
  <path d="M60 150 C42 150 38 138 40 124 C42 106 54 98 76 94 L100 64 C106 56 114 52 126 52 H176 C188 52 196 56 204 64 L228 92 C250 96 262 106 264 124 C266 142 258 150 244 150 Z" fill="url(#{uid}b)"/>
  <path d="M60 116 H208" stroke="#fff" stroke-opacity=".2" stroke-width="3" stroke-linecap="round"/>
  <!-- windows -->
  <path d="M108 90 L120 68 C123 64 126 62 132 62 H158 V90 Z" fill="{MINT}"/>
  <path d="M166 62 H176 C184 62 190 65 194 70 L212 90 H166 Z" fill="{MINT}"/>
  <path d="M126 70 L118 84 M176 68 L170 80" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".9"/>
  <!-- door, handle and bolt decal -->
  <path d="M162 94 V140" stroke="{DEEP}" stroke-width="2.5" opacity=".6"/>
  <rect x="170" y="100" width="16" height="5" rx="2.5" fill="{DEEP}"/>
  <path d="M138 98 L122 124 H136 L128 144 L152 114 H138 L146 98 Z" fill="{GOLD}"/>
  <!-- face: headlight eye, cheek and smile -->
  {eye}
  <ellipse cx="220" cy="127" rx="7" ry="4" fill="#ff8fa3" opacity=".9"/>
  <path d="M234 126 Q246 138 258 124" stroke="{DARK}" stroke-width="5" fill="none" stroke-linecap="round"/>
  <!-- bumpers -->
  <rect x="238" y="141" width="28" height="9" rx="4.5" fill="{DARK}"/><rect x="38" y="138" width="24" height="9" rx="4.5" fill="{DARK}"/>
  {wheel(90)}{wheel(212)}
  {extra}
</svg>'''

open_eye = f'''<ellipse cx="232" cy="110" rx="12" ry="14" fill="#fff" stroke="{DEEP}" stroke-width="3"/><ellipse cx="236" cy="111" rx="6" ry="8" fill="{INK}"/><circle cx="238" cy="107" r="2.5" fill="#fff"/>
  <path d="M219 91 Q230 85 242 91" stroke="{DARK}" stroke-width="4" fill="none" stroke-linecap="round"/>'''
happy_eye = f'''<path d="M221 113 Q232 99 243 113" stroke="{DARK}" stroke-width="5.5" fill="none" stroke-linecap="round"/>'''
sleepy_eye = f'''<path d="M221 108 Q232 118 243 108" stroke="{DARK}" stroke-width="5.5" fill="none" stroke-linecap="round"/>'''

poses = {
  'zoom': ('Let’s go!', 'Default. Hero sections, sign-up, “find a charger”.', open_eye, '',
           f'<path d="M4 104 H30 M0 126 H24 M10 146 H34" stroke="{GOLD}" stroke-width="5" stroke-linecap="round"/>'),
  'charging': ('Charging', 'Loading states and live charging sessions.', happy_eye,
           f'''<g transform="translate(128 6)"><rect x="0" y="4" width="54" height="28" rx="8" fill="#fff" stroke="{DEEP}" stroke-width="4"/><rect x="54" y="12" width="5" height="12" rx="2" fill="{DEEP}"/>
           <rect x="7" y="10" width="11" height="16" rx="2" fill="#2bb3a3"/><rect x="21" y="10" width="11" height="16" rx="2" fill="#2bb3a3"/><rect x="35" y="10" width="11" height="16" rx="2" fill="#2bb3a3" opacity=".35"/></g>''',
           f'''<rect x="2" y="70" width="18" height="90" rx="6" fill="{DEEP}"/><rect x="6" y="78" width="10" height="16" rx="3" fill="{MINT}"/><path d="M12 82 L8 88 H12 L10 92" stroke="{GOLD}" stroke-width="2" fill="none"/>'''),
  'booked': ('Booked!', 'Booking confirmed and success messages.', happy_eye,
           f'''<g transform="translate(150 0)"><circle cx="22" cy="22" r="20" fill="{GOLD}"/><path d="M12 22 L19 29 L32 15" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>
           <path d="M196 14 l7 -5 M200 28 l9 0 M134 12 l-6 -5" stroke="{GOLD}" stroke-width="3.5" stroke-linecap="round"/>''', ''),
  'resting': ('Resting', 'Empty states, “no bookings yet”, offline.', sleepy_eye,
           f'<text x="250" y="66" font-family="Manrope, Arial, sans-serif" font-size="20" font-weight="800" fill="{DEEP}">z</text><text x="262" y="48" font-family="Manrope, Arial, sans-serif" font-size="14" font-weight="800" fill="{DEEP}" opacity=".7">z</text>', ''),
}
for name, (title, text, eye, extra, back) in poses.items():
    open(f'zippy-{name}.svg', 'w', encoding='utf-8').write(car(eye, extra, back, uid=name[:2]))
read = lambda n: open(f'zippy-{n}.svg', encoding='utf-8').read()
cards = ''.join(f'<figure><div class="art">{read(n)}</div><figcaption><strong>{t}</strong><span>{d}</span></figcaption></figure>' for n, (t, d, *_) in poses.items())
chips = ''.join(f'<div class="chip" style="background:{bg}">{read("zoom")}</div>' for bg in ['#ffffff', MINT, DEEP, INK])
open('zippy.html', 'w', encoding='utf-8').write(f'''<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Zippy, the EV Grid mascot</title>
<style>body{{margin:0;padding:48px;background:#f7faf9;color:{INK};font-family:Manrope,"Segoe UI",Arial,sans-serif}}
h1{{margin:0;font-size:40px;letter-spacing:-.04em}} h1 span{{color:{DEEP}}} p.lead{{max-width:660px;color:#526173;font-size:17px;line-height:1.6}}
.row{{display:grid;grid-template-columns:repeat(2,1fr);gap:20px;margin-top:28px}} figure{{margin:0;padding:20px;border:1px solid #e1e9e7;border-radius:26px;background:#fff}}
.art{{background:linear-gradient(160deg,{MINT},#fff);border-radius:20px;padding:14px 18px}} figcaption{{display:grid;gap:4px;margin-top:12px}} figcaption span{{color:#526173;font-size:14px}}
h2{{margin:36px 0 0;font-size:20px}} .chips{{display:flex;gap:16px;margin-top:16px;align-items:center}} .chip{{width:96px;height:72px;border-radius:20px;display:grid;place-items:center;border:1px solid #e1e9e7}} .chip svg{{width:80px}}</style></head><body>
<h1>Meet <span>Zippy</span></h1>
<p class="lead">A cheerful EV seen from the side, always heading forward. Its headlight is its eye, it smiles from the front bumper, and its charging cable curls behind it like a tail with a plug on the end. A gold lightning bolt runs along the door.</p>
<div class="row">{cards}</div>
<h2>Small sizes and backgrounds</h2><div class="chips">{chips}</div>
</body></html>''')
print('ok')
