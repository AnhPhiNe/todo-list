/* Khung chung: bầu trời + đồi theo giờ, sidebar, toast, Hỏi Nhịp (Ctrl+K), Trợ lý Nhịp, Cài đặt. ?t=<phút> để cố định giờ. */
(function(){
  var Q=new URLSearchParams(location.search);
  var d=new Date();
  var savedT=null;try{savedT=localStorage.getItem('nhip_sky_t');}catch(e){}
  var T=Q.has('t')?+Q.get('t'):(savedT!==null&&savedT!==''&&!isNaN(+savedT)?+savedT:d.getHours()*60+d.getMinutes());
  if(Q.has('t'))document.documentElement.classList.add('static');

  function hex(h){h=h.replace('#','');return[parseInt(h.substr(0,2),16),parseInt(h.substr(2,2),16),parseInt(h.substr(4,2),16)];}
  function toHex(a){return'#'+a.map(function(v){v=Math.round(Math.max(0,Math.min(255,v)));return(v<16?'0':'')+v.toString(16);}).join('');}
  function mixA(a,b,f){return[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f];}
  function mix(a,b,f){return toHex(mixA(hex(a),hex(b),f));}
  function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
  var KEYS=[[0,'#050B1A','#0B1A33','#16294A'],[300,'#0E1A3A','#2A2E5A','#5B4A72'],[360,'#3B5BA0','#E59A8C','#FFC98F'],[450,'#4F95DC','#A3CDEE','#F6E3C2'],[720,'#2F84DD','#7DBDF0','#D6EDF9'],[960,'#4E8DD6','#A2C4E6','#F4D9B6'],[1065,'#33478A','#D8706A','#FFB46B'],[1150,'#162250','#4A3B72','#A35E70'],[1260,'#070F24','#111E3D','#22325C'],[1440,'#050B1A','#0B1A33','#16294A']];
  function skyAt(t){t=((t%1440)+1440)%1440;for(var i=0;i<KEYS.length-1;i++){var a=KEYS[i],b=KEYS[i+1];if(t>=a[0]&&t<=b[0]){var f=(t-a[0])/(b[0]-a[0]);f=f*f*(3-2*f);return[mix(a[1],b[1],f),mix(a[2],b[2],f),mix(a[3],b[3],f)];}}return KEYS[0].slice(1);}
  function dayAt(t){if(t<330||t>1170)return 0;if(t<450)return(t-330)/120;if(t>1050)return(1170-t)/120;return 1;}
  function warmAt(t){return Math.max(Math.exp(-Math.pow((t-400)/60,2)),Math.exp(-Math.pow((t-1090)/60,2)));}
  var HD=['#A7CFA0','#86BC7E','#5F9F5C','#3F7E45'],HN=['#1D2D47','#16263B','#0F1C2D','#0A1520'],HW=['#E9A890','#B98F7E','#6E8A5E','#456F42'],AER=[.42,.24,.08,0];

  var sk=skyAt(T),day=dayAt(T),warm=warmAt(T),R=document.documentElement.style;
  R.setProperty('--s0',sk[0]);R.setProperty('--s1',sk[1]);R.setProperty('--s2',sk[2]);
  var KINH={trong:[.1,.44,.38],canbang:[.2,.5,.72],dam:[.1,.82,.78]},lv=Q.get('kinh');
  try{if(lv&&KINH[lv])localStorage.setItem('nhip_kinh',lv);else lv=localStorage.getItem('nhip_kinh');}catch(e){}
  if(!KINH[lv])lv='canbang';var kv=KINH[lv];
  var pg=hex(mix('#0B1427',sk[1],kv[0])).map(Math.round);
  R.setProperty('--pg1','rgba('+pg.join(',')+','+kv[1]+')');R.setProperty('--pg2','rgba('+pg.join(',')+','+kv[2]+')');
  document.documentElement.dataset.kinh=lv;

  var nen=Q.get('nen')||'lai';if(['dai','mo','dem','lai'].indexOf(nen)<0)nen='';
  document.documentElement.dataset.nen=nen;
  var s2=hex(sk[2]).map(Math.round),s1=hex(sk[1]).map(Math.round);
  var deep=hex(mix(sk[0],'#060B18',.7)).map(Math.round),surf=hex(mix('#0B1427',sk[1],.12)).map(Math.round);
  R.setProperty('--deep','rgb('+deep.join(',')+')');R.setProperty('--surf','rgb('+surf.join(',')+')');
  R.setProperty('--hz','rgba('+s2.join(',')+',.2)');R.setProperty('--hz2','rgba('+s1.join(',')+',.16)');

  var DATAONLY=document.body.dataset.page==='today';
  if(!DATAONLY){
    var sc=document.createElement('div');sc.className='scene';sc.setAttribute('aria-hidden','true');
    var hc=[];for(var i=0;i<4;i++){var c=mixA(hex(HN[i]),hex(HD[i]),day);c=mixA(c,hex(HW[i]),warm*.4);c=mixA(c,hex(sk[2]),AER[i]*(.4+.6*day));hc.push(toHex(c));}
    var W=innerWidth,H=innerHeight,isMoon=day<.35;
    var p=isMoon?((T<720?T+1440:T)-1170)/(1770-1170):(T-330)/(1170-330);p=Math.max(0,Math.min(1,p));
    var ox=280+(W-320)*p,oy=H*(.62-Math.sin(p*Math.PI)*.48);
    var html='<div class="glow" style="left:'+ox+'px;top:'+oy+'px;background:radial-gradient(circle,'+(isMoon?'rgba(200,215,255,.22)':'rgba(255,226,160,'+(.35+warm*.25)+')')+',transparent 62%)"></div>';
    html+='<div class="orb'+(isMoon?' moon':'')+'" style="left:'+ox+'px;top:'+oy+'px"></div>';
    if(day<.6){var n=70;for(var s=0;s<n;s++){var x=((s*37+13)%99)+.5,y=((s*23+7)%60)+1;html+='<i class="st" style="left:'+x+'%;top:'+y+'%;opacity:'+((1-day)*(.3+((s*17)%70)/100)).toFixed(2)+';animation-delay:-'+((s%9)*.35).toFixed(2)+'s"></i>';}}
    html+='<div class="hl"><svg viewBox="0 0 1440 400" preserveAspectRatio="none">'+
      '<defs><linearGradient id="mz" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".55" stop-color="#fff" stop-opacity="'+(.12+.4*warm*day+.1*day)+'"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>'+
      '<path fill="'+hc[0]+'" d="M0 120 C120 70 220 60 330 96 S540 40 690 70 S930 30 1080 72 S1320 50 1440 80 V400 H0Z"/>'+
      '<rect x="0" y="96" width="1440" height="90" fill="url(#mz)"/>'+
      '<path fill="'+hc[1]+'" d="M0 190 C160 130 300 150 440 175 S700 120 880 150 S1180 120 1440 150 V400 H0Z"/>'+
      '<rect x="0" y="170" width="1440" height="80" fill="url(#mz)"/>'+
      '<path fill="'+hc[2]+'" d="M0 250 C200 205 380 225 560 240 S900 205 1100 228 S1340 215 1440 210 V400 H0Z"/>'+
      '<path fill="'+hc[3]+'" d="M0 315 C240 282 500 296 760 306 S1180 290 1440 286 V400 H0Z"/></svg></div>';
    sc.innerHTML=html;document.body.prepend(sc);
  }

  /* icons đồng bộ chuẩn (bánh răng thật cho Cài đặt) */
  var I={
    sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    inbox:'<path d="M3 13l3-8h12l3 8v6H3z"/><path d="M3 13h5l1 2h6l1-2h5"/>',
    cal:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    goal:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
    leaf:'<path d="M12 21v-9"/><path d="M12 12c0-4-3-6-8-6 0 4 3 6 8 6zM12 14c0-3 2-5 8-5 0 3-2 5-8 5z"/>',
    chart:'<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    timer:'<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9 2h6"/>',
    book:'<path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2z"/><path d="M4 19V5M9 7h6"/>',
    spark:'<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
    gear:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>',
    x:'<path d="M6 6l12 12M18 6L6 18"/>'
  };

  if(!DATAONLY){
    var cur=document.body.dataset.page||'';
    function nv(key,label,icon,extra,href,act){return'<a class="nv'+(cur===key?' on':'')+'" href="'+(href||'#')+'"'+(act?' data-sys="'+act+'"':'')+'><svg class="i" viewBox="0 0 24 24">'+I[icon]+'</svg>'+label+(extra||'')+'</a>';}
    var rail=document.createElement('nav');rail.className='rail';rail.setAttribute('aria-label','Điều hướng');
    rail.innerHTML='<div class="brand2"><svg viewBox="0 0 34 34" aria-hidden="true"><circle cx="17" cy="17" r="17" fill="#fff"/><path d="M17 27V16" stroke="#0F7B56" stroke-width="2.6" stroke-linecap="round"/><path d="M17 17c0-4-3-6-8-6 0 4 3 6 8 6zM17 19c0-3 2-5 8-5 0 3-2 5-8 5z" fill="#F4B63F"/></svg>Nhịp</div>'+
      '<button type="button" class="askb" data-sys="cmdk"><svg class="i" viewBox="0 0 24 24" style="width:17px;height:17px;color:#FFD27A">'+I.spark+'</svg>Hỏi Nhịp…<kbd>Ctrl K</kbd></button>'+
      '<div class="gl2">Hằng ngày</div>'+nv('today','Hôm nay','sun','','11-quang-canh.html')+nv('inbox','Hộp việc','inbox','<em id="navInbox">8</em>','12-hop-viec.html')+nv('cal','Lịch','cal','','13-lich.html')+
      '<div class="gl2">Phát triển</div>'+nv('goal','Mục tiêu','goal','<span class="ct" id="navGoal" title="Mục tiêu đang theo đuổi">3</span>','16-muc-tieu.html')+nv('habit','Thói quen','leaf','<span class="ct" id="navHabit" title="Thói quen đã xong hôm nay"></span>','14-thoi-quen.html')+nv('focus','Tập trung','timer','<span class="ct" id="navFocus" title="Phiên tập trung đang chạy"></span>','15-tap-trung.html')+
      '<div class="gl2">Nhìn lại</div>'+nv('stats','Thống kê','chart','','17-thong-ke.html')+nv('journal','Nhật ký','book','','18-nhat-ky.html')+
      '<div class="gl2">Trợ lý</div>'+nv('ai','Trợ lý Nhịp','spark','<em class="ai" id="navAi">2</em>','19-tro-ly.html')+
      '<div class="sp"></div>'+nv('set','Cài đặt','gear','','#','set')+
      '<button type="button" class="me" data-sys="set" aria-label="Hồ sơ và cài đặt"><span class="av">B</span><div><b>Bạn</b><small><svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="M12 2c1 4 5 6 5 11a5 5 0 01-10 0c0-2 1-4 2-5 0 2 1 3 2 3 0-3-1-6 1-9z" fill="#FFB45C"/></svg><span id="navStreak">11 ngày liên tiếp</span></small></div></button>';
    document.body.prepend(rail);
  }

  if(nen==='dai'){var pgEl=document.querySelector('.page');if(pgEl){var bd=document.createElement('div');bd.className='band';bd.setAttribute('aria-hidden','true');
    bd.innerHTML='<i class="bsun" style="left:'+(p*100).toFixed(1)+'%"></i><svg viewBox="0 0 1200 100" preserveAspectRatio="none"><path fill="'+hc[0]+'" d="M0 52 C140 30 260 34 380 46 S640 22 800 38 S1060 26 1200 36 V100 H0Z"/><path fill="'+hc[1]+'" d="M0 70 C160 52 320 62 480 66 S800 50 960 60 S1120 56 1200 58 V100 H0Z"/><path fill="'+hc[2]+'" d="M0 86 C220 74 440 82 660 84 S1000 76 1200 80 V100 H0Z"/></svg>';
    pgEl.prepend(bd);}}

  var toast=null;if(!DATAONLY){toast=document.createElement('div');toast.className='toast';toast.setAttribute('role','status');document.body.appendChild(toast);}
  var tt;
  function say(msg,undo){if(!toast)return;toast.innerHTML='<span>'+msg+'</span>'+(undo?'<button type="button">Hoàn tác</button>':'');toast.classList.add('show');
    if(undo)toast.querySelector('button').onclick=function(){undo();toast.classList.remove('show');};
    clearTimeout(tt);tt=setTimeout(function(){toast.classList.remove('show');},4200);}

  var D0=(function(){var s=Q.get('d'),d=s&&/^\d{4}-\d{2}-\d{2}$/.test(s)?new Date(s+'T00:00:00'):new Date();d.setHours(0,0,0,0);return d;})();
  var TODAY=D0.getDate();
  function dateOf(dn){var d=new Date(D0.getTime());d.setDate(D0.getDate()+(dn-TODAY));return d;}
  function dowOf(dn){return(dateOf(dn).getDay()+6)%7;}
  function dlab(dn){var d=dateOf(dn);return{d:d.getDate(),m:d.getMonth()+1,y:d.getFullYear()};}
  function dnOfDate(d){var x=new Date(d.getTime());x.setHours(0,0,0,0);return TODAY+Math.round((x-D0)/86400000);}
  function nextDow(w,strict){var o=((w-dowOf(TODAY))+7)%7;if(strict&&o===0)o=7;return TODAY+o;}
  function dueDn(s){if(!s)return;s=s.toLowerCase();if(/^hôm nay/.test(s))return TODAY;if(/^(ngày )?mai/.test(s))return TODAY+1;
    var m=s.match(/(\d{1,2})\/(\d{1,2})/);if(m){var d=new Date(D0.getFullYear(),+m[2]-1,+m[1]);if(d<D0-180*86400000)d.setFullYear(d.getFullYear()+1);return dnOfDate(d);}
    m=s.match(/thứ\s*(\d)/);if(m)return nextDow(+m[1]-2);if(/chủ nhật|^cn/.test(s))return nextDow(6);}
  function dm(dn){var l=dlab(dn);return l.d+'/'+l.m;}
  var TFIX=[[480,30,'sk','Yoga buổi sáng'],[570,90,'hoc','Học tiếng Anh'],[840,45,'viec','Gọi điện chốt tiến độ với nhóm thiết kế'],[915,30,'viec','Rà soát biểu đồ báo cáo'],[1020,45,'canhan','Đi chợ'],[1230,30,'canhan','Tổng kết tuần']];
  var KEY='nhip_demo_v4',DEF=[
    {id:1,t:'Sửa lỗi đăng nhập trên app',p:'viec',d:60,due:'hôm nay',soon:1,pri:1,age:0,b:'inbox'},
    {id:2,t:'Gửi email cho thầy hướng dẫn về đề cương',p:'hoc',d:15,due:'Thứ 3',soon:1,age:0,b:'inbox'},
    {id:3,t:'Chuẩn bị slide thuyết trình nhóm',p:'viec',d:120,due:'Thứ 5',age:1,b:'inbox'},
    {id:4,t:'Ôn chương 4 Giải tích',p:'hoc',d:60,age:2,b:'inbox'},
    {id:5,t:'Mua quà sinh nhật Mai',p:'canhan',d:30,due:dm(TODAY+6),age:3,b:'inbox'},
    {id:6,t:'Đặt lịch khám răng',p:'canhan',d:10,age:5,b:'inbox'},
    {id:7,t:'Đọc Atomic Habits chương 3',p:'canhan',d:40,age:12,b:'inbox'},
    {id:8,t:'Gia hạn thẻ thư viện',p:'hoc',d:5,age:15,b:'inbox'},
    {id:20,t:'Gọi điện chốt tiến độ với nhóm thiết kế',p:'viec',d:45,b:'today',when:'14:00'},
    {id:21,t:'Rà soát biểu đồ báo cáo',p:'viec',d:30,b:'today',when:'15:15'},
    {id:22,t:'Yoga buổi sáng',p:'sk',d:30,b:'today',when:'08:00',fin:1},
    {id:23,t:'Thuyết trình môn Marketing',p:'hoc',d:90,b:'week',when:'Thứ 5'},
    {id:24,t:'Ăn tối với Mai',p:'canhan',d:90,b:'week',when:'Thứ 5'},
    {id:25,t:'Học guitar cơ bản',p:'canhan',d:30,b:'later'}];
  if(Q.has('reset')){try{
    ['nhip_demo_v4','nhip_labels_v1','nhip_habits_v1','nhip_focus_v1','nhip_focuslog_v1','nhip_goals_v1','nhip_journal_v1','nhip_journal_v2','nhip_today_v1','nhip_kinh','nhip_sky_t'].forEach(function(k){localStorage.removeItem(k);});
  }catch(e){}}
  function loadTasks(){try{var raw=localStorage.getItem(KEY);if(raw!==null){var v=JSON.parse(raw);if(Array.isArray(v))return v;}}catch(e){}return JSON.parse(JSON.stringify(DEF));}
  function saveTasks(a){try{localStorage.setItem(KEY,JSON.stringify(a));}catch(e){}}
  var LKEY='nhip_labels_v1',LDEF={hoc:{n:'Học tập',c:'#7CE3B0'},viec:{n:'Công việc',c:'#FFB45C'},sk:{n:'Thể thao',c:'#9EC2FF'},canhan:{n:'Cá nhân',c:'#FF9AC6'}},LAB={};
  (function(){var s=null;try{s=JSON.parse(localStorage.getItem(LKEY));}catch(e){}var src=(s&&typeof s==='object')?s:LDEF;Object.keys(LDEF).forEach(function(k){LAB[k]=src[k]||LDEF[k];});Object.keys(src).forEach(function(k){if(!LAB[k])LAB[k]=src[k];});})();
  function saveLab(){try{localStorage.setItem(LKEY,JSON.stringify(LAB));}catch(e){}}
  function addLabel(n,c){var k='l'+Date.now().toString(36);LAB[k]={n:n,c:c};saveLab();return k;}
  function updateLabel(k,v){LAB[k]={n:v.n,c:v.c};saveLab();}
  function isCoreLabel(k){return!!LDEF[k];}
  function removeLabel(k){if(LDEF[k])return false;delete LAB[k];saveLab();return true;}

  function iso(dn){var d=dateOf(dn);return d.getFullYear()+'-'+(d.getMonth()<9?'0':'')+(d.getMonth()+1)+'-'+(d.getDate()<10?'0':'')+d.getDate();}
  var HKEY='nhip_habits_v1';
  function hrnd(n){var x=Math.sin(n*12.9898)*43758.5453;return x-Math.floor(x);}
  function defHabits(){
    var H=[{id:1,n:'Thiền 10 phút',p:'canhan',per:7,at:'06:30'},{id:2,n:'Thể dục',p:'sk',per:4,at:'17:30'},{id:3,n:'Đọc sách 20 trang',p:'hoc',per:5,at:'21:30'},{id:4,n:'Ngủ trước 23h',p:'canhan',per:6,at:'23:00'}];
    H.forEach(function(h){h.log={};for(var k=1;k<=84;k++){var pr=h.per/7*(k<=14?.86:.8);if(hrnd(h.id*97+k*3.1)<pr)h.log[iso(TODAY-k)]=1;}});
    H[0].log[iso(TODAY)]=1;H[1].log[iso(TODAY)]=1;return H;}
  function loadHabits(){try{var raw=localStorage.getItem(HKEY);if(raw!==null){var v=JSON.parse(raw);if(Array.isArray(v))return v;}}catch(e){}return defHabits();}
  function saveHabits(a){try{localStorage.setItem(HKEY,JSON.stringify(a));}catch(e){}}
  /* chuỗi ngày chuẩn: không đếm khống ngày nghỉ khi chưa hề làm; chỉ giữ cầu nối ngày nghỉ giữa các ngày đã làm */
  function streak(h){
    var any=false;for(var kk in (h.log||{}))if(h.log[kk]){any=true;break;}
    if(!any)return 0;
    var n=0,pend=0,seen=false,used={};
    for(var k=0;k<400;k++){
      var dn=TODAY-k,wk=Math.floor((dn-dowOf(dn)-TODAY+400)/7);
      if(h.log[iso(dn)]){if(seen)n+=pend;n++;pend=0;seen=true;continue;}
      if(k===0)continue;
      var allow=7-h.per;
      used[wk]=(used[wk]||0)+1;
      if(used[wk]<=allow){if(seen)pend++;continue;}
      break;
    }
    return n;
  }

  var FKEY='nhip_focus_v1',FLOG='nhip_focuslog_v1';
  function focusState(){try{return JSON.parse(localStorage.getItem(FKEY));}catch(e){return null;}}
  function setFocus(v){try{if(v)localStorage.setItem(FKEY,JSON.stringify(v));else localStorage.removeItem(FKEY);}catch(e){}}
  function focusLog(){try{var v=JSON.parse(localStorage.getItem(FLOG));if(Array.isArray(v))return v;}catch(e){}
    return[{d:iso(TODAY),s:540,min:25,t:'Học tiếng Anh',p:'hoc'},{d:iso(TODAY),s:600,min:25,t:'Học tiếng Anh',p:'hoc'},{d:iso(TODAY),s:850,min:25,t:'Gọi điện chốt tiến độ với nhóm thiết kế',p:'viec'}];}
  function saveFocusLog(a){try{localStorage.setItem(FLOG,JSON.stringify(a));}catch(e){}}
  var WNN=['T2','T3','T4','T5','T6','T7','CN'];
  function whenLabel(dn,s){var h=Math.floor(s/60),m=s%60,t=(h<10?'0':'')+h+':'+(m<10?'0':'')+m;return dn===TODAY?t:(dn===TODAY+1?'Mai':WNN[dowOf(dn)])+' '+t;}

  function fmtD(m){m=Math.max(0,Math.round(m));var h=Math.floor(m/60),r=m%60;return h?(h+' giờ'+(r?' '+(r<10?'0':'')+r:'')):r+' phút';}
  function fmtT(m){m=((Math.round(m)%1440)+1440)%1440;var h=Math.floor(m/60),r=m%60;return(h<10?'0':'')+h+':'+(r<10?'0':'')+r;}

  /* ===== modal hệ thống: Hỏi Nhịp (Ctrl+K), Trợ lý Nhịp, Cài đặt ===== */
  var scrim=document.createElement('div');scrim.className='nscrim';scrim.innerHTML='<div class="nmod" role="dialog" aria-modal="true"></div>';
  document.body.appendChild(scrim);
  var mod=scrim.querySelector('.nmod'),modMode='';
  function closeMod(){scrim.classList.remove('show');modMode='';}
  scrim.addEventListener('mousedown',function(e){if(e.target===scrim)closeMod();});

  var PAGES=[
    {k:'today',n:'Hôm nay',h:'11-quang-canh.html',ic:'sun',sub:'Bầu trời & việc hôm nay'},
    {k:'inbox',n:'Hộp việc',h:'12-hop-viec.html',ic:'inbox',sub:'Gieo nhanh & phân loại'},
    {k:'cal',n:'Lịch',h:'13-lich.html',ic:'cal',sub:'Ngày, 7 ngày & Khu vườn tháng'},
    {k:'goal',n:'Mục tiêu',h:'16-muc-tieu.html',ic:'goal',sub:'SMART & các chặng'},
    {k:'habit',n:'Thói quen',h:'14-thoi-quen.html',ic:'leaf',sub:'Chuỗi ngày & 12 tuần'},
    {k:'focus',n:'Tập trung',h:'15-tap-trung.html',ic:'timer',sub:'Đồng hồ Pomodoro & âm thanh nền'},
    {k:'stats',n:'Thống kê',h:'17-thong-ke.html',ic:'chart',sub:'Giờ tập trung & giờ vàng'},
    {k:'journal',n:'Nhật ký',h:'18-nhat-ky.html',ic:'book',sub:'Khép lại ngày trong 1 phút'},
    {k:'ai',n:'Trợ lý Nhịp',h:'19-tro-ly.html',ic:'spark',sub:'Hỏi và nhờ Nhịp xếp giúp'}
  ];

  function openCmdK(){
    modMode='cmdk';
    mod.innerHTML='<div class="nmod-in"><svg class="i" viewBox="0 0 24 24" style="color:#FFD27A">'+I.spark+'</svg><input id="ncmdQ" placeholder="Tìm nhanh trang, việc… hoặc gõ để gieo việc mới" autocomplete="off"><kbd>ESC</kbd></div><div class="nmod-b" id="ncmdL"></div><div class="nmod-f"><span>↑ ↓ chọn · Enter thực hiện</span><span>Ctrl + K</span></div>';
    scrim.classList.add('show');
    var inp=document.getElementById('ncmdQ'),box=document.getElementById('ncmdL'),idx=0,items=[];
    function quickAdd(txt){
      var S=loadTasks(),id=Math.max.apply(null,S.map(function(x){return x.id;}).concat([100]))+1;
      var t=txt.charAt(0).toUpperCase()+txt.slice(1);
      S.unshift({id:id,t:t,p:'canhan',d:30,age:0,b:'inbox'});
      saveTasks(S);NHIP.badge(S.filter(function(x){return x.b==='inbox';}).length);
      say('Đã gieo “'+esc(t)+'” vào Hộp việc');
    }
    function draw(){
      var raw=inp.value.trim(),q=raw.toLowerCase(),tasks=loadTasks().filter(function(x){return x.b!=='gone';}),habits=loadHabits(),kTd=iso(TODAY);
      items=[];
      var h='';
      if(!q){
        h+='<div class="nmod-k">Thao tác nhanh</div>';
        var qas=[
          {n:'Bắt đầu phiên tập trung 25 phút',sub:'Tập trung',ic:'timer',fn:function(){location.href='15-tap-trung.html';}},
          {n:'Nhờ Nhịp tự xếp lịch hôm nay',sub:'Lịch · AI',ic:'spark',fn:function(){location.href='13-lich.html?ai=1';}},
          {n:'Khép lại ngày với Nhật ký',sub:'1 phút',ic:'book',fn:function(){location.href='18-nhat-ky.html';}}
        ];
        qas.forEach(function(a){var i=items.length;items.push(a.fn);h+='<button type="button" class="nmod-row qa'+(i===idx?' on':'')+'" data-ci="'+i+'"><svg class="i" viewBox="0 0 24 24">'+I[a.ic]+'</svg><span>'+a.n+'</span><small>'+a.sub+'</small></button>';});
      }
      var ps=PAGES.filter(function(p){return!q||p.n.toLowerCase().indexOf(q)>=0||p.sub.toLowerCase().indexOf(q)>=0;});
      if(ps.length){
        h+='<div class="nmod-k">Đi tới</div><div class="nmod-grid">';
        ps.forEach(function(p){var i=items.length;items.push(function(){location.href=p.h;});h+='<button type="button" class="nmod-row'+(i===idx?' on':'')+'" data-ci="'+i+'"><svg class="i" viewBox="0 0 24 24">'+I[p.ic]+'</svg><span>'+p.n+'</span></button>';});
        h+='</div>';
      }
      var ts=tasks.filter(function(x){return!q||x.t.toLowerCase().indexOf(q)>=0;}).slice(0,q?5:3);
      if(ts.length){h+='<div class="nmod-k">Công việc</div>';ts.forEach(function(x){var i=items.length,lb=LAB[x.p]||LAB.canhan;items.push(function(){location.href=x.b==='inbox'?'12-hop-viec.html?sel='+x.id:'13-lich.html';});h+='<button type="button" class="nmod-row'+(i===idx?' on':'')+'" data-ci="'+i+'"><i class="ndot" style="background:'+lb.c+'"></i><span>'+esc(x.t)+'</span><small>'+(x.when||fmtD(x.d))+'</small></button>';});}
      var hs=habits.filter(function(x){return!q||x.n.toLowerCase().indexOf(q)>=0;}).slice(0,q?4:2);
      if(hs.length){h+='<div class="nmod-k">Thói quen hôm nay</div>';hs.forEach(function(x){var i=items.length,on=!!x.log[kTd];items.push(function(){location.href='14-thoi-quen.html';});h+='<button type="button" class="nmod-row'+(i===idx?' on':'')+'" data-ci="'+i+'"><svg class="i" viewBox="0 0 24 24" style="color:'+(on?'#9BF0C6':'var(--tx3)')+'">'+I.leaf+'</svg><span>'+esc(x.n)+'</span><small>'+(on?'Đã xong ✓':'Chưa làm')+'</small></button>';});}
      if(raw){
        var qi=items.length;items.push(function(){quickAdd(raw);});
        h+='<div class="nmod-k">Tạo nhanh</div><button type="button" class="nmod-row qa'+(qi===idx?' on':'')+'" data-ci="'+qi+'"><svg class="i" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg><span>Thêm việc “'+esc(raw)+'” vào Hộp việc</span><small>Enter</small></button>';
        var ai=items.length;items.push(function(){location.href='19-tro-ly.html?q='+encodeURIComponent(raw);});
        h+='<button type="button" class="nmod-row'+(ai===idx?' on':'')+'" data-ci="'+ai+'"><svg class="i" viewBox="0 0 24 24">'+I.spark+'</svg><span>Hỏi Nhịp “'+esc(raw)+'”</span><small>Trợ lý</small></button>';
      }
      box.innerHTML=h;
      box.querySelectorAll('[data-ci]').forEach(function(b){b.onclick=function(){closeMod();items[+b.dataset.ci]();};});
    }
    inp.oninput=function(){idx=0;draw();};
    inp.onkeydown=function(e){if(e.key==='ArrowDown'){e.preventDefault();idx=items.length?(idx+1)%items.length:0;draw();}else if(e.key==='ArrowUp'){e.preventDefault();idx=items.length?(idx-1+items.length)%items.length:0;draw();}else if(e.key==='Enter'&&items[idx]){e.preventDefault();closeMod();items[idx]();}};
    draw();setTimeout(function(){inp.focus();},30);
  }

  function openAI(){
    modMode='ai';
    var tasks=loadTasks(),ib=tasks.filter(function(x){return x.b==='inbox';}),shortCnt=ib.filter(function(x){return x.d<=15;}).length;
    var urgent=ib.find(function(x){return x.pri||x.soon;})||ib[0];
    var H=loadHabits(),kTd=iso(TODAY),hDone=H.filter(function(x){return x.log[kTd];}).length,hLeft=H.filter(function(x){return!x.log[kTd];});
    var fm=focusLog().filter(function(x){return x.d===kTd;}).reduce(function(a,x){return a+x.min;},0);
    var greet=T<720?'Chào buổi sáng':T<1080?'Chào buổi chiều':'Buổi tối bình yên nhé';
    mod.innerHTML='<div class="nmod-h"><div class="nmod-av"><svg class="i" viewBox="0 0 24 24">'+I.spark+'</svg></div><div><h3>Trợ lý Nhịp</h3><span class="nsub">'+greet+' — mình vừa xem qua nhịp hôm nay của bạn</span></div><button type="button" class="nx" id="nX" aria-label="Đóng"><svg class="i" viewBox="0 0 24 24">'+I.x+'</svg></button></div>'+
      '<div class="nmod-b">'+
      '<div class="nmod-pulse"><span>Hộp việc: <b>'+ib.length+' việc</b></span><span>Tập trung: <b>'+fmtD(fm)+'</b></span><span>Thói quen: <b>'+hDone+'/'+H.length+'</b></span></div>'+
      '<div class="nmod-card ai"><b>1 · Tối ưu lịch hôm nay</b><p>Bạn đang có <b>'+ib.length+' việc</b> chờ xếp'+(shortCnt?' (gồm '+shortCnt+' việc ngắn ≤15 phút)':'')+'. Nhịp có thể đặt vừa khít vào các khoảng trống mà không gây trùng giờ.</p><div class="nmod-acts"><a class="b sm w" href="13-lich.html?ai=1">Mở Lịch xếp giúp</a><a class="b sm" href="12-hop-viec.html">Xem Hộp việc</a></div></div>'+
      '<div class="nmod-card"><b>2 · Giữ nhịp tập trung & thói quen</b><p>Hôm nay bạn đã tập trung <b>'+fmtD(fm)+'</b>'+(hLeft.length?'. Còn '+hLeft.length+' thói quen đang chờ: <b>'+esc(hLeft.map(function(x){return x.n;}).join(', '))+'</b>.':'. Tuyệt vời — bạn đã hoàn thành toàn bộ thói quen hôm nay!')+'</p><div class="nmod-acts"><a class="b sm w" href="15-tap-trung.html">Bắt đầu phiên 25 phút</a>'+(hLeft.length?'<a class="b sm" href="14-thoi-quen.html">Mở Thói quen</a>':'<a class="b sm" href="18-nhat-ky.html">Khép ngày với Nhật ký</a>')+'</div></div>'+
      '<div class="nmod-k">Hỏi nhanh Nhịp</div>'+
      '<div class="nmod-chips" id="naiChips"><button type="button" data-q="first">Nên làm việc nào trước?</button><button type="button" data-q="gold">Khung giờ tập trung tốt nhất?</button><button type="button" data-q="sum">Tóm tắt nhanh hôm nay</button></div>'+
      '<div id="naiOut"></div>'+
      '</div>'+
      '<form class="nmod-ask" id="naiForm"><input id="naiIn" placeholder="Hỏi Nhịp hoặc gõ tên việc để gieo nhanh…" autocomplete="off"><button class="b sm w" type="submit">Gửi</button></form>';
    scrim.classList.add('show');
    document.getElementById('nX').onclick=closeMod;
    function reply(html){document.getElementById('naiOut').innerHTML='<div class="nmod-ans">'+html+'</div>';}
    document.getElementById('naiChips').onclick=function(e){
      var b=e.target.closest('button');if(!b)return;var q=b.dataset.q;
      if(q==='first')reply(urgent?'Ưu tiên trước: <b>'+esc(urgent.t)+'</b> ('+fmtD(urgent.d)+(urgent.due?' · hạn '+esc(urgent.due):'')+'). Bạn có thể mở một phiên tập trung 25 phút cho việc này ngay bây giờ.':'Hộp việc đang trống rất gọn — bạn chỉ cần bám theo các khối đã xếp trên Lịch hôm nay.');
      else if(q==='gold')reply('Dựa trên lịch sử gần đây, khung <b>8:00 – 12:00 sáng</b> là giờ vàng tập trung sâu nhất của bạn. Hãy dành khung này cho việc khó nhất, đẩy các việc ngắn ≤15 phút sang sau 15:30.');
      else reply('Hôm nay bạn đã tập trung <b>'+fmtD(fm)+'</b>, xong <b>'+hDone+'/'+H.length+' thói quen</b> và còn <b>'+ib.length+' việc</b> chờ trong Hộp việc. Một nhịp rất đều — nhớ giữ thời gian nghỉ cuối ngày nhé!');
    };
    document.getElementById('naiForm').onsubmit=function(e){
      e.preventDefault();var inp=document.getElementById('naiIn'),v=inp.value.trim();if(!v)return;
      if(/nhắc|thêm|tạo|gieo/i.test(v)){
        var clean=v.replace(/^(nhắc|thêm|tạo|gieo)\s+(việc\s+)?/i,'').trim()||v;
        var S=loadTasks(),id=Math.max.apply(null,S.map(function(x){return x.id;}).concat([100]))+1;
        S.unshift({id:id,t:clean.charAt(0).toUpperCase()+clean.slice(1),p:'canhan',d:30,age:0,b:'inbox'});
        saveTasks(S);NHIP.badge(S.filter(function(x){return x.b==='inbox';}).length);
        reply('Đã gieo <b>“'+esc(clean)+'”</b> vào Hộp việc giúp bạn rồi nhé!');
      }else{
        reply('Nhịp đã ghi nhận câu hỏi <b>“'+esc(v)+'”</b>. Hiện ở bản phác thảo cục bộ, bạn có thể thử các gợi ý nhanh phía trên hoặc gõ <b>“thêm + tên việc”</b> để Nhịp gieo thẳng vào Hộp việc.');
      }
      inp.value='';
    };
  }

  function openSettings(){
    modMode='set';
    var skyCur=savedT===null||savedT===''?'auto':String(savedT);
    var skies=[['auto','Tự động'],['375','Bình minh'],['720','Trưa'],['1070','Hoàng hôn'],['1320','Đêm']];
    var kinhs=[['trong','Trong'],['canbang','Cân bằng'],['dam','Đậm']];
    mod.innerHTML='<div class="nmod-h"><h3><svg class="i" viewBox="0 0 24 24">'+I.gear+'</svg>Cài đặt Nhịp</h3><button type="button" class="nx" id="nX" aria-label="Đóng"><svg class="i" viewBox="0 0 24 24">'+I.x+'</svg></button></div>'+
      '<div class="nmod-b">'+
      '<div class="nset-row"><div><b>Bầu trời & ánh sáng</b><span>Xem thử bầu trời theo từng buổi trong ngày</span></div><div class="seg" id="nsSky">'+skies.map(function(s){return'<button type="button" data-st="'+s[0]+'" class="'+(skyCur===s[0]?'on':'')+'">'+s[1]+'</button>';}).join('')+'</div></div>'+
      '<div class="nset-row"><div><b>Độ mờ tấm kính</b><span>Điều chỉnh độ tương phản nền nội dung</span></div><div class="seg" id="nsKinh">'+kinhs.map(function(k){return'<button type="button" data-sk="'+k[0]+'" class="'+(lv===k[0]?'on':'')+'">'+k[1]+'</button>';}).join('')+'</div></div>'+
      '<div class="nset-row"><div><b>Dữ liệu mẫu</b><span>Đặt lại toàn bộ việc, thói quen, mục tiêu và nhật ký về ban đầu</span></div><button type="button" class="b sm" id="nsReset" style="color:#FFB4A4">Đặt lại mẫu</button></div>'+
      '</div><div class="nmod-f"><span>Lưu cục bộ trên trình duyệt</span><span>Bản phác thảo Nhịp</span></div>';
    scrim.classList.add('show');
    document.getElementById('nX').onclick=closeMod;
    document.getElementById('nsSky').onclick=function(e){var b=e.target.closest('button');if(!b)return;var v=b.dataset.st;try{if(v==='auto')localStorage.removeItem('nhip_sky_t');else localStorage.setItem('nhip_sky_t',v);}catch(err){}var u=new URL(location);u.searchParams.delete('t');location.href=u.toString();};
    document.getElementById('nsKinh').onclick=function(e){var b=e.target.closest('button');if(!b)return;try{localStorage.setItem('nhip_kinh',b.dataset.sk);}catch(err){}location.reload();};
    document.getElementById('nsReset').onclick=function(){var u=new URL(location);u.searchParams.set('reset','1');location.href=u.toString();};
  }

  document.addEventListener('click',function(e){
    var s=e.target.closest('[data-sys]');if(!s)return;
    e.preventDefault();var a=s.dataset.sys;
    if(a==='cmdk')openCmdK();else if(a==='ai')openAI();else if(a==='set')openSettings();
  });
  document.addEventListener('keydown',function(e){
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();if(modMode==='cmdk')closeMod();else openCmdK();}
    else if(e.key==='Escape'&&modMode)closeMod();
  });

  function activeGoalsCount(){
    try{var g=JSON.parse(localStorage.getItem('nhip_goals_v1'));if(Array.isArray(g))return g.filter(function(x){return!x.done;}).length;}catch(e){}
    return 3;
  }

  window.NHIP={esc:esc,iso:iso,loadHabits:loadHabits,saveHabits:saveHabits,streak:streak,focusState:focusState,setFocus:setFocus,focusLog:focusLog,saveFocusLog:saveFocusLog,todayFix:TFIX,dateOf:dateOf,TODAY:TODAY,dlab:dlab,dow:dowOf,dnOfDate:dnOfDate,nextDow:nextDow,dueDn:dueDn,dm:dm,addLabel:addLabel,updateLabel:updateLabel,removeLabel:removeLabel,isCoreLabel:isCoreLabel,loadTasks:loadTasks,saveTasks:saveTasks,whenLabel:whenLabel,T:T,day:day,skyAt:skyAt,mix:mix,say:say,fmtD:fmtD,fmtT:fmtT,Q:Q,P:LAB,
    openCmdK:openCmdK,openAI:openAI,openSettings:openSettings,
    badge:function(n){var e=document.getElementById('navInbox');if(e){e.textContent=n;e.style.display=n?'':'none';}},
    navGoal:function(n){var e=document.getElementById('navGoal');if(e)e.textContent=n!=null?n:activeGoalsCount();},
    navHabit:function(){var e=document.getElementById('navHabit');if(!e)return;var H=loadHabits(),k=iso(TODAY),d=H.filter(function(h){return h.log[k];}).length;e.textContent=H.length&&d===H.length?'✓':d+'/'+H.length;e.title=d+' trên '+H.length+' thói quen hôm nay đã xong';}};

  NHIP.badge(loadTasks().filter(function(x){return x.b==='inbox';}).length);
  NHIP.navGoal();
  NHIP.navHabit();
  var stEl=document.getElementById('navStreak');
  if(stEl){var bestSt=loadHabits().reduce(function(m,h){return Math.max(m,streak(h));},0);stEl.textContent=(bestSt||1)+' ngày liên tiếp';}
  (function tick(){var e=document.getElementById('navFocus');if(e){var f=focusState(),left=f&&!f.pause?Math.max(0,Math.round((f.end-Date.now())/1000)):f&&f.pause?f.left:0;
    e.textContent=f&&left>0?Math.floor(left/60)+':'+(left%60<10?'0':'')+left%60:'';e.style.color=f&&left>0?'#FFD27A':'';}setTimeout(tick,1000);})();
})();
