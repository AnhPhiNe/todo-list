// @ts-nocheck
/* eslint-disable */
/**
 * Cảnh "Hôm nay": bầu trời canvas, mặt trời kéo được, mây, hoa, bụi cây thói quen.
 * Mã chuyển từ mockup 11-quang-canh.html, giữ nguyên hình và chuyển động; dữ liệu vào ra qua `host`.
 */
import { greetFor } from '../../lib/greeting';

export function mountToday(host) {
  var alive = true;
  var timers = [];
  var winListeners = [];
  function si(f, ms) { var id = setInterval(f, ms); timers.push(id); return id; }
  function onWin(t, f) { window.addEventListener(t, f); winListeners.push([t, f]); }
  function sto(f, ms) { return setTimeout(function () { if (alive) f(); }, ms); }
  function raf(f) { return requestAnimationFrame(function (ts) { if (alive) f(ts); }); }

/* ===== tiện ích ===== */
function spring(k,c){var w0=Math.sqrt(k),z=c/(2*Math.sqrt(k)),wd=w0*Math.sqrt(1-z*z),p=[],N=48,T=Math.log(1/0.003)/(z*w0);for(var i=0;i<=N;i++){var t=T*i/N;p.push((1-Math.exp(-z*w0*t)*(Math.cos(wd*t)+(z*w0/wd)*Math.sin(wd*t))).toFixed(4));}return 'linear('+p.join(',')+')';}
host.root.style.setProperty('--spring',spring(170,13));
var $=function(i){return document.getElementById(i)};
function pad(n){return (n<10?'0':'')+n}
function fmt(m){m=((Math.round(m)%1440)+1440)%1440;return pad(Math.floor(m/60))+':'+pad(m%60)}
function clamp(v,a,b){return Math.max(a,Math.min(b,v))}
function hex(h){var n=parseInt(h.slice(1),16);return [n>>16,(n>>8)&255,n&255]}
function hex2(s){return s.charAt(0)==='#'?hex(s):s.replace(/[^\d,]/g,'').split(',').map(Number)}
var treeC='#2F6E3F',treeF='#3B7A4A';
function mix(a,b,t){a=hex(a);b=hex(b);return 'rgb('+[0,1,2].map(function(i){return Math.round(a[i]+(b[i]-a[i])*t)}).join(',')+')'}
function mixA(a,b,t){return [0,1,2].map(function(i){return a[i]+(b[i]-a[i])*t})}
function rgb(a){return 'rgb('+a.map(Math.round).join(',')+')'}
var NS='http://www.w3.org/2000/svg';function el(n,a,p){var e=document.createElementNS(NS,n);for(var k in a)e.setAttribute(k,a[k]);p&&p.appendChild(e);return e;}
var motion=matchMedia('(prefers-reduced-motion:reduce)'),reduce=motion.matches;

/* ===== bầu trời theo giờ ===== */
var KEYS=[[0,'#050B1A','#0B1A33','#16294A'],[300,'#0E1A3A','#2A2E5A','#5B4A72'],[360,'#3B5BA0','#E59A8C','#FFC98F'],[450,'#4F95DC','#A3CDEE','#F6E3C2'],[720,'#2F84DD','#7DBDF0','#D6EDF9'],[960,'#4E8DD6','#A2C4E6','#F4D9B6'],[1065,'#33478A','#D8706A','#FFB46B'],[1150,'#162250','#4A3B72','#A35E70'],[1260,'#070F24','#111E3D','#22325C'],[1440,'#050B1A','#0B1A33','#16294A']];
function skyAt(t){t=((t%1440)+1440)%1440;for(var i=0;i<KEYS.length-1;i++){var a=KEYS[i],b=KEYS[i+1];if(t>=a[0]&&t<=b[0]){var f=(t-a[0])/(b[0]-a[0]);f=f*f*(3-2*f);return [mix(a[1],b[1],f),mix(a[2],b[2],f),mix(a[3],b[3],f)];}}return KEYS[0].slice(1);}
function alt(t){return (t>=360&&t<=1080)?Math.sin(Math.PI*(t-360)/720):-Math.sin(Math.PI*(((t-1080+1440)%1440))/720)}
var HD=['#A7CFA0','#86BC7E','#5F9F5C','#3F7E45'],HN=['#1D2D47','#16263B','#0F1C2D','#0A1520'],HW=['#E9A890','#B98F7E','#6E8A5E','#456F42'];

/* ===== dữ liệu việc ===== */
/* việc hôm nay = lịch cố định của hôm nay + việc đã xếp vào hôm nay từ Hộp việc/Lịch (cùng một kho) */
var NN=host.nhip,LBL=NN.P,TD=NN.TODAY,DKEY='nhip_today_v1',DTAG=NN.dm(TD);
var dmap={f0:1};try{var dj=JSON.parse(localStorage.getItem(DKEY));if(dj&&dj.d===DTAG)dmap=dj.x||{};}catch(e){}
var ST=NN.loadTasks();
var T=NN.todayFix.map(function(f,i){return{k:'f'+i,s:f[0],d:f[1],n:f[3],c:(LBL[f[2]]||LBL.canhan).c,x:dmap['f'+i]?1:0};});
ST.forEach(function(x,i){if(x.dn===TD&&x.b!=='gone'&&x.b!=='later')T.push({k:'t'+x.id,id:x.id,s:x.s??1200+i%8*10,unslotted:x.s==null,d:x.d,n:x.t,c:(LBL[x.p]||LBL.canhan).c,x:x.fin?1:0});});
T.sort(function(a,b){return a.s-b.s;});
function taskTime(task){return task.unslotted?'Chưa có giờ':fmt(task.s);}
/* lưu trạng thái xong: lịch cố định lưu theo ngày, việc trong kho ghi thẳng vào kho (Hộp việc thấy ngay) */
function saveDone(){var m={};T.forEach(function(t){if(t.x&&!t.id)m[t.k]=1;});try{localStorage.setItem(DKEY,JSON.stringify({d:DTAG,x:m}));}catch(e){}
  var st=NN.loadTasks(),ch=0;T.forEach(function(t){if(!t.id)return;var it=st.find(function(q){return q.id===t.id;});if(it&&!!it.fin!==!!t.x){if(t.x)it.fin=1;else delete it.fin;ch=1;}});if(ch)NN.saveTasks(st);}
(function(){var be=document.querySelector('.rail button[aria-label="Hộp việc"] em');if(be){var n=ST.filter(function(x){return x.b==='inbox';}).length;be.textContent=n;be.style.display=n?'':'none';}})();

/* ===== thời gian thật ===== */
var NOW=host.nowMinutes();
var DOW=['Chủ nhật','Thứ hai','Thứ ba','Thứ tư','Thứ năm','Thứ sáu','Thứ bảy'];
var rd=NN.dateOf(TD);$('dname').textContent=DOW[rd.getDay()]+' · '+rd.getDate()+' tháng '+(rd.getMonth()+1);
var t=300,live=false,target=null,anim=null;

/* ===== hình học ===== */
var stage=$('stage'),cv=$('sky'),ctx=cv.getContext('2d'),W,H,stageLeft=0,stageTop=0,cx,yB,R,dpr=Math.min(1.5,devicePixelRatio||1);
var stars=[],flies=[],shoot=null;
function layout(){
  var r=stage.getBoundingClientRect();stageLeft=r.left;stageTop=r.top;W=r.width;H=r.height;cv.width=W*dpr;cv.height=H*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);
  cx=W/2;yB=H*.66;R=Math.min(W*.44,H*.58);
  stars=[];for(var i=0;i<170;i++)stars.push({x:Math.random()*W,y:Math.random()*H*.62,r:Math.random()*1.4+.3,p:Math.random()*6});
  flies=[];for(i=0;i<26;i++)flies.push({x:Math.random()*W,y:H*.62+Math.random()*H*.22,a:Math.random()*6,s:.3+Math.random()*.6});
  buildArc();buildFlora();
  kickFrame(true);
}
function P(m){var th=Math.PI-(m-360)/1080*Math.PI;return [cx+R*Math.cos(th),yB-R*Math.sin(th)];}
function ang(x,y){var a=Math.atan2(yB-y,x-cx);if(a<0)a=x<cx?Math.PI:0;return clamp(360+(Math.PI-a)/Math.PI*1080,360,1440);}

