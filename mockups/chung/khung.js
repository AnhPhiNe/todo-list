/* Khung chung: bầu trời + đồi theo giờ, sidebar, toast. ?t=<phút> để cố định giờ (chụp ảnh). */
(function(){
  var Q=new URLSearchParams(location.search);
  var d=new Date();
  var T=Q.has('t')?+Q.get('t'):d.getHours()*60+d.getMinutes();
  if(Q.has('t'))document.documentElement.classList.add('static');

  function hex(h){h=h.replace('#','');return[parseInt(h.substr(0,2),16),parseInt(h.substr(2,2),16),parseInt(h.substr(4,2),16)];}
  function toHex(a){return'#'+a.map(function(v){v=Math.round(Math.max(0,Math.min(255,v)));return(v<16?'0':'')+v.toString(16);}).join('');}
  function mixA(a,b,f){return[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f];}
  function mix(a,b,f){return toHex(mixA(hex(a),hex(b),f));}
  var KEYS=[[0,'#050B1A','#0B1A33','#16294A'],[300,'#0E1A3A','#2A2E5A','#5B4A72'],[360,'#3B5BA0','#E59A8C','#FFC98F'],[450,'#4F95DC','#A3CDEE','#F6E3C2'],[720,'#2F84DD','#7DBDF0','#D6EDF9'],[960,'#4E8DD6','#A2C4E6','#F4D9B6'],[1065,'#33478A','#D8706A','#FFB46B'],[1150,'#162250','#4A3B72','#A35E70'],[1260,'#070F24','#111E3D','#22325C'],[1440,'#050B1A','#0B1A33','#16294A']];
  function skyAt(t){t=((t%1440)+1440)%1440;for(var i=0;i<KEYS.length-1;i++){var a=KEYS[i],b=KEYS[i+1];if(t>=a[0]&&t<=b[0]){var f=(t-a[0])/(b[0]-a[0]);f=f*f*(3-2*f);return[mix(a[1],b[1],f),mix(a[2],b[2],f),mix(a[3],b[3],f)];}}return KEYS[0].slice(1);}
  function dayAt(t){if(t<330||t>1170)return 0;if(t<450)return(t-330)/120;if(t>1050)return(1170-t)/120;return 1;}
  function warmAt(t){return Math.max(Math.exp(-Math.pow((t-400)/60,2)),Math.exp(-Math.pow((t-1090)/60,2)));}
  var HD=['#A7CFA0','#86BC7E','#5F9F5C','#3F7E45'],HN=['#1D2D47','#16263B','#0F1C2D','#0A1520'],HW=['#E9A890','#B98F7E','#6E8A5E','#456F42'],AER=[.42,.24,.08,0];

  var sk=skyAt(T),day=dayAt(T),warm=warmAt(T),R=document.documentElement.style;
  R.setProperty('--s0',sk[0]);R.setProperty('--s1',sk[1]);R.setProperty('--s2',sk[2]);
  /* tấm kính: đặc ~80%, pha nhẹ màu trời để vẫn ấm lúc hoàng hôn, lạnh về đêm */
  /* 3 mức kính: trong | canbang (mặc định: trên trong, dưới đặc dần) | dam. ?kinh=... hoặc lưu trong máy */
  var KINH={trong:[.1,.44,.38],canbang:[.2,.5,.72],dam:[.1,.82,.78]},lv=Q.get('kinh');
  try{if(lv&&KINH[lv])localStorage.setItem('nhip_kinh',lv);else lv=localStorage.getItem('nhip_kinh');}catch(e){}
  if(!KINH[lv])lv='canbang';var kv=KINH[lv];
  var pg=hex(mix('#0B1427',sk[1],kv[0])).map(Math.round);
  R.setProperty('--pg1','rgba('+pg.join(',')+','+kv[1]+')');R.setProperty('--pg2','rgba('+pg.join(',')+','+kv[2]+')');
  document.documentElement.dataset.kinh=lv;

  /* kiểu nền thử nghiệm: ?nen=dai (dải trời trên đầu) | mo (cảnh mờ sâu) | dem (nền sâu theo giờ) */
  var nen=Q.get('nen')||'lai';if(['dai','mo','dem','lai'].indexOf(nen)<0)nen='';
  document.documentElement.dataset.nen=nen;
  var s2=hex(sk[2]).map(Math.round),s1=hex(sk[1]).map(Math.round);
  var deep=hex(mix(sk[0],'#060B18',.7)).map(Math.round),surf=hex(mix('#0B1427',sk[1],.12)).map(Math.round);
  R.setProperty('--deep','rgb('+deep.join(',')+')');R.setProperty('--surf','rgb('+surf.join(',')+')');
  R.setProperty('--hz','rgba('+s2.join(',')+',.2)');R.setProperty('--hz2','rgba('+s1.join(',')+',.16)');

  /* trang Hôm nay tự vẽ cảnh và sidebar: chỉ dùng phần dữ liệu */
  var DATAONLY=document.body.dataset.page==='today';
  if(!DATAONLY){
  /* cảnh */
  var sc=document.createElement('div');sc.className='scene';sc.setAttribute('aria-hidden','true');
  var hc=[];for(var i=0;i<4;i++){var c=mixA(hex(HN[i]),hex(HD[i]),day);c=mixA(c,hex(HW[i]),warm*.4);c=mixA(c,hex(sk[2]),AER[i]*(.4+.6*day));hc.push(toHex(c));}
  var W=innerWidth,H=innerHeight,isMoon=day<.35;
  var p=isMoon?((T<720?T+1440:T)-1170)/(1770-1170):(T-330)/(1170-330);p=Math.max(0,Math.min(1,p));
  var ox=280+(W-320)*p,oy=H*(.62-Math.sin(p*Math.PI)*.48);
  var html='<div class="glow" style="left:'+ox+'px;top:'+oy+'px;background:radial-gradient(circle,'+(isMoon?'rgba(200,215,255,.22)':'rgba(255,226,160,'+(.35+warm*.25)+')')+',transparent 62%)"></div>';
  html+='<div class="orb'+(isMoon?' moon':'')+'" style="left:'+ox+'px;top:'+oy+'px"></div>';
  if(day<.6){var n=70;for(var s=0;s<n;s++){var x=Math.random()*100,y=Math.random()*62;html+='<i class="st" style="left:'+x+'%;top:'+y+'%;opacity:'+((1-day)*(.3+Math.random()*.7)).toFixed(2)+';animation-delay:-'+(Math.random()*3).toFixed(2)+'s"></i>';}}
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

  if(!DATAONLY){
  /* sidebar */
  var cur=document.body.dataset.page||'';
  var I={
    sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    inbox:'<path d="M3 13l3-8h12l3 8v6H3z"/><path d="M3 13h5l1 2h6l1-2h5"/>',
    cal:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    goal:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
    leaf:'<path d="M12 21v-9"/><path d="M12 12c0-4-3-6-8-6 0 4 3 6 8 6zM12 14c0-3 2-5 8-5 0 3-2 5-8 5z"/>',
    zen:'<circle cx="12" cy="12" r="9"/><path d="M10 8.5l5 3.5-5 3.5z"/>',
    chart:'<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    spark:'<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
    gear:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>'
  };
  function nv(key,label,icon,extra,href){return'<a class="nv'+(cur===key?' on':'')+'" href="'+(href||'#')+'"'+(href?'':' onclick="return false"')+'><svg class="i" viewBox="0 0 24 24">'+I[icon]+'</svg>'+label+(extra||'')+'</a>';}
  var rail=document.createElement('nav');rail.className='rail';rail.setAttribute('aria-label','Điều hướng');
  rail.innerHTML='<div class="brand2"><svg viewBox="0 0 34 34" aria-hidden="true"><circle cx="17" cy="17" r="17" fill="#fff"/><path d="M17 27V16" stroke="#0F7B56" stroke-width="2.6" stroke-linecap="round"/><path d="M17 17c0-4-3-6-8-6 0 4 3 6 8 6zM17 19c0-3 2-5 8-5 0 3-2 5-8 5z" fill="#F4B63F"/></svg>Nhịp</div>'+
    '<div class="askb" role="button" tabindex="0"><svg class="i" viewBox="0 0 24 24" style="width:17px;height:17px;color:#FFD27A">'+I.spark+'</svg>Hỏi Nhịp…<kbd>Ctrl K</kbd></div>'+
    '<div class="gl2">Hằng ngày</div>'+nv('today','Hôm nay','sun','','11-quang-canh.html')+nv('inbox','Hộp việc','inbox','<em id="navInbox">8</em>','12-hop-viec.html')+nv('cal','Lịch','cal','','13-lich.html')+
    '<div class="gl2">Phát triển</div>'+nv('goal','Mục tiêu','goal','<span class="ct">2</span>')+nv('green','Nhà kính','leaf','<span class="ct">2/4</span>')+nv('zen','Phòng Zen','zen','<span class="ct">25:00</span>')+
    '<div class="gl2">Nhìn lại</div>'+nv('review','Nhìn lại','chart')+
    '<div class="gl2">Trợ lý</div>'+nv('ai','Trợ lý Nhịp','spark','<em class="ai">2</em>')+
    '<div class="sp"></div>'+nv('set','Cài đặt','gear')+
    '<div class="me"><span class="av">B</span><div><b>Bạn</b><small><svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="M12 2c1 4 5 6 5 11a5 5 0 01-10 0c0-2 1-4 2-5 0 2 1 3 2 3 0-3-1-6 1-9z" fill="#FFB45C"/></svg>11 ngày liên tiếp</small></div></div>';
  document.body.prepend(rail);
  }

  /* kiểu "dải trời": một dải cảnh nhỏ trên đầu tấm nền đặc */
  if(nen==='dai'){var pgEl=document.querySelector('.page');if(pgEl){var bd=document.createElement('div');bd.className='band';bd.setAttribute('aria-hidden','true');
    bd.innerHTML='<i class="bsun" style="left:'+(p*100).toFixed(1)+'%"></i><svg viewBox="0 0 1200 100" preserveAspectRatio="none"><path fill="'+hc[0]+'" d="M0 52 C140 30 260 34 380 46 S640 22 800 38 S1060 26 1200 36 V100 H0Z"/><path fill="'+hc[1]+'" d="M0 70 C160 52 320 62 480 66 S800 50 960 60 S1120 56 1200 58 V100 H0Z"/><path fill="'+hc[2]+'" d="M0 86 C220 74 440 82 660 84 S1000 76 1200 80 V100 H0Z"/></svg>';
    pgEl.prepend(bd);}}

  /* toast có hoàn tác */
  var toast=null;if(!DATAONLY){toast=document.createElement('div');toast.className='toast';toast.setAttribute('role','status');document.body.appendChild(toast);}
  var tt;
  function say(msg,undo){if(!toast)return;toast.innerHTML='<span>'+msg+'</span>'+(undo?'<button type="button">Hoàn tác</button>':'');toast.classList.add('show');
    if(undo)toast.querySelector('button').onclick=function(){undo();toast.classList.remove('show');};
    clearTimeout(tt);tt=setTimeout(function(){toast.classList.remove('show');},4200);}

  /* ===== kho việc dùng chung giữa Hộp việc và Lịch (localStorage). ?reset=1 để về dữ liệu mẫu ===== */
  /* ===== ngày thật (hoặc ?d=YYYY-MM-DD để cố định khi chụp ảnh).
     dn = số thứ tự ngày, bằng đúng ngày trong tháng hiện tại; qua tháng khác thì cứ đếm tiếp (32, 33…) hoặc lùi (0, -1…) ===== */
  var D0=(function(){var s=Q.get('d'),d=s&&/^\d{4}-\d{2}-\d{2}$/.test(s)?new Date(s+'T00:00:00'):new Date();d.setHours(0,0,0,0);return d;})();
  var TODAY=D0.getDate();
  function dateOf(dn){var d=new Date(D0.getTime());d.setDate(D0.getDate()+(dn-TODAY));return d;}
  function dowOf(dn){return(dateOf(dn).getDay()+6)%7;}
  function dlab(dn){var d=dateOf(dn);return{d:d.getDate(),m:d.getMonth()+1,y:d.getFullYear()};}
  function dnOfDate(d){var x=new Date(d.getTime());x.setHours(0,0,0,0);return TODAY+Math.round((x-D0)/86400000);}
  /* thứ w (T2=0 … CN=6) gần nhất kể từ hôm nay; strict = không tính hôm nay */
  function nextDow(w,strict){var o=((w-dowOf(TODAY))+7)%7;if(strict&&o===0)o=7;return TODAY+o;}
  function dueDn(s){if(!s)return;s=s.toLowerCase();if(/^hôm nay/.test(s))return TODAY;if(/^(ngày )?mai/.test(s))return TODAY+1;
    var m=s.match(/(\d{1,2})\/(\d{1,2})/);if(m){var d=new Date(D0.getFullYear(),+m[2]-1,+m[1]);if(d<D0-180*86400000)d.setFullYear(d.getFullYear()+1);return dnOfDate(d);}
    m=s.match(/thứ\s*(\d)/);if(m)return nextDow(+m[1]-2);if(/chủ nhật|^cn/.test(s))return nextDow(6);}
  function dm(dn){var l=dlab(dn);return l.d+'/'+l.m;}
  /* lịch cố định của hôm nay, dùng chung cho Hôm nay, Hộp việc và Lịch: [bắt đầu, phút, nhãn, tên] */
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
  if(Q.has('reset')){try{localStorage.removeItem(KEY);localStorage.removeItem('nhip_labels_v1');}catch(e){}}
  function loadTasks(){try{var v=JSON.parse(localStorage.getItem(KEY));if(Array.isArray(v)&&v.length)return v;}catch(e){}return JSON.parse(JSON.stringify(DEF));}
  function saveTasks(a){try{localStorage.setItem(KEY,JSON.stringify(a));}catch(e){}}
  /* ===== nhãn = loại việc (dùng chung). Có thể tạo nhãn mới ===== */
  var LKEY='nhip_labels_v1',LDEF={hoc:{n:'Học tập',c:'#7CE3B0'},viec:{n:'Công việc',c:'#FFB45C'},sk:{n:'Thể thao',c:'#9EC2FF'},canhan:{n:'Cá nhân',c:'#FF9AC6'}},LAB={};
  (function(){var s=null;try{s=JSON.parse(localStorage.getItem(LKEY));}catch(e){}var src=(s&&typeof s==='object')?s:LDEF;Object.keys(LDEF).forEach(function(k){LAB[k]=src[k]||LDEF[k];});Object.keys(src).forEach(function(k){if(!LAB[k])LAB[k]=src[k];});})();
  function saveLab(){try{localStorage.setItem(LKEY,JSON.stringify(LAB));}catch(e){}}
  function addLabel(n,c){var k='l'+Date.now().toString(36);LAB[k]={n:n,c:c};saveLab();return k;}
  function updateLabel(k,v){LAB[k]={n:v.n,c:v.c};saveLab();}
  /* 4 nhãn gốc chỉ đổi tên/màu được, không xoá (lịch mẫu và việc mặc định dựa vào chúng) */
  function isCoreLabel(k){return!!LDEF[k];}
  function removeLabel(k){if(LDEF[k])return false;delete LAB[k];saveLab();return true;}
  var WNN=['T2','T3','T4','T5','T6','T7','CN'];
  /* nhãn "khi nào" thống nhất: hôm nay chỉ có giờ, ngày khác có thêm thứ */
  function whenLabel(dn,s){var h=Math.floor(s/60),m=s%60,t=(h<10?'0':'')+h+':'+(m<10?'0':'')+m;return dn===TODAY?t:(dn===TODAY+1?'Mai':WNN[dowOf(dn)])+' '+t;}

  function fmtD(m){var h=Math.floor(m/60),r=m%60;return h?(h+' giờ'+(r?' '+r:'')):r+' phút';}
  function fmtT(m){m=Math.round(m);var h=Math.floor(m/60)%24,r=m%60;return(h<10?'0':'')+h+':'+(r<10?'0':'')+r;}
  window.NHIP={todayFix:TFIX,dateOf:dateOf,TODAY:TODAY,dlab:dlab,dow:dowOf,dnOfDate:dnOfDate,nextDow:nextDow,dueDn:dueDn,dm:dm,addLabel:addLabel,updateLabel:updateLabel,removeLabel:removeLabel,isCoreLabel:isCoreLabel,loadTasks:loadTasks,saveTasks:saveTasks,whenLabel:whenLabel,T:T,day:day,skyAt:skyAt,mix:mix,say:say,fmtD:fmtD,fmtT:fmtT,Q:Q,
    P:LAB,
    badge:function(n){var e=document.getElementById('navInbox');if(e){e.textContent=n;e.style.display=n?'':'none';}}};
  /* số trên mục Hộp việc luôn lấy từ kho chung, không cố định */
  NHIP.badge(loadTasks().filter(function(x){return x.b==='inbox';}).length);
})();
