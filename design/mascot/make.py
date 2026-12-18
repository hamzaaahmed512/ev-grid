# Generates the EV Grid car mascot ("Volti") SVGs and a preview sheet. Run: python make.py
TEAL, DEEP, DARK, MINT, INK, GOLD = '#00726c', '#005b57', '#00302d', '#ddf5ef', '#102a36', '#f5a524'

def car(face, extra='', uid='v'):
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" role="img" aria-label="Volti, the EV Grid car mascot">
  <defs>
    <linearGradient id="{uid}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b8f86"/><stop offset="1" stop-color="{DEEP}"/></linearGradient>
    <linearGradient id="{uid}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3fffb"/><stop offset="1" stop-color="#bfeadf"/></linearGradient>
  </defs>
  <ellipse cx="120" cy="222" rx="86" ry="8" fill="{DARK}" opacity=".14"/>
  <!-- wheels -->
  <rect x="38" y="178" width="34" height="42" rx="12" fill="{INK}" stroke="#3d5563" stroke-width="2"/><rect x="168" y="178" width="34" height="42" rx="12" fill="{INK}" stroke="#3d5563" stroke-width="2"/>
  <path d="M46 206 H64 M46 213 H64 M176 206 H194 M176 213 H194" stroke="#3d5563" stroke-width="3" stroke-linecap="round"/>
  <!-- roof plug antenna -->
  <path d="M120 54 V36" stroke="{DARK}" stroke-width="5" stroke-linecap="round"/>
  <rect x="109" y="18" width="22" height="20" rx="6" fill="{GOLD}"/>
  <path d="M114 18 V11 M126 18 V11" stroke="{DARK}" stroke-width="4" stroke-linecap="round"/>
  <!-- mirrors -->
  <ellipse cx="34" cy="112" rx="13" ry="8" fill="{DEEP}"/><ellipse cx="206" cy="112" rx="13" ry="8" fill="{DEEP}"/>
  <!-- cabin and body -->
  <path d="M50 124 C56 74 82 52 120 52 C158 52 184 74 190 124 Z" fill="{DEEP}"/>
  <rect x="22" y="112" width="196" height="84" rx="38" fill="url(#{uid}b)"/>
  <path d="M40 124 H200" stroke="#ffffff" stroke-opacity=".18" stroke-width="3" stroke-linecap="round"/>
  <!-- windshield = face -->
  <path d="M66 120 C70 84 90 68 120 68 C150 68 170 84 174 120 Z" fill="url(#{uid}g)"/>
  <path d="M84 84 C92 76 102 73 110 72" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".8"/>
  {face}
  <!-- headlights -->
  <circle cx="56" cy="146" r="15" fill="#fff6d8" stroke="{GOLD}" stroke-width="4"/><circle cx="52" cy="142" r="4" fill="#fff"/>
  <circle cx="184" cy="146" r="15" fill="#fff6d8" stroke="{GOLD}" stroke-width="4"/><circle cx="180" cy="142" r="4" fill="#fff"/>
  <!-- hood badge -->
  <circle cx="120" cy="134" r="11" fill="{GOLD}"/><path d="M122 125 L114 136 H120 L117 144 L126 132 H120 Z" fill="#fff"/>
  <!-- smile grille -->
  <path d="M98 156 Q120 176 142 156 Q120 166 98 156 Z" fill="{DARK}" stroke="{DARK}" stroke-width="5" stroke-linejoin="round"/>
  <!-- bumper and plate -->
  <rect x="40" y="180" width="160" height="14" rx="7" fill="{DARK}"/>
  <rect x="92" y="175" width="56" height="19" rx="5" fill="#fff"/><text x="120" y="188.5" text-anchor="middle" font-family="Manrope, Arial, sans-serif" font-size="9" font-weight="800" letter-spacing=".3" textLength="44" lengthAdjust="spacingAndGlyphs" fill="{DEEP}">EV GRID</text>
  {extra}