/* ===== cung + chấm ===== */
var arc=$('arc'),prog,beads=[];
function arcPath(a,b){var p=P(a),q=P(b);return 'M'+p[0]+' '+p[1]+' A'+R+' '+R+' 0 0 1 '+q[0]+' '+q[1];}
function buildArc(){
  arc.innerHTML='';arc.setAttribute('viewBox','0 0 '+W+' '+H);
  var df=el('defs',{},arc);var lg=el('linearGradient',{id:'pg',x1:0,x2:1},df);el('stop',{offset:0,'stop-color':'#fff','stop-opacity':.25},lg);el('stop',{offset:1,'stop-color':'#fff','stop-opacity':1},lg);
  el('path',{d:arcPath(360,1440),fill:'none',stroke:'rgba(255,255,255,.45)','stroke-width':2,'stroke-dasharray':'1.5 10','stroke-linecap':'round'},arc);
  prog=el('path',{d:arcPath(360,361),fill:'none',stroke:'url(#pg)','stroke-width':3.5,'stroke-linecap':'round'},arc);
  [[360,'06'],[540,'09'],[720,'12'],[900,'15'],[1080,'18'],[1260,'21'],[1440,'24']].forEach(function(h){var a=P(h[0]),o=1+20/R;var x=cx+(a[0]-cx)*o,y=yB+(a[1]-yB)*o;
    var tx=el('text',{x:x,y:y+4,'text-anchor':'middle',fill:'rgba(255,255,255,.75)','font-size':12,'font-weight':700,'font-family':'DM Sans'},arc);tx.textContent=h[1]+':00';});
  beads=T.map(function(task,i){var p=P(task.s+task.d/2),g=el('g',{class:'bead',transform:'translate('+p[0]+','+p[1]+')',tabindex:0},arc);
    var halo=el('circle',{class:'halo',r:9,fill:task.c,opacity:0},g);
    el('circle',{class:'c',r:8,fill:task.x?'#fff':task.c,stroke:'#fff','stroke-width':3},g);
    var ck=el('path',{d:'M-4 0l3 3 5-6',stroke:task.c,'stroke-width':2.4,fill:'none','stroke-linecap':'round','stroke-linejoin':'round',opacity:task.x?1:0},g);
    g.addEventListener('mouseenter',function(){showTip(task,p)});g.addEventListener('mouseleave',hideTip);
    g.addEventListener('click',function(){toggle(i)});
    return {g:g,halo:halo,ck:ck};});
  refreshBeads();
}
function refreshBeads(){T.forEach(function(task,i){var b=beads[i];if(!b)return;var c=b.g.querySelector('.c');c.setAttribute('fill',task.x?'#fff':task.c);b.ck.setAttribute('opacity',task.x?1:0);});}

