/* Nhịp · Khung chung (13/12/2026)
 * Chồng lên bản thử Bên hồ chiều của Astra, không sửa file gốc.
 * - Thanh bên theo cấu trúc đã chốt: Hôm nay, Hộp việc, Lịch, Tập trung · Mục tiêu, Thói quen · Nhìn lại, Nhật ký · Trợ lý Nhịp.
 *   Không gian, Cài đặt, Tài khoản gom vào menu ảnh đại diện.
 * - Mobile: thanh dưới Hôm nay, Hộp việc, Thêm, Lịch, Trợ lý. Các trang khác và âm thanh vào qua ảnh đại diện ở góc trên.
 * Trang nào dùng khung đặt <body data-page="..."> để đánh dấu mục đang mở (mặc định hom-nay).
 */
;(() => {
  Object.assign(icons, {
    spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8ZM19 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7Z',
    review: 'M3.5 12a8.5 8.5 0 1 0 2.5-6M3 4v4h4M12 8v4l3 2',
    gear: 'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6M19 12l2-1-1-3-2.2.3-1.3-1.3L17 4l-3-1-1 2h-2l-1-2-3 1 .5 2-1.3 1.3L4 8l-1 3 2 1v1l-2 1 1 3 2.2-.3 1.3 1.3L7 20l3 1 1-2h2l1 2 3-1-.5-2 1.3-1.3L20 16l1-3-2-1Z',
    user: 'M12 12a4 4 0 1 0 0-8a4 4 0 1 0 0 8M4 21q1-6 8-6t8 6',
    moon: 'M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z',
  })

  const page = document.body.dataset.page || 'hom-nay'
  const go = {
    'hom-nay': "location.href='khung.html'",
    'hop-viec': "location.href='hop-viec-moi.html'",
    'lich': "location.href='lich-moi.html'",
    'tap-trung': "location.href='tap-trung-moi.html'",
    'muc-tieu': "location.href='muc-tieu-moi.html'",
    'thoi-quen': "location.href='thoi-quen-moi.html'",
    'nhin-lai': "location.href='nhin-lai-moi.html'",
    'nhat-ky': "location.href='nhat-ky-moi.html'",
    'cai-dat': "location.href='cai-dat-moi.html'",
  }
  const items = [
    ['sun', 'Hôm nay', 'hom-nay', go['hom-nay'] + ';home()'],
    ['inbox', 'Hộp việc', 'hop-viec', go['hop-viec']],
    ['cal', 'Lịch', 'lich', go['lich']],
    ['focus', 'Tập trung', 'tap-trung', go['tap-trung']],
    null,
    ['goal', 'Mục tiêu', 'muc-tieu', go['muc-tieu']],
    ['leaf', 'Thói quen', 'thoi-quen', go['thoi-quen']],
    null,
    ['review', 'Nhìn lại', 'nhin-lai', go['nhin-lai']],
    ['book', 'Nhật ký', 'nhat-ky', go['nhat-ky']],
  ]
  if (page === 'hom-nay') items[0][3] = 'home()'
  const link = (it) => {
    const [ic, label, key, action] = it
    const on = key === page
    return '<button class="navlink' + (on ? ' active' : '') + '"' + (on ? ' aria-current="page"' : '') + ' title="' + label + '" aria-label="' + label + '" onclick="' + action + '">' +
      (on ? mark : icon(ic)) + '<span>' + label + '</span>' + (key === 'hop-viec' ? '<small id=badge></small>' : '') + '</button>'
  }
  const badge = $('badge')?.textContent || ''
  $('nav').innerHTML =
    '<button class="navlink" title="Tìm việc" aria-label="Tìm việc" onclick="find()">' + icon('search') + '<span>Tìm việc</span><kbd>Ctrl K</kbd></button><hr>' +
    items.map((it) => (it ? link(it) : '<hr>')).join('') +
    '<button class="navlink assist" title="Trợ lý Nhịp" aria-label="Trợ lý Nhịp" onclick="assistant()">' + icon('spark') + '<span>Trợ lý Nhịp</span></button>'
  if (badge && $('badge')) $('badge').textContent = badge

  $('shelf').innerHTML =
    '<button class="account" onclick="account()" aria-haspopup="dialog" title="Tài khoản, Không gian, Cài đặt">' +
    '<span class="avatar" aria-hidden="true">A</span><span class="who"><b>An</b><small>Đã đồng bộ 17:40</small></span>' + icon('more') + '</button>'

  // thanh dưới mobile: Menu → Trợ lý
  const dock = document.querySelector('nav.mobile')
  const last = dock.lastElementChild
  last.outerHTML = '<button data-i=spark onclick="assistant()">' + icon('spark') + 'Trợ lý</button>'
  const inboxTab = dock.children[1]
  inboxTab.setAttribute('onclick', go['hop-viec'])
  dock.children[3].setAttribute('onclick', go['lich'])
  dock.querySelectorAll('button').forEach((b) => { b.classList.remove('active'); b.removeAttribute('aria-current') })
  const activeTab = page === 'hop-viec' ? dock.children[1] : page === 'lich' ? dock.children[3] : page === 'tap-trung' ? null : page === 'hom-nay' ? dock.children[0] : null
  if (activeTab) {
    activeTab.classList.add('active')
    activeTab.setAttribute('aria-current', 'page')
    activeTab.querySelector('svg').outerHTML = mark
  }
  if (page !== 'hom-nay') {
    const homeTab = dock.children[0]
    homeTab.setAttribute('onclick', go['hom-nay'])
    homeTab.querySelector('svg').outerHTML = icon('sun')
  }

  // ảnh đại diện ở góc trên mobile thay cho nút âm thanh
  document.querySelector('main>header .flex').insertAdjacentHTML('beforeend',
    '<button class="glass mobile avatarBtn" onclick="account()" aria-label="Menu và tài khoản" aria-haspopup="dialog"><span class="avatar" aria-hidden="true">A</span></button>')

  // mọi nút "Viết nhật ký" (Hôm nay, Nhìn lại) mở trang Nhật ký mới
  window.journal = function () { location.href = 'nhat-ky-moi.html' }

  window.assistant = function () {
    show('Trợ lý Nhịp',
      '<p class=quiet>Trợ lý đọc lịch và Hộp việc của bạn, đề xuất cách xếp. Bạn duyệt trước khi có gì thay đổi.</p>' +
      '<div class="askList">' +
      ['Xếp 3 việc gấp vào chiều nay', 'Chia ôn TOEIC thành các phiên 25 phút', 'Tuần này mình có quá tải không?'].map((q) =>
        '<button class="ask" onclick="closePanel()">' + icon('spark') + '<span>' + q + '</span></button>').join('') +
      '</div><p class=quiet>Bản thử chỉ minh họa. Trợ lý thật do phiên Agent phụ trách.</p>')
  }

  window.account = function () {
    const more = [['focus', 'Tập trung', go['tap-trung']], ['goal', 'Mục tiêu', go['muc-tieu']], ['leaf', 'Thói quen', go['thoi-quen']], ['review', 'Nhìn lại', go['nhin-lai']], ['book', 'Nhật ký', go['nhat-ky']]]
    const row = ([ic, label, action]) => '<button class="navlink" onclick="' + action + '">' + icon(ic) + '<span>' + label + '</span></button>'
    show('An',
      '<p class=quiet>an@email · Đã đồng bộ lúc 17:40</p>' +
      '<div class="menuGroup mobileOnly">' + more.map(row).join('') + '</div>' +
      '<div class="menuGroup">' +
      row(['wind', 'Không gian', "location.href='cai-dat-moi.html?muc=khong-gian'"]) +
      '<button class="navlink" onclick="closePanel();sound()">' + icon('sound') + '<span>Tiếng sóng</span></button>' +
      row(['gear', 'Cài đặt', go['cai-dat']]) +
      row(['user', 'Tài khoản và gói', "location.href='cai-dat-moi.html?muc=tai-khoan'"]) +
      '</div>')
  }
})()

