from th import *
from PIL import Image,ImageDraw,ImageFont
CSS=""".r3Viec .lo .hg.hg{min-height:0;padding:12px 0 0}
.r3Viec .lo .hg u{border:0!important;background:#ff9d8a!important;opacity:.75}
.r3Viec .lo .hg .num{color:var(--ink)!important}
.lochan{display:flex;align-items:center;justify-content:space-between;gap:6px 14px;margin-top:10px}
.lochan p{margin:0;flex:1;min-width:0;font:400 14.5px/1.4 var(--sans);color:var(--soft);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lochan button{flex:none;min-height:44px;padding:0 16px;border:0;border-radius:11px;background:#ffffff17;color:#fff;font:600 15px var(--sans);white-space:nowrap}"""
JS="""([b,s,n,p,w])=>{const l=document.querySelector('.r3Viec .lo');l.querySelector('.hg b').textContent=b;l.querySelector('.hg .num').textContent=p;l.querySelector('.hg u').style.width=w;l.querySelector('.sua')?.remove();l.querySelector('.lochan')?.remove();l.insertAdjacentHTML('beforeend',`<div class="lochan"><p>${s}</p><button>${n}</button></div>`)}"""
ft=ImageFont.truetype('C:/Windows/Fonts/segoeuib.ttf',26)
with sync_playwright() as p:
  for w,h in ((1440,900),(390,844),(320,700)):
    m=May(p,w=w,h=h,t=1250);g=m.g;g.goto(f'{B}/nhin-lai?k=tuan&d=2026-12-28&t=1250');m.cho(2500)
    if not g.locator('.r3Viec .lo').count(): g.goto(f'{B}/nhin-lai?k=tuan&d=2026-12-27&t=1250');m.cho(2500)
    l=g.locator('.r3Viec .lo');S=g.locator('.vSec:has(.lo)').first if g.locator('.vSec:has(.lo)').count() else l
    print(w,l.count(),l.inner_text()[:120].replace('\n',' | '));S.scroll_into_view_if_needed();S.screenshot(path=f'ga/ma-{w}-0.png');g.add_style_tag(content=CSS)
    g.evaluate(JS,['1 việc đã xếp mà chưa làm','Rà soát biểu đồ báo cáo','Xếp sang tuần tới','20p','27%']);S.screenshot(path=f'ga/ma-{w}-1.png')
    g.evaluate(JS,['5 việc đã xếp mà chưa làm','Rà soát biểu đồ, Đi chợ, Học từ vựng','Xếp sang tuần tới','2h','100%']);S.screenshot(path=f'ga/ma-{w}-2.png')
    print(g.evaluate("[document.documentElement.scrollWidth,innerWidth]"),m.js);m.b.close()
def ghep(w,ra):
  im=[Image.open(f'ga/ma-{w}-{i}.png').convert('RGB') for i in range(3)];W=sum(i.width+30 for i in im)+30;H=max(i.height for i in im)+70
  o=Image.new('RGB',(W,H),'#10142e');d=ImageDraw.Draw(o);x=30
  for t,i in zip(('Đang có','Mẫu: một việc','Mẫu: nhiều việc'),im): d.text((x,16),t,font=ft,fill='#ffd2a1');o.paste(i,(x,58));x+=i.width+30
  o.save(ra)
ghep(1440,'ga/mau-may-tinh.png');ghep(390,'ga/mau-dien-thoai.png')