/* ===== hoa trên đồi ===== */
var flora=$('flora'),flowers=[],win,winGlow;
/* thẻ hai bên */
var HB=[{n:'Thiền',c:'#FF8A6B',on:1},{n:'Thể dục',c:'#7CE3B0',on:1},{n:'Đọc sách',c:'#9EC2FF',on:0},{n:'Ngủ 23h',c:'#FFC65C',on:0}];
function drawSides(){
  var cur=live?NOW:t,list=T.map(function(x,i){return {x:x,i:i}}).filter(function(o){return !o.x.x||o.x.s+o.x.d>cur}).slice(0,4);
  $('nxl').innerHTML=T.map(function(x,i){return {x:x,i:i}}).filter(function(o){return o.x.s+o.x.d>=cur-60||!o.x.x}).slice(0,4).map(function(o){return '<div class="nx'+(o.x.x?' dn':'')+'" data-i="'+o.i+'" style="--c:'+o.x.c+'"><span class="t">'+taskTime(o.x)+'</span><span class="ck"><svg viewBox="0 0 24 24"><path d="M5 12l4.5 4.5L19 7"/></svg></span><span class="nm">'+NN.esc(o.x.n)+'</span></div>'}).join('');
  $('nxl').querySelectorAll('.nx').forEach(function(r){r.onclick=function(){toggle(+r.dataset.i)}});
  $('nxc').textContent=T.filter(function(x){return !x.x}).length+' việc';
}
function drawHabs(){
  $('habs').innerHTML=HB.map(function(h,i){var pe='';for(var a=0;a<6;a++)pe+='<ellipse cx="17" cy="7" rx="4.5" ry="7" fill="'+h.c+'" transform="rotate('+(a*60)+' 17 14)"/>';
    return '<button type="button" class="hb'+(h.on?' on':'')+'" data-i="'+i+'" aria-pressed="'+!!h.on+'" aria-label="Tưới '+NN.esc(h.n)+'"><svg viewBox="0 0 34 40" aria-hidden="true"><path d="M17 38V'+(h.on?'16':'26')+'" stroke="#58B062" stroke-width="2.6" stroke-linecap="round"/><g class="bu"><ellipse cx="17" cy="24" rx="4.5" ry="7" fill="'+h.c+'" opacity=".85"/></g><g class="bl">'+pe+'<circle cx="17" cy="14" r="4" fill="#FFE27A"/></g></svg>'+NN.esc(h.n)+'</button>'}).join('');
  $('habs').querySelectorAll('.hb').forEach(function(b){b.onclick=function(){var h=HB[+b.dataset.i];h.on^=1;b.classList.toggle('on',!!h.on);b.setAttribute('aria-pressed',!!h.on);$('hbc').textContent=HB.filter(function(x){return x.on}).length+'/4';if(h.on)toast('Đã tưới “'+h.n+'”');};});
}
function buildFlora(){
  flora.innerHTML='';flora.setAttribute('viewBox','0 0 '+W+' '+H);
  /* cảnh vật: lối mòn, cây, căn nhà nhỏ */
  var sc=el('g',{},flora);
  /* cây tán tròn, màu hòa vào lớp đồi (phối cảnh không khí) */
  function tree(x,y,s,far){var g=el('g',{transform:'translate('+x+','+y+') scale('+s+')'},sc),f=far?'var(--treeF)':'var(--tree)';
    el('rect',{x:-2.5,y:-18,width:5,height:20,rx:2,style:'fill:'+f},g);
    [[0,-38,17],[-11,-28,13],[11,-27,13],[0,-24,14]].forEach(function(c){el('circle',{cx:c[0],cy:c[1],r:c[2],style:'fill:'+f},g)});
    el('circle',{cx:-5,cy:-43,r:7,fill:'rgba(255,255,255,.10)'},g);}
  function cypress(x,y,s,far){var g=el('g',{transform:'translate('+x+','+y+') scale('+s+')'},sc),f=far?'var(--treeF)':'var(--tree)';
    el('path',{d:'M0 2C-9 -10 -8 -40 0 -64C8 -40 9 -10 0 2Z',style:'fill:'+f},g);}
  cypress(W*.29,H*.645,.6,1);tree(W*.32,H*.65,.55,1);
  tree(W*.70,H*.635,.55,1);cypress(W*.725,H*.632,.6,1);
  /* căn nhà nhỏ trên sườn đồi xa */
  var fdefs=el('defs',{},flora);
  var wh=el('radialGradient',{id:'winHalo'},fdefs);
  el('stop',{offset:'0%','stop-color':'#FFD982','stop-opacity':.65},wh);
  el('stop',{offset:'45%','stop-color':'#FFB85C','stop-opacity':.25},wh);
  el('stop',{offset:'100%','stop-color':'#FFB85C','stop-opacity':0},wh);
  var hs=el('g',{transform:'translate('+W*.62+','+H*.648+') scale('+Math.max(.55,W/2400)+')'},sc);
  el('rect',{x:-20,y:-22,width:40,height:24,rx:3,style:'fill:var(--treeF);stroke:rgba(210,224,255,.16);stroke-width:.9'},hs);
  el('path',{d:'M-25 -20L0 -40L25 -20Z',style:'fill:var(--tree);stroke:rgba(210,224,255,.2);stroke-width:.9'},hs);
  el('rect',{x:10,y:-36,width:5,height:10,style:'fill:var(--tree)'},hs);
  winGlow=el('circle',{cx:-8,cy:-11,r:26,fill:'url(#winHalo)',opacity:0},hs);
  win=el('rect',{x:-12,y:-15,width:8,height:8,rx:1.5,fill:'#FFD978'},hs);
  /* luống hoa ở giữa: mỗi việc một bông, xếp hài hòa trong khoảng đồi bên phải sidebar */
  flowers=T.map(function(task,i){var span=T.length>1?(i/(T.length-1)):.5,x=W*(.39+span*.30),y=H*.806+Math.sin(i*1.9)*H*.011;
    var g=el('g',{class:'fl'+(task.x?' on':''),transform:'translate('+x+','+y+')'},flora);
    el('ellipse',{cx:0,cy:2,rx:13,ry:3.5,fill:'rgba(0,0,0,.18)'},g);
    var bu=el('g',{class:'bu'},g);
    el('path',{d:'M0 1C-1 -9 1 -16 0 -24',stroke:'#47A258','stroke-width':3.4,fill:'none','stroke-linecap':'round'},bu);
    el('path',{d:'M-1 -9C-9 -10 -12 -14 -10 -18C-6 -16 -3 -13 -1 -9Z',fill:'#62BF6D'},bu);
    el('path',{d:'M1 -12C8 -13 11 -16 9 -20C5 -18 3 -15 1 -12Z',fill:'#4DA75A'},bu);
    el('path',{d:'M0 -39C6 -35 8 -28 4 -23C1.5 -21 -1.5 -21 -4 -23C-8 -28 -6 -35 0 -39Z',fill:task.c},bu);
    el('path',{d:'M0 -38C2.5 -34 3 -28 0 -24C-3 -28 -2.5 -34 0 -38Z',fill:'rgba(255,255,255,.28)'},bu);
    el('path',{d:'M-4 -23Q0 -20 4 -23L0 -26Z',fill:'#3F8F4E'},bu);
    var bl=el('g',{class:'bl'},g),sw=el('g',{class:'sw',style:'animation-delay:'+(-i*.7)+'s'},bl);
    el('path',{d:'M0 1C-3 -18 3 -33 0 -52',stroke:'#47A258','stroke-width':3.8,fill:'none','stroke-linecap':'round'},sw);
    el('path',{d:'M-1 -18C-12 -19 -16 -25 -13 -29C-7 -27 -3 -23 -1 -18Z',fill:'#62BF6D'},sw);
    el('path',{d:'M1 -25C11 -26 14 -31 11 -35C6 -33 3 -29 1 -25Z',fill:'#4DA75A'},sw);
    var h=el('g',{transform:'translate(0,-56)'},sw);
    el('circle',{r:22,fill:task.c,opacity:.14},h);
    for(var a=0;a<6;a++)el('ellipse',{cx:0,cy:-12.5,rx:7.2,ry:12.5,fill:task.c,opacity:.92,transform:'rotate('+(a*60)+')'},h);
    for(var a2=0;a2<6;a2++)el('ellipse',{cx:0,cy:-9.5,rx:4.8,ry:9,fill:'#fff',opacity:.24,transform:'rotate('+(a2*60+30)+')'},h);
    el('circle',{r:7.5,fill:'#FFE27A'},h);
    el('circle',{r:4.2,fill:'#F6B13A',opacity:.85},h);
    el('circle',{cx:-2,cy:-2,r:1.6,fill:'#FFF9D8'},h);
    return g;});
  if(!T.length){
    var sg=el('g',{class:'seedcta',transform:'translate('+W*.54+','+H*.80+') scale('+Math.max(.9,Math.min(1.25,W/1250))+')',tabindex:0,role:'button','aria-label':'Gieo việc đầu tiên'},flora);
    el('ellipse',{cx:0,cy:4,rx:40,ry:9,fill:'rgba(0,0,0,.18)'},sg);
    el('path',{d:'M-30 4C-20 -12 20 -12 30 4Z',fill:'#8C6A47'},sg);
    el('path',{d:'M-22 2C-12 -6 12 -6 22 2',stroke:'rgba(255,255,255,.2)','stroke-width':2,fill:'none','stroke-linecap':'round'},sg);
    el('path',{d:'M0 -8V-24',stroke:'#58B062','stroke-width':3.2,fill:'none','stroke-linecap':'round'},sg);
    el('path',{d:'M0 -19c-9 0-13-5-13-10 8 0 13 4 13 10zM0 -15c8 0 12-4 12-9-8 0-12 3-12 9z',fill:'#7CCB78'},sg);
    el('circle',{class:'seedring',cx:0,cy:-16,r:32,fill:'none',stroke:'rgba(255,255,255,.7)','stroke-width':2,'stroke-dasharray':'4 7','stroke-linecap':'round'},sg);
    var st2=el('text',{class:'seedtx',x:0,y:30,'text-anchor':'middle'},sg);st2.textContent='Gieo việc đầu tiên';
    sg.addEventListener('click',function(){host.onAdd&&host.onAdd();});
    sg.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();host.onAdd&&host.onAdd();}});
  }
}

