/* Nhịp · Hộp việc: xem Để sau và Đã xong (mockup 14/12/2026)
 * Nạp SAU hop-viec-gon.js. Không sửa trang cũ: thêm một hàng chữ "Đang chờ · Để sau · Đã xong" dưới tiêu đề,
 * hai chế độ xem mới vẽ vào #xvBody. ?xem=de-sau | da-xong chọn chế độ; không có ?xem là trang Hộp việc như cũ.
 * Dữ liệu mẫu cố định (hôm nay: Chủ nhật 13/12/2026), không ghi gì ra ngoài. Thử tình huống trống: ?th=trong&xem=...
 * Đề xuất 1–7 và 9 trong reports/de-sau-2026-12-14/ra-soat.md (8 và 10 chỉ là ghi chú tích hợp).
 */
;(() => {
  const P = mobileParams, KEY = P.get('th') || 'binh-thuong'
  const base = NHIP_MAU.tinhHuong(KEY === 'sach' ? 'binh-thuong' : KEY)
  const TODAY = NHIP_MAU.today, LABELS = base.labels
  const mobile = matchMedia('(max-width:840px)')
  const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']
  const add = (iso, n) => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') }
  const diff = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 864e5)
  const wd = (iso) => { const d = new Date(iso + 'T00:00:00'); return WD[d.getDay()] + ' ' + String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') }
  const dur = (m) => (m >= 60 ? Math.floor(m / 60) + ' giờ' + (m % 60 ? ' ' + (m % 60) + ' phút' : '') : m + ' phút')
  const hm = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0')
  const lab = (id) => LABELS.find((l) => l.id === id) || { name: 'Chưa có nhãn', color: '#b9b3c6' }
  const fold = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd')
  Object.assign(icons, {
    xvBack: 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
    xvReopen: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5',
  })

  /* ---------- dữ liệu mẫu ---------- */
  const L0 = [ // để sau: [tiêu đề, nhãn, phút, số ngày trước khi để sau]
    ['Học guitar cơ bản', 'canhan', 30, 2], ['Đọc chương 3 Atomic Habits', 'canhan', 25, 5],
    ['Làm lại CV bản tiếng Anh', 'viec', 90, 11], ['Luyện IELTS Writing task 2', 'hoc', 60, 19],
    ['Chạy bộ 5km quanh hồ', 'sk', 45, 31], ['Dọn lại bàn học và tủ sách', 'canhan', 45, 54],
  ]
  const D0 = [ // đã xong: [tiêu đề, nhãn, phút, số ngày trước, mở lại thì vào Lịch lúc (ngày +n, phút) hoặc null]
    ['Chạy bộ 3km buổi sáng', 'sk', 30, 0], ['Ôn chương 4 Giải tích', 'hoc', 60, 0], ['Sửa lỗi đăng nhập trên app nhóm', 'viec', 60, 0],
    ['Viết phần mở đầu đồ án', 'doan', 90, 1, [3, 540]], ['Học 20 từ vựng IELTS', 'hoc', 20, 1], ['Giặt đồ và dọn phòng', 'canhan', 45, 1],
    ['Nộp bài tập Xác suất thống kê', 'hoc', 60, 2], ['Họp nhóm đồ án', 'doan', 60, 2],
    ['Đọc tài liệu chương 2 đồ án', 'doan', 45, 3], ['Tập gym buổi tối', 'sk', 60, 3],
    ['Làm bài nghe IELTS Section 3', 'hoc', 40, 4, [1, 1170]], ['Trả lời email cô Lan', 'viec', 15, 4],
    // cũ hơn 5 ngày: hiện khi bấm "Xem cũ hơn"
    ['Chuẩn bị slide báo cáo tuần', 'doan', 60, 5], ['Mua đồ ăn cho cả tuần', 'canhan', 30, 5],
    ['Luyện Speaking IELTS part 2', 'hoc', 30, 6], ['Gửi bảng điểm cho phòng đào tạo', 'viec', 15, 6],
    ['Chạy bộ 4km', 'sk', 30, 8], ['Nộp học phí học kỳ', 'viec', 15, 11],
    ['Đọc xong chương 3 Mạng máy tính', 'hoc', 60, 15], ['Đặt lịch khám răng', 'canhan', 15, 23],
  ]
  const RECENT = 12
  const empty = KEY === 'trong'
  const X = {
    xem: ['de-sau', 'da-xong'].includes(P.get('xem')) ? P.get('xem') : 'cho',
    q: '', open: false, more: false, delta: 0, seq: 0,
    inbox: base.tasks.filter((t) => t.status === 'inbox').length,
    later: empty ? [] : L0.map((r, i) => ({ id: 'xl' + i, title: r[0], labelId: r[1], duration: r[2], since: add(TODAY, -r[3]) })),
    done: empty ? [] : D0.map((r, i) => ({ id: 'xd' + i, title: r[0], labelId: r[1], duration: r[2], doneAt: add(TODAY, -r[3]), plan: r[4] ? { date: add(TODAY, r[4][0]), start: r[4][1] } : null, old: i >= RECENT })),
  }
  const snap = () => JSON.stringify([X.later, X.done, X.delta])
  const load = (s) => { const a = JSON.parse(s); X.later = a[0]; X.done = a[1]; X.delta = a[2] }

  /* ---------- khung: hàng chữ chuyển chế độ, dòng tóm tắt, vùng danh sách ---------- */
  const sum = document.getElementById('boxSum'), main = document.querySelector('.boxMain')
  if (!sum || !main) return
  sum.insertAdjacentHTML('afterend',
    '<p id=xvSum hidden></p><div id=xvBar><div class=xvSw role=group aria-label="Chế độ xem Hộp việc"></div>' +
    '<div class=xvFind><button class=xvSBtn type=button aria-label="Tìm việc" title="Tìm việc" aria-expanded=false>' + icon('search') + '</button>' +
    '<input class=xvQ type=search hidden placeholder="Tìm việc…" aria-label="Tìm việc trong danh sách" autocomplete=off>' +
    '<button class=xvXBtn type=button hidden aria-label="Đóng tìm kiếm" title="Đóng (Esc)">' + icon('x') + '</button></div></div>')
  main.insertAdjacentHTML('beforeend', '<div id=xvBody aria-live=polite></div>')
  const Sw = document.querySelector('.xvSw'), Body = document.getElementById('xvBody'), Q = document.querySelector('.xvQ'), SBtn = document.querySelector('.xvSBtn'), XBtn = document.querySelector('.xvXBtn')

  const doneShown = () => X.done.filter((t) => X.more || !t.old)
  function head() {
    const nums = { cho: X.inbox + X.delta, 'de-sau': X.later.length, 'da-xong': doneShown().length }
    Sw.innerHTML = [['cho', 'Đang chờ'], ['de-sau', 'Để sau'], ['da-xong', 'Đã xong']]
      .map(([k, n]) => '<button type=button data-xv="' + k + '" aria-pressed="' + (X.xem === k) + '">' + n + ' <small>' + nums[k] + '</small></button>').join('')
    const s = document.getElementById('xvSum')
    if (X.xem === 'de-sau') { const m = X.later.reduce((a, t) => a + t.duration, 0); s.textContent = X.later.length ? X.later.length + ' việc để sau · ~' + dur(m) : 'Chưa có việc để sau' }
    else if (X.xem === 'da-xong') { const n = doneShown().length; s.textContent = n ? n + ' việc đã xong · ' + (X.more ? '30 ngày gần nhất' : '5 ngày gần nhất') : 'Chưa xong việc nào' }
    document.body.classList.toggle('xv-on', X.xem !== 'cho')
    document.body.classList.toggle('xv-open', X.open && X.xem !== 'cho')
    s.hidden = X.xem === 'cho'
    document.querySelector('.xvFind').hidden = X.xem === 'cho'
    Q.hidden = XBtn.hidden = !(X.open && X.xem !== 'cho')
    SBtn.setAttribute('aria-expanded', !Q.hidden)
    Q.placeholder = X.xem === 'de-sau' ? 'Tìm trong Để sau…' : 'Tìm trong Đã xong…'
  }
  /* số "Đang chờ" lấy theo trang cũ (thêm, xong, dọn việc...), cộng phần mình đưa về */
  const syncInbox = () => {
    const m = /^(\d+) việc/.exec(sum.textContent); const n = m ? +m[1] : /Chưa có việc/.test(sum.textContent) ? 0 : null
    if (n != null && n !== X.inbox) { X.inbox = n; head() }
    const t = sum.textContent, fixed = t.replace(/(\d+) để sau/, X.later.length + ' để sau')
    if (/\d+ để sau/.test(t) && fixed !== t) sum.textContent = fixed
  }
  new MutationObserver(syncInbox).observe(sum, { childList: true, subtree: true, characterData: true })

  /* ---------- vẽ danh sách ---------- */
  const match = (t) => !X.q || fold(t.title + ' ' + lab(t.labelId).name).includes(fold(X.q.trim()))
  const rowMeta = (t, extra) => '<span class=lab style="--c:' + lab(t.labelId).color + '">' + esc(lab(t.labelId).name) + '</span><span class=dm>' + dur(t.duration) + '</span>' + (extra ? '<span>' + extra + '</span>' : '')
  const rowLater = (t) => '<li class="xvRow" data-id="' + t.id + '" style="--c:' + lab(t.labelId).color + '">' +
    '<button class=tick data-x=done aria-label="Hoàn thành ' + esc(t.title) + '" title="Hoàn thành"></button>' +
    '<div class=body><button class=title data-x=open>' + esc(t.title) + '</button><div class=tmeta>' + rowMeta(t, 'để sau từ ' + wd(t.since)) + '</div></div>' +
    '<button class=xvIco data-x=back aria-label="Về Hộp việc" title="Về Hộp việc">' + icon('xvBack') + '</button></li>'
  const rowDone = (t) => '<li class="xvRow isDone" data-id="' + t.id + '" style="--c:' + lab(t.labelId).color + '">' +
    '<button class="tick fill" data-x=reopen aria-label="Mở lại ' + esc(t.title) + '" title="Mở lại">' + icon('check') + '</button>' +
    '<div class=body><button class=title data-x=open>' + esc(t.title) + '</button><div class=tmeta>' + rowMeta(t) + '</div></div>' +
    '<button class=xvIco data-x=reopen aria-label="Mở lại" title="Mở lại">' + icon('xvReopen') + '</button></li>'
  const group = (name, arr, row, all) => '<section class=xvg><div class=xvGh><h3>' + name + '<small>' + arr.length + '</small></h3>' + (all ? '<button type=button class=xvAll data-x=all data-ids="' + arr.map((t) => t.id).join(' ') + '">Về Hộp việc hết</button>' : '') + '</div><ul>' + arr.map(row).join('') + '</ul></section>'
  const dayName = (iso) => { const n = diff(TODAY, iso); return n === 0 ? 'Hôm nay' : n === -1 ? 'Hôm qua' : wd(iso) }

  function renderXem() {
    head()
    if (X.xem === 'cho') { Body.innerHTML = ''; return }
    let h = ''
    if (X.xem === 'de-sau') {
      const all = X.later.slice().sort((a, b) => b.since.localeCompare(a.since)), list = all.filter(match)
      const G = [['Tuần này', (t) => diff(t.since, TODAY) <= 6], ['Tháng này', (t) => diff(t.since, TODAY) > 6 && diff(t.since, TODAY) <= 30], ['Lâu hơn', (t) => diff(t.since, TODAY) > 30]]
      if (!all.length) h = '<p class=xvNone>Chưa có việc để sau.</p>'
      else if (!list.length) h = '<p class=xvNone>Không thấy việc nào khớp.</p>'
      else h = G.map(([n, f]) => [n, list.filter((t) => f(t))]).filter(([, a]) => a.length).map(([n, a]) => group(n, a, rowLater, true)).join('')
    } else {
      const all = doneShown(), list = all.filter(match), days = []
      for (const t of list) { let d = days.find((x) => x[0] === t.doneAt); if (!d) days.push((d = [t.doneAt, []])); d[1].push(t) }
      days.sort((a, b) => b[0].localeCompare(a[0]))
      if (!all.length) h = '<p class=xvNone>Chưa xong việc nào.</p>'
      else if (!list.length) h = '<p class=xvNone>Không thấy việc nào khớp.</p>'
      else h = days.map(([d, a]) => group(dayName(d), a, rowDone, false)).join('')
      if (!X.more && X.done.some((t) => t.old)) h += '<div class=xvMore><button type=button class=xvMoreBtn data-x=more>Xem cũ hơn</button></div>'
    }
    Body.innerHTML = h
  }

  /* ---------- thay đổi có hoàn tác ---------- */
  function change(msg, fn) {
    const before = snap(); fn(); renderXem()
    notify(msg, () => { load(before); renderXem() })
  }
  const byId = (id) => X.later.find((t) => t.id === id) || X.done.find((t) => t.id === id)
  const q = (s) => '“' + s + '”'
  const toInbox = (t) => { X.later = X.later.filter((x) => x !== t); X.delta++ }
  const toDone = (t) => { X.later = X.later.filter((x) => x !== t); X.done.unshift({ id: t.id, title: t.title, labelId: t.labelId, duration: t.duration, doneAt: TODAY, plan: null, old: false }) }
  const dest = (t) => (t.plan ? wd(t.plan.date) + ' ' + hm(t.plan.start) : 'vào Hộp việc')
  const reopen = (t) => { X.done = X.done.filter((x) => x !== t); if (!t.plan) X.delta++ }

  function sheet(t) {
    const later = X.later.includes(t)
    const acts = later ? [['today', 'Làm hôm nay'], ['plan', 'Xếp lịch'], ['edit', 'Sửa'], ['del', 'Xóa']] : [['reopen', 'Mở lại'], ['edit', 'Sửa'], ['del', 'Xóa']]
    show(later ? 'Việc để sau' : 'Việc đã xong', '<div class=xvSheet><p class=xvT>' + esc(t.title) + '</p><p class=xvM>' + esc(lab(t.labelId).name) + ' · ' + dur(t.duration) + ' · ' + (later ? 'để sau từ ' + wd(t.since) : 'xong ' + dayName(t.doneAt).toLowerCase()) + '</p>' +
      '<div class=xvActs>' + acts.map(([k, n]) => '<button type=button data-k="' + k + '"' + (k === 'del' ? ' class=bad' : '') + '>' + n + '</button>').join('') + '</div></div>')
    const C = document.getElementById('content')
    C.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => {
      const k = b.dataset.k
      if (k === 'edit') {
        C.querySelector('.xvActs').outerHTML = '<label class=xvEdit>Tên việc<textarea rows=2 maxlength=200></textarea></label><div class=xvActs><button type=button data-k=save>Lưu</button><button type=button data-k=cancel>Hủy</button></div>'
        const ta = C.querySelector('textarea'); ta.value = t.title; ta.focus()
        C.querySelector('[data-k=save]').onclick = () => { const v = ta.value.trim().replace(/\s+/g, ' '); closePanel(); if (v && v !== t.title) change('Đã đổi tên', () => { t.title = v }) }
        C.querySelector('[data-k=cancel]').onclick = closePanel
        return
      }
      if (k === 'plan') {
        const slots = [[1, 540], [1, 840], [2, 540]]
        C.querySelector('.xvActs').outerHTML = '<div class=xvActs>' + slots.map(([d, s]) => '<button type=button data-s="' + d + ' ' + s + '">' + wd(add(TODAY, d)) + ' ' + hm(s) + '</button>').join('') + '</div>'
        C.querySelectorAll('[data-s]').forEach((s) => (s.onclick = () => { const [d, m] = s.dataset.s.split(' '); closePanel(); change('Đã xếp vào ' + wd(add(TODAY, +d)) + ' ' + hm(+m), () => { X.later = X.later.filter((x) => x !== t) }) }))
        return
      }
      closePanel()
      if (k === 'today') change('Đã đưa ' + q(t.title) + ' vào hôm nay', () => { X.later = X.later.filter((x) => x !== t) })
      if (k === 'del') change('Đã xóa ' + q(t.title), () => { X.later = X.later.filter((x) => x !== t); X.done = X.done.filter((x) => x !== t) })
      if (k === 'reopen') change('Đã mở lại · ' + dest(t), () => reopen(t))
    }))
  }

  Body.addEventListener('click', (e) => {
    const a = e.target.closest('[data-x]'); if (!a) return
    const r = a.closest('[data-id]'), t = r && byId(r.dataset.id), k = a.dataset.x
    if (k === 'more') { X.more = true; return renderXem() }
    if (k === 'all') {
      const ids = a.dataset.ids.split(' '), ts = ids.map(byId).filter(Boolean)
      return change('Đã đưa ' + ts.length + ' việc về Hộp việc', () => { ts.forEach(toInbox) })
    }
    if (!t) return
    if (k === 'open') return sheet(t)
    const go = () => {
      if (k === 'done') change('Đã hoàn thành ' + q(t.title), () => toDone(t))
      if (k === 'back') change('Đã đưa ' + q(t.title) + ' về Hộp việc', () => toInbox(t))
      if (k === 'reopen') change('Đã mở lại · ' + dest(t), () => reopen(t))
    }
    if (typeof motion !== 'undefined' && motion && r.animate) { r.classList.add('leaving'); setTimeout(go, 200) } else go()
  })

  /* ---------- chuyển chế độ, tìm kiếm, địa chỉ ---------- */
  function setXem(k, push = true) {
    X.xem = k; X.q = ''; X.open = false; Q.value = ''
    if (push) { const u = new URL(location.href); k === 'cho' ? u.searchParams.delete('xem') : u.searchParams.set('xem', k); history.replaceState(null, '', u) }
    renderXem()
  }
  Sw.addEventListener('click', (e) => { const b = e.target.closest('[data-xv]'); if (b && b.dataset.xv !== X.xem) setXem(b.dataset.xv) })
  const openFind = () => { X.open = true; head(); Q.focus() }
  const closeFind = () => { X.open = false; X.q = ''; Q.value = ''; renderXem(); SBtn.focus() }
  SBtn.onclick = () => (X.open ? Q.focus() : openFind())
  XBtn.onclick = closeFind
  Q.oninput = () => { X.q = Q.value; renderXem() }
  Q.onkeydown = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeFind() } }

  /* sau Hoàn tác (restore gọi draw) hoặc khi trang cũ vẽ lại */
  const prevDraw = draw
  draw = function () { prevDraw(); renderXem() }
  mobile.addEventListener('change', renderXem)
  if (X.xem !== 'cho') { const q0 = P.get('q'); if (q0) { X.q = q0; X.open = true; Q.value = q0 } }
  if (P.get('mo') === 'het' && X.xem === 'da-xong') X.more = true
  renderXem(); syncInbox()
})()
