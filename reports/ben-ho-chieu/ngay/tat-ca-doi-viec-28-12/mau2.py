from th import *
import base64,io,sys
from PIL import Image
R='C:/Users/A Fee/Desktop/Workspace/nhip-app/.claude/worktrees/ra-giao-dien-27-12-64b517/public/'
def uri(i,q=86):
  b=io.BytesIO();i.convert('RGB').save(b,'JPEG',quality=q);return 'data:image/jpeg;base64,'+base64.b64encode(b.getvalue()).decode()
PH=uri(Image.open('ga/x.jpg').crop((380,120,960,440)))
CSS="""
.kz{display:flex;flex-direction:column;gap:12px}
.kz button{font:inherit;color:#fff;border:0;background:none;text-align:left;cursor:pointer;padding:0}
.kz .tam{border-radius:18px;overflow:hidden;background:linear-gradient(var(--panel),var(--panel)),color-mix(in srgb,var(--scrim) 80%,transparent);box-shadow:inset 0 0 0 1px var(--panelEdge)}
.kz .tt{position:relative;display:flex;align-items:flex-end;justify-content:space-between;gap:12px;min-height:120px;padding:14px;background:linear-gradient(90deg,#0b1030e0,#0b103070 60%,#0b103020),url(/ho/night-900.webp) 50% 74%/150% auto}
.kz .tt b{display:block;font:400 27px/1.15 var(--serif)}
.kz .tt small{display:block;margin-top:5px;font-size:15px;color:#efe8f4}
.kz .tt .v{display:block;width:150px;height:5px;margin-top:11px;border-radius:5px;background:#ffffff38}.kz .tt .v i{display:block;height:100%;border-radius:5px;background:var(--acc)}
.kz .tt .go{flex:none;min-height:46px;padding:0 17px;border-radius:12px;background:var(--nut);color:var(--nutInk);font:600 15.5px var(--sans)}
.kz .hai{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.kz .hai button{display:block;width:100%}
.kz .hai img,.kz .hai .hg{display:block;width:100%;height:74px;object-fit:cover}
.kz .hai span{display:block;padding:9px 13px 12px}
.kz .hai b{display:block;font:600 16px/1.3 var(--sans)}.kz .hai small{display:block;font-size:14.5px;color:#e3dbec;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kz .hg{display:flex!important;align-items:flex-end;justify-content:center;gap:7px;padding:0!important;background:linear-gradient(#26306d,#1b2256)}
.kz .hg i{display:grid;place-items:center;width:32px;border-radius:7px 7px 0 0;font:400 19px var(--serif);color:#1c2148}
.kz .ds button{position:relative;display:grid;grid-template-columns:22px minmax(0,1fr) auto;align-items:center;gap:13px;width:100%;min-height:58px;padding:8px 14px}
.kz .ds button+button::before{content:'';position:absolute;left:49px;right:14px;top:0;height:1px;background:#ffffff1a}
.kz .ds svg{color:var(--hue)}
.kz .ds b{display:block;font:600 16px/1.3 var(--sans)}.kz .ds small{display:block;font-size:14.5px;line-height:1.35;color:#e3dbec;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kz .ds small.a{color:var(--acc)}
.kz .ds .kh-hinh{margin:0;height:auto}.kz .ds .them{font:600 14.5px var(--sans);color:var(--acc)}
.kz .ds .ph{width:104px;display:flex;align-items:center;gap:8px}.kz .ds .ph .kh-vach{flex:1;width:auto}.kz .ds .ph em{font-style:normal}.kz .ds em{font:600 14px var(--sans)}
.kz .ds .vit{width:30px;margin-left:-5px;display:grid}.kz .ds .vit svg{width:32px;height:32px}.kz .tt>button:first-child{min-width:0}.kz .tt .v{max-width:100%}
@media (max-width:350px){.kz .tt .go{padding:0 13px}.kz .tt .go s{display:none}}
/* hộp dời */
.dz{list-style:none;margin:0;padding:0}.dz>li{padding:9px 0;border-bottom:1px solid #ffffff1a}.dz>li:last-child{border:0}
.dz .h{display:flex;align-items:center;gap:12px}.dz .h>div{flex:1;min-width:0}
.dz b{display:block;font:600 16px/1.3 var(--sans);color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dz small{display:block;font:400 14.5px/1.35 var(--sans);color:var(--soft)}
.dz .g{flex:none;display:flex;align-items:center;gap:8px;min-height:44px;padding:0 12px;border:0;border-radius:11px;background:#ffffff17;color:#fff;font:600 15px var(--sans)}
.dz .g svg{width:16px;height:16px;opacity:.85}.dz .mo .g{background:#ffffff2b}
.dz .cluc{padding:12px 0 4px}
.dz .bo{border:0;background:none;min-height:40px;padding:0;color:#fff;font:500 15px var(--sans);text-decoration:underline;text-underline-offset:4px;text-decoration-color:#ffffff66}
.dz-ten{margin:0 0 2px;font:600 17px/1.35 var(--sans);color:#fff}.u-sheet-b>.dz-ten+.dz-cu{margin:-8px 0 0;font:400 15px/1.4 var(--sans);color:var(--soft)}
"""
KH="""([PH,moi])=>{const ic=[...document.querySelectorAll('.kh-o svg')].map(s=>s.outerHTML),old=document.querySelector('.kh-luoi'),phu=document.querySelector('.kh-phu'),h=[...document.querySelectorAll('.kh-o .kh-hinh')].map(e=>e.innerHTML);
const r=(i,hue,b,s,a,x)=>`<button style="--hue:${hue}">${ic[i]}<span><b>${b}</b><small class="${a?'a':''}">${s}</small></span>${x}</button>`;
const vit=document.querySelector('.kh-vit').outerHTML;const z=document.createElement('div');z.className='kz';z.innerHTML=`
<div class="tam tt"><button><b>Tập trung</b><small>${moi?'Hôm nay 30 / 120 phút':'Hôm nay 75 / 120 phút'}</small><span class="v"><i style="width:${moi?25:62}%"></i></span></button><button class="go"><s style="text-decoration:none">Bắt đầu </s>25 phút</button></div>
<div class="hai"><button class="tam"><img src="${PH}"><span><b>Học cùng bạn</b><small>${moi?'Rủ bạn vào phòng':'4 bạn đang học'}</small></span></button>
<button class="tam"><span class="hg"><i style="height:44px;background:#c9d2ee">2</i><i style="height:64px;background:#ffd2a1">1</i><i style="height:32px;background:#e2a789">3</i></span><span><b>Xếp hạng</b><small>${moi?'Bạn đang có tên':'Ai chăm nhất tuần'}</small></span></button></div>
<div class="tam ds"><button><span class="vit">${vit}</span><span><b>Trợ lý Nhịp</b><small>Nhắn để xếp lịch</small></span></button>${moi?r(0,'#8fd3c0','Thói quen','Chưa có thói quen nào',0,'<span class="them">Thêm</span>'):r(0,'#8fd3c0','Thói quen','Còn 2 hôm nay',1,`<span class="kh-hinh">${h[0]}</span>`)}
${moi?r(1,'#f3a9b9','Mục tiêu','Chưa có mục tiêu nào',0,'<span class="them">Thêm</span>'):r(1,'#f3a9b9','Mục tiêu','Chạy 5 km không nghỉ',0,`<span class="kh-hinh ph">${h[1]}</span>`)}
${r(2,'#c3b0ec','Nhật ký','Hôm nay chưa viết',1,moi?'<span class="them">Viết</span>':`<span class="kh-hinh">${h[2]}</span>`)}
${r(3,'#9cc4f0','Nhìn lại',moi?'Tuần này 30 phút':'Tuần này 1 giờ 15',0,`<span class="kh-hinh">${h[3]}</span>`)}</div>`;
old.replaceWith(z);z.querySelectorAll('.ds .kh-hinh').forEach(e=>e.style.setProperty('--hue',e.parentElement.style.getPropertyValue('--hue')));if(moi)phu.querySelectorAll('.kh-cai').forEach(e=>e.remove())}"""
but='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20l1-4L16.500 4.500l3 3L8 19z"/></svg>'
w,h=int(sys.argv[1]),int(sys.argv[2])
with sync_playwright() as p:
  m=May(p,w=w,h=h,t=1250);g=m.g;q='?d=2026-12-28&t=1250&phongthu=1&xephang=co'
  for moi in (0,1):
    g.goto(f'{B}/khac{q}');m.cho(2500);g.add_style_tag(content=CSS);g.evaluate(KH,[PH,moi]);m.cho(400);g.screenshot(path=f'ga/k-{w}-{moi}.png')
    print(g.evaluate("[document.querySelector('.kh').scrollHeight,document.querySelector('.kh').clientHeight,[...document.querySelectorAll('.kz small,.kz b')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.textContent)]"))
  # lay khuon chon luc that trong app
  g.goto(f'{B}/lich{q}');m.cho(2500);g.evaluate("()=>[...document.querySelectorAll('.ev[data-id]')].find(e=>e.textContent.includes('Đi chợ')).click()");m.cho(900)
  g.locator('.tm-act',has_text='Dời').first.click();m.cho(900);g.get_by_text('Chọn giờ khác').click();m.cho(900)
  g.locator('.cluc button',has_text='Mai').first.click();m.cho(500);g.locator('.cluc .trong button').first.click();m.cho(400);C=g.evaluate("document.querySelector('.cluc').outerHTML")
  for v in ('mot','nhieu','mo'):
    g.goto(f'{B}/lich{q}');m.cho(2300);g.add_style_tag(content=CSS);g.get_by_role('button',name='việc bị lỡ').first.click();m.cho(900)
    g.evaluate("""([v,C,but])=>{const s=document.querySelector('.m-sheet-surface'),b=s.querySelector('.u-sheet-b'),L=[...s.querySelectorAll('.lc-doi li')].slice(3).map(l=>[l.querySelector('b').textContent,l.querySelector('span').textContent.split('–')[0],l.querySelector('strong').textContent.split('–')[0]]),n=s.querySelector('.u-btn--primary');
    const hoa=t=>t[0].toUpperCase()+t.slice(1),gio=n.querySelector('span')||n;
    if(v=='mot'){s.querySelector('h2').textContent='Dời việc lỡ';b.innerHTML=`<p class="dz-ten">Học 20 từ vựng</p><p class="dz-cu">Lỡ hôm nay 15:30</p>${C.replace('08:45','08:20')}`;gio.textContent='Dời sang mai 08:00'}
    else{s.querySelector('h2').textContent='Dời 5 việc lỡ';b.innerHTML='<ul class="dz">'+L.map((l,i)=>`<li class="${v=='mo'&&i==1?'mo':''}"><div class="h"><div><b>${l[0]}</b><small>Lỡ ${l[1]}</small></div><button class="g">${v=='mo'&&i==1?'Mai 08:00':hoa(l[2])}${but}</button></div>${v=='mo'&&i==1?C.replace('08:45','09:00')+'<button class="bo">Không dời việc này</button>':''}</li>`).join('')+'</ul>';gio.textContent='Dời 5 việc'}}""",[v,C,but]);m.cho(400)
    g.screenshot(path=f'ga/d-{w}-{v}.png')
  print(m.js);m.b.close()
