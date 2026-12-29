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
.moi{list-style:none;margin:4px 0 0;padding:0;display:grid;grid-template-columns:fit-content(42%) minmax(0,1fr) auto;column-gap:14px}
.moi>li{display:grid;grid-column:1/-1;grid-template-columns:subgrid;align-items:center;row-gap:1px;padding:7px 0}
.moi b{font-size:16px;font-weight:600;color:#fff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.moi .th{height:10px}
.moi .th u{display:block;height:100%;min-width:8px;border-radius:5px;background:var(--c)}
.moi>li>.num{font-size:16px;font-weight:600;color:#fff;text-align:right}
.moi .vc{grid-column:1/-1;display:flex;align-items:center;gap:10px;margin:0;font-size:14.5px;line-height:1.45;color:#c9c4e2}
.moi .vc span,.chua p{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.moi .vc span{flex:1}
.moi .vc svg{flex:none;width:16px;height:16px;fill:none;stroke:#c9c4e2;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.moi .mo svg{transform:rotate(180deg)}
.moi .ct{grid-column:1/-1;list-style:none;margin:0;padding:0;font-size:14.5px;line-height:1.45;color:#c9c4e2}
.moi .ct li{display:flex;gap:14px;justify-content:space-between;padding:2px 0}
.chua{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;column-gap:14px;margin-top:8px;padding-top:12px;border-top:1px solid var(--ds-ke)}
.chua b{font-size:16px;font-weight:600;color:#fff}
.chua p{grid-row:2;margin:0;font-size:14.5px;line-height:1.45;color:#c9c4e2}
.chua button{grid-column:2;grid-row:1/3;min-height:44px;padding:0 16px;border:0;border-radius:11px;background:#ffffff1c;color:#fff;font:600 15px var(--sans)}
"""
SUA="""([css,mo])=>{const st=document.createElement('style');st.textContent=css;document.head.append(st);const ul=document.querySelector('.r3Viec');const g=m=>m<60?m+'p':Math.floor(m/60)+'h'+(m%60?String(m%60).padStart(2,'0'):'');
const R=[...ul.children].map(li=>({lo:li.classList.contains('lo'),ten:li.querySelector('.hg>b').textContent,ph:li.querySelector('.hg>.num').textContent,c:li.style.getPropertyValue('--c'),v:[...li.querySelectorAll('.hop li')].map(x=>[...x.children].map(y=>y.textContent))}));
const m=s=>{const a=s.match(/^(?:(\\d+)h)?(?:(\\d+)p?)?$/);return (+(a?.[1]||0))*60+(+(a?.[2]||0))};
const D=R.filter(r=>!r.lo),mx=Math.max(60,...D.map(r=>m(r.ph)));
const ten=v=>v.map(x=>x[0]).join(', '),mui='<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>';
let h='<ul class="moi">'+D.map((r,i)=>`<li style="--c:${r.c}"><b>${r.ten}</b><span class="th"><u style="width:${m(r.ph)/mx*100}%"></u></span><span class="num">${r.ph}</span>${mo&&i===0&&r.v.length>1?`<ul class="ct">${r.v.map(v=>`<li><span>${v[0]}</span><span class="num">${v[1]}</span></li>`).join('')}</ul>`:`<p class="vc"><span>${ten(r.v)}</span>${r.v.length>1?mui:''}</p>`}</li>`).join('')+'</ul>';
const L=R.find(r=>r.lo);if(L)h+=`<div class="chua"><b>${L.v.length} việc chưa làm</b><p>${ten(L.v)}</p><button>Dời vào giờ trống</button></div>`;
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
      cu=sec.bounding_box()['height'];g.mouse.move(5,5);g.evaluate("window.__cu=document.querySelector('.r3Viec').outerHTML")
      for mo in ((False,True) if ca=='Nhiều việc' else (False,)):
        g.evaluate("()=>{const x=document.querySelector('.moi')?.parentElement;if(x)x.outerHTML=window.__cu}");g.evaluate(SUA,[CSS,mo]);g.wait_for_timeout(300);sec=g.locator('.vSec:has(.moi)')
        print(ten,ca,'mo' if mo else '','cao',round(cu),'->',round(sec.bounding_box()['height']))
        A.append((ca+(', mẫu, bấm mở Công việc' if mo else ', mẫu'),Image.open(io.BytesIO(sec.screenshot())).convert('RGB')))
      c.close()
    H=max(a.height for _,a in A)+44;o=Image.new('RGB',(sum(a.width+24 for _,a in A)+24,H+16),'#10142e');dr=ImageDraw.Draw(o);x=24
    for t,a in A:dr.text((x,8),t,font=f,fill='#ffd2a1');o.paste(a,(x,44));x+=a.width+24
    o.save(O/f'{ten}.jpg',quality=90)
  b.close()
