/* Màu nền tạm cho màn chờ, chạy trước bundle: dùng --scrim của cảnh theo giờ (khớp styles/canh.css) để khỏi nháy màu khi tải tranh */
(function () {
  try {
    var h = new Date().getHours(), c;
    if (h >= 5 && h < 8) c = '#24183a';
    else if (h >= 8 && h < 16) c = '#16243f';
    else if (h >= 16 && h < 19) c = '#120f2e';
    else c = '#070a1f';
    var r = document.documentElement.style;
    r.setProperty('--boot-top', c);
    r.setProperty('--boot-hor', c);
  } catch (e) {}
})();
