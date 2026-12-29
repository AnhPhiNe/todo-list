# mẫu: Xếp hạng lúc mới có 1 đến 3 người. Chạy khi có `npx vite --port 5341`. Không sửa mã app.
import io,sys
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
from playwright.sync_api import sync_playwright
O=Path(__file__).parent
CSS='''
@media (max-width:900px){
 .xh.it .xh-ho{flex:1 1 auto;height:auto;min-height:150px;position:relative;top:auto}
 .xh.it .xh-th.rong{display:none}
 .xh.it .xh-ds{flex:none;padding:22px 20px calc(92px + env(safe-area-inset-bottom))}
 .xh.it .xh-ds>ol,.xh.it .xh-it{display:none}
 .xh.it[data-n="1"] .xh-th.t1{--w:min(190px,50cqw,calc((100cqh - 64px)*.6));bottom:5cqh}
 .xh.it[data-n="1"] .xh-th .ten b{font-size:20px}.xh.it[data-n="1"] .xh-th .ten{font-size:17px}
 .xh.it[data-n="2"] .xh-th.t1{--w:min(150px,40cqw,calc((100cqh - 64px)*.54));left:32%;bottom:4cqh}.xh.it[data-n="2"] .xh-th.t2{--w:min(118px,31cqw,calc((100cqh - 64px)*.42));left:76%;bottom:17cqh}
 .xh.it[data-n="3"] .xh-th.t1{--w:min(140px,36cqw,calc((100cqh - 64px)*.52));bottom:3cqh}.xh.it[data-n="3"] .xh-th.t2{--w:min(108px,28cqw,calc((100cqh - 64px)*.38));bottom:22cqh}.xh.it[data-n="3"] .xh-th.t3{--w:min(104px,27cqw,calc((100cqh - 64px)*.36));bottom:17cqh}
 .xh-loi{display:grid;gap:4px;text-align:center}
 .xh-loi b{font:400 27px/1.2 var(--serif);text-wrap:balance}
 @media (max-width:374px),(max-height:700px){.xh.it .xh-ds{padding-top:14px}.xh-loi b{font-size:22px}.xh-loi div{margin-top:10px}.xh.it .xh-th .ten b{font-size:15px!important}.xh.it .xh-th .ten{font-size:13.5px!important}}
 .xh-loi p{font-size:16px;color:#e6e6f6;text-wrap:balance}
 .xh-loi div{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:16px}
 .xh-loi button{min-height:50px;border-radius:12px;font:600 16px var(--sans)}
 .xh-loi .c{background:#fff1dc;color:#1c2350}.xh-loi .p{background:#ffffff1c;color:#fff}
}'''
NG=[('Lan',95,2),('me',70,0),('Minh Khoa',25,1)]
DAT='''async([ds,loai])=>{const m=await import('/src/store/xepHang.ts');m.datMayBang(async()=>({data:null,error:{code:'x'}}));const rows=ds.map((r,i)=>({id:'r'+i,n:i+1,name:r[0]==='me'?'Thuyền Sớm':r[0],rank:r[2],score:r[1],minutes:r[1],me:r[0]==='me',reported:false}));const T={tai:'xong',toi:{joined:true,name:'Thuyền Sớm',admin:false,banned:false,renamed:false,waiting:0},bang:{focus:{rows,up:0,today:'2026-12-29',luc:Date.now()},steady:{rows,up:0,today:'2026-12-29',luc:Date.now()}},gia:true};m.useXepHang.setState(T);window.__giu=setInterval(()=>{if(m.useXepHang.getState().tai!=='xong')m.useXepHang.setState(T)},50)}'''
SUA='''([css,ten,phu])=>{const x=document.querySelector('.xh');const n=x.querySelectorAll('.xh-th:not(.rong)').length;x.classList.add('it');x.dataset.n=n;const s=document.createElement('style');s.textContent=css;document.head.append(s);const d=document.createElement('div');d.className='xh-loi';d.innerHTML=`<b>${ten}</b><p>${phu}</p><div><button class="${n>1?'c':'p'}">Học một phiên</button><button class="${n>1?'p':'c'}">Rủ bạn bè</button></div>`;x.querySelector('.xh-ds').prepend(d)}'''
CA=[('1 người',[('me',10,0)],'Bạn đang dẫn đầu','Tuần này mới có mình bạn trên bảng.'),
 ('2 người',NG[:2],'Còn 26 phút nữa là vượt Lan','Bảng tuần này mới có 2 người.'),
 ('3 người',NG,'Còn 26 phút nữa là vượt Lan','Bảng tuần này mới có 3 người.')]
def chay(kho):
  with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome',args=['--use-angle=d3d11']);A=[]
    for i,(nhan,ds,ten,phu) in enumerate(CA):
      for sau in ((0,1) if i==0 else (1,)):
        c=b.new_context(viewport={'width':kho[0],'height':kho[1]},has_touch=True,is_mobile=True,device_scale_factor=2,reduced_motion='no-preference')
        c.add_init_script("for(const k of ['nhip-welcomed','nhip-install-dismissed','nhip-nhac-hoi'])localStorage.setItem(k,'1');localStorage.setItem('nhip-canh','night')")
        g=c.new_page();g.goto('http://127.0.0.1:5341/xep-hang');g.wait_for_timeout(5500);g.evaluate(DAT,[ds,'focus']);g.wait_for_selector('.xh-th',timeout=9000)
        if sau: g.evaluate(SUA,[CSS,ten,phu])
        g.wait_for_timeout(2200)
        tr=g.evaluate("[...document.querySelectorAll('.xh *')].filter(e=>e.scrollWidth>e.clientWidth+1&&getComputedStyle(e).overflowX!=='visible').map(e=>e.className)")
        print(kho,nhan,'sau' if sau else 'truoc','tran',tr);A.append((('Mẫu, ' if sau else 'Hiện tại, ')+nhan,Image.open(io.BytesIO(g.screenshot())).convert('RGB')));c.close()
    b.close()
  h=900;f=ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf',26);w=int(h*kho[0]/kho[1]);o=Image.new('RGB',((w+18)*len(A)+18,h+70),'#10142e');d=ImageDraw.Draw(o)
  for i,(t,a) in enumerate(A): x=18+i*(w+18);d.text((x,16),t,font=f,fill='#ffd2a1');o.paste(a.resize((w,h),Image.LANCZOS),(x,58))
  o.save(O/f'dien-thoai-{kho[0]}.jpg',quality=90)
chay(tuple(map(int,sys.argv[1].split('x'))))
