/* Chạy trước bundle: chọn màu trời cho màn mở app theo cảnh (cảnh chọn tay, không thì theo giờ, khớp lib/canh.ts)
   và biết đây có phải lần mở đầu tiên trong ngày không (bản đầy đủ hay bản ngắn, xem lib/moCanh.ts). */
(function () {
  try {
    var d = new Date(), h = d.getHours(), r = document.documentElement, c = localStorage.getItem('nhip-canh');
    var mau = { dawn: ['#24183a', '#a5688a', '#3f2b58'], day: ['#16243f', '#3a6da6', '#17314f'], sunset: ['#120f2e', '#8a4660', '#3a1f45'], night: ['#070a1f', '#27326c', '#0f1436'], rain: ['#141c28', '#3f5a62', '#1f3540'] };
    if (!mau[c]) c = h >= 5 && h < 8 ? 'dawn' : h >= 8 && h < 16 ? 'day' : h >= 16 && h < 19 ? 'sunset' : 'night';
    r.style.setProperty('--boot-top', mau[c][0]);
    r.style.setProperty('--boot-hor', mau[c][1]);
    r.style.setProperty('--boot-nuoc', mau[c][2]);
    r.setAttribute('data-mo-canh', c);
    // đường chân trời của tranh trên màn hình này, khớp oTranh() trong lib/ho.ts
    var w = window.innerWidth, v = window.innerHeight;
    if (w && v) {
      var doc = w / v < 0.8, th = doc ? v * 0.885 : Math.max(w / 1.6, v) * 1.025;
      r.style.setProperty('--mo-y', Math.round((doc ? (v <= 780 ? v * -0.08 : 0) : (v - th) * 0.62) + th * 0.6425) + 'px');
    }
    if (c === 'night') {
      // trăng đúng tuổi của hôm nay (0 là trăng non, 0,5 là trăng tròn), khỏi đổi hình khi về chỗ trên hồ
      var p = ((d - Date.UTC(2000, 0, 6, 18, 14)) / 864e5 / 29.530588) % 1;
      if (p < 0.12) p = 0.12;
      if (p > 0.88) p = 0.88;
      var tang = p < 0.5, k = Math.cos(2 * Math.PI * p), rx = Math.abs(k) * 46;
      r.style.setProperty('--mo-pha', 'path("M46 0A46 46 0 0 ' + (tang ? 1 : 0) + ' 46 92A' + rx.toFixed(1) + ' 46 0 0 ' + (k > 0 ? (tang ? 0 : 1) : tang ? 1 : 0) + ' 46 0Z")');
    }
    var hai = function (n) { return (n < 10 ? '0' : '') + n; };
    var nay = d.getFullYear() + '-' + hai(d.getMonth() + 1) + '-' + hai(d.getDate());
    r.setAttribute('data-mo', localStorage.getItem('nhip-ho-mo') === nay ? 'ngan' : 'dai');
  } catch (e) {}
})();
