/* Nhịp · Cài đặt (mockup 14/12/2026)
 * Theo reports/cai-dat-2026-12-14/ra-soat.md, đề xuất 1–10 (11 chỉ để tích hợp).
 * Chọn mục: ?muc=tai-khoan | khong-gian | nhac-nho | tap-trung | du-lieu | tro-ly-nho | ho-tro
 * Thử trạng thái: ?th=chua-dang-nhap | loi-dong-bo | mua | nhac-tat | nhap | nho-trong.  Cảnh: ?canh=dawn|day|rain|night.
 * Hôm nay là Chủ nhật 13/12/2026, 17:45. Lựa chọn cảnh lưu ở localStorage 'nhip-mock-canh'. */
;(() => {
  Object.assign(icons, {
    cdBack: 'M15 6l-6 6 6 6',
    cdBell: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15ZM10 21h4',
    cdData: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3ZM4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6',
    cdChat: 'M4 5h16v11H10l-4 4v-4H4Z',
    cdDown: 'M12 4v11M7 11l5 5 5-5M5 20h14',
    cdUp: 'M12 16V5M7 9l5-5 5 5M5 20h14',
    cdRefresh: 'M20 12a8 8 0 1 1-2.5-5.8M20 4v5h-5',
    cdBug: 'M9 7a3 3 0 0 1 6 0v1H9ZM7 10h10v4a5 5 0 0 1-10 0ZM3 11h4M17 11h4M3 17h4M17 17h4M12 10v9',
    cdKey: 'M3 7h18v10H3ZM7 11h.1M11 11h.1M15 11h.1M8 14h8',
    cdGuide: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3Z',
    cdCal: 'M3 6h18v15H3ZM8 3v5M16 3v5M3 11h18',
    cdSync: 'M4 12a8 8 0 0 1 13.5-5.8M20 4v5h-5M20 12a8 8 0 0 1-13.5 5.8M4 20v-5h5',
  })

  const P = mobileParams
  const TH = P.get('th') || ''
  const narrow = () => matchMedia('(max-width:1100px)').matches
  const mobile = () => matchMedia('(max-width:840px)').matches
  const SECTIONS = [
    ['tai-khoan', 'Tài khoản', 'user'], ['khong-gian', 'Không gian', 'wind'], ['nhac-nho', 'Nhắc nhở', 'cdBell'],
    ['tap-trung', 'Tập trung', 'focus'], ['du-lieu', 'Dữ liệu', 'cdData'], ['tro-ly-nho', 'Trợ lý nhớ', 'spark'], ['ho-tro', 'Hỗ trợ', 'cdChat'],
  ]
  const SLUGS = SECTIONS.map((s) => s[0])
  const nameOf = (s) => SECTIONS.find((x) => x[0] === s)[1]

  /* ---------- trạng thái ---------- */
  const store = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v) } catch {} }
  const load = (k) => { try { return localStorage.getItem(k) } catch { return null } }
  const AUTO = 'sunset' // 17:45 chiều → Hoàng hôn
  const sceneKeys = ['dawn', 'day', 'rain', 'sunset', 'night']
  const urlScene = P.get('canh')
  let pick = sceneKeys.includes(urlScene) ? urlScene : TH === 'mua' ? 'rain' : sceneKeys.includes(load('nhip-mock-canh')) ? load('nhip-mock-canh') : 'auto'
  let fx = ['full', 'light', 'off'].includes(load('nhip-mock-hieu-ung')) ? load('nhip-mock-hieu-ung') : 'full'

  const mq = P.get('muc')
  const S = {
    muc: SLUGS.includes(mq) ? mq : null,
    login: TH !== 'chua-dang-nhap',
    syncErr: TH === 'loi-dong-bo',
    name: '',
    remind: TH === 'nhac-tat' ? { on: false, habit: false, brief: false, badge: false } : { on: true, habit: true, brief: true, badge: true },
    ahead: 10, briefAt: '07:00',
    goal: '1g', sess: '25', rest: '5', autoRest: true, bell: true,
    imp: TH === 'nhap',
    gcal: true, gcalMore: false,
    mem: TH === 'nho-trong' ? [] : [['Thích học buổi sáng', 'sở thích'], ['Không xếp việc sau 22:00', 'luật'], ['Đang ôn IELTS', 'sở thích'], ['Chủ nhật nghỉ nhẹ', 'luật'], ['Gọi mình là An', 'sở thích']],
    forget: false,
  }
  const eff = () => S.muc || 'tai-khoan'

  /* ---------- nhỏ ---------- */
  const tell = (msg) => { notify(msg, () => {}); const b = $('toast').querySelector('button'); if (b) b.remove() }
  const toggle = (id, on, label, extra = '') =>
    '<button class="cdRow cdSw" role=switch aria-checked="' + on + '" data-sw="' + id + '"' + extra + '><span class=lb>' + label + '</span><span class=trk aria-hidden=true><i></i></span></button>'
  const opts = (key, list, cur, label) =>
    '<div class=cdFld><span class=mtEy id="l-' + key + '">' + label + '</span><div class=mtOpts role=group aria-labelledby="l-' + key + '">' +
    list.map(([v, t]) => '<button type=button data-opt="' + key + '" data-v="' + v + '" aria-pressed="' + (String(v) === String(cur)) + '">' + t + '</button>').join('') + '</div></div>'
  const link = (ic, label, attrs, tail = '', cls = '') =>
    '<button class="cdRow cdGo' + cls + '" ' + attrs + '>' + icon(ic) + '<span class=lb>' + label + '</span>' + tail + '<span class=ch>' + icon('next') + '</span></button>'

  /* ---------- cảnh và hiệu ứng ---------- */
  function applyScene() {
    const key = pick === 'auto' ? AUTO : pick
    if (scene !== key) { scene = key; refreshDay() }
  }
  function applyFx() {
    const c = $('spark')
    c.style.display = fx === 'off' ? 'none' : ''
    c.style.opacity = fx === 'light' ? '.35' : ''
    if ((fx === 'off') === motion) changeMotion()
  }
  const SCENES = [['auto', 'Tự động theo giờ'], ['dawn', 'Bình minh'], ['day', 'Ban ngày'], ['rain', 'Mưa'], ['sunset', 'Hoàng hôn'], ['night', 'Đêm']]
  const tile = ([k, label]) => {
    const on = pick === k
    const pv = k === 'auto'
      ? '<span class="pv slice">' + ['dawn', 'day', 'sunset', 'night'].map((s) => '<i style="background-image:url(' + art[s] + ')"></i>').join('') + '</span>'
      : '<span class=pv style="background-image:url(' + art[k] + ')"></span>'
    return '<button class=cdTile data-scene="' + k + '" aria-pressed="' + on + '">' + pv + (on ? '<span class=ok>' + icon('check') + '</span>' : '') + '<span class=nm>' + label + '</span></button>'
  }

  /* ---------- các mục ---------- */
  const sync = () => S.syncErr
    ? '<p class="cdSync warn"><i></i>Đồng bộ tạm gián đoạn</p>'
    : '<p class=cdSync><i></i>Đã đồng bộ 17:40</p>'
  const SEC = {
    'tai-khoan': () => {
      if (!S.login) {
        return '<div class=cdOut><p>Đăng nhập để đồng bộ giữa các thiết bị.</p><button class=cta data-act=login>Tiếp tục với Google</button></div>'
      }
      const nm = S.name.trim() || 'An'
      return '<div class=cdMe><span class=cdAv aria-hidden=true>' + nm.charAt(0).toUpperCase() + '</span><div><b id=cdNm>' + esc(nm) + '</b><small>an@example.com</small>' + sync() + '</div>' +
        (S.syncErr ? '<button class=mtTx data-act=retry>Thử lại</button>' : '') + '</div>' +
        '<div class=cdRows>' + link('spark', 'Còn 26 lượt Trợ lý', 'data-href="#goi"') + '</div>' +
        '<label class="cdFld cdName"><span class=mtEy>Tên gọi</span><input id=cdNameIn value="' + esc(S.name) + '" placeholder="An" maxlength=30 autocomplete=off></label>' +
        '<div class=cdEnd><button class=mtTx data-act=logout>Đăng xuất</button></div>' +
        '<div class="cdEnd cdDanger"><button class="mtTx dng" data-act=del>Xóa tài khoản…</button></div>'
    },
    'khong-gian': () =>
      '<div class=cdTiles>' + SCENES.map(tile).join('') + '</div>' +
      '<div class=cdSplit>' + opts('fx', [['full', 'Đầy đủ'], ['light', 'Nhẹ'], ['off', 'Tắt']], fx, 'Hiệu ứng') + '</div>',
    'nhac-nho': () => {
      const r = S.remind, dim = !r.on
      const t = (id, label) => toggle(id, r[id], label, id !== 'on' && dim ? ' disabled' : '')
      return '<div class=cdRows>' + t('on', 'Cho phép nhắc') + '<div class="cdSub' + (dim ? ' dim' : '') + '">' + t('habit', 'Nhắc thói quen') + t('brief', 'Bản tin sáng') + t('badge', 'Số trên biểu tượng') + '</div></div>' +
        (dim ? '' :
          opts('ahead', [[0, '0'], [5, '5'], [10, '10'], [15, '15'], [30, '30p']], S.ahead, 'Nhắc trước (phút)') +
          (r.brief ? opts('briefAt', ['06:30', '07:00', '07:30', '08:00'].map((x) => [x, x]), S.briefAt, 'Giờ bản tin') : '') +
          '<div class=cdEnd><button class=mtTx data-act=test>' + icon('cdBell') + 'Gửi thử</button></div>')
    },
    'tap-trung': () =>
      opts('goal', [['30p', '30p'], ['1g', '1g'], ['1g30', '1g30'], ['2g', '2g']], S.goal, 'Chỉ tiêu mỗi ngày') +
      opts('sess', [['25', '25'], ['45', '45'], ['50', '50p']], S.sess, 'Phiên') +
      opts('rest', [['5', '5'], ['10', '10'], ['15', '15p']], S.rest, 'Nghỉ') +
      '<div class=cdRows>' + toggle('autoRest', S.autoRest, 'Tự nghỉ') + toggle('bell', S.bell, 'Chuông báo xong phiên') + '</div>' +
      '<p class=cdNote>' + icon('cdSync') + 'Đồng bộ theo tài khoản</p>',
    'du-lieu': () =>
      '<div class=cdRows>' +
      link('cdDown', 'Tải bản sao lưu', 'data-act=backup') +
      link('cdUp', 'Nhập từ tệp', 'data-act=import') +
      (S.imp ? importHTML() : '') +
      link('cdRefresh', 'Làm mới', 'data-act=reset') + '</div>' +
      '<div class="cdRows cdGc"><div class="cdRow cdGcRow">' + icon('cdCal') + '<span class=lb>Google Calendar</span>' +
      '<span class=cdGcR>' + (S.gcal ? '<span class=cdOn><i></i>Đã kết nối</span><button class=mtTx data-act=gcalOff>Ngắt</button>' : '<span class=cdOff>Chưa kết nối</span><button class="mtTx acc" data-act=gcalOn>Kết nối</button>') + '</span>' + '</div>' +
      (S.gcal ? '<button class=cdMoreBtn data-act=gcalMore aria-expanded="' + S.gcalMore + '">Chi tiết<span class=ch>' + icon('next') + '</span></button>' + (S.gcalMore ? '<p class=cdDetail>Nhịp chỉ đọc giờ bận trong 14 ngày tới để tránh xếp trùng. Không sửa hay xóa sự kiện của bạn.</p>' : '') : '') + '</div>' +
      '<p class=cdFoot>Dữ liệu của bạn chỉ dùng để chạy Nhịp · <a href="#chinh-sach">Chính sách</a> · <a href="#dieu-khoan">Điều khoản</a></p>',
    'tro-ly-nho': () => {
      if (!S.mem.length) return '<p class=cdEmpty>Trợ lý chưa nhớ điều gì.</p>'
      return '<ul class=cdMem>' + S.mem.map((m, i) => '<li><span class=tx>' + esc(m[0]) + '</span><em>' + m[1] + '</em><button class=cdX data-act=forgetOne data-i="' + i + '" aria-label="Quên: ' + esc(m[0]) + '" title="Quên">' + icon('x') + '</button></li>').join('') + '</ul>' +
        '<div class="cdEnd cdDanger"><button class="mtTx dng" data-act=forgetAll>' + (S.forget ? 'Bấm lần nữa để quên hết' : 'Quên hết') + '</button></div>'
    },
    'ho-tro': () =>
      '<div class=cdRows>' + link('cdChat', 'Góp ý', 'data-act=help data-m="Cảm ơn bạn, mình đã mở hộp góp ý (bản thử)."') +
      link('cdBug', 'Báo lỗi gấp', 'data-act=help data-m="Đã mở báo lỗi gấp (bản thử)."') +
      link('cdKey', 'Phím tắt', 'data-act=keys', '', ' deskOnly') +
      link('cdGuide', 'Hướng dẫn bắt đầu', 'data-act=help data-m="Đã mở hướng dẫn bắt đầu (bản thử)."') + '</div>',
  }
  function importHTML() {
    const rows = [['Việc', 48], ['Thói quen', 6], ['Mục tiêu', 4], ['Nhật ký', 21], ['Phiên tập trung', 132], ['Nhãn', 5]]
    return '<div class=cdImp><p class=mtEy>nhip-sao-luu-2026-12-13.json</p><ul>' + rows.map(([a, n]) => '<li><span>' + a + '</span><b>' + n + '</b></li>').join('') + '</ul>' +
      '<div class=cdImpAct><button class=cta data-act=impGo>Thay dữ liệu</button><button class=mtTx data-act=impNo>Hủy</button></div></div>'
  }

  /* ---------- khung ---------- */
  function head() {
    if (narrow() && S.muc) return '<header class="mtHead cdHead"><button class=cdBk data-act=back aria-label="Quay lại Cài đặt">' + icon('cdBack') + '<span>Cài đặt</span></button><h1>' + nameOf(S.muc) + '</h1></header>'
    return '<header class="mtHead cdHead"><h1>Cài đặt</h1></header>'
  }
  function navHTML() {
    return '<div class=cdNav role=navigation aria-label="Các mục cài đặt">' + SECTIONS.map(([s, n, ic]) =>
      '<button class="cdN' + (!narrow() && eff() === s ? ' sel' : '') + '" data-muc="' + s + '"' + (!narrow() && eff() === s ? ' aria-current=true' : '') + '>' + icon(ic) + '<span>' + n + '</span><span class=ch>' + icon('next') + '</span></button>').join('') + '</div>'
  }
  function paneHTML() { return '<section class=cdPane id=cdPane aria-label="' + nameOf(eff()) + '"><h2>' + nameOf(eff()) + '</h2>' + SEC[eff()]() + '</section>' }

  function render(focus) {
    const y = scrollY
    $('cd').className = narrow() ? (S.muc ? 'sub' : 'list') : 'wide'
    $('cd').innerHTML = head() + '<div class=cdCols>' + navHTML() + paneHTML() + '</div>'
    if (focus) { const e = $('cd').querySelector(focus); e && e.focus({ preventScroll: true }) }
    scrollTo(0, y)
    urlSync()
  }
  function urlSync() {
    const q = new URLSearchParams()
    if (S.muc) q.set('muc', S.muc)
    for (const k of ['th', 'canh']) if (P.get(k)) q.set(k, P.get(k))
    history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : ''))
  }
  const part = () => { $('cdPane').innerHTML = '<h2>' + nameOf(eff()) + '</h2>' + SEC[eff()]() }

  /* ---------- việc ---------- */
  function delSheet() {
    show('Xóa tài khoản',
      '<div class="cdSheet mtForm"><p>Mọi dữ liệu trên các thiết bị sẽ mất, không khôi phục được.</p>' +
      '<label><span>Xác nhận</span><input id=delIn placeholder="Gõ XÓA để xác nhận" autocomplete=off></label>' +
      '<div class=cdSheetAct><button class="cta dng" id=delGo disabled>Xóa vĩnh viễn</button><button class=mtTx data-act=close>Hủy</button></div></div>')
    const i = $('delIn'), b = $('delGo')
    i.oninput = () => { b.disabled = i.value.trim().toUpperCase() !== 'XÓA' }
    i.onkeydown = (e) => { if (e.key === 'Enter' && !b.disabled) b.click() }
    b.onclick = () => { closePanel(); tell('Đã gửi yêu cầu xóa tài khoản') }
    setTimeout(() => i.focus(), 60)
  }
  function resetSheet() {
    show('Làm mới',
      '<div class="cdSheet"><div class=cdRows>' +
      '<button class="cdRow cdGo" data-act=resetDo data-v="trắng">' + icon('plus') + '<span class=lb>Trang trắng</span></button>' +
      '<button class="cdRow cdGo" data-act=resetDo data-v="mẫu">' + icon('book') + '<span class=lb>Dữ liệu mẫu</span></button></div>' +
      '<div class=cdSheetAct><button class=mtTx data-act=close>Hủy</button></div></div>')
  }
  function keysSheet() {
    const k = [['N', 'Thêm việc'], ['Ctrl K', 'Tìm việc'], ['Ctrl Z', 'Hoàn tác'], ['Esc', 'Đóng bảng']]
    show('Phím tắt', '<div class=cdSheet><ul class=cdKeys>' + k.map(([a, b]) => '<li><kbd>' + a + '</kbd><span>' + b + '</span></li>').join('') + '</ul></div>')
  }

  function onClick(e) {
    const a = e.target.closest('[data-act],[data-muc],[data-scene],[data-opt],[data-sw],[data-href]')
    if (!a) return
    const d = a.dataset
    if (d.muc) { S.muc = d.muc; render(narrow() ? null : '[data-muc="' + d.muc + '"]'); if (narrow()) scrollTo(0, 0); return }
    if (d.href) { tell('Mở trang Gói (bản thử)'); return }
    if (d.scene) {
      const prev = pick
      pick = d.scene; store('nhip-mock-canh', pick === 'auto' ? null : pick); applyScene(); part()
      const lb = SCENES.find((s) => s[0] === pick)[1]
      notify('Cảnh: ' + lb, () => { pick = prev; store('nhip-mock-canh', pick === 'auto' ? null : pick); applyScene(); part() })
      return
    }
    if (d.opt) {
      const k = d.opt, v = d.v
      if (k === 'fx') { fx = v; store('nhip-mock-hieu-ung', v); applyFx() }
      else if (k === 'ahead') S.ahead = +v
      else S[k] = v
      part(); return
    }
    if (d.sw) {
      const k = d.sw
      if (['autoRest', 'bell'].includes(k)) S[k] = !S[k]; else S.remind[k] = !S.remind[k]
      part(); const el = $('cdPane').querySelector('[data-sw="' + k + '"]'); el && el.focus({ preventScroll: true }); return
    }
    switch (d.act) {
      case 'back': S.muc = null; render(); scrollTo(0, 0); break
      case 'close': closePanel(); break
      case 'login': S.login = true; part(); tell('Đã đăng nhập bằng Google'); break
      case 'logout': { S.login = false; part(); tell('Đã đăng xuất'); break }
      case 'retry': S.syncErr = false; part(); tell('Đã đồng bộ lại'); break
      case 'del': delSheet(); break
      case 'test': tell('Đã gửi một nhắc nhở thử'); break
      case 'backup': tell('Đã tải nhip-sao-luu-2026-12-13.json'); break
      case 'import': S.imp = !S.imp; part(); break
      case 'impNo': S.imp = false; part(); break
      case 'impGo': S.imp = false; part(); notify('Đã thay dữ liệu từ tệp', () => {}); break
      case 'reset': resetSheet(); break
      case 'resetDo': closePanel(); notify('Đã làm mới: ' + d.v, () => {}); break
      case 'gcalOff': S.gcal = false; S.gcalMore = false; part(); notify('Đã ngắt Google Calendar', () => { S.gcal = true; part() }); break
      case 'gcalOn': S.gcal = true; part(); tell('Đã kết nối Google Calendar'); break
      case 'gcalMore': S.gcalMore = !S.gcalMore; part(); break
      case 'forgetOne': {
        const i = +d.i, it = S.mem[i]
        S.mem.splice(i, 1); S.forget = false; part()
        notify('Đã quên: ' + it[0], () => { S.mem.splice(i, 0, it); part() }); break
      }
      case 'forgetAll':
        if (!S.forget) { S.forget = true; part(); clearTimeout(S.ft); S.ft = setTimeout(() => { S.forget = false; if (eff() === 'tro-ly-nho') part() }, 4000); break }
        { const all = S.mem.slice(); S.mem = []; S.forget = false; part(); notify('Trợ lý đã quên hết', () => { S.mem = all; part() }) }
        break
      case 'help': tell(d.m); break
      case 'keys': keysSheet(); break
    }
  }
  $('cd').addEventListener('click', onClick)
  $('content').addEventListener('click', onClick)
  $('cd').addEventListener('change', (e) => {
    if (e.target.id !== 'cdNameIn') return
    S.name = e.target.value.trim()
    const nm = S.name || 'An'
    $('cdNm') && ($('cdNm').textContent = nm); const av = document.querySelector('.cdAv'); av && (av.textContent = nm.charAt(0).toUpperCase())
    const who = document.querySelector('aside .who b'); who && (who.textContent = nm)
    tell(S.name ? 'Đã lưu tên gọi' : 'Dùng tên Google')
  })
  $('cd').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'cdNameIn') e.target.blur() })
  matchMedia('(max-width:1100px)').addEventListener('change', () => { render() })

  /* ---------- khởi động ---------- */
  render()
  applyScene(); applyFx()
})()