/* ===== tooltip, toast, toggle ===== */
var tip=$('tip');
function showTip(task,p){tip.innerHTML=taskTime(task)+(task.unslotted?'':' – '+fmt(task.s+task.d))+(task.x?' · đã xong':' · bấm để xong')+'<b>'+NN.esc(task.n)+'</b>';tip.style.left=p[0]+'px';tip.style.top=p[1]+'px';tip.style.opacity=1;}
function hideTip(){tip.style.opacity=0}
var tt;function toast(m){var e=$('toast');e.textContent=m;e.classList.add('show');clearTimeout(tt);tt=sto(function(){e.classList.remove('show')},2200);}
function burst(i){var g=flowers[i];for(var k=0;k<14;k++){var a=Math.PI*2*k/14+Math.random()*.3,r=60+Math.random()*70;
  var p=el('ellipse',{rx:4,ry:7,fill:k%3?T[i].c:'#FFE27A',class:'petal',style:'--dx:'+Math.cos(a)*r+'px;--dy:'+(Math.sin(a)*r-60)+'px;--r:'+(Math.random()*360)+'deg;transform-box:fill-box;transform-origin:center'},g);
  sto(function(n){return function(){n.remove()}}(p),1300);}}
function toggle(i){T[i].x=T[i].x?0:1;flowers[i].classList.toggle('on',!!T[i].x);refreshBeads();if(T[i].x){burst(i);toast('Một bông hoa vừa nở trên đồi!');}stats();focusTask();drawSides();}
function stats(){var d=T.filter(function(x){return x.x}).length;$('sd').textContent=d+'/'+T.length;$('lead').textContent='Còn '+(T.length-d)+' việc. Kéo mặt trời để xem cả ngày của bạn.';}

/* ===== tiêu điểm ===== */
var fi=-1;
function focusTask(){var cur=live?NOW:t,idx=-1,k='Sắp tới';
  for(var i=0;i<T.length;i++){if(T[i].x||T[i].unslotted)continue;if(cur>=T[i].s&&cur<T[i].s+T[i].d){idx=i;k='Đang diễn ra';break;}}
  if(idx<0)for(i=0;i<T.length;i++){if(!T[i].x&&!T[i].unslotted&&T[i].s>=cur){idx=i;break;}}
  if(idx<0)for(i=0;i<T.length;i++){if(!T[i].x){idx=i;k=T[i].unslotted?'Hôm nay':'Còn tồn';break;}}
  var wb=document.querySelector('.focus .btn.w');if(wb&&wb.lastChild)wb.lastChild.nodeValue=T.length?(T.every(function(x){return x.x})?'Khép lại ngày':'Tập trung'):'Gieo việc đầu tiên';
  var rb=document.querySelector('.day-replan-trigger');if(rb)rb.hidden=!T.some(function(x){return !x.x});
  fi=idx;if(idx<0){if(!T.length){$('fn').textContent='Hôm nay chưa có việc nào';$('fk').textContent='Gieo hạt đầu tiên';$('fleft').textContent='+';}else{$('fn').textContent='Hôm nay bạn đã làm trọn '+T.length+' việc';$('fk').textContent='Tuyệt vời';$('fleft').textContent='✓';}$('fdone').style.display='none';return;}
  $('fdone').style.display='';
  var task=T[idx];$('fn').textContent=task.n;$('fk').textContent=k+' · '+taskTime(task)+(task.unslotted?'':' – '+fmt(task.s+task.d));
  var left=k==='Đang diễn ra'?Math.max(1,Math.round(task.s+task.d-cur)):task.d;$('fleft').textContent=left+'p';
  var frac=k==='Đang diễn ra'?(cur-task.s)/task.d:0;$('fring').setAttribute('stroke-dasharray',(176*frac).toFixed(1)+' 176');
  beads.forEach(function(b,j){b.halo.setAttribute('opacity',j===idx?.8:0)});}
$('fdone').onclick=function(){if(fi>=0)toggle(fi)};

/* ===== lời chào ===== */
function greet(m){return greetFor(m);}
function greetNow(m){return (T.length&&T.every(function(x){return x.x}))?'Trọn vẹn rồi':greet(m);}
function nameDot(){return (host.name||'bạn')+'.';}
function fitName(el){if((host.name||'').length>10)el.style.fontSize='0.85em';}
function setTitle(m){
  var accent=document.createElement('span');accent.className='w nm';accent.textContent=nameDot();fitName(accent);
  $('title').replaceChildren(greetNow(m)+', ',accent);
}
var lastG='';

