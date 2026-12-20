from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps
import textwrap
import zipfile

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(__file__).resolve().parent
ASSETS = ROOT / 'frontend' / 'public'
W = H = 1080
TEAL = '#005B57'
DEEP = '#004D49'
MINT = '#DDF5EF'
PALE = '#F8FBFA'
INK = '#102A36'
MUTED = '#526173'
WHITE = '#FFFFFF'
FONT = Path('C:/Windows/Fonts/segoeui.ttf')
BOLD = Path('C:/Windows/Fonts/segoeuib.ttf')

def font(size, bold=False):
    return ImageFont.truetype(str(BOLD if bold else FONT), size)

def txt(d, xy, value, size, color=INK, bold=False, spacing=10):
    d.multiline_text(xy, value, font=font(size, bold), fill=color, spacing=spacing)

def fit(d, value, max_width, size, bold=False):
    words = value.split()
    lines, line = [], ''
    for word in words:
        trial = (line + ' ' + word).strip()
        if d.textlength(trial, font=font(size, bold)) <= max_width:
            line = trial
        else:
            lines.append(line)
            line = word
    if line: lines.append(line)
    return '\n'.join(lines)

def base(n, dark=False):
    im = Image.new('RGB', (W,H), DEEP if dark else PALE)
    d = ImageDraw.Draw(im)
    if not dark:
        d.ellipse((735,-250,1290,305), fill=MINT)
        d.ellipse((-360,800,260,1420), fill='#EEF8F5')
    logo = Image.open(ASSETS / 'ev-grid-logo-teal.webp').convert('RGB').resize((58,58))
    if dark:
        d.rounded_rectangle((65,62,131,128),radius=17,fill=WHITE)
        logo = logo.resize((50,50))
        im.paste(logo,(73,70))
    else:
        d.rounded_rectangle((65,62,131,128),radius=17,fill=TEAL)
        im.paste(logo,(69,66))
    txt(d,(148,72),'EV GRID',30,WHITE if dark else INK,True)
    d.line((65,1002,1015,1002), fill='#7CAAA6' if dark else '#C9DDDA', width=2)
    txt(d,(65,1020),'EV CHARGING IN PAKISTAN',19,'#BCE4DC' if dark else TEAL,True)
    txt(d,(934,1020),f'{n:02d} / 07',19,'#BCE4DC' if dark else TEAL,True)
    return im,d

def pill(d, x,y,label, dark=False):
    width = int(d.textlength(label,font=font(23,True)))+50
    d.rounded_rectangle((x,y,x+width,y+49),radius=24,fill='#DDF5EF' if dark else '#E4F3EF')
    txt(d,(x+25,y+10),label,23,TEAL,True)

def heading(d, tag, title, desc=None, dark=False):
    pill(d,65,178,tag,dark)
    color = WHITE if dark else INK
    lines = fit(d,title,940,72,True)
    txt(d,(65,262),lines,72,color,True,spacing=4)
    y = 262 + len(lines.splitlines())*88 + 18
    if desc:
        txt(d,(68,y),fit(d,desc,870,31),31,'#D7EDE7' if dark else MUTED,False,spacing=12)
    return y

def card(d,box,title,body,number):
    x1,y1,x2,y2=box
    d.rounded_rectangle(box,radius=28,fill=WHITE,outline='#D7E7E3',width=2)
    d.rounded_rectangle((x1+28,y1+28,x1+85,y1+85),radius=17,fill=MINT)
    txt(d,(x1+46,y1+39),number,26,TEAL,True)
    txt(d,(x1+110,y1+34),title,32,INK,True)
    txt(d,(x1+32,y1+110),fit(d,body,x2-x1-64,25),25,MUTED,spacing=9)

def picture(path, box, radius=36):
    src=Image.open(path).convert('RGB')
    crop=ImageOps.fit(src,(box[2]-box[0],box[3]-box[1]),method=Image.Resampling.LANCZOS)
    mask=Image.new('L',crop.size)
    ImageDraw.Draw(mask).rounded_rectangle((0,0,crop.width,crop.height),radius=radius,fill=255)
    return crop,mask