/* ---------- Trạng thái của Hôm nay (13/12/2026) ----------
 * Bố cục không đổi. Chỉ lời chào, ô chính (#work) và một dòng nhắc nhỏ (#nhac) thay theo trạng thái.
 * Thứ tự ưu tiên, chỉ trạng thái cao nhất chiếm ô chính:
 *   1 phiên tập trung  2 lần đầu  3 trùng giờ  4 đang diễn ra  5 khuya (từ 22:00)
 *   6 trễ  7 quá tải (chỉ trước việc đầu tiên trong ngày)  8 sắp tới  9 trống / xong hết
 * Quá tải ở các trạng thái khác chỉ hiện thành dòng nhắc nhỏ dưới tiến độ.
 */
;(() => {
  const DAY_END = 22 * 60, LIMIT = 8 * 60
  const tomorrow = []
  let firstRun = false, keepPlan = false
  const habitSeed = habits.map((h) => [...h])

  Object.assign(demoNames, { 'lan-dau': 'Lần đầu dùng', 'qua-tai': 'Hôm nay quá dày', khuya: 'Đêm khuya' })
  Object.assign(moments, { 'lan-dau': ['sunset', 1065], 'qua-tai': ['dawn', 450], khuya: ['night', 1365] })
  Object.assign(hello, { night: 'Tối rồi,' })

  const plan = [
    ['Ôn từ vựng TOEIC', 480, 60], ['Đọc tài liệu đồ án', 545, 90], ['Họp nhóm đồ án', 640, 60],
    ['Viết báo cáo tuần', 705, 75], ['Luyện nghe đề 5', 790, 60], ['Sửa slide thuyết trình', 855, 90],
    ['Gọi cho khách', 950, 30], ['Bài tập Kinh tế vĩ mô', 985, 90], ['Đi bộ ven hồ', 1080, 30],
    ['Ôn ngữ pháp', 1115, 60], ['Chuẩn bị cho thứ Hai', 1180, 45],
  ]

  const baseLoad = loadDemo
  loadDemo = function (key) {
    if (session) return baseLoad(key)
    firstRun = key === 'lan-dau'; keepPlan = false; tomorrow.length = 0
    if (!habits.length) habits.push(...habitSeed.map((h) => [...h]))
    baseLoad(key)
    if (key === 'lan-dau') { tasks = []; habits.length = 0 }
    if (key === 'qua-tai') { tasks = plan.map(([name, t, d], id) => ({ name, t, d, done: false, id })); habits.forEach((h) => (h[1] = false)) }
    if (key === 'khuya') { tasks.forEach((x, i) => (x.done = i < 4)); habits.forEach((h, i) => (h[1] = i < 3)) }
    draw(); refreshDay()
  }

  const hm = (m) => (m >= 60 ? Math.floor(m / 60) + ' giờ' + (m % 60 ? ' ' + (m % 60) + ' phút' : '') : m + ' phút')
  function load() {
    const open = scheduled().filter((x) => !x.done && x.t + x.d > now)
    const min = open.reduce((s, x) => s + x.d, 0), room = Math.max(0, DAY_END - now)
    return { open, min, over: min > LIMIT || (room > 0 && min > room * 0.85) }
  }
  function suggestion() {
    const { open, min } = load()
    // dời từ cuối ngày lên, bỏ qua việc ngắn (đi bộ, gọi điện): dời chúng không nhẹ đi bao nhiêu
    const pick = [], movable = open.filter((x) => !live(x) && x.d > 30).sort((a, b) => b.t - a.t)
    let left = min
    for (const x of movable) { if (left <= LIMIT) break; pick.push(x); left -= x.d }
    return pick
  }
  function moveToTomorrow(list, label) {
    if (!list.length) return
    const moved = list.map((x) => ({ x, at: tasks.indexOf(x) }))
    tasks = tasks.filter((x) => !list.includes(x)); tomorrow.push(...list)
    closePanel(); refreshWork()
    notify(label || 'Đã dời ' + list.length + ' việc sang mai', () => {
      moved.sort((a, b) => a.at - b.at).forEach(({ x, at }) => tasks.splice(at, 0, x))
      list.forEach((x) => tomorrow.splice(tomorrow.indexOf(x), 1))
    })
  }

  window.lighten = function () {
    const { min } = load(), pick = suggestion()
    show('Nhẹ bớt hôm nay',
      '<p class=quiet>Còn ' + hm(min) + ' việc trước 22:00. Nhịp gợi ý dời các việc cuối ngày sang mai để còn chỗ nghỉ.</p>' +
      '<div id=suggest>' + load().open.filter((x) => !live(x)).map((x) =>
        '<label class=pickRow><input type=checkbox value="' + x.id + '"' + (pick.includes(x) ? ' checked' : '') + '><span><b>' + esc(x.name) + '</b><small>' + fmt(x.t) + ' · ' + x.d + ' phút</small></span></label>').join('') + '</div>' +
      '<p id=after class=quiet></p><div class=actions><button class=cta id=moveGo></button><button class=glass onclick="closePanel()">Để mình tự xếp</button></div>')
    const boxes = [...$('suggest').querySelectorAll('input')]
    const sync = () => {
      const chosen = boxes.filter((b) => b.checked).map((b) => tasks.find((x) => x.id === +b.value))
      const rest = min - chosen.reduce((s, x) => s + x.d, 0)
      $('moveGo').textContent = chosen.length ? 'Dời ' + chosen.length + ' việc sang mai' : 'Chọn việc để dời'
      $('moveGo').disabled = !chosen.length
      $('after').textContent = 'Sau khi dời: còn ' + hm(rest) + (rest > LIMIT ? ', vẫn hơi dày.' : ', vừa sức hơn.')
      $('moveGo').onclick = () => moveToTomorrow(chosen)
    }
    boxes.forEach((b) => (b.onchange = sync)); sync()
  }

  const peek = (kicker, title, mark) =>
    '<span class="cue">' + (mark || icon('book')) + '</span><span class="peek"><span class="kicker">' + kicker + '</span><span class="peekTitle"><strong>' + title + '</strong>' + icon('next') + '</span></span>'

  function stateOf() {
    if (session) return 'phien'
    const a = scheduled(), open = a.filter((x) => !x.done)
    if (firstRun && !tasks.length) return 'lan-dau'
    const lv = open.filter(live)
    if (lv.length > 1 && !lv.some((x) => x.id === pinned)) return 'trung-gio'
    if (lv.length) return 'dang-lam'
    if (now >= DAY_END && (a.length || tomorrow.length)) return 'khuya'
    if (open.some(late)) return 'tre'
    const L = load()
    if (L.over && !keepPlan && open.length && now < open[0].t) return 'qua-tai'
    return !a.length ? 'trong' : !open.length ? 'xong' : 'sap-toi'
  }

  function firstScreen(w) {
    document.querySelector('h1').innerHTML = 'Chào An,<br> <em>mình là Nhịp.</em>'
    $('summary').hidden = true
    w.innerHTML = '<div class=when>Bắt đầu trong một phút</div><h3>Hôm nay bạn muốn làm gì?</h3>' +
      '<form id=firstAdd autocomplete=off><input id=firstText aria-label="Việc đầu tiên" placeholder="Ví dụ: Ôn TOEIC 19h30 45 phút" maxlength=120><button class=cta>' + icon('plus') + 'Thêm</button></form>' +
      '<p id=firstHint class=quiet aria-live=polite>Gõ tự nhiên, Nhịp tự hiểu giờ và thời lượng.</p>' +
      '<div class=seeds>' + ['Ôn TOEIC 19h30 45 phút', 'Đi bộ 18h30 30 phút', 'Đọc sách 21h 20 phút'].map((s) => '<button type=button class=seed>' + s + '</button>').join('') + '</div>'
    const input = $('firstText'), hint = $('firstHint')
    const parse = (text) => {
      try { return NhipQuick.parseQuickAdd(text, { today: '2026-12-13', labels: [], now }) } catch { return { title: text } }
    }
    const preview = () => {
      const text = input.value.trim()
      if (!text) { hint.textContent = 'Gõ tự nhiên, Nhịp tự hiểu giờ và thời lượng.'; return }
      const r = parse(text), d = r.duration || 30
      hint.innerHTML = '<b>' + esc(r.title || text) + '</b> · ' + (r.start != null ? 'hôm nay ' + fmt(r.start) + '–' + fmt(r.start + d) : 'chưa có giờ, sẽ vào Hộp việc') + ' · ' + d + ' phút'
    }
    input.oninput = preview
    w.querySelectorAll('.seed').forEach((b) => (b.onclick = () => { input.value = b.textContent; preview(); input.focus() }))
    $('firstAdd').onsubmit = (e) => {
      e.preventDefault()
      const text = input.value.trim()
      if (!text) { input.focus(); return }
      const r = parse(text), x = { name: r.title || text, t: r.start ?? null, d: r.duration || 30, done: false, id: nextID++ }
      tasks.push(x); firstRun = false; refreshWork()
      notify('Đã thêm “' + x.name + '”', () => { tasks = tasks.filter((z) => z !== x); firstRun = !tasks.length })
    }
    $('next').innerHTML = peek('Không gian', 'Chọn cảnh bạn thích', icon('sun'))
    $('next').onclick = scenePanel
  }

  function nightScreen(w) {
    const a = scheduled(), left = a.filter((x) => !x.done), done = a.length - left.length
    document.querySelector('h1').innerHTML = 'Khuya rồi,<br> <em>An ơi.</em>'
    const act = $('summary').querySelector('.openDay')
    if (act) act.innerHTML = 'Xem lịch' + icon('next') // ban đêm không nhắc "đã lỡ"
    if (left.length) {
      w.innerHTML = '<div class=when>Khép lại hôm nay' + (done ? ' · đã xong ' + done + ' việc' : '') + '</div><h3>' + left.length + ' việc còn lại, để mai nhé?</h3>' +
        '<ul class=leftovers>' + left.map((x) => '<li><button class=tickOff onclick="toggle(' + x.id + ')" aria-label="Thật ra đã xong: ' + esc(x.name) + '" title="Thật ra đã xong"></button><time>' + fmt(x.t) + '</time><span>' + esc(x.name) + '</span></li>').join('') + '</ul>' +
        '<div class=actions><button class=cta id=toMorrow>' + icon('moon') + 'Dời sang mai</button><button class=glass onclick="journal()">' + icon('book') + 'Viết vài dòng</button></div>'
      $('toMorrow').onclick = () => moveToTomorrow(left, 'Đã dời ' + left.length + ' việc sang mai')
    } else {
      w.innerHTML = '<div class=when>Ngủ ngon nhé</div><h3>Hôm nay khép lại rồi.</h3>' +
        '<div class=actions><button class=cta onclick="journal()">' + icon('book') + 'Viết vài dòng</button><button class=glass onclick="view(true)">' + icon('eye') + 'Ngắm cảnh</button></div>'
    }
    const morrow = tomorrow.length
    $('next').innerHTML = peek('Ngày mai', morrow ? morrow + ' việc đã chờ sẵn' : 'Xem lịch ngày mai', clockMark)
    $('next').onclick = () => list()
  }

  function busyScreen(w, L) {
    const gaps = L.open.slice(1).filter((x, i) => x.t - (L.open[i].t + L.open[i].d) >= 15).length
    w.innerHTML = '<div class="when heavy">Hôm nay hơi dày</div><h3>' + hm(L.min) + ' việc, ' + (gaps ? 'chỉ ' + gaps + ' khoảng nghỉ' : 'gần như không có chỗ nghỉ') + '.</h3>' +
      '<p class="quiet lead">Việc đầu tiên lúc ' + fmt(L.open[0].t) + '. Dời bớt từ sáng sẽ nhẹ nhàng hơn là đến tối mới thấy lỡ.</p>' +
      '<div class=actions><button class=cta onclick="lighten()">' + icon('spark') + 'Gợi ý dời bớt</button><button class=glass id=keepPlan>Giữ nguyên</button></div>'
    $('keepPlan').onclick = () => { keepPlan = true; refreshWork() }
  }

  function nudge(st, L) {
    let el = $('nhac')
    if (!el) { $('summary').insertAdjacentHTML('afterend', '<p id=nhac hidden></p>'); el = $('nhac') }
    const show = L.over && !['qua-tai', 'khuya', 'lan-dau', 'phien'].includes(st)
    el.hidden = !show
    if (show) el.innerHTML = '<span class=dot aria-hidden=true></span>Lịch dày · còn ' + hm(L.min) + ' việc<button onclick="lighten()">Nhẹ bớt' + icon('next') + '</button>'
  }

  const before = draw
  draw = function () {
    before()
    const st = stateOf(), w = $('work'), L = load()
    document.body.dataset.state = st
    if (st === 'lan-dau') firstScreen(w)
    if (st === 'khuya') nightScreen(w)
    if (st === 'qua-tai') busyScreen(w, L)
    nudge(st, L)
    polish(st)
  }

  /* Ô việc: chạm tên để sửa (mobile ẩn bút chì), vạch thời gian còn lại; dải dưới: nụ hoa thói quen */
  function polish(st) {
    const w = $('work'), h3 = w.querySelector('h3'), pen = h3?.querySelector('.more')
    if (h3 && pen && !pen.hidden) {
      h3.classList.add('tapEdit'); h3.tabIndex = 0; h3.setAttribute('role', 'button')
      h3.setAttribute('aria-label', 'Sửa việc ' + h3.textContent.trim())
      h3.onclick = (e) => { if (e.target.closest('.more')) return; pen.click() }
      h3.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pen.click() } }
    }
    const x = chosen()
    if (x && live(x) && (st === 'dang-lam' || session)) {
      const left = x.t + x.d - now, p = Math.min(100, Math.max(0, ((now - x.t) / x.d) * 100))
      w.querySelector('.when')?.insertAdjacentHTML('afterend',
        '<div class=timeLeft><span class=bar><i style="width:' + p.toFixed(1) + '%"></i></span><span>còn ' + hm(left) + '</span></div>')
    }
    const habit = $('habit')
    if (habit && habits.length) {
      const shown = habits.slice(0, 5)
      habit.querySelector('strong')?.insertAdjacentHTML('beforebegin',
        '<span class=buds aria-hidden=true>' + shown.map((h) => '<i class="' + (h[1] ? 'on' : '') + '"></i>').join('') + '</span>')
    }
  }

  loadDemo(firstHash || location.hash.slice(1))
  // cảnh chọn ở trang Cài đặt (localStorage 'nhip-mock-canh'); ?canh= vẫn ưu tiên
  try {
    // loadDemo() đã xóa query khỏi địa chỉ nên đọc ?canh= từ mobileParams (lấy trước khi xóa)
    const sv = localStorage.getItem('nhip-mock-canh'), cq = mobileParams.get('canh')
    if (cq && Object.hasOwn(scenes, cq)) { if (scene !== cq) { scene = cq; refreshDay() } }
    else if (sv && Object.hasOwn(scenes, sv) && scene !== sv) { scene = sv; refreshDay() }
  } catch {}
})()