/* ===== vẽ theo nhu cầu (dừng vòng lặp rAF khi đứng yên ban ngày) ===== */
var orb=$('orb'),rays=$('rays'),refl=$('refl'),bub=$('bub');
var frameId=0,forceDom=true,forceCanvas=true,lastDomCur=-1,lastCanvasTs=0,lastBloomCss='';
function kickFrame(redrawAll){
  if(redrawAll){forceDom=true;forceCanvas=true;}
  if(!alive||frameId)return;
  frameId=raf(frame);
}
function frame(ts){
  frameId=0;
  if(typeof document!=='undefined'&&document.hidden)return;
  if(reduce&&target!=null){t=target;target=null;anim=null;}
  if(target!=null){if(!anim||anim.to!==target)anim={from:t,to:target,st:ts};var pr=Math.min(1,(ts-anim.st)/2200),e=1-Math.pow(1-pr,3);t=anim.from+(anim.to-anim.from)*e;if(pr>=1){t=target;target=null;anim=null;}}
  else if(live){t=NOW;}
  var cur=t,sk=skyAt(cur),a=alt(cur),day=clamp((a+.12)/.45,0,1),warm=clamp(1-Math.abs(a-.05)/.3,0,1)*(a>-.2?1:0);
  var isDay=cur>=360&&cur<=1080,night=1-day,cd=0;
  var op=sunP(cur);
  var curChanged=Math.abs(cur-lastDomCur)>0.02;
  var nightAnimated=night>.05&&!reduce;

  /* canvas: ban ngày đứng yên chỉ vẽ 1 lần khi đổi giờ/kéo/xong việc; ban đêm tối đa ~30fps */
  if(forceCanvas||curChanged||(nightAnimated&&ts-lastCanvasTs>=32)){
    forceCanvas=false;
    lastCanvasTs=ts;
    var g=ctx.createLinearGradient(0,0,0,H*.9);g.addColorStop(0,sk[0]);g.addColorStop(.55,sk[1]);g.addColorStop(1,sk[2]);ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
    if(T.length&&T.every(function(x){return x.x})&&day>.2)rainbow(day);
    var rg=ctx.createRadialGradient(op[0],op[1],10,op[0],op[1],Math.max(W,H)*.7);
    rg.addColorStop(0,isDay?'rgba(255,225,160,'+(0.55*day+0.25*warm)+')':'rgba(190,210,255,.18)');rg.addColorStop(1,'rgba(255,225,160,0)');ctx.fillStyle=rg;ctx.fillRect(0,0,W,H);
    if(night>.05){ctx.fillStyle='#fff';stars.forEach(function(s){ctx.globalAlpha=night*(reduce ? .65 : .35+.65*Math.abs(Math.sin(ts/900+s.p)));ctx.beginPath();ctx.arc(s.x,s.y,s.r,0,6.3);ctx.fill();});ctx.globalAlpha=1;
      if(!reduce&&!shoot&&Math.random()<.004)shoot={x:Math.random()*W*.7+W*.1,y:Math.random()*H*.25,l:0};
      if(!reduce&&shoot){shoot.l+=14;var sx=shoot.x+shoot.l,sy=shoot.y+shoot.l*.45;var sg=ctx.createLinearGradient(sx-120,sy-54,sx,sy);sg.addColorStop(0,'rgba(255,255,255,0)');sg.addColorStop(1,'rgba(255,255,255,'+night*.9+')');ctx.strokeStyle=sg;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(sx-120,sy-54);ctx.lineTo(sx,sy);ctx.stroke();if(shoot.l>360)shoot=null;}}
    if(!reduce&&night>.3){flies.forEach(function(f){f.a+=.02*f.s;f.x+=Math.cos(f.a)*.6;f.y+=Math.sin(f.a*1.3)*.4;var al=(night-.3)*(.5+.5*Math.sin(ts/400+f.a*3));var fg=ctx.createRadialGradient(f.x,f.y,0,f.x,f.y,9);fg.addColorStop(0,'rgba(255,240,150,'+al+')');fg.addColorStop(1,'rgba(255,240,150,0)');ctx.fillStyle=fg;ctx.fillRect(f.x-9,f.y-9,18,18);});}
  }

  /* DOM/SVG: chỉ ghi lại khi cur thay đổi hoặc có cập nhật bắt buộc (không ép Style/Paint 60fps khi đứng yên) */
  if(forceDom||curChanged){
    forceDom=false;
    lastDomCur=cur;
    stage.classList.toggle('night-on',day<.5);
    orb.style.left=op[0]+'px';orb.style.top=op[1]+'px';orb.classList.toggle('moon',!isDay);
    rays.style.left=op[0]+'px';rays.style.top=op[1]+'px';rays.style.opacity=isDay?(.35+.65*day)*(1-.65*cd):0;
    bub.textContent=(dragging?'Lúc ':'')+fmt(cur)+(isDay?'':' · trăng');
    orb.setAttribute('aria-valuenow',Math.round(clamp(cur<360?cur+1440:cur,360,1440)));
    orb.setAttribute('aria-valuetext',fmt(cur));
    var pe=clamp(cur<360?cur+1440:cur,361,1440);prog.setAttribute('d',arcPath(360,pe));
    var skyB=hex2(sk[2]),AER=[.38,.2,.06,0];
    for(var i=0;i<4;i++){var base=mixA(hex(HN[i]),hex(HD[i]),day);base=mixA(base,hex(HW[i]),warm*.4);base=mixA(base,skyB,AER[i]);
      var top=mixA(base,[255,244,214],.16*day+.12*warm),bot=mixA(base,[0,0,0],.18);
      $('g'+(i+1)+'a').setAttribute('stop-color',rgb(top));$('g'+(i+1)+'b').setAttribute('stop-color',rgb(bot));$('h'+(i+1)).setAttribute('fill','url(#g'+(i+1)+')');
      if(i===2)treeC=rgb(mixA(base,[0,0,0],.28));if(i===1)treeF=rgb(mixA(base,[0,0,0],.22));}
    document.querySelectorAll('.mist').forEach(function(m){m.setAttribute('opacity',(.1+.45*warm+.2*day*(cur<660?1:0)).toFixed(2))});
    flora.style.setProperty('--tree',treeC);flora.style.setProperty('--treeF',treeF);
    var rt=host.root.style;rt.setProperty('--sky0',sk[0]);rt.setProperty('--sky1',sk[1]);rt.setProperty('--sky2',sk[2]);rt.setProperty('--day',day.toFixed(2));
    refl.style.left=op[0]+'px';refl.style.opacity=isDay?Math.max(day,warm):.6;refl.classList.toggle('moon',!isDay);
    $('clock').textContent=fmt(cur);
    if(win){win.setAttribute('fill',night>.4?'#FFD978':'rgba(255,255,255,.35)');winGlow.setAttribute('opacity',(night*.85).toFixed(2));}
    var flBright=(0.55+0.45*day).toFixed(2);
    if(flBright!==lastBloomCss){
      lastBloomCss=flBright;
      flora.style.filter='brightness('+flBright+')';
      var hsv=$('habsvg');if(hsv)hsv.style.filter='brightness('+(0.6+0.4*day).toFixed(2)+')';
    }
    if(!dragging&&lastSide!==Math.round(cur/15)){lastSide=Math.round(cur/15);drawSides();}
    var gg=greetNow(cur);if(gg!==lastG&&introDone){lastG=gg;setTitle(cur);raf(function(){$('title').classList.add('in')});}
    focusTask();
  }

  if(target!=null||dragging||nightAnimated)frameId=raf(frame);
}

/* ===== kéo mặt trời ===== */
var dragging=false;
orb.addEventListener('pointerdown',function(e){dragging=true;live=false;target=null;orb.classList.add('drag');orb.setPointerCapture(e.pointerId);setPreset(null);kickFrame(true);});
orb.addEventListener('pointermove',function(e){if(!dragging)return;t=ang(e.clientX-stageLeft,e.clientY-stageTop);kickFrame(true);});
function endDrag(){if(!dragging)return;dragging=false;orb.classList.remove('drag');kickFrame(true);sto(function(){if(!dragging&&target==null&&!pinned){target=NOW;live=true;setPreset('now');kickFrame(true);}},1600);}
orb.addEventListener('pointerup',endDrag);orb.addEventListener('pointercancel',endDrag);
orb.addEventListener('keydown',function(e){if(e.key==='ArrowRight'){live=false;t=clamp(t+15,360,1440);kickFrame(true);}if(e.key==='ArrowLeft'){live=false;t=clamp(t-15,360,1440);kickFrame(true);}});
var pinned=false;
function setPreset(v){document.querySelectorAll('.tm button').forEach(function(b){b.classList.toggle('on',b.dataset.t===v)});}
document.querySelectorAll('.tm button').forEach(function(b){b.onclick=function(){setPreset(b.dataset.t);if(b.dataset.t==='now'){pinned=false;target=NOW;live=true;}else{pinned=true;live=false;target=+b.dataset.t;}kickFrame(true);};});

/* ===== ánh sáng theo chuột + thị sai (gom vào rAF + GPU transform, không reflow) ===== */
var light=$('light'),hills=$('hills'),moveRaf=0,mxClient=0,myClient=0;
function applyPointerParallax(){
  moveRaf=0;
  if(reduce||!W||!H)return;
  var x=mxClient-stageLeft,y=myClient-stageTop;
  light.style.transform='translate3d('+x+'px,'+y+'px,0)';
  var mx=x/W-.5,my=y/H-.5;hills.style.transform='translate3d('+(-mx*18)+'px,'+(-my*8)+'px,0)';
}
stage.addEventListener('pointermove',function(e){
  if(reduce)return;
  mxClient=e.clientX;myClient=e.clientY;
  if(!moveRaf)moveRaf=raf(applyPointerParallax);
});

