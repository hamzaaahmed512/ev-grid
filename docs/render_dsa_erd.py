"""Render the documented Mermaid ERDs as high-resolution PNGs with Pillow."""

from pathlib import Path
import re
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
SOURCE = (HERE / 'DSA_ERD.md').read_text(encoding='utf-8')
BLOCKS = re.findall(r'```mermaid\s*erDiagram(.*?)```', SOURCE, re.S)
FONT = 'C:/Windows/Fonts/segoeui.ttf'
BOLD = 'C:/Windows/Fonts/segoeuib.ttf'
BG, INK, MUTED, TEAL, MINT = '#F8FBFA', '#102A36', '#526173', '#005B57', '#DDF5EF'


def ft(size, bold=False):
    return ImageFont.truetype(BOLD if bold else FONT, size)


def parse(block):
    nodes = {}
    for name, fields in re.findall(r'    ([A-Z_]+) \{\n(.*?)\n    \}', block, re.S):
        nodes[name] = [line.strip() for line in fields.splitlines() if line.strip()]
    edges = []
    for line in block.splitlines():
        match = re.match(r'\s*([A-Z_]+)\s+[|o}{]+--[|o}{]+\s+([A-Z_]+)\s*:\s*(\S+)', line)
        if match:
            edges.append(match.groups())
    return nodes, edges


def render(block, positions, output, title, subtitle, width, height):
    nodes, edges = parse(block)
    assert set(nodes) == set(positions), (set(nodes) - set(positions), set(positions) - set(nodes))
    im = Image.new('RGB', (width, height), BG)
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((55, 48, width-55, 215), radius=36, fill=TEAL)
    d.text((100, 78), title, font=ft(64, True), fill='white')
    d.text((103, 162), subtitle, font=ft(28), fill='#DDF5EF')
    d.text((86, height-76), 'EV GRID  /  DSA DOCUMENTATION  /  SCHEMA AFTER MIGRATION 037', font=ft(25, True), fill=TEAL)

    # Relationship routes sit behind the table cards. Endpoint dots remain
    # visible at the card edges; keys identify the exact referenced fields.
    wires = Image.new('RGBA', im.size, (0,0,0,0))
    wd = ImageDraw.Draw(wires)
    counts = {}
    for a, b, _ in edges:
        if a == b:
            continue
        ax, ay = positions[a]
        bx, by = positions[b]
        aw, ah = 615, 95 + len(nodes[a])*45
        bw, bh = 615, 95 + len(nodes[b])*45
        if abs(bx-ax) >= abs(by-ay):
            start = (ax+aw if ax < bx else ax, ay+ah//2)
            end = (bx if ax < bx else bx+bw, by+bh//2)
            key = ('h', min(ax,bx), max(ax,bx))
            offset = counts.get(key, 0)*11
            counts[key] = counts.get(key, 0)+1
            mid = (start[0]+end[0])//2 + offset
            points = [start, (mid,start[1]), (mid,end[1]), end]
        else:
            start = (ax+aw//2, ay+ah if ay < by else ay)
            end = (bx+bw//2, by if ay < by else by+bh)
            key = ('v', min(ay,by), max(ay,by))
            offset = counts.get(key, 0)*11
            counts[key] = counts.get(key, 0)+1
            mid = (start[1]+end[1])//2 + offset
            points = [start, (start[0],mid), (end[0],mid), end]
        wd.line(points, fill=(0,91,87,115), width=5, joint='curve')
        for x,y in (start,end):
            wd.ellipse((x-8,y-8,x+8,y+8), fill=(0,91,87,200))
    im = Image.alpha_composite(im.convert('RGBA'), wires)
    d = ImageDraw.Draw(im)

    for name, fields in nodes.items():
        x,y=positions[name]
        box=(x,y,x+615,y+95+45*len(fields))
        d.rounded_rectangle((x+7,y+10,box[2]+7,box[3]+10),radius=24,fill=(16,42,54,20))
        d.rounded_rectangle(box,radius=24,fill='white',outline='#B9D6D1',width=3)
        d.rounded_rectangle((x,y,x+615,y+82),radius=24,fill=TEAL)
        d.rectangle((x,y+58,x+615,y+82),fill=TEAL)
        label=name.replace('_',' ')
        size=31 if len(label)>24 else 34
        d.text((x+25,y+20),label,font=ft(size,True),fill='white')
        for i,field in enumerate(fields):
            rowy=y+100+i*45
            if i%2==1:
                d.rectangle((x+4,rowy-5,x+611,rowy+39),fill='#F2F8F6')
            parts=field.split()
            dtype,col=parts[0],parts[1]
            keys=' '.join(parts[2:]).replace(',','')
            d.text((x+25,rowy),col,font=ft(26, bool(keys)),fill=INK)
            d.text((x+450,rowy+2),dtype,font=ft(22),fill=MUTED)
            if keys:
                d.text((x+360,rowy+2),keys,font=ft(20,True),fill=TEAL)
    im.convert('RGB').save(output,optimize=True)
    print(output, im.size, len(nodes), 'entities', len(edges), 'relationships')


core = {
    'AUTH_USERS': (100,300), 'USERS': (835,300), 'VEHICLES': (1570,300),
    'STATIONS': (100,830), 'CONNECTORS': (835,830), 'BOOKINGS': (1570,830),
    'STATUS_LOGS': (100,1420), 'CHARGING_SESSIONS': (835,1420),
    'BOOKING_MESSAGES': (1570,1420),
    'STATION_REVIEWS': (2305,830), 'RESERVATION_LOCATION_SNAPSHOTS': (2305,1420),
}
partner = {
    'AUTH_USERS': (100,300), 'USER_ROLES': (815,300), 'PARTNER_REQUIREMENTS': (1530,300),
    'PARTNER_APPLICATIONS': (2245,300),
    'VERIFICATION_DOCUMENTS': (100,800), 'PARTNER_APPLICATION_EVENTS': (815,800),
    'PARTNER_ASSET_REVIEWS': (1530,800), 'PARTNER_WORKSPACE_RESOURCES': (2245,800),
    'PARTNER_RESOURCE_PHOTOS': (100,1430), 'PARTNER_PUBLICATIONS': (815,1430),
    'PARTNER_CALENDARS': (1530,1430), 'STATIONS': (2245,1430),
    'ORGANIZATIONS': (100,2040), 'ORGANIZATION_MEMBERS': (815,2040),
    'CONNECTORS': (2245,2040),
}
render(BLOCKS[0], core, HERE/'EV_Grid_DSA_Core_ERD.png',
       'EV Grid  |  Charging data ERD',
       'Identity, vehicles, spatial search, connectors, reservations, and sessions',
       3030, 2100)
render(BLOCKS[1], partner, HERE/'EV_Grid_Partner_ERD.png',
       'EV Grid  |  Partner data ERD',
       'Applications, approved resources, publication, calendars, and organizations',
       3030, 2680)
