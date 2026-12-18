"""Original Islamic-geometry and Lahore artwork for EV Grid. Run: python design/lahore-art/make.py
Writes SVGs to frontend/public/art. No text or calligraphy is used, on purpose."""
from math import cos, sin, pi, atan2, degrees
from pathlib import Path
OUT = Path(__file__).resolve().parents[2] / 'frontend' / 'public' / 'art'
OUT.mkdir(parents=True, exist_ok=True)
f = lambda v: f'{v:.1f}'.rstrip('0').rstrip('.')
P = lambda r, a, c=(0, 0): (c[0] + r * cos(a), c[1] + r * sin(a))
poly = lambda pts: 'M' + 'L'.join(f'{f(x)} {f(y)}' for x, y in pts) + 'Z'

def save(name, w, h, body, **attrs):
    extra = ''.join(f' {k.replace("_", "-")}="{v}"' for k, v in attrs.items())
    (OUT / name).write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}"{extra}>{body}</svg>', encoding='utf-8', newline='\n')

def star(n, R, r, c, rot=0):
    return poly([P(R if i % 2 == 0 else r, rot + i * pi / n, c) for i in range(2 * n)])

# ── 1. Girih: eight-point star and cross lattice, with interlaced inner stars ──
def girih(color):
    T, c = 120, (60, 60)
    R = 60; r = R * cos(pi / 4) / cos(pi / 8)  # {8/2} star made of two squares
    d = [star(8, R, r, c), star(8, 44, 44 * .765, c), star(8, 20, 20 * .765, c, pi / 8)]
    d += [f'M{f(P(20, a, c)[0])} {f(P(20, a, c)[1])}L{f(P(44 * .765, a, c)[0])} {f(P(44 * .765, a, c)[1])}' for a in [pi / 8 + k * pi / 4 for k in range(8)]]
    for k in ((0, 0), (T, 0), (0, T), (T, T)):  # crosses at the corners
        d += [star(4, 30, 13, k), star(4, 15, 10.6, k, pi / 4)]
    save(f'girih-{"light" if color == "#fff" else "teal"}.svg', T, T, f'<path d="{"".join(d)}"/>', fill='none', stroke=color, stroke_opacity='.13' if color == '#fff' else '.1', stroke_width='1.1', stroke_linejoin='round')

# ── 2. Shamsa: sixteen-fold sunburst medallion, as on Mughal manuscripts and ceilings ──
def shamsa(color):
    c = (300, 300); d = []
    def petals(n, r0, r1, w, rot=0):
        for i in range(n):
            a = rot + 2 * pi * i / n
            x0, y0 = P(r0, a, c); x1, y1 = P(r1, a, c); m = r0 + (r1 - r0) * .55
            q1 = P(m, a - w, c); q2 = P(m, a + w, c); k1 = P(r1 * .97, a - w * .35, c); k2 = P(r1 * .97, a + w * .35, c)
            d.append(f'M{f(x0)} {f(y0)}C{f(q1[0])} {f(q1[1])} {f(k1[0])} {f(k1[1])} {f(x1)} {f(y1)}C{f(k2[0])} {f(k2[1])} {f(q2[0])} {f(q2[1])} {f(x0)} {f(y0)}Z')
    d += [star(16, 70, 54, c), star(8, 44, 33, c, pi / 8), star(8, 22, 16, c)]
    petals(16, 70, 142, .17); petals(16, 92, 176, .15, pi / 16)
    d += [star(16, 206, 184, c), star(16, 206, 184, c, pi / 16)]
    petals(32, 206, 262, .075); petals(32, 222, 290, .06, pi / 32)
    circles = ''.join(f'<circle cx="300" cy="300" r="{r}"/>' for r in (80, 180, 212))
    dots = ''.join('<circle cx="{}" cy="{}" r="2.6" fill="{}" stroke="none"/>'.format(*map(f, P(194, pi / 32 + i * pi / 16, c)), color) for i in range(32))
    save(f'shamsa-{"light" if color == "#fff" else "teal"}.svg', 600, 600, f'<path d="{"".join(d)}"/>{circles}{dots}', fill='none', stroke=color, opacity='.26' if color == '#fff' else '.16', stroke_width='1.5', stroke_linejoin='round')

