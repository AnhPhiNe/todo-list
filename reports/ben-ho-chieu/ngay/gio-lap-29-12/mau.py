# so dòng giờ dưới thuyền: hiện tại và mẫu (chỉ đổi chữ trên trang, chưa sửa mã). Cần `npx vite --port 5341`.
import io,sys
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
from playwright.sync_api import sync_playwright
O=Path(__file__).parent;SC=sys.argv[1]
CA=[('còn lâu','2026-12-29T12:26:00','1 giờ 34 phút nữa'),('sắp tới','2026-12-29T13:40:00','Bắt đầu lúc 14:00'),('đã lỡ','2026-12-29T14:50:00','Đã lỡ 50 phút')]
f=ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf',22)
with sync_playwright() as p:
  b=p.chromium.launch(channel='chrome',args=['--use-angle=d3d11'])
  def mo(w,h,mb,gio=None):
    c=b.new_context(viewport={'width':w,'height':h},has_touch=mb,is_mobile=mb,device_scale_factor=1.5)
    c.add_init_script("for(const k of ['nhip-welcomed','nhip-install-dismissed','nhip-nhac-hoi'])localStorage.setItem(k,'1')")
    g=c.new_page()
    if gio: g.clock.set_fixed_time(gio)
    return c,g
  A=[]
  for t,gio,chu in CA:
    c,g=mo(384,832,True,gio);g.goto('http://127.0.0.1:5341/hom-nay')
    g.wait_for_selector('.hn-when',timeout=15000);g.wait_for_timeout(7000)
    print(t,'|',g.evaluate("document.querySelector('.hn-when')?.textContent"),'|',g.evaluate("[...document.querySelectorAll('.hn-hits button')].map(b=>b.className+':'+b.querySelector('b')?.textContent)"))
    A.append((t+', hiện tại',Image.open(io.BytesIO(g.screenshot())).convert('RGB')))
    if chu: g.evaluate("t=>document.querySelector('.hn-when').textContent=t",chu);A.append((t+', mẫu',Image.open(io.BytesIO(g.screenshot())).convert('RGB')))
    c.close()
  h=900;w=int(h*384/832);o=Image.new('RGB',((w+16)*len(A)+16,h+60),'#10142e');d=ImageDraw.Draw(o)
  for i,(t,a) in enumerate(A): x=16+i*(w+16);d.text((x,14),t,font=f,fill='#ffd2a1');o.paste(a.resize((w,h),Image.LANCZOS),(x,48))
  o.save(O/'dien-thoai.jpg',quality=90)
  c,g=mo(1280,720,False);g.goto('http://127.0.0.1:5341/hom-nay');g.wait_for_timeout(7000);g.screenshot(path=SC+'/ga/mt.png');c.close()
  B=[]
  for w,h in ((384,832),(360,640)):
    c,g=mo(w,h,True);g.goto('http://127.0.0.1:5341/xep-hang');g.wait_for_timeout(5000);B.append(Image.open(io.BytesIO(g.screenshot())).convert('RGB').resize((int(700*w/h),700)));c.close()
  m=Image.open(SC+'/ga/mt.png').convert('RGB').resize((1244,700));B.append(m)
  o=Image.new('RGB',(sum(i.width+8 for i in B),700));x=0
  for i in B:o.paste(i,(x,0));x+=i.width+8
  o.save(SC+'/ga/xhdn.png');b.close()
