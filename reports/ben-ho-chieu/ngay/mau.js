const $=id=>document.getElementById(id),icons={sound:'M3 14v-4h4l5-4v12l-5-4H3ZM16 9q3 3 0 6M19 6q6 6 0 12',mute:'M3 14v-4h4l5-4v12l-5-4H3ZM16 10l6 5m0-5l-6 5',fold:'M3 4h18v16H3ZM9 4v16M16 9l-3 3 3 3',more:'M5 12h.1M12 12h.1M19 12h.1M4 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0M11 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0M18 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0',back:'M20 12H4M11 5l-7 7 7 7',edit:'M4 16L17 3l4 4L8 20l-5 1z M14 6l4 4',eye:'M2 12Q12 -2 22 12Q12 26 2 12ZM9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0',pause:'M9 5V19M15 5V19',wind:'M3 8h9a3 3 0 1 0-3-3M3 12h16a3 3 0 1 0-3-3M3 16h9a3 3 0 1 1-3 3',
leaf:'M3 20Q5 10 17 8M6 16Q-1 5 21 3Q22 22 6 16',plus:'M12 4V20M4 12H20',search:'M17 17l5 5M3 11a8 8 0 1 0 16 0a8 8 0 1 0-16 0',grid:'M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z',sun:'M2 16h20M6 20h12M6 16a6 6 0 0 1 12 0M12 3v3M3 6l2 2M21 6l-2 2',inbox:'M3 13l3-8h12l3 8v7H3ZM3 13h6l2 3h3l2-3h5',cal:'M3 6h18v15H3ZM8 3v5M16 3v5M3 11h18',focus:'M3 13a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 8v5l3 2M10 1h4',play:'M6 4l13 8-13 8Z',check:'M4 12l5 5L20 6',x:'M5 5l14 14M5 19L19 5',next:'M9 6l6 6-6 6',menu:'M3 6h18M3 12h18M3 18h18',book:'M12 6Q7 3 2 5v15q5-2 10 0 5-2 10 0V5q-5-2-10 1v14',goal:'M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0M7 12a5 5 0 1 0 10 0a5 5 0 1 0-10 0M12 12L21 3',stats:'M5 20V11M12 20V4M19 20V9'}
const icon=i=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+icons[i]+'"/></svg>'
document.querySelectorAll('[data-i]').forEach(e=>e.insertAdjacentHTML('afterbegin',icon(e.dataset.i)))

