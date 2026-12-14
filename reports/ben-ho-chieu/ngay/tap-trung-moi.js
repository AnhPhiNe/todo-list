/* Nhịp · Tập trung (mockup 14/12/2026)
 * Thử trạng thái: ?th=chua-bat-dau | tu-do | dang-chay | tam-dung | cho-nghi | dem-them | nghi | het-nghi | xong-phien | doi-viec
 * Cảnh: ?canh=dawn|day|rain|night · ?dong=1 giữ đồng hồ đứng yên (ảnh chụp).
 * Theo reports/tap-trung-2026-12-14/ra-soat.md: đủ 10 đề xuất. Chạy trên khung chung như Lịch và Hộp việc. */
;(() => {
  Object.assign(icons, {
    sliders: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4',
    pause: 'M8 5v14M16 5v14',
    play: 'M7 4l13 8-13 8Z',
    bell: 'M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20a2 2 0 0 0 4 0',
    bellOff: 'M6 9a6 6 0 0 1 9-5M18 9c0 6 2 7 2 7H4M10 20a2 2 0 0 0 4 0M3 3l18 18',
    swap: 'M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7',
    pen: 'M4 20h4l10-10-4-4L4 16Z',
    stop: 'M6 6h12v12H6Z',
  })

  const P = mobileParams
  const KEY = P.get('th') || 'chua-bat-dau'
  const FREEZE = P.get('dong') === '1'
  const D = NHIP_MAU.tinhHuong('binh-thuong')
  const NOW = D.now
  const lab = (id) => D.labels.find((l) => l.id === id) || { name: 'Chưa có nhãn', color: '#b9b3c6' }
  const byTitle = (s) => D.tasks.find((t) => t.title.startsWith(s))
  const T1 = byTitle('Gửi email cho thầy'), T2 = byTitle('Nộp bảng chấm công')
  const WALK = D.tasks.find((t) => t.status === 'scheduled' && t.start > NOW)
  const mm = (s) => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0')
  const hm = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0')
  const PRESETS = [[25, 5], [50, 10], [90, 15]]
  const MODES = [['hoi', 'Hỏi mình'], ['nghi', 'Tự nghỉ'], ['dem', 'Đếm thêm']]

  const S = {
    phase: 'idle', task: T1, paused: false, left: 0, total: 0, over: 0, grace: 10,
    work: 25, brk: 5, mode: 'hoi', bell: true, quick: false, ask: null, worked: 0,
    sessions: [
      { at: 550, title: 'Ôn chương 4 Giải tích', min: 25, label: 'hoc' },
      { at: 845, title: 'Chuẩn bị slide thuyết trình nhóm', min: 50, label: 'doan' },
    ],
    goal: 120,
  }
  const preset = {
    'chua-bat-dau': {},
    'tu-do': { task: null },
    'dang-chay': { phase: 'work', left: 1104, total: 1500 },
    'tam-dung': { phase: 'work', left: 1104, total: 1500, paused: true },
    'cho-nghi': { phase: 'grace', left: 0, total: 1500, grace: 7 },
    'dem-them': { phase: 'over', left: 0, total: 1500, over: 432 },
    nghi: { phase: 'break', left: 220, total: 300 },
    'het-nghi': { phase: 'breakEnd', left: 0, total: 300 },
    'xong-phien': { phase: 'done', worked: 25 },
    'doi-viec': { phase: 'work', left: 1104, total: 1500, ask: T2 },
  }
  Object.assign(S, preset[KEY] || {})
  if (S.phase === 'idle') { S.left = S.work * 60; S.total = S.work * 60 }
  if (P.get('canh') && typeof scenes !== 'undefined' && scenes[P.get('canh')]) { scene = P.get('canh'); refreshDay() }

  const running = () => ['work', 'grace', 'over'].includes(S.phase)
  const active = () => running() || S.phase === 'break' || S.phase === 'breakEnd'
  const sum = () => S.sessions.reduce((s, x) => s + x.min, 0)
  const tname = () => (S.task ? S.task.title : 'Tập trung tự do')

  /* ---------- phần dùng chung: Hôm nay + Tiếp theo ---------- */
  function todayHTML() {
    const live = running() ? { live: 1, title: tname(), min: Math.max(1, Math.round((S.total - S.left + S.over) / 60)), label: S.task?.labelId } : null
    const rows = (live ? [live] : []).concat(S.sessions.slice().reverse())
    const total = sum() + (live ? live.min : 0)
    const pct = Math.min(100, Math.round((total / S.goal) * 100))
    return '<div class=fxCardHead><h2>Hôm nay</h2><b>' + total + ' phút</b></div>' +
      '<ul class=fxSess>' + rows.map((x) => '<li' + (x.live ? ' class=live' : '') + '><i style="background:' + (x.label ? lab(x.label).color : '#b9b3c6') + '"></i><span>' + esc(x.title) + '</span><time>' + (x.live ? 'đang chạy' : hm(x.at)) + ' · ' + x.min + 'p</time></li>').join('') + '</ul>' +
      '<div class=fxGoal><span>Chỉ tiêu ' + S.goal + ' phút/ngày</span><em>' + pct + '%</em></div><div class=fxLine><i style="width:' + pct + '%"></i></div>'
  }
  function nextHTML() {
    if (!WALK) return ''
    return '<div class=fxCardHead><h2>Tiếp theo</h2><b>' + hm(WALK.start) + '</b></div>' +
      '<p class=fxNextT><i style="background:' + lab(WALK.labelId).color + '"></i>' + esc(WALK.title) + '</p><p class=fxNextM>' + WALK.duration + ' phút · ' + esc(lab(WALK.labelId).name) + '</p>' +
      '<button class=fxBtn data-act=pickNext>' + icon('focus') + 'Tập trung việc này</button>'
  }

  /* ---------- vẽ ---------- */
  const status = () => {
    const mins = Math.ceil(S.left / 60)
    switch (S.phase) {
      case 'idle': return S.task ? S.work + ' phút làm, ' + S.brk + ' phút nghỉ. Sẵn sàng thì bắt đầu.' : 'Không cần chọn việc. Cứ bắt đầu và tập trung.'
      case 'work': return S.paused ? 'Đang tạm dừng. Nhấn Space để tiếp tục.' : 'Còn ' + mins + ' phút. Chỉ một việc này thôi.'
      case 'grace': return 'Hết giờ làm. Nghỉ ' + S.brk + ' phút nhé?'
      case 'over': return 'Bạn đang flow, đã làm thêm ' + Math.floor(S.over / 60) + ' phút. Nghỉ khi thấy đủ.'
      case 'break': return S.paused ? 'Đang tạm dừng giờ nghỉ.' : 'Đứng dậy, uống nước, nhìn xa một chút.'
      case 'breakEnd': return 'Hết giờ nghỉ. Sẵn sàng làm tiếp?'
    }
    return ''
  }
  const clockText = () => (S.phase === 'over' ? '+' + mm(S.over) : S.phase === 'grace' ? '00:00' : mm(S.left))
  const lineW = () => {
    if (S.phase === 'grace') return (S.grace / 10) * 100
    if (S.phase === 'over') return 100
    return S.total ? ((S.total - S.left) / S.total) * 100 : 0
  }
  const btn = (act, label, ic, cls = '') => '<button class="fxBtn ' + cls + '" data-act="' + act + '">' + (ic ? icon(ic) : '') + label + '</button>'
  const cta = (act, label, ic) => '<button class=cta data-act="' + act + '">' + icon(ic) + label + '</button>'

  const roundCta = (act, label, ic) => '<button class="fxRound fill" data-act="' + act + '" aria-label="' + label + '"><span>' + icon(ic) + '</span><em>' + label + '</em></button>'
  const roundBtn = () => '<button class=fxRound data-act=pause aria-label="' + (S.paused ? 'Tiếp tục' : 'Tạm dừng') + '"><span>' + icon(S.paused ? 'play' : 'pause') + '</span><em>' + (S.paused ? 'Tiếp tục' : 'Tạm dừng') + '</em></button>'
  const side = (act, label, ic) => '<button class="fxRound side" data-act="' + act + '" aria-label="' + label + '"><span>' + icon(ic) + '</span><em>' + label + '</em></button>'
  const optsBtn = () => side('opts', 'Tùy chọn', 'more')
  function controls() {
    let l = '', m = '', r = optsBtn()
    switch (S.phase) {
      case 'idle': l = side('quick', 'Ghi nhanh', 'pen'); m = roundCta('start', 'Bắt đầu', 'play'); break
      case 'work': l = side('end', 'Kết thúc', 'stop'); m = roundBtn(); break
      case 'grace': l = side('end', 'Kết thúc', 'stop'); m = roundCta('breakNow', 'Nghỉ ngay', 'play'); r = side('flow', 'Làm tiếp', 'focus'); break
      case 'over': l = side('end', 'Kết thúc', 'stop'); m = roundCta('breakNow', 'Nghỉ ngay', 'play'); break
      case 'break': l = side('skip', 'Bỏ qua nghỉ', 'next'); m = roundBtn(); break
      case 'breakEnd': l = side('end', 'Kết thúc', 'stop'); m = roundCta('again', 'Làm tiếp ' + S.work + 'p', 'play'); break
    }
    return '<div class=fxDeck>' + l + m + r + '</div>'
  }
  function extras() { return '' }

  function doneView() {
    const t = S.task, nx = T2
    const q = t ? '<h2 class=fxQ>“' + esc(t.title) + '” xong chưa?</h2>' : '<h2 class=fxQ>Xong một phiên tự do.</h2>'
    return '<div class=fxDone>' + q + '<p class=fxStatus>Bạn vừa tập trung ' + S.worked + ' phút.</p>' +
      '<div class=fxCtrl>' + (t ? cta('doneTask', 'Xong việc này', 'check') : cta('idle', 'Phiên mới', 'play')) + '</div>' +
      '<div class="fxCtrl sub">' + (t ? btn('again', 'Làm tiếp ' + S.work + ' phút') + btn('later', 'Để sau') + btn('resched', 'Xếp lại giờ') : btn('end2', 'Đóng')) + '</div>' +
      '<p class=fxSuggest>Tiếp theo: <b>' + esc(nx.title) + '</b> · ' + nx.duration + ' phút <button class="fxBtn acc" data-act=startNext>Bắt đầu</button></p></div>'
  }

  function render() {
    const el = $('focus')
    el.className = 'fx ph-' + S.phase + (S.phase === 'break' || S.phase === 'breakEnd' ? ' brk' : '') + (S.paused ? ' paused' : '')
    const idle = S.phase === 'idle'
    const canPick = idle || S.phase === 'done'
    const taskLine = '<div class=fxTask2>' + (S.task ? '<span><i style="background:' + lab(S.task.labelId).color + '"></i>' + esc(S.task.title) + '</span>' : '<span><i class=free></i>Tập trung tự do</span>') +
      (canPick ? '<button class=fxSwap data-act=pick>' + icon('swap') + (S.task ? 'Đổi việc' : 'Chọn việc') + '</button>' : '') + '</div>'
    let main
    if (S.phase === 'done') main = taskLine.replace(/.*/s, '') + doneView()
    else {
      main = taskLine +
        '<div class=fxClock role=timer aria-live=off id=fxClock>' + clockText() + '</div>' +
        '<div class=fxLine id=fxBar><i style="width:' + lineW() + '%"></i></div>' +
        (S.ask
          ? '<div class=fxAsk><p>Đang tập trung “' + esc(S.task?.title || 'tự do') + '”. Đổi sang “' + esc(S.ask.title) + '”?</p><div>' + btn('swapYes', 'Đổi', '', 'acc') + btn('swapNo', 'Giữ phiên hiện tại') + '</div></div>'
          : '<p class=fxStatus id=fxStatus>' + status() + '</p>') +
        '<div class=fxCtrl>' + controls() + '</div>'
      if (idle) {
        main += '<div class=fxOpts><div class=fxRow role=group aria-label="Độ dài phiên">' +
          PRESETS.map(([w, b]) => '<button data-act=len data-w="' + w + '" data-b="' + b + '" aria-pressed="' + (S.work === w && S.brk === b) + '">' + w + '</button>').join('') +
          '<button data-act=custom aria-pressed="' + !PRESETS.some(([w, b]) => w === S.work && b === S.brk) + '">Tùy chỉnh</button></div>' +
          '</div>'
      }
    }
    const showExtras = S.phase !== 'done'
    el.innerHTML = '<div class=fxWrap><div class=fxMain>' + main +
      
      (S.quick && showExtras ? '<form class=fxQuick id=fxQuick autocomplete=off><input id=fxQuickIn aria-label="Ghi nhanh vào Hộp việc" placeholder="Vừa nghĩ ra điều gì? Thả vào Hộp việc"><button class="fxBtn acc">Thả vào</button></form>' : '') +
      '</div>' +
      '<div class=fxRail role=complementary aria-label="Hôm nay và tiếp theo"><section class=fxCard>' + todayHTML() + '</section><section class=fxCard>' + nextHTML() + '</section></div></div>'
    if (S.quick) $('fxQuickIn')?.focus()
    sync()
  }

  function sync() {
    document.title = (running() || S.phase === 'break' ? clockText() + ' · ' : '') + 'Nhịp · Tập trung'
    try {
      if (running()) localStorage.setItem('nhipPhien', JSON.stringify({ title: tname(), mode: S.phase === 'over' ? 'over' : 'work', base: S.phase === 'over' ? S.over : S.left, ts: Date.now(), paused: S.paused }))
      else localStorage.removeItem('nhipPhien')
    } catch {}
  }

  /* ---------- đồng hồ ---------- */
  function startWork() { S.phase = 'work'; S.paused = false; S.total = S.work * 60; S.left = S.total; S.over = 0; S.ask = null; render() }
  function startBreak() { S.phase = 'break'; S.paused = false; S.total = S.brk * 60; S.left = S.total; S.over = 0; render() }
  function workEnded() {
    S.worked = Math.round((S.total + S.over) / 60)
    if (S.mode === 'nghi') { S.left = 0; startBreak(); notify('Hết giờ làm. Nghỉ ' + S.brk + ' phút.', () => {}) }
    else if (S.mode === 'dem') { S.phase = 'over'; S.over = 0; render() }
    else { S.phase = 'grace'; S.grace = 10; S.left = 0; render() }
  }
  function tick() {
    if (FREEZE || S.paused) return
    if (S.phase === 'work') { S.left--; if (S.left <= 0) workEnded(); else upd() }
    else if (S.phase === 'grace') { S.grace--; if (S.grace <= 0) startBreak(); else upd() }
    else if (S.phase === 'over') { S.over++; if (S.bell && S.over % 900 === 0) notify('Bạn đã flow ' + S.over / 60 + ' phút. Nhớ nghỉ mắt nhé.', () => {}); upd() }
    else if (S.phase === 'break') { S.left--; if (S.left <= 0) { S.phase = 'breakEnd'; S.left = 0; render() } else upd() }
  }
  function upd() {
    if ($('fxClock')) $('fxClock').textContent = clockText()
    if ($('fxBar')) $('fxBar').firstElementChild.style.width = lineW() + '%'
    if ($('fxStatus')) $('fxStatus').textContent = status()
    document.title = clockText() + ' · Nhịp · Tập trung'
  }
  setInterval(tick, 1000)

  function endSession() {
    S.worked = Math.max(1, Math.round((S.total - (S.phase === 'work' ? S.left : 0) + S.over) / 60)) || S.worked
    if (S.phase === 'break' || S.phase === 'breakEnd') S.worked = S.worked || S.work
    S.phase = 'done'; S.paused = false; S.ask = null; S.quick = false
    render()
  }
  const back = (msg, undo) => { S.phase = 'idle'; S.left = S.work * 60; S.total = S.left; S.over = 0; render(); if (msg) notify(msg, undo || (() => {})) }

  /* ---------- hành động ---------- */
  function pickTask() {
    const list = [{ title: null }].concat([T1, T2].concat(D.tasks.filter((t) => t.status === 'inbox' && t !== T1 && t !== T2).slice(0, 4)))
    show('Chọn việc', '<p class=quiet>Phiên sẽ gắn với việc bạn chọn.</p><ul class=fxPick>' + list.map((t, i) =>
      '<li><button data-pk="' + i + '"><i style="background:' + (t.title ? lab(t.labelId).color : '#b9b3c6') + '"></i><span>' + (t.title ? esc(t.title) : 'Tập trung tự do') + '</span>' + (t.title ? '<small>' + t.duration + ' phút</small>' : '') + '</button></li>').join('') + '</ul>')
    document.querySelectorAll('[data-pk]').forEach((b) => (b.onclick = () => {
      const t = list[+b.dataset.pk]; closePanel(); S.task = t.title ? t : null; render(); notify(t.title ? 'Đã chọn “' + t.title + '”' : 'Tập trung tự do', () => {})
    }))
  }
  function customSheet() {
    show('Tùy chỉnh', '<p class=quiet>Chọn số phút làm và nghỉ cho các phiên sau.</p>' +
      '<div class=fxFields><label>Làm (phút)<input id=cw type=number min=5 max=180 value="' + S.work + '" inputmode=numeric></label><label>Nghỉ (phút)<input id=cb type=number min=1 max=60 value="' + S.brk + '" inputmode=numeric></label></div>' +
      '<div class=fxSheetAct><button class=cta id=cgo>Dùng</button><button class=fxBtn onclick="closePanel()">Hủy</button></div>')
    $('cgo').onclick = () => {
      const w = Math.min(180, Math.max(5, +$('cw').value || 25)), b = Math.min(60, Math.max(1, +$('cb').value || 5))
      S.work = w; S.brk = b; closePanel(); back(); notify('Phiên ' + w + ' phút, nghỉ ' + b + ' phút', () => {})
    }
  }
  function optsSheet() {
    const running = S.phase === 'work' || S.phase === 'break'
    show('Tùy chọn', '<div class=fxOptGrp><h3>Ghi nhanh</h3><form class=fxQuick id=fxQuick autocomplete=off><input id=fxQuickIn aria-label="Ghi nhanh vào Hộp việc" placeholder="Vừa nghĩ ra điều gì? Thả vào Hộp việc"><button class="fxBtn acc">Thả vào</button></form></div>' +
      '<div class="fxOptGrp fxMobOnly"><h3>Hôm nay</h3><button class=fxBtn data-act=sheet>' + icon('cal') + S.sessions.length + ' phiên · xem chi tiết</button></div>' +
      '<div class=fxOptGrp><h3>Khi hết giờ</h3><div class="fxRow when" role=group>' + MODES.map(([k, n]) => '<button data-act=mode data-k="' + k + '" aria-pressed="' + (S.mode === k) + '">' + n + '</button>').join('') + '</div>' +
      '<p class=quiet>' + ({ hoi: 'Đợi 10 giây để bạn chọn nghỉ hay làm tiếp.', nghi: 'Tự chuyển sang giờ nghỉ.', dem: 'Đồng hồ đếm thêm khi bạn đang flow.' }[S.mode] || '') + '</p></div>' +
      '<div class=fxOptGrp><h3>Chuông báo</h3><div class=fxRow role=group><button data-act=bellSet data-v=1 aria-pressed="' + S.bell + '">Bật</button><button data-act=bellSet data-v=0 aria-pressed="' + !S.bell + '">Tắt</button></div></div>' +
      (running ? '<div class=fxOptGrp><h3>Phiên này</h3><button class="fxBtn" data-act=plus5>' + icon('plus') + 'Thêm 5 phút</button></div>' : ''))
    wire($('content'))
  }
  function sheet() {
    show('Phiên hôm nay', '<section class="fxCard flat">' + todayHTML() + '</section><section class="fxCard flat">' + nextHTML() + '</section>')
    wire($('content'))
  }
  function resched() {
    const slots = ['Hôm nay 19:00', 'Hôm nay 20:15', 'Mai 08:00']
    show('Xếp lại giờ', '<p class=quiet>Chọn giờ trống cho “' + esc(S.task?.title || '') + '”.</p><ul class=fxPick>' + slots.map((s, i) => '<li><button data-sl="' + i + '"><span>' + s + '</span><small>' + (S.task?.duration || 15) + ' phút</small></button></li>').join('') + '</ul>')
    document.querySelectorAll('[data-sl]').forEach((b) => (b.onclick = () => { const s = slots[+b.dataset.sl]; closePanel(); S.task = null; back('Đã xếp lại vào ' + s) }))
  }
  function quickAdd(text) {
    const t = { id: 'q' + Date.now(), title: text, labelId: null, duration: 15, status: 'inbox' }
    D.tasks.push(t); S.quick = false; closePanel(); render()
    notify('Đã thả vào Hộp việc', () => { D.tasks.splice(D.tasks.indexOf(t), 1) })
  }

  const act = {
    start: startWork,
    pause: () => { S.paused = !S.paused; render() },
    end: endSession, end2: () => back(),
    breakNow: startBreak, flow: () => { S.phase = 'over'; S.over = 0; render() },
    skip: () => { back('Đã bỏ qua giờ nghỉ') },
    again: startWork, idle: () => back(),
    plus5: () => {
      closePanel()
      if (S.phase === 'work' || S.phase === 'break') { S.left += 300; S.total += 300; render(); notify('Đã thêm 5 phút', () => { S.left -= 300; S.total -= 300 }) }
      else notify('Chưa có phiên nào đang chạy', () => {})
    },
    bell: () => { S.bell = !S.bell; render(); notify(S.bell ? 'Chuông bật' : 'Chuông tắt', () => { S.bell = !S.bell }) },
    quick: () => { optsSheet(); setTimeout(() => $('fxQuickIn')?.focus(), 60) },
    pick: pickTask, custom: customSheet, sheet,
    len: (b) => { S.work = +b.dataset.w; S.brk = +b.dataset.b; S.left = S.total = S.work * 60; render() },
    opts: optsSheet,
    bellSet: (b) => { S.bell = b.dataset.v === '1'; optsSheet() },
    mode: (b) => { S.mode = b.dataset.k; render(); optsSheet(); notify('Khi hết giờ: ' + MODES.find((m) => m[0] === S.mode)[1], () => {}) },
    doneTask: () => { const t = S.task; t.status = 'done'; S.sessions.push({ at: NOW, title: t.title, min: S.worked, label: t.labelId }); S.task = null; back('Đã đánh dấu xong “' + t.title + '”', () => { t.status = 'scheduled' }) },
    later: () => { const t = S.task; S.sessions.push({ at: NOW, title: t.title, min: S.worked, label: t.labelId }); S.task = null; back('Để sau: “' + t.title + '” vẫn ở Hộp việc') },
    resched,
    startNext: () => { S.task = T2; S.work = 15; S.brk = 5; startWork() },
    pickNext: () => {
      closePanel()
      if (active()) { S.ask = WALK; render() } else { S.task = WALK; render(); notify('Đã chọn “' + WALK.title + '”', () => {}) }
    },
    swapYes: () => { const t = S.ask; S.sessions.push({ at: NOW, title: tname(), min: Math.max(1, Math.round((S.total - S.left) / 60)), label: S.task?.labelId }); S.task = t; S.ask = null; startWork(); notify('Đã đổi sang “' + t.title + '”', () => {}) },
    swapNo: () => { S.ask = null; render() },
  }
  function wire(root) {
    root.onclick = (e) => {
      const b = e.target.closest('[data-act]'); if (!b || !act[b.dataset.act]) return
      act[b.dataset.act](b)
    }
  }
  wire($('focus'))
  document.addEventListener('submit', (e) => {
    if (e.target.id !== 'fxQuick') return
    e.preventDefault(); const v = $('fxQuickIn').value.trim(); if (v) quickAdd(v)
  })
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || e.target.closest('input,textarea,button,select,dialog')) return
    if (S.phase === 'work' || S.phase === 'break') { e.preventDefault(); act.pause() }
  })
  render()
})()
