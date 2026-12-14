/* Nhịp · Nhật ký (mockup 14/12/2026)
 * Thử trạng thái: ?th=chua-viet | dang-viet | da-luu | doc-trang | viet-bu | trong | viet-them. Cảnh: ?canh=dawn|day|rain|night.
 * Theo reports/nhat-ky-2026-12-14/ra-soat.md: đề xuất 1–11 (10 chỉ là dòng riêng tư, chưa có PIN).
 * Hôm nay là Chủ nhật 13/12/2026, 17:45. Dữ liệu mẫu cố định: 20 trang trong 26 ngày qua. */
;(() => {
  Object.assign(icons, {
    nkL: 'M15 6l-6 6 6 6',
    nkR: 'M9 6l6 6-6 6',
    nkTimer: 'M12 7.5V12l3 2M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0-17 0',
    nkLock: 'M6.5 11h11v8.5h-11ZM9 11V8.2a3 3 0 0 1 6 0V11',
  })

  const P = mobileParams
  const TH = P.get('th') || 'chua-viet'
  const mobile = () => matchMedia('(max-width:840px)').matches
  const p2 = (n) => String(n).padStart(2, '0')

  /* ---------- ngày ---------- */
  const WD = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']
  const WDL = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ nhật']
  const dt = (d) => new Date(2026, 11, 13 - d) // d = số ngày trước hôm nay
  const wi = (d) => (dt(d).getDay() + 6) % 7
  const dm = (d) => p2(dt(d).getDate()) + '/' + p2(dt(d).getMonth() + 1)
  const sh = (d) => WD[wi(d)] + ' ' + dm(d)
  const lg = (d) => WDL[wi(d)] + ' ' + dm(d)

  /* ---------- tâm trạng ---------- */
  const MOOD = ['Mệt', 'Hơi chán', 'Bình thường', 'Ổn', 'Tuyệt']
  const OP = [0.32, 0.48, 0.64, 0.82, 1]
  const moodCol = (m) => 'var(--m' + m + ')'
  const eyes = '<circle cx="12.6" cy="15" r="1.4" fill="currentColor" stroke="none"/><circle cx="23.4" cy="15" r="1.4" fill="currentColor" stroke="none"/>'
  const FACE = [
    '<path d="M10.5 15.2q2.5 2.4 5 0M20.5 15.2q2.5 2.4 5 0"/><path d="M13 26q5-4.2 10 0"/>',
    eyes + '<path d="M13 25.8q5-2.8 10 0"/>',
    eyes + '<path d="M13 24.5h10"/>',
    eyes + '<path d="M12.5 23q5.5 4.2 11 0"/>',
    '<path d="M10.5 16.2q2.5-3.8 5 0M20.5 16.2q2.5-3.8 5 0"/><path d="M11.5 21.6q6.5 8.4 13 0Z"/>',
  ]
  const face = (m) => '<svg class=fc viewBox="0 0 36 36" fill=none stroke=currentColor stroke-width=1.7 stroke-linecap=round stroke-linejoin=round aria-hidden=true><circle cx=18 cy=18 r=16.4 />' + FACE[m] + '</svg>'

  /* ---------- dữ liệu mẫu: [ngày trước, tâm trạng, [Vui, Vướng, Mai], viết thêm] ---------- */
  const SEED = [
    [1, 3, ['Làm xong bảng so sánh kết quả cho đồ án.', 'Hơi lo vì phần thực nghiệm chạy chậm.', 'Dậy sớm chạy 5 km.'], 'Tối mẹ gọi hỏi chuyện thi IELTS, mình kể là đã làm đủ ba đề Reading tuần này. Mẹ cười, nói cứ từ từ.'],
    [2, 4, ['Chạy liền 7 km không nghỉ, lần đầu tiên.', '', 'Gửi bản nháp cho thầy.'], ''],
    [3, 2, ['Cà phê với Linh sau buổi học.', 'Viết mãi không ra mục 3.2, bực bản thân.', 'Viết lại mục 3.2 từ đầu, chỉ 25 phút thôi.'], 'Có lẽ mình đang cố viết cho thật hay ngay từ bản đầu. Mai viết cho xong rồi mới sửa.'],
    [5, 3, ['Làm trọn đề Listening Section 3, đúng 32/40.', 'Nhắn tin lỡ lời với bạn cùng nhóm.', 'Xin lỗi bạn trước giờ họp nhóm.'], ''],
    [6, 1, ['Trời mưa nên được ở nhà đọc sách.', 'Ngủ ít, cả ngày đầu óc nặng nề.', 'Đi ngủ trước 23 giờ.'], ''],
    [8, 4, ['Cả nhà ăn cơm tối, ba kể chuyện hồi đi bộ đội.', '', 'Dọn bàn học, ôn 40 từ vựng.'], ''],
    [9, 3, ['Học đủ 30 từ vựng chủ đề Environment.', 'Mải lướt điện thoại mất gần một tiếng.', 'Cất điện thoại ra khỏi bàn khi học.'], ''],
    [10, 2, ['Thầy khen sơ đồ kiến trúc rõ ràng.', 'Lo chưa kịp hạn nộp chương 2.', 'Chia chương 2 thành ba phần nhỏ.'], ''],
    [12, 0, ['Tối được ăn bát phở nóng.', 'Thức khuya sửa slide, sáng dậy rất mệt.', 'Nghỉ một buổi sáng, đi ngủ sớm.'], 'Mệt thật. Mình ghi lại để nhớ rằng nghỉ cũng là một việc cần làm.'],
    [13, 3, ['Hoàn thiện đề cương chi tiết.', '', 'Tìm thêm 6 tài liệu tham khảo.'], ''],
    [15, 4, ['Đi chợ cùng mẹ rồi nấu bữa trưa.', '', 'Gọi điện cho bà.'], ''],
    [16, 2, ['Chạy 4 km đầu tiên sau kỳ nghỉ.', 'Chưa quen nhịp chạy, hụt hơi sớm.', 'Chạy lại 4 km, chậm hơn cũng được.'], ''],
    [18, 3, ['Viết xong 800 chữ chương 2.', 'Chưa rõ nên trích dẫn bài báo nào.', 'Hỏi thầy về phần tài liệu.'], ''],
    [19, 1, ['Cà phê sữa buổi sáng ở quán quen.', 'Làm Reading Passage 2 sai nhiều quá.', 'Xem lại các câu sai và ghi lỗi.'], ''],
    [21, 3, ['Dọn phòng xong, bàn học gọn gàng.', '', 'Lên lịch cả tuần vào tối nay.'], ''],
    [22, 2, ['Xem được nửa bộ phim cùng em trai.', 'Không muốn mở laptop cả ngày.', 'Mở laptop đúng 25 phút.'], ''],
    [23, 4, ['Nộp xong bản đăng ký đề tài.', '', 'Đi bộ ven hồ ăn mừng.'], 'Nhẹ cả người.'],
    [24, 3, ['Học thuộc 25 từ mới và dùng được trong câu.', 'Đau lưng vì ngồi lâu.', 'Đặt nhắc đứng dậy mỗi 45 phút.'], ''],
    [25, 1, ['Bạn cùng phòng nấu chè cho cả phòng.', 'Điểm giữa kỳ thấp hơn mình nghĩ.', 'Hỏi cô cách học lại phần đó.'], ''],
    [26, 2, ['Chạy 3 km buổi sáng.', 'Chưa biết bắt đầu đồ án từ đâu.', 'Ngồi viết dàn ý 20 phút.'], ''],
  ]
  const E = {}
  if (TH !== 'trong') SEED.forEach(([d, m, a, f]) => (E[d] = { m, a: a.slice(), f }))
  if (TH === 'da-luu') E[0] = { m: 3, a: ['Chạy 5 km xong, chân mỏi mà người nhẹ hẳn.', 'Chưa gửi được bản nháp chương 3.', 'Gửi bản nháp cho thầy trước 10 giờ.'], f: '' }

  /* ---------- trạng thái ---------- */
  const S = { f: null, read: null, from: 'grid', all: false, sheet: null }
  const W = { d: 0, m: null, a: ['', '', ''], f: '', more: false, ok: false, lock: false, edit: false, placed: null }
  const Q = [
    ['Vui', (p) => 'Điều nhỏ nào ' + (p ? 'hôm đó' : 'hôm nay') + ' khiến bạn vui?'],
    ['Vướng', () => 'Điều gì làm bạn vướng, muốn gác lại?'],
    ['Mai', (p) => (p ? 'Việc đầu tiên hôm sau?' : 'Việc đầu tiên ngày mai?')],
  ]

  function loadFor(d, edit) {
    const e = E[d]
    W.d = d; W.m = e ? e.m : null; W.a = e ? e.a.slice() : ['', '', '']; W.f = e ? e.f || '' : ''
    W.more = !!W.f; W.placed = null; W.edit = !!(edit && d > 0)
    W.ok = !!e && !edit; W.lock = d === 0 && !!e && !edit
  }
  loadFor(0)
  if (TH === 'dang-viet') { W.m = 3; W.a[0] = 'Chạy 5 km xong, chân mỏi mà người nhẹ hẳn.' }
  if (TH === 'viet-them') { W.m = 3; W.a[0] = 'Chạy 5 km xong, chân mỏi mà người nhẹ hẳn.'; W.f = 'Chiều nay trời dịu, mình chạy dọc hồ và nghĩ về chương 3. Chưa viết được chữ nào nhưng đầu óc đã gọn hơn.'; W.more = true }
  if (TH === 'viet-bu') loadFor(4)
  if (TH === 'doc-trang') { S.read = 3; S.from = 'grid' }

  const E_ = (s) => esc(s)
  const quote = (e) => e.a[0] || e.f || e.a[1] || e.a[2] || ''
  const cut = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s)

  /* ---------- khối viết ---------- */
  function stripHTML() {
    const t = '3 việc xong · 1 giờ 20 phút tập trung · 3/5 thói quen'
    return '<a class=nkDay href="nhin-lai-moi.html?ky=ngay" title="' + t + '" aria-label="' + t + ', mở Nhìn lại ngày">' +
      '<span>' + icon('check') + '3 việc</span><span>' + icon('nkTimer') + '1g20</span><span>' + icon('leaf') + '3/5</span><em>' + icon('nkR') + '</em></a>'
  }
  function moodHTML() {
    return '<div class=nkMood role=radiogroup aria-label="Tâm trạng">' + MOOD.map((n, m) =>
      '<button role=radio data-act=mood data-m="' + m + '" style="--mc:var(--m' + m + ')" aria-checked="' + (W.m === m) + '" aria-label="' + n + '" title="' + n + '"' + (W.lock ? ' disabled' : '') + '>' + face(m) + '</button>').join('') + '</div>'
  }
  function fieldsHTML() {
    const past = W.d > 0
    const rows = Q.map(([lb, ph], i) => {
      const v = W.a[i]
      if (W.lock) return v ? '<div class=nkF><span class=nkLb>' + lb + '</span><p class=nkTx>' + esc(v) + '</p></div>' : ''
      const cal = i === 2 && !past ? '<button class=nkCal data-act=cal aria-label="Đặt vào lịch 08:00 ngày mai" title="Đặt vào lịch 08:00 ngày mai" aria-pressed="' + !!W.placed + '">' + icon('cal') + '</button>' : ''
      return '<div class=nkF><label class=nkLb for="nkI' + i + '">' + lb + '</label><textarea id="nkI' + i + '" rows=1 data-i="' + i + '" placeholder="' + ph(past) + '" enterkeyhint=next>' + esc(v) + '</textarea>' + cal + '</div>'
    }).join('')
    let more = ''
    if (W.lock) more = W.f ? '<div class=nkF><span class=nkLb>Thêm</span><p class=nkTx>' + esc(W.f) + '</p></div>' : ''
    else if (W.more) more = '<div class=nkF><label class=nkLb for=nkI3>Thêm</label><textarea id=nkI3 rows=2 data-i=3 placeholder="Viết điều bạn muốn nhớ">' + esc(W.f) + '</textarea></div>'
    else more = '<button class="mtTx nkMore" data-act=more>Viết thêm' + icon('nkR') + '</button>'
    return rows + more
  }
  function writeHTML() {
    const past = W.d > 0
    const title = past ? (W.edit ? 'Sửa ' : 'Viết cho ') + sh(W.d) : 'Hôm nay · CN 13/12'
    const lead = past ? '<button class="nkBk" data-act=today aria-label="Về hôm nay" title="Về hôm nay">' + icon('nkL') + '</button>' : ''
    const edit = W.lock ? '<button class="mtTx acc nkEd" data-act=editToday>Sửa</button>' : ''
    return '<div class=nkWh>' + lead + '<h2>' + title + '</h2>' + edit + '</div>' +
      (past ? '' : stripHTML()) + moodHTML() + '<div class=nkFs>' + fieldsHTML() + '</div>' +
      '<div class=nkAct><button class=cta id=nkSave data-act=save' + (W.m == null || W.lock ? ' disabled' : '') + '>Lưu</button><span class=nkOk id=nkOk aria-label="Đã lưu" title="Đã lưu"' + (W.ok ? '' : ' hidden') + '>' + icon('check') + '</span></div>'
  }
  const grow = (t) => { const v = t.value; t.style.height = '0'; if (!v && t.placeholder) t.value = t.placeholder; t.style.height = Math.max(t.scrollHeight, 40) + 'px'; t.value = v }
  function renderWrite() {
    $('nkWrite').innerHTML = writeHTML()
    $('nkWrite').querySelectorAll('textarea').forEach(grow)
  }
  function sync() {
    $('nkSave').disabled = W.m == null || W.lock
    $('nkOk').hidden = !W.ok
    document.querySelectorAll('#nkWrite [data-act=mood]').forEach((b) => b.setAttribute('aria-checked', +b.dataset.m === W.m))
    const c = document.querySelector('#nkWrite .nkCal'); if (c) c.setAttribute('aria-pressed', !!W.placed)
  }

  /* ---------- khối xem lại ---------- */
  function gridHTML() {
    const cells = []
    for (let i = 0; i < 28; i++) {
      const d = 27 - i, e = E[d], dim = S.f != null && e && e.m !== S.f
      const lab = sh(d) + (e ? ' · ' + MOOD[e.m] : d === 0 ? ' · hôm nay' : ' · chưa viết')
      const st = e ? ' style="--c:' + moodCol(e.m) + '"' : ''
      cells.push('<button class="nkCell' + (e ? ' on' : '') + (dim ? ' dim' : '') + (d === 0 ? ' today' : '') + (S.read === d ? ' sel' : '') + '" data-act=cell data-d="' + d + '"' + st + ' aria-label="' + lab + '" title="' + lab + '"><span></span></button>')
    }
    return '<div class=nkGrid role=group aria-label="Tâm trạng 4 tuần">' + WD.map((w) => '<b>' + w + '</b>').join('') + cells.join('') + '</div>'
  }
  function legendHTML() {
    return '<div class=nkLeg role=group aria-label="Lọc theo tâm trạng">' + MOOD.map((n, m) =>
      '<button data-act=flt data-m="' + m + '" style="--mc:var(--m' + m + ')" aria-pressed="' + (S.f === m) + '" aria-label="' + n + '" title="' + n + '">' + face(m) + '<i style="background:' + moodCol(m) + '"></i></button>').join('') + '</div>'
  }
  const keys = () => Object.keys(E).map(Number).filter((d) => S.f == null || E[d].m === S.f).sort((a, b) => a - b)
  function listHTML(all) {
    const ks = keys(), vis = all || S.all ? ks : ks.slice(0, 6)
    if (!ks.length) return '<p class=nkNone>' + (Object.keys(E).length ? 'Không có trang nào.' : 'Chưa có trang nào.') + '</p>'
    return '<ul class=nkList>' + vis.map((d) => '<li><button class=nkRw data-act=row data-d="' + d + '"><span class=dt>' + sh(d) + '</span><i class=md style="background:' + moodCol(E[d].m) + '" title="' + MOOD[E[d].m] + '"></i><span class=q>' + esc(quote(E[d]) || MOOD[E[d].m]) + '</span></button></li>').join('') + '</ul>' +
      (!all && ks.length > 6 ? '<button class="mtTx acc nkAll" data-act=all>' + (S.all ? 'Thu gọn' : 'Xem thêm ' + (ks.length - 6)) + '</button>' : '')
  }
  function readHTML(d, inSheet) {
    const e = E[d]
    const back = S.from === 'list' || !inSheet ? '<button class="mtTx nkBack" data-act=back>' + icon('nkL') + '<span>' + (inSheet ? 'Trang cũ' : 'Gần đây') + '</span></button>' : ''
    const rows = Q.map(([lb], i) => (e.a[i] ? '<div class=nkF><span class=nkLb>' + lb + '</span><p class=nkTx>' + esc(e.a[i]) + '</p></div>' : '')).join('') + (e.f ? '<div class=nkF><span class=nkLb>Thêm</span><p class=nkTx>' + esc(e.f) + '</p></div>' : '')
    return '<div class=nkRd>' + back + '<div class=nkRh>' + (inSheet ? '' : '<h2>' + lg(d) + '</h2>') + '<span class=nkMd>' + face(e.m) + '<b>' + MOOD[e.m] + '</b></span></div>' +
      (rows ? '<div class=nkFs>' + rows + '</div>' : '') +
      '<div class=nkRa><button class="mtTx acc" data-act=edit data-d="' + d + '">Sửa</button><button class=mtTx data-act=del data-d="' + d + '">Xóa</button></div></div>'
  }
  function reviewHTML() {
    const empty = !Object.keys(E).length
    if (!mobile() && S.read != null && E[S.read]) return readHTML(S.read, false)
    const tail = mobile()
      ? (empty ? '<p class=nkNone>Chưa có trang nào.</p>' : '<button class=nkOld data-act=old><span>Trang cũ</span>' + icon('nkR') + '</button>')
      : listHTML(false)
    return gridHTML() + (empty ? '' : legendHTML() + '<div class=nkSep></div>') + tail
  }
  function renderReview() { $('nkRev').innerHTML = reviewHTML() }

  /* ---------- bảng trượt (mobile) ---------- */
  function sheetList() { S.sheet = 'list'; show('Trang cũ', '<div class=nkSheet>' + legendHTML() + listHTML(true) + '</div>') }
  function sheetRead(d) { S.sheet = 'read'; show(lg(d), '<div class=nkSheet>' + readHTML(d, true) + '</div>') }
  function openRead(d, from) {
    S.read = d; S.from = from
    if (mobile()) sheetRead(d); else $('nkRev').scrollIntoView?.({ block: 'nearest' })
    renderReview()
  }

  /* ---------- hành động ---------- */
  const todayTop = () => { if (mobile()) scrollTo({ top: 0 }); else $('nkWrite').scrollIntoView({ block: 'nearest' }) }
  function startWrite(d, edit) {
    if (mobile() && $('modal').open) closePanel()
    loadFor(d, edit); renderWrite(); todayTop()
    if (!W.lock) setTimeout(() => { const t = $('nkI' + (W.m == null ? 0 : 0)); t && t.focus({ preventScroll: true }) }, 0)
    renderReview()
  }
  function save() {
    if (W.m == null || W.lock) return
    const d = W.d
    E[d] = { m: W.m, a: W.a.slice(), f: W.f.trim() }
    if (d === 0) {
      W.ok = true; W.lock = true; W.edit = false; renderWrite(); renderReview()
    } else {
      loadFor(0); renderWrite(); S.read = d; S.from = 'grid'; renderReview()
      if (mobile()) sheetRead(d)
    }
  }
  function del(d) {
    const e = E[d], was = S.read
    delete E[d]
    if (S.f != null && !Object.values(E).some((x) => x.m === S.f)) S.f = null
    if (d === 0 && W.d === 0) { loadFor(0); renderWrite() }
    S.read = null
    if (mobile() && $('modal').open) closePanel()
    renderReview()
    notify('Đã xóa trang ' + sh(d), () => {
      E[d] = e; if (d === 0 && W.d === 0) { loadFor(0); renderWrite() }
      renderReview()
    })
  }
  const act = {
    mood: (b) => { if (W.lock) return; const m = +b.dataset.m; W.m = W.m === m ? null : m; W.ok = false; sync() },
    save,
    cal: () => {
      const t = W.a[2].trim()
      if (!t) { $('nkI2').focus(); return }
      const had = W.placed
      W.placed = t; sync()
      notify('Đã đặt “' + cut(t, 36) + '” vào 08:00 mai', () => { W.placed = had; sync() })
    },
    more: () => { W.more = true; renderWrite(); setTimeout(() => $('nkI3') && $('nkI3').focus(), 0) },
    editToday: () => { W.lock = false; renderWrite(); setTimeout(() => $('nkI0') && $('nkI0').focus({ preventScroll: true }), 0) },
    today: () => { loadFor(0); renderWrite(); renderReview() },
    cell: (b) => {
      const d = +b.dataset.d
      if (E[d]) { if (!mobile() && S.read === d) return; openRead(d, 'grid') }
      else if (d > 0) startWrite(d)
      else todayTop()
    },
    row: (b) => openRead(+b.dataset.d, 'list'),
    flt: (b) => { const m = +b.dataset.m; S.f = S.f === m ? null : m; S.all = false; renderReview(); if (S.sheet === 'list') sheetList() },
    all: () => { S.all = !S.all; renderReview() },
    old: () => sheetList(),
    back: () => {
      if (mobile() && $('modal').open) { if (S.from === 'list') { S.read = null; sheetList(); renderReview() } else closePanel() }
      else { S.read = null; renderReview() }
    },
    edit: (b) => { const d = +b.dataset.d; S.read = null; startWrite(d, true) },
    del: (b) => del(+b.dataset.d),
  }
  const onClick = (e) => {
    const b = e.target.closest('[data-act]'); if (!b || b.disabled || !act[b.dataset.act]) return
    act[b.dataset.act](b)
  }
  $('journal').addEventListener('click', onClick)
  $('content').addEventListener('click', (e) => { if (e.target.closest('.nkSheet')) onClick(e) })
  $('modal').addEventListener('close', () => {
    if (S.sheet) { S.sheet = null; if (S.read != null && mobile()) { S.read = null; renderReview() } }
  })
  $('journal').addEventListener('input', (e) => {
    const t = e.target; if (!t.matches('textarea')) return
    const i = +t.dataset.i
    if (i === 3) W.f = t.value; else W.a[i] = t.value
    if (i === 2 && W.placed && W.placed !== t.value.trim()) W.placed = null
    W.ok = false; grow(t); sync()
  })
  $('journal').addEventListener('keydown', (e) => {
    const t = e.target
    if (e.key === 'Enter' && t.matches('textarea') && !e.shiftKey && +t.dataset.i < 3) {
      e.preventDefault()
      const nx = $('nkI' + (+t.dataset.i + 1)) || $('nkSave'); nx && nx.focus()
    }
  })

  /* ---------- khung ---------- */
  function layout() {
    $('journal').innerHTML =
      '<header class=mtHead><div><h1>Nhật ký</h1><p class=nkPriv>' + icon('nkLock') + '<span>Chỉ bạn đọc · Trợ lý không xem</span></p></div></header>' +
      '<div class=nkCols><section class=nkP id=nkWrite aria-label="Viết hôm nay"></section><section class=nkP id=nkRev aria-label="Xem lại"></section></div>'
    renderWrite(); renderReview()
  }

  /* ---------- khởi động ---------- */
  layout()
  matchMedia('(max-width:840px)').addEventListener('change', () => {
    if ($('modal').open) closePanel()
    renderReview(); document.querySelectorAll('#nkWrite textarea').forEach(grow)
  })
  addEventListener('resize', () => document.querySelectorAll('#nkWrite textarea').forEach(grow))
  document.fonts && document.fonts.ready.then(() => document.querySelectorAll('#nkWrite textarea').forEach(grow))
  if (TH === 'doc-trang' && mobile()) sheetRead(3)
  if (P.get('canh') && typeof scenes !== 'undefined' && scenes[P.get('canh')]) { scene = P.get('canh'); refreshDay() }
})()
