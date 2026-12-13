const art={dawn:'dawn.png',day:'day.png',rain:'rain.png',sunset:'../ngang.png',night:'night.png'}
const hello={dawn:'Ngày mới rồi,',day:'Chào buổi sáng,',rain:'Mưa rồi,',sunset:'Chiều chậm lại,',night:'Tối rồi,'}
const showSettings=settings
settings=function(){
 showSettings()
 const old=$('content').querySelector('a')
 old.href='index.html';old.textContent='Xem tất cả bản phác thảo'
 $('content').insertAdjacentHTML('afterbegin','<button class=setting onclick="scenePanel()">'+icon('sun')+'Đổi cảnh hồ'+icon('next')+'</button>')
}
function scenePanel(){
 show('Cảnh bên hồ','<p>Đổi ánh sáng và thời tiết, giữ nguyên giờ và công việc hiện tại.</p><div class=choices>'+Object.entries(scenes).map(([key,label])=>'<button data-scene="'+key+'" aria-pressed="'+(key===scene)+'"><img src="'+art[key]+'" alt="">'+label+(key===scene?icon('check'):'')+'</button>').join('')+'</div><hr><button class=setting onclick="demoPanel()">'+icon('grid')+'Đổi lịch mẫu'+icon('next')+'</button><a href="index.html">Xem tất cả bản phác thảo</a>')
 $('content').querySelectorAll('[data-scene]').forEach(b=>b.onclick=()=>{scene=b.dataset.scene;closePanel();refreshDay()})
}
const showToday=draw
draw=function(){
 showToday()
 const a=scheduled(),open=a.filter(x=>!x.done),missed=open.filter(late),parallel=open.filter(live)
 const w=$('work'),heading=document.querySelector('h1')
 heading.innerHTML=hello[scene]+'<br> <em>An ơi.</em>'
 if(!session&&!a.length){
  $('summary').hidden=true
  w.innerHTML='<div class=when>Hôm nay chưa có lịch</div><h3>Mình bắt đầu từ đâu?</h3><div class=actions><button class=cta onclick="edit()">'+icon('plus')+'Thêm việc</button><button class=glass onclick="focusTask()">Tập trung tự do</button></div>'
  $('next').innerHTML='<span class=words><small>Hộp việc</small><b>'+(tasks.filter(x=>!x.done&&x.t===null).length?'Xem việc chưa xếp giờ':'Ghi nhanh một việc')+'</b></span>'+go
  $('next').onclick=()=>tasks.some(x=>!x.done&&x.t===null)?list(true):edit(undefined,true)
  $('next').title='Hộp việc'
  return
 }
 $('summary').hidden=false
 $('next').onclick=()=>list()
 if(session)return
 if(!open.length){
  heading.innerHTML='Thảnh thơi rồi,<br> <em>An ơi.</em>'
  w.innerHTML='<div class=when>Nhật ký hôm nay</div><h3>Hôm nay có gì đáng nhớ?</h3><div class=actions><button class=cta onclick="journal()">'+icon('book')+'Viết vài dòng</button><button class=glass onclick="view(true)">Ngắm cảnh</button></div>'
  $('next').innerHTML='<span class=words><small>Nhìn lại hôm nay</small><b>Xem thống kê</b></span>'+go
  $('next').title='Xem thống kê'
  $('next').onclick=stats
 }else if(parallel.length>1&&!parallel.some(x=>x.id===pinned)){
  w.innerHTML='<div class=when>'+parallel.length+' việc cùng giờ</div><h3>Bạn muốn làm việc nào?</h3><div class=conflicts>'+parallel.slice(0,2).map(x=>'<button onclick="pin('+x.id+')"><time>'+fmt(x.t)+'</time><span>'+esc(x.name)+'</span>'+go+'</button>').join('')+'</div>'
  $('next').innerHTML='<span class=words><small>Lịch hôm nay</small><b>Xem và dời việc</b></span>'+go
  $('next').title='Xem và dời việc'
 }else if(missed.length&&!parallel.length&&pinned===null){
  w.innerHTML='<div class=when>Đã lỡ lúc '+fmt(missed[0].t)+'</div><h3>'+esc(missed[0].name)+'</h3><div class=actions><button class=cta onclick="list(false,\'late\')">'+icon('cal')+'Xếp lại</button><button class=glass onclick="pin('+missed[0].id+');focusTask()">Làm ngay</button></div>'
  let up=open.find(x=>x.t>now)
  if(up){
   $('next').innerHTML='<span class=timeBlock><small>Tiếp theo</small><time>'+fmt(up.t)+'</time></span><span class=words><b>'+esc(up.name)+'</b><small>'+up.d+' phút</small></span>'+go
   $('next').title=up.name
  }
 }
}
function refreshDay(){
 document.body.dataset.sky=scene
 $('land').style.backgroundImage='url("'+art[scene]+'")'
 document.querySelectorAll('.meta').forEach(el=>{
  const stamp=el.querySelector('span')
  if(stamp)stamp.textContent=fmt(now)
 })
 $('sky').innerHTML=icon('sun')+scenes[scene]+icon('next')
 document.title='Nhịp · '+scenes[scene]+' · '+demoNames[demo]
 draw()
 render(t)
 if(motion)$('land').animate([{opacity:.42},{opacity:1}],{duration:500})
}
const sky=document.createElement('button')
sky.id='sky';sky.onclick=scenePanel
document.querySelector('main header .meta').append(sky)
const q=new URLSearchParams(location.search).get('canh')
if(Object.hasOwn(scenes,q))scene=q
refreshDay()