/* ===== hiển thị ngay ở giờ hiện tại ===== */
var introDone=false,lastSide=null;
$('aiok').onclick=function(){$('aitx').innerHTML='<b>Đã áp dụng.</b> “Rà soát biểu đồ” nằm ở 15:15 – 16:15.';};
layout();onWin('resize',layout);
stats();drawHabs();
var start=host.pinnedMinute===null?null:String(host.pinnedMinute);
var savedSky=null;try{savedSky=localStorage.getItem('nhip_sky_t');}catch(e){}
var goal=start?+start:(savedSky!==null&&savedSky!==''&&!isNaN(+savedSky)?+savedSky:NOW);
if(start||(savedSky!==null&&savedSky!=='')){if(start){document.documentElement.classList.add('static');reduce=true;}pinned=true;setPreset(null);}
t=goal;
live=!pinned;
function changeMotion(e){reduce=Boolean(start)||e.matches;if(reduce){shoot=null;hills.style.transform='';light.style.transform='';}kickFrame(true);}
motion.addEventListener?.('change',changeMotion);
function onVis(){if(!document.hidden){NOW=host.nowMinutes();kickFrame(true);}}
document.addEventListener('visibilitychange',onVis);
kickFrame(true);
introDone=true;lastG=greetNow(goal);setTitle(goal);
['title','focus','dock','sideL','sideR'].forEach(function(i){$(i).classList.add('in')});
focusTask();drawSides();
si(function(){var nextNow=host.nowMinutes();if(nextNow!==NOW){NOW=nextNow;if(live)kickFrame(true);}},20000);

/* ================= MÂY VIỆC ================= */
var cloudy=T.length?T.filter(function(x){return !x.x}).length/T.length:0;
function sunP(m){var f,top;
  if(m>=360&&m<=1080){f=(m-360)/720;top=H*.085;}else{var mm=m<360?m+1440:m;f=(mm-1080)/720;top=H*.11;}
  return [W*(.24+.69*f),yB-(yB-top)*Math.pow(Math.sin(Math.PI*f),.4)];}
function rainbow(a){var cols=['255,96,96','255,170,72','255,226,96','112,208,124','92,160,255','150,112,232'];ctx.save();ctx.globalAlpha=.3*a;ctx.lineWidth=13;
  cols.forEach(function(c,k){ctx.strokeStyle='rgb('+c+')';ctx.beginPath();ctx.arc(W*.55,H*.84,H*.64-k*13,Math.PI,0);ctx.stroke();});ctx.restore();}
var SL=[[.28,.21],[.41,.125],[.56,.105],[.71,.125],[.85,.20],[.32,.35],[.83,.34]],CL=[];
function slotOf(i){var base=SL[i%SL.length],row=Math.floor(i/SL.length);return [Math.min(.92,base[0]+row*.04),Math.min(.42,base[1]+row*.07)];}
function drawClouds(){
  var box=$('clouds'),cur=live?NOW:t;
  T.forEach(function(task,i){
    var c=CL[i];
    if(!c){c=document.createElement('button');c.type='button';c.className='cl new';
      c.style.setProperty('--s',(.84+task.d/220).toFixed(2));
      c.innerHTML='<span class="bd" style="animation-delay:'+(-i*1.3)+'s"><span class="tm">'+fmt(task.s)+'</span><span class="nm">'+NN.esc(task.n)+'</span></span>';
      c.setAttribute('aria-label','Đánh dấu xong: '+task.n);
      c.onclick=function(){if(!T[i].x)toggle(i)};
      box.appendChild(c);CL[i]=c;(function(cc){sto(function(){cc.classList.remove('new')},reduce?0:900+i*120)})(c);}
    if(!task.x&&!c.dataset.moving){c.style.left=slotOf(i)[0]*100+'%';c.style.top=slotOf(i)[1]*100+'%';}
    c.classList.toggle('over',!task.x&&!task.unslotted&&task.s+task.d<=cur);
    c.classList.toggle('now',!task.x&&cur>=task.s&&cur<task.s+task.d);
    if(!c.dataset.moving)c.classList.toggle('gone',!!task.x);
  });
}
function rainOn(i,done){
  sto(done,reduce?0:260);return;
  var c=CL[i],f=flowers[i];if(!c||!f){done();return;}
  var sr=stage.getBoundingClientRect(),fr=f.getBoundingClientRect(),fx=fr.left+fr.width/2-sr.left;
  c.dataset.moving=1;c.style.left=(fx/W*100)+'%';c.style.top='64%';
  sto(function(){
    var cr=c.getBoundingClientRect(),y=cr.bottom-sr.top-14,r=document.createElement('div');r.className='rain';
    r.style.left=fx+'px';r.style.top=y+'px';r.style.height=Math.max(40,H*.79-y)+'px';stage.appendChild(r);
    sto(function(){c.classList.add('gone');delete c.dataset.moving;},650);
    sto(done,750);sto(function(){r.remove()},1600);
  },reduce?0:950);
}
function toggle(i){
  T[i].x=T[i].x?0:1;
  if(T[i].x){rainOn(i,function(){flowers[i].classList.add('on');burst(i);toast('Một bông hoa vừa nở!');stats();focusTask();});}
  else{flowers[i].classList.remove('on');stats();focusTask();}
  drawClouds();
}
// lời nhắc cách chơi chỉ hiện ở 3 lần mở đầu (đếm trong localStorage, lỗi bộ nhớ thì cứ hiện)
var gardenTip=(function(){try{var k='nhip.hint.today-garden',n=parseInt(localStorage.getItem(k)||'0',10)||0;if(n>=3)return false;localStorage.setItem(k,String(n+1));return true;}catch(e){return true;}})();
function updateGardenHint(){
  var gh=$('ghint');if(!gh||!HS)return;
  var d=T.filter(function(x){return x.x}).length,hd=HS.filter(function(x){return x.on}).length;
  gh.innerHTML=!T.length?'<b>Chưa có việc hôm nay</b><i></i><span class="sub">Thêm việc, hoặc xếp việc từ Hộp việc vào lịch</span>':(d===T.length&&hd===HS.length&&T.length)?'<b>Trời quang rồi!</b><i></i><span>Khu vườn hôm nay đã nở trọn</span>':
    '<span><b>'+d+'/'+T.length+'</b> việc nở hoa</span><i></i><span><b>'+hd+'/'+HS.length+'</b> thói quen</span>'+(gardenTip?'<i></i><span class="sub">Chạm vào hoa hoặc bụi cây để chăm sóc thói quen</span>':'');
}
var wasAll=null;
function celebrate(){if(reduce)return;var cols=['#FF9AC6','#FFE27A','#9EC2FF','#7CE3B0','#C9B6FF'];for(var k=0;k<12;k++){var q=document.createElement('i');q.className='cf';q.style.left=(Math.random()*100)+'%';q.style.background=cols[k%5];q.style.animationDelay=(Math.random()*.4)+'s';q.style.setProperty('--dx',(Math.random()*160-80)+'px');stage.appendChild(q);(function(n){sto(function(){n.remove()},2300)})(q);}}
function stats(){saveDone();var d=T.filter(function(x){return x.x}).length,n=T.length-d;var allNow=T.length>0&&n===0;if(wasAll===null)wasAll=allNow;else{if(allNow&&!wasAll&&introDone)celebrate();wasAll=allNow;}cloudy=T.length?n/T.length:0;
  $('sd').textContent=d+'/'+T.length;
  $('lead').textContent=n?('Còn '+n+' việc hôm nay. Xong một việc là một bông hoa nở trên đồi.'):(T.length?'Trời quang rồi! Bạn đã xong mọi việc hôm nay.':'Hôm nay chưa có việc nào. Thêm một việc để gieo hạt đầu tiên.');
  updateGardenHint();}
