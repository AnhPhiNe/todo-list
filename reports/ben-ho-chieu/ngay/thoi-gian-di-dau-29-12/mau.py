# mẫu "Thời gian đi đâu" ở Nhìn lại, kiểu Ngày: chèn vào app đang chạy (`npx vite --port 5341`), chưa sửa mã
import io,sys
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
from playwright.sync_api import sync_playwright
O=Path(__file__).parent
IT=dict(focus=[('Tập trung tự do',3,0)],lo=[('Nộp hồ sơ',30,480),('Học 20 từ vựng',20,540)])
NH=dict(focus=[('Ôn đề cương Giải tích',75,1),('Đọc chương 4 Kinh tế vi mô',40,1),('Bài tập nhóm',25,1),('Từ vựng tiếng Anh',20,1),('Viết báo cáo thực tập',50,2),('Trả lời email',10,2),('Tập trung tự do',15,0)],lo=[('Nộp hồ sơ xin học bổng cho phòng đào tạo',30,480),('Học 20 từ vựng',20,540),('Gọi điện chốt lịch với nhóm',15,560),('Dọn bàn học',15,600),('Chạy bộ',30,360)])
DAT="""async d=>{const {useStore}=await import('/src/store/store.ts');const {today}=await import('/src/lib/time.ts');const t=today();const s=useStore.getState();const L=s.data.labels;const base=s.data.tasks[0];
useStore.setState({data:{...s.data,habits:s.data.habits.slice(0,2),focus:d.focus.map(([title,minutes,l],i)=>({id:'fth'+i,date:t,start:400+i*20,minutes,title,labelId:L[l%L.length].id})),tasks:d.lo.map(([title,duration,start],i)=>({...base,id:'l'+i,title,duration,start,date:t,status:'scheduled',goalId:undefined,labelId:L[i%L.length].id}))}})}"""
CSS="""
.moi{list-style:none;margin:2px 0 0;padding:0}
.moi>li{padding:11px 0 12px}
.moi>li+li{border-top:1px solid var(--ds-ke)}
.moi .d{display:flex;align-items:baseline;gap:12px;font-size:16.5px;font-weight:600;color:#fff}
.moi .d b{flex:1;min-width:0;font-weight:600;overflow-wrap:anywhere}
.moi .th{display:block;height:10px;margin:8px 0}
.moi .th u{display:block;height:100%;min-width:8px;border-radius:5px;background:var(--c)}
.vc{margin:0;font-size:15px;line-height:1.5;color:#dcd6ee;overflow-wrap:anywhere}
.vc i{font-style:normal;font-weight:600;color:#fff;white-space:nowrap}
.vc button.vc-them{font:inherit;color:#fff;text-decoration:underline;text-underline-offset:4px;background:none;border:0;padding:0;white-space:nowrap;display:inline;min-height:0;line-height:inherit;vertical-align:baseline}
.chua{padding:12px 0 2px;border-top:1px solid var(--ds-ke)}
.chua .d{display:flex;align-items:center;gap:14px;margin-bottom:6px}
.chua .d b{flex:1;min-width:0;font-size:16.5px;font-weight:600;color:#ffc3ae}
.chua .d button{flex:none;min-height:44px;padding:0 16px;border:0;border-radius:11px;background:#ffffff1c;color:#fff;font:600 15px var(--sans)}
.m-nav{display:none!important}
"""
SUA="""css=>{const st=document.createElement('style');st.textContent=css;document.head.append(st);const ul=document.querySelector('.r3Viec');const g=m=>m<60?m+'p':Math.floor(m/60)+'h'+(m%60?String(m%60).padStart(2,'0'):'');
const R=[...ul.children].map(li=>({lo:li.classList.contains('lo'),ten:li.querySelector('.hg>b').textContent,ph:li.querySelector('.hg>.num').textContent,c:li.style.getPropertyValue('--c'),v:[...li.querySelectorAll('.hop li')].map(x=>[...x.children].map(y=>y.textContent))}));
const m=s=>{const a=s.match(/^(?:(\\d+)h)?(?:(\\d+)p?)?$/);return (+(a?.[1]||0))*60+(+(a?.[2]||0))};
const D=R.filter(r=>!r.lo),mx=Math.max(60,...D.map(r=>m(r.ph)));
const cau=v=>v.slice(0,v.length>3?2:3).map(x=>x[0]+(v.length>1?`\u00a0<i class="num">${x[1]}</i>`:'')).join(', ')+(v.length>3?` <button class="vc-them">và ${v.length-2} việc nữa</button>`:'');
let h='<ul class="moi">'+D.map(r=>`<li style="--c:${r.c}"><div class="d"><b>${r.ten}</b><span class="num">${r.ph}</span></div><span class="th"><u style="width:${m(r.ph)/mx*100}%"></u></span><p class="vc">${cau(r.v)}</p></li>`).join('')+'</ul>';
const L=R.find(r=>r.lo);if(L)h+=`<div class="chua"><div class="d"><b>${L.v.length} việc chưa làm</b><button>Dời vào giờ trống</button></div><p class="vc">${cau(L.v)}</p></div>`;
const w=document.createElement('div');w.innerHTML=h;ul.replaceWith(w)}"""
f=ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf',22)
with sync_playwright() as p:
  b=p.chromium.launch(channel='chrome',args=['--use-angle=d3d11'])
  for ten,w,h in [k for k in (('may-tinh',1280,800),('dien-thoai',384,832),('may-nho',360,640)) if k[0]==sys.argv[1]]:
    mb=w<900;A=[]
    for ca,d in (('Ít việc',IT),('Nhiều việc',NH)):
      c=b.new_context(viewport={'width':w,'height':h},has_touch=mb,is_mobile=mb,device_scale_factor=1.5)
      c.add_init_script("for(const k of ['nhip-welcomed','nhip-install-dismissed','nhip-nhac-hoi'])localStorage.setItem(k,'1')")
      g=c.new_page();g.clock.set_fixed_time('2026-12-29T16:00:00');g.goto('http://127.0.0.1:5341/nhin-lai');g.wait_for_selector('.pg-stats',timeout=15000);g.wait_for_timeout(2500);g.evaluate(DAT,d);g.wait_for_selector('.r3Viec .lo');g.add_style_tag(content='.m-nav{display:none!important}');g.wait_for_timeout(400)
      sec=g.locator('.vSec:has(.r3Viec)')
      if not mb: g.locator('.r3Viec .hg').first.hover();g.wait_for_timeout(300)
      A.append((ca+', hiện tại',Image.open(io.BytesIO(sec.screenshot())).convert('RGB')))
      g.mouse.move(5,5);g.evaluate(SUA,CSS);g.wait_for_timeout(300);sec=g.locator('.vSec:has(.moi)')
      print(ten,ca,'tran',g.evaluate("[...document.querySelectorAll('.moi *,.chua *,.vc')].filter(e=>e.scrollWidth>e.clientWidth+1&&getComputedStyle(e).textOverflow!=='ellipsis'&&getComputedStyle(e).display!=='inline').length"))
      A.append((ca+', mẫu',Image.open(io.BytesIO(sec.screenshot())).convert('RGB')));c.close()
    H=max(a.height for _,a in A)+44;o=Image.new('RGB',(sum(a.width+24 for _,a in A)+24,H+16),'#10142e');dr=ImageDraw.Draw(o);x=24
    for t,a in A:dr.text((x,8),t,font=f,fill='#ffd2a1');o.paste(a,(x,44));x+=a.width+24
    o.save(O/f'{ten}.jpg',quality=90)
  b.close()
