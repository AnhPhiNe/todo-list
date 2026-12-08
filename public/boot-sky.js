/* Sắc trời theo giờ cho màn chờ, chạy trước bundle */
(function () {
  try {
    var h = new Date().getHours(), c;
    if (h >= 5 && h < 9) c = ['#4F95DC', '#F6E3C2'];
    else if (h >= 9 && h < 16) c = ['#2F84DD', '#D6EDF9'];
    else if (h >= 16 && h < 19) c = ['#33478A', '#FFB46B'];
    else c = ['#070F24', '#22325C'];
    var r = document.documentElement.style;
    r.setProperty('--boot-top', c[0]);
    r.setProperty('--boot-hor', c[1]);
  } catch (e) {}
})();
