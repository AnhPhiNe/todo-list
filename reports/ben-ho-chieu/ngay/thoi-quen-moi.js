/* Nhịp · Thói quen (mockup 14/12/2026)
 * Thử trạng thái: ?th=dang-lam | trong | xong-het | tam-dung | ngay-co-dinh | chi-tiet | form | form-sua | tam-dung-chon | luu-tru | thieu-buoi
 * Chọn thói quen: ?h=1 (số thứ tự, từ 1). Mobile: có ?h= hoặc trạng thái chọn sẵn thì mở thẳng màn chi tiết.
 * Cảnh: ?canh=dawn|day|rain|night.
 * Theo reports/thoi-quen-2026-12-14/ra-soat.md: đề xuất 1–9 và 11 (đề xuất 10 chỉ là việc tích hợp, ghi ở cuối file).
 * Chạy trên khung chung như Mục tiêu. Dữ liệu mẫu khớp kiểu Habit trong src/store/types.ts, thêm days, rest, pausedUntil, archived. */
;(() => {
  Object.assign(icons, {
    hbLeft: 'M15 6l-6 6 6 6',
    hbPen: 'M4 20h4l10-10-4-4L4 16Z',
    hbMoon: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z',
    hbPlay: 'M8 5l11 7-11 7Z',
    hbBox: 'M3 6h18v4H3ZM5 10v9h14v-9M10 14h4',
    hbBack: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5',
    hbTrash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13',
    hbBell: 'M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15ZM10 21h4',
  })

  const P = mobileParams
  const KEY = P.get('th') || 'dang-lam'
  const D = NHIP_MAU.tinhHuong('binh-thuong')
  const HC = [['#8fb8ff', 'Xanh trời'], ['#7fd6b8', 'Bạc hà'], ['#f4cf6b', 'Nắng'], ['#f6a07e', 'Đào'], ['#b79cf2', 'Oải hương'], ['#f28fb8', 'Hồng']]
  const hcol = (h) => h.col || HC[(h.id - 1) % HC.length][0]
  const lab = (id) => D.labels.find((l) => l.id === id) || { name: 'Cá nhân', color: '#b9b3c6' }

  /* ---------- ngày tháng: số ngày kể từ 1/1/1970 (UTC), tuần bắt đầu từ thứ Hai ---------- */
  const MS = 864e5
  const num = (s) => { const [y, m, d] = s.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / MS) }
  const dt = (n) => new Date(n * MS)
  const p2 = (n) => String(n).padStart(2, '0')
  const dd = (n) => p2(dt(n).getUTCDate()) + '/' + p2(dt(n).getUTCMonth() + 1)
  const dow = (n) => (((n + 3) % 7) + 7) % 7 // 0 = thứ Hai … 6 = chủ nhật
  const WD = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']
  const WDL = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ nhật']
  const short = (n) => WD[dow(n)] + ' ' + dd(n)

  // Hôm nay là Chủ nhật 13/12/2026. Riêng trạng thái "thiếu buổi" lấy thứ Sáu 11/12 để còn ngày làm bù.
  const TODAY = num(KEY === 'thieu-buoi' ? '2026-12-11' : '2026-12-13')
  const MON0 = TODAY - dow(TODAY) // thứ Hai của tuần hiện tại
  const wkStart = (w) => MON0 - 7 * (11 - w) // w = 0..11, 11 là tuần hiện tại
  const wkOf = (n) => 11 - Math.floor((MON0 - n + 6) / 7) // tuần (0..11) của một ngày; ngoài khoảng thì <0

  /* ---------- dữ liệu mẫu, sinh có định trước ---------- */
  const rng = (seed) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  let uid = 0
  const GOALS = ['Hoàn thành đồ án tốt nghiệp', 'Đạt IELTS 7.0', 'Chạy được 10 km']
  // hist: số buổi của các tuần trước, tuần gần nhất đứng đầu (11 tuần). cur: 7 ký tự T2…CN, x = đã làm.
  function mkH(o) {
    const h = Object.assign({ id: ++uid, name: '', per: 3, days: null, time: '', goal: -1, label: 'canhan', log: new Set(), rest: new Set(), pauseFrom: null, pauseUntil: null, archivedOn: null }, o)
    const rand = rng(h.id * 7919 + 13)
    const cand = h.days || [0, 1, 2, 3, 4, 5, 6]
    ;(o.hist || []).forEach((cnt, k) => {
      const w = 10 - k
      const pool = cand.slice()
      for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]] }
      pool.slice(0, cnt).forEach((d) => h.log.add(wkStart(w) + d))
    })
    ;(o.cur || '').split('').forEach((c, d) => { if (c === 'x' && MON0 + d <= TODAY) h.log.add(MON0 + d) })
    delete h.hist; delete h.cur
    return h
  }
  const MAKE = {
    ielts: () => mkH({ name: 'Học từ vựng IELTS', per: 6, time: '07:00', goal: 1, label: 'hoc', hist: [6, 6, 6, 6, 6, 5, 6, 6, 4, 6, 6], cur: 'x.xxxxx' }),
    nuoc: () => mkH({ name: 'Uống đủ 2 lít nước', per: 7, time: '08:00', label: 'canhan', hist: [7, 7, 6, 7, 7, 7, 5, 7, 7, 6, 7], cur: 'xxxxxxx' }),
    sach: () => mkH({ name: 'Đọc sách 20 phút', per: 5, time: '21:30', label: 'hoc', hist: [5, 5, 5, 6, 5, 3, 5, 5, 5, 4, 5], cur: 'x.xx.x.' }),
    chay: () => mkH({ name: 'Chạy bộ 30 phút', per: 3, days: [0, 2, 4], time: '06:00', goal: 2, label: 'sk', hist: [3, 3, 3, 3, 3, 3, 2, 3, 3, 2, 3], cur: 'x.x.x..' }),
    thien: () => mkH({ name: 'Thiền 10 phút', per: 4, time: '', label: 'canhan', hist: [4, 4, 5, 3, 4, 4, 4, 2, 4, 4, 3], cur: 'x.x.x.x' }),
    nhatky: () => mkH({ name: 'Viết nhật ký', per: 3, time: '20:30', label: 'canhan', hist: [3, 3, 2, 3, 4, 3, 3, 3, 1, 3, 3], cur: 'x.x....' }),
    guitar: () => mkH({ name: 'Tập guitar', per: 3, time: '19:00', label: 'canhan', hist: [3, 2, 3, 3, 3, 1, 3, 3, 2, 3, 3], cur: 'x......', pauseFrom: num('2026-12-09'), pauseUntil: num('2026-12-20') }),
    boi: () => mkH({ name: 'Bơi buổi sáng', per: 3, time: '06:30', label: 'sk', archivedOn: num('2026-11-02'), hist: [0, 0, 0, 0, 2, 3, 3, 3, 2, 3, 3] }),
    excel: () => mkH({ name: 'Ôn Excel', per: 2, time: '', label: 'viec', archivedOn: num('2026-11-23'), hist: [0, 0, 1, 2, 2, 2, 2, 1, 2, 2, 2] }),
  }
  const ORDER = ['ielts', 'nuoc', 'sach', 'chay', 'thien', 'nhatky', 'guitar', 'boi', 'excel']
  const EX = [
    { name: 'Uống đủ 2 lít nước', per: 7, days: null, sub: 'Mỗi ngày', label: 'canhan' },
    { name: 'Đọc sách 20 phút', per: 5, days: null, sub: '5 buổi mỗi tuần', label: 'hoc' },
    { name: 'Chạy bộ 30 phút', per: 3, days: [0, 2, 4], sub: 'T2 · T4 · T6', label: 'sk' },
  ]

  /* ---------- trạng thái ---------- */
  const S = { hs: [], sel: null, mob: false, open: {} }
  const byKey = (k) => S.hs.find((h) => h.key === k)
  S.hs = ORDER.map((k) => { const h = MAKE[k](); h.key = k; return h })
  if (KEY === 'thieu-buoi') {
    const h = byKey('sach'); [...h.log].forEach((n) => { if (n >= MON0) h.log.delete(n) }); ;[0, 2].forEach((d) => h.log.add(MON0 + d))
    ;['nhatky', 'thien'].forEach((k) => { const x = byKey(k); [...x.log].forEach((n) => { if (n > TODAY) x.log.delete(n) }) })
  }
  const PRESET = {
    trong: () => { S.hs = [] },
    'xong-het': () => { ;['sach', 'nhatky'].forEach((k) => byKey(k).log.add(TODAY)); S.sel = byKey('ielts').id },
    'tam-dung': () => { S.sel = byKey('guitar').id; S.open.paused = true; S.mob = true },
    'ngay-co-dinh': () => { S.sel = byKey('chay').id; S.open.rest = true; S.mob = true },
    'chi-tiet': () => { S.sel = byKey('ielts').id; S.mob = true },
    'luu-tru': () => { S.sel = byKey('boi').id; S.open.arch = true },
    'thieu-buoi': () => { S.sel = byKey('sach').id; S.mob = true },
  }
  ;(PRESET[KEY] || (() => {}))()
  if (P.get('h') && S.hs.length) { S.sel = S.hs[Math.max(0, Math.min(S.hs.length - 1, +P.get('h') - 1 || 0))].id; S.mob = true }

  /* ---------- tính toán ---------- */
  const sel = () => S.hs.find((h) => h.id === S.sel) || null
  const paused = (h) => !!h.pauseUntil && h.pauseFrom <= TODAY && TODAY <= h.pauseUntil
  const status = (h) => h.archivedOn ? 'arch' : paused(h) ? 'paused' : (h.days && !h.days.includes(dow(TODAY))) || h.rest.has(TODAY) ? 'rest' : 'act'
  const doneToday = (h) => h.log.has(TODAY)
  function cell(h, n) {
    if (n > TODAY) return 'future'
    if (h.log.has(n)) return 'done'
    if (h.archivedOn && n >= h.archivedOn) return 'na'
    if (h.days && !h.days.includes(dow(n))) return 'rest'
    if (h.rest.has(n)) return 'rest'
    if (h.pauseUntil && n >= h.pauseFrom && n <= h.pauseUntil) return 'rest'
    return 'miss'
  }
  // trạng thái tuần w: số buổi cần, đã làm, ngày còn lại (kể cả hôm nay)
  function week(h, w) {
    const s = wkStart(w)
    let avail = 0, c = 0, left = 0
    for (let d = 0; d < 7; d++) {
      const n = s + d
      const sched = !h.days || h.days.includes(d)
      const off = h.rest.has(n) || (h.pauseUntil && n >= h.pauseFrom && n <= h.pauseUntil) || (h.archivedOn && n >= h.archivedOn)
      if (h.log.has(n)) { c++; avail++; continue }
      if (!sched || off) continue
      avail++
      if (n >= TODAY) left++
    }
    const scheduledOnly = h.days ? avail : Math.min(h.per, avail)
    const need = scheduledOnly
    const st = need === 0 ? 'skip' : c >= need ? 'met' : (w === 11 && left >= need - c) ? 'open' : (w === 11 ? 'short' : 'miss')
    return { need, c, left, st }
  }
  function streak(h) {
    let s = 0
    for (let w = 11; w >= 0; w--) {
      const i = week(h, w)
      if (i.st === 'met') s++
      else if (i.st === 'skip' || (w === 11 && i.st !== 'met')) continue
      else break
    }
    return s
  }
  function rate30(h, back = 0) {
    let d = 0, e = 0
    for (let n = TODAY - back - 29; n <= TODAY - back; n++) {
      const c = cell(h, n)
      if (c === 'na') continue
      if (c === 'done') d++
      if (c === 'done' || c === 'miss' || (c === 'rest' && h.days && h.days.includes(dow(n)) && !h.rest.has(n))) e++
    }
    const want = h.days ? e : Math.round((e * h.per) / 7)
    return want ? Math.min(100, Math.round((d / want) * 100)) : 0
  }
  const metWeeks = (h, a, b) => { let c = 0; for (let w = a; w <= b; w++) if (week(h, w).st === 'met') c++; return c }
  const delta = (d, unit, cmp) => {
    const full = d === 0 ? 'Như ' + cmp : (d > 0 ? 'Tăng ' : 'Giảm ') + Math.abs(d) + unit + ' so với ' + cmp
    const cls = d > 0 ? 'up' : d < 0 ? 'dn' : 'eq', ar = d > 0 ? '↑' : d < 0 ? '↓' : '='
    return '<em class="nlDl ' + cls + '" title="' + full + '" aria-label="' + full + '">' + ar + (d ? ' ' + Math.abs(d) + (unit === '%' ? '%' : '') : '') + '</em>'
  }
  function missDay(h) {
    const miss = Array(7).fill(0), tot = Array(7).fill(0)
    for (let n = wkStart(0); n < TODAY; n++) {
      const c = cell(h, n)
      if (c === 'done') tot[dow(n)]++
      if (c === 'miss') { miss[dow(n)]++; tot[dow(n)]++ }
    }
    let best = -1
    for (let d = 0; d < 7; d++) if (miss[d] >= 4 && miss[d] / tot[d] >= 0.4 && (best < 0 || miss[d] > miss[best])) best = d
    return best
  }
  const freq = (h) => h.days ? h.days.map((d) => WD[d]).join(' · ') : h.per === 7 ? 'Mỗi ngày' : h.per + ' buổi/tuần'
  function sentence(h) {
    const st = status(h)
    if (st === 'arch') return 'Đã lưu trữ. Lịch sử vẫn được giữ, khôi phục lúc nào cũng được.'
    if (st === 'paused') return 'Đang tạm dừng. Những ngày này không tính vào tuần nào.'
    const i = week(h, 11)
    if (i.st === 'skip' || i.st === 'met') return ''
    if (i.st === 'open') return 'Tuần này còn ' + i.left + ' ngày, làm thêm ' + (i.need - i.c) + ' buổi là đủ.'
    return 'Tuần này được ' + i.c + '/' + i.need + '. Sang tuần mới mình bắt đầu lại nhẹ nhàng nhé.'
  }
  const dot = (h) => '<i class=dot style="background:' + lab(h.label).color + '"></i>'
  const wkTxt = (h) => { const i = week(h, 11); return 'Tuần này ' + i.c + '/' + i.need }
  const wkNum = (h) => { const i = week(h, 11); return i.c + '/' + i.need }
  const groups = () => {
    const act = S.hs.filter((h) => status(h) === 'act')
    const by = (a, b) => (a.time || 'z').localeCompare(b.time || 'z')
    return {
      morning: act.filter((h) => h.time && h.time < '12:00').sort(by),
      evening: act.filter((h) => h.time && h.time >= '12:00').sort(by),
      any: act.filter((h) => !h.time),
      rest: S.hs.filter((h) => status(h) === 'rest'),
      paused: S.hs.filter((h) => status(h) === 'paused'),
      arch: S.hs.filter((h) => status(h) === 'arch'),
    }
  }
  const todayCount = () => { const a = S.hs.filter((h) => status(h) === 'act'); return [a.filter(doneToday).length, a.length] }
  const groupOf = (h) => { const s = status(h); return s === 'act' ? null : s === 'rest' ? 'rest' : s === 'paused' ? 'paused' : 'arch' }

  /* ---------- mảnh HTML ---------- */
  const tx = (act, label, ic, extra = '') => '<button class="mtTx ' + extra + '" data-act="' + act + '">' + (ic ? icon(ic) : '') + '<span>' + label + '</span></button>'
  const cellBtn = (h, n, big) => {
    const c = cell(h, n), w = wkOf(n), wi = week(h, w < 0 ? 0 : w)
    const cls = 'hbC ' + c + (c === 'done' && wi.st !== 'met' && wi.st !== 'skip' ? ' lite' : '') + (n === TODAY ? ' today' : '')
    const txt = c === 'done' ? 'đã làm' : c === 'rest' ? 'ngày nghỉ' : c === 'miss' ? 'chưa làm' : c === 'future' ? 'chưa tới' : 'đã lưu trữ'
    return '<button class="' + cls + '" data-act=cell data-id="' + h.id + '" data-n="' + n + '"' + (c === 'future' || c === 'na' ? ' disabled' : '') + ' title="' + WD[dow(n)] + ' ' + dd(n) + ' · ' + txt + (c === 'done' ? ' · bấm để bỏ' : c === 'miss' ? (n === TODAY ? ' · bấm để ghi' : ' · bấm để ghi bù') : '') + '" aria-label="' + WD[dow(n)] + ' ' + dd(n) + ', ' + txt + '" aria-pressed="' + (c === 'done') + '"><span>' + (big && c === 'done' ? icon('check') : '') + '</span></button>'
  }
  const cells7 = (h) => { let s = ''; for (let d = 0; d < 7; d++) s += cellBtn(h, MON0 + d); return s }

  function row(h) {
    const st = status(h), on = h.id === S.sel
    let left, sub, end = ''
    if (st === 'act') {
      left = '<button class="hbTick' + (doneToday(h) ? ' on' : '') + '" data-act=tick data-id="' + h.id + '" aria-pressed="' + doneToday(h) + '" aria-label="' + (doneToday(h) ? 'Bỏ đánh dấu xong ' : 'Đánh dấu xong ') + esc(h.name) + '"><span>' + icon('check') + '</span></button>'
      sub = wkNum(h) + (h.time ? ' · ' + h.time : '')
    } else {
      left = '<span class=hbTickNa aria-hidden=true>' + icon(st === 'rest' ? 'hbMoon' : st === 'paused' ? 'pause' : 'hbBox') + '</span>'
      sub = st === 'rest' ? (h.days ? 'Hôm nay nghỉ · ' : 'Hôm nay nghỉ · ') + wkNum(h) : st === 'paused' ? 'Tạm dừng đến ' + short(h.pauseUntil) : 'Lưu trữ ' + dd(h.archivedOn)
    }
    end = st === 'arch' ? tx('restore" data-id="' + h.id, 'Khôi phục', 'hbBack', 'acc hbRestore') : '<div class=hbCells role=group aria-label="Tuần này">' + cells7(h) + '</div>'
    return '<li class="hbRow' + (on ? ' sel' : '') + (st === 'act' ? '' : ' off') + '" style="--acc:' + hcol(h) + ';--accInk:#1b1630">' + left +
      '<button class=hbPick data-act=pick data-id="' + h.id + '" aria-current="' + on + '"><span class=tx><b>' + esc(h.name) + '</b><small>' + esc(sub) + '</small></span>' + icon('next') + '</button>' + end + '</li>'
  }
  const weekHd = () => '<div class=hbWkHd><span>Tuần này · ' + dd(MON0) + ' – ' + dd(MON0 + 6) + '</span><span class=hbLet>' + WD.map((l, d) => '<i' + (MON0 + d === TODAY ? ' class=today' : '') + '>' + l + '</i>').join('') + '</span></div>'
  function listHTML() {
    const g = groups(), [dn, tot] = todayCount()
    const sec = (title, arr) => arr.length ? '<h3 class=hbGrp>' + title + '</h3><ul class=mtItems>' + arr.map(row).join('') + '</ul>' : ''
    const fold = (key, title, arr) => arr.length ? '<div class=mtDoneBox><button class=mtDoneTog data-act=fold data-k="' + key + '" aria-expanded="' + !!S.open[key] + '"><span class=ch>' + icon('next') + '</span>' + title + '<em>' + arr.length + '</em></button>' +
      (S.open[key] ? '<ul class=mtItems>' + arr.map(row).join('') + '</ul>' : '') + '</div>' : ''
    let h = weekHd()
    if (tot && dn === tot) h += '<p class=hbAll>' + icon('check') + '<span>Hôm nay xong hết rồi. Bạn đã giữ nhịp trọn vẹn, nghỉ ngơi thôi.</span></p>'
    h += sec('Buổi sáng', g.morning) + sec('Chiều tối', g.evening) + sec('Lúc nào cũng được', g.any)
    if (!tot) h += '<p class=hbAll><span>Hôm nay không có thói quen nào cần làm.</span></p>'
    return h + '<div class=hbFolds>' + fold('rest', 'Hôm nay nghỉ', g.rest) + fold('paused', 'Đang tạm dừng', g.paused) + fold('arch', 'Đã lưu trữ', g.arch) + '</div>'
  }

  /* ---------- chi tiết ---------- */
  function gridHTML(h) {
    const m = { 0: 'T2', 2: 'T4', 4: 'T6', 6: 'CN' }
    let top = '<span></span>'
    for (let w = 0; w < 12; w++) {
      const s = wkStart(w), md = dt(s).getUTCDate(), first = md <= 7
      top += '<span class=hbMon>' + (first || w === 0 ? 'Th' + (dt(s + 6).getUTCMonth() + 1) : '') + '</span>'
    }
    let body = ''
    for (let d = 0; d < 7; d++) {
      body += '<span class=hbDay>' + (m[d] || '') + '</span>'
      for (let w = 0; w < 12; w++) body += cellBtn(h, wkStart(w) + d)
    }
    return '<div class=hbGrid style="--acc:' + hcol(h) + '" role=group aria-label="12 tuần gần nhất">' + top + body + '</div>'
  }
  function detailHTML() {
    const h = sel(), st = status(h), lb = lab(h.label)
    const i = week(h, 11), s = streak(h), r = rate30(h), rp = rate30(h, 30), m1 = metWeeks(h, 7, 10), m0 = metWeeks(h, 3, 6)
    const gl = h.goal >= 0 ? GOALS[h.goal] : null
    const meta = esc(freq(h)) + (h.time ? ' · nhắc ' + h.time : '') + (gl ? ' · giúp: <a class=hbGoal href="muc-tieu-moi.html?th=dang-di&g=' + (h.goal + 1) + '">' + esc(gl) + '</a>' : '')
    let stat = ''
    if (st === 'paused') stat = '<div class=hbStat><span>' + icon('pause') + 'Tạm dừng đến ' + short(h.pauseUntil) + '</span>' + tx('resume', 'Tiếp tục ngay', 'hbPlay', 'acc') + '</div>'
    else if (st === 'arch') stat = '<div class=hbStat><span>' + icon('hbBox') + 'Đã lưu trữ ngày ' + dd(h.archivedOn) + '</span>' + tx('restore" data-id="' + h.id, 'Khôi phục', 'hbBack', 'acc') + '</div>'
    else if (st === 'rest') stat = '<div class=hbStat><span>' + icon('hbMoon') + (h.rest.has(TODAY) ? 'Hôm nay nghỉ, không tính vào tuần' : 'Hôm nay không có lịch, nghỉ nhé') + '</span>' + (h.rest.has(TODAY) ? tx('unrest', 'Làm lại hôm nay', 'hbBack', 'acc') : '') + '</div>'
    const md = missDay(h)
    const tip = md >= 0 && st !== 'arch' ? '<p class=hbTip>' + icon('hbBell') + '<span>Hay lỡ ' + WDL[md] + '</span>' + tx('remind" data-d="' + md, 'Đặt nhắc', '', 'acc') + '</p>' : ''
    let acts = ''
    if (st === 'act') acts = (doneToday(h) ? '' : tx('rest', 'Nghỉ hôm nay', 'hbMoon', 'soft')) + tx('pauseSheet', 'Tạm dừng', 'pause', 'soft') + tx('edit', 'Sửa', 'hbPen', 'soft') + tx('archive', 'Lưu trữ', 'hbBox', 'soft')
    else if (st === 'rest') acts = tx('pauseSheet', 'Tạm dừng', 'pause', 'soft') + tx('edit', 'Sửa', 'hbPen', 'soft') + tx('archive', 'Lưu trữ', 'hbBox', 'soft')
    else if (st === 'paused') acts = tx('edit', 'Sửa', 'hbPen', 'soft') + tx('archive', 'Lưu trữ', 'hbBox', 'soft')
    else acts = tx('restore" data-id="' + h.id, 'Khôi phục', 'hbBack', 'soft')
    const wkM = '<div class=hbWkM><div class=hbWkM7>' + WD.map((l, d) => '<div><em' + (MON0 + d === TODAY ? ' class=today' : '') + '>' + l + '</em>' + cellBtn(h, MON0 + d, true) + '</div>').join('') + '</div></div>'
    return '<article class="mtDetail hbDetail" aria-label="Chi tiết thói quen">' +
      '<button class=mtBack data-act=back>' + icon('hbLeft') + 'Thói quen</button>' +
      '<header class=mtHd><p class=mtLab>' + dot(h) + esc(lb.name) + '</p><h2>' + esc(h.name) + '</h2><p class=hbMeta>' + meta + '</p>' + stat + '</header>' +
      '<section class="mtSec hbNums"><div class=hbNum><small>Giữ nhịp</small><b>' + s + '<span> tuần liền</span>' + (st === 'arch' ? '' : delta(m1 - m0, ' tuần', '4 tuần trước')) + '</b></div><div class=hbNum><small>30 ngày</small><b>' + r + '<span>%</span>' + (st === 'arch' ? '' : delta(r - rp, '%', '30 ngày trước')) + '</b></div></section>' +
      (sentence(h) && (st === 'paused' || (st !== 'arch' && (i.st !== 'met' && i.st !== 'skip'))) ? '<p class="hbSay soft">' + icon('leaf') + '<span>' + esc(sentence(h)) + '</span></p>' : '') +
      (st === 'arch' ? '' : '<section class="mtSec hbWkSec"><div class=mtSecHd><h3 class=mtEy>Tuần này</h3><span>' + i.c + '/' + i.need + ' buổi</span></div>' + wkM + '</section>') +
      '<section class=mtSec><div class=mtSecHd><h3 class=mtEy>12 tuần gần đây</h3></div>' + gridHTML(h) +
      tip + '</section>' +
      '<div class=mtActs>' + acts + '</div></article>'
  }

  /* ---------- màn trống ---------- */
  function emptyHTML() {
    return '<div class=mtEmpty><h2>Chưa có thói quen nào</h2><p>Thói quen là việc nhỏ bạn muốn làm đều đặn. Mỗi tuần chỉ cần đủ số buổi đã chọn, lỡ một ngày cũng không sao.</p>' +
      '<button class=cta data-act=newHabit>' + icon('plus') + 'Tạo thói quen đầu tiên</button>' +
      '<h3 class=mtEy>Hoặc bắt đầu từ một ví dụ</h3><ul class=mtItems>' + EX.map((e, i) => '<li><button class="mtRow hbEx" data-act=example data-i="' + i + '">' + dot(e) + '<span class=tx><b>' + e.name + '</b><small>' + e.sub + '</small></span>' + icon('next') + '</button></li>').join('') + '</ul></div>'
  }

  /* ---------- vẽ ---------- */
  function render() {
    const el = $('habits'), [dn, tot] = todayCount()
    el.className = (S.mob && sel() ? 'mtDet' : '') + (S.hs.length ? '' : ' mtNone')
    const sub = !S.hs.length ? 'Chưa có thói quen nào' : !tot ? 'Hôm nay không có thói quen nào cần làm' : dn === tot ? 'Hôm nay xong hết' : 'Hôm nay ' + dn + '/' + tot + ' · tuần này giữ nhịp'
    el.innerHTML = '<header class=mtHead><div><h1>Thói quen</h1><p class=mtSub>' + sub + '</p></div>' +
      (S.hs.length ? '<button class=mtNew data-act=newHabit>' + icon('plus') + 'Thói quen mới</button>' : '') + '</header>' +
      (S.hs.length
        ? '<div class=mtGrid><div class="mtList hbList" role=region aria-label="Thói quen hôm nay">' + listHTML() + '</div><div class=mtCol>' + (sel() ? detailHTML() : '') + '</div></div>'
        : '<div class=mtGrid><div class=mtList>' + emptyHTML() + '</div></div>')
  }

  /* ---------- hành động ---------- */
  const H = (b) => S.hs.find((h) => h.id === +b.dataset.id)
  function save(msg, undo) { render(); if (msg) notify(msg, () => { undo(); render() }) }
  function reveal(h) { const g = groupOf(h); if (g) S.open[g] = true }
  const nm = (h) => '“' + h.name + '”'
  function toggle(h, n, msgOn, msgOff) {
    const was = h.log.has(n)
    const wasRest = h.rest.has(n)
    if (was) h.log.delete(n); else { h.log.add(n); h.rest.delete(n) }
    save(was ? msgOff() : msgOn(), () => { if (was) h.log.add(n); else { h.log.delete(n); if (wasRest) h.rest.add(n) } })
  }
  const act = {
    pick: (b) => { S.sel = +b.dataset.id; S.mob = true; render(); if (matchMedia('(max-width:840px)').matches) scrollTo(0, 0) },
    back: () => { S.mob = false; render(); scrollTo(0, 0) },
    fold: (b) => { S.open[b.dataset.k] = !S.open[b.dataset.k]; render() },
    tick: (b) => { const h = H(b); toggle(h, TODAY, () => 'Đã xong ' + nm(h) + ' · ' + wkTxt(h).replace('Tuần này', 'tuần này'), () => 'Đã mở lại ' + nm(h)) },
    cell: (b) => {
      const h = H(b), n = +b.dataset.n, c = cell(h, n)
      if (n === TODAY) return toggle(h, n, () => 'Đã xong ' + nm(h) + ' · ' + wkTxt(h).replace('Tuần này', 'tuần này'), () => 'Đã mở lại ' + nm(h))
      toggle(h, n, () => 'Đã ghi bù ' + short(n) + ' cho ' + nm(h), () => 'Đã bỏ ghi ' + short(n) + ' của ' + nm(h))
    },
    rest: () => {
      const h = sel(); h.rest.add(TODAY); reveal(h)
      save('Hôm nay ' + nm(h) + ' nghỉ, không tính vào tuần', () => h.rest.delete(TODAY))
    },
    unrest: () => { const h = sel(); h.rest.delete(TODAY); save('Hôm nay làm lại ' + nm(h), () => h.rest.add(TODAY)) },
    pauseSheet: () => pauseSheet(sel()),
    resume: () => {
      const h = sel(), p = { f: h.pauseFrom, u: h.pauseUntil }
      h.pauseUntil = null; h.pauseFrom = null
      save('Đã tiếp tục ' + nm(h), () => { h.pauseFrom = p.f; h.pauseUntil = p.u })
    },
    archive: () => {
      const h = sel(); h.archivedOn = TODAY; reveal(h)
      save('Đã lưu trữ ' + nm(h) + ', lịch sử vẫn được giữ', () => { h.archivedOn = null })
    },
    restore: (b) => {
      const h = b.dataset.id ? S.hs.find((x) => x.id === +b.dataset.id) : sel(), prev = h.archivedOn
      h.archivedOn = null
      save('Đã khôi phục ' + nm(h), () => { h.archivedOn = prev; })
    },
    remind: (b) => { const h = sel(), d = +b.dataset.d; notify('Đã đặt nhắc riêng cho ' + WDL[d] + ' · ' + nm(h), () => {}) },
    edit: () => habitForm(sel()),
    newHabit: () => habitForm(null),
    example: (b) => habitForm(null, EX[+b.dataset.i]),
  }

  /* ---------- bảng tạm dừng ---------- */
  function pauseSheet(h) {
    const opt = (k, t, to) => '<li><button class=mtRow data-p="' + k + '"><span class=tx><b>' + t + '</b><small>' + (to ? 'Đến ' + short(to) : 'Nhập ngày quay lại') + '</small></span>' + icon('next') + '</button></li>'
    show('Tạm dừng “' + esc(h.name) + '”',
      '<p class=hbSheetNote>Những ngày tạm dừng không tính vào tuần nào, nên không ảnh hưởng nhịp của bạn.</p>' +
      '<ul class="mtItems mtPick">' + opt('3', '3 ngày', TODAY + 3) + opt('7', '1 tuần', TODAY + 7) + opt('x', 'Chọn ngày') + '</ul>' +
      '<form class="mtForm hbPickDate" id=hbDateForm hidden><label><span>Quay lại vào ngày</span><input id=hbDate inputmode=numeric placeholder="vd 25/12" autocomplete=off><em class=err id=hbDateErr hidden>Nhập ngày dạng 25/12, sau hôm nay</em></label>' +
      '<div class=mtFormAct><button class=cta type=submit>Tạm dừng</button><button type=button class="mtTx soft" onclick="closePanel()">Hủy</button></div></form>')
    const apply = (until) => {
      const p = { f: h.pauseFrom, u: h.pauseUntil }
      closePanel(); h.pauseFrom = TODAY; h.pauseUntil = until; reveal(h)
      save('Đã tạm dừng ' + nm(h) + ' đến ' + short(until), () => { h.pauseFrom = p.f; h.pauseUntil = p.u })
    }
    $('content').onclick = (e) => {
      const b = e.target.closest('[data-p]'); if (!b) return
      if (b.dataset.p === 'x') { $('hbDateForm').hidden = false; b.closest('ul').hidden = true; $('hbDate').focus() }
      else apply(TODAY + +b.dataset.p)
    }
    $('hbDateForm').onsubmit = (e) => {
      e.preventDefault()
      const m = $('hbDate').value.trim().match(/^(\d{1,2})\/(\d{1,2})$/)
      const y = dt(TODAY).getUTCFullYear()
      let to = m ? num(y + '-' + p2(+m[2]) + '-' + p2(+m[1])) : 0
      if (m && to <= TODAY) to = num(y + 1 + '-' + p2(+m[2]) + '-' + p2(+m[1]))
      if (!m || +m[1] > 31 || +m[2] > 12 || to - TODAY > 400) { $('hbDateErr').hidden = false; $('hbDate').focus(); return }
      apply(to)
    }
  }

  /* ---------- form tạo / sửa (một form chung cho desktop và mobile) ---------- */
  function habitForm(h, seed) {
    const v = h || seed || {}
    const F = { mode: v.days ? 'days' : 'per', per: v.per || 3, days: new Set(v.days || []), label: v.label || 'canhan', col: v.col || (h ? hcol(h) : HC[S.hs.length % HC.length][0]), goal: v.goal !== undefined ? v.goal : -1 }
    if (!h && !seed) F.per = 5
    const more = !!(h && (h.goal >= 0 || h.label !== 'canhan')) || F.goal >= 0
    const pickers = () => F.mode === 'per'
      ? '<div class="hbPicks" role=group aria-label="Số buổi mỗi tuần">' + [1, 2, 3, 4, 5, 6, 7].map((n) => '<button type=button data-n="' + n + '" aria-pressed="' + (F.per === n) + '">' + n + '</button>').join('') + '</div><small>' + (F.per === 7 ? 'Mỗi ngày' : F.per + ' buổi mỗi tuần, ngày nào cũng được') + '</small>'
      : '<div class="hbPicks" role=group aria-label="Ngày cố định">' + WD.map((l, d) => '<button type=button data-d="' + d + '" aria-pressed="' + F.days.has(d) + '">' + l + '</button>').join('') + '</div><small>Chỉ những ngày này hiện trong danh sách Hôm nay</small>'
    const opts = (name, list, cur) => '<div class=mtOpts role=group>' + list.map(([k, t, c]) => '<button type=button data-opt="' + name + '" data-k="' + k + '" aria-pressed="' + (String(cur) === String(k)) + '">' + (c ? '<i class=dot style="background:' + c + '"></i>' : '') + esc(t) + '</button>').join('') + '</div>'
    show(h ? 'Sửa thói quen' : 'Thói quen mới',
      '<form class=mtForm id=hbForm autocomplete=off novalidate>' +
      '<label><span>Tên thói quen</span><input id=fName placeholder="Ví dụ: Đọc sách 20 phút" maxlength=60 value="' + esc(v.name || '') + '"><em class=err id=fErr hidden>Đặt cho thói quen một cái tên nhé</em></label>' +
      '<div class=fld><span>Tần suất</span><div class=mtOpts role=tablist id=fMode><button type=button role=tab data-opt=mode data-k=per aria-pressed="' + (F.mode === 'per') + '">Số buổi mỗi tuần</button><button type=button role=tab data-opt=mode data-k=days aria-pressed="' + (F.mode === 'days') + '">Ngày cố định</button></div><div id=fFreq class=hbFreq>' + pickers() + '</div><em class=err id=fDaysErr hidden>Chọn ít nhất một ngày</em></div>' +
      '<label><span>Giờ nhắc</span><input id=fTime inputmode=numeric placeholder="vd 07:00" value="' + esc(v.time || '') + '"><small>Để trống nếu không cần nhắc.</small><em class=err id=fTimeErr hidden>Nhập giờ dạng 07:00, hoặc để trống</em></label>' +
      '<div class=fld><span>Màu</span><div class=hbCols role=radiogroup aria-label="Màu">' + HC.map(([c, n]) => '<button type=button role=radio data-opt=col data-k="' + c + '" aria-checked="' + (F.col === c) + '" aria-label="' + n + '" title="' + n + '" style="--c:' + c + '"></button>').join('') + '</div></div>' +
      '<button type=button class=mtMore data-opt=more aria-expanded="' + more + '"><span class=ch>' + icon('next') + '</span>Thêm chi tiết</button>' +
      '<div class=mtMoreBox' + (more ? '' : ' hidden') + ' id=fMore>' +
      '<div class=fld><span>Nhãn</span><div id=fLabel>' + opts('label', D.labels.map((l) => [l.id, l.name, l.color]), F.label) + '</div></div>' +
      '<div class=fld><span>Giúp đạt mục tiêu</span><div id=fGoal>' + opts('goal', [[-1, 'Không gắn']].concat(GOALS.map((g, i) => [i, g])), F.goal) + '</div></div></div>' +
      '<div class=mtFormAct><button class=cta type=submit>' + (h ? 'Lưu thay đổi' : 'Tạo thói quen') + '</button><button type=button class="mtTx soft" onclick="closePanel()">Hủy</button></div>' +
      (h ? '<div class=hbDel><button type=button class="mtTx danger" data-opt=del>' + icon('hbTrash') + '<span>Xóa thói quen</span></button></div>' : '') + '</form>')
    const f = $('hbForm')
    const redraw = () => { $('fFreq').innerHTML = pickers() }
    f.onclick = (e) => {
      const p = e.target.closest('.hbPicks button')
      if (p) {
        if (p.dataset.n) F.per = +p.dataset.n
        else { const d = +p.dataset.d; F.days.has(d) ? F.days.delete(d) : F.days.add(d); $('fDaysErr').hidden = true }
        return redraw()
      }
      const b = e.target.closest('[data-opt]'); if (!b) return
      const k = b.dataset.opt
      if (k === 'more') { const x = b.getAttribute('aria-expanded') !== 'true'; b.setAttribute('aria-expanded', x); $('fMore').hidden = !x; return }
      if (k === 'del') {
        const i = S.hs.indexOf(h), wasSel = S.sel
        closePanel(); S.hs.splice(i, 1); S.sel = S.hs.length ? S.hs[Math.min(i, S.hs.length - 1)].id : null; S.mob = false
        save('Đã xóa ' + nm(h), () => { S.hs.splice(i, 0, h); S.sel = wasSel })
        return
      }
      if (k === 'mode') { F.mode = b.dataset.k; b.parentElement.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); return redraw() }
      if (k === 'col') { F.col = b.dataset.k; b.parentElement.querySelectorAll('button').forEach((x) => x.setAttribute('aria-checked', x === b)); return }
      F[k] = k === 'goal' ? +b.dataset.k : b.dataset.k
      b.parentElement.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b))
    }
    f.onsubmit = (e) => {
      e.preventDefault()
      const name = $('fName').value.trim()
      let tm = $('fTime').value.trim()
      const mm = tm.match(/^([01]?\d|2[0-3])[:h]([0-5]\d)$/)
      $('fErr').hidden = !!name; $('fTimeErr').hidden = !tm || !!mm; $('fDaysErr').hidden = F.mode !== 'days' || F.days.size > 0
      if (!name) return $('fName').focus()
      if (tm && !mm) return $('fTime').focus()
      if (F.mode === 'days' && !F.days.size) return
      if (mm) tm = p2(+mm[1]) + ':' + mm[2]
      const days = F.mode === 'days' ? [...F.days].sort() : null
      const data = { name, per: days ? days.length : F.per, days, time: tm, label: F.label, col: F.col, goal: F.goal }
      closePanel()
      if (h) {
        const old = Object.assign({}, h)
        Object.assign(h, data)
        save('Đã lưu ' + nm(h), () => Object.assign(h, old))
      } else {
        const nh = mkH(data); nh.key = 'moi' + nh.id
        S.hs.unshift(nh); S.sel = nh.id; S.mob = true; reveal(nh)
        save('Đã tạo ' + nm(nh), () => { S.hs.splice(S.hs.indexOf(nh), 1); S.sel = S.hs[0] ? S.hs[0].id : null; if (!S.hs.length) S.mob = false })
        scrollTo(0, 0)
      }
    }
    setTimeout(() => (h ? null : $('fName')?.focus()), 80)
  }

  /* ---------- sự kiện ---------- */
  $('habits').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b || !act[b.dataset.act]) return
    act[b.dataset.act](b)
  })
  if (S.sel === null && S.hs.length) {
    const g = groups(); S.sel = (g.morning[0] || g.evening[0] || g.any[0] || S.hs[0]).id
  }
  render()
  if (KEY === 'form') habitForm(null)
  if (KEY === 'form-sua') habitForm(byKey('chay'))
  if (KEY === 'tam-dung-chon') pauseSheet(byKey('ielts'))
  if (KEY === 'chi-tiet' || P.get('cuon')) setTimeout(() => { const el = document.querySelector('.hbGrid'); if (el && matchMedia('(min-width:841px)').matches) scrollTo(0, el.getBoundingClientRect().top + scrollY - 120) }, 60)
  if (P.get('canh') && typeof scenes !== 'undefined' && scenes[P.get('canh')]) { scene = P.get('canh'); refreshDay() }

  /* Đề xuất 10 (khi tích hợp): Hôm nay hiện đủ thói quen cần làm, không cắt còn 4; mọi đường tick, kể cả từ thông báo nhắc, đều có Hoàn tác như notify() ở đây. */
})()