# ── 3. Kanjura: the pointed merlons along Lahore Fort and mosque parapets ──
def kanjura(color, name):
    m = lambda x, s, y0: f'M{f(x - 17 * s)} {y0}V{f(y0 - 9 * s)}C{f(x - 17 * s)} {f(y0 - 15 * s)} {f(x - 9 * s)} {f(y0 - 14 * s)} {f(x - 9 * s)} {f(y0 - 19 * s)}C{f(x - 9 * s)} {f(y0 - 24 * s)} {f(x - 3 * s)} {f(y0 - 25 * s)} {x} {f(y0 - 31 * s)}C{f(x + 3 * s)} {f(y0 - 25 * s)} {f(x + 9 * s)} {f(y0 - 24 * s)} {f(x + 9 * s)} {f(y0 - 19 * s)}C{f(x + 9 * s)} {f(y0 - 14 * s)} {f(x + 17 * s)} {f(y0 - 15 * s)} {f(x + 17 * s)} {f(y0 - 9 * s)}V{y0}Z'
    save(f'kanjura-{name}.svg', 40, 34, f'<path fill-rule="evenodd" d="{m(20, 1, 34)}{m(20, .5, 29)}"/>', fill=color)

# ── 4. Lahore skyline ──
class Sky:
    def __init__(s, color): s.c = color; s.o = []
    def fill(s, d, o=.2): s.o.append(f'<path d="{d}" fill="{s.c}" fill-opacity="{o}"/>')
    def line(s, d, o=.5, w=1.4): s.o.append(f'<path d="{d}" fill="none" stroke="{s.c}" stroke-opacity="{o}" stroke-width="{w}" stroke-linejoin="round" stroke-linecap="round"/>')
    def both(s, d, o=.2, so=.55): s.o.append(f'<path d="{d}" fill="{s.c}" fill-opacity="{o}" stroke="{s.c}" stroke-opacity="{so}" stroke-width="1.4" stroke-linejoin="round"/>')
    def rect(s, x, y, w, h, o=.2, so=.45): s.both(f'M{f(x)} {f(y)}h{f(w)}v{f(h)}h{f(-w)}Z', o, so)
    def dome(s, x, y, w, h, o=.3):
        L = lambda k: (f'M{f(x - .36 * w)} {f(y)}C{f(x - .62 * w)} {f(y - .3 * h)} {f(x - .46 * w)} {f(y - .68 * h)} {f(x - .12 * w)} {f(y - .86 * h)}Q{f(x - .02 * w)} {f(y - .92 * h)} {f(x)} {f(y - h)}'
                       f'Q{f(x + .02 * w)} {f(y - .92 * h)} {f(x + .12 * w)} {f(y - .86 * h)}C{f(x + .46 * w)} {f(y - .68 * h)} {f(x + .62 * w)} {f(y - .3 * h)} {f(x + .36 * w)} {f(y)}Z')
        s.both(L(0), o, .6)
        s.line(f'M{f(x)} {f(y - h)}V{f(y - h - .26 * w)}', .7, 1.6)
        for k, r in ((.07, .035), (.16, .026)):
            s.o.append(f'<circle cx="{f(x)}" cy="{f(y - h - k * w)}" r="{f(max(1.2, r * w))}" fill="{s.c}" fill-opacity=".7"/>')
        if w > 40:  # ribs and lotus collar
            for t in (-.2, 0, .2): s.line(f'M{f(x + t * w * 1.1)} {f(y)}Q{f(x + t * w * 1.8)} {f(y - .5 * h)} {f(x + t * w * .2)} {f(y - .88 * h)}', .22, 1)
            s.line(f'M{f(x - .38 * w)} {f(y - 5)}H{f(x + .38 * w)}', .45)
    def arch(s, x, y, w, h, o=.22, cusps=False, so=.6):
        a, b = x - w / 2, x + w / 2; sp = y - h * .55
        if cusps:  # multifoil Mughal arch
            t = y - h; q = [(a, sp), (a + .1 * w, sp - .16 * h), (a + .24 * w, sp - .28 * h), (a + .38 * w, sp - .37 * h), (x, t)]
            q += [(2 * x - px, py) for px, py in q[-2::-1]]
            d = f'M{f(a)} {f(y)}V{f(sp)}' + ''.join(f'Q{f((p[0] + n[0]) / 2 + (-.045 * w if n[0] <= x else .045 * w))} {f((p[1] + n[1]) / 2 - .05 * h)} {f(n[0])} {f(n[1])}' for p, n in zip(q, q[1:])) + f'V{f(y)}Z'
        else:
            d = f'M{f(a)} {f(y)}V{f(sp)}C{f(a)} {f(sp - .28 * h)} {f(x - .16 * w)} {f(y - .92 * h)} {f(x)} {f(y - h)}C{f(x + .16 * w)} {f(y - .92 * h)} {f(b)} {f(sp - .28 * h)} {f(b)} {f(sp)}V{f(y)}Z'
        s.both(d, o, so)
    def merlons(s, x0, x1, y, step=9, h=7, o=.4):
        n = max(1, round((x1 - x0) / step)); k = (x1 - x0) / n
        s.fill(''.join(f'M{f(x0 + i * k + .8)} {f(y)}v{f(-h * .45)}q{f(k * .3)} {f(-h * .1)} {f(k / 2 - .8)} {f(-h * .55)}q{f(k * .2)} {f(h * .45)} {f(k / 2 - .8)} {f(h * .55)}v{f(h * .45)}Z' for i in range(n)), o)
    def chhatri(s, x, y, w):
        h = w * .62
        for t in (-.42, -.14, .14, .42): s.line(f'M{f(x + t * w)} {f(y)}V{f(y - h)}', .6, 1.5)
        s.rect(x - w * .6, y - h - 3, w * 1.2, 3, .45); s.rect(x - w * .55, y, w * 1.1, 3, .4)
        s.dome(x, y - h - 3, w * .92, w * .82, .36)
    def minaret(s, x, base, h, w=17):
        top = base - h; t = w * .72
        s.both(f'M{f(x - w / 2)} {f(base)}L{f(x - t / 2)} {f(top)}H{f(x + t / 2)}L{f(x + w / 2)} {f(base)}Z', .24)
        s.line(f'M{f(x - w / 6)} {f(base)}L{f(x - t / 6)} {f(top)}M{f(x + w / 6)} {f(base)}L{f(x + t / 6)} {f(top)}', .25, 1)
        for k in (.36, .68, 1):
            y = base - h * k; q = (w + (t - w) * k) * 1.45
            s.rect(x - q / 2, y - 3, q, 4, .42); s.line(f'M{f(x - q * .42)} {f(y + 1)}L{f(x - q * .33)} {f(y + 6)}H{f(x + q * .33)}L{f(x + q * .42)} {f(y + 1)}', .4, 1)
        s.chhatri(x, top - 6, w * .95)
    def badshahi(s, x, g):
        for dx in (-212, 212): s.minaret(x + dx, g, 208, 18)
        for dx in (-164, 164): s.minaret(x + dx, g - 88, 76, 12)  # rear pair, seen above the roof
        for dx, w, h in ((-98, 74, 72), (98, 74, 72)):
            s.rect(x + dx - w * .38, g - 106, w * .76, 12, .26); s.dome(x + dx, g - 106, w, h, .32)
        s.rect(x - 42, g - 124, 84, 14, .28); s.dome(x, g - 124, 108, 102, .36)
        s.rect(x - 190, g - 82, 380, 82, .14); s.merlons(x - 190, x - 46, g - 82); s.merlons(x + 46, x + 190, g - 82)
        s.line(f'M{x - 190} {g - 72}H{x - 46}M{x + 46} {g - 72}H{x + 190}', .35, 1)
        for i in range(5):
            for sgn in (-1, 1): s.arch(x + sgn * (64 + i * 28), g, 20, 58, .2, True)
        s.rect(x - 46, g - 112, 92, 112, .2); s.merlons(x - 46, x + 46, g - 112)
        s.line(f'M{x - 39} {g}V{g - 103}H{x + 39}V{g}', .5, 1)
        s.arch(x, g, 62, 92, .16, True, .75); s.arch(x, g, 36, 58, .3)
        for sgn in (-1, 1): s.minaret(x + sgn * 48, g, 120, 8)
    def pakistan(s, x, g):
        for w, y in ((150, 0), (118, 8), (88, 16)): s.rect(x - w / 2, g - y - 8, w, 8, .26)
        b = g - 24
        for k in (-3, -2, -1, 1, 2, 3):  # petal base
            s.both(f'M{f(x + k * 5)} {b}Q{f(x + k * 14)} {f(b - 16)} {f(x + k * 12.5)} {f(b - 38 + abs(k) * 4)}Q{f(x + k * 6)} {f(b - 24)} {f(x + k * 2)} {b}Z', .24)
        s.both(f'M{x - 19} {b}C{x - 11} {b - 50} {x - 9} {b - 90} {x - 7} {b - 178}H{x + 7}C{x + 9} {b - 90} {x + 11} {b - 50} {x + 19} {b}Z', .3)
        s.line(f'M{x - 6} {b}C{x - 4} {b - 60} {x - 3} {b - 100} {x - 2.4} {b - 178}M{x + 6} {b}C{x + 4} {b - 60} {x + 3} {b - 100} {x + 2.4} {b - 178}', .4, 1)
        for y, w in ((62, 30), (118, 25), (178, 27)):
            s.both(f'M{f(x - w / 2)} {f(b - y - 4)}H{f(x + w / 2)}L{f(x + w * .32)} {f(b - y + 3)}H{f(x - w * .32)}Z', .45)
        s.rect(x - 6, b - 194, 12, 12, .34); s.dome(x, b - 194, 17, 17, .5); s.line(f'M{x} {b - 211}V{b - 228}', .7, 1.8)
    def gate(s, x, g):  # Alamgiri Gate, Lahore Fort
        for sgn in (-1, 1):
            a, b = sorted((x + sgn * 72, x + sgn * 185)); s.rect(a, g - 66, b - a, 66, .14); s.merlons(a, b, g - 66, 11, 9)
            for i in range(3): s.arch(x + sgn * (92 + i * 32), g - 12, 20, 38, .14)
        s.rect(x - 34, g - 108, 68, 108, .18); s.merlons(x - 34, x + 34, g - 108)
        s.arch(x, g, 48, 88, .16, True, .7); s.arch(x, g, 28, 52, .32)
        for sgn in (-1, 1):
            c = x + sgn * 54
            s.both(f'M{c - 24} {g}C{c - 21} {g - 40} {c - 20} {g - 80} {c - 20} {g - 120}H{c + 20}C{c + 20} {g - 80} {c + 21} {g - 40} {c + 24} {g}Z', .26)
            for t in (-12, -4, 4, 12): s.line(f'M{f(c + t * 1.25)} {g - 18}V{g - 118}', .28, 1)
            s.line(''.join(f'M{c - 24 + i * 12} {g}q6 -26 12 0' for i in range(4)), .55, 1.2)
            s.merlons(c - 21, c + 21, g - 120, 10, 9); s.chhatri(c, g - 130, 27)
    def wazir(s, x, g, h=150):  # tiled octagonal minaret of Masjid Wazir Khan
        s.rect(x - 19, g - 46, 38, 46, .24); s.arch(x, g - 5, 22, 34, .2, True)
        s.rect(x - 13, g - h, 26, h - 46, .26)
        for i in range(3): s.arch(x, g - 54 - i * 31, 14, 25, .2, True)
        s.rect(x - 19, g - h - 4, 38, 5, .45); s.chhatri(x, g - h - 8, 25)
    def tree(s, x, g, h): s.fill(f'M{x} {g}C{f(x - h * .2)} {f(g - h * .15)} {f(x - h * .13)} {f(g - h * .8)} {x} {g - h}C{f(x + h * .13)} {f(g - h * .8)} {f(x + h * .2)} {f(g - h * .15)} {x} {g}Z', .26)
    def ground(s, w, g): s.line(f'M0 {g}H{w}', .4, 1.6)

