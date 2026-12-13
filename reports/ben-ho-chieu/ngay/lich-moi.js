/* Nhịp · Lịch (mockup 14/12/2026)
 * Chạy trên khung chung (khung.html + khung.js) và dữ liệu mẫu chung NHIP_MAU, kiểu "Mặt hồ" như Hộp việc.
 * Thử tình huống: ?th=binh-thuong | trong | trung-gio | qua-han | qua-tai   · ?xem=d|w|m · ?canh=night
 * Phạm vi đã chốt (reports/lich-2026-12-14/ra-soat.md): khung trống trên lưới, báo trùng khi đang kéo,
 * mực nước sức chứa, gập giờ đêm, dời bằng phím và nút, hỏi phạm vi việc lặp, hoàn tác bền,
 * dùng chung quy tắc "đang diễn ra / tiếp theo" với Hôm nay, chữ thống nhất, vùng chạm ≥ 44 px.
 */
;(() => {
  Object.assign(icons, {
    undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
    repeat: 'M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4',
    alert: 'M12 8v5M12 16.5h.01M10.3 3.9L2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z',
    move: 'M12 3v18M3 12h18M8 7l4-4 4 4M8 17l4 4 4-4',
    up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6', prev: 'M15 6l-6 6 6 6',
    tray: 'M3 13h5l2 3h4l2-3h5M5 5h14l2 8v6H3v-6Z',
    wave: 'M2 12c2.5-3 5-3 7.5 0s5 3 7.5 0 3.5-2 5-1',
    trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  })

  /* ---------- dữ liệu ---------- */
  const P = mobileParams
  const KEY = P.get('th') || 'binh-thuong'
  const D = NHIP_MAU.tinhHuong(['qua-tai'].includes(KEY) ? 'binh-thuong' : KEY)
  const TODAY = D.today, NOW = D.now
  const CAP = 480, DAY_START = 360, DAY_END = 1380, WORK_FROM = 480, WORK_TO = 1320
  const ymd = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
  const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return ymd(d) }
  const dow = (iso) => new Date(iso + 'T00:00:00').getDay()
  const monday = (iso) => addDays(iso, -((dow(iso) + 6) % 7))
  const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']
  const WDL = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy']
  const dnum = (iso) => +iso.slice(8)
  const mnum = (iso) => +iso.slice(5, 7)
  const dur = (m) => (m >= 60 ? Math.floor(m / 60) + ' giờ' + (m % 60 ? ' ' + (m % 60) + ' phút' : '') : m + ' phút')
  const hshort = (m) => (m >= 60 ? Math.floor(m / 60) + 'g' + (m % 60 ? String(m % 60).padStart(2, '0') : '') : m + 'p')
  const dayName = (iso) => { const n = (new Date(iso + 'T00:00:00') - new Date(TODAY + 'T00:00:00')) / 864e5; return n === 0 ? 'hôm nay' : n === 1 ? 'mai' : n === -1 ? 'hôm qua' : WD[dow(iso)] + ' ' + dnum(iso) + '/' + mnum(iso) }
  const lab = (id) => D.labels.find((l) => l.id === id) || { name: 'Chưa có nhãn', color: '#b9b3c6' }
  const byId = (id) => D.tasks.find((t) => t.id === id)
  let seq = 0
  const add = (title, labelId, duration, date, start, extra = {}) => { const t = Object.assign({ id: 'c' + ++seq, title, labelId, duration, status: 'scheduled', date, start, createdAt: addDays(TODAY, -5) }, extra); D.tasks.push(t); return t }

  // làm đầy tuần này và tuần sau để có lịch mà xem (dữ liệu chung chỉ có hôm nay)
  if (KEY !== 'trong') {
    const W0 = monday(TODAY), W1 = addDays(W0, 7)
    for (const w of [W0, W1]) for (const k of [0, 2, 4]) { // chạy bộ lặp T2, T4, T6
      const d = addDays(w, k); add('Chạy bộ 30 phút', 'sk', 30, d, 390, { repeatSeriesId: 'r1', repeatLabel: 'T2, T4, T6 lúc 6:30', ...(d < TODAY ? { status: 'done', doneAt: d } : {}) })
    }
    for (const w of [W0, W1]) { const d = addDays(w, 1); add('Họp nhóm đồ án', 'doan', 60, d, 1140, { repeatSeriesId: 'r2', repeatLabel: 'Thứ ba hằng tuần, 19:00', ...(d < TODAY ? { status: 'done', doneAt: d } : {}) }) }
    const past = [[0, 'Học từ vựng TOEIC', 'hoc', 30, 1260], [0, 'Ca làm thêm ở quán', 'viec', 180, 1020], [1, 'Ôn chương 3 Giải tích', 'hoc', 90, 540], [2, 'Viết phần mở đầu đồ án', 'doan', 120, 840], [2, 'Ca làm thêm ở quán', 'viec', 180, 1020],
      [3, 'Luyện đọc đề 3', 'hoc', 60, 480], [3, 'Gọi điện về nhà', 'canhan', 30, 1230], [4, 'Ca làm thêm ở quán', 'viec', 180, 1020], [4, 'Nộp bài tập nhóm', 'hoc', 45, 600], [5, 'Dọn phòng', 'canhan', 45, 540], [5, 'Đọc tài liệu đồ án', 'doan', 90, 840]]
    for (const [k, ti, l, du, st] of past) add(ti, l, du, addDays(W0, k), st, { status: 'done', doneAt: addDays(W0, k) })
    const s5 = D.tasks.find((t) => t.title === 'Đọc tài liệu đồ án'); if (s5) { s5.status = 'scheduled'; delete s5.doneAt } // lỡ hôm qua
    const next = [[0, 'Ca làm thêm ở quán', 'viec', 180, 1020], [0, 'Luyện nghe đề 5', 'hoc', 45, 540], [1, 'Gặp thầy hướng dẫn', 'doan', 45, 600], [2, 'Ca làm thêm ở quán', 'viec', 180, 1020],
      [3, 'Thi thử TOEIC', 'hoc', 120, 480], [4, 'Ca làm thêm ở quán', 'viec', 180, 1020], [5, 'Cà phê với Mai', 'canhan', 90, 900]]
    for (const [k, ti, l, du, st] of next) add(ti, l, du, addDays(W1, k), st)
  }
  if (KEY === 'qua-tai') { // hôm nay quá sức
    add('Ca làm thêm ở quán', 'viec', 180, TODAY, 1140)
    add('Viết báo cáo thực tập', 'viec', 120, TODAY, 660)
    add('Sửa slide theo góp ý', 'doan', 60, TODAY, 750)
  }
  if (KEY === 'qua-han') for (const t of D.tasks) if (t.date === TODAY && t.start === 840) { t.status = 'scheduled'; delete t.doneAt }

  const mobile = matchMedia('(max-width:840px)')
  const S = {
    view: P.get('xem') || (mobile.matches ? 'd' : 'w'), day: TODAY, sel: null,
    early: false, late: false, last: null, lastSnap: null, drag: null, moved: 0,
  }

  /* ---------- truy vấn ---------- */
  const onDay = (d) => D.tasks.filter((t) => t.date === d && t.start != null && (t.status === 'scheduled' || t.status === 'done'))
  const tray = () => D.tasks.filter((t) => t.status === 'inbox' || (t.status === 'scheduled' && t.start == null))
  const end = (t) => t.start + t.duration
  const overlap = (a, b) => a.start < end(b) && b.start < end(a)
  const clashesOf = (t, list = onDay(t.date)) => list.filter((x) => x.id !== t.id && x.status !== 'done' && t.status !== 'done' && overlap(t, x))
  const live = (t) => t.date === TODAY && t.status !== 'done' && t.start <= NOW && NOW < end(t)
  const missed = (t) => t.status === 'scheduled' && t.start != null && (t.date < TODAY || (t.date === TODAY && end(t) <= NOW))
  const load = (d) => onDay(d).filter((t) => !missed(t) || t.date >= TODAY).reduce((s, t) => s + t.duration, 0)
  // khung trống: từ 8:00 (hoặc bây giờ) đến 22:00, đủ 30 phút
  function freeOn(d, from = WORK_FROM, to = WORK_TO, min = 30) {
    if (d < TODAY) return []
    const start = d === TODAY ? Math.max(from, Math.ceil((NOW + 1) / 15) * 15) : from
    const busy = onDay(d).filter((t) => t.status !== 'done' || d === TODAY).map((t) => [t.start, end(t)]).sort((a, b) => a[0] - b[0])
    const out = []; let cur = start
    for (const [a, b] of busy) { if (a - cur >= min && a > cur) out.push([cur, Math.min(a, to)]); cur = Math.max(cur, b) }
    if (to - cur >= min) out.push([cur, to])
    return out.filter(([a, b]) => b - a >= min && a < to)
  }
  const nextFree = (d, need, after = 0) => { for (const [a, b] of freeOn(d)) { const s = Math.max(a, after); if (b - s >= need) return s } return null }
  // dùng chung quy tắc với Hôm nay: đang diễn ra trước, sau đó việc sớm nhất chưa bắt đầu
  function nowNext() {
    const list = onDay(TODAY).filter((t) => t.status !== 'done').sort((a, b) => a.start - b.start)
    return { cur: list.filter(live), next: list.find((t) => t.start > NOW) }
  }

  /* ---------- thay đổi và hoàn tác bền ---------- */
  const snap = () => JSON.stringify(D.tasks)
  function change(msg, fn, opts = {}) {
    const before = snap()
    fn()
    S.last = { msg, warn: opts.warn || '', fixId: opts.fixId || null }; S.lastSnap = before
    render()
    if (opts.focus) requestAnimationFrame(() => document.querySelector('.ev[data-id="' + opts.focus + '"]')?.focus())
  }
  function undoLast() { if (!S.lastSnap) return; D.tasks = JSON.parse(S.lastSnap); S.last = { msg: 'Đã hoàn tác', warn: '' }; S.lastSnap = null; render() }
  const prevDraw = draw
  draw = function () { prevDraw(); if ($('cal')?.dataset.ready) render() }

  /* ---------- khung trang ---------- */
  function shell() {
    const c = $('cal')
    c.innerHTML = '<header class=calHead>' +
      '<div class=headL><h1>Lịch</h1><p id=range></p></div>' +
      '<div class=calTools><div class=navPills><button class="pill ico" id=prevBtn aria-label="Trước">' + icon('prev') + '</button><button class=pill id=todayBtn>Hôm nay</button><button class="pill ico" id=nextBtn aria-label="Sau">' + icon('next') + '</button></div>' +
      '<div class=seg id=viewSeg role=group aria-label="Cách xem"></div><button class="pill trayTog" id=trayBtn aria-expanded=false>' + icon('tray') + '<span></span></button><button class="pill ico" id=thBtn aria-label="Thử tình huống khác" title="Thử tình huống khác">' + icon('more') + '</button></div></header>' +
      '<p id=nowText></p><div id=strip7></div>' +
      '<div class=calBody><div id=grid></div><div id=rail role=complementary aria-label="Chưa xếp giờ"></div></div><div id=status aria-live=polite></div>'
    c.dataset.ready = '1'
    $('prevBtn').onclick = () => step(-1); $('nextBtn').onclick = () => step(1)
    $('todayBtn').onclick = () => { S.day = TODAY; render(); scrollNow() }
    $('thBtn').onclick = scenarios
    $('trayBtn').onclick = () => { if (mobile.matches) return traySheet(); S.tray = !S.tray; render() }
    c.addEventListener('click', onClick)
    c.addEventListener('keydown', onKey)
    c.addEventListener('pointerdown', dragStart)
    // "Thêm việc" ở thanh bên và nút Thêm: đặt vào giờ trống kế tiếp
    const addHere = () => quickAdd(TODAY, nextFree(TODAY, 30) ?? 1200)
    document.querySelector('aside .cta')?.setAttribute('onclick', ''); document.querySelector('aside .cta')?.addEventListener('click', addHere)
    const plus = document.querySelector('nav.mobile .cta'); if (plus) { plus.removeAttribute('onclick'); plus.onclick = addHere }
  }
  function step(n) {
    const v = S.view
    if (v === 'm') { const d = new Date(S.day + 'T00:00:00'); d.setMonth(d.getMonth() + n, 1); S.day = ymd(d) }
    else S.day = addDays(S.day, n * (v === 'w' ? 7 : v === '3' ? 3 : 1))
    render()
  }
  const days = () => S.view === 'w' ? [...Array(7)].map((_, i) => addDays(S.day, i - 1)) : S.view === '3' ? [0, 1, 2].map((i) => addDays(S.day, i)) : [S.day]

  /* ---------- vẽ ---------- */
  function render() {
    const small = mobile.matches
    if (small && S.view === 'w') S.view = '3'
    if (!small && S.view === '3') S.view = 'w'
    const views = small ? [['d', 'Ngày'], ['3', '3 ngày'], ['m', 'Tháng']] : [['d', 'Ngày'], ['w', '7 ngày'], ['m', 'Tháng']]
    $('viewSeg').innerHTML = views.map(([k, n]) => '<button data-view="' + k + '" aria-pressed="' + (S.view === k) + '">' + n + '</button>').join('')
    $('viewSeg').querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => { S.view = b.dataset.view; render(); if (S.view !== 'm') scrollNow() }))
    const ds = days()
    $('range').textContent = S.view === 'm' ? 'Tháng ' + mnum(S.day) + ', ' + S.day.slice(0, 4) :
      ds.length === 1 ? WDL[dow(ds[0])] + ', ' + dnum(ds[0]) + ' tháng ' + mnum(ds[0]) + (ds[0] === TODAY ? ' · hôm nay' : '') :
      dnum(ds[0]) + (mnum(ds[0]) !== mnum(ds.at(-1)) ? '/' + mnum(ds[0]) : '') + ' – ' + dnum(ds.at(-1)) + ' tháng ' + mnum(ds.at(-1))
    document.body.dataset.calView = S.view
    status(); strip7(); rail()
    $('trayBtn').querySelector('span').innerHTML = (mobile.matches ? '' : 'Chưa xếp giờ ') + '<b>' + tray().length + '</b>'
    $('trayBtn').setAttribute('aria-expanded', !!S.tray); $('trayBtn').setAttribute('aria-label', 'Chưa xếp giờ, ' + tray().length + ' việc')
    document.querySelector('.calBody').classList.toggle('withTray', !!S.tray && !mobile.matches)
    if (S.view === 'm') month(); else grid(ds)
  }

  /* dòng trạng thái: đang diễn ra / tiếp theo, việc bị lỡ, hoàn tác bền */
  function status() {
    const { cur, next } = nowNext(), miss = D.tasks.filter((t) => missed(t) && t.date >= addDays(TODAY, -1))
    const bits = []
    if (cur.length > 1) bits.push('<button class="nt live clash" data-open="' + cur[0].id + '"><i></i>Đang làm <b>' + esc(cur[0].title) + '</b><span class=cw>trùng giờ với</span><b>' + esc(cur[1].title) + '</b></button>')
    else if (cur.length) bits.push('<button class="nt live" data-open="' + cur[0].id + '"><i></i>Đang làm <b>' + esc(cur[0].title) + '</b><em>còn ' + dur(end(cur[0]) - NOW) + '</em></button>')
    if (next) bits.push('<button class="nt next" data-open="' + next.id + '">Tiếp theo <b>' + fmt(next.start) + ' ' + esc(next.title) + '</b></button>')
    if (miss.length) bits.push('<button class="nt miss" data-act=rescue aria-label="' + miss.length + ' việc bị lỡ, dời vào giờ trống">' + miss.length + ' việc bị lỡ<u> · Dời vào giờ trống</u></button>')
    $('nowText').innerHTML = bits.join('<span class=sep aria-hidden=true></span>')
    const L = S.last
    $('status').innerHTML = L ? '<div class="undoBar' + (L.warn ? ' warn' : '') + '" role=status><span>' + (L.warn ? icon('alert') : icon('check')) + '<span class=um>' + esc(L.msg) + (L.warn ? '<br><b>' + esc(L.warn) + '</b>' : '') + '</span></span>' +
      (L.fixId ? '<button class=pill data-act=push data-id="' + L.fixId + '">Đẩy việc sau</button>' : '') +
      (S.lastSnap ? '<button class=pill data-act=undo>' + icon('undo') + 'Hoàn tác</button>' : '') + '<button class="pill ico" data-act=dismiss aria-label="Ẩn">' + icon('x') + '</button></div>' : ''
  }

  /* mobile: dải 7 ngày để chọn */
  function strip7() {
    if (!mobile.matches || S.view === 'm') { $('strip7').innerHTML = ''; return }
    const w = monday(S.day)
    $('strip7').innerHTML = [...Array(7)].map((_, i) => {
      const d = addDays(w, i), n = onDay(d).length, over = load(d) > CAP
      return '<button data-day="' + d + '" aria-pressed="' + (days().includes(d)) + '" class="' + (d === TODAY ? 'isToday' : '') + '"><small>' + WD[dow(d)] + '</small><b>' + dnum(d) + '</b><i class="' + (over ? 'over' : '') + '">' + '•'.repeat(Math.min(n, 3)) + '</i></button>'
    }).join('')
  }

  /* lưới giờ */
  const ppm = () => (mobile.matches ? (S.view === '3' ? 1.15 : 1.3) : S.view === 'd' ? 1.4 : 1.25)
  const range = () => [S.early ? 0 : DAY_START, S.late ? 1440 : DAY_END]
  function lanes(list) { // việc chồng nhau chia làn
    const out = new Map(), sorted = list.slice().sort((a, b) => a.start - b.start || b.duration - a.duration)
    let group = [], gEnd = -1
    const flush = () => { const cols = []; for (const t of group) { let i = cols.findIndex((e) => e <= t.start); if (i < 0) { i = cols.length; cols.push(0) } cols[i] = end(t); out.set(t.id, [i, 0]) } for (const t of group) out.get(t.id)[1] = cols.length; group = [] }
    for (const t of sorted) { if (t.start >= gEnd && group.length) flush(); group.push(t); gEnd = Math.max(gEnd, end(t)) }
    if (group.length) flush()
    return out
  }
  function grid(ds) {
    const [a, b] = range(), k = ppm(), H = (b - a) * k
    const hours = []; for (let h = Math.ceil(a / 60); h < b / 60; h++) hours.push(h)
    const early = onDay(ds[0]).length && ds.some((d) => onDay(d).some((t) => t.start < DAY_START)), late = ds.some((d) => onDay(d).some((t) => end(t) > DAY_END))
    let h = '<div class=gHead><div class=gutter></div>' + ds.map((d) => {
      const L = load(d), over = L > CAP, pct = Math.min(100, (L / CAP) * 100)
      return '<div title="Đã xếp ' + dur(L) + ' / ' + dur(CAP) + '" class="dHead' + (d === TODAY ? ' isToday' : '') + (d < TODAY ? ' past' : '') + '"><button class=dName data-goday="' + d + '"><small>' + WD[dow(d)] + '</small><b>' + dnum(d) + '</b></button>' +
        (over ? '<button class=overTag data-load="' + d + '" aria-label="Đã xếp ' + dur(L) + ', quá sức chứa ' + dur(CAP) + '. Nhẹ bớt">Quá sức · ' + hshort(L) + '</button>' : '') +
        '</div>'
    }).join('') + '</div>'
    h += '<div class=gScroll>'
    h += '<button class="fold top" data-fold=early aria-expanded="' + S.early + '">' + icon(S.early ? 'up' : 'down') + (S.early ? 'Gập 0:00–6:00' : '0:00–6:00' + (early ? ' · có việc' : '') + ' · mở') + '</button>'
    h += '<div class=gBody style="height:' + H + 'px"><div class=gutter>' + hours.map((x) => '<span' + (ds.includes(TODAY) && Math.abs(x * 60 - NOW) < 20 ? ' class=hide' : '') + ' style="top:' + ((x * 60 - a) * k) + 'px">' + x + ':00</span>').join('') + (ds.includes(TODAY) && NOW >= a && NOW <= b ? '<b class=nowTag style="top:' + ((NOW - a) * k) + 'px">' + fmt(NOW) + '</b>' : '') + '</div>'
    for (const d of ds) {
      const list = onDay(d).filter((t) => end(t) > a && t.start < b), L = lanes(list)
      h += '<div class="col' + (d === TODAY ? ' isToday' : '') + (d < TODAY ? ' past' : '') + '" data-day="' + d + '" style="--hour:' + 60 * k + 'px;--off:' + ((Math.ceil(a / 60) * 60 - a) * k) + 'px">'
      // khung trống: mặt nước lặng
      for (const [s, e] of freeOn(d)) {
        if (s < a || e > b) continue
        const fit = tray().filter((t) => t.duration <= e - s).length
        h += '<button class=free data-free="' + d + '|' + s + '|' + e + '" style="top:' + ((s - a) * k + 2) + 'px;height:' + ((e - s) * k - 4) + 'px" aria-label="Trống ' + fmt(s) + '–' + fmt(e) + ', ' + fit + ' việc vừa"><span>' + icon('wave') + (S.view === 'd' ? 'Trống ' + hshort(e - s) + (fit ? ' · ' + fit + ' việc vừa' : '') : '+ ' + hshort(e - s)) + '</span></button>'
      }
      for (const t of list) {
        const [i, n] = L.get(t.id), top = (Math.max(t.start, a) - a) * k, ht = Math.max(22, (Math.min(end(t), b) - Math.max(t.start, a)) * k - 3)
        const cl = clashesOf(t).length > 0, ms = missed(t), lv = live(t)
        const cls = 'ev' + (t.status === 'done' ? ' done' : '') + (cl ? ' clash' : '') + (ms ? ' missed' : '') + (lv ? ' live' : '') + (t.repeatSeriesId ? ' rep' : '') + (S.sel === t.id ? ' sel' : '') + (ht < 40 ? ' short' : '') + (n > 1 ? ' lane' : '')
        h += '<div class="' + cls + '" tabindex=0 role=button data-id="' + t.id + '" aria-label="' + esc(t.title) + ', ' + fmt(t.start) + ' đến ' + fmt(end(t)) + (cl ? ', trùng giờ' : '') + (ms ? ', bị lỡ' : '') + '. Mũi tên để dời, Enter để mở" ' +
          'style="--c:' + lab(t.labelId).color + ';top:' + top + 'px;height:' + ht + 'px;left:calc(' + (i / n) * 100 + '% + 3px);width:calc(' + 100 / n + '% - 6px)">' +
          '<b>' + (t.status === 'done' ? icon('check') : '') + esc(t.title) + '</b><small>' + fmt(t.start) + '–' + fmt(end(t)) + (t.repeatSeriesId ? icon('repeat') : '') + '</small>' +
          (cl ? '<em class=flag>Trùng giờ</em>' : ms ? '<em class="flag miss">Bị lỡ</em>' : '') + '</div>'
      }
      if (d === TODAY && NOW >= a && NOW <= b) h += '<div class=nowLine style="top:' + ((NOW - a) * k) + 'px"><i></i></div>'
      h += '</div>'
    }
    h += '</div><button class="fold bottom" data-fold=late aria-expanded="' + S.late + '">' + icon(S.late ? 'down' : 'up') + (S.late ? 'Gập 23:00–24:00' : '23:00–24:00' + (late ? ' · có việc' : '') + ' · mở') + '</button></div>'
    const keep = document.querySelector('.gScroll')?.scrollTop
    $('grid').className = 'g' + S.view + ' n' + ds.length
    $('grid').innerHTML = h
    if (keep != null) document.querySelector('.gScroll').scrollTop = keep
  }

  /* tháng: mỗi ô một cây nhỏ, lớn theo việc đã xong */
  function plant(done, total) {
    if (!total) return ''
    const n = Math.min(4, done), bloom = done && done >= total, top = 21 - n * 3.6
    let leaves = ''
    for (let i = 0; i < n; i++) { const y = 20 - i * 3.6; leaves += i % 2 ? '<path d="M12 ' + y + 'c-3 -1 -5 -3 -6 -5c3 0 5 2 6 5Z"/>' : '<path d="M12 ' + y + 'c3 -1 5 -3 6 -5c-3 0 -5 2 -6 5Z"/>' }
    return '<svg class="plant' + (bloom ? ' bloom' : '') + '" viewBox="0 0 24 24" aria-hidden=true><path class=stem d="M12 23V' + top + '"/>' + leaves + (bloom ? '<circle cx=12 cy="' + (top - 1) + '" r=2.6 />' : '') + '</svg>'
  }
  function month() {
    const first = S.day.slice(0, 8) + '01', start = monday(first), m = mnum(first)
    let h = '<div class=mHead>' + ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((x) => '<span>' + x + '</span>').join('') + '</div><div class=mGrid>'
    for (let i = 0; i < 42; i++) {
      const d = addDays(start, i); if (i === 35 && mnum(d) !== m) break
      const list = onDay(d).sort((a, b) => a.start - b.start), done = list.filter((t) => t.status === 'done').length, L = load(d)
      h += '<button class="mCell' + (mnum(d) !== m ? ' out' : '') + (d === TODAY ? ' isToday' : '') + (L > CAP ? ' over' : '') + '" data-goday="' + d + '" aria-label="' + dnum(d) + ' tháng ' + mnum(d) + ', ' + list.length + ' việc' + (L > CAP ? ', quá sức' : '') + '">' +
        '<span class=mNum>' + dnum(d) + '</span>' + plant(done, list.length) +
        '<span class=mList>' + list.slice(0, mobile.matches ? 0 : 3).map((t) => '<i style="--c:' + lab(t.labelId).color + '" class="' + (t.status === 'done' ? 'done' : missed(t) ? 'miss' : '') + '">' + fmt(t.start) + ' ' + esc(t.title) + '</i>').join('') +
        (list.length > (mobile.matches ? 0 : 3) ? '<i class=more>' + (mobile.matches ? list.length + ' việc' : '+' + (list.length - 3) + ' việc') + '</i>' : '') + '</span>' +
        (L ? '<span class=mLoad style="--p:' + Math.min(100, (L / CAP) * 100).toFixed(0) + '%"></span>' : '') + '</button>'
    }
    $('grid').className = 'gm'
    $('grid').innerHTML = h + '</div><p class=mNote>Cây lớn dần theo số việc đã xong trong ngày. Vạch dưới mỗi ô là mực nước so với sức chứa 8 giờ.</p>'
  }

  /* cột phải: chưa xếp giờ */
  function rail() {
    const list = tray()
    $('rail').innerHTML = '<section class=card><h2>Chưa xếp giờ <small>' + list.length + '</small></h2><p class=quiet>Kéo vào khung trống, hoặc bấm Xếp để Nhịp gợi ý giờ.</p>' +
      (list.length ? '<ul class=trayList>' + list.map(trayItem).join('') + '</ul>' : '<p class=emptyTray>Mọi việc đã có giờ. Mặt hồ phẳng lặng.</p>') + '</section>'
  }
  const trayItem = (t) => '<li class=ti data-tray="' + t.id + '" style="--c:' + lab(t.labelId).color + '"><span class=tiBody><b>' + esc(t.title) + '</b><small>' + dur(t.duration) + (t.due ? ' · hạn ' + dayName(t.due) : '') + (t.urgent ? ' · gấp' : '') + '</small></span><button class=pill data-place="' + t.id + '">Xếp</button></li>'

  /* ---------- bấm ---------- */
  function onClick(e) {
    const el = e.target
    const ev = el.closest('.ev'); if (ev && !S.moved) { S.sel = ev.dataset.id; return detail(byId(ev.dataset.id)) }
    const f = el.closest('[data-free]'); if (f) { const [d, s, x] = f.dataset.free.split('|'); return freeSheet(d, +s, +x) }
    const g = el.closest('[data-goday]'); if (g) { S.day = g.dataset.goday; if (S.view !== 'd' || mobile.matches && S.view === 'm') S.view = 'd'; render(); return scrollNow() }
    const day = el.closest('#strip7 [data-day]'); if (day) { S.day = day.dataset.day; return render() }
    const fo = el.closest('[data-fold]'); if (fo) { S[fo.dataset.fold] = !S[fo.dataset.fold]; return render() }
    const ld = el.closest('[data-load]'); if (ld) return lighten(ld.dataset.load)
    const pl = el.closest('[data-place]'); if (pl) return placeSheet(byId(pl.dataset.place))
    const op = el.closest('[data-open]'); if (op) return detail(byId(op.dataset.open))
    const a = el.closest('[data-act]'); if (!a) return
    if (a.dataset.act === 'undo') undoLast()
    if (a.dataset.act === 'dismiss') { S.last = null; render() }
    if (a.dataset.act === 'rescue') rescue()
    if (a.dataset.act === 'push') pushDown(byId(a.dataset.id))
  }

  /* ---------- dời bằng phím ---------- */
  function onKey(e) {
    const ev = e.target.closest?.('.ev'); if (!ev) return
    const t = byId(ev.dataset.id)
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); return detail(t) }
    const map = { ArrowUp: [0, -15], ArrowDown: [0, 15], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }
    const m = map[e.key]; if (!m) return
    e.preventDefault()
    const date = addDays(t.date, m[0]), start = Math.max(0, Math.min(1440 - t.duration, t.start + m[1]))
    S.sel = t.id
    moveTo(t, date, start, { focus: t.id, quiet: true })
  }

  /* dời một việc, kèm hỏi phạm vi khi là việc lặp, kèm báo trùng */
  function moveTo(t, date, start, o = {}) {
    if (t.repeatSeriesId && !o.scope) return scopeAsk(t, 'Dời sang ' + dayName(date) + ' ' + fmt(start), (scope) => moveTo(t, date, start, { ...o, scope }))
    const probe = { ...t, date, start }
    const hit = clashesOf(probe, onDay(date))
    const msg = 'Đã dời “' + t.title + '” sang ' + dayName(date) + ' ' + fmt(start)
    change(msg, () => {
      const shift = (new Date(date + 'T00:00:00') - new Date(t.date + 'T00:00:00')) / 864e5, dm = start - t.start
      const targets = o.scope === 'sau' ? D.tasks.filter((x) => x.repeatSeriesId === t.repeatSeriesId && x.date >= t.date && x.status !== 'done') : [t]
      for (const x of targets) { x.date = addDays(x.date, shift); x.start = x.start + dm; if (x.status === 'inbox') x.status = 'scheduled' }
    }, { warn: hit.length ? 'Đang trùng với “' + hit[0].title + '”' : '', fixId: hit.length ? t.id : null, focus: o.focus })
  }
  function pushDown(t) { // đẩy các việc chồng phía sau xuống cho hết trùng
    change('Đã đẩy việc phía sau xuống', () => {
      const list = onDay(t.date).filter((x) => x.status !== 'done').sort((a, b) => a.start - b.start)
      let cur = end(t)
      for (const x of list) if (x.id !== t.id && x.start >= t.start - 1 && x.start < cur) { x.start = Math.ceil(cur / 15) * 15; cur = end(x) } else if (x.id !== t.id && x.start >= cur) cur = Math.max(cur, end(x))
      for (const x of list) if (x.id !== t.id && x.start < t.start && end(x) > t.start) { /* việc trước đè vào: giữ nguyên, người dùng tự chọn */ }
    })
  }

  /* ---------- kéo thả, báo trùng ngay khi đang kéo ---------- */
  function dragStart(e) {
    const ev = e.target.closest('.ev:not(.done)'), ti = e.target.closest('.ti')
    if ((!ev && !ti) || e.button > 0 || e.target.closest('button')) return
    const t = byId((ev || ti).dataset.id || ti.dataset.tray), src = ev || ti
    const touch = e.pointerType !== 'mouse'
    const r = src.getBoundingClientRect(), grab = ev ? (e.clientY - r.top) / ppm() : 0
    const st = { t, src, x0: e.clientX, y0: e.clientY, grab, on: false, timer: null, id: e.pointerId }
    S.moved = 0
    if (touch) st.timer = setTimeout(() => { st.on = true; navigator.vibrate?.(10); begin(st) }, 280)
    const move = (m) => {
      if (m.pointerId !== st.id) return
      const dx = m.clientX - st.x0, dy = m.clientY - st.y0
      if (!st.on) { if (touch) { if (Math.hypot(dx, dy) > 8) { clearTimeout(st.timer); cleanup() } return } if (Math.hypot(dx, dy) < 5) return; st.on = true; begin(st) }
      m.preventDefault(); S.moved = 1; track(st, m.clientX, m.clientY)
    }
    const up = (u) => { if (u.pointerId !== st.id) return; clearTimeout(st.timer); cleanup(); if (st.on) drop(st); setTimeout(() => (S.moved = 0), 0) }
    const cleanup = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up) }
    addEventListener('pointermove', move, { passive: false }); addEventListener('pointerup', up); addEventListener('pointercancel', up)
  }
  function begin(st) {
    st.src.classList.add('lifting'); document.body.classList.add('calDragging')
    st.ghost = document.createElement('div'); st.ghost.className = 'ghost'; st.ghost.style.setProperty('--c', lab(st.t.labelId).color)
    document.body.append(st.ghost)
  }
  function track(st, x, y) {
    const k = ppm(), [a] = range()
    const col = document.elementsFromPoint(x, y).find((n) => n.classList?.contains('col'))
    st.target = null
    if (!col) { st.ghost.className = 'ghost off'; st.ghost.style.cssText += ';left:' + (x + 12) + 'px;top:' + (y + 12) + 'px;height:auto;width:auto'; st.ghost.innerHTML = '<b>' + esc(st.t.title) + '</b><small>Thả vào lưới để đặt giờ</small>'; return }
    const r = col.getBoundingClientRect()
    let start = Math.round((a + (y - r.top) / k - st.grab) / 15) * 15
    start = Math.max(0, Math.min(1440 - st.t.duration, start))
    const date = col.dataset.day, probe = { ...st.t, date, start, status: 'scheduled' }, hit = clashesOf(probe, onDay(date))
    st.target = { date, start, hit }
    st.ghost.className = 'ghost' + (hit.length ? ' clash' : '')
    st.ghost.style.left = r.left + 3 + 'px'; st.ghost.style.width = r.width - 6 + 'px'
    st.ghost.style.top = r.top + (start - a) * k + 'px'; st.ghost.style.height = st.t.duration * k - 3 + 'px'
    st.ghost.innerHTML = '<b>' + fmt(start) + '–' + fmt(start + st.t.duration) + '</b>' + (st.t.duration * k > 44 ? '<small>' + esc(st.t.title) + '</small>' : '') +
      '<span class=ghostTip>' + (hit.length ? icon('alert') + 'Đè lên “' + esc(hit[0].title) + '”' : icon('check') + 'Giờ này trống') + '</span>'
  }
  function drop(st) {
    st.src.classList.remove('lifting'); document.body.classList.remove('calDragging'); st.ghost?.remove()
    const g = st.target; if (!g) return
    if (g.date === st.t.date && g.start === st.t.start) return
    if (g.hit.length && !st.t.repeatSeriesId) return clashAsk(st.t, g)
    moveTo(st.t, g.date, g.start)
  }
  function clashAsk(t, g) {
    const h = g.hit[0]
    show('Trùng giờ', '<p class=lead>“' + esc(t.title) + '” lúc ' + fmt(g.start) + '–' + fmt(g.start + t.duration) + ' sẽ đè lên <b>“' + esc(h.title) + '”</b> (' + fmt(h.start) + '–' + fmt(end(h)) + ').</p>' +
      '<div class=choiceList><button class=choice data-c=push>' + icon('down') + '<span><b>Đẩy việc sau xuống</b><small>“' + esc(h.title) + '” bắt đầu lúc ' + fmt(g.start + t.duration) + '</small></span></button>' +
      '<button class=choice data-c=both>' + icon('move') + '<span><b>Giữ cả hai</b><small>Hai việc cùng giờ, chọn việc làm trước sau</small></span></button>' +
      '<button class=choice data-c=free>' + icon('wave') + '<span><b>Đặt vào giờ trống gần nhất</b><small>' + (nextFree(g.date, t.duration, g.start) != null ? fmt(nextFree(g.date, t.duration, g.start)) : 'Không còn chỗ trong ngày') + '</small></span></button></div>' +
      '<div class=sheetFoot><button class=glass data-c=cancel>Hủy, để như cũ</button></div>')
    const C = $('content')
    C.querySelector('[data-c=push]').onclick = () => { closePanel(); moveTo(t, g.date, g.start); pushDown(byId(t.id)); S.last.msg = 'Đã dời “' + t.title + '” và đẩy việc sau xuống' ; render() }
    C.querySelector('[data-c=both]').onclick = () => { closePanel(); moveTo(t, g.date, g.start) }
    C.querySelector('[data-c=free]').onclick = () => { closePanel(); const s = nextFree(g.date, t.duration, g.start); if (s != null) moveTo(t, g.date, s) }
    C.querySelector('[data-c=cancel]').onclick = closePanel
  }

  /* ---------- việc lặp: hỏi phạm vi ---------- */
  function scopeAsk(t, what, go) {
    show('Việc lặp lại', '<p class=lead><b>' + esc(t.title) + '</b> lặp ' + esc(t.repeatLabel || '') + '. ' + esc(what) + ' cho:</p>' +
      '<div class=choiceList><button class=choice data-s=mot>' + icon('cal') + '<span><b>Chỉ buổi này</b><small>' + WDL[dow(t.date)] + ' ' + dnum(t.date) + '/' + mnum(t.date) + '</small></span></button>' +
      '<button class=choice data-s=sau>' + icon('repeat') + '<span><b>Từ buổi này trở đi</b><small>Các buổi sau đổi theo</small></span></button></div>' +
      '<div class=sheetFoot><button class=glass data-s=no>Hủy</button></div>')
    $('content').querySelectorAll('[data-s]').forEach((b) => (b.onclick = () => { closePanel(); if (b.dataset.s !== 'no') go(b.dataset.s) }))
  }

  /* ---------- chi tiết việc ---------- */
  function detail(t) {
    if (!t) return
    S.sel = t.id
    const hit = clashesOf(t), L = lab(t.labelId)
    show(t.status === 'done' ? 'Đã xong' : missed(t) ? 'Việc bị lỡ' : live(t) ? 'Đang diễn ra' : 'Việc', '<div class=dTop style="--c:' + L.color + '"><h3>' + esc(t.title) + '</h3><p>' + WDL[dow(t.date)] + ', ' + dnum(t.date) + '/' + mnum(t.date) + ' · ' + fmt(t.start) + '–' + fmt(end(t)) + ' · ' + dur(t.duration) + '</p>' +
      '<p class=dMeta><span class=lab style="--c:' + L.color + '">' + esc(L.name) + '</span>' + (t.repeatSeriesId ? '<span>' + icon('repeat') + esc(t.repeatLabel) + '</span>' : '') + (t.due ? '<span>Hạn ' + dayName(t.due) + '</span>' : '') + '</p>' +
      (hit.length ? '<p class=dWarn>' + icon('alert') + 'Trùng với “' + esc(hit[0].title) + '” ' + fmt(hit[0].start) + '–' + fmt(end(hit[0])) + '</p>' : '') + (t.note ? '<p class=quiet>' + esc(t.note) + '</p>' : '') + '</div>' +
      '<div class=dActs>' +
      (t.status !== 'done' ? '<button class=cta data-d=focus>' + icon('play') + 'Tập trung</button>' : '') +
      (missed(t) ? '<button class=cta data-d=rescue>' + icon('wave') + 'Dời vào giờ trống</button>' : '') +
      '<button class=glass data-d=move>' + icon('move') + 'Dời…</button>' +
      '<button class=glass data-d=done>' + icon('check') + (t.status === 'done' ? 'Mở lại' : 'Hoàn thành') + '</button>' +
      (hit.length ? '<button class=glass data-d=push>' + icon('down') + 'Đẩy việc sau xuống</button>' : '') +
      '<button class=glass data-d=unplace>' + icon('tray') + 'Về chưa xếp giờ</button>' +
      '<button class="glass danger" data-d=del>' + icon('trash') + (t.repeatSeriesId ? 'Xóa…' : 'Xóa') + '</button></div>' +
      '<p class=kbdTip>Mẹo: chọn khối rồi dùng phím mũi tên để dời 15 phút hoặc một ngày.</p>')
    const C = $('content')
    C.querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => {
      const k = b.dataset.d
      if (k === 'move') return moveSheet(t)
      closePanel()
      if (k === 'focus') notify('Bản thử: mở Tập trung với “' + t.title + '”')
      if (k === 'rescue') { const s = nextFree(TODAY, t.duration); s != null ? moveTo(t, TODAY, s) : moveTo(t, addDays(TODAY, 1), nextFree(addDays(TODAY, 1), t.duration) ?? 540) }
      if (k === 'done') change(t.status === 'done' ? 'Đã mở lại' : 'Đã hoàn thành “' + t.title + '”', () => { if (t.status === 'done') { t.status = 'scheduled'; delete t.doneAt } else { t.status = 'done'; t.doneAt = TODAY } })
      if (k === 'push') pushDown(t)
      if (k === 'unplace') { if (t.repeatSeriesId) return notify('Việc lặp không đưa về chưa xếp giờ được. Dùng Dời hoặc Xóa buổi này.'); change('Đã đưa “' + t.title + '” về chưa xếp giờ' + (t.due ? ', vẫn giữ hạn ' + dayName(t.due) : ''), () => { t.status = 'inbox'; delete t.start; delete t.date }) }
      if (k === 'del') { const go = (scope) => change(scope === 'sau' ? 'Đã xóa các buổi từ ' + dayName(t.date) : 'Đã xóa “' + t.title + '”', () => { D.tasks = D.tasks.filter((x) => scope === 'sau' ? !(x.repeatSeriesId === t.repeatSeriesId && x.date >= t.date) : x.id !== t.id) }); t.repeatSeriesId ? scopeAsk(t, 'Xóa', go) : go('mot') }
    }))
  }

  /* dời bằng nút: không cần kéo */
  function moveSheet(t) {
    const free = freeOn(t.date).filter(([a, b]) => b - a >= t.duration).slice(0, 4).map(([a]) => a)
    const nf = nextFree(t.date < TODAY ? TODAY : t.date, t.duration, t.date === TODAY ? 0 : 0)
    const tm = addDays(t.date < TODAY ? TODAY : t.date, 1)
    show('Dời “' + t.title + '”', '<div class=moveGrid>' +
      '<button class=pill data-m="0|-15">' + icon('up') + 'Sớm 15 phút</button><button class=pill data-m="0|15">' + icon('down') + 'Muộn 15 phút</button>' +
      '<button class=pill data-m="-1|0">' + icon('prev') + 'Hôm trước</button><button class=pill data-m="1|0">' + icon('next') + 'Hôm sau</button></div>' +
      '<h4>Giờ trống</h4><div class=slotRow>' + (free.length ? free.map((s) => '<button class=slot data-at="' + t.date + '|' + s + '">' + fmt(s) + '–' + fmt(s + t.duration) + '</button>').join('') : '<p class=quiet>Ngày này không còn khoảng trống đủ ' + dur(t.duration) + '.</p>') + '</div>' +
      '<h4>Nhanh</h4><div class=choiceList>' +
      (nf != null ? '<button class=choice data-at="' + (t.date < TODAY ? TODAY : t.date) + '|' + nf + '">' + icon('wave') + '<span><b>Giờ trống kế tiếp</b><small>' + dayName(t.date < TODAY ? TODAY : t.date) + ' ' + fmt(nf) + '</small></span></button>' : '') +
      '<button class=choice data-at="' + tm + '|' + t.start + '">' + icon('sun') + '<span><b>Dời sang mai</b><small>' + dayName(tm) + ', giữ giờ ' + fmt(t.start) + '</small></span></button></div>')
    const C = $('content')
    C.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => { const [dd, mm] = b.dataset.m.split('|').map(Number); closePanel(); moveTo(t, addDays(t.date, dd), Math.max(0, t.start + mm), { focus: t.id }) }))
    C.querySelectorAll('[data-at]').forEach((b) => (b.onclick = () => { const [d, s] = b.dataset.at.split('|'); closePanel(); moveTo(t, d, +s, { focus: t.id }) }))
  }

  /* khung trống: gợi ý việc vừa khít */
  function freeSheet(d, s, e) {
    const fit = tray().filter((t) => t.duration <= e - s).sort((a, b) => (b.urgent ? 1 : 0) - (a.urgent ? 1 : 0) || (a.due || '9').localeCompare(b.due || '9') || b.duration - a.duration)
    show('Có ' + dur(e - s), '<p class=lead>' + WDL[dow(d)] + ' ' + fmt(s) + '–' + fmt(e) + '. ' + (fit.length ? fit.length + ' việc chưa xếp giờ vừa khít khoảng này.' : 'Chưa có việc nào vừa, khoảng này để nghỉ cũng tốt.') + '</p>' +
      (fit.length ? '<ul class=fitList>' + fit.slice(0, 6).map((t) => '<li><button data-fit="' + t.id + '" style="--c:' + lab(t.labelId).color + '"><span><b>' + esc(t.title) + '</b><small>' + dur(t.duration) + (t.due ? ' · hạn ' + dayName(t.due) : '') + (t.urgent ? ' · gấp' : '') + '</small></span><em>' + fmt(s) + '</em></button></li>').join('') + '</ul>' : '') +
      '<div class=sheetFoot><button class=glass data-new>' + icon('plus') + 'Việc mới vào khung này</button></div>')
    const C = $('content')
    C.querySelectorAll('[data-fit]').forEach((b) => (b.onclick = () => { const t = byId(b.dataset.fit); closePanel(); change('Đã xếp “' + t.title + '” vào ' + dayName(d) + ' ' + fmt(s), () => Object.assign(t, { status: 'scheduled', date: d, start: s }), { focus: t.id }) }))
    C.querySelector('[data-new]').onclick = () => quickAdd(d, s)
  }
  function quickAdd(d, s) {
    show('Thêm việc', '<form class=qa><input id=qaText placeholder="Ví dụ: Ôn từ vựng 30 phút" autocomplete=off aria-label="Tên việc"><button class=cta>Thêm lúc ' + fmt(s) + '</button></form><p class=quiet>' + WDL[dow(d)] + ' ' + dnum(d) + '/' + mnum(d) + '. Nhịp hiểu thời lượng trong câu, mặc định 30 phút.</p>')
    const f = $('content').querySelector('form'), inp = $('qaText'); inp.focus()
    f.onsubmit = (e) => {
      e.preventDefault(); const v = inp.value.trim(); if (!v) return
      let r = {}; try { r = NhipQuick.parseQuickAdd(v, { today: TODAY, labels: D.labels, now: NOW }) } catch {}
      closePanel()
      let t; change('Đã thêm “' + (r.title || v) + '” lúc ' + fmt(s), () => { t = add(r.title || v, r.labelId || 'canhan', r.duration || 30, d, s) }, {})
    }
  }
  /* xếp một việc từ khay */
  function placeSheet(t) {
    const opts = []
    for (let i = 0; i < 4 && opts.length < 5; i++) { const d = addDays(TODAY, i); for (const [a, b] of freeOn(d)) if (b - a >= t.duration && opts.length < 5 && load(d) + t.duration <= CAP + 60) opts.push([d, a]) }
    show('Xếp giờ', '<p class=lead><b>' + esc(t.title) + '</b> · ' + dur(t.duration) + (t.due ? ' · hạn ' + dayName(t.due) : '') + '</p><h4>Nhịp gợi ý</h4><div class=choiceList>' +
      opts.map(([d, s]) => '<button class=choice data-at="' + d + '|' + s + '">' + icon('wave') + '<span><b>' + dayName(d)[0].toUpperCase() + dayName(d).slice(1) + ' ' + fmt(s) + '–' + fmt(s + t.duration) + '</b><small>' + (load(d) + t.duration > CAP ? 'Ngày này sẽ hơi dày' : 'Còn rộng, vừa sức') + '</small></span></button>').join('') + '</div>')
    $('content').querySelectorAll('[data-at]').forEach((b) => (b.onclick = () => { const [d, s] = b.dataset.at.split('|'); closePanel(); change('Đã xếp “' + t.title + '” vào ' + dayName(d) + ' ' + fmt(+s), () => Object.assign(t, { status: 'scheduled', date: d, start: +s }), { focus: t.id }) }))
  }
  function traySheet() {
    const list = tray()
    show('Chưa xếp giờ', list.length ? '<p class=quiet>Bấm Xếp để Nhịp gợi ý giờ, hoặc giữ một việc rồi kéo vào lưới.</p><ul class=trayList>' + list.map(trayItem).join('') + '</ul>' : '<p class=emptyTray>Mọi việc đã có giờ.</p>')
    $('content').querySelectorAll('[data-place]').forEach((b) => (b.onclick = () => placeSheet(byId(b.dataset.place))))
  }

  /* việc bị lỡ: dời hết vào giờ trống */
  function rescue() {
    const miss = D.tasks.filter((t) => missed(t) && t.date >= addDays(TODAY, -1)).sort((a, b) => a.start - b.start)
    change('Đã dời ' + miss.length + ' việc bị lỡ vào giờ trống', () => {
      for (const t of miss) {
        let d = TODAY, s = nextFree(d, t.duration)
        if (s == null) { d = addDays(TODAY, 1); s = nextFree(d, t.duration) ?? 540 }
        Object.assign(t, { date: d, start: s })
      }
    })
  }

  /* Nhịp vừa đủ: mực nước vượt sức chứa thì gợi ý dời bớt */
  function lighten(d) {
    const L = load(d), list = onDay(d).filter((t) => t.status !== 'done' && !t.repeatSeriesId && !live(t) && !missed(t) && t.date >= TODAY).sort((a, b) => b.start - a.start)
    if (L <= CAP) return show('Sức chứa ' + dayName(d), '<p class=lead>Đã xếp ' + dur(L) + ' trên ' + dur(CAP) + '. Còn khoảng ' + dur(CAP - L) + ' cho việc mới, vừa sức.</p><p class=quiet>Sức chứa mặc định 8 giờ, chỉnh được trong Cài đặt.</p>')
    const pick = []; let left = L
    for (const t of list) { if (left <= CAP) break; if (t.duration <= 30) continue; pick.push(t); left -= t.duration }
    let to = addDays(d, 1); for (let i = 1; i < 7; i++) { const x = addDays(d, i); if (load(x) < load(to)) to = x }
    show('Nhẹ bớt ' + dayName(d), '<p class=lead>Đã xếp <b>' + dur(L) + '</b>, quá sức chứa ' + dur(L - CAP) + '. Dời vài việc sang <b>' + dayName(to) + '</b> (đang ' + hshort(load(to)) + ') nhé?</p>' +
      '<ul class=pickList>' + pick.map((t) => '<li><label><input type=checkbox checked data-pk="' + t.id + '"><span><b>' + esc(t.title) + '</b><small>' + fmt(t.start) + ' · ' + dur(t.duration) + '</small></span></label></li>').join('') + '</ul>' +
      '<div class=sheetFoot><button class=cta id=lightGo>Dời sang ' + dayName(to) + '</button><button class=glass onclick="closePanel()">Giữ nguyên</button></div>')
    $('lightGo').onclick = () => {
      const ids = [...$('content').querySelectorAll('[data-pk]:checked')].map((x) => x.dataset.pk)
      closePanel()
      change('Đã dời ' + ids.length + ' việc sang ' + dayName(to), () => { for (const id of ids) { const t = byId(id), s = nextFree(to, t.duration) ?? t.start; Object.assign(t, { date: to, start: s }) } })
    }
  }

  /* cuộn tới giờ hiện tại */
  function scrollNow() {
    requestAnimationFrame(() => {
      const box = document.querySelector('.gScroll'); if (!box) return
      const n = document.querySelector('.nowLine') || document.querySelector('.ev:not(.done)')
      if (!n) return
      if (box.scrollHeight > box.clientHeight + 2) box.scrollTop = Math.max(0, n.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - box.clientHeight * 0.3)
      else { const y = n.getBoundingClientRect().top - innerHeight * 0.5; if (y > 0) scrollTo({ top: scrollY + y, behavior: 'instant' }) }
    })
  }

  /* tình huống thử */
  function scenarios() {
    const list = [['binh-thuong', 'Ngày bình thường', 'Có việc đang diễn ra, việc tiếp theo, việc lặp.'], ['trung-gio', 'Trùng giờ', 'Hai việc cùng 17:30–18:15.'], ['qua-han', 'Việc bị lỡ', 'Việc chiều nay và hôm qua chưa làm.'],
      ['qua-tai', 'Quá sức', 'Hôm nay xếp hơn 9 giờ việc.'], ['trong', 'Chưa có gì', 'Người dùng mới, lịch trống.']]
    show('Thử tình huống', '<div class=pickList>' + list.map(([k, n, m]) => '<a class=setting href="?th=' + k + '"' + (k === KEY ? ' aria-current=true' : '') + '>' + icon(k === KEY ? 'check' : 'cal') + '<span><b>' + n + '</b><small>' + m + '</small></span></a>').join('') + '</div>')
  }

  if (P.get('canh') && typeof scenes !== 'undefined' && scenes[P.get('canh')]) { scene = P.get('canh'); refreshDay() }
  shell(); render(); scrollNow()
  mobile.addEventListener('change', render)
})()
