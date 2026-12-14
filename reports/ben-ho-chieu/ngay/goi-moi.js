/* Nhịp · Gói và lượt + ô lượt trong Trợ lý (mockup 14/12/2026)
 * Thử trạng thái: ?th=sap-het | het | khong-gioi-han | chua-dang-nhap | da-chep | nhap-ok | nhap-loi. Cảnh: ?canh=dawn|day|rain|night.
 * Trợ lý (tro-ly-luot.html): ?th=binh-thuong | sap-het | het.
 * Theo reports/goi-2026-12-14/ra-soat.md: đề xuất 1–9 (10 chỉ là ghi chú cho phiên Agent).
 * Số liệu khớp src/lib/plans.ts: Nhẹ 29.000đ/30 lượt, Pro 59.000đ/75 lượt, ảnh 2 lượt, 3 lượt thử, không hết hạn. */
;(() => {
  Object.assign(icons, {
    gChat: 'M4 5h16v11H9.5L5 20v-4H4ZM4 5',
    gImg: 'M3.5 5h17v14h-17ZM3.5 16.5l5-5 4 4 3-3 5 5M14.5 9.5a1 1 0 1 0 2 0a1 1 0 1 0-2 0',
    gR: 'M9 6l6 6-6 6',
    gSend: 'M4 12l16-8-6 16-3-7ZM11 13l9-9',
    gExt: 'M8 16L17 7M9 7h8v8',
  })

  const P = mobileParams
  const TH = P.get('th') || (document.body.dataset.page === 'tro-ly-luot' ? 'binh-thuong' : 'mac-dinh')
  const mobile = () => matchMedia('(max-width:840px)').matches

  /* ---------- số liệu gói (sao từ plans.ts) ---------- */
  const PLANS = [
    { id: 'nhe', name: 'Nhẹ', priceVnd: 29000, credits: 30, note: '≈ 1 lần/ngày trong 1 tháng' },
    { id: 'pro', name: 'Pro', priceVnd: 59000, credits: 75, note: '≈ 2–3 lần/ngày trong 1 tháng' },
  ]
  const perCredit = (p) => Math.round(p.priceVnd / Math.max(1, p.credits) / 10) * 10
  const savingsPct = (p) => {
    const unit = (x) => x.priceVnd / Math.max(1, x.credits)
    const worst = Math.max(...PLANS.map(unit))
    return worst > 0 ? Math.max(0, Math.round((1 - unit(p) / worst) * 100)) : 0
  }
  const bestId = PLANS.slice().sort((a, b) => a.priceVnd / a.credits - b.priceVnd / b.credits)[0].id
  const fmtVnd = (n) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.') + 'đ'
  const CODE = 'A1B2-C3D4'
  const REFUND_MORE = [
    'Nếu Nhịp ngừng Trợ lý, lượt chưa dùng luôn được hoàn.',
    'Nhắn Threads kèm mã tài khoản, tiền về trong 3 ngày làm việc.',
  ]

  /* ---------- trạng thái ---------- */
  const S = {
    plan: 'pro',
    trial: 3, bought: 23, last: 30,
    step: 1, chep: false, code: '', err: false, ok: false, more: false, hist: false,
    anon: TH === 'chua-dang-nhap', unlimited: TH === 'khong-gioi-han',
    hl: [['Mã …7Q2K', '02/12', 30]],
  }
  if (TH === 'sap-het') { S.trial = 0; S.bought = 2 }
  if (TH === 'het') { S.trial = 0; S.bought = 0 }
  if (TH === 'da-chep') { S.step = 2; S.chep = true }
  if (TH === 'nhap-loi') { S.step = 3; S.chep = true; S.code = 'NHIP-7Q2K-0000-ABCD'; S.err = true }
  if (TH === 'nhap-ok') { S.step = 3; S.chep = true; S.code = ''; S.ok = true; S.bought += 75; S.last = 75; S.hl.push(['Mã …9X4M', '14/12', 75]) }
  const bal = () => S.trial + S.bought
  const cur = () => PLANS.find((p) => p.id === S.plan)

  const isAssist = document.body.dataset.page === 'tro-ly-luot'
  const root = $('plans')

  /* ---------- khối số dư ---------- */
  function balanceHTML() {
    if (S.anon) return '<div class=gLogin><p class=gMsg>Đăng nhập để xem lượt. Tài khoản mới có 3 lượt thử.</p><button class=cta data-act=login>Tiếp tục với Google</button></div>'
    if (S.unlimited) return '<div class="gBal big"><b>Không giới hạn</b></div><p class=gSub style="margin-top:8px">Lượt Trợ lý không bị trừ.</p>'
    const n = bal(), low = n > 0 && n <= 2, none = n === 0
    const pct = Math.max(0, Math.min(100, Math.round((n / S.last) * 100)))
    const head = '<div class=gBal><b>' + n + '</b><span>lượt Trợ lý</span>' + (low ? '<em class=gTag>Sắp hết</em>' : '') + '</div>'
    if (none) return '<div class=gWarn>' + head + '<div class=gBar role=img aria-label="Hết lượt"><i style="width:0"></i></div></div><p class=gMsg>Đã hết lượt · Các phần khác của Nhịp vẫn dùng bình thường</p>'
    const sub = S.trial > 0 ? S.trial + ' lượt thử · ' + S.bought + ' lượt đã mua' : 'Lượt thử đã dùng hết · ' + S.bought + ' lượt đã mua'
    return '<div class="' + (low ? 'gWarn' : '') + '">' + head + '<div class=gBar role=img aria-label="Còn ' + pct + '% lượt của lần nạp gần nhất"><i style="width:' + pct + '%"></i></div></div><p class=gSub>' + sub + '</p>'
  }

  function calcHTML() {
    const r = (ic, t, v, free) => '<li>' + icon(ic) + '<span>' + t + '</span><b' + (free ? ' class=free' : '') + '>' + v + '</b></li>'
    return '<ul class=gRows>' + r('gChat', 'Nhờ Trợ lý một lần', '1 lượt') + r('gImg', 'Gửi kèm ảnh', '2 lượt') + r('check', 'Duyệt đề xuất', 'Miễn phí', true) + '</ul>'
  }

  function plansHTML() {
    return '<div class=gPlans role=radiogroup aria-label="Chọn gói">' + PLANS.map((p) =>
      '<button class=gPlan role=radio data-act=plan data-id="' + p.id + '" aria-checked="' + (S.plan === p.id) + '">' +
      '<span class=ck>' + icon('check') + '</span>' +
      '<span class=nm>' + p.name + '</span><span class=pr>' + fmtVnd(p.priceVnd) + '</span><span class=cr>' + p.credits + ' lượt</span>' +
      '<span class=nt>' + p.note + '</span><span class=pc>~' + perCredit(p) + 'đ/lượt</span><span class=ex>Không hết hạn</span>' +
      '<span class=sv>' + (p.id === bestId ? 'Rẻ hơn ' + savingsPct(p) + '% mỗi lượt' : '') + '</span></button>').join('') + '</div>'
  }

  function msgText() {
    const p = cur()
    return 'Chào Nhịp, mình muốn mua gói ' + p.name + ' (' + fmtVnd(p.priceVnd) + ', ' + p.credits + ' lượt). Mã tài khoản: ' + CODE + '.'
  }

  function stepsHTML() {
    if (S.anon) return '<div class=gLogin><button class=cta data-act=login>Đăng nhập để mua</button><p class=gHint>Cần mã tài khoản để cộng lượt.</p></div>'
    const st = (n) => (S.ok ? 'done' : S.step === n ? 'cur' : S.step > n ? 'done' : '')
    const num = (n) => '<span class=gN>' + (st(n) === 'done' ? icon('check') : n) + '</span>'
    const li = (n, title, body) => '<li class="' + st(n) + '"' + (st(n) === 'cur' ? ' aria-current=step' : '') + '>' + num(n) + '<h3>' + title + '</h3><div class=gBd>' + body + '</div></li>'
    const s1 = '<p class=gQ>“' + esc(msgText()) + '”</p><button class="cta" data-act=copy>' + (S.chep ? 'Chép lại' : 'Chép lời nhắn') + '</button>'
    const s2 = '<a class="mtTx acc" href="#threads" data-act=threads>Mở Threads' + icon('gExt') + '</a><p class=gHint>Trả lời trong 24 giờ, kèm cách chuyển khoản</p>'
    const s3 = '<form class="gCode' + (S.err ? ' bad' : '') + '" data-act=redeem novalidate><input id=gIn type=text inputmode=text autocapitalize=characters autocomplete=off spellcheck=false placeholder="NHIP-XXXX-XXXX-XXXX" aria-label="Mã nhận được" value="' + esc(S.code) + '"' + (S.err ? ' aria-invalid=true aria-describedby=gErr' : '') + '><button class="cta" type=submit>Thêm lượt</button></form>' +
      (S.err ? '<p class=gErr id=gErr role=alert>Mã không đúng hoặc đã được dùng.</p>' : '') +
      (S.ok ? '<p class=gOk role=status>' + icon('check') + 'Đã thêm 75 lượt</p>' : '')
    return '<ol class=gSteps style="list-style:none;margin:0;padding:0">' + li(1, 'Chép lời nhắn', s1) + li(2, 'Nhắn Nhịp qua Threads', s2) + li(3, 'Nhập mã nhận được', s3) + '</ol>'
  }

  function refundHTML() {
    return '<ul class=gRf><li>Chưa dùng, trong 7 ngày: hoàn đủ</li><li>Dùng một phần, trong 30 ngày: hoàn phần còn lại</li><li>Lỗi do Nhịp: tự trả lượt</li></ul>' +
      '<button class=gTg data-act=more aria-expanded="' + S.more + '" aria-controls=gMore><span>Chi tiết</span>' + icon('gR') + '</button>' +
      '<ul class="gRf more" id=gMore' + (S.more ? '' : ' hidden') + '>' + REFUND_MORE.map((t) => '<li>' + t + '</li>').join('') + '</ul>'
  }

  function histHTML() {
    const rows = ['<li><em>Lượt thử khi đăng ký</em><b>+3</b></li>'].concat(S.hl.map(([c, d, n]) => '<li><em>' + c + '<small>' + d + '</small></em><b>+' + n + '</b></li>'))
    return '<button class="gTg plain" data-act=hist aria-expanded="' + S.hist + '" aria-controls=gHist><span>Lịch sử nạp</span>' + icon('gR') + '</button>' +
      '<ul class=gHist id=gHist' + (S.hist ? '' : ' hidden') + '>' + rows.join('') + '</ul>'
  }

  const panel = (label, html, id) => '<section class=gP' + (id ? ' id=' + id : '') + ' aria-label="' + label + '">' + (label && !html.startsWith('<button class="gTg plain"') ? '<span class=gLb>' + label + '</span>' : '') + html + '</section>'

  function renderPlans() {
    const left = panel('Lượt Trợ lý', balanceHTML(), 'gBalP') + panel('Cách tính lượt', calcHTML()) + panel('Hoàn tiền', refundHTML(), 'gRef')
    const right = panel('Chọn gói', plansHTML()) + panel('Cách mua', stepsHTML(), 'gBuy') + (S.anon ? '' : panel('Lịch sử nạp', histHTML(), 'gHistP'))
    root.innerHTML =
      '<header class=mtHead><div><h1>Gói và lượt</h1></div></header>' +
      '<div class=gCols><div class=gCol>' + left + '</div><div class=gCol>' + right + '</div></div>' +
      '<p class=gFoot><a href="#chinh-sach">Chính sách</a><span aria-hidden=true>·</span><a href="#dieu-khoan">Điều khoản</a></p>'
  }

  /* ---------- Trợ lý: mô phỏng tĩnh ---------- */
  function renderAssist() {
    const n = TH === 'het' ? 0 : TH === 'sap-het' ? 2 : 26
    const chip = n === 0 ? '<a class="aChip warm" href="goi-moi.html">Hết lượt' + icon('gR') + '</a>'
      : n <= 2 ? '<a class="aChip warm" href="goi-moi.html">Còn ' + n + ' · Xem gói' + icon('gR') + '</a>'
      : '<span class=aChip>' + n + ' lượt</span>'
    const comp = n === 0
      ? '<div class=aOut><h3>Đã hết lượt Trợ lý</h3><p>Các phần khác của Nhịp vẫn dùng bình thường.</p><div class=row><a class=cta href="goi-moi.html">Xem gói</a><button class=mtTx data-act=recheck>Kiểm tra lại lượt</button></div></div>'
      : '<div class=aComp><div class=ph>Nhờ Trợ lý xếp lại buổi chiều…</div><button class=snd aria-label="Gửi">' + icon('gSend') + '</button></div>'
    root.innerHTML =
      '<div style="height:14px"></div>' +
      '<div class=aWrap><section class="gP aPanel" aria-label="Trợ lý"><div class=aHead><h2>Trợ lý</h2>' + chip + '</div>' +
      '<div class=aThread><div class="aMsg me">Chiều nay mình còn 2 tiếng, nên làm gì trước?</div>' +
      '<div class="aMsg ai">Bạn nên xong bản nháp chương 3 trước, rồi chạy bộ nhẹ lúc 17:30. Mình đã đề xuất hai việc, bạn duyệt giúp nhé.</div></div>' + comp + '</section></div>'
  }

  /* ---------- sự kiện ---------- */
  function say(msg) { notify(msg); const b = $('toast').querySelector('button'); b && b.remove() }
  function redraw(focusSel) {
    const y = scrollY
    renderPlans(); scrollTo(0, y)
    if (focusSel) { const e = root.querySelector(focusSel); e && e.focus({ preventScroll: true }) }
  }
  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-act]'); if (!t) return
    const a = t.dataset.act
    if (a === 'plan') { S.plan = t.dataset.id; S.ok = false; redraw('.gPlan[aria-checked=true]') }
    else if (a === 'copy') {
      if (navigator.clipboard) navigator.clipboard.writeText(msgText()).catch(() => {})
      S.chep = true; if (S.step < 2) S.step = 2; redraw('[data-act=threads]'); say('Đã chép')
    }
    else if (a === 'threads') { e.preventDefault(); if (S.step < 3) S.step = 3; redraw('#gIn') }
    else if (a === 'more') { S.more = !S.more; redraw('[data-act=more]') }
    else if (a === 'hist') { S.hist = !S.hist; redraw('[data-act=hist]') }
    else if (a === 'login') say('Mở trang đăng nhập Google')
    else if (a === 'recheck') say('Chưa có lượt mới')
  })
  root.addEventListener('submit', (e) => {
    e.preventDefault()
    const v = $('gIn').value.trim().toUpperCase(); S.code = v
    if (!/^NHIP-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(v) || v.endsWith('0000-ABCD')) { S.err = true; S.ok = false; redraw('#gIn'); return }
    const p = cur(); S.err = false; S.ok = true; S.code = ''; S.bought += p.credits; S.last = p.credits; S.step = 3
    S.hl.push(['Mã …' + v.slice(-4), '14/12', p.credits]); redraw(); say('Đã thêm ' + p.credits + ' lượt')
    const ok = root.querySelector('.gOk'); if (ok) ok.lastChild.textContent = 'Đã thêm ' + p.credits + ' lượt'
  })
  root.addEventListener('input', (e) => { if (e.target.id === 'gIn') { S.code = e.target.value; if (S.err) { S.err = false; root.querySelector('.gCode').classList.remove('bad'); const m = $('gErr'); m && m.remove() } } })

  if (isAssist) renderAssist(); else renderPlans()
  if (P.get('canh') && typeof scenes !== 'undefined' && scenes[P.get('canh')]) { scene = P.get('canh'); refreshDay() }
  if (TH === 'nhap-ok') say('Đã thêm 75 lượt')
})()
