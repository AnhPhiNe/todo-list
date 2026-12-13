;(()=>{
const designs={a:'Đường kẻ',b:'Thẻ kính',c:'Kính mờ',d:'Bảng kéo'}
const media=matchMedia('(max-width:840px)')
let mode=mobileParams.get('m')||'c',level=1,drag=null,ignoreClick=false
const root=document.body,main=document.querySelector('main'),dock=document.querySelector('nav.mobile')
main.insertAdjacentHTML('beforeend','<section id="drawer" aria-label="Kế hoạch hôm nay"><div id="grip"><button id="down"></button><button id="grab" aria-label="Kéo hoặc bấm để đổi độ cao" aria-controls="inside"></button><button id="up"></button></div><div id="inside"><div id="fullDay"></div></div></section>')
const drawer=$('drawer'),inside=$('inside'),grip=$('grip')
function arrow(up){return '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+(up?'M5 15l7-7 7 7':'M5 9l7 7 7-7')+'"/></svg>'}
function heights(){
 const bottom=dock.offsetHeight||76,max=Math.max(130,innerHeight-bottom-70)
 drawer.style.setProperty('--dock',bottom+'px')
 const preferred=52+$('work').offsetHeight+99
 return [52,Math.min(max-36,preferred,innerHeight*.52),max]
}
function snap(n,reset=true){
 level=Math.max(0,Math.min(2,n))
 drawer.dataset.level=level
 $('down').innerHTML=level===0?'Hôm nay':arrow(false)+(level===1?'Thu gọn':'Rút gọn')
 $('up').innerHTML=(level===0?'Mở bảng':'Cả ngày')+arrow(true)
 $('up').hidden=level===2
 $('down').disabled=false
 $('down').style.opacity='1'
 $('grab').setAttribute('aria-expanded',level>0)
 inside.inert=level===0
 if(reset)inside.scrollTop=0
 drawer.style.setProperty('--panelHeight',heights()[level]+'px')
}
function full(){
 const a=scheduled(),n=habits.filter(h=>h[1]).length
 $('fullDay').innerHTML='<div class=bar><h3>Thói quen · '+n+'/'+habits.length+'</h3><button onclick="habitList()">Quản lý</button></div><div id=dailyHabits>'+habits.map(([name,on],i)=>'<button aria-pressed="'+on+'" onclick="water('+i+')">'+bud(on)+'<span>'+esc(name)+'</span></button>').join('')+'</div><div class=bar><h3>Lịch hôm nay</h3><button onclick="edit()">'+icon('plus')+'Thêm việc</button></div>'+rows(a)
}
function useMode(key){
 if(!Object.hasOwn(designs,key))key='c'
 mode=key
 const selected=media.matches?key:'a'
 root.dataset.mobile=selected
 root.classList.toggle('pane',selected==='b')
 if(selected==='d'){
  inside.prepend($('work'),$('strip'))
  full();snap(1)
 }else{
  $('hero').insertBefore($('work'),$('agenda'))
  main.insertBefore($('strip'),drawer)
 }
 if(parent!==window)parent.postMessage({mobileMode:mode},'*')
}
const baseMobileDraw=draw
draw=function(){
 const y=inside.scrollTop
 baseMobileDraw()
 if(root.dataset.mobile==='d'){
  full();snap(level,false);inside.scrollTop=y
 }
}
const baseMobileSettings=settings
settings=function(){
 baseMobileSettings()
 $('workStyle').remove()
 if(!media.matches)return
 $('content').insertAdjacentHTML('afterbegin','<div id=selector>'+Object.entries(designs).map(([k,v])=>'<button data-variant="'+k+'" aria-pressed="'+(k===mode)+'">'+k.toUpperCase()+' · '+v+'</button>').join('')+'</div>')
 document.querySelectorAll('[data-variant]').forEach(b=>b.onclick=()=>{useMode(b.dataset.variant);closePanel()})
}
const baseMobilePin=pin
pin=function(id){baseMobilePin(id);if(root.dataset.mobile==='d'&&!$('modal').open)snap(1)}
function stepPanel(step){snap(level+step)}
grip.addEventListener('click',e=>{
 if(ignoreClick&&e.detail){ignoreClick=false;return}
 const id=e.target.closest('button')?.id
 if(id==='up')stepPanel(1)
 else if(id==='down')stepPanel(level===0?1:-1)
 else snap(level===2?1:level+1)
})
grip.addEventListener('pointerdown',e=>{
 if(e.button!==0||drag)return
 ignoreClick=false
 drag={id:e.pointerId,y:e.clientY,h:drawer.getBoundingClientRect().height,sizes:heights(),start:performance.now()}
 e.target.setPointerCapture(e.pointerId)
})
grip.addEventListener('pointermove',e=>{
 if(drag?.id!==e.pointerId)return
 const delta=drag.y-e.clientY
 if(!ignoreClick&&Math.abs(delta)<6)return
 ignoreClick=true;drawer.classList.add('drag')
 let h=Math.min(drag.sizes[2],Math.max(52,drag.h+delta))
 drawer.style.setProperty('--panelHeight',h+'px')
 drawer.dataset.level=h>drag.sizes[1]+20?2:1
})
function release(e){
 if(drag?.id!==e.pointerId)return
 const dy=drag.y-e.clientY,fast=Math.abs(dy)/(performance.now()-drag.start)>.5
 let n=level
 if(e.type==='pointerup'&&Math.abs(dy)>(fast?20:46)){
  const h=drag.h+dy
  n=level+Math.sign(dy)
  if(level===0&&h>(drag.sizes[1]+drag.sizes[2])/2)n=2
  if(level===2&&h<(drag.sizes[1]+52)/2)n=0
 }
 drag=null;drawer.classList.remove('drag')
 if(ignoreClick)snap(n)
}
for(const ev of ['pointerup','pointercancel','lostpointercapture'])grip.addEventListener(ev,release)
grip.onkeydown=e=>{
 if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();stepPanel(e.key==='ArrowUp'?1:-1)}
}
window.addEventListener('keydown',e=>{
 if(e.ctrlKey||e.metaKey||e.altKey||e.isComposing||$('modal').open||root.matches('.focused,.view'))return
 if(e.key.toLowerCase()==='v'){
  e.stopImmediatePropagation();useMode('abcd'[('abcd'.indexOf(mode)+1)%4])
 }
},true)
media.addEventListener('change',()=>useMode(mode))
window.addEventListener('resize',()=>{if(root.dataset.mobile==='d')snap(level,false)})
window.addEventListener('message',e=>{
 if(parent===window||e.source!==parent)return
 if(Object.hasOwn(designs,e.data?.variant))useMode(e.data.variant)
 if(e.data?.sample&&Object.hasOwn(demoNames,e.data.sample)){
  loadDemo(e.data.sample)
  if(root.dataset.mobile==='d')snap(1)
 }
})
const baseReturnHome=returnHome
returnHome=function(){baseReturnHome();if(root.dataset.mobile==='d')snap(level,false)}
const baseView=view
view=function(on){baseView(on);if(!on&&root.dataset.mobile==='d')snap(level,false)}
useMode(mode)
document.fonts.ready.then(()=>{if(root.dataset.mobile==='d')snap(level,false)})
})()