</svg>'''

eye = lambda x: f'<ellipse cx="{x}" cy="98" rx="10" ry="13" fill="{INK}"/><circle cx="{x+3}" cy="93" r="4" fill="#fff"/>'
happy = lambda x: f'<path d="M{x-10} 100 Q{x} 86 {x+10} 100" stroke="{INK}" stroke-width="5.5" fill="none" stroke-linecap="round"/>'
blush = '<ellipse cx="84" cy="112" rx="8" ry="4" fill="#ff9aa8" opacity=".55"/><ellipse cx="156" cy="112" rx="8" ry="4" fill="#ff9aa8" opacity=".55"/>'
pose = {
  'hello': (eye(100) + eye(140) + blush, ''),
  'charging': (happy(100) + happy(140) + blush,
    f'''<g transform="translate(176 10)"><rect x="0" y="6" width="50" height="26" rx="7" fill="#fff" stroke="{DEEP}" stroke-width="4"/><rect x="50" y="13" width="5" height="12" rx="2" fill="{DEEP}"/>
    <rect x="6" y="12" width="10" height="14" rx="2" fill="#2bb3a3"/><rect x="20" y="12" width="10" height="14" rx="2" fill="#2bb3a3"/><rect x="34" y="12" width="10" height="14" rx="2" fill="#2bb3a3" opacity=".35"/></g>
    <path d="M150 16 L142 30 H150 L146 42" stroke="{GOLD}" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'''),
  'found': (eye(100) + happy(140) + blush,
    f'''<g transform="translate(10 6)"><path d="M22 0 a20 20 0 0 0-20 20 c0 15 20 34 20 34 s20-19 20-34 a20 20 0 0 0-20-20Z" fill="{DEEP}"/><circle cx="22" cy="20" r="7" fill="#fff"/></g>
    <path d="M58 14 l4 -8 M66 22 l8 -3 M56 4 l1 -6" stroke="{GOLD}" stroke-width="3.5" stroke-linecap="round"/>'''),
}
labels = {'hello': ('Hello', 'Default. Headers, empty states, sign-in.'), 'charging': ('Charging', 'Loading states and active charging sessions.'), 'found': ('Found one!', 'Search results, booking confirmed.')}
for name, (face, extra) in pose.items():
    open(f'volti-{name}.svg', 'w', encoding='utf-8').write(car(face, extra, uid=name[0]))
cards = ''.join(f'<figure><div class="art">{open(f"volti-{n}.svg", encoding="utf-8").read()}</div><figcaption><strong>{t}</strong><span>{d}</span></figcaption></figure>' for n, (t, d) in labels.items())
small = ''.join(f'<div class="chip" style="background:{bg}">{open("volti-hello.svg", encoding="utf-8").read()}</div>' for bg in ['#ffffff', MINT, DEEP, INK])
open('index.html', 'w', encoding='utf-8').write(f'''<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Volti, the EV Grid mascot</title>
<style>body{{margin:0;padding:48px;background:#f7faf9;color:{INK};font-family:Manrope,"Segoe UI",Arial,sans-serif}}
h1{{margin:0;font-size:40px;letter-spacing:-.04em}} h1 span{{color:{DEEP}}} p.lead{{max-width:640px;color:#526173;font-size:17px;line-height:1.6}}
.row{{display:grid;grid-template-columns:repeat(3,1fr);gap:20px;margin-top:28px}} figure{{margin:0;padding:22px;border:1px solid #e1e9e7;border-radius:26px;background:#fff}}
.art{{background:linear-gradient(160deg,{MINT},#fff);border-radius:20px;padding:12px}} figcaption{{display:grid;gap:4px;margin-top:14px}} figcaption span{{color:#526173;font-size:14px}}
h2{{margin:40px 0 0;font-size:20px}} .chips{{display:flex;gap:16px;margin-top:16px;align-items:center}} .chip{{width:84px;height:84px;border-radius:22px;display:grid;place-items:center;border:1px solid #e1e9e7}} .chip svg{{width:64px}}
.chips .tiny{{width:44px;height:44px;border-radius:12px}} .chips .tiny svg{{width:34px}}
.pal{{display:flex;gap:10px;margin-top:16px}} .pal span{{display:grid;place-items:end start;width:110px;height:70px;padding:8px;border-radius:14px;color:#fff;font-size:12px;font-weight:700;box-sizing:border-box}}</style></head><body>
<h1>Meet <span>Volti</span></h1>
<p class="lead">A friendly little electric car for EV Grid. The windshield is the face, the headlights are its cheeks and the grille is the smile. It has a charging plug on the roof and a lightning badge on the hood. Built from the EV Grid palette so it fits the site and the portals.</p>
<div class="row">{cards}</div>
<h2>Small sizes and backgrounds</h2><div class="chips">{small}<div class="chip tiny">{open("volti-hello.svg", encoding="utf-8").read()}</div></div>
<h2>Colours</h2><div class="pal">{''.join(f'<span style="background:{c};{"color:#102a36" if c in (MINT, GOLD) else ""}">{n}<br>{c}</span>' for n, c in [('Teal', TEAL), ('Deep teal', DEEP), ('Dark', DARK), ('Mint', MINT), ('Ink', INK), ('Gold', GOLD)])}</div>
</body></html>''')
print('ok')