const initial=[['Gửi báo cáo tuần',540,40,true],['Họp nhóm dự án',840,50,true],['Luyện nghe đề 4',1050,45,false],['Đi bộ ven hồ',1110,30,false],['Đọc 10 trang sách',1200,20,false],['Chuẩn bị cho thứ Hai',1260,15,false],['Gọi lại cho Minh',null,15,false]]
let tasks=initial.map(([name,t,d,done],id)=>({name,t,d,done,id})),habits=[['Thiền',true],['Uống nước',true],['Đọc sách',false],['Đi bộ',false]],nextID=7,now=1065,note='',undo,toast,session
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const fmt=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')
const scheduled=()=>tasks.filter(x=>x.t!=null).sort((a,b)=>a.t-b.t)
const live=x=>!x.done&&x.t!==null&&x.t<=now&&now<x.t+x.d
const current=()=>scheduled().find(live)||scheduled().find(x=>!x.done&&x.t>now)||scheduled().find(x=>!x.done)
const pages=[['search','Tìm việc','find()'],['sun','Hôm nay','home()'],['inbox','Hộp việc','list(true)'],['cal','Lịch','list()'],['focus','Tập trung','focusTask()'],['leaf','Thói quen','habitList()'],['goal','Mục tiêu','goals()'],['stats','Thống kê','stats()'],['book','Nhật ký','journal()'],['wind','Không gian','settings()']]
function link(i){const [key,label,action]=pages[i];return '<button class="navlink '+(i===1?'active':'')+'" title="'+label+'" aria-label="'+label+'" onclick="'+action+'">'+icon(key)+'<span>'+label+'</span>'+(i===0?'<kbd>Ctrl K</kbd>':i===2?'<small id=badge></small>':'')+'</button>'}
$('nav').innerHTML=pages.slice(0,9).map((p,i)=>([1,5].includes(i)?'<hr>':'')+link(i)).join('')
function fold(){
 let b=document.body.classList.toggle('fold')
 $('fold').ariaLabel=$('fold').title=b?'Mở thanh bên':'Thu gọn thanh bên'
}
function menu(){show('Menu',[4,5,6,7,8,9].map(link).join(''))}
let panel='',pinned=null,historyItem,doneMinutes=0
function chosen(){if(session&&!Number.isInteger(session.id))return null;return tasks.find(x=>x.id===session?.id)||tasks.find(x=>x.id===pinned&&!x.done)||current()}
const demoNames={empty:'Lịch trống',soon:'Sắp đến giờ',late:'Việc bị lỡ',usual:'Đang làm',clash:'Trùng giờ',busy:'Lịch dày',done:'Xong hết'}
const moments={empty:['dawn',370],soon:['day',610],late:['rain',900],usual:['sunset',1065],clash:['sunset',1065],busy:['day',675],done:['night',1305]}
const scenes={dawn:'Bình minh',day:'Nắng sớm',rain:'Chiều mưa',sunset:'Hoàng hôn',night:'Đêm trăng'}
let scene='sunset',demo='usual'
function loadDemo(key){
 if(!Object.hasOwn(demoNames,key))key='usual'
 if(session){show('Phiên đang mở','<p>Hãy kết thúc phiên hiện tại trước khi đổi dữ liệu thử.</p><button class=cta onclick="focusTask()">Về phiên</button>');return}
 demo=key;[scene,now]=moments[key];history.replaceState(null,'',location.pathname+'#'+key)
 tasks=initial.map(([name,t,d,done],id)=>({name,t,d,done,id}))
 habits.forEach((h,i)=>h[1]=i<2)
 if(key==='soon'){tasks[1].t=630;tasks[1].done=false;if(habits[1])habits[1][1]=false}
 if(key==='busy'){
  const names=['Gửi bản báo giá','Sửa bài thuyết trình','Kiểm tra thư','Đọc lại ghi chú','Ôn từ vựng','Nhắn cho nhóm','Đặt lịch họp','Lập kế hoạch tuần']
  tasks=Array.from({length:50},(_,id)=>({name:names[id%8]+' · '+(id+1),t:390+id*18,d:18,done:id<15,id}))
 }
 if(key==='empty'){tasks=[];habits.forEach(h=>h[1]=false)}
 if(key==='done'){tasks.forEach(x=>x.done=true);habits.forEach(h=>h[1]=true)}
 if(key==='clash')tasks.push({name:'Họp với nhóm thiết kế',id:8,t:1060,d:35,done:false})
 if(key==='late'){tasks[1].t=780;tasks[1].done=false;tasks[2].t=850}
 nextID=100;pinned=null;undo=null;doneMinutes=0;note='';$('toast').hidden=true
 closePanel();draw();if(typeof refreshDay==='function')refreshDay()
}
function demoPanel(){
 show('Thử các tình huống','<div id=demo><p>Chọn một lịch mẫu. Đổi mẫu sẽ đặt lại các chỉnh sửa trong bản thử.</p>'+Object.entries(demoNames).map(([key,name])=>'<button data-demo="'+key+'">'+icon(key===demo?'check':'cal')+name+'</button>').join('')+'</div>')
 $('demo').querySelectorAll('[data-demo]').forEach(el=>el.onclick=()=>loadDemo(el.dataset.demo))
}
const late=x=>x.t!==null&&!x.done&&x.t+x.d<=now
function draw(){
 const a=scheduled(),x=chosen(),u=a.filter(z=>!z.done),n=a.length-u.length,next=u.find(z=>z!==x&&z.t>now)||u.find(z=>z!==x),hc=habits.filter(z=>z[1]).length
 const past=a.filter(late).length,overlap=a.filter(live).length
 $('badge').textContent=tasks.filter(x=>x.t===null&&!x.done).length||''
 const count=a.length?n/a.length:0
 $('summary').onclick=()=>list(false,past&&!overlap?'late':'all')
 $('summary').innerHTML='<svg class=progress aria-hidden="true" viewBox="0 0 32 32"><circle cx="16" cy="16" r="13" stroke="#ffffff44"/><circle cx="16" cy="16" r="13" stroke="#ffdfaa" pathLength="100" stroke-dasharray="'+count*100+' 100"/></svg>'+(!a.length?'Lịch hôm nay đang trống':!u.length?'Đã xong cả '+n+' việc hôm nay':n+'/'+a.length+' việc đã xong'+(overlap>1?' · '+overlap+' việc trùng giờ':past?' · '+past+' việc đã lỡ':' · Xem lịch'))+icon('next')
 $('summary').setAttribute('aria-label', $('summary').textContent+' · Xem lịch hôm nay')
 $('work').innerHTML=x?'<div class="when '+(late(x)?'late':'')+'">'+(session?(session.until?'Đang tập trung':'Đã tạm dừng'):live(x)?'Đang diễn ra':x.t>now?'Sắp tới':'Đã qua giờ')+' &nbsp;·&nbsp; '+fmt(x.t)+' – '+fmt(x.t+x.d)+'</div><h3>'+esc(x.name)+'</h3><div class=actions><button class=cta onclick="focusTask()">'+icon('play')+(session?'Về phiên':'Tập trung')+'</button><button class=glass onclick="toggle('+x.id+')">'+icon('check')+'Hoàn thành</button><button class="glass more" title="Sửa hoặc đổi việc" aria-label="Sửa hoặc đổi việc" onclick="options('+x.id+')">'+icon('more')+'</button></div>':'<h3>'+(a.length?'Nghỉ một chút nhé.':'Bắt đầu từ một việc nhỏ.')+'</h3><div class=actions><button class=cta onclick="edit()">'+icon('plus')+'Thêm việc</button><button class=glass onclick="focusTask()">'+(session?'Về phiên':'Tập trung tự do')+'</button></div>'
 $('next').innerHTML='<span class=mini>'+icon('cal')+'</span><span class=words><small>'+(next?(live(next)?'Trùng giờ':next.t>now?'Tiếp theo':'Đã lỡ')+' &nbsp;·&nbsp; '+fmt(next.t):'Lịch hôm nay')+'</small><b>'+esc(next?.name||'Xem lịch hôm nay')+'</b></span>'+icon('next')
 $('habit').innerHTML='<small>Thói quen</small><b>'+hc+'/4 đã xong '+icon('next')+'</b>'
 $('flowers').innerHTML=habits.map(([name,on],i)=>'<button aria-pressed="'+on+'" title="'+(on?'Bỏ đánh dấu ':'Đánh dấu ')+esc(name)+'" onclick="water('+i+')">'+flower(on,i)+'<span>'+esc(name)+'</span>'+(on?icon('check').replace('<svg','<svg class=petalcheck'):'')+'</button>').join('')
}
function flower(done,i){
 const color=['#ffa29d','#ffd08e','#c6bbff','#f49dc4'][i]
 return '<svg aria-hidden="true" viewBox="0 0 52 64"><g class="plant" style="animation-delay:-'+i+'s"><path d="M25 60Q29 38 25 21M26 52Q12 53 8 38Q25 40 26 52M27 45Q30 32 44 32Q42 46 27 45" fill="#95c9a8" stroke="#93bba1"/>'+(done?Array.from({length:8},(_,j)=>'<path transform="rotate('+j*45+' 25 21)" fill="'+color+'" stroke="#8c4a5833" d="M25 23Q13 4 22 2Q25 1 25 5Q29 -2 31 6Q32 11 25 23"/>').join('')+'<circle cx="25" cy="21" r="6" fill="#ffe7a0" stroke="#b96c39"/>':'<path d="M25 31Q12 26 16 11L25 17L34 11Q38 26 25 31" stroke="none" fill="'+color+'"/><path fill="#97c6a4" stroke="none" d="M25 33L14 23L25 28L37 23Z"/>')+'</g></svg>'
}
function refreshWork(){
 draw()
 if(motion)$('work').animate([{opacity:.28,transform:'translateY(6px)'},{opacity:1,transform:'none'}],{duration:350,easing:'ease-out'})
}
function closePanel(){$('modal').close();panel=''}
function show(title,body,p=''){
 $('toast').hidden=true;
 panel=p;$('title').textContent=title;$('content').innerHTML=body
 if(!$('modal').open)$('modal').showModal()
 $('modal').scrollTop=0
}
function home(){closePanel();returnHome();scrollTo(0,0)}
function view(on){closePanel();document.body.classList.toggle('view',on);$('restore').hidden=!on;if(on)$('restore').focus()}
function notify(msg,fn){
 clearTimeout(toast);undo=fn;$('toast').hidden=false
 $('toast').innerHTML=esc(msg)+'<button onclick="restore()">Hoàn tác</button>'
 toast=setTimeout(()=>$('toast').hidden=true,5500)
}
function restore(){if(undo){undo();undo=null;$('toast').hidden=true;draw()}}
function rows(a){
 const activeId=chosen()?.id
 return a.map(x=>'<div class="task '+(x.done?'done':live(x)?'live':'')+'"><button class=tick aria-label="'+(x.done?'Mở lại ':'Hoàn thành ')+esc(x.name)+'" onclick="toggle('+x.id+')">'+(x.done?icon('check'):'')+'</button><button class=name onclick="edit('+x.id+')"><span>'+esc(x.name)+'</span><small>'+(x.t===null?'Chưa xếp giờ':fmt(x.t)+' – '+fmt(x.t+x.d))+' · '+x.d+' phút</small></button>'+(!x.done&&x.t!==null?'<button class="pick secondary" aria-pressed="'+(activeId===x.id)+'" onclick="pin('+x.id+')" title="Đưa ra Hôm nay" aria-label="Đưa ra Hôm nay">'+(activeId===x.id?'Đã chọn':'Chọn')+'</button>':'')+'</div>').join('')||'<p>Không có việc nào.</p>'
}
function list(inbox=false,filter='all'){
 const a=inbox?tasks.filter(x=>x.t===null):scheduled()
 const filters=[['all','Tất cả',a],['open','Chưa xong',a.filter(x=>!x.done)],['done','Đã xong',a.filter(x=>x.done)]]
 if(a.some(late))filters.splice(1,0,['late','Đã lỡ',a.filter(late)])
 show(inbox?'Hộp việc':'Lịch hôm nay','<p class=quiet>'+(inbox?'Chọn tên việc để xếp giờ cho hôm nay.':'Chủ nhật, 13 tháng 12 · Chọn tên việc để sửa giờ.')+'</p><div class=filters>'+filters.map(([k,label])=>'<button data-f="'+k+'" aria-pressed="'+(k===filter)+'">'+label+'</button>').join('')+'</div><div id=slice></div><div class=plan><button class=cta onclick="edit(undefined,'+inbox+')">'+icon('plus')+'Thêm việc</button></div>',inbox?'inbox':'day')
 const select=key=>{
  const group=filters.find(f=>f[0]===key)||filters[0]
  $('slice').innerHTML=(group[0]==='late'?'<p class=quiet>Chọn một việc để xem giờ trống và dời lịch.</p>':'')+rows(group[2])
  document.querySelectorAll('[data-f]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.f===group[0]))
  if(group[2].length>10&&key==='all')$('slice').querySelector('.live')?.scrollIntoView({block:'center'})
 }
 document.querySelectorAll('[data-f]').forEach(b=>b.onclick=()=>select(b.dataset.f))
 select(filter)
}
function pin(id){if(session&&session.id!==id){show('Đang có phiên','<p>Kết thúc phiên hiện tại trước khi chuyển việc.</p><button class=cta onclick="focusTask()">Về phiên</button>');return}pinned=id;home();refreshWork()}
function toggle(id){
 let x=tasks.find(t=>t.id===id)
 if(session?.id===id){show('Xong việc này?','<p>Đồng hồ sẽ dừng và thời gian đã tập trung sẽ được ghi lại.</p><button class=cta onclick="complete('+id+')">Kết thúc và xong việc</button><button onclick="focusTask()">Về phiên</button>');return}
 const old=pinned;x.done=!x.done;if(x.id===pinned)pinned=null
 closePanel();refreshWork();if(x.done)bloom();notify(x.done?'Đã hoàn thành việc':'Đã mở lại việc',()=>{x.done=!x.done;pinned=old})
}
function options(id){
 show('Việc hiện tại','<h3>'+esc(tasks.find(x=>x.id===id).name)+'</h3><button class=navlink onclick="edit('+id+')">'+icon('edit')+'Sửa tên hoặc đổi giờ</button><button class=navlink onclick="list()">'+icon('cal')+'Chọn việc khác trong lịch</button><button class=navlink onclick="unslot('+id+')">'+icon('inbox')+'Trả về Hộp việc</button>')
}
function unslot(id){if(session?.id===id)return focusTask();const x=tasks.find(t=>t.id===id),old=x.t;x.t=null;pinned=null;home();draw();notify('Đã chuyển về Hộp việc',()=>x.t=old)}
function find(){show('Tìm việc','<input id=query type=search placeholder="Tên việc, kể cả việc đã xong" aria-label="Tìm việc"><div id=results>'+rows(tasks)+'</div>');$('query').focus();$('query').oninput=()=>{let norm=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replaceAll('đ','d');$('results').innerHTML=rows(tasks.filter(x=>norm(x.name).includes(norm($('query').value))))}}
function gaps(id,d){
 const occupied=scheduled().filter(x=>x.id!==id&&!x.done)
 let result=[],t=Math.ceil(now/5)*5
 while(t+d<=1440&&result.length<3){
  const conflict=occupied.find(x=>t<x.t+x.d&&t+d>x.t)
  if(conflict){t=Math.ceil((conflict.t+conflict.d)/5)*5;continue}
  result.push(t);t+=Math.ceil(Math.max(d,30)/5)*5
 }
 return result
}
function chooseTime(time){$('hour').value=fmt(time);$('hour').dispatchEvent(new Event('input',{bubbles:true}))}
function edit(id,inbox=false){
 const old=tasks.find(x=>x.id===id)
 if(session&&id!==undefined&&session.id===id)return focusTask()
 const x=old||{name:'',t:inbox?null:(gaps(-1,30)[0]??null),d:30}
 show(old?'Sửa việc':'Thêm việc','<form id=form><label>Tên việc<input id=name required maxlength=120 placeholder="Bạn muốn làm gì?" value="'+esc(x.name)+'"></label><div class=pair><label>Giờ hôm nay<input id=hour type=time value="'+(x.t===null?'':fmt(x.t))+'"></label><label>Thời lượng (phút)<input type=number id=mins min=1 max=720 required value="'+x.d+'"></label></div><button type=button class=secondary id=unschedule>Chưa xếp giờ</button><p id=warning role=status></p><div id=gaps></div><div class=actions><button class=cta id=submit>Lưu việc</button>'+(old?'<button class=danger type=button id=remove>Xóa việc</button>':'')+'</div></form>')
 $('name').focus()
 function hint(){
 let [h,k]=$('hour').value.split(':').map(Number),t=$('hour').value?h*60+k:null,d=+$('mins').value
 let conflict=scheduled().find(z=>z.id!==id&&!z.done&&t<z.t+z.d&&t+d>z.t)
 $('warning').textContent=t===null?'Việc sẽ nằm trong Hộp việc.':t+d>1440?'Giờ kết thúc phải nằm trong hôm nay.':conflict?'Trùng với “'+conflict.name+'”. Bạn có thể đổi giờ hoặc giữ cả hai.':t+d<=now&&!old?.done?'Giờ này đã qua. Chọn giờ trống nếu muốn dời việc.':'Kết thúc lúc '+fmt(t+d)+'.'
 const slots=d>0&&d<=720?gaps(id,d):[]
 $('gaps').innerHTML=slots.length&&!old?.done?'<p class=quiet>Giờ trống hôm nay</p>'+slots.map(time=>'<button type=button class=choice aria-pressed="'+(time===t)+'" onclick="chooseTime('+time+')">'+fmt(time)+'</button>').join(''):''
 $('submit').disabled=t!==null&&t+d>1440
 return {t,d}
 }
 $('unschedule').onclick=()=>{$('hour').value='';hint()};$('form').oninput=hint;hint()
 if(old)$('remove').onclick=()=>{let i=tasks.indexOf(x);tasks.splice(i,1);home();draw();notify('Đã xóa việc',()=>tasks.splice(i,0,x))}
 $('form').onsubmit=e=>{e.preventDefault();let name=$('name').value.trim(),{t,d}=hint()
 if(!name){$('warning').textContent='Nhập tên việc trước khi lưu.';return}
 const before={...x},pin=pinned
 if(old)Object.assign(old,{name,t,d});else tasks.push(Object.assign(x,{name,t,d,done:false,id:nextID++}))
 if(x.id===pinned)pinned=null
 home();draw();notify(t===null?'Đã lưu vào Hộp việc':'Đã lưu vào lịch',()=>{if(old)Object.assign(old,before);else tasks=tasks.filter(y=>y!==x);pinned=pin})
 }
}
function habitList(){show('Thói quen','<p>'+habits.filter(h=>h[1]).length+' trong '+habits.length+' thói quen đã hoàn thành.</p>'+habits.map(([name,d],i)=>'<button class=habit aria-pressed="'+d+'" onclick="water('+i+')">'+flower(d,i)+esc(name)+'<small>'+(d?'Đã xong':'Chưa xong')+'</small>'+icon(d?'check':'plus')+'</button>').join(''))}
function water(i){habits[i][1]=!habits[i][1];closePanel();draw();if(habits[i][1])bloom();notify(habits[i][1]?'Một bông hoa vừa nở':'Đã mở lại thói quen',()=>habits[i][1]=!habits[i][1])}
function goals(){show('Mục tiêu','<h3>TOEIC 750</h3><p>Bước hôm nay</p>'+rows(tasks.filter(x=>x.id===2)))}
function stats(){show('Tiến độ hôm nay','<p>'+$('summary').textContent+'</p><h3>'+doneMinutes+' phút tập trung</h3><p>Những việc vừa hoàn thành</p>'+rows(scheduled().filter(x=>x.done)))}
function journal(){show('Nhật ký','<label>Một điều bạn muốn nhớ hôm nay<textarea id=note placeholder="Chiều nay mình…"></textarea></label><p>Chỉ giữ trong bản thử đến khi tải lại.</p><button class=cta onclick="home()">Xong</button>');$('note').value=note;$('note').oninput=()=>note=$('note').value}
let audio,volume,sounding=false,level=25
async function sound(){
 try{
  if(!audio){
   audio=new AudioContext();volume=audio.createGain();volume.gain.value=0;volume.connect(audio.destination)
   const len=audio.sampleRate*12,buf=audio.createBuffer(2,len,audio.sampleRate)
   for(let j=0;j<2;j++){
    const x=buf.getChannelData(j)
    let lo=0,mid=0
    for(let i=0;i<len;i++){
     const n=Math.random()*2-1,t=i/len,sw=.58+.23*Math.sin(6*Math.PI*t+j*.5)+.15*Math.sin(10*Math.PI*t)
     lo+=.018*(n-lo);mid+=.25*(n-mid)
     x[i]=(lo*2.7+mid*.28+n*.022)*sw*Math.min(1,i/1500,(len-i)/1500)
    }
   }
   const src=audio.createBufferSource();src.buffer=buf;src.loop=true;src.connect(volume);src.start()
  }
  await audio.resume();sounding=!sounding;adjust(level)
  document.querySelectorAll('.sound').forEach(b=>{b.innerHTML=icon(sounding?'mute':'sound')+(b.classList.contains('ico')?'':sounding?'Tắt tiếng sóng':'Bật tiếng sóng');b.ariaLabel=b.title=sounding?'Tắt tiếng sóng':'Bật tiếng sóng';b.setAttribute('aria-pressed',sounding)})
 }catch{show('Âm thanh','<p>Trình duyệt chưa mở được âm thanh. Bạn vẫn có thể sử dụng đồng hồ.</p>')}
}
function adjust(v){level=Number(v);if(volume)volume.gain.setTargetAtTime(sounding?level*.005:0,audio.currentTime,.18)}
function settings(){
 show('Không gian','<h3>Bên hồ chiều</h3><p class=quiet>'+scenes[scene]+' · '+fmt(now)+'</p><button class=setting onclick="view(true)">'+icon('eye')+'Ngắm cảnh</button><button class=setting onclick="changeMotion();settings()">'+icon(motion?'pause':'wind')+(motion?'Tắt':'Bật')+' chuyển động</button><button class="setting sound" onclick="sound()">'+icon(sounding?'mute':'sound')+(sounding?'Tắt':'Bật')+' tiếng sóng</button><label>Âm lượng<input type=range min=0 max=100 value="'+level+'" oninput="adjust(this.value)"></label><button class=setting onclick="demoPanel()">'+icon('grid')+'Thử các tình huống'+icon('next')+'</button><p class=quiet>Đây là bản thử độc lập. Thời gian trong ngày được cố định. Dữ liệu mẫu sẽ đặt lại khi tải lại trang.</p>')
}
$('modal').addEventListener('click',e=>{if(e.target===$('modal')){const r=$('modal').getBoundingClientRect();if(e.clientX<r.left||e.clientY<r.top)closePanel()}})
let startY=0
$('modal').querySelector('header').addEventListener('touchstart',e=>startY=e.touches[0].clientY,{passive:true})
$('modal').querySelector('header').addEventListener('touchend',e=>{if(innerWidth<=840&&e.changedTouches[0].clientY-startY>64)closePanel()},{passive:true})
let duration=25
function focusTask(){$("toast").hidden=true;closePanel();$('immersive').hidden=false;document.body.classList.add('focused');showTime();$('run').focus()}
function returnHome(){$('immersive').hidden=true;document.body.classList.remove('focused');draw()}
function showTime(){
 $('chosen').textContent=chosen()?.name||'Phiên tự do'
 $('clock').textContent=fmt(session?.left??duration*60)
 $('durations').hidden=!!session
 if(!session)$('durations').innerHTML=[15,25,50].map(n=>'<button class="'+(duration===n?'cta':'glass')+'" onclick="duration='+n+';showTime()">'+n+' phút</button>').join('')
 $('run').innerHTML=icon(session?.until?'pause':'play')+(session?.until?'Tạm dừng':session?'Tiếp tục':'Bắt đầu')
 $('end').hidden=!session
}
function run(){
 undo=null
 if(!session)session={id:chosen()?.id,left:duration*60}
 if(session.until){session.left=Math.max(0,Math.ceil((session.until-Date.now())/1000));session.until=0}
 else session.until=Date.now()+session.left*1000
 showTime();draw()
}
function complete(id){finish(true);if(tasks.find(x=>x.id===id&&!x.done))toggle(id)}
function finish(silent=false){
 if(!session)return
 let id=session.id,mins=Math.floor((duration*60-session.left)/60)
 doneMinutes+=mins;session=null;returnHome()
 if(!silent)show('Đã kết thúc phiên','<p>'+(mins?('Bạn đã tập trung '+mins+' phút.'):'Phiên vừa rồi dưới một phút.')+'</p>'+(id!==undefined?'<p>Việc vẫn đang mở. Bạn đã làm xong chưa?</p><button class=cta onclick="toggle('+id+')">Xong việc</button>':'')+'<button onclick="home()">'+(id!==undefined?'Để làm tiếp':'Về Hôm nay')+'</button>')
}
setInterval(()=>{
 if(!session?.until)return
 let left=Math.max(0,Math.ceil((session.until-Date.now())/1000))
 if(left===session.left)return
 session.left=left;$('clock').textContent=fmt(left)
 if(!left){view(false);finish()}
},250)
window.addEventListener('keydown',e=>{
 if(e.isComposing||$('modal').open)return
 if(e.key==='Escape'){view(false);returnHome();return}
 if(document.body.matches('.focused,.view'))return
 if((e.ctrlKey||e.metaKey)&&e.key==='k'){e.preventDefault();find()}
 if((e.ctrlKey||e.metaKey)&&e.key==='z'){e.preventDefault();restore()}
 if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.key==='n')edit()
})
let motion=!matchMedia('(prefers-reduced-motion: reduce)').matches,frame,render,last=0,t=0
function animate(){
 cancelAnimationFrame(frame)
 $('motion').innerHTML=icon(motion?'pause':'wind')
 $('motion').title=motion?'Tắt chuyển động':'Bật chuyển động'
 $('motion').setAttribute('aria-label',$('motion').title)
 document.body.classList.toggle('off',!motion)
 last=0
 render(t)
 if(motion&&!document.hidden)frame=requestAnimationFrame(step)
}
function step(now){if(!last||now-last>33){t+=last?Math.min(70,now-last)/1000:0;last=now;render(t)}frame=requestAnimationFrame(step)}
function changeMotion(){motion=!motion;animate()}
$('motion').onclick=changeMotion
document.addEventListener('visibilitychange',animate)
function paint(){
 const canvas=$('spark'),g=canvas.getContext('2d'),r=canvas.getBoundingClientRect(),w=r.width,h=r.height,dpr=Math.min(1.75,devicePixelRatio)
 canvas.width=w*dpr;canvas.height=h*dpr;g.scale(dpr,dpr)
 const narrow=w<=840,portrait=narrow&&w/h<.7
 let width,height,left,top
 const compact=narrow&&w/h<.7
 if(narrow){
  height=Math.max(h*(compact?.72:.85),w/1.6);width=height*1.6;left=(w-width)*(compact?.918:.9);top=compact?0:-h*.1
 }else{width=Math.max(w,h*1.6);height=width/1.6;left=(w-width)*.88;top=(h-height)*.5}
 const X=u=>left+width*u,Y=v=>top+height*v
 const horizon=Y(.642),sun=X(.718),water=height*.128,s=Math.min(w/1000,1.2)
 const sx=X(.873),sy=Y(.512)
 let seed=801
 const rand=()=> (seed=seed*16807%2147483647)/2147483647
 const points=Array.from({length:118},()=>[rand(),rand(),rand(),rand()])
 const {sin,cos,PI}=Math
 function dot(x,y,a,b,c,theta=0){g.fillStyle=c;g.beginPath();g.ellipse(x,y,a,b,theta,0,2*PI);g.fill()}
 function glow(x,y,a,c){let q=g.createRadialGradient(x,y,0,x,y,a);q.addColorStop(0,c);q.addColorStop(1,c.slice(0,7)+'00');dot(x,y,a,a,q)}
 function petal(x,y,k,phi,shade){
  g.save();g.translate(x,y);g.rotate(phi);g.scale(k,k*(.33+.67*Math.abs(cos(phi*1.7))))
  g.fillStyle=shade;g.beginPath();g.moveTo(-6,0);g.bezierCurveTo(0,-6,7,-4,6,-1);g.lineTo(4,0);g.bezierCurveTo(7,2,3,6,-6,0);g.fill();g.restore()
 }
 render=time=>{
  g.clearRect(0,0,w,h)
  for(let [u,v,z,q] of points){
   let a=.5+.5*sin(q*34+time*(.55+u))
   if((scene==='night'||scene==='sunset')&&z<.5){g.globalAlpha=a*.8;dot(u*w,h*v*.27,.45+z,.45+z,'#fff3dc')}
   const dx=(u-.5)*(width*(portrait?.12:.06)+water*v*.56)
   let x=sun+dx+sin(time*1.2+q*17)*5,y=horizon+water*v+sin(time+z*14)*1.3
   if(scene!=='rain'&&(v>.19||dx<0)){
    g.globalAlpha=a*.64;dot(x,y,(1.6+z*11)*(.6+s*.45),.4+q*.52,'#fff4c0',sin(z+time)*.023)
   }
   if(scene!=='day'&&q<.22){
    g.globalAlpha=a*.42
    dot(sx+(u-.5)*width*(portrait?.18:.09),horizon+water*(.25+v*.53),4+z*7,.65,'#ffd894')
   }
  }
  if(scene==='rain'){
   for(let [u,v,z,q] of points){
    const y=(v+time*(.21+q*.23))%1*h,x=w*u-y*.08
    g.globalAlpha=.11+z*.18;g.strokeStyle='#daedff';g.lineWidth=.65+q*.5
    g.beginPath();g.moveTo(x,y);g.lineTo(x-1.4,y+9+9*z);g.stroke()
    if(u<.44){
     let p=(time*.7+v)%1
     g.globalAlpha=.4*(1-p)
     g.beginPath();g.ellipse(w*(.1+u*1.6),horizon+water*(.14+.75*q),p*16,p*3,0,0,2*PI);g.stroke()
    }
   }
  }
  if(scene==='sunset'||scene==='night')for(let [u,v,z,k] of points.slice(0,narrow?26:44)){
   const a=.5+.5*sin(6*u+time*(.95+z)),x=w*u+sin(time*.66+v*40)*14,y=horizon+water*(.69+v*.93)+cos(time*.85+z*26)*12
   g.globalAlpha=a*.88;glow(x,y,6+k*11,'#ffac4f99');dot(x,y,1+z*.8,1+z*.8,'#fff6a5')
  }
  if(scene!=='rain'&&scene!=='night')for(let [u,v,z,k] of points.slice(0,24)){
   let p=(v+time*(.022+u*.012))%1
   let x=X(.77+z*.21)-w*p*(.14+.15*u)+sin(p*13+u*6)*17
   let y=Y(.14+k*.095)+p*height*(.65)
   g.globalAlpha=.92*sin(PI*p)
   petal(x,y,(.46+z*.6)*(narrow?.73:1),k*16+time*(.75+u*.62),u>.44?'#ffd8c1':'#ff9b9d')
  }
  if(scene!=='day')for(let [u,v,z,q] of points.slice(0,25)){
   let p=(v+time*.085)%1
   g.globalAlpha=.10*(1-p)
   let x=sx-(portrait?-1:1)*p*39*s+sin(p*6+time*.7)*14*p
   glow(x,sy-p*h*.12,(4+p*24)*(.55+s*.5),'#fff5e4')
  }
  g.globalAlpha=.35+.12*sin(time*2.8)
  if(scene!=='day')glow(X(.86),Y(.62),s*62,'#ffb14583')
  const flight=((time+14)%66)/36
  if(scene!=='rain'&&scene!=='night'&&flight<1){
   for(let j=0;j<6;j++){
    let x=w*(.30+flight*.64)-j*(narrow?10:19),y=h*(compact?.31:.36)-flight*h*.11+Math.sin(j*1.7)*h*.015+j*2
    let size=(narrow?4.1:6.3)*(1+.16*sin(j)),wing=sin(time*4.6+j*2)*size*.56
    g.globalAlpha=Math.min(1,flight*6,(1-flight)*6)*.84
    g.beginPath();g.moveTo(x-size,y+wing);g.quadraticCurveTo(x-size*.4,y+wing*.5-1,x,y+1);g.quadraticCurveTo(x+size*.4,y+wing*.5-1,x+size,y+wing);g.lineWidth=narrow?1:1.3;g.strokeStyle='#302543';g.stroke()
   }
  }
  g.globalAlpha=1
 }
 animate()
}
function bloom(){
 if(!motion)return
 const box=$('work').getBoundingClientRect()
 for(let i=0;i<14;i++){
  let el=document.createElement('div')
  el.style.cssText='pointer-events:none;position:fixed;z-index:6;left:'+(box.left+box.width*.44)+'px;top:'+(box.bottom-22)+'px;background:'+['#ffd495','#ffb3b8','#fff1cb'][i%3]+';border-radius:90% 10%;width:9px;height:6px'
  document.body.appendChild(el)
  let x=Math.random()*250-125,y=-Math.random()*100-60
  el.animate([{transform:'none'},{transform:'translate('+x+'px,'+y+'px) rotate(135deg)',opacity:1,offset:.46},{transform:'translate('+x*1.45+'px,'+(y+50)+'px) rotate(340deg)',opacity:0}],{duration:820+Math.random()*520,easing:'ease-out'}).onfinish=()=>el.remove()
 }
}
paint()
window.addEventListener('resize',paint)
window.addEventListener('hashchange',()=>loadDemo(location.hash.slice(1)))
loadDemo(location.hash.slice(1))
