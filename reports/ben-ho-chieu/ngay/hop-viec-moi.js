/* Nhịp · Hộp việc (mockup 13/12/2026)
 * Chạy trên khung chung (khung.html + khung.js), dữ liệu mẫu chung NHIP_MAU, parser nhập nhanh thật NhipQuick.
 * Thử tình huống: ?th=binh-thuong | trong | it | day | ten-dai | qua-han
 * Phạm vi đã chốt: ghi nhiều dòng, "Mình đang có", Nhẹ nhàng, chọn nhiều, menu từng việc (ghim, nhân bản),
 * Dọn Hộp việc, Tập trung từ việc, cảnh báo Nhịp vừa đủ, tổng thời gian. Desktop có Bảng; mobile nhớ chế độ xem.
 */
;(() => {
  Object.assign(icons, {
    pin: 'M9 3h6l-1 6 4 4H6l4-4ZM12 13v8',
    copy: 'M8 8h12v12H8ZM4 16V4h12',
    trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
    flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
    clock: 'M12 7v5l3 2M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0',
    list: 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01',
    board: 'M3 4h5v16H3ZM10 4h5v10h-5ZM17 4h4v13h-4Z',
    broom: 'M15 3l-3.5 8M5 12h11l2 9H3ZM8 16v5M12.5 16v5',
    later: 'M6 3h12M6 21h12M7 3q0 6 5 9q5 3 5 9M17 3q0 6-5 9q-5 3-5 9',
    tag: 'M3 12V3h9l9 9-9 9ZM7.5 7.5h.01',
    cards: 'M5 7h14v13H5ZM8 4h8',
    cloudOff: 'M3 3l18 18M8 7.5A5 5 0 0 1 17 10h1a3.5 3.5 0 0 1 2 6.4M17 18H7a4 4 0 0 1-1.6-7.7',
    refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  })

  const P = mobileParams // mau.js xóa ?th= khỏi địa chỉ trước khi file này chạy; khung đã lưu sẵn
  const KEY = P.get('th') || 'binh-thuong'
  const D = NHIP_MAU.tinhHuong(KEY === 'sach' ? 'binh-thuong' : KEY)
  if (KEY === 'sach') { // mọi việc trong Hộp việc đã có chỗ: vài việc xong, còn lại vào Lịch
    let i = 0
    for (const t of D.tasks) if (t.status === 'inbox') { if (i < 3) { t.status = 'done'; t.doneAt = D.today } else Object.assign(t, { status: 'scheduled', date: i < 5 ? D.today : addDays0(D.today, 1), start: [0, 0, 0, 1140, 1230, 540, 600, 660][i] || 540 }); i++ }
  }
  const TODAY = D.today, NOW = D.now, DAY_END = 22 * 60
  const mobile = matchMedia('(max-width:840px)')
  const S = {
    avail: null, gentle: false, label: null, sel: new Set(), pinned: new Set(KEY === 'trong' ? [] : ['m7']),
    view: localStorage.getItem('nhip-hop-xem') || 'list', mview: localStorage.getItem('nhip-hop-xem-mobile') || 'list',
    don: null, showLater: false, lines: [], seq: 0, fresh: new Set(), flies: 0, net: P.get('mang') || 'ok', pending: 0,
  }

  function addDays0(iso, n) { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') }
  /* ---------- tiện ích ---------- */
  const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') }
  const diff = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 864e5)
  const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']
  const day = (iso) => { const n = diff(TODAY, iso); if (n === 0) return 'hôm nay'; if (n === 1) return 'mai'; if (n === -1) return 'hôm qua'; const d = new Date(iso + 'T00:00:00'); return WD[d.getDay()] + ' ' + d.getDate() + '/' + (d.getMonth() + 1) }
  const Day = (iso) => { const s = day(iso); return s[0].toUpperCase() + s.slice(1) }
  const dur = (m) => (m >= 60 ? Math.floor(m / 60) + ' giờ' + (m % 60 ? ' ' + (m % 60) + ' phút' : '') : m + ' phút')
  const durShort = (m) => (m >= 60 ? Math.floor(m / 60) + 'g' + (m % 60 ? String(m % 60).padStart(2, '0') : '') : m + 'p')
  const lab = (id) => D.labels.find((l) => l.id === id) || { name: 'Chưa có nhãn', color: '#b9b3c6' }
  const byId = (id) => D.tasks.find((t) => t.id === id)
  const inbox = () => D.tasks.filter((t) => t.status === 'inbox')
  const later = () => D.tasks.filter((t) => t.status === 'later')
  const overdue = (t) => t.due && (t.due < TODAY || (t.due === TODAY && t.dueTime != null && t.dueTime <= NOW))
  const age = (t) => diff(t.createdAt || TODAY, TODAY)
  const newId = () => 'n' + ++S.seq

  /* hôm nay: đã có bao nhiêu việc, còn chỗ trống nào */
  function todayLoad() {
    const sch = D.tasks.filter((t) => t.status === 'scheduled' && t.date === TODAY && t.start != null)
    const left = sch.filter((t) => t.start + t.duration > NOW).reduce((s, t) => s + Math.min(t.duration, t.start + t.duration - NOW), 0)
    const total = sch.reduce((s, t) => s + t.duration, 0)
    const room = Math.max(0, DAY_END - NOW - left)
    return { sch, left, total, room }
  }
  function slots(d, date = TODAY, from = NOW + 10) {
    const busy = D.tasks.filter((t) => t.status === 'scheduled' && t.date === date && t.start != null).map((t) => [t.start, t.start + t.duration])
    const out = []
    for (let s = Math.ceil(from / 15) * 15; s + d <= DAY_END && out.length < 4; s += 15) {
      if (busy.some(([a, b]) => s < b && s + d > a)) continue
      if (out.length && s - out[out.length - 1] < 60) continue
      out.push(s)
    }
    return out
  }

  /* ---------- hoàn tác: chụp lại toàn bộ việc ---------- */
  function snapshot() { return JSON.stringify(D.tasks) }
  function change(msg, fn) {
    const before = snapshot(), pins = new Set(S.pinned)
    fn()
    if (S.net !== 'ok') S.pending++
    render()
    notify(msg, () => { D.tasks = JSON.parse(before); S.pinned = pins; if (S.pending) S.pending-- })
  }
  const prevDraw = draw
  draw = function () { prevDraw(); if ($('box')?.dataset.ready) render() }

  /* ---------- lọc và nhóm ---------- */
  function filtered() {
    return inbox().filter((t) => (S.avail ? t.duration <= S.avail : true) &&
      (S.gentle ? !t.urgent && !overdue(t) && !(t.due && diff(TODAY, t.due) <= 1) && t.duration <= 30 : true) &&
      (S.label ? t.labelId === S.label : true))
  }
  function groups(list) {
    const g = { ghim: [], quaHan: [], gap: [], sapHan: [], conLai: [] }
    for (const t of list) {
      if (S.pinned.has(t.id)) g.ghim.push(t)
      else if (overdue(t)) g.quaHan.push(t)
      else if (t.urgent) g.gap.push(t)
      else if (t.due && diff(TODAY, t.due) <= 3) g.sapHan.push(t)
      else g.conLai.push(t)
    }
    g.sapHan.sort((a, b) => a.due.localeCompare(b.due))
    g.conLai.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
    return [['ghim', 'Đang ghim', g.ghim], ['quaHan', 'Đã quá hạn', g.quaHan], ['gap', 'Cần gấp', g.gap], ['sapHan', 'Sắp đến hạn', g.sapHan], ['conLai', 'Lúc nào rảnh', g.conLai]].filter((x) => x[2].length)
  }

  /* ---------- dòng việc ---------- */
  function meta(t) {
    const L = lab(t.labelId), m = ['<span class=lab style="--c:' + L.color + '">' + esc(L.name) + '</span>', '<span class=dm>' + dur(t.duration) + '</span>']
    if (overdue(t)) m.push('<span class="due bad">Quá hạn ' + day(t.due) + '</span>')
    else if (t.due) m.push('<span class=due>Hạn ' + day(t.due) + (t.dueTime != null ? ' ' + fmt(t.dueTime) : '') + '</span>')
    if (t.urgent) m.push('<span class=hot>Gấp</span>')
    if (t.date && t.status === 'inbox') m.push('<span>Làm ' + day(t.date) + '</span>')
    if (age(t) > 7) m.push('<span class=stale>đã ' + age(t) + ' ngày</span>')
    return m.join('')
  }
  /* mobile: chỉ một thông tin quan trọng nhất */
  function mini(t) {
    if (overdue(t)) return '<span class="due bad">Quá hạn</span>'
    if (t.urgent) return '<span class=hot>Gấp</span>'
    if (t.due) return '<span class=due>Hạn ' + day(t.due) + '</span>'
    if (t.date) return '<span>Làm ' + day(t.date) + '</span>'
    return ''
  }
  function row(t) {
    const on = S.sel.has(t.id), m = mini(t)
    return '<li class="row' + (on ? ' on' : '') + (S.pinned.has(t.id) ? ' pinned' : '') + (S.fresh.has(t.id) ? ' fresh' : '') + '" data-id="' + t.id + '" style="--c:' + lab(t.labelId).color + '">' +
      '<label class=pick title="Chọn"><input type=checkbox data-act=sel' + (on ? ' checked' : '') + ' aria-label="Chọn ' + esc(t.title) + '"></label>' +
      '<button class=tick data-act=done aria-label="Hoàn thành ' + esc(t.title) + '" title="Hoàn thành"></button>' +
      '<div class=body><button class=title data-act=open>' + esc(t.title) + '</button><div class=tmeta>' + meta(t) + '</div>' + (m ? '<div class=mini>' + m + '</div>' : '') + '</div>' +
      '<span class=dur aria-label="' + dur(t.duration) + '">' + durShort(t.duration) + '</span>' +
      '<div class=acts><button data-act=plan title="Xếp lịch">' + icon('cal') + '<span>Xếp lịch</span></button>' +
      '<button data-act=focus title="Tập trung" aria-label="Tập trung với ' + esc(t.title) + '">' + icon('play') + '</button>' +
      '<button data-act=open title="Thêm thao tác" aria-label="Thêm thao tác cho ' + esc(t.title) + '">' + icon('more') + '</button></div></li>'
  }

  /* ---------- khung trang ---------- */
  function shell() {
    const box = $('box')
    box.innerHTML =
      '<div class=boxMain>' +
      '<header class="boxHead pano"><div class=panoImg aria-hidden=true></div><div class=flies id=flies aria-hidden=true></div><div class=ripple aria-hidden=true></div>' +
      '<div class=panoText><h1>Hộp việc</h1><p id=boxSum></p><div id=net></div></div><div id=dial></div><div class=boxTools>' +
      '<div class=seg id=viewSeg role=group aria-label="Cách xem"></div>' +
      '<button class="glass tool" id=donBtn>' + icon('cards') + '<span>Dọn</span></button>' +
      '<button class="glass tool ico" id=thBtn title="Thử tình huống khác" aria-label="Thử tình huống khác">' + icon('more') + '</button></div></header>' +
      '<form id=cap autocomplete=off><span class=capIcon aria-hidden=true>' + icon('plus') + '</span>' +
      '<textarea id=capText rows=1 aria-label="Ghi nhanh việc" placeholder="Ghi việc, hoặc dán nhiều dòng một lúc…"></textarea>' +
      '<button class=cta id=capGo>Thêm</button></form><div id=capPrev aria-live=polite></div>' +
      '<div id=chips></div><div id=boxBody></div></div>' +
      '<div id=rail></div><div id=bulk hidden></div>'
    box.dataset.ready = '1'
    const ta = $('capText')
    ta.oninput = () => { grow(); preview() }
    $('dial').addEventListener('click', (e) => {
      const b = e.target.closest('[data-avail],[data-gentle]'); if (!b) return
      if (b.dataset.gentle != null) S.gentle = !S.gentle
      else S.avail = S.avail === +b.dataset.avail ? null : +b.dataset.avail
      render()
    })
    $('net').addEventListener('click', (e) => { if (e.target.closest('[data-retry]')) retry() })
    ta.onkeydown = (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && (S.lines.length <= 1 || e.ctrlKey || e.tmetaKey)) { e.preventDefault(); commit() }
    }
    $('cap').onsubmit = (e) => { e.preventDefault(); commit() }
    $('donBtn').onclick = () => startDon()
    $('thBtn').onclick = () => (mobile.matches ? mMenu() : scenarios())
    box.addEventListener('click', onClick)
    box.addEventListener('change', (e) => { if (e.target.dataset.act === 'sel') toggleSel(e.target.closest('.row').dataset.id) })
    longPress(box); swipe(box)
    // "Thêm việc" ở thanh bên và nút Thêm ở thanh dưới: đưa con trỏ vào ô ghi nhanh
    const toCap = () => { closePanel(); ta.focus(); ta.scrollIntoView({ block: 'center', behavior: 'smooth' }) }
    document.querySelector('aside .cta')?.setAttribute('onclick', '')
    document.querySelector('aside .cta')?.addEventListener('click', toCap)
    const add = document.querySelector('nav.mobile .cta')
    if (add) { add.removeAttribute('onclick'); add.onclick = toCap }
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && S.sel.size && !$('modal').open) { S.sel.clear(); render() }
      if (e.key.toLowerCase() === 'n' && !e.ctrlKey && !e.tmetaKey && !e.altKey && !/INPUT|TEXTAREA/.test(document.activeElement.tagName) && !$('modal').open) { e.preventDefault(); toCap() }
    })
  }
  function grow() { const ta = $('capText'); ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 220) + 'px' }

  /* ---------- ô ghi nhanh: một hay nhiều dòng ---------- */
  function parse(text) {
    try { return NhipQuick.parseQuickAdd(text, { today: TODAY, labels: D.labels, now: NOW }) } catch { return { title: text } }
  }
  function preview() {
    const raw = $('capText').value
    S.lines = raw.split('\n').map((s) => s.replace(/^\s*(?:[-•*+]|\d+[.)]|\[ ?\])\s*/, '').trim()).filter(Boolean)
    const box = $('capPrev')
    $('capGo').textContent = S.lines.length > 1 ? 'Thêm ' + S.lines.length + ' việc' : 'Thêm'
    if (!S.lines.length) { box.innerHTML = ''; box.className = ''; return }
    const items = S.lines.map((s, i) => {
      const r = parse(s), L = r.labelId ? lab(r.labelId) : null, bits = []
      if (L) bits.push('<span class=lab style="--c:' + L.color + '">' + esc(L.name) + (r.guessed ? ' <i>đoán</i>' : '') + '</span>')
      if (r.date && r.start != null) bits.push('<span class=tWhen>' + Day(r.date) + ' ' + fmt(r.start) + ' · vào Lịch</span>')
      else if (r.date) bits.push('<span>Làm ' + day(r.date) + '</span>')
      if (r.duration) bits.push('<span>' + dur(r.duration) + '</span>')
      if (r.due) bits.push('<span class=due>Hạn ' + day(r.due) + '</span>')
      if (r.urgent) bits.push('<span class=hot>Gấp</span>')
      return '<li><b>' + esc(r.title || s) + '</b>' + bits.join('') + (S.lines.length > 1 ? '<button type=button data-drop="' + i + '" aria-label="Bỏ dòng này" title="Bỏ dòng này">' + icon('x') + '</button>' : '') + '</li>'
    })
    box.className = S.lines.length > 1 ? 'many' : 'one'
    box.innerHTML = (S.lines.length > 1 ? '<p class=capHead>Sẽ thêm ' + S.lines.length + ' việc <span>Ctrl Enter để thêm hết</span></p>' : '') + '<ul>' + items.join('') + '</ul>'
    box.querySelectorAll('[data-drop]').forEach((b) => (b.onclick = () => {
      const keep = S.lines.filter((_, i) => i !== +b.dataset.drop)
      $('capText').value = keep.join('\n'); grow(); preview()
    }))
  }
  function commit() {
    if (!S.lines.length) { $('capText').focus(); return }
    let timed = 0
    const n = S.lines.length
    change(n > 1 ? 'Đã thêm ' + n + ' việc' : 'Đã thêm “' + parse(S.lines[0]).title + '”', () => {
      for (const s of S.lines) {
        const r = parse(s), t = { id: newId(), title: r.title || s, labelId: r.labelId, duration: r.duration || 30, status: 'inbox', createdAt: TODAY }
        if (r.urgent) t.urgent = true
        if (r.due) { t.due = r.due; if (r.dueTime != null) t.dueTime = r.dueTime }
        if (r.date && r.start != null) { Object.assign(t, { status: 'scheduled', date: r.date, start: r.start }); timed++ } else if (r.date) t.date = r.date
        D.tasks.push(t); S.fresh.add(t.id)
      }
      setTimeout(() => { S.fresh.clear(); document.querySelectorAll('.row.fresh').forEach((x) => x.classList.remove('fresh')) }, 1400)
      $('capText').value = ''; grow(); preview()
    })
    if (timed) $('toast').firstChild.textContent += ' · ' + timed + ' việc có giờ đã vào Lịch'
  }

  /* ---------- vẽ ---------- */
  function render() {
    const all = inbox(), total = all.reduce((s, t) => s + t.duration, 0)
    const small = mobile.matches
    $('boxSum').innerHTML = !all.length ? 'Chưa có việc nào' : small ? all.length + ' việc <span>·</span> ' + dur(total) :
      all.length + ' việc đang chờ <span>·</span> khoảng ' + dur(total) + (later().length ? ' <span>·</span> ' + later().length + ' để sau' : '')
    $('capText').placeholder = innerWidth <= 360 ? 'Thả một việc…' : small ? 'Thả một việc vào hồ…' : 'Thả một việc vào hồ, hoặc dán cả danh sách…'
    pano()
    const b = $('badge'); if (b) b.textContent = all.length || ''
    const desk = !mobile.matches
    const view = desk ? S.view : S.mview
    $('viewSeg').innerHTML = (desk ? [['list', 'list', 'Danh sách'], ['board', 'board', 'Bảng']] : [['list', 'list', 'Danh sách'], ['don', 'cards', 'Từng việc']])
      .map(([k, ic, name]) => '<button data-view="' + k + '" aria-pressed="' + (view === k || (k === 'don' && S.don)) + '">' + icon(ic) + '<span>' + name + '</span></button>').join('')
    $('viewSeg').querySelectorAll('[data-view]').forEach((x) => (x.onclick = () => setView(x.dataset.view)))
    $('donBtn').hidden = !desk
    rail()
    if (S.don) return renderDon()
    if (!all.length) return empty()
    if (desk && S.view === 'board') return board()
    list()
    bulk()
  }
  function setView(v) {
    if (mobile.matches) {
      S.mview = v; localStorage.setItem('nhip-hop-xem-mobile', v)
      if (v === 'don') return startDon(); S.don = null
    } else { S.view = v; localStorage.setItem('nhip-hop-xem', v); S.don = null }
    render()
  }

  function rail() {
    const all = inbox(), L = todayLoad(), stale = all.filter((t) => age(t) > 7)
    const fits = (m) => all.filter((t) => t.duration <= m).length
    const times = [[5, '5 phút'], [15, '15 phút'], [30, '30 phút'], [60, '1 giờ']]
    const timeChips = times.map(([m, name]) => '<button class=chip data-avail="' + m + '" aria-pressed="' + (S.avail === m) + '">' + name + '<small>' + fits(m) + '</small></button>').join('')
    const gentle = '<button class="chip soft" data-gentle aria-pressed="' + S.gentle + '">' + icon('leaf') + 'Nhẹ nhàng</button>'
    const labels = D.labels.map((l) => [l, all.filter((t) => t.labelId === l.id).length]).filter(([, n]) => n)
    const heavy = L.left + 120 > DAY_END - NOW || L.total > 6 * 60
    $('rail').innerHTML =
      '<section class="card load' + (heavy ? ' heavy' : '') + '"><h2>Hôm nay của bạn</h2><div class=bar><i style="width:' + Math.min(100, (L.left / Math.max(1, DAY_END - NOW)) * 100).toFixed(0) + '%"></i></div>' +
      '<p>' + (L.left ? 'Còn ' + dur(L.left) + ' việc đã xếp, ' : '') + (L.room >= 30 ? 'trống khoảng <b>' + dur(L.room) + '</b> trước 22:00.' : '<b>gần như kín</b> đến 22:00.') + '</p>' +
      (heavy ? '<p class=warn>Hôm nay đã khá dày. Việc mới nên xếp sang mai.</p>' : '') + '</section>' +
      (stale.length ? '<section class="card stale"><h2>' + stale.length + ' việc chưa đụng hơn một tuần</h2><p class=quiet>Mỗi việc chỉ cần một quyết định: làm, xếp, để sau hay bỏ.</p><button class=glass data-act=don>' + icon('cards') + 'Dọn từng việc</button></section>' : '') +
      (labels.length ? '<section class=card><h2>Nhãn</h2><div class=labList>' + labels.map(([l, n]) => '<button data-label="' + l.id + '" aria-pressed="' + (S.label === l.id) + '"><span class=lab style="--c:' + l.color + '">' + esc(l.name) + '</span><small>' + n + '</small></button>').join('') + '</div></section>' : '')
    // mobile: cùng bộ lọc, gọn thành một hàng chip cuộn ngang
    $('chips').innerHTML = all.length ? '<div class=chipScroll><span class=chipLead>Mình có</span>' + timeChips + gentle +
      labels.map(([l]) => '<button class=chip data-label="' + l.id + '" aria-pressed="' + (S.label === l.id) + '"><span class=lab style="--c:' + l.color + '">' + esc(l.name) + '</span></button>').join('') + '</div>' +
      (stale.length && !S.don ? '<button class=staleLine data-act=don>' + icon('broom') + stale.length + ' việc chưa đụng hơn một tuần <b>Dọn</b></button>' : '') : ''
    if (mobile.matches) mFilters()
    $('thBtn').classList.toggle('hasDot', mobile.matches && stale.length > 0)
    for (const root of [$('rail'), $('chips')]) {
      root.querySelectorAll('[data-avail]').forEach((x) => (x.onclick = () => { S.avail = S.avail === +x.dataset.avail ? null : +x.dataset.avail; render() }))
      root.querySelectorAll('[data-gentle]').forEach((x) => (x.onclick = () => { S.gentle = !S.gentle; render() }))
      root.querySelectorAll('[data-label]').forEach((x) => (x.onclick = () => { S.label = S.label === x.dataset.label ? null : x.dataset.label; render() }))
    }
  }

  function filterLine(n) {
    const f = []
    if (S.avail) f.push('vừa ' + dur(S.avail))
    if (S.gentle) f.push('nhẹ nhàng')
    if (S.label) f.push(lab(S.label).name)
    return f.length ? '<p class=filterLine>' + n + ' việc ' + f.join(' · ') + '<button data-act=clear>Bỏ lọc</button></p>' : ''
  }
  function list() {
    const items = filtered(), G = groups(items)
    let h = filterLine(items.length)
    if (!items.length) {
      const next = S.avail && S.avail < 60 ? [5, 15, 30, 60].find((m) => m > S.avail) : null
      h += '<div class=none><p>Không có việc nào' + (S.avail ? ' vừa ' + dur(S.avail) : ' hợp bộ lọc này') + '.</p>' + (next ? '<button class=glass data-avail2="' + next + '">Thử ' + dur(next) + '</button>' : '<button class=glass data-act=clear>Bỏ lọc</button>') + '</div>'
    }
    h += G.map(([k, name, arr]) => '<section class="grp g-' + k + '"><h3>' + name + '<small>' + arr.length + ' · ' + dur(arr.reduce((s, t) => s + t.duration, 0)) + '</small></h3><ul>' + arr.map(row).join('') + '</ul></section>').join('')
    const lt = later()
    if (lt.length) h += '<section class="grp g-later"><button class=laterToggle data-act=later aria-expanded="' + S.showLater + '">' + icon('later') + 'Để sau <small>' + lt.length + '</small>' + icon('next') + '</button>' +
      (S.showLater ? '<ul>' + lt.map((t) => '<li class="row dim" data-id="' + t.id + '"><span class=tickGap></span><div class=body><span class=title>' + esc(t.title) + '</span><div class=tmeta>' + meta(t) + '</div></div><div class="acts show"><button data-act=back>' + icon('back') + '<span>Đưa lại Hộp việc</span></button></div></li>').join('') + '</ul>' : '') + '</section>'
    $('boxBody').innerHTML = h
    $('boxBody').querySelectorAll('[data-avail2]').forEach((x) => (x.onclick = () => { S.avail = +x.dataset.avail2; render() }))
    $('box').classList.toggle('selecting', S.sel.size > 0)
  }
  const BOAT = '<svg class=boat viewBox="0 0 160 90" aria-hidden=true><g class=bob><path d="M38 52h84l-12 14H50Z" fill="#f6e6cf"/><path d="M80 18v34H50Z" fill="#fff6e8"/><path d="M80 24v28h24Z" fill="#ead6bb"/><path d="M50 66h60" stroke="#c9b394" stroke-width="1.5"/></g>' +
    '<g class=rings fill=none stroke="#ffe2bd"><ellipse cx=80 cy=70 rx=46 ry=5 opacity=.35 /><ellipse cx=80 cy=70 rx=66 ry=8 opacity=.18 /></g></svg>'
  function empty() {
    const sch = D.tasks.filter((t) => t.status === 'scheduled' && t.date >= TODAY), doneT = D.tasks.filter((t) => t.status === 'done' && t.doneAt === TODAY)
    if (sch.length || doneT.length) { // Hộp việc sạch: đã có lúc làm cho mọi việc
      const today = sch.filter((t) => t.date === TODAY).length
      $('boxBody').innerHTML = '<div class="emptyBox clean">' + BOAT.replace('class=boat', 'class="boat moon"') + '<h3>Mặt hồ trong veo.</h3><p>Mọi việc đã có chỗ của nó. Giờ chỉ cần làm từng việc, hoặc nghỉ một chút.</p>' +
        '<div class=tally>' + (doneT.length ? '<span class="pill ok">' + icon('check') + doneT.length + ' việc xong hôm nay</span>' : '') + (today ? '<span class=pill>' + icon('cal') + today + ' việc trong Lịch hôm nay</span>' : '') + (sch.length - today ? '<span class=pill>' + (sch.length - today) + ' việc ngày khác</span>' : '') + '</div>' +
        '<div class=actions><button class=cta onclick="location.href=\'khung.html\'">' + icon('sun') + 'Về Hôm nay</button></div></div>'
      return bulk()
    }
    $('boxBody').innerHTML = '<div class=emptyBox>' + BOAT + '<h3>Mặt hồ đang lặng.</h3><p>Chợt nhớ ra việc gì, cứ thả vào ô phía trên. Chưa cần biết làm lúc nào, xếp lịch sau cũng được.</p>' +
      '<div class=seeds>' + ['Gửi email cho thầy về đề cương #đồán', 'Mua quà sinh nhật Mai trước thứ 5', 'Học 20 từ vựng 20 phút'].map((s) => '<button class=seed>' + icon('plus') + esc(s) + '</button>').join('') + '</div>' +
      '<p class=quiet>Mẹo: dán cả danh sách từ ghi chú, mỗi dòng thành một việc.</p></div>'
    $('boxBody').querySelectorAll('.seed').forEach((x) => (x.onclick = () => { $('capText').value = x.textContent.trim(); grow(); preview(); $('capText').focus() }))
    bulk()
  }

  /* ---------- bảng theo nhãn (chỉ desktop) ---------- */
  function board() {
    const items = filtered()
    const cols = D.labels.map((l) => [l, items.filter((t) => t.labelId === l.id)]).filter(([, arr]) => arr.length)
    const none = items.filter((t) => !t.labelId)
    if (none.length) cols.push([{ id: '', name: 'Chưa có nhãn', color: '#b9b3c6' }, none])
    $('boxBody').innerHTML = filterLine(items.length) + '<div class=board>' + cols.map(([l, arr]) =>
      '<section class=col data-col="' + l.id + '"><h3><span class=lab style="--c:' + l.color + '">' + esc(l.name) + '</span><small>' + arr.length + '</small></h3><ul>' +
      arr.map((t) => '<li class=bcard draggable=true data-id="' + t.id + '"><button class=title data-act=open>' + esc(t.title) + '</button><div class=tmeta><span>' + dur(t.duration) + '</span>' +
        (overdue(t) ? '<span class="due bad">Quá hạn</span>' : t.due ? '<span class=due>Hạn ' + day(t.due) + '</span>' : '') + (t.urgent ? '<span class=hot>Gấp</span>' : '') + '</div></li>').join('') +
      '</ul></section>').join('') + '</div><p class="quiet boardTip">Kéo thẻ sang cột khác để đổi nhãn.</p>'
    const bd = $('boxBody')
    bd.querySelectorAll('.bcard').forEach((c) => (c.ondragstart = (e) => { e.dataTransfer.setData('text/plain', c.dataset.id); c.classList.add('drag') }))
    bd.querySelectorAll('.col').forEach((col) => {
      col.ondragover = (e) => { e.preventDefault(); col.classList.add('over') }
      col.ondragleave = () => col.classList.remove('over')
      col.ondrop = (e) => {
        e.preventDefault(); col.classList.remove('over')
        const t = byId(e.dataTransfer.getData('text/plain')), to = col.dataset.col || undefined
        if (t && t.labelId !== to) change('Đã chuyển sang ' + lab(to).name, () => { t.labelId = to })
      }
    })
    bulk()
  }

  /* ---------- chọn nhiều ---------- */
  function toggleSel(id) { S.sel.has(id) ? S.sel.delete(id) : S.sel.add(id); render() }
  function bulk() {
    const el = $('bulk'), n = S.sel.size
    el.hidden = !n
    $('box').classList.toggle('selecting', n > 0)
    if (!n) return
    el.innerHTML = '<span class=count>' + n + ' đã chọn</span>' +
      [['tag', 'tag', 'Nhãn'], ['flag', 'urgent', 'Gấp'], ['cal', 'date', 'Đặt ngày'], ['later', 'later', 'Để sau'], ['check', 'done', 'Xong'], ['trash', 'del', 'Xóa']]
        .map(([ic, k, name]) => '<button data-bulk="' + k + '"' + (k === 'del' ? ' class=danger' : '') + '>' + icon(ic) + '<span>' + name + '</span></button>').join('') +
      '<button class=close data-bulk=clear aria-label="Bỏ chọn" title="Bỏ chọn (Esc)">' + icon('x') + '</button>'
    el.querySelectorAll('[data-bulk]').forEach((b) => (b.onclick = () => bulkDo(b.dataset.bulk)))
  }
  function bulkDo(k) {
    const ts = [...S.sel].map(byId).filter(Boolean), n = ts.length, done = () => S.sel.clear()
    if (k === 'clear') { done(); return render() }
    if (k === 'urgent') { const v = !ts.every((t) => t.urgent); return change((v ? 'Đã đánh dấu gấp ' : 'Đã bỏ gấp ') + n + ' việc', () => { ts.forEach((t) => (t.urgent = v || undefined)); done() }) }
    if (k === 'later') return change('Đã để sau ' + n + ' việc', () => { ts.forEach((t) => (t.status = 'later')); done() })
    if (k === 'done') { ts.forEach((t) => fly(document.querySelector('.row[data-id="' + t.id + '"] .tick'))) ; return change('Đã hoàn thành ' + n + ' việc', () => { ts.forEach((t) => { t.status = 'done'; t.doneAt = TODAY }); done() }) }
    if (k === 'del') return change('Đã xóa ' + n + ' việc', () => { D.tasks = D.tasks.filter((t) => !S.sel.has(t.id)); done() })
    if (k === 'tag') {
      show('Đổi nhãn cho ' + n + ' việc', '<div class=pickList>' + D.labels.map((l) => '<button data-l="' + l.id + '"><span class=lab style="--c:' + l.color + '">' + esc(l.name) + '</span></button>').join('') + '</div>')
      $('content').querySelectorAll('[data-l]').forEach((b) => (b.onclick = () => { closePanel(); change('Đã đổi nhãn ' + n + ' việc', () => { ts.forEach((t) => (t.labelId = b.dataset.l)); done() }) }))
    }
    if (k === 'date') {
      const opts = [[0, 'Hôm nay'], [1, 'Mai'], [3, Day(addDays(TODAY, 3))], [7, 'Tuần sau']]
      show('Đặt ngày làm cho ' + n + ' việc', '<p class=quiet>Việc vẫn nằm trong Hộp việc, kèm ngày định làm. Chọn giờ cụ thể sau.</p><div class=pickList>' + opts.map(([d, name]) => '<button data-d="' + d + '">' + icon('cal') + name + '<small>' + Day(addDays(TODAY, d)) + '</small></button>').join('') + '</div>')
      $('content').querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => { closePanel(); change('Đã đặt ngày cho ' + n + ' việc', () => { ts.forEach((t) => (t.date = addDays(TODAY, +b.dataset.d))); done() }) }))
    }
  }
  function longPress(root) {
    let timer, moved
    root.addEventListener('pointerdown', (e) => {
      const r = e.target.closest('.row:not(.dim)'); if (!r || e.pointerType === 'mouse' || e.target.closest('.acts,.tick,.pick')) return
      moved = false
      timer = setTimeout(() => { if (!moved) { S.sel.add(r.dataset.id); navigator.vibrate?.(12); render(); r.dataset.pressed = '1' } }, 450)
    })
    root.addEventListener('pointermove', () => { moved = true; clearTimeout(timer) })
    root.addEventListener('pointerup', () => clearTimeout(timer))
  }

  /* ---------- bấm trên dòng việc ---------- */
  function onClick(e) {
    const a = e.target.closest('[data-act]'); if (!a || a.dataset.act === 'sel') return
    const r = a.closest('[data-id]'), t = r && byId(r.dataset.id), act = a.dataset.act
    if (r?.dataset.pressed) { delete r.dataset.pressed; return }
    if (act === 'don') return startDon()
    if (act === 'clear') { S.avail = null; S.gentle = false; S.label = null; return render() }
    if (act === 'later') { S.showLater = !S.showLater; return render() }
    if (!t) return
    // đang chọn nhiều trên mobile: chạm dòng là chọn
    if (S.sel.size && mobile.matches && act === 'open') return toggleSel(t.id)
    if (act === 'done') { fly(a); r.classList.add('leaving'); setTimeout(() => change('Đã hoàn thành “' + t.title + '”', () => { t.status = 'done'; t.doneAt = TODAY }), 380) }
    if (act === 'plan') plan(t)
    if (act === 'focus') focus(t)
    if (act === 'open') sheet(t)
    if (act === 'back') change('Đã đưa lại Hộp việc', () => { t.status = 'inbox' })
  }

  /* ---------- xếp lịch, có cảnh báo Nhịp vừa đủ ---------- */
  function plan(t) {
    const L = todayLoad(), free = slots(t.duration), tight = L.room < t.duration + 30 || L.total + t.duration > 8 * 60
    const tm = [[1, 8 * 60], [1, 14 * 60], [1, 20 * 60], [3, 9 * 60]]
    show('Xếp lịch', '<p class=planFor><b>' + esc(t.title) + '</b><span>' + dur(t.duration) + '</span></p>' +
      '<h4>Tối nay</h4>' + (free.length ? '<div class=slotRow>' + free.map((s) => '<button class="slot' + (tight ? ' muted' : '') + '" data-day=0 data-s="' + s + '">' + fmt(s) + '–' + fmt(s + t.duration) + '</button>').join('') + '</div>' : '<p class=quiet>Không còn khoảng trống đủ ' + dur(t.duration) + ' trước 22:00.</p>') +
      (tight ? '<p class=warn>' + icon('leaf') + 'Hôm nay đã có ' + dur(L.total) + ' việc. Thêm việc này dễ quá sức, thử ngày mai nhé?</p>' : '') +
      '<h4>Ngày khác</h4><div class=slotRow>' + tm.map(([d, s]) => '<button class="slot' + (tight && d === 1 ? ' hint' : '') + '" data-day="' + d + '" data-s="' + s + '">' + Day(addDays(TODAY, d)) + ' ' + fmt(s) + '</button>').join('') + '</div>' +
      '<button class="setting" data-dateonly>' + icon('cal') + 'Chỉ đặt ngày mai, chưa chọn giờ' + icon('next') + '</button>')
    $('content').querySelectorAll('.slot').forEach((b) => (b.onclick = () => {
      const date = addDays(TODAY, +b.dataset.day), s = +b.dataset.s
      closePanel()
      change('Đã xếp vào ' + day(date) + ' ' + fmt(s), () => Object.assign(t, { status: 'scheduled', date, start: s }))
    }))
    $('content').querySelector('[data-dateonly]').onclick = () => { closePanel(); change('Đã đặt làm vào mai', () => { t.date = addDays(TODAY, 1) }) }
  }

  /* ---------- bảng thao tác của một việc (mobile: chạm dòng; desktop: nút ⋯ hoặc tên việc) ---------- */
  function sheet(t) {
    const durs = [10, 15, 30, 45, 60, 90]
    show('Việc', '<label class=nameEdit>Tên việc<textarea id=tName rows=2 maxlength=200></textarea></label>' +
      '<div class=sheetRow><span>Nhãn</span><div class=chipRow>' + D.labels.map((l) => '<button class=chip data-l="' + l.id + '" aria-pressed="' + (t.labelId === l.id) + '"><span class=lab style="--c:' + l.color + '">' + esc(l.name) + '</span></button>').join('') + '</div></div>' +
      '<div class=sheetRow><span>Thời lượng</span><div class=chipRow>' + durs.map((m) => '<button class=chip data-m="' + m + '" aria-pressed="' + (t.duration === m) + '">' + durShort(m) + '</button>').join('') + '</div></div>' +
      '<div class=sheetActs>' +
      [['cal', 'plan', 'Xếp lịch'], ['play', 'focus', 'Tập trung'], ['pin', 'pin', S.pinned.has(t.id) ? 'Bỏ ghim' : 'Ghim lên đầu'], ['flag', 'urgent', t.urgent ? 'Bỏ gấp' : 'Đánh dấu gấp'],
        ['copy', 'dup', 'Nhân bản'], ['later', 'later', 'Để sau'], ['check', 'done', 'Hoàn thành'], ['trash', 'del', 'Xóa']]
        .map(([ic, k, name]) => '<button data-k="' + k + '"' + (k === 'del' ? ' class=danger' : '') + '>' + icon(ic) + '<span>' + name + '</span></button>').join('') + '</div>' +
      '<p class=quiet>Tạo ' + (age(t) ? age(t) + ' ngày trước' : 'hôm nay') + (t.note ? ' · ' + esc(t.note) : '') + '</p>')
    const name = $('tName'); name.value = t.title
    name.onchange = () => { const v = name.value.trim().replace(/\s+/g, ' '); if (v && v !== t.title) change('Đã đổi tên', () => { t.title = v }) }
    const C = $('content')
    C.querySelectorAll('[data-l]').forEach((b) => (b.onclick = () => { t.labelId = b.dataset.l; C.querySelectorAll('[data-l]').forEach((x) => x.setAttribute('aria-pressed', x === b)); render() }))
    C.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => { t.duration = +b.dataset.m; C.querySelectorAll('[data-m]').forEach((x) => x.setAttribute('aria-pressed', x === b)); render() }))
    C.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => {
      const k = b.dataset.k
      if (k === 'plan') return plan(t)
      if (k === 'focus') { closePanel(); return focus(t) }
      closePanel()
      if (k === 'pin') change(S.pinned.has(t.id) ? 'Đã bỏ ghim' : 'Đã ghim lên đầu', () => { S.pinned.has(t.id) ? S.pinned.delete(t.id) : S.pinned.add(t.id) })
      if (k === 'urgent') change(t.urgent ? 'Đã bỏ gấp' : 'Đã đánh dấu gấp', () => { t.urgent = !t.urgent || undefined })
      if (k === 'dup') change('Đã nhân bản', () => { D.tasks.splice(D.tasks.indexOf(t) + 1, 0, Object.assign(JSON.parse(JSON.stringify(t)), { id: newId(), title: t.title + ' (bản sao)', createdAt: TODAY })) })
      if (k === 'later') change('Đã để sau', () => { t.status = 'later' })
      if (k === 'done') change('Đã hoàn thành', () => { t.status = 'done'; t.doneAt = TODAY })
      if (k === 'del') change('Đã xóa “' + t.title + '”', () => { D.tasks.splice(D.tasks.indexOf(t), 1) })
    }))
  }

  /* ---------- Dọn Hộp việc: mỗi lần một việc, một quyết định ---------- */
  function startDon() {
    const q = inbox().slice().sort((a, b) => (age(b) > 7) - (age(a) > 7) || (a.createdAt || '').localeCompare(b.createdAt || ''))
    if (!q.length) return
    S.don = { q: q.map((t) => t.id), i: 0, log: { lam: 0, xep: 0, mai: 0, sau: 0, xong: 0, xoa: 0, bo: 0 }, before: snapshot() }
    S.sel.clear(); render()
  }
  function renderDon() {
    const d = S.don, bd = $('boxBody')
    $('bulk').hidden = true
    if (d.i >= d.q.length) {
      const L = d.log, parts = [[L.xep + L.mai, 'cal', 'vào Lịch'], [L.xong, 'check', 'xong'], [L.lam, 'play', 'làm ngay'], [L.sau, 'later', 'để sau'], [L.xoa, 'trash', 'đã xóa'], [L.bo, 'next', 'để lại']].filter(([n]) => n)
      const total = d.q.length
      bd.innerHTML = '<div class=donEnd>' + BOAT + '<p class=kick>Lượt dọn xong · ' + total + ' việc</p><h3>Mặt hồ gọn hơn rồi.</h3>' +
        '<div class=tally>' + parts.map(([n, ic, s]) => '<span class=pill>' + icon(ic) + '<b>' + n + '</b> ' + s + '</span>').join('') + '</div>' +
        '<p class=quiet>' + (inbox().length ? 'Còn ' + inbox().length + ' việc đang chờ trong Hộp việc.' : 'Hộp việc không còn việc nào đang chờ.') + '</p>' +
        '<div class=actions><button class=cta data-end=back>Về danh sách</button><button class=glass data-end=undo>' + icon('back') + 'Hoàn tác cả lượt</button></div></div>'
      bd.querySelector('[data-end=back]').onclick = () => { S.don = null; if (mobile.matches) { S.mview = 'list'; localStorage.setItem('nhip-hop-xem-mobile', 'list') } render() }
      bd.querySelector('[data-end=undo]').onclick = () => { D.tasks = JSON.parse(d.before); S.don = null; render(); notify('Đã hoàn tác lượt dọn') }
      return
    }
    const t = byId(d.q[d.i])
    if (!t || t.status !== 'inbox') { d.i++; return renderDon() }
    const slot = slots(t.duration)[0], left = d.q.length - d.i
    bd.innerHTML = '<div class=don><div class=donTop><span>Dọn Hộp việc</span><span class=dots>' + d.q.map((_, i) => '<i class="' + (i < d.i ? 'p' : i === d.i ? 'c' : '') + '"></i>').slice(0, 24).join('') + '</span><span>' + (d.i + 1) + '/' + d.q.length + '</span><button class=link data-k=stop>Dừng</button></div>' +
      '<div class="stack s' + Math.min(left, 3) + '"><article class=donCard tabindex=0 aria-describedby=donHint style="--c:' + lab(t.labelId).color + '">' +
      '<span class="hintL" aria-hidden=true>' + icon('later') + 'Để sau</span><span class="hintR" aria-hidden=true>' + icon('check') + 'Xong rồi</span><span class="hintU" aria-hidden=true>' + icon('play') + 'Làm ngay</span>' +
      '<div class=tmeta>' + meta(t) + '</div><h3>' + esc(t.title) + '</h3>' + (t.note ? '<p class=quiet>' + esc(t.note) + '</p>' : '') +
      '<p class=donAsk>' + (age(t) > 7 ? 'Nằm đây ' + age(t) + ' ngày rồi. Mình làm gì với nó?' : 'Mình làm gì với việc này?') + '</p>' +
      '<button class=del data-k=xoa aria-label="Xóa việc này" title="Xóa (6)">' + icon('trash') + '</button></article></div>' +
      '<p class=swipeTip id=donHint>Kéo thẻ: trái để sau · phải xong rồi · lên làm ngay</p>' +
      '<div class=donActs>' +
      [['later', 'sau', 'Để sau', '4'], ['sun', 'mai', 'Mai 9:00', '3'], ['cal', 'xep', slot != null ? 'Tối nay ' + fmt(slot) : 'Hết chỗ', '2'], ['play', 'lam', 'Làm ngay', '1'], ['check', 'xong', 'Xong rồi', '5']]
        .map(([ic, k, name, key]) => '<button data-k="' + k + '"' + (k === 'xep' && slot == null ? ' disabled' : '') + ' class="' + (k === 'lam' ? 'main' : '') + '"><span class=orb>' + icon(ic) + '</span><span>' + name + '</span><kbd>' + key + '</kbd></button>').join('') +
      '</div><button class="link skip" data-k=bo>Bỏ qua, tính sau ' + icon('next') + '</button></div>'
    bd.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => donDo(b.dataset.k, t, slot)))
    drag(bd.querySelector('.donCard'), (k) => donDo(k, t, slot))
  }
  /* kéo thẻ Dọn: trái để sau, phải xong, lên làm ngay */
  function drag(card, go) {
    let x0, y0, dx = 0, dy = 0, on = false
    card.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; on = true; x0 = e.clientX; y0 = e.clientY; dx = dy = 0; card.setPointerCapture(e.pointerId); card.style.transition = 'none' })
    card.addEventListener('pointermove', (e) => {
      if (!on) return
      dx = e.clientX - x0; dy = Math.min(0, e.clientY - y0)
      card.style.transform = 'translate(' + dx + 'px,' + dy + 'px) rotate(' + dx / 18 + 'deg)'
      card.dataset.dir = dx < -60 ? 'sau' : dx > 60 ? 'xong' : dy < -60 ? 'lam' : ''
    })
    const end = () => {
      if (!on) return; on = false
      const k = card.dataset.dir; card.style.transition = ''
      if (k) { S.don.dir = k; go(k) } else { card.style.transform = ''; card.dataset.dir = '' }
    }
    card.addEventListener('pointerup', end); card.addEventListener('pointercancel', end)
  }
  function donDo(k, t, slot) {
    const d = S.don
    if (k === 'stop') { S.don = null; if (mobile.matches) { S.mview = 'list'; localStorage.setItem('nhip-hop-xem-mobile', 'list') } return render() }
    const card = document.querySelector('.donCard')
    if (k === 'xong' && card) fly(card.querySelector('h3'))
    const out = { sau: 'translate(-130%,20px) rotate(-14deg)', xong: 'translate(130%,20px) rotate(14deg)', lam: 'translate(0,-120%)', bo: 'translate(60%,0) rotate(6deg)' }[k] || 'translate(0,40px) scale(.92)'
    const next = () => {
      if (k === 'lam') { d.log.lam++; d.i++; render(); return focus(t) }
      if (k === 'xep') Object.assign(t, { status: 'scheduled', date: TODAY, start: slot })
      if (k === 'mai') Object.assign(t, { status: 'scheduled', date: addDays(TODAY, 1), start: 9 * 60 })
      if (k === 'sau') t.status = 'later'
      if (k === 'xong') { t.status = 'done'; t.doneAt = TODAY }
      if (k === 'xoa') D.tasks.splice(D.tasks.indexOf(t), 1)
      if (S.net !== 'ok' && k !== 'bo') S.pending++
      d.log[k]++; d.i++; render()
    }
    if (card && motion) { card.style.transition = 'transform .32s cubic-bezier(.3,.7,.4,1),opacity .32s'; card.style.transform = out; card.style.opacity = 0; setTimeout(next, 300) }
    else next()
  }
  document.addEventListener('keydown', (e) => {
    if (!S.don || $('modal').open || /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return
    const map = { 1: 'lam', 2: 'xep', 3: 'mai', 4: 'sau', 5: 'xong', 6: 'xoa', ArrowRight: 'bo' }
    const k = map[e.key]; if (!k) return
    document.querySelector('.donActs [data-k="' + k + '"]:not([disabled]), .don [data-k="' + k + '"]')?.click()
  })

  /* ---------- Tập trung từ một việc ---------- */
  let timer = null
  function focus(t) {
    let total = Math.min(t.duration, 25) * 60, left = total, paused = false
    let el = $('focusBox')
    if (!el) { document.body.insertAdjacentHTML('beforeend', '<div id=focusBox role=dialog aria-modal=true aria-label="Tập trung"></div>'); el = $('focusBox') }
    const stop = () => { clearInterval(timer); timer = null }
    const close = () => { stop(); el.hidden = true; document.body.classList.remove('boxFocus') }
    const ending = () => {
      stop()
      el.innerHTML = '<div class=fCard><p class=kick>Hết phiên ' + Math.round(total / 60) + ' phút</p><h2>' + esc(t.title) + '</h2><p class=quiet>Việc này thế nào rồi?</p>' +
        '<div class=fEnd><button class=cta data-f=xong>' + icon('check') + 'Xong rồi</button><button class=glass data-f=them>' + icon('plus') + 'Thêm 10 phút</button><button class=glass data-f=sau>' + icon('later') + 'Làm tiếp sau</button></div></div>'
      el.querySelector('[data-f=xong]').onclick = () => { close(); change('Đã hoàn thành “' + t.title + '”', () => { t.status = 'done'; t.doneAt = TODAY }) }
      el.querySelector('[data-f=them]').onclick = () => { total = 600; left = 600; draw1(); run() }
      el.querySelector('[data-f=sau]').onclick = () => { close(); change('Đã ghi lại phiên ' + Math.round(total / 60) + ' phút. Việc vẫn trong Hộp việc', () => { t.note = (t.note ? t.note + ' · ' : '') + 'đã làm ' + Math.round(total / 60) + ' phút' }) }
    }
    const tick = () => { if (paused) return; left--; const c = el.querySelector('.clock'); if (c) c.textContent = clock(left); const r = el.querySelector('.ring i'); if (r) r.style.setProperty('--p', ((1 - left / total) * 100).toFixed(2)); if (left <= 0) ending() }
    const clock = (s) => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0')
    const run = () => { stop(); timer = setInterval(tick, 1000) }
    function draw1() {
      el.innerHTML = '<div class=fCard><p class=kick>Tập trung · ' + Math.round(total / 60) + ' phút</p><h2>' + esc(t.title) + '</h2>' +
        '<div class=ring><i style="--p:0"></i><span class=clock>' + clock(left) + '</span></div>' +
        '<div class=fActs><button class=glass data-f=pause>' + icon('pause') + 'Tạm dừng</button><button class=glass data-f=end>Kết thúc sớm</button></div>' +
        '<button class="link demo" data-f=skip>Bản thử: tua tới cuối phiên</button><button class="fClose ico glass" data-f=close aria-label="Đóng">' + icon('x') + '</button></div>'
      el.querySelector('[data-f=pause]').onclick = (e) => { paused = !paused; e.currentTarget.innerHTML = icon(paused ? 'play' : 'pause') + (paused ? 'Tiếp tục' : 'Tạm dừng') }
      el.querySelector('[data-f=end]').onclick = () => { total = Math.max(60, total - left); ending() }
      el.querySelector('[data-f=skip]').onclick = () => { left = 0; ending() }
      el.querySelector('[data-f=close]').onclick = close
    }
    closePanel(); el.hidden = false; document.body.classList.add('boxFocus'); draw1(); run()
    el.querySelector('[data-f=pause]').focus()
  }

  /* ---------- mobile: menu ⋯ gom Dọn, Để sau, tình huống ---------- */
  function mMenu() {
    const stale = inbox().filter((t) => age(t) > 7).length, lt = later().length
    show('Hộp việc', '<div class=pickList>' +
      '<button data-m=don>' + icon('cards') + '<span>Dọn từng việc</span><small>' + (stale ? stale + ' việc để lâu' : inbox().length + ' việc') + '</small></button>' +
      (lt ? '<button data-m=later>' + icon('later') + '<span>' + (S.showLater ? 'Ẩn' : 'Xem') + ' việc để sau</span><small>' + lt + '</small></button>' : '') +
      '<button data-m=th>' + icon('grid') + '<span>Thử tình huống khác</span></button></div>')
    const C = $('content')
    C.querySelector('[data-m=don]').onclick = () => { closePanel(); S.mview = 'don'; localStorage.setItem('nhip-hop-xem-mobile', 'don'); startDon() }
    C.querySelector('[data-m=later]')?.addEventListener('click', () => { closePanel(); S.showLater = !S.showLater; render(); if (S.showLater) document.querySelector('.g-later')?.scrollIntoView({ behavior: 'smooth' }) })
    C.querySelector('[data-m=th]').onclick = scenarios
  }
  /* mobile: lọc bằng 2 nút, mở bảng chọn */
  function timeSheet() {
    const all = inbox()
    show('Mình đang có', '<p class=quiet>Nhịp chỉ hiện việc vừa khít khoảng thời gian này.</p><div class=chipRow>' +
      [[5, '5 phút'], [15, '15 phút'], [30, '30 phút'], [60, '1 giờ']].map(([m, n]) => '<button class=chip data-t="' + m + '" aria-pressed="' + (S.avail === m) + '">' + n + '<small>' + all.filter((t) => t.duration <= m).length + '</small></button>').join('') +
      '</div><button class="chip soft" data-g aria-pressed="' + S.gentle + '">' + icon('leaf') + 'Chỉ việc nhẹ nhàng</button>')
    const C = $('content')
    C.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => { S.avail = S.avail === +b.dataset.t ? null : +b.dataset.t; closePanel(); render() }))
    C.querySelector('[data-g]').onclick = () => { S.gentle = !S.gentle; closePanel(); render() }
  }
  function labelSheet() {
    const all = inbox()
    show('Nhãn', '<div class=pickList>' + D.labels.map((l) => [l, all.filter((t) => t.labelId === l.id).length]).filter(([, n]) => n).map(([l, n]) =>
      '<button data-l="' + l.id + '"' + (S.label === l.id ? ' aria-current=true' : '') + '><span class=lab style="--c:' + l.color + '">' + esc(l.name) + '</span><small>' + n + '</small></button>').join('') + '</div>')
    $('content').querySelectorAll('[data-l]').forEach((b) => (b.onclick = () => { S.label = S.label === b.dataset.l ? null : b.dataset.l; closePanel(); render() }))
  }
  function mFilters() {
    const t = S.avail || S.gentle, L = S.label && lab(S.label)
    $('chips').innerHTML = inbox().length ? '<div class=fRow>' +
      '<button class=fBtn data-f=label aria-pressed="' + !!L + '">' + (L ? '<span class=lab style="--c:' + L.color + '">' + esc(L.name) + '</span>' : icon('tag') + 'Nhãn') + '</button>' +
      (L ? '<button class=fX data-f=xlabel aria-label="Bỏ lọc nhãn">' + icon('x') + '</button>' : '') + '</div>' : ''
    const C = $('chips')
    C.querySelector('[data-f=time]')?.addEventListener('click', timeSheet)
    C.querySelector('[data-f=label]')?.addEventListener('click', labelSheet)
    C.querySelector('[data-f=xtime]')?.addEventListener('click', () => { S.avail = null; S.gentle = false; render() })
    C.querySelector('[data-f=xlabel]')?.addEventListener('click', () => { S.label = null; render() })
  }

  /* mobile: vuốt phải là xong, vuốt trái là xếp lịch */
  function swipe(root) {
    let r = null, x0 = 0, y0 = 0, dx = 0, on = false
    root.addEventListener('pointerdown', (e) => {
      if (!mobile.matches || e.pointerType === 'mouse' || S.sel.size) return
      r = e.target.closest('.row:not(.dim)'); if (!r) return
      x0 = e.clientX; y0 = e.clientY; dx = 0; on = false
    })
    root.addEventListener('pointermove', (e) => {
      if (!r) return
      dx = e.clientX - x0
      if (!on && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(e.clientY - y0) * 1.5) on = true
      if (!on) return
      r.style.transform = 'translateX(' + Math.max(-110, Math.min(110, dx)) + 'px)'
      r.dataset.swipe = dx > 70 ? 'done' : dx < -70 ? 'plan' : ''
    })
    const end = () => {
      if (!r) return
      const row = r, t = byId(row.dataset.id), k = on && row.dataset.swipe
      row.style.transform = ''; row.dataset.swipe = ''; r = null
      if (on) row.dataset.pressed = '1'
      if (k === 'done') { fly(row.querySelector('.tick')); change('Đã hoàn thành “' + t.title + '”', () => { t.status = 'done'; t.doneAt = TODAY }) }
      if (k === 'plan') plan(t)
    }
    root.addEventListener('pointerup', end); root.addEventListener('pointercancel', end)
  }

  /* ---------- dải chân trời: cảnh theo giờ, mặt trời thời gian rảnh, đom đóm ---------- */
  const STOPS = [[5, '5p'], [15, '15p'], [30, '30p'], [60, '1g']]
  function pano() {
    const img = getComputedStyle($('land')).backgroundImage
    const pi = document.querySelector('.panoImg'); if (pi && img && img !== 'none') pi.style.backgroundImage = img
    const all = inbox(), small = mobile.matches
    // vòng cung: 4 điểm dừng, mặt trời nằm ở mức đang chọn
    const tiny = innerWidth <= 360, W = tiny ? 132 : small ? 164 : 226, H = tiny ? 74 : small ? 90 : 116, R = tiny ? 52 : small ? 68 : 94, cx = W / 2, cy = H - 6
    const ang = [168, 124, 56, 12].map((a) => (a * Math.PI) / 180)
    const pos = ang.map((a) => [cx + R * Math.cos(a), cy - R * Math.sin(a)])
    const sel = STOPS.findIndex(([m]) => m === S.avail)
    const arc = (a) => 'M' + (cx + R * Math.cos(ang[0])).toFixed(1) + ' ' + (cy - R * Math.sin(ang[0])).toFixed(1) + ' A' + R + ' ' + R + ' 0 0 1 ' + (cx + R * Math.cos(a)).toFixed(1) + ' ' + (cy - R * Math.sin(a)).toFixed(1)
    const cap = S.avail ? '<b>' + filtered().length + ' việc</b> vừa ' + dur(S.avail) : all.length ? 'Mình đang rảnh bao lâu?' : ''
    $('dial').hidden = !all.length
    $('dial').innerHTML = '<div class=arc style="width:' + W + 'px;height:' + H + 'px"><svg viewBox="0 0 ' + W + ' ' + H + '" aria-hidden=true>' +
      '<defs><linearGradient id=arcG x1=0 x2=1><stop offset=0 stop-color="#ffd9a8"/><stop offset=1 stop-color="#ffb08a"/></linearGradient><radialGradient id=sunG><stop offset=0 stop-color="#fff6e6"/><stop offset=.55 stop-color="#ffd9a8"/><stop offset=1 stop-color="#ffb98a" stop-opacity=0 /></radialGradient></defs>' +
      '<path d="' + arc(ang[3]) + '" class=track />' + (sel >= 0 ? '<path d="' + arc(ang[sel]) + '" class=fill />' : '') +
      '<line x1=0 x2="' + W + '" y1="' + cy + '" y2="' + cy + '" class=hz />' +
      (sel >= 0 ? '<circle cx="' + pos[sel][0].toFixed(1) + '" cy="' + pos[sel][1].toFixed(1) + '" r="' + (tiny ? 14 : small ? 17 : 22) + '" fill="url(#sunG)" class=sun />' : '') + '</svg>' +
      STOPS.map(([m, n], i) => '<button data-avail="' + m + '" aria-pressed="' + (S.avail === m) + '" aria-label="Mình có ' + dur(m) + ', ' + all.filter((t) => t.duration <= m).length + ' việc vừa" style="left:' + pos[i][0].toFixed(1) + 'px;top:' + pos[i][1].toFixed(1) + 'px"><i></i><span>' + n + '</span></button>').join('') + '</div>' +
      '<p class=dialCap>' + cap + '</p><button class="pill gentle" data-gentle aria-pressed="' + S.gentle + '">' + icon('leaf') + 'Nhẹ nhàng</button>'
    // đom đóm: mỗi việc xong trong lượt này để lại một đốm sáng trên trời
    const fl = $('flies'), have = fl.children.length
    for (let i = have; i < Math.min(S.flies, 24); i++) {
      const f = document.createElement('i')
      f.style.cssText = 'left:' + (8 + ((i * 37) % 84)) + '%;top:' + (14 + ((i * 53) % 46)) + '%;animation-delay:' + ((i * 0.7) % 4).toFixed(1) + 's'
      fl.append(f)
    }
    // mạng
    $('net').innerHTML = S.net === 'off' ? '<span class="netPill off">' + icon('cloudOff') + (small ? 'Ngoại tuyến' + (S.pending ? ' · ' + S.pending + ' chờ gửi' : '') : 'Đang ngoại tuyến' + (S.pending ? ' · ' + S.pending + ' thay đổi chờ gửi' : ' · vẫn ghi việc bình thường')) + '</span>' :
      S.net === 'fail' ? '<span class="netPill fail">' + icon('cloudOff') + (small ? 'Chưa lưu ' : 'Chưa lưu được ') + Math.max(1, S.pending) + ' thay đổi<button data-retry>' + icon('refresh') + 'Thử lại</button></span>' :
      S.net === 'sync' ? '<span class="netPill sync">' + icon('refresh') + 'Đang đồng bộ…</span>' : S.net === 'done' ? '<span class="netPill ok">' + icon('check') + 'Đã đồng bộ xong</span>' : ''
  }
  function retry() {
    S.net = 'sync'; pano()
    setTimeout(() => { S.net = 'done'; S.pending = 0; pano(); setTimeout(() => { S.net = 'ok'; pano() }, 2200) }, 1200)
  }
  function fly(from) {
    S.flies++
    if (!from || !motion) return
    const a = from.getBoundingClientRect(), p = document.querySelector('.pano').getBoundingClientRect()
    const tx = p.left + p.width * (0.15 + Math.random() * 0.7), ty = Math.max(p.top + 24, 10 + Math.random() * 30)
    const f = document.createElement('i'); f.className = 'firefly'
    f.style.left = a.left + a.width / 2 + 'px'; f.style.top = a.top + a.height / 2 + 'px'
    document.body.append(f)
    const dx = tx - (a.left + a.width / 2), dy = ty - (a.top + a.height / 2)
    f.animate([{ transform: 'translate(0,0) scale(.6)', opacity: 0 }, { transform: 'translate(' + dx * 0.15 + 'px,' + (dy * 0.25 - 20) + 'px) scale(1.4)', opacity: 1, offset: 0.2 },
      { transform: 'translate(' + (dx * 0.6 + 30) + 'px,' + dy * 0.7 + 'px) scale(1)', opacity: 1, offset: 0.65 }, { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(.8)', opacity: 0.2 }],
      { duration: 1300, easing: 'cubic-bezier(.4,0,.2,1)' }).onfinish = () => { f.remove(); pano() }
  }

  /* ---------- tình huống thử ---------- */
  function scenarios() {
    show('Thử tình huống', '<p class=quiet>Dữ liệu mẫu chung, dùng cho mọi trang mockup. Đổi tình huống sẽ tải lại trang.</p><div class=pickList>' +
      NHIP_MAU.danhSach.filter((x) => !['trung-gio', 'xong-het'].includes(x.id)).concat([{ id: 'sach', ten: 'Hộp việc sạch', moTa: 'Mọi việc đã xong hoặc đã vào Lịch.' }]).map((x) => '<a class=setting href="?th=' + x.id + '"' + (x.id === KEY ? ' aria-current=true' : '') + '>' + icon(x.id === KEY ? 'check' : 'inbox') + '<span><b>' + esc(x.ten) + '</b><small>' + esc(x.moTa) + '</small></span></a>').join('') + '</div>' +
      '<h4>Mạng</h4><div class=chipRow>' + [['ok', 'Bình thường'], ['off', 'Ngoại tuyến'], ['fail', 'Lưu lỗi']].map(([k, n]) => '<button class=chip data-net="' + k + '" aria-pressed="' + (S.net === k) + '">' + n + '</button>').join('') + '</div>')
    $('content').querySelectorAll('[data-net]').forEach((b) => (b.onclick = () => { S.net = b.dataset.net; S.pending = b.dataset.net === 'fail' ? 2 : 0; closePanel(); render() }))
  }

  if (P.get('canh') && typeof scenes !== 'undefined' && scenes[P.get('canh')]) { scene = P.get('canh'); refreshDay() }
  shell(); render()
  if (mobile.matches && S.mview === 'don') startDon() // mobile nhớ chế độ Từng việc
  mobile.addEventListener('change', render)
})()
