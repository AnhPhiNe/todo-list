/* Nhịp · Nhìn lại (mockup 14/12/2026)
 * Thử trạng thái: ?th=binh-thuong | it-du-lieu | nhieu-viec-do | da-xep | tuan-truoc | trong
 * Chế độ: ?ky=ngay | tuan | thang (mặc định tuần). Cảnh: ?canh=dawn|day|rain|night.
 * Theo reports/nhin-lai-2026-12-14/ra-soat.md: đề xuất 1–8 và 11 (9 và 10 chỉ là việc tích hợp, ghi ở cuối file).
 * Chạy trên khung chung như Mục tiêu và Thói quen. Hôm nay là Chủ nhật 13/12/2026, 17:45. Dữ liệu mẫu cố định. */
;(() => {
  Object.assign(icons, {
    nlL: 'M15 6l-6 6 6 6',
    nlR: 'M9 6l6 6-6 6',
  })

  const P = mobileParams
  const TH = P.get('th') || 'binh-thuong'
  const D = NHIP_MAU.tinhHuong('binh-thuong')
  const lab = (id) => D.labels.find((l) => l.id === id) || { name: 'Cá nhân', color: '#b9b3c6' }
  const dot = (id) => '<i class=dot style="background:' + lab(id).color + '"></i>'

  /* ---------- chữ số, giờ ---------- */
  const hm = (m) => { const h = Math.floor(m / 60), r = m % 60; return h ? h + ' giờ' + (r ? ' ' + r + ' phút' : '') : m + ' phút' }
  const hmS = (m) => { const h = Math.floor(m / 60), r = m % 60; return h ? h + 'g' + (r ? String(r).padStart(2, '0') : '') : m + ' phút' }
  const hmV = (m) => { const h = Math.floor(m / 60), r = m % 60; return h ? h + ' giờ' + (r ? ' ' + r : '') : m + ' phút' }
  const bigMin = (m) => {
    const h = Math.floor(m / 60), r = m % 60
    const g = '<span><i class=lg>giờ</i><i class=sh>g</i></span>', p = '<span><i class=lg>phút</i><i class=sh>p</i></span>'
    return h ? h + g + (r ? r + p : '') : m + p
  }
  const WD = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']
  const WDL = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ nhật']
  const p2 = (n) => String(n).padStart(2, '0')
  const W0 = (k) => p2(7 + k) + '/12' // ngày của tuần này, k = 0 (T2) … 6 (CN)
  const W1 = (k) => (k === 0 ? '30/11' : p2(k) + '/12') // tuần trước
  const nameLab = (id) => lab(id).name

  /* ---------- dữ liệu mẫu ---------- */
  // việc đã xong: [tên, thứ (0 = T2), nhãn]
  const T0 = {
    doan: [['Viết mục 3.2 phương pháp nghiên cứu', 0], ['Vẽ sơ đồ kiến trúc hệ thống', 0], ['Chạy thử bộ dữ liệu mẫu', 1], ['Chỉnh sửa chương 2 theo góp ý', 2], ['Làm bảng so sánh kết quả', 3], ['Gửi bản nháp cho thầy', 4], ['Đọc lại phần mở đầu', 6]],
    ielts: [['Làm Reading Passage 2', 1], ['Luyện Listening Section 3', 3], ['Viết Task 2 và chấm lại', 5], ['Ôn 40 từ vựng chủ đề Environment', 6]],
    chay: [['Chạy 5 km nhẹ', 0], ['Chạy 6 km', 2], ['Chạy 7 km', 4]],
    khac: [['Đóng tiền internet', 1], ['Đi siêu thị mua đồ cho tuần', 5], ['Giặt đồ, dọn phòng', 5], ['Gọi điện cho mẹ', 6]],
  }
  const T1 = {
    doan: [['Hoàn thiện đề cương chi tiết', 0], ['Tìm thêm 6 tài liệu tham khảo', 1], ['Viết chương 2: cơ sở lý thuyết', 2], ['Tóm tắt 3 bài báo chính', 4], ['Chỉnh lại phần giới thiệu', 6]],
    ielts: [['Làm Reading Passage 1', 1], ['Luyện Listening Section 2', 3], ['Học 30 từ vựng chủ đề Health', 4], ['Viết Task 1 và chấm lại', 5]],
    chay: [['Chạy 4 km nhẹ', 1], ['Chạy 5 km', 3]],
    khac: [['Mua sách tham khảo', 0], ['Dọn bàn học', 2], ['Đóng tiền điện nước', 4], ['Gọi điện cho bà', 6]],
  }
  const tk = (arr, W) => arr.map(([t, k]) => [t, WD[k] + ' ' + W(k), k])
  const GR = (k, name, lb, goal, count, min, tasks) => ({ key: k, name, lb, goal, count, min, tasks })
  const mkGroups = (T, W, mins) => [
    GR('doan', 'Đồ án tốt nghiệp', 'doan', 1, T.doan.length, mins[0], tk(T.doan, W)),
    GR('ielts', 'IELTS 7.0', 'hoc', 2, T.ielts.length, mins[1], tk(T.ielts, W)),
    GR('chay', 'Chạy 10 km', 'sk', 3, T.chay.length, mins[2], tk(T.chay, W)),
    GR('khac', 'Việc khác', 'canhan', 0, T.khac.length, mins[3], tk(T.khac, W)),
  ]
  const ALLOC = (a, b, c, d) => [['Đồ án', a], ['Học tập', b], ['Thể thao', c], ['Cá nhân', d]]

  // phiên tập trung theo thứ trong tuần này: [giờ, phút, tên, nhãn]
  const SESS = [
    [['07:30', 60, 'Viết mục 3.2 phương pháp nghiên cứu', 'doan'], ['17:00', 35, 'Chạy 5 km nhẹ', 'sk']],
    [['08:00', 70, 'Chạy thử bộ dữ liệu mẫu', 'doan'], ['14:00', 40, 'Làm Reading Passage 2', 'hoc']],
    [['08:15', 40, 'Chỉnh sửa chương 2 theo góp ý', 'doan'], ['17:30', 30, 'Chạy 6 km', 'sk']],
    [['08:30', 60, 'Làm bảng so sánh kết quả', 'doan'], ['13:30', 30, 'Luyện Listening Section 3', 'hoc'], ['21:30', 30, 'Đọc sách', 'hoc']],
    [['06:15', 35, 'Chạy 7 km', 'sk'], ['20:00', 25, 'Dọn bàn, sắp xếp tài liệu', 'canhan']],
    [['09:30', 45, 'Đi siêu thị, giặt đồ, dọn phòng', 'canhan']],
    [['08:30', 30, 'Đọc lại phần mở đầu', 'doan'], ['09:15', 20, 'Ôn 40 từ vựng chủ đề Environment', 'hoc'], ['10:00', 30, 'Gọi điện cho mẹ, dọn nhà', 'canhan']],
  ]
  // thói quen theo thứ (tuần này): [tên, 7 ngày, số buổi cần]
  const HAB = [
    ['Uống nước', [1, 1, 1, 1, 1, 1, 1], 7],
    ['Đọc sách', [1, 1, 1, 0, 1, 1, 0], 5],
    ['Học từ vựng', [1, 1, 1, 1, 1, 0, 1], 6],
    ['Thiền', [1, 0, 1, 0, 1, 0, 0], 4],
    ['Viết nhật ký', [1, 0, 0, 1, 0, 0, 1], 3],
  ]
  const MIN0 = [95, 110, 70, 120, 60, 45, 80]
  const MIN1 = [80, 95, 60, 90, 70, 50, 65]

  const weekBars = (mins, W, now) => mins.map((v, k) => ({ l: WD[k], v, full: WDL[k] + ' ' + W(k), now: now === k }))
  const GOALS_W0 = [
    { n: 'Đồ án tốt nghiệp', g: 1, lb: 'doan', seg: [100, 100, 40, 0], stage: 'Chặng 3/4', min: 260 },
    { n: 'IELTS 7.0', g: 2, lb: 'hoc', seg: [45, 0, 0, 0], stage: 'Chặng 1/4', min: 90 },
    { n: 'Chạy 10 km', g: 3, lb: 'sk', seg: null, stage: '3 buổi chạy', min: 100 },
  ]

  const M = {}
  M.tuan0 = {
    sub: 'Tuần 07/12 – 13/12', thisTxt: 'tuần này', cmpTxt: 'so với tuần trước', cmpShort: 'tuần trước',
    done: 18, min: 580, hab: [4, 5], cmp: { done: 15, min: 510, hab: '3/5' },
    say: 'Một tuần đều tay, nhiều nhất cho Đồ án.',
    chart: { title: 'Thời gian theo ngày', bars: weekBars(MIN0, W0, 6), tgt: 90, max: 150, tgtLab: 'Chỉ tiêu 1g30/ngày', def: 6 },
    groups: mkGroups(T0, W0, [260, 90, 100, 130]), alloc: ALLOC(260, 120, 100, 100), goals: GOALS_W0, golden: true,
  }
  M.tuan1 = {
    sub: 'Tuần trước · 30/11 – 06/12', thisTxt: 'tuần đó', cmpTxt: 'so với tuần trước đó', cmpShort: 'tuần trước đó',
    done: 15, min: 510, hab: [3, 5], cmp: { done: 12, min: 440, hab: '3/5' },
    say: 'Tuần đều đặn, nhiều nhất cho Đồ án.',
    chart: { title: 'Thời gian theo ngày', bars: weekBars(MIN1, W1, -1), tgt: 90, max: 150, tgtLab: 'Chỉ tiêu 1g30/ngày', def: 1 },
    groups: mkGroups(T1, W1, [190, 80, 70, 170]), alloc: ALLOC(190, 100, 70, 150), golden: true,
    goals: [
      { n: 'Đồ án tốt nghiệp', g: 1, lb: 'doan', seg: [100, 55, 0, 0], stage: 'Chặng 2/4', min: 190 },
      { n: 'IELTS 7.0', g: 2, lb: 'hoc', seg: [20, 0, 0, 0], stage: 'Chặng 1/4', min: 80 },
      { n: 'Chạy 10 km', g: 3, lb: 'sk', seg: null, stage: '2 buổi chạy', min: 70 },
    ],
  }
  const monthGroups = (cnt, mins, T) => [
    GR('doan', 'Đồ án tốt nghiệp', 'doan', 1, cnt[0], mins[0], T ? tk(T.doan, W0) : []),
    GR('ielts', 'IELTS 7.0', 'hoc', 2, cnt[1], mins[1], T ? tk(T.ielts, W0) : []),
    GR('chay', 'Chạy 10 km', 'sk', 3, cnt[2], mins[2], T ? tk(T.chay, W0) : []),
    GR('khac', 'Việc khác', 'canhan', 0, cnt[3], mins[3], T ? tk(T.khac, W0) : []),
  ]
  const mBars = (vs, labs, fulls, cur, n) => labs.map((l, i) => ({ l, v: vs[i] || 0, full: fulls[i], now: cur === i, ghost: i >= n }))
  M.thang0 = {
    sub: 'Tháng 12/2026', thisTxt: 'tháng này', cmpTxt: 'so với cùng kỳ tháng 11', cmpShort: 'tháng 11',
    done: 30, min: 1060, hab: [4, 5], cmp: { done: 25, min: 930, hab: '4/5' },
    say: 'Tháng 12 đi đều, Đồ án đã qua chặng 2.',
    chart: { title: 'Thời gian theo tuần', bars: mBars([480, 580], ['1–6', '7–13', '14–20', '21–27', '28–31'], ['Tuần 1–6/12', 'Tuần 7–13/12', 'Tuần 14–20/12', 'Tuần 21–27/12', 'Tuần 28–31/12'], 1, 2), tgt: 630, max: 750, tgtLab: 'Chỉ tiêu 10g30/tuần', def: 1, month: true },
    groups: monthGroups([12, 7, 5, 6], [490, 180, 170, 220], T0), alloc: ALLOC(490, 230, 170, 170), golden: true,
    ms: [['05/12', 'Hoàn thành chặng 2 “Viết chương 2”', 'Đồ án tốt nghiệp', 'doan'], ['09/12', 'Học đủ 400 từ vựng', 'IELTS 7.0', 'hoc'], ['11/12', 'Chạy liền 7 km', 'Chạy 10 km', 'sk']],
  }
  M.thang1 = {
    sub: 'Tháng trước · 11/2026', thisTxt: 'tháng đó', cmpTxt: 'so với tháng 10', cmpShort: 'tháng 10',
    done: 58, min: 2290, hab: [3, 5], cmp: { done: 52, min: 2090, hab: '3/5' },
    say: 'Tháng 11 xong đề cương đồ án và chạy liền 5 km.',
    chart: { title: 'Thời gian theo tuần', bars: mBars([440, 560, 620, 400, 270], ['2–8', '9–15', '16–22', '23–29', '30–1'], ['Tuần 2–8/11', 'Tuần 9–15/11', 'Tuần 16–22/11', 'Tuần 23–29/11', 'Tuần 30/11–6/12'], 2, 5), tgt: 630, max: 750, tgtLab: 'Chỉ tiêu 10g30/tuần', def: 2, month: true },
    groups: [
      GR('doan', 'Đồ án tốt nghiệp', 'doan', 1, 21, 760, [['Hoàn thiện đề cương', '28/11'], ['Tổng quan tài liệu', '15/11'], ['Chọn đề tài và đăng ký', '04/11']]),
      GR('ielts', 'IELTS 7.0', 'hoc', 2, 12, 420, [['Học 150 từ vựng', '30/11'], ['Làm đề Reading Test 2', '20/11'], ['Luyện Speaking Part 2', '12/11']]),
      GR('chay', 'Chạy 10 km', 'sk', 3, 9, 330, [['Chạy 5 km liền', '18/11'], ['Chạy 4 km', '11/11'], ['Chạy 3 km', '06/11']]),
      GR('khac', 'Việc khác', 'canhan', 0, 16, 780, [['Dọn phòng', '22/11'], ['Gia hạn thẻ thư viện', '09/11'], ['Đăng ký học phần', '02/11']]),
    ], alloc: ALLOC(760, 650, 330, 550), golden: true,
    ms: [['28/11', 'Hoàn thành đề cương', 'Đồ án tốt nghiệp', 'doan'], ['18/11', 'Chạy liền 5 km', 'Chạy 10 km', 'sk'], ['03/11', 'Bắt đầu học từ vựng IELTS', 'IELTS 7.0', 'hoc']],
  }
  M.it = {
    sub: 'Tuần 07/12 – 13/12', thisTxt: 'tuần này', cmpTxt: '', cmpShort: '', done: 3, min: 25, hab: [1, 2], cmp: null,
    say: 'Tuần đầu tiên, khởi đầu nhẹ nhàng.',
    chart: { title: 'Thời gian theo ngày', bars: weekBars([0, 0, 0, 0, 0, 0, 25], W0, 6), tgt: 90, max: 150, tgtLab: 'Chỉ tiêu 1g30/ngày', def: 6, sparse: true },
    groups: [
      GR('doan', 'Đồ án tốt nghiệp', 'doan', 1, 1, 25, [['Viết dàn ý chương 1', 'CN 13/12']]),
      GR('khac', 'Việc khác', 'canhan', 0, 2, 0, [['Dọn bàn học', 'T6 11/12'], ['Mua bút và sổ', 'T7 12/12']]),
    ], alloc: [['Đồ án', 25]], golden: false,
    goals: [{ n: 'Đồ án tốt nghiệp', g: 1, lb: 'doan', seg: [15, 0, 0, 0], stage: 'Chặng 1/4', min: 25 }],
  }

  /* chế độ Ngày dựng từ dữ liệu tuần này (lùi tối đa 6 ngày) */
  function dayModel(off) {
    const k = 6 + off, day = WD[k] + ' ' + W0(k)
    const tasks = []
    M.tuan0.groups.forEach((g) => g.tasks.forEach(([t, d, kk]) => { if (kk === k) tasks.push({ t, lb: g.lb, g: g.name }) }))
    const sess = SESS[k].map(([s, m, t, lb]) => ({ s, m, t, lb }))
    const mins = MIN0[k], hab = HAB.map(([n, a, need]) => ({ n, on: !!a[k], met: a.reduce((x, y) => x + y, 0) >= need, wk: a.reduce((x, y) => x + y, 0), need }))
    const hOn = hab.filter((h) => h.on).length
    let pv = null
    if (k > 0) pv = { done: M.tuan0.groups.reduce((x, g) => x + g.tasks.filter((q) => q[2] === k - 1).length, 0), min: MIN0[k - 1], hab: HAB.filter(([, a]) => a[k - 1]).length + '/5' }
    else pv = { done: 2, min: 65, hab: '3/5' }
    const bym = {}; sess.forEach((s) => { bym[s.lb] = (bym[s.lb] || 0) + s.m })
    const topLb = Object.keys(bym).sort((a, b) => bym[b] - bym[a] || 0)[0]
    const who = off === 0 ? 'Hôm nay' : off === -1 ? 'Hôm qua' : WDL[k]
    return {
      day: true, sub: WDL[k] + ' ' + W0(k) + (off === 0 ? ' · Hôm nay' : off === -1 ? ' · Hôm qua' : ''), thisTxt: 'hôm nay', cmpTxt: 'so với hôm trước', cmpShort: 'hôm trước',
      done: tasks.length, min: mins, hab: [hOn, 5], cmp: pv, habWord: 'thói quen hôm đó', tasks, sess, habs: hab,
      say: (off === 0 ? 'Chủ nhật nhẹ nhàng' : 'Một ngày vừa sức') + ', nhiều nhất cho ' + nameLab(topLb) + '.',
      today: off === 0, dayName: day,
    }
  }

  /* ---------- trạng thái ---------- */
  const DANG = [
    { id: 1, t: 'Làm slide giới thiệu đồ án', lb: 'doan', d: 'dự kiến T5' },
    { id: 2, t: 'Nộp lệ phí thi IELTS', lb: 'hoc', d: 'dự kiến T6' },
    { id: 3, t: 'Ôn Writing Task 1', lb: 'hoc', d: 'dự kiến T7' },
    { id: 4, t: 'Đặt lịch khám răng', lb: 'canhan', d: 'dự kiến T4' },
    { id: 5, t: 'Chạy 8 km', lb: 'sk', d: 'dự kiến CN' },
    { id: 6, t: 'Sắp xếp tài liệu tham khảo', lb: 'doan', d: 'dự kiến T3' },
    { id: 7, t: 'Trả lời email thầy hướng dẫn', lb: 'doan', d: 'dự kiến T5' },
    { id: 8, t: 'Mua giày chạy mới', lb: 'sk', d: 'dự kiến T6' },
    { id: 9, t: 'Viết nhật ký tuần', lb: 'canhan', d: 'dự kiến T7' },
  ]
  const GNEXT = [
    { id: 'g1', t: 'Viết chương 3: kết quả thực nghiệm', s: 'Đồ án tốt nghiệp', lb: 'doan' },
    { id: 'g2', t: 'Làm đề Reading Test 4', s: 'IELTS 7.0', lb: 'hoc' },
    { id: 'g3', t: 'Chạy 8 km liền', s: 'Chạy 10 km', lb: 'sk' },
  ]
  const INBOX = [
    { id: 'i1', t: 'Làm slide giới thiệu đồ án', s: 'Hộp việc · 45 phút', lb: 'doan' },
    { id: 'i2', t: 'Nộp lệ phí thi IELTS', s: 'Hộp việc · 10 phút', lb: 'hoc' },
    { id: 'i3', t: 'Đặt lịch khám răng', s: 'Hộp việc · 15 phút', lb: 'canhan' },
    { id: 'i4', t: 'Mua giày chạy mới', s: 'Hộp việc', lb: 'sk' },
  ]
  const S = {
    ky: P.get('ky') || 'tuan', off: 0, open: {}, dang: DANG.slice(0, 5), xep: [], moreDang: false, pri: [null, null, null], memo: '', saved: false,
  }
  if (!['ngay', 'tuan', 'thang'].includes(S.ky)) S.ky = 'tuan'
  if (TH === 'it-du-lieu') S.dang = DANG.slice(0, 2)
  if (TH === 'nhieu-viec-do') S.dang = DANG.slice()
  if (TH === 'da-xep') { S.xep = S.dang; S.dang = [] }

  if (TH === 'tuan-truoc') { S.ky = 'tuan'; S.off = -1 }
  if (TH === 'trong') S.ky = P.get('ky') || 'tuan'
  const MINOFF = { ngay: -6, tuan: -1, thang: -1 }

  const model = () => {
    if (TH === 'trong') return { empty: true, sub: S.ky === 'ngay' ? 'Chủ nhật 13/12 · Hôm nay' : S.ky === 'thang' ? 'Tháng 12/2026' : 'Tuần 07/12 – 13/12' }
    if (S.ky === 'ngay') return dayModel(S.off)
    if (S.ky === 'thang') return S.off === 0 ? M.thang0 : M.thang1
    if (TH === 'it-du-lieu' && S.off === 0) return M.it
    return S.off === 0 ? M.tuan0 : M.tuan1
  }
  const curWeek = () => S.ky === 'tuan' && S.off === 0

  /* ---------- mảnh HTML ---------- */
  const tx = (act, label, ic, extra = '') => '<button class="mtTx ' + extra + '" data-act="' + act + '">' + (ic ? icon(ic) : '') + '<span>' + label + '</span></button>'
  /* so sánh bằng mũi tên: ↑ tăng (màu nhấn), ↓ giảm (màu dịu, không đỏ), = như kỳ trước. Chữ đầy đủ nằm trong title/aria */
  const delta = (d, fmt, m) => {
    if (!m.cmp) return ''
    const full = d === 0 ? 'Như ' + m.cmpShort : (d > 0 ? 'Tăng ' : 'Giảm ') + fmt(Math.abs(d)) + ' ' + m.cmpTxt
    const cls = d > 0 ? 'up' : d < 0 ? 'dn' : 'eq', ar = d > 0 ? '↑' : d < 0 ? '↓' : '='
    return '<span class="nlDl ' + cls + '" title="' + full + '" aria-label="' + full + '">' + ar + (d ? ' ' + fmt(Math.abs(d)) : '') + '</span>'
  }

  /* tâm trạng từ Nhật ký: số ngày trước → mức 0..4 (khớp dữ liệu mẫu nhat-ky-moi.js) */
  const MOODS = { 1: 3, 2: 4, 3: 2, 5: 3, 6: 1 }
  const MNAME = ['Mệt', 'Hơi chán', 'Bình thường', 'Ổn', 'Tuyệt'], MCOL = ['#7f8fe0', '#78c2d6', '#9fd39a', '#f4cf6b', '#f6a07e']
  function sumHTML(m) {
    const nums = [
      [m.done, 'việc xong', delta(m.done - (m.cmp ? m.cmp.done : 0), (x) => x, m)],
      [bigMin(m.min), 'tập trung', delta(m.min - (m.cmp ? m.cmp.min : 0), hmS, m)],
      [m.hab[0] + '/' + m.hab[1], 'thói quen', m.cmp ? delta(m.hab[0] - parseInt(m.cmp.hab), (x) => x, m) : ''],
    ]
    const md = m.day ? MOODS[-S.off] : undefined
    const mood = md === undefined ? '' : '<a class=nlMood href="nhat-ky-moi.html" style="--mc:' + MCOL[md] + '" title="Tâm trạng trong nhật ký"><i></i>' + MNAME[md] + '</a>'
    return '<section class="nlP nlSum" aria-label="Tóm tắt"><p class=nlSay>' + esc(m.say) + '</p>' + mood + '<div class=nlNums>' +
      nums.map(([b, l, e]) => '<div class=nlNum><b>' + b + '</b><small>' + l + (e ? ' ' + e : '') + '</small></div>').join('') + '</div></section>'
  }

  function chartHTML(m) {
    const c = m.chart
    if (S.sel === undefined || S.selKey !== S.ky + S.off) { S.sel = c.def; S.selKey = S.ky + S.off }
    const bars = c.bars.filter((b) => !b.ghost)
    const bar = c.bars[S.sel]
    const read = bar.ghost ? bar.full + ' · chưa tới' : bar.full + ' · ' + (bar.v ? hm(bar.v) : 'chưa có phiên tập trung')
    const tgtPct = c.tgt / c.max
    return '<section class="nlP nlChart" aria-label="' + c.title + '"><div class=nlHd><h2>' + c.title + '</h2><span class=nlRead id=nlRead aria-live=polite>' + esc(read) + '</span></div>' +
      '<div class=nlKey><i></i>' + c.tgtLab.replace('/ngày', ' mỗi ngày').replace('/tuần', ' mỗi tuần') + '</div>' +
      '<div class=nlPlotBox><div class=nlBars style="--n:' + bars.length + '">' +
      bars.map((b, i) => '<button class="nlBar1' + (b.now ? ' now' : '') + (b.ghost ? ' ghost' : '') + '" data-act=bar data-i="' + i + '" aria-pressed="' + (i === S.sel) + '" aria-label="' + esc(b.full + ': ' + (b.ghost ? 'chưa tới' : b.v ? hm(b.v) : 'chưa có phiên tập trung')) + '"><span class=wrap><span class=fill style="height:' + (b.ghost ? 0 : Math.max(b.v ? 3 : 0, (b.v / c.max) * 100)).toFixed(1) + '%"></span></span><span class=lab>' + b.l + '</span></button>').join('') +
      '</div><div class=nlTarget style="bottom:calc(36px + var(--H) * ' + tgtPct.toFixed(3) + ')"><span>' + c.tgtLab + '</span></div></div>' +
      (c.sparse ? '<p class="nlDim nlNote">Biểu đồ sẽ đầy dần khi bạn dùng Nhịp thêm vài ngày.</p>' : '') + '</section>'
  }

  function doneHTML(m) {
    if (m.day) {
      return '<section class="nlP" aria-label="Việc đã xong"><div class=nlHd><h2>Việc đã xong</h2><span>' + m.tasks.length + ' việc</span></div><ul class=nlRows>' +
        m.tasks.map((q) => '<li><div class="nlRow"><span>' + dot(q.lb) + '</span><span class=tx><b>' + esc(q.t) + '</b><small>' + esc(q.g === 'Việc khác' ? 'Cá nhân' : q.g) + '</small></span><span></span></div></li>').join('') + '</ul></section>'
    }
    const tail = (g) => (m.chart.month && g.count > g.tasks.length && S.off === 0 ? '<li><small>…và ' + (g.count - g.tasks.length) + ' việc trước đó, xem ở chế độ Tuần</small></li>' : m.chart.month && g.count > g.tasks.length ? '<li><small>…và ' + (g.count - g.tasks.length) + ' việc khác trong tháng</small></li>' : '')
    return '<section class="nlP" aria-label="Đã làm được"><div class=nlHd><h2>Đã làm được</h2><span>' + m.done + ' việc</span></div><ul class=nlRows>' +
      m.groups.map((g) => {
        const on = !!S.open['g' + g.key]
        return '<li><button class=nlGrp data-act=grp data-k="' + g.key + '" aria-expanded="' + on + '"><span class=ch>' + icon('next') + '</span>' + dot(g.lb) + '<span class=tx><b>' + esc(g.name) + '</b><small>' + g.count + ' việc' + (g.min ? ' · ' + hm(g.min) : '') + '</small></span></button>' +
          (on ? '<ul class=nlTasks>' + g.tasks.map(([t, d]) => '<li><span class=tt>' + esc(t) + '</span><small>' + esc(d) + '</small></li>').join('') + tail(g) + '</ul>' : '') + '</li>'
      }).join('') + '</ul></section>'
  }

  function allocHTML(m) {
    const mx = Math.max.apply(null, m.alloc.map((a) => a[1]))
    return '<section class="nlP" aria-label="Phân bổ"><div class=nlHd><h2>Phân bổ</h2><span>theo nhãn</span></div><ul class=nlAl>' +
      m.alloc.map(([n, v]) => '<li><span class=nm>' + n + '</span><span class=tr><u style="--w:' + ((v / mx) * 100).toFixed(1) + '%"></u></span><span class=vl>' + hmV(v) + '</span></li>').join('') + '</ul></section>'
  }

  function goalsHTML(m) {
    const link = (h) => "location.href='" + h + "'"
    const rows = m.goals.map((g) => '<li><button class="nlRow" onclick="' + link('muc-tieu-moi.html?th=dang-di&g=' + g.g) + '">' + dot(g.lb) + '<span class=tx><b>' + esc(g.n) + '</b><small>' + g.stage + ' · ' + hm(g.min) + (g.seg ? ' ' + m.thisTxt : ' ' + m.thisTxt) + '</small>' +
      (g.seg ? '<span class=mtSeg>' + g.seg.map((w) => '<i><u style="--w:' + w + '%"></u></i>').join('') + '</span>' : '') + '</span>' + icon('next') + '</button></li>').join('')
    const hab = '<li><button class="nlRow iconL" onclick="' + link('thoi-quen-moi.html') + '">' + icon('leaf').replace('<svg', '<svg class=ic') + '<span class=tx><b>Thói quen: ' + m.hab[0] + '/' + m.hab[1] + ' đủ buổi ' + m.thisTxt + '</b></span>' + icon('next') + '</button></li>'
    return '<section class="nlP" aria-label="Mục tiêu"><div class=nlHd><h2>Mục tiêu</h2></div><ul class=nlRows>' + rows + hab + '</ul>' +
      (m.golden ? '<p class=nlGold>' + icon('sun') + '<span>Bạn tập trung tốt nhất khoảng 8–10 giờ sáng.</span></p>' : '') + '</section>'
  }

  function msHTML(m) {
    return '<section class="nlP" aria-label="Mốc mục tiêu"><div class=nlHd><h2>Mốc đã qua</h2><span>' + m.ms.length + ' mốc</span></div><ul class=nlMs>' +
      m.ms.map(([d, t, g, lb]) => '<li><time>' + d + '</time><span><b>' + esc(t) + '</b><small>' + esc(g) + '</small></span></li>').join('') + '</ul>' +
      '<ul class=nlRows style="margin-top:6px"><li style="border-top:1px solid var(--hair)"><button class="nlRow iconL" onclick="location.href=\'thoi-quen-moi.html\'">' + icon('leaf').replace('<svg', '<svg class=ic') + '<span class=tx><b>Thói quen: ' + m.hab[0] + '/' + m.hab[1] + ' đủ buổi ' + m.thisTxt + '</b></span>' + icon('next') + '</button></li></ul>' +
      (m.golden ? '<p class=nlGold>' + icon('sun') + '<span>Bạn tập trung tốt nhất khoảng 8–10 giờ sáng.</span></p>' : '') + '</section>'
  }

  function dangHTML() {
    const n = S.dang.length, show = S.moreDang ? S.dang : S.dang.slice(0, 3)
    const lead = n ? 'Không sao, xếp sang tuần tới là được.' : S.xep.length ? 'Các việc dở đã có chỗ ở tuần tới. Nhẹ đi một chút rồi nhé.' : 'Không còn việc nào dở. Gọn gàng rồi.'
    const rows = show.map((d) => '<li><span class=tt>' + esc(d.t) + '</span><div class=ln><small>' + esc(nameLab(d.lb)) + ' · ' + d.d + '</small>' +
      '<button class=mtTx data-act=later data-id="' + d.id + '">Để sau</button></div></li>').join('')
    const more = n > 3 ? '<button class="mtTx acc nlMore" data-act=moreDang>' + (S.moreDang ? 'Thu gọn' : 'Xem thêm ' + (n - 3)) + '</button>' : ''
    const fold = S.xep.length ? '<div class=nlFold><button class=nlGrp data-act=foldXep aria-expanded="' + !!S.open.xep + '"><span class=ch>' + icon('next') + '</span><span class=tx><b>Đã xếp sang tuần tới</b></span><em>' + S.xep.length + '</em></button>' +
      (S.open.xep ? '<ul class=nlTasks style="margin-left:32px!important">' + S.xep.map((d) => '<li><span class=tt>' + esc(d.t) + '</span><small>' + esc(nameLab(d.lb)) + '</small></li>').join('') + '</ul>' : '') + '</div>' : ''
    return '<section class="nlP" aria-label="Còn dở"><div class=nlHd><h2>Còn dở</h2>' + (n ? '<span>' + n + ' việc</span>' : '') + '</div><p class=nlLead>' + lead + '</p>' +
      (n ? '<ul class=nlDo>' + rows + '</ul>' + more + '<div class=nlDoAct><button class=cta data-act=planAll>' + icon('cal') + 'Xếp hết sang tuần tới</button></div>' : '') + fold + '</section>'
  }

  function tuanToiHTML() {
    const slots = S.pri.map((it, i) => '<li class=nlSlot><span class=no>' + (i + 1) + '</span>' +
      '<button class="pk' + (it ? '' : ' empty') + '" data-act=slot data-i="' + i + '" aria-label="' + (it ? 'Đổi ưu tiên ' + (i + 1) + ': ' + esc(it.t) : 'Chọn ưu tiên ' + (i + 1)) + '">' + (it ? '<b>' + esc(it.t) + '</b><small>' + esc(it.s) + '</small>' : '<b>Chọn một việc</b>') + '</button>' +
      (it ? '<button class=rm data-act=unslot data-i="' + i + '" aria-label="Bỏ ưu tiên ' + (i + 1) + '">' + icon('x') + '</button>' : '<span></span>') + '</li>').join('')
    return '<section class="nlP" aria-label="Tuần tới"><div class=nlHd><h2>Tuần tới</h2><span>14/12 – 20/12</span></div><p class=nlLead>Chọn tối đa 3 ưu tiên, từ mục tiêu hoặc Hộp việc.</p><ul class=nlSlots>' + slots + '</ul>' +
      '<p class=nlFoot>Ưu tiên sẽ được ghim ở Hôm nay từ thứ 2.</p></section>'
  }

  function sessHTML(m) {
    const tot = m.sess.reduce((x, s) => x + s.m, 0)
    return '<section class="nlP" aria-label="Phiên tập trung"><div class=nlHd><h2>Phiên tập trung</h2><span>' + m.sess.length + ' phiên</span></div><ul class=nlSess>' +
      m.sess.map((s) => '<li><time>' + s.s + ' – ' + (() => { const t = +s.s.slice(0, 2) * 60 + +s.s.slice(3) + s.m; return p2(Math.floor(t / 60)) + ':' + p2(t % 60) })() + '</time><span class=nm>' + esc(s.t) + '</span><small>' + s.m + ' phút</small></li>').join('') +
      '<li class=sum><time>Tổng</time><span class=nm></span><small>' + hm(tot) + '</small></li></ul></section>'
  }
  function habDayHTML(m) {
    return '<section class="nlP" aria-label="Thói quen"><div class=nlHd><h2>Thói quen ' + (m.today ? 'hôm nay' : 'hôm đó') + '</h2>' + tx('goHab', 'Mở Thói quen', '', 'acc') + '</div><ul class=nlHab>' +
      m.habs.map((h) => '<li><span>' + esc(h.n) + '</span>' + (h.on ? '<span class="st on">' + icon('check') + 'Xong</span>' : '<span class=st>' + (h.met ? 'Đủ tuần' : 'Tuần này ' + h.wk + '/' + h.need) + '</span>') + '</li>').join('') + '</ul>' +
      '<ul class=nlRows style="margin-top:8px"><li style="border-top:1px solid var(--hair)"><button class=nlLink data-act=journal><span>' + (m.today ? 'Viết nhật ký hôm nay' : 'Xem nhật ký ngày này') + '</span>' + icon('next') + '</button></li></ul></section>'
  }
  function noneHTML() {
    return '<section class="nlP nlNone"><h2>Chưa có gì để nhìn lại</h2><p>Khi bạn xong một việc hoặc bắt đầu một phiên tập trung, mọi thứ sẽ hiện ở đây. Chưa có gì cũng không sao, cứ bắt đầu từ việc nhỏ nhất.</p>' +
      '<ul class=nlRows><li style="border-top:1px solid var(--hair)"><button class="nlRow noDot" onclick="location.href=\'hop-viec-moi.html\'"><span class=tx><b>Mở Hộp việc</b><small>Ghi những việc cần làm</small></span>' + icon('next') + '</button></li>' +
      '<li><button class="nlRow noDot" onclick="location.href=\'tap-trung-moi.html\'"><span class=tx><b>Bắt đầu một phiên tập trung</b><small>25 phút là đủ để khởi động</small></span>' + icon('next') + '</button></li></ul></section>'
  }

  /* ---------- bố cục ---------- */
  const mobile = () => matchMedia('(max-width:840px)').matches
  function render() {
    const el = $('review'), m = model()
    const canBack = S.off > MINOFF[S.ky] && !m.empty
    const bar = '<div class=nlBar><div class=nlSeg role=group aria-label="Kỳ xem">' + [['ngay', 'Ngày'], ['tuan', 'Tuần'], ['thang', 'Tháng']].map(([k, t]) => '<button data-act=ky data-k="' + k + '" aria-pressed="' + (S.ky === k) + '">' + t + '</button>').join('') + '</div>' +
      '<div class=nlArr><button data-act=prev aria-label="Kỳ trước"' + (canBack ? '' : ' disabled') + '>' + icon('nlL') + '</button><button data-act=next aria-label="Kỳ sau"' + (S.off < 0 && !m.empty ? '' : ' disabled') + '>' + icon('nlR') + '</button></div></div>'
    const head = '<header class=mtHead><div><h1>Nhìn lại</h1><p class=mtSub>' + m.sub + '</p></div>' + bar + '</header>'
    let body
    if (m.empty) body = '<div class=nlOne>' + noneHTML() + '</div>'
    else {
      const showDang = curWeek() && (S.dang.length || S.xep.length), showNext = curWeek()
      /* rà soát 14/12 (lần 2): chỉ giữ thứ người dùng cần. Một cột, nhiều nhất hai tấm kính:
         (1) kỳ này ra sao: câu tóm tắt, 3 con số, biểu đồ; (2) việc cần làm tiếp: còn dở và ưu tiên tuần tới.
         Bỏ: Đã làm được, Phân bổ, Mục tiêu, dòng thói quen, giờ vàng, phiên tập trung, ô ghi nhớ. */
      const stack = (title, parts) => '<div class="nlP nlStack" aria-label="' + title + '">' + parts.filter(Boolean).join('<hr class=nlSep>') + '</div>'
      const jr = m.day && m.today ? '<section class=nlExtra><button class=nlLink data-act=journal><span>Viết nhật ký hôm nay</span>' + icon('next') + '</button></section>' : ''
      const blocks = [stack('Tóm tắt', [sumHTML(m), m.day ? doneHTML(m) : chartHTML(m), jr])]
      if (curWeek() && (S.dang.length || S.xep.length)) blocks.push(stack('Còn dở', [dangHTML()]))
      body = blocks.length === 2 && !m.day ? '<div class="nlOne nlSlim nlTwo">' + blocks.join('') + '</div>' : '<div class="nlOne nlSlim">' + blocks.join('') + '</div>'
    }
    el.innerHTML = head + body
    const ta = $('nlMemoIn'); if (ta) ta.oninput = () => { S.memo = ta.value; if (S.saved) { S.saved = false; const b = $('nlSave'); b.disabled = false; b.querySelector('span').textContent = 'Lưu vào Nhật ký' } }
  }

  /* ---------- hành động ---------- */
  let tm = 0
  function say(msg) { clearTimeout(tm); $('toast').hidden = false; $('toast').textContent = msg; tm = setTimeout(() => ($('toast').hidden = true), 4200) }
  const nm = (d) => '“' + d.t + '”'
  const byId = (b) => S.dang.find((d) => d.id === +b.dataset.id)
  const away = (d, msg, extra) => {
    const i = S.dang.indexOf(d); S.dang.splice(i, 1)
    if (extra) extra.push(d)
    render()
    notify(msg, () => { S.dang.splice(i, 0, d); if (extra) extra.pop(); render() })
  }
  const act = {
    ky: (b) => { S.ky = b.dataset.k; S.off = 0; S.open = {}; S.sel = undefined; $('toast').hidden = true; render() },
    prev: () => { if (S.off > MINOFF[S.ky]) { S.off--; S.open = {}; render() } },
    next: () => { if (S.off < 0) { S.off++; S.open = {}; render() } },
    bar: (b) => { S.sel = +b.dataset.i; const m = model(), bar = m.chart.bars[S.sel]; $('nlRead').textContent = bar.full + ' · ' + (bar.ghost ? 'chưa tới' : bar.v ? hm(bar.v) : 'chưa có phiên tập trung'); document.querySelectorAll('.nlBar1').forEach((x, i) => x.setAttribute('aria-pressed', i === S.sel)) },
    grp: (b) => { S.open['g' + b.dataset.k] = !S.open['g' + b.dataset.k]; const y = scrollY; render(); scrollTo(0, y) },
    foldXep: () => { S.open.xep = !S.open.xep; render() },
    moreDang: () => { S.moreDang = !S.moreDang; render() },
    plan: (b) => { const d = byId(b); away(d, 'Đã xếp ' + nm(d) + ' vào Lịch tuần tới', S.xep) },
    later: (b) => { const d = byId(b); away(d, 'Đã để ' + nm(d) + ' sang sau, việc nằm trong Hộp việc') },
    drop: (b) => { const d = byId(b); away(d, 'Đã bỏ ' + nm(d)) },
    planAll: () => {
      const a = S.dang.slice(), xs = S.xep.slice(), mo = S.moreDang
      S.xep = xs.concat(a); S.dang = []; S.moreDang = false; render()
      notify('Đã xếp ' + a.length + ' việc sang tuần tới', () => { S.dang = a; S.xep = xs; S.moreDang = mo; render() })
    },
    slot: (b) => sheet(+b.dataset.i),
    unslot: (b) => { const i = +b.dataset.i, it = S.pri[i]; S.pri[i] = null; render(); notify('Đã bỏ ưu tiên ' + nm(it), () => { S.pri[i] = it; render() }) },
    saveMemo: () => {
      if (!S.memo.trim()) { say('Viết vài chữ trước khi lưu nhé'); $('nlMemoIn').focus(); return }
      S.saved = true; render(); notify('Đã lưu vào Nhật ký', () => { S.saved = false; render() })
    },
    goHab: () => { location.href = 'thoi-quen-moi.html' },
    journal: () => { if (typeof journal === 'function') journal(); else say('Mở Nhật ký ngày hôm nay') },
  }
  $('review').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b || b.disabled || !act[b.dataset.act]) return
    act[b.dataset.act](b)
  })
  $('review').addEventListener('mouseover', (e) => {
    const b = e.target.closest('.nlBar1'); if (!b || +b.dataset.i === S.sel) return
    act.bar(b)
  })

  /* ---------- bảng chọn ưu tiên ---------- */
  function sheet(slot) {
    const idx = (it) => S.pri.findIndex((x) => x && x.id === it.id)
    const row = (it) => {
      const j = idx(it), here = j === slot, other = j >= 0 && !here
      return '<li><button class="mtRow' + (here ? ' on' : '') + '" data-pick="' + it.id + '"><span class=tx><b>' + esc(it.t) + '</b><small>' + esc(it.s) + '</small></span>' +
        (here ? '<span class=now>Đang chọn</span>' : other ? '<span class="now dimmed">Ưu tiên ' + (j + 1) + '</span>' : '<span></span>') + '</button></li>'
    }
    show('Ưu tiên số ' + (slot + 1) + ' cho tuần tới',
      '<div class=nlSheet><p class=nlNoteS>Chọn một việc. Việc được chọn sẽ ghim ở Hôm nay từ thứ 2.</p>' +
      '<h3 class=mtEy>Bước tiếp theo của mục tiêu</h3><ul class="mtItems mtPick">' + GNEXT.map(row).join('') + '</ul>' +
      '<h3 class=mtEy>Từ Hộp việc</h3><ul class="mtItems mtPick">' + INBOX.map(row).join('') + '</ul>' +
      '<div class=nlSheetAct><button class="mtTx" onclick="closePanel()">Để sau</button></div></div>')
    $('content').onclick = (e) => {
      const b = e.target.closest('[data-pick]'); if (!b) return
      const it = GNEXT.concat(INBOX).find((x) => x.id === b.dataset.pick), prev = S.pri.slice(), j = idx(it)
      closePanel()
      if (j === slot) { S.pri[slot] = null; render(); notify('Đã bỏ ưu tiên ' + nm(it), () => { S.pri = prev; render() }); return }
      if (j >= 0) S.pri[j] = null
      S.pri[slot] = it; render()
      const full = S.pri.every(Boolean)
      notify(full ? 'Đã chọn đủ 3 ưu tiên cho tuần tới' : 'Đã chọn ' + nm(it) + ' làm ưu tiên ' + (slot + 1), () => { S.pri = prev; render() })
    }
  }

  /* ---------- khởi động ---------- */
  render()
  matchMedia('(max-width:840px)').addEventListener('change', render)
  /* phần chọn ưu tiên tuần tới đã bỏ (14/12) */
  if (TH === 'da-xep') notify('Đã xếp ' + S.xep.length + ' việc sang tuần tới', () => { S.dang = S.xep; S.xep = []; render() })
  if (P.get('canh') && typeof scenes !== 'undefined' && scenes[P.get('canh')]) { scene = P.get('canh'); refreshDay() }

  /* Đề xuất 9 (khi tích hợp): thẻ "Tuần qua" ở Hôm nay hiện từ tối Chủ nhật đến hết thứ 2, nút "Tổng kết tuần" mở thẳng Nhìn lại tuần trước.
   * Đề xuất 10 (khi tích hợp): một hàm tính chung tỷ lệ thói quen và các số liệu cho desktop và mobile; dọn code chết của StatsPage và MobileStats. */
})()
