/* Giữ dữ liệu và hành vi của bảy ngày mẫu. */
const vector=(d,cls='')=>'<svg aria-hidden="true" class="'+cls+'" viewBox="0 0 32 32">'+d+'</svg>'
const strokes=d=>'<path d="'+d+'"/>'
const brand=vector('<circle fill="currentColor" stroke="none" cx="16" cy="13" r="6"/>'+strokes('M5 16a11 11 0 0 1 22 0M2 20q6-3 14 0t14 0M6 24q5-2.3 10 0t10 0M12 28q3-1 8 0'))
const plus=vector(strokes('M16 4v18M7 13h18M4 26q5-2.5 12 0t12 0'))
const play=vector('<path d="M25 7a13 13 0 1 0 3.5 5"/><circle cx="25" cy="7" r="2" fill="currentColor" stroke="none"/><path d="M13 10.5 22 16l-9 5.5Z" fill="currentColor" stroke="none"/>')
const paths=[
 'M16 25C10 20 9 12 16 4C23 12 22 20 16 25ZM11 15Q8 11 3 11Q4 24 16 25Q28 24 29 11Q24 11 21 15M6 28Q16 30 26 28',
 'M16 10Q10 6 3 7v17q7-1 13 3 6-4 13-3V7Q22 6 16 10v17M21 9v8l2-2 2 2V8'
]
const flow=vector(strokes('M3 11h10a4 4 0 1 0-4-4M2 16h23a3 3 0 1 0-3-3M5 21h11a4 4 0 1 1-4 4'))
const clockMark=vector(strokes('M4 16a12 12 0 1 0 24 0 12 12 0 1 0-24 0ZM16 8v8l6 3'))
const symbols=[null,brand,vector(strokes('M4 18 8 7h16l4 11v8H4ZM4 18h7q5 7 10 0h7')),vector(strokes('M6 7H26Q28 7 28 10V25Q28 27 26 27H6Q4 27 4 25V10Q4 7 6 7M4 13H28M10 4V9M22 4V9M10 19h3M18 19h3')),play,vector(strokes(paths[0])),null,null,vector(strokes(paths[1]))]
document.querySelectorAll('.logo').forEach(el=>el.innerHTML=brand+'Nhịp')
document.querySelectorAll('#nav .navlink').forEach((el,i)=>{if(symbols[i])el.querySelector('svg').outerHTML=symbols[i]})
document.querySelectorAll('nav.mobile button').forEach((el,i)=>{const art=[brand,symbols[2],plus,symbols[3],null][i];if(art)el.querySelector('svg').outerHTML=art})
document.querySelector('#shelf svg').outerHTML=flow
document.querySelector('aside .cta svg').outerHTML=plus
const priorDraw=draw
draw=function(){
 priorDraw()
 const summary=$('summary')
 const [progress,action='Xem lịch']=summary.textContent.split(' · ')
 summary.innerHTML='<span>'+esc(progress)+'</span><span class="openDay">'+esc(action)+icon('next')+'</span>'
 const w=$('work'),title=w.querySelector('h3'),editBtn=w.querySelector('.more')
 if(editBtn&&!editBtn.hidden){
  editBtn.innerHTML=pencil
  editBtn.title='Sửa việc'
  title.append(editBtn)
  const done=w.querySelector('.actions .glass')
  done.innerHTML='<span class="doneCheck">'+icon('check')+'</span>Hoàn thành'
 }
 const start=w.querySelector('.actions .cta[onclick="focusTask()"] svg')
 if(start)start.outerHTML=play
 const next=$('next'),time=next.querySelector('time'),words=next.querySelector('.words')
 const caption=next.querySelector('small')?.textContent||'Lịch hôm nay'
 const titleText=words?.querySelector('b')?.textContent||'Xem lịch'
 const stamp=time?.textContent||''
 const sub=stamp&&words?.querySelector('small')?.textContent
 next.innerHTML='<span class="cue">'+(stamp?clockMark:icon('book'))+'</span><span class="peek"><span class="kicker">'+esc(caption)+(stamp?' <time>'+esc(stamp)+'</time>':'')+'</span><span class="peekTitle"><strong>'+esc(titleText)+'</strong>'+icon('next')+'</span></span>'
 if(sub)next.title=titleText+' · '+sub
 renderGarden()
}
function bud(on){
 const petal='<path fill="currentColor" stroke="none" d="M16 17C10 13 9 3 14 3L16 4.5L18 3C23 3 22 13 16 17"/>'
 const open=Array.from({length:5},(_,j)=>'<g transform="rotate('+j*72+' 16 16)">'+petal+'</g>').join('')
 const closed=strokes('M16 28Q3 23 5 11L11 13L16 4L21 13L27 11Q29 23 16 28ZM16 28Q17 18 5 11M16 28Q15 18 27 11')
 return vector(on?open+'<circle fill="currentColor" stroke="none" cx="16" cy="16" r="8"/><path stroke="#372737" stroke-width="2" d="m11.5 16 3.3 3.3 6-6.3"/>':closed,'habitMark')
}
function renderGarden(){
 const n=habits.length,count=habits.filter(h=>h[1]).length
 $('habit').innerHTML='<span>Thói quen '+icon('next')+'</span><strong>'+(n?count+' / '+n+' đã xong':'Thêm thói quen')+'</strong>'
 const show=n>4?3:n
 $('flowers').innerHTML=habits.slice(0,show).map(([name,on],i)=>'<button class="sprig" aria-pressed="'+on+'" title="'+esc(name)+'" aria-label="'+esc(name)+'" onclick="water('+i+')">'+bud(on)+'<span>'+esc(name)+'</span></button>').join('')+(n>show?'<button class="rest" aria-label="Xem thêm '+(n-show)+' thói quen" onclick="habitList()">+'+(n-show)+'</button>':'')
 $('flowers').style.setProperty('--slots',Math.min(4,n))
 $('flowers').hidden=!n
}
habitList=function(){
 show('Thói quen','<p class="quiet">'+(habits.length?habits.filter(h=>h[1]).length+' / '+habits.length+' đã xong hôm nay.':'Thêm điều bạn muốn làm đều đặn.')+'</p><div id="habitRows">'+habits.map(([name,on],i)=>'<div class="routine"><button aria-pressed="'+on+'" onclick="water('+i+')">'+bud(on)+'<span>'+esc(name)+'</span>'+ (on?icon('check'):'')+'</button><button title="Đổi tên" aria-label="Đổi tên '+esc(name)+'" onclick="editHabit('+i+')">'+pencil+'</button></div>').join('')+'</div><button class="cta" id="newHabit" onclick="editHabit()">'+icon('plus')+'Thêm thói quen</button>')
}
function editHabit(i){
 const old=habits[i],name=old?old[0]:''
 show(old?'Sửa thói quen':'Thêm thói quen','<form id="habitForm"><label>Tên thói quen<input id="habitName" maxlength="80" required placeholder="Ví dụ: Học guitar 15 phút"></label><p role="status" id="habitError"></p><div class="actions"><button class="cta">Lưu</button><button type="button" onclick="habitList()">Hủy</button>'+(old?'<button type="button" class="danger" id="dropHabit">Xóa</button>':'')+'</div></form>')
 const input=$('habitName')
 input.value=name;input.focus()
 $('habitForm').onsubmit=e=>{
  e.preventDefault()
  const value=input.value.trim().replace(/\s+/g,' ')
  if(!value||habits.some(([n],j)=>j!==i&&n.localeCompare(value,'vi',{sensitivity:'accent'})===0)){
   $('habitError').textContent=value?'Thói quen này đã có trong danh sách.':'Nhập tên thói quen.';return
  }
  if(old)old[0]=value;else habits.push([value,false])
  closePanel();draw();notify(old?'Đã đổi tên':'Đã thêm thói quen',()=>{if(old)old[0]=name;else habits.pop()})
 }
 if(old)$('dropHabit').onclick=()=>{
  habits.splice(i,1);closePanel();draw();notify('Đã xóa thói quen',()=>habits.splice(i,0,old))
 }
}
water=function(i){
 if($('modal').open && $('habitRows')){
  const h=habits[i],button=$('habitRows').children[i].firstElementChild
  h[1]=!h[1]
  button.setAttribute('aria-pressed',String(h[1]))
  button.innerHTML=bud(h[1])+'<span>'+esc(h[0])+'</span>'+(h[1]?icon('check'):'')
  $('content').querySelector('.quiet').textContent=habits.filter(x=>x[1]).length+' / '+habits.length+' đã xong hôm nay.'
  if(motion&&h[1])button.firstChild.animate([{transform:'scale(.65)'},{transform:'scale(1.14)'},{transform:'none'}],{duration:330})
  undo=null;draw()
  return
 }
 const direct=document.activeElement?.classList.contains('sprig')
 const h=habits[i]
 h[1]=!h[1];closePanel();draw()
 const b=$('flowers').querySelectorAll('.sprig')[i]
 if(direct&&b)b.focus({preventScroll:true})
 if(motion&&h[1]&&b)b.firstChild.animate([{transform:'scale(.45) rotate(-25deg)'},{transform:'scale(1.14) rotate(8deg)',offset:.65},{transform:'none'}],{duration:420})
 notify(h[1]?'Đã hoàn thành thói quen':'Đã bỏ đánh dấu',()=>h[1]=!h[1])
}
const prevOptions=settings
settings=function(){
 prevOptions()
 $('content').insertAdjacentHTML('afterbegin','<div id="workStyle"><button onclick="selectStyle(false)">Đường kẻ</button><button onclick="selectStyle(true)">Thẻ kính</button></div>')
 Array.from($('workStyle').children).forEach((b,i)=>b.setAttribute('aria-pressed',i===Number(document.body.classList.contains('pane'))))
 $('content').insertAdjacentHTML('beforeend','<a href="thu.html#'+demo+'">Đối chiếu với bản trước</a>')
}
function selectStyle(card){
 document.body.classList.toggle('pane',card)
 closePanel()
}
window.addEventListener('keydown',e=>{
 if(e.key.toLowerCase()==='v'&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.isComposing&&!e.repeat&&!$('modal').open&&!document.body.matches('.focused,.view'))selectStyle(!document.body.classList.contains('pane'))
})
draw()
