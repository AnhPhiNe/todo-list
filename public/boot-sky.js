/* Màu nền tạm cho màn chờ, chạy trước bundle: dùng --scrim của cảnh theo giờ (khớp styles/canh.css) để khỏi nháy màu khi tải tranh */
(function () {
  try {
    var h = new Date().getHours(), c;
    if (h >= 5 && h < 8) c = ['#24183a', '#7a4a6c'];
    else if (h >= 8 && h < 16) c = ['#16243f', '#3a6da6'];
    else if (h >= 16 && h < 19) c = ['#120f2e', '#6b3a55'];
    else c = ['#070a1f', '#1d2656'];
    var r = document.documentElement.style;
    r.setProperty('--boot-top', c[0]);
    r.setProperty('--boot-hor', c[1]);
  } catch (e) {}
})();