def skylines(color, name):
    s = Sky(color); g = 300
    s.pakistan(92, g); s.badshahi(420, g)
    for x, h in ((176, 62), (191, 46), (650, 60), (666, 42)): s.tree(x, g, h)
    s.ground(690, g); save(f'lahore-{name}.svg', 690, 302, f'<g opacity="{.62 if name == "light" else .6}">{"".join(s.o)}</g>')
    s = Sky(color)
    s.wazir(60, g, 138); s.gate(290, g); s.badshahi(760, g); s.pakistan(1090, g); s.wazir(1230, g, 150)
    s.rect(1262, g - 48, 138, 48, .13); s.merlons(1262, 1400, g - 48, 11, 9)
    for i in range(4): s.arch(1282 + i * 33, g, 22, 40, .16, True)
    for x, h in ((20, 60), (98, 48), (500, 70), (518, 52), (1000, 66), (1172, 58), (1188, 42)): s.tree(x, g, h)
    s.ground(1400, g); save(f'lahore-panorama-{name}.svg', 1400, 302, f'<g opacity="{.62 if name == "light" else .6}">{"".join(s.o)}</g>')

# ── 5. Kashi-kari: glazed tile florals in the manner of Masjid Wazir Khan (corner piece) ──
def kashi():
    TEAL, DEEP, SEA, MINT, GOLD, COBALT, CLAY = '#0d8a7d', '#005b57', '#2bb3a3', '#a9e6d8', '#f5a524', '#2f6fa8', '#d9694a'
    o = []
    def petal(c, a, r, w, col):
        tip = P(r, a, c); m1 = P(r * .62, a - w, c); m2 = P(r * .62, a + w, c)
        return f'<path d="M{f(c[0])} {f(c[1])}Q{f(m1[0])} {f(m1[1])} {f(tip[0])} {f(tip[1])}Q{f(m2[0])} {f(m2[1])} {f(c[0])} {f(c[1])}Z" fill="{col}"/>'
    def flower(c, r, col, inner, n=8):
        q = .62 if n == 8 else .8
        for i in range(n): o.append(petal(c, 2 * pi * i / n, r, q, col))
        for i in range(n): o.append(petal(c, 2 * pi * (i + .5) / n, r * .66, q, inner))
        o.append(f'<circle cx="{f(c[0])}" cy="{f(c[1])}" r="{f(r * .2)}" fill="{GOLD}"/><circle cx="{f(c[0])}" cy="{f(c[1])}" r="{f(r * .09)}" fill="{DEEP}"/>')
    def tulip(c, a, r, col):
        for d, k, q in ((-.5, .85, TEAL), (.5, .85, TEAL), (-.24, 1, col), (.24, 1, col), (0, 1.08, GOLD)): o.append(petal(c, a + d, r * k, .34, q))
    def bez(p, t):
        u = 1 - t; w = (u ** 3, 3 * u * u * t, 3 * u * t * t, t ** 3)
        return sum(a * q[0] for a, q in zip(w, p)), sum(a * q[1] for a, q in zip(w, p))
    def vine(p, n, size=15, tip=None):
        o.append(f'<path d="M{p[0][0]} {p[0][1]}C{p[1][0]} {p[1][1]} {p[2][0]} {p[2][1]} {p[3][0]} {p[3][1]}" fill="none" stroke="{TEAL}" stroke-width="2.4" stroke-linecap="round"/>')
        for i in range(1, n + 1):
            t = i / (n + 1); c = bez(p, t); e = bez(p, t + .01); a = atan2(e[1] - c[1], e[0] - c[0]); side = 1 if i % 2 else -1
            o.append(petal(c, a + side * .85, size * 1.45, .5, SEA if i % 3 else MINT))
            if i % 4 == 2:
                b = P(size * .9, a - side * 1.1, c); o.append(f'<path d="M{f(c[0])} {f(c[1])}L{f(b[0])} {f(b[1])}" stroke="{TEAL}" stroke-width="1.6"/><circle cx="{f(b[0])}" cy="{f(b[1])}" r="3.4" fill="{CLAY if i % 8 == 2 else GOLD}"/>')
        if tip:
            c = p[3]; e = bez(p, .97); tulip(c, atan2(c[1] - e[1], c[0] - e[0]), tip, CLAY)
    # vines sweep from the top-right corner along both edges and into the card
    vine([(400, 60), (320, 8), (230, 96), (150, 34)], 13, 17, 30)
    vine([(340, 0), (392, 80), (304, 170), (366, 250)], 13, 17, 30)
    vine([(392, 8), (330, 60), (300, 100), (238, 128)], 8, 14, 22)
    vine([(392, 8), (340, 70), (300, 110), (272, 162)], 8, 14, 20)
    vine([(150, 34), (110, 14), (80, 20), (52, 48)], 5, 12, 17)
    vine([(366, 250), (386, 290), (380, 320), (352, 348)], 5, 12, 17)
    flower((336, 64), 46, COBALT, MINT); flower((232, 52), 31, CLAY, GOLD, 6); flower((350, 168), 31, CLAY, GOLD, 6)
    flower((150, 34), 22, SEA, MINT); flower((366, 250), 22, SEA, MINT); flower((282, 24), 16, GOLD, CLAY, 6); flower((378, 116), 16, GOLD, CLAY, 6)
    save('kashi-corner.svg', 400, 370, ''.join(o))

for col in ('#fff', '#005b57'): girih(col); shamsa(col)
kanjura('#005b57', 'teal'); kanjura('#fff', 'light')
skylines('#fff', 'light'); skylines('#005b57', 'teal')
kashi()
for p in sorted(OUT.iterdir()): print(p.name, p.stat().st_size)