slides=[]

# 1 — cover
im,d=base(1,True)
pill(d,65,174,'MEET EV GRID',True)
txt(d,(65,267),'Find a charge.\nKeep moving.',77,WHITE,True,spacing=7)
txt(d,(68,484),'Discover and reserve EV charging\nacross Pakistan.',34,'#D7EDE7',spacing=12)
photo,mask=picture(ASSETS/'ev-grid-forecourt.webp',(65,627,1015,955),34)
im.paste(photo,(65,627),mask)
slides.append(im)

# 2 — discovery
im,d=base(2)
heading(d,'FOR EV DRIVERS','Find charging near you','Search by city or area, then explore charging locations on the map.')
card(d,(65,646,1015,899),'Search your area','See charger locations and available connectors before you travel.','01')
slides.append(im)

# 3 — booking
im,d=base(3)
heading(d,'BOOK WITH CONFIDENCE','Reserve your charging slot','Choose a charger and book ahead so you can plan your stop.')
card(d,(65,636,1015,899),'A clear plan for your stop','Review the location and booking details in one place.','02')
slides.append(im)

# 4 — journeys
im,d=base(4)
heading(d,'ON THE ROAD','Plan the next stop','Find charging locations along your route and keep your trip moving.')
d.rounded_rectangle((65,636,1015,905),radius=32,fill=MINT)
d.line((142,775,915,775),fill=TEAL,width=12)
for x,label in [(142,'START'),(528,'CHARGE'),(915,'DESTINATION')]:
    d.ellipse((x-24,751,x+24,799),fill=WHITE,outline=TEAL,width=8)
    txt(d,(x-42 if x<900 else x-85,815),label,19,TEAL,True)
slides.append(im)

# 5 — hosts
im,d=base(5,True)
heading(d,'FOR HOSTS & STATIONS','Put your charger on the map','Share a private charger or list a commercial charging site.',True)
card(d,(65,657,1015,900),'Manage your listing','Set your price and hours. Receive bookings and messages.','03')
slides.append(im)

# 6 — broader platform
im,d=base(6)
heading(d,'MORE TO EXPLORE','One place for your EV journey','Browse the marketplace and explore EV services alongside charging.')
card(d,(65,648,520,902),'Marketplace','Explore EV-related listings.','04')
card(d,(540,648,1015,902),'Services','Find support for EV ownership.','05')
slides.append(im)

# 7 — CTA
im,d=base(7,True)
pill(d,65,174,'START HERE',True)
txt(d,(65,275),'Ready for your\nnext charge?',74,WHITE,True,spacing=7)
txt(d,(68,506),'Explore EV Grid or talk with our team.',31,'#D7EDE7')
d.rounded_rectangle((65,623,1015,798),radius=32,fill=WHITE)
txt(d,(103,665),'ev-grid-eta.vercel.app',42,TEAL,True)
txt(d,(103,730),'hello@evgrid.site',32,INK)
txt(d,(67,857),'For drivers, hosts and charging stations in Pakistan.',27,'#D7EDE7')
slides.append(im)

paths=[]
for i,slide in enumerate(slides,1):
    path=OUT/f'{i:02d}-ev-grid-linkedin.png'
    slide.save(path,optimize=True)
    paths.append(path)
slides[0].save(OUT/'EV-Grid-LinkedIn-Carousel.pdf',save_all=True,append_images=slides[1:],resolution=108.0)
contact=Image.new('RGB',(1080*2,1080*4),'white')
for i,slide in enumerate(slides): contact.paste(slide.resize((1080,1080)),((i%2)*1080,(i//2)*1080))
contact.resize((1080,2160)).save(OUT/'preview.jpg',quality=85)
with zipfile.ZipFile(OUT/'EV-Grid-LinkedIn-PNGs.zip','w',zipfile.ZIP_DEFLATED) as z:
    for path in paths: z.write(path,path.name)
print('Created',len(paths),'slides in',OUT)
