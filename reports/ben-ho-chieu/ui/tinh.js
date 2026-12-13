const mark='<svg aria-hidden="true" viewBox="0 0 40 40"><path d="M2 22h36M8 19a12 12 0 0 1 24 0M4 28q6-3 15 0t16 0M11 34q4-2 9 0t8 0"/><path fill="currentColor" stroke="none" d="M12 19a8 8 0 0 1 16 0Z"/></svg>'
document.querySelectorAll('.logo').forEach(el=>el.innerHTML=mark+'Nhịp')
document.querySelector('nav .cta').innerHTML=icon('plus')+'<span>Thêm</span>'
document.querySelector('aside .cta').insertAdjacentHTML('beforeend','<kbd>N</kbd>')
const currentLink=document.querySelector('aside .active')
currentLink.setAttribute('aria-current','page')
currentLink.querySelector('svg').outerHTML=mark
document.querySelector('nav .active').setAttribute('aria-current','page')
document.querySelector('nav .active svg').outerHTML=mark
const getIcon=(path,cls='')=>'<svg class="'+cls+'" aria-hidden="true" viewBox="0 0 24 24"><path d="'+path+'"/></svg>'
const pencil=getIcon('M4 16 16 4q2-2 4 0t0 4L8 20l-5 1zM14 6l4 4')
const go=getIcon('M3 12H21M14 5l7 7-7 7','go')
function blossom(done,i){
 const color=['#ffa79b','#ffce87','#f3bada','#e3c2fd'][i]
 const petals=Array.from({length:5},(_,n)=>'<path fill="'+color+'" stroke="#82546b" stroke-width=".6" transform="rotate('+72*n+' 18 18)" d="M18 19C9 13 9 3 15 3L18 5L21 3C27 3 27 13 18 19Z"/>').join('')
 return '<svg class="habitMark" viewBox="0 0 36 36" aria-hidden="true">'+(done?petals+'<path stroke="#482d30" stroke-width="2.3" d="M12 18l4 4 8-9"/>':'<path stroke="#d8c7c6" stroke-width="1.6" d="M18 32C3 24 3 15 7 8L15 12L18 4L21 12L29 8Q34 22 18 32ZM18 32Q11 22 15 12M18 32Q25 22 21 12"/>')+'</svg>'
}
const baseDraw=draw
draw=function(){
 baseDraw()
 const x=chosen(),a=scheduled().filter(y=>!y.done&&y!==x)
 const next=a.find(y=>y.t>now)||a[0]
 $('summary').querySelector('.progress')?.remove()
 if(x){
   const btn=$('work').querySelector('.glass:not(.more)')
   btn.innerHTML='<span class="finishBox">'+icon('check')+'</span>Hoàn thành'
   const more=$('work').querySelector('.more')
   more.innerHTML=pencil+'<span>Sửa</span>'
   more.onclick=()=>edit(x.id)
   more.title=more.ariaLabel='Sửa việc'
   if(session)more.hidden=true
   const title=$('work').querySelector('h3')
   if(!session){
    title.innerHTML='<button onclick="options('+x.id+')" aria-label="Tùy chọn cho '+esc(x.name)+'">'+esc(x.name)+'</button>'
   }
 }
 const label=next?(live(next)?'Trùng giờ':next.t>now?'Tiếp theo':'Đã lỡ'):'Lịch hôm nay'
 $('next').innerHTML='<span class="timeBlock"><small>'+label+'</small><time>'+(next?fmt(next.t):icon('cal'))+'</time></span><span class="words"><b>'+esc(next?.name||'Xem lịch')+'</b><small>'+(next?next.d+' phút · Đến '+fmt(next.t+next.d):'Xem cả ngày')+'</small></span>'+go
 $('next').title=next?'Mở lịch · '+next.name:'Xem lịch hôm nay'
 $('habit').innerHTML='<small>Thói quen '+icon('next')+'</small><b>'+habits.filter(h=>h[1]).length+' trên '+habits.length+' đã xong</b>'
 $('flowers').innerHTML=habits.map(([name,on],i)=>'<button class="sprig" aria-pressed="'+on+'" title="'+(on?'Bỏ đánh dấu ':'Đánh dấu ')+name+'" onclick="water('+i+')">'+blossom(on,i)+'<span>'+name+'</span></button>').join('')
}
const prevWater=water
water=function(i){
 const direct=document.activeElement?.classList.contains('sprig')
 prevWater(i)
 const btn=$('flowers').children[i]
 if(direct)btn.focus({preventScroll:true})
 if(motion&&habits[i][1])btn.firstChild.animate([{transform:'scale(.45) rotate(-42deg)'},{transform:'scale(1.12) rotate(6deg)',offset:.65},{transform:'none'}],{duration:420,easing:'ease-out'})
}
const initialSettings=settings
settings=function(){
 initialSettings()
 $('content').insertAdjacentHTML('beforeend','<button class="setting" onclick="document.body.classList.toggle(\'plain\');home()">'+icon('eye')+(document.body.classList.contains('plain')?'Hiện tranh':'Ẩn tranh')+'</button><a href="thu.html?mau=a&photo=1">Xem bản A cũ</a>')
}
draw()
