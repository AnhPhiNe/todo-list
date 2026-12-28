from tl.tl import *
CSS="""
.tb{display:grid;gap:9px;margin:0;padding:2px 0;list-style:none}
.tro .tb li::before,.tb li::marker{content:none!important}.tb li{list-style:none;padding:0!important;margin:0!important;display:flex;align-items:center;gap:10px;font:500 15.5px/1.35 var(--sans);color:#fff}
.tb li i{flex:none;display:grid;place-items:center;width:18px;height:18px;border-radius:50%;box-sizing:border-box;border:1.5px solid #ffffff59}
.tb li.x{color:var(--soft)}.tb li.x i{border:0;background:#ffd2a1;color:#1c2148}.tb li.x svg{width:12px;height:12px}
.tb li.c{color:#ffffff8c}.tb li.d i{border-color:#ffffff3d;border-top-color:var(--acc)}
.tro .tro-think.moi{align-items:flex-start;padding:12px 20px 14px 12px}.moi p{margin:11px 0 0;font:400 14.5px/1.45 var(--sans);color:var(--soft)}
.dangx{display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:0 12px;border:0;border-radius:11px;background:#ffffff1c;color:#fff;font:600 14.5px var(--sans);white-space:nowrap}
.dangx i{width:15px;height:15px;border-radius:50%;box-sizing:border-box;border:2px solid #ffffff3d;border-top-color:var(--acc)}
.xongx{position:fixed;z-index:60;left:8px;right:8px;top:8px;display:flex;align-items:center;gap:12px;padding:9px 9px 9px 14px;border-radius:16px;background:#1d2455;box-shadow:inset 0 0 0 1px #ffffff2e,0 14px 34px -12px #000c;color:#fff}
.xongx>span{flex:1;min-width:0}.xongx b{display:block;font:600 15.5px/1.35 var(--sans)}.xongx small{display:block;font:400 14px/1.35 var(--sans);color:#e3dbec}
.xongx button{flex:none;min-height:46px;padding:0 16px;border:0;border-radius:11px;background:var(--nut);color:var(--nutInk);font:600 15px var(--sans)}
@media (max-width:350px){.dangx{padding:0 10px;font-size:0;gap:0}.xongx small{display:none}}
"""
import sys
w,h=int(sys.argv[1]),int(sys.argv[2])
with sync_playwright() as p:
  m=T(p,w=w,h=h,t=1250);g=m.g
  k=buoc('get_calendar')+[[250,'step',{'tool':'find_free_slots','phase':'start'}],[9000,'step',{'tool':'find_free_slots','phase':'end','ok':True}]]+chu('Mình xếp xong 3 việc vào ngày mai.')+[[80,'proposal',{'thread_id':'th1','ops':HAI}]]+het('Mình xếp xong 3 việc vào ngày mai.',True)
  m.nhan('Mai nộp hồ sơ học bổng, gọi khách, ôn Giải tích 2 tiếng',k,cho=2500);g.screenshot(path=f'ga/c-{w}-0.png')
  # mau
  g.goto(f'{B}/hop-viec?reset=1&d=2026-12-28&t=1250');m.cho(1500);g.evaluate("()=>{for(const k of Object.keys(localStorage))if(k.includes('tro-ly'))localStorage.removeItem(k)}");m.mo();m.nhan('Mai nộp hồ sơ học bổng, gọi khách, ôn Giải tích 2 tiếng',k,cho=2300);g.add_style_tag(content=CSS)
  g.evaluate("""()=>{const t=document.querySelector('.tro-think');t.classList.add('moi');t.querySelector('div:last-child').innerHTML=`<ul class="tb"><li class="x"><i><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.500"><path d="M5 12l5 5 9-10"/></svg></i>Đã xem lịch của bạn</li><li class="d"><i></i>Đang tìm giờ trống</li><li class="c"><i></i>Kiểm lại rồi gửi bạn duyệt</li></ul><p>Thường dưới nửa phút. Bạn cứ sang trang khác, xong Nhịp báo.</p>`}""");m.cho(300);g.screenshot(path=f'ga/c-{w}-1.png')
  for v in (2,3):
    g.goto(f'{B}/hom-nay?d=2026-12-28&t=1250');m.cho(3500);[b.click() for b in g.get_by_role('button',name='Không, cảm ơn').all()];m.cho(700);g.add_style_tag(content=CSS)
    if v==2:g.evaluate("""()=>{const b=document.querySelector('.m-head [aria-label="Trợ lý Nhịp"],[aria-label="Trợ lý Nhịp"]');const n=document.createElement('button');n.className='dangx';n.innerHTML='<i></i>Đang xếp';b.replaceWith(n)}""")
    else:g.evaluate("""()=>{const n=document.createElement('div');n.className='xongx';n.innerHTML='<span><b>Đã xếp xong 3 việc</b><small>Chưa lưu, chờ bạn duyệt</small></span><button>Xem</button>';document.body.append(n)}""")
    m.cho(300);g.screenshot(path=f'ga/c-{w}-{v}.png')
  if w==390:
    A='data:image/svg+xml;base64,'+__import__('base64').b64encode(open('C:/Users/A Fee/Desktop/Workspace/nhip-app/.claude/worktrees/ra-giao-dien-27-12-64b517/public/logo/toi.svg','rb').read()).decode()
    g.set_content(f'<body style="margin:0;height:100vh;background:linear-gradient(#1b2030,#0c0f18);font-family:Roboto,Segoe UI,sans-serif;color:#fff"><p style="margin:0;padding:120px 0 26px;text-align:center;font-size:64px;font-weight:300">10:32</p><div style="margin:0 12px;padding:14px 16px 8px;border-radius:24px;background:#2a2f3d"><div style="display:flex;align-items:center;gap:12px"><img src="{A}" width="40" height="40" style="border-radius:50%"><div><b style="font-size:16px;font-weight:600">Đã xếp xong 3 việc cho ngày mai</b><div style="margin-top:3px;font-size:14.5px;color:#d5d9e4">Chưa lưu. Chạm để xem và duyệt.</div></div></div><div style="padding:14px 0 8px 52px;font-size:15px;font-weight:600;color:#ffd2a1">Xem và duyệt</div></div>');m.cho(500);g.screenshot(path='ga/c-390-4.png')
  print(m.js);m.b.close()
