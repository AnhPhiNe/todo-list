# bảng xếp hạng đông người bằng mã hiện tại (chưa sửa gì). Cần `npx vite --port 5341`.
import io,sys
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
from playwright.sync_api import sync_playwright
import importlib.util
O=Path(__file__).parent
src=(O/'mau.py').read_text(encoding='utf8');DAT=src.split("DAT='''")[1].split("'''")[0]
T=['Lan','Minh Khoa','Thuyền Xanh','Hà My','Sóng Êm','Quốc Bảo','Mây Trôi','Ngọc Anh','Tuấn','Đèn Khuya','Phương Linh','Gió Sớm','Hải Đăng','Trăng Bạc','Bích Ngọc','Lá Hồng','Văn Đức','Sao Mai','Nắng Nhỏ','Thảo Vy']
def bang(n,toi):
  r=[];k=0
  for i in range(n):
    m=1500-i*68-(i*i)%23
    if i+1==toi: r.append(('me',m,3))
    else: r.append((T[k%20],m,max(0,7-i//3)));k+=1
  return r
CA=[('20 người, bạn hạng 2',bang(20,2),0),('20 người, bạn hạng 5',bang(20,5),0),('20 người, bạn hạng 15',bang(20,15),0),('Bạn hạng 15, cuộn xuống',bang(20,15),420)]
kho=tuple(map(int,sys.argv[1].split('x')))
with sync_playwright() as p:
  b=p.chromium.launch(channel='chrome',args=['--use-angle=d3d11']);A=[]
  for nhan,ds,cuon in CA:
    c=b.new_context(viewport={'width':kho[0],'height':kho[1]},has_touch=True,is_mobile=True,device_scale_factor=2)
    c.add_init_script("for(const k of ['nhip-welcomed','nhip-install-dismissed','nhip-nhac-hoi'])localStorage.setItem(k,'1')")
    g=c.new_page();g.goto('http://127.0.0.1:5341/xep-hang');g.wait_for_timeout(5000);g.evaluate(DAT,[ds,'focus']);g.wait_for_selector('.xh-th',timeout=9000);g.wait_for_timeout(1800)
    if cuon: g.evaluate("y=>document.querySelector('.xh').scrollTo(0,y)",cuon);g.wait_for_timeout(900)
    A.append((nhan,Image.open(io.BytesIO(g.screenshot())).convert('RGB')));c.close()
  b.close()
h=900;f=ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf',24);w=int(h*kho[0]/kho[1]);o=Image.new('RGB',((w+18)*len(A)+18,h+70),'#10142e');d=ImageDraw.Draw(o)
for i,(t,a) in enumerate(A): x=18+i*(w+18);d.text((x,16),t,font=f,fill='#ffd2a1');o.paste(a.resize((w,h),Image.LANCZOS),(x,58))
o.save(O/'dong-nguoi.jpg',quality=90)
