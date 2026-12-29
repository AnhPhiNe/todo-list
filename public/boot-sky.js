/* Chạy trước mọi thứ: chọn màu trời cho cảnh mở app theo cảnh (cảnh chọn tay, không thì theo giờ, khớp lib/canh.ts),
   quyết định chạy cảnh vịt hay vào thẳng, và tải phông chữ mà không bắt trang đợi. */
(function () {
  try {
    var d = new Date(), h = d.getHours(), r = document.documentElement, c = null;
    // người mới được chào bằng cảnh ban ngày (ChaoPage), nên vịt cũng bay vào từ ban ngày
    try { c = localStorage.getItem('nhip-welcomed') === '1' ? localStorage.getItem('nhip-canh') || 'snow' : 'day'; } catch (e) {}
    // 'snow' là cảnh mặc định, khớp CANH_MAC_DINH trong lib/canh.ts; 'auto' thì theo giờ ở dưới
    // trên cùng, chân trời, mép nước, đáy nước
    var mau = { dawn: ['#141335', '#4a3a66', '#262450', '#0e0f2b'], day: ['#071d42', '#1f5a86', '#0f3a63', '#061a38'], sunset: ['#1b1036', '#6b3350', '#36204c', '#140c2a'], night: ['#050920', '#1e2a66', '#101a48', '#040717'], rain: ['#0c1b22', '#33545a', '#1a363e', '#08151b'], snow: ['#0f1734', '#4d5d92', '#28356a', '#0c1230'] };
    if (!Object.prototype.hasOwnProperty.call(mau, c)) c = h >= 5 && h < 8 ? 'dawn' : h >= 8 && h < 16 ? 'day' : h >= 16 && h < 19 ? 'sunset' : 'night';
    ['top', 'hor', 'nuoc', 'day'].forEach(function (t, i) { r.style.setProperty('--boot-' + t, mau[c][i]); });
    r.setAttribute('data-mo-canh', c);
    window.NhipMau = mau[c];
    // dịp lễ cho cảnh mở app, khớp lib/ngayLe.ts; biểu tượng trên tab, khớp lib/logo.ts
    var n = (d.getMonth() + 1) * 100 + d.getDate(), le = n >= 1220 && n <= 1226 ? 'noel' : n === 1231 || n === 101 ? 'nammoi' : '';
    window.NhipLe = le;
    var tab = document.querySelector('link[rel="icon"][type="image/svg+xml"]');
    if (tab) tab.setAttribute('href', '/logo/' + (c === 'sunset' ? 'chieu' : c === 'night' ? 'toi' : 'ngay') + '.svg?v=2');
    // đường chân trời và chỗ của logo, khớp boCuc() trong mo-canh.js, để hình đầu tiên không nhảy
    var W = window.innerWidth, H = window.innerHeight;
    if (W && H) {
      var doc = W / H < 0.8, F = doc ? Math.min(W / 390 * 1.36, H / 844 * 1.5, 2.3) : Math.min(1.95, H / 394, W / 330), y = Math.round(H * (doc ? 0.67 : 0.745));
      r.style.setProperty('--mo-hz', (y - 34 * F).toFixed(1) + 'px');
      r.style.setProperty('--mo-ly', (y - 189 * F).toFixed(1) + 'px');
      r.style.setProperty('--mo-lx', (W / 2 - 121.5 * F).toFixed(1) + 'px');
      r.style.setProperty('--mo-lw', (240 * F).toFixed(1) + 'px');
      // vịt đứng dưới chữ ị, đúng chỗ nó dừng bơi trong cảnh đầy đủ
      var z = 110 * F;
      r.style.setProperty('--mo-z', z.toFixed(1) + 'px');
      r.style.setProperty('--mo-vx', (W / 2 + 43.5 * F + z * (0.045 - 27.5 / 64)).toFixed(1) + 'px');
      r.style.setProperty('--mo-vy', (y - z * 47 / 64).toFixed(1) + 'px');
    }
    // vào thẳng: máy bật giảm chuyển động, hoặc mở từ thông báo (sw.js gắn #vao). Trang khác Hôm nay: bản ngắn, vịt bơi vào, tung mặt trời rồi tan
    var ngan = !/^\/(hom-nay\/?)?$/.test(location.pathname), thang = location.hash === '#vao' || !window.matchMedia || matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (location.hash === '#vao') history.replaceState(history.state, '', location.pathname + location.search);
    r.setAttribute('data-mo', thang ? 'thang' : ngan ? 'ngan' : 'du');
    if (thang) {
      var hv = new Image(), du = function () { r.classList.add('mo-du'); };
      hv.fetchPriority = 'high';
      hv.onload = function () { r.style.setProperty('--mo-vit', 'url("' + hv.src + '")'); if (hv.decode) hv.decode().then(du, du); else du(); };
      hv.onerror = du; // hụt mạng thì vẫn có chữ Nhịp
      hv.src = '/mo/vit-' + c + '.webp?v=2';
    } else {
      // tải sớm tranh hồ mà vịt sẽ bay vào; cùng srcset với LakeScene.tsx để không tải hai lần
      if (!ngan) {
      var t = document.createElement('link');
      t.rel = 'preload';
      t.as = 'image';
      t.setAttribute('fetchpriority', 'low'); // nhường con vịt và mã của app
      t.setAttribute('imagesrcset', '/ho/' + c + '-900.webp 900w, /ho/' + c + '.webp 1600w');
      t.setAttribute('imagesizes', '(max-width: 900px) 140vh, 102vw');
      document.head.appendChild(t);
      }
      // hình vịt: luồng vẽ dậy là có ngay, không phải đợi tải nối đuôi; cùng tên với mo-canh.js
      var v = document.createElement('link');
      v.rel = 'preload';
      v.as = 'fetch';
      v.crossOrigin = 'anonymous';
      v.setAttribute('fetchpriority', 'high'); // vịt lên hình trước, mã của app tải sau cũng kịp
      v.href = '/mo/vit-' + (le ? 'day' : c) + '.webp?v=2';
      document.head.appendChild(v);
    }
  } catch (e) {}
  // phông chữ: thẻ link do mã thêm vào thì không chặn lần vẽ đầu tiên và nằm sẵn trong app nên không phải chờ Google
  var l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = '/chu/chu.css?v=1';
  document.head.appendChild(l);
})();
