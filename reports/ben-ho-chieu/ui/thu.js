const looks={a:'Tĩnh',b:'Kính chiều',c:'Sổ ngày'}
const buttons=[...document.querySelectorAll('#chooser button[data-look]')]
const params=new URLSearchParams(location.search)
const picker=document.createElement('button')
picker.id='picker'
picker.ariaLabel='Đổi thiết kế'
picker.onclick=()=>$('chooser').classList.toggle('open')
if(!params.has('photo'))document.querySelector('main>header .flex').prepend(picker)
function sync(){
 let v=document.body.dataset.look
 document.title=looks[v]+' · Nhịp'
 picker.textContent=v.toUpperCase()
 picker.setAttribute('aria-label','Mẫu '+v.toUpperCase()+', đổi thiết kế')
 for(const b of buttons)b.setAttribute('aria-pressed',b.dataset.look===v)
 const flag=document.body.classList.contains('plain')
 $('plain').setAttribute('aria-pressed',flag)
 $('plain').title=$('plain').ariaLabel=flag?'Hiện tranh':'Ẩn tranh'
 params.set('mau',v)
 if(flag)params.set('an','1');else params.delete('an')
 history.replaceState(null,'','?'+params+location.hash)
}
function look(k){
 if(!Object.hasOwn(looks,k))k='a'
 document.body.dataset.look=k
 $('chooser').classList.remove('open')
 if(k==='b')document.body.classList.remove('fold')
 sync()
}
buttons.forEach(b=>b.onclick=()=>look(b.dataset.look))
$('plain').innerHTML=icon('eye')
document.querySelector('#chooser a').innerHTML=icon('grid')
$('plain').onclick=()=>{document.body.classList.toggle('plain');sync()}
document.body.classList.toggle('plain',params.get('an')==='1')
if(params.has('photo'))$('chooser').hidden=true
window.addEventListener('keydown',e=>{
 if(e.ctrlKey||e.metaKey||e.altKey||$('modal').open||document.body.matches('.focused,.view'))return
 if('123'.includes(e.key))look('abc'[Number(e.key)-1])
 if(e.key==='0')$('plain').click()
})
const oldDraw=draw
draw=function(){
 oldDraw()
 document.querySelector('#summary .progress')?.remove()
 document.body.style.setProperty('--amount',100*habits.filter(h=>h[1]).length/habits.length+'%')
 let x=chosen(),a=scheduled().filter(y=>!y.done&&y!==x)
 $('agenda').innerHTML='<div class="bar"><b>Còn lại trong ngày</b><button onclick="list()">Xem lịch '+icon('next')+'</button></div>'+a.slice(0,3).map(y=>'<div class="entry"><button onclick="toggle('+y.id+')" aria-label="Hoàn thành '+esc(y.name)+'">'+icon('check')+'</button><button onclick="edit('+y.id+')"><span>'+esc(y.name)+'</span><time>'+fmt(y.t)+'</time></button></div>').join('')+(a.length?'':'<button onclick="edit()">'+icon('plus')+'Thêm việc</button>')
 const btn=document.querySelector('#work .actions .glass:not(.more)')
 if(x&&btn)btn.innerHTML='<span class=box>'+icon('check')+'</span>Hoàn thành'
}
const logo='<svg viewBox="0 0 36 36" aria-hidden="true"><path d="M3 19h30M8 16a10 10 0 0 1 20 0M5 24q6-3 12 0t14 0M11 29q4-2 8 0t7 0"/></svg>'
document.querySelectorAll('.logo').forEach(l=>l.innerHTML=logo+'Nhịp')
document.querySelector('aside .cta').innerHTML=icon('plus')+'<span>Thêm việc</span>'
document.querySelector('nav .cta').innerHTML=icon('plus')+'<span>Thêm</span>'
document.querySelector('#nav').insertAdjacentHTML('beforeend','<button class="navlink extra" onclick="menu()">'+icon('menu')+'<span>Menu</span></button>')
$('flowers').setAttribute('aria-label','Đánh dấu từng thói quen')
look(params.get('mau'));draw()