var SUN='<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="5" fill="#FFD978"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" stroke="#FFD978" stroke-width="2" stroke-linecap="round"/></svg>';
var CLD='<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18h10a4 4 0 000-8 5.5 5.5 0 00-10.6 1.5A3.3 3.3 0 007 18z" fill="rgba(255,255,255,.85)"/></svg>';
function drawSides(){if(drawSides.d)return;drawSides.d=1;
  var W7=[['T2',55,1],['T3',95,1],['T4',70,0],['T5',80,1],['T6',60,1],['T7',45,0],['CN',75,0]];
  $('nxl').innerHTML='<div class="wk">'+W7.map(function(d,i){return '<div class="'+(i===6?'td':'')+'">'+(i===6?CLD:(d[2]?SUN:CLD))+'<i class="'+(d[1]<60?'lo':'')+'" style="height:'+Math.round(d[1]/100*40)+'px"></i>'+d[0]+'</div>'}).join('')+'</div><div class="wkn">Trời quang <b>4/6 ngày</b> vì xong hết việc. Thứ Ba nắng đẹp nhất với 1g35 tập trung.</div>';}

/* ===== thói quen = bụi cây trong vườn ===== */
var HAB=NN.loadHabits(),HX=[.285,.335,.755,.805,.24,.855];
var HS=HAB.slice(0,6).map(function(h,i){return{id:h.id,n:h.n,c:(LBL[h.p]||LBL.canhan).c,on:h.log[NN.iso(TD)]?1:0,x:HX[i],sk:h.sk||0};});
function syncNavHab(){var e=document.getElementById('navHabit2');if(e){var all=NN.loadHabits(),k=NN.iso(TD),d=all.filter(function(x){return x.log[k];}).length;e.textContent=all.length&&d===all.length?'✓':d+'/'+all.length;}updateGardenHint();}
function saveHab(){var all=NN.loadHabits(),k=NN.iso(TD);HS.forEach(function(s){var h=all.find(function(q){return q.id===s.id;});if(!h)return;if(s.on)h.log[k]=1;else delete h.log[k];});NN.saveHabits(all);syncNavHab();}
stats();drawClouds();si(drawClouds,15000);
syncNavHab();
function buildHabits(){
  var s=$('habsvg');s.innerHTML='';s.setAttribute('viewBox','0 0 '+W+' '+H);
  var k=Math.max(.85,Math.min(1.22,W/1250));
  HS.forEach(function(h,i){
    var g=el('g',{class:'hab'+(h.on?' on':''),transform:'translate('+(W*h.x)+','+(H*.805)+') scale('+k+')',tabindex:0,role:'button','aria-label':(h.on?'Đã tưới ':'Tưới ')+h.n},s);
    el('ellipse',{cx:0,cy:2,rx:34,ry:7.5,fill:'rgba(0,0,0,.2)'},g);
    var lf=el('g',{class:'lf'},g);
    [[-18,-13,14.5,'#357C44'],[18,-13,14.5,'#357C44'],[0,-26,18.5,'#459753'],[-10,-9,12.5,'#53AD5F'],[10,-8,12.5,'#53AD5F'],[-4,-33,9.5,'#64BE6E'],[7,-26,7,'#5EB869']].forEach(function(c){el('circle',{cx:c[0],cy:c[1],r:c[2],fill:c[3]},lf)});
    [[-15,-24],[4,-37],[17,-21],[-4,-14],[11,-9]].forEach(function(p,j){var b=el('g',{class:'bs',style:'transition-delay:'+(j*70)+'ms'},g);
      for(var a=0;a<5;a++)el('circle',{cx:p[0]+Math.cos(a*1.2566)*3.8,cy:p[1]+Math.sin(a*1.2566)*3.8,r:3.2,fill:h.c},b);el('circle',{cx:p[0],cy:p[1],r:2.3,fill:'#FFE27A'},b);});
    /* bụi lớn dần theo chuỗi ngày: <3 bụi thường, 3-6 thêm lá, 7-20 có nụ, >=21 nở hoa. Chỉ là trạng thái vẽ, mọi lớp luôn có sẵn và CSS bật/tắt theo lớp stN */
    var xs=el('g',{class:'xs'},g);
    var xl=el('g',{class:'x-leaf'},xs);
    [[-26,-15,-38],[27,-13,38],[-4,-46,6]].forEach(function(l,j){var lg=el('g',{transform:'translate('+l[0]+','+l[1]+') rotate('+l[2]+')'},xl);el('path',{d:'M0 0C-5 -5 -4 -13 0 -17C4 -13 5 -5 0 0Z',fill:j===2?'#7FD488':'#4FAE5C'},lg);el('path',{d:'M0 -1V-13',stroke:'rgba(255,255,255,.35)','stroke-width':1,'stroke-linecap':'round'},lg);});
    var BX=[[-9,-35],[12,-31],[-22,-12]];
    var xb=el('g',{class:'x-bud'},xs);
    BX.forEach(function(p){var bg=el('g',{transform:'translate('+p[0]+','+p[1]+')'},xb);el('path',{d:'M0 -10C5 -5 5.6 0 0 3.6C-5.6 0 -5 -5 0 -10Z',fill:h.c},bg);el('path',{d:'M-4.4 2Q0 5.6 4.4 2L0 -1.4Z',fill:'#3F8F4E'},bg);});
    var xf=el('g',{class:'x-bloom'},xs);
    BX.forEach(function(p){var fg=el('g',{transform:'translate('+p[0]+','+(p[1]-2)+')'},xf);for(var a=0;a<6;a++)el('ellipse',{cx:0,cy:-5.2,rx:3.3,ry:5.4,fill:h.c,transform:'rotate('+(a*60)+')'},fg);el('circle',{r:3,fill:'#FFE27A'},fg);});
    var dp=el('g',{class:'dp'},g);el('path',{d:'M0 -68c4.2 6.2 6.2 9.4 6.2 12.6a6.2 6.2 0 01-12.4 0c0-3.2 2-6.4 6.2-12.6z',fill:'#8BD2FF',stroke:'#fff','stroke-width':1.5},dp);
    el('circle',{cx:-1.8,cy:-54,r:1.4,fill:'#fff',opacity:.7},dp);
    var tx=el('text',{x:0,y:21,'text-anchor':'middle'},g);tx.textContent=h.n;
    function look(){var st=NN.stageOf(h.sk);for(var k=1;k<4;k++)g.classList.toggle('stg'+k,k===st);g.setAttribute('aria-label',NN.bushLabel(h.n,h.on,h.sk));}
    function water(){h.on=h.on?0:1;
      if(h.on){for(var d=0;d<5;d++){var w=el('ellipse',{cx:-12+d*6,cy:-58,rx:2,ry:3.5,fill:'#7EC8FF',class:'wd',style:'animation-delay:'+(d*70)+'ms'},g);sto(function(n){return function(){n.remove()}}(w),900);}
        sto(function(){g.classList.add('on')},350);toast('Đã tưới “'+h.n+'”');}
      else g.classList.remove('on');
      $('sh').textContent=HS.filter(function(x){return x.on}).length+'/'+HS.length;saveHab();
      h.sk=NN.streakOf(h.id);look();}
    look();
    g.addEventListener('click',water);g.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();water();}});
  });
}
buildHabits();onWin('resize',buildHabits);

/* ===== mây trang trí: không chữ, số mây = việc còn lại ===== */
function drawClouds(){
  var box=$('clouds'),cur=live?NOW:t;
  T.forEach(function(task,i){
    var c=CL[i];
    if(!c){c=document.createElement('div');c.className='cl new';c.setAttribute('aria-hidden','true');
      c.style.setProperty('--w',(80+task.d*1.3)+'px');c.style.setProperty('--s','1');
      c.innerHTML='<span class="bd" style="animation-delay:'+(-i*1.3)+'s"><span class="tm"></span><span class="nm"></span></span>';
      box.appendChild(c);CL[i]=c;(function(cc){sto(function(){cc.classList.remove('new')},reduce?0:900+i*120)})(c);}
    if(!task.x&&!c.dataset.moving){c.style.left=slotOf(i)[0]*100+'%';c.style.top=slotOf(i)[1]*100+'%';}
    c.classList.toggle('over',!task.x&&task.s+task.d<=cur);
    if(!c.dataset.moving)c.classList.toggle('gone',!!task.x);
  });
}
/* ===== hoa: ghi giờ, di chuột hiện tên, bấm để xong ===== */
function labelFlowers(){var cur=live?NOW:t;flowers.forEach(function(g,i){
  if(!g.querySelector('text.tl')){var tx=el('text',{class:'tl',x:0,y:22,'text-anchor':'middle'},g);tx.textContent=T[i].unslotted?'':taskTime(T[i]);
    g.addEventListener('mouseenter',function(){var r=g.getBoundingClientRect(),sr=stage.getBoundingClientRect();showTip(T[i],[r.left+r.width/2-sr.left,r.top-sr.top+6]);});
    g.addEventListener('mouseleave',hideTip);}
  g.classList.toggle('cur',!T[i].x&&!T[i].unslotted&&cur>=T[i].s&&cur<T[i].s+T[i].d);});}
stage.addEventListener('click',function(e){var g=e.target.closest&&e.target.closest('.fl');if(!g)return;var i=flowers.indexOf(g);if(i>=0)toggle(i);});
function toggle(i){
  T[i].x=T[i].x?0:1;hideTip();
  if(T[i].x){rainOn(i,function(){flowers[i].classList.add('on');burst(i);if(!T[i].id)toast('Một bông hoa vừa nở!');stats();focusTask();renderPanel();kickFrame(true);});}
  else{flowers[i].classList.remove('on');stats();focusTask();kickFrame(true);}
  drawClouds();renderPanel();
}
/* ===== A · bảng đọc bên trái ===== */
var tick='<svg viewBox="0 0 24 24"><path d="M5 12l4.5 4.5L19 7"/></svg>';
function renderPanel(){
  var cur=live?NOW:t,g=greet(cur);
  $('pdate').textContent=$('dname').textContent+' · '+fmt(cur);
  var pe=document.createElement('em');pe.textContent=nameDot();fitName(pe);$('ptitle').replaceChildren(g+', ',pe);
  var n=T.filter(function(x){return !x.x}).length,od=T.filter(function(x){return !x.x&&!x.unslotted&&x.s+x.d<=cur}).length;
  $('plead').textContent=n?('Còn '+n+' việc'+(od?', trong đó '+od+' việc tồn từ trước':'')+'. Mỗi việc xong là một bông hoa nở trong vườn.'):'Xong hết rồi! Vườn của bạn đã nở trọn.';
  $('pn').textContent=$('fn').textContent;$('pk2').textContent=$('fk').textContent;$('pleft').textContent=$('fleft').textContent;
  $('pring').setAttribute('stroke-dasharray',(151*(parseFloat(($('fring').getAttribute('stroke-dasharray')||'0').split(' ')[0])/176||0)).toFixed(1)+' 151');
  var L=T.map(function(x,i){return {x:x,i:i}}).filter(function(o){return !o.x.x||o.x.s+o.x.d>cur-90}).slice(0,4);
  $('plist').innerHTML=L.map(function(o){var over=!o.x.x&&!o.x.unslotted&&o.x.s+o.x.d<=cur;return '<div class="prow'+(o.x.x?' dn':'')+'" data-i="'+o.i+'" style="--c:'+o.x.c+'" role="button" tabindex="0"><span class="t">'+taskTime(o.x)+'</span><span class="c">'+tick+'</span><span class="nm">'+NN.esc(o.x.n)+(over?'<span class="od">TỒN</span>':'')+'</span></div>'}).join('');
  $('plist').querySelectorAll('.prow').forEach(function(r){r.onclick=function(){toggle(+r.dataset.i)};r.onkeydown=function(e){if(e.key==='Enter')toggle(+r.dataset.i)};});
  $('pcount').textContent=n+' việc';$('ps1').textContent=(T.length-n)+'/'+T.length;
  $('phab').innerHTML=HS.map(function(h,i){return '<button type="button" class="phb'+(h.on?' on':'')+'" data-i="'+i+'" style="--c:'+h.c+'"><i></i>'+NN.esc(h.n)+'</button>'}).join('');
  $('phab').querySelectorAll('.phb').forEach(function(b){b.onclick=function(){var g=document.querySelectorAll('.hab')[+b.dataset.i];if(g)g.dispatchEvent(new Event('click'));sto(renderPanel,60);};});
  $('phc').textContent=HS.filter(function(x){return x.on}).length+'/'+HS.length;
}
$('pdone').onclick=function(){if(fi>=0)toggle(fi)};
/* ===== chọn hướng ===== */
function setMode(m){document.body.classList.toggle('ma',m==='a');document.querySelectorAll('.picker button').forEach(function(b){b.classList.toggle('on',b.dataset.m===m)});
  layout();buildHabits();labelFlowers();T.forEach(function(x,i){flowers[i].classList.toggle('on',!!x.x)});drawClouds();focusTask();renderPanel();}
document.querySelectorAll('.picker button').forEach(function(b){b.onclick=function(){setMode(b.dataset.m)}});
onWin('resize',function(){sto(function(){labelFlowers();T.forEach(function(x,i){flowers[i].classList.toggle('on',!!x.x)});},0)});
setMode('b');
si(function(){labelFlowers();renderPanel();},20000);
si(function(){if(T.length&&!document.querySelector('#flora text.tl'))labelFlowers();},400);

  return function dispose() {
    alive = false;
    if (frameId) cancelAnimationFrame(frameId);
    if (moveRaf) cancelAnimationFrame(moveRaf);
    document.removeEventListener('visibilitychange', onVis);
    motion.removeEventListener?.('change',changeMotion);
    timers.forEach(clearInterval);
    winListeners.forEach(function (p) { window.removeEventListener(p[0], p[1]); });
  };
}
