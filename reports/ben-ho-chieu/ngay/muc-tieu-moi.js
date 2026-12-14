/* Nhịp · Mục tiêu (mockup 14/12/2026)
 * Thử trạng thái: ?th=dang-di | trong | moi | cham | cho-xong | da-xong | nhieu | form | gan-viec | gio-tap-trung
 * Chọn mục tiêu: ?g=1 (số thứ tự, từ 1). Mobile: có ?g= hoặc trạng thái chọn sẵn thì mở thẳng màn chi tiết.
 * Cảnh: ?canh=dawn|day|rain|night.
 * Theo reports/muc-tieu-2026-12-14/ra-soat.md: đủ 12 đề xuất. Chạy trên khung chung như Lịch, Hộp việc và Tập trung. */
;(() => {
  Object.assign(icons, {
    mtLeft: 'M15 6l-6 6 6 6',
    mtPen: 'M4 20h4l10-10-4-4L4 16Z',
    mtUndo: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5',
    mtDown: 'M6 9l6 6 6-6',
  })

  const P = mobileParams
  const KEY = P.get('th') || 'dang-di'
  const D = NHIP_MAU.tinhHuong('binh-thuong')
  const TODAY = '2026-12-13'
  const lab = (id) => D.labels.find((l) => l.id === id) || { name: 'Chưa có nhãn', color: '#b9b3c6' }

  /* ---------- ngày tháng ---------- */
  const pd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
  const D0 = pd(TODAY)
  const p2 = (n) => String(n).padStart(2, '0')
  const dd = (s) => p2(pd(s).getDate()) + '/' + p2(pd(s).getMonth() + 1)
  const wd = (s) => ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][pd(s).getDay()]
  const short = (s) => wd(s) + ' ' + dd(s)
  const full = (s) => dd(s) + '/' + pd(s).getFullYear()
  const days = (s) => Math.round((pd(s) - D0) / 864e5)
  const hm = (m) => { const h = Math.floor(m / 60), r = m % 60; return h ? h + ' giờ' + (r ? ' ' + r + ' phút' : '') : r + ' phút' }

  /* ---------- dữ liệu mẫu (khớp Goal / GoalMilestone / GoalTask trong src/store/types.ts) ---------- */
  let uid = 100
  const T = (title, done, min) => ({ id: 't' + ++uid, title, done: !!done, min })
  const M = (title, due, tasks) => ({ id: 'm' + ++uid, title, due, tasks })
  const GC = [['#b79cf2', 'Oải hương'], ['#7fd6b8', 'Bạc hà'], ['#8fb8ff', 'Xanh trời'], ['#f6a07e', 'Đào'], ['#f4cf6b', 'Nắng'], ['#f28fb8', 'Hồng']]
  const G = (o) => Object.assign({ col: GC[uid % GC.length][0], id: 'g' + ++uid, milestones: [], sessions: [], habit: null, done: false }, o)

  const mk = {
    doan: () => G({
      col: '#b79cf2', title: 'Hoàn thành đồ án tốt nghiệp', labelId: 'doan', doneWhen: 'Nộp bản hoàn chỉnh cho thầy hướng dẫn', due: '2027-01-15', hours: 6,
      why: 'Để kịp bảo vệ trong đợt tháng 2.',
      milestones: [
        M('Đề cương', '2026-11-06', [T('Chốt đề tài với thầy', 1, 30), T('Viết đề cương 5 trang', 1, 120), T('Nộp đề cương', 1, 15)]),
        M('Viết chương 1–2', '2026-11-27', [T('Viết chương 1: Mở đầu', 1, 120), T('Viết chương 2: Cơ sở lý thuyết', 1, 180), T('Tổng hợp tài liệu tham khảo', 1, 60), T('Gửi thầy xem bản nháp chương 1–2', 1, 15)]),
        M('Viết chương 3', '2026-12-18', [T('Tổng hợp số liệu khảo sát', 1, 90), T('Dựng khung chương 3', 1, 45), T('Viết phần 3.1 thiết kế nghiên cứu', 0, 90), T('Viết phần 3.2 phương pháp', 0, 90), T('Vẽ sơ đồ quy trình thực hiện', 0, 45)]),
        M('Chỉnh sửa và nộp', '2027-01-15', [T('Nhận góp ý của thầy về bản nháp', 0, 30), T('Sửa theo góp ý', 0, 180), T('Soát chính tả và định dạng', 0, 60), T('In và nộp bản hoàn chỉnh', 0, 45)]),
      ],
      sessions: [['2026-12-07', '20:00', 60, 'Dựng khung chương 3'], ['2026-12-09', '08:30', 90, 'Tổng hợp số liệu khảo sát'], ['2026-12-10', '19:30', 50, 'Tổng hợp số liệu khảo sát'], ['2026-12-12', '14:00', 60, 'Dựng khung chương 3']],
    }),
    ielts: () => G({
      col: '#7fd6b8', title: 'Đạt IELTS 7.0', labelId: 'hoc', doneWhen: 'Thi và có kết quả 7.0 trở lên', due: '2027-03-20', hours: 5,
      milestones: [
        M('Thi thử đầu vào', '2026-12-10', [T('Làm đề thi thử đầu vào', 1, 150), T('Chấm và ghi lại điểm yếu', 0, 45), T('Chốt điểm mục tiêu từng kỹ năng', 0, 30)]),
        M('Luyện Listening và Reading', '2027-01-31', [T('Học 200 từ vựng chủ đề học thuật', 0, 120), T('Làm 4 đề Listening', 0, 160), T('Làm 4 đề Reading', 0, 240), T('Tổng kết lỗi sai', 0, 45)]),
        M('Luyện Writing và Speaking', '2027-02-28', [T('Viết 6 bài Task 2', 0, 360), T('Nhờ thầy cô chấm 2 bài', 0, 30), T('Luyện Speaking 6 buổi', 0, 180), T('Thu âm và nghe lại', 0, 45)]),
        M('Ôn tổng và thi thật', '2027-03-20', [T('Thi thử trọn bộ 2 lần', 0, 400), T('Đăng ký lịch thi', 0, 20), T('Đi thi', 0, 180)]),
      ],
      sessions: [['2026-12-08', '19:00', 60, 'Làm đề thi thử đầu vào'], ['2026-12-11', '20:30', 70, 'Làm đề thi thử đầu vào']],
    }),
    chay: () => G({
      col: '#8fb8ff', title: 'Chạy được 10 km', labelId: 'sk', doneWhen: 'Chạy liền 10 km không nghỉ', hours: 2,
      habit: { name: 'Chạy bộ 30 phút', now: 2, per: 3 },
      milestones: [
        M('Chạy đều 3 km', null, [T('Mua giày chạy bộ', 1, 30), T('Chạy 3 km không nghỉ', 1, 30), T('Chạy 3 km dưới 20 phút', 0, 30)]),
        M('Lên 5 km', null, [T('Chạy 4 km lần 1', 0, 35), T('Chạy 5 km không nghỉ', 0, 40), T('Chạy 5 km ba lần trong tuần', 0, 120)]),
        M('Lên 8 km', null, [T('Chạy 7 km', 0, 55), T('Chạy 8 km', 0, 65)]),
        M('Chạy 10 km', null, [T('Chạy thử 10 km', 0, 70)]),
      ],
      sessions: [['2026-12-08', '06:00', 30, 'Chạy 3 km không nghỉ'], ['2026-12-10', '06:10', 30, 'Chạy 3 km không nghỉ'], ['2026-12-12', '17:30', 30, 'Chạy 3 km dưới 20 phút']],
    }),
    xong: () => G({
      col: '#f4cf6b', title: 'Học xong khóa Excel', labelId: 'hoc', doneWhen: 'Qua bài kiểm tra cuối khóa', done: true, doneAt: '2026-11-30', total: 720,
      milestones: [
        M('Hàm và công thức cơ bản', '2026-11-08', [T('Học nhóm hàm SUM, IF, VLOOKUP', 1, 120), T('Làm 10 bài tập hàm', 1, 90)]),
        M('Bảng tổng hợp và biểu đồ', '2026-11-22', [T('Học PivotTable', 1, 120), T('Dựng biểu đồ báo cáo', 1, 60)]),
        M('Bài kiểm tra cuối khóa', '2026-11-30', [T('Ôn lại các hàm hay sai', 1, 60), T('Làm bài kiểm tra', 1, 90)]),
      ],
    }),
    portfolio: () => G({
      col: '#f6a07e', title: 'Làm portfolio thiết kế', labelId: 'viec', doneWhen: 'Có trang portfolio với 5 dự án để gửi nhà tuyển dụng', due: '2027-02-28', hours: 4,
      milestones: [M('Chọn dự án', '2027-01-10', []), M('Viết mô tả từng dự án', '2027-02-05', []), M('Dựng trang và đăng', '2027-02-28', [])],
    }),
    sach: () => G({
      col: '#f4cf6b', title: 'Đọc 12 cuốn sách năm 2027', labelId: 'canhan', doneWhen: 'Đọc xong cuốn thứ 12 trước 31/12/2027', due: '2027-12-31', hours: 3,
      milestones: [M('Quý 1: 3 cuốn', '2027-03-31', [T('Chọn 3 cuốn đầu năm', 0, 20), T('Đọc cuốn 1', 0, 480), T('Đọc cuốn 2', 0, 480), T('Đọc cuốn 3', 0, 480)]), M('Quý 2: 3 cuốn', '2027-06-30', [T('Chọn 3 cuốn tiếp theo', 0, 20)])],
      sessions: [['2026-12-09', '21:30', 40, 'Chọn 3 cuốn đầu năm']],
    }),
    dalat: () => G({
      col: '#f28fb8', title: 'Dành dụm 10 triệu cho chuyến Đà Lạt', labelId: 'canhan', doneWhen: 'Có đủ 10 triệu trong tài khoản tiết kiệm', due: '2027-04-30', hours: 1,
      milestones: [M('Mốc 5 triệu', '2027-01-31', [T('Mở tài khoản tiết kiệm riêng', 1, 30), T('Chuyển 1 triệu mỗi tháng', 0, 10)]), M('Mốc 10 triệu', '2027-04-30', [T('Chốt ngày đi và đặt vé', 0, 40)])],
    }),
    python: () => G({
      col: '#8fb8ff', title: 'Học xong khóa Python cơ bản', labelId: 'hoc', doneWhen: 'Làm được một chương trình quản lý chi tiêu', due: '2027-02-14', hours: 3,
      milestones: [M('Cú pháp cơ bản', '2026-12-27', [T('Học biến, vòng lặp, hàm', 1, 180), T('Làm 15 bài tập', 0, 150)]), M('Dự án nhỏ', '2027-02-14', [T('Lên ý tưởng chương trình', 0, 30), T('Viết và chạy thử', 0, 240)])],
      sessions: [['2026-12-08', '21:00', 45, 'Học biến, vòng lặp, hàm']],
    }),
  }
  const HABITS = ['Chạy bộ 30 phút', 'Đọc sách 20 trang', 'Đi bộ ven hồ', 'Thiền 10 phút']

  /* ---------- trạng thái ---------- */
  const S = { goals: [], sel: null, open: {}, doneOpen: false, mob: false, sessOpen: false, adding: null, first: '' }
  const PRESET = {
    trong: () => { S.goals = []; S.doneOpen = false },
    moi: () => { S.goals = [mk.doan(), mk.ielts(), mk.chay(), mk.portfolio()]; S.sel = 3; S.mob = true },
    'dang-di': () => { S.goals = [mk.doan(), mk.ielts(), mk.chay(), mk.xong()] },
    cham: () => { S.goals = [mk.doan(), mk.ielts(), mk.chay(), mk.xong()]; S.sel = 1; S.mob = true },
    'cho-xong': () => { S.goals = [mk.doan(), mk.ielts(), mk.chay(), mk.xong()]; S.goals[0].milestones.forEach((m) => m.tasks.forEach((t) => (t.done = true))); S.mob = true },
    'da-xong': () => { S.goals = [mk.doan(), mk.ielts(), mk.chay(), mk.xong()]; S.sel = 3; S.doneOpen = true; S.mob = true },
    nhieu: () => { S.goals = [mk.doan(), mk.ielts(), mk.chay(), mk.sach(), mk.dalat(), mk.python(), mk.xong()] },
    form: () => PRESET['dang-di'](),
    'gan-viec': () => PRESET['dang-di'](),
    'gan-viec-2': () => PRESET['dang-di'](),
    'gio-tap-trung': () => { PRESET['dang-di'](); S.sessOpen = true; S.mob = true },
  }
  ;(PRESET[KEY] || PRESET['dang-di'])()
  if (S.sel === null) S.sel = 0
  if (P.get('g')) { S.sel = Math.max(0, Math.min(S.goals.length - 1, +P.get('g') - 1 || 0)); S.mob = true }
  const sel = () => S.goals[S.sel] || null
  S.sel = Math.min(S.sel, Math.max(0, S.goals.length - 1))

  /* ---------- tính toán ---------- */
  const stDone = (m) => m.tasks.length > 0 && m.tasks.every((t) => t.done)
  const stLate = (m) => !!m.due && m.due < TODAY && !stDone(m)
  const stPct = (m) => (stDone(m) ? 100 : m.tasks.length ? Math.round((m.tasks.filter((t) => t.done).length / m.tasks.length) * 100) : 0)
  const curIdx = (g) => { const i = g.milestones.findIndex((m) => !stDone(m)); return i < 0 ? g.milestones.length - 1 : i }
  const allTasks = (g) => g.milestones.flatMap((m) => m.tasks)
  const nextTask = (g) => { for (const m of g.milestones) { const t = m.tasks.find((x) => !x.done); if (t) return { t, m } } return null }
  const noTasks = (g) => allTasks(g).length === 0
  const allDone = (g) => !g.done && allTasks(g).length > 0 && allTasks(g).every((t) => t.done)
  const weekMin = (g) => (g.sessions || []).reduce((s, x) => s + x[2], 0)
  const late = (g) => !g.done && g.milestones.some(stLate)
  const pace = (g) => {
    if (g.done || !g.due || noTasks(g)) return null
    return late(g) ? { ok: false, text: 'Chậm khoảng 1 tuần, thử thêm 1 buổi tuần này' } : { ok: true, text: 'Đang đúng nhịp' }
  }
  const paceMark = (pc) => '<span class="nlDl ' + (pc.ok ? 'up' : 'dn') + '" title="' + pc.text + '" aria-label="' + pc.text + '">' + (pc.ok ? '✓ đúng nhịp' : '↓ 1 tuần') + '</span>'
  const hmS = (m) => { const h = Math.floor(m / 60), r = m % 60; return h ? h + 'g' + (r ? p2(r) : '') : r + 'p' }
  const stageLine = (g) => {
    if (g.done) return 'Xong ' + dd(g.doneAt) + ' · ' + hm(g.total || 0) + ' tập trung'
    if (!g.milestones.length) return 'Chưa có chặng nào'
    if (allDone(g)) return 'Mọi việc đã xong'
    const i = curIdx(g)
    return 'Chặng ' + (i + 1) + '/' + g.milestones.length + ' · ' + g.milestones[i].title
  }

  /* ---------- mảnh HTML nhỏ ---------- */
  const dot = (g) => '<i class=dot style="background:' + lab(g.labelId).color + '"></i>'
  const seg = (g) => '<span class=mtSeg aria-hidden=true>' + g.milestones.map((m) => '<i class="' + (stLate(m) ? 'late' : '') + '"><u style="--w:' + stPct(m) + '%"></u></i>').join('') + '</span>'
  const tx = (act, label, ic, extra = '') => '<button class="mtTx ' + extra + '" data-act="' + act + '">' + (ic ? icon(ic) : '') + '<span>' + label + '</span></button>'
  const tick = (t, g) => '<button class="mtTick' + (t.done ? ' on' : '') + '" data-act=tick data-t="' + t.id + '" aria-pressed="' + t.done + '" aria-label="' + (t.done ? 'Bỏ đánh dấu xong ' : 'Đánh dấu xong ') + esc(t.title) + '"' + (g.done ? ' disabled' : '') + '><span>' + (t.done ? icon('check') : '') + '</span></button>'

  /* ---------- danh sách bên trái ---------- */
  function row(g, i) {
    const l = late(g)
    let line = esc(stageLine(g))
    if (l) line += ' · <em class=late>quá hạn</em>'
    return '<li style="--gc:' + g.col + '"><button class="mtRow' + (i === S.sel ? ' sel' : '') + '" data-act=pick data-i="' + i + '" aria-current="' + (i === S.sel) + '">' + dot(g) +
      '<span class=tx><b>' + esc(g.title) + '</b><small>' + line + '</small>' + (g.done ? '' : seg(g)) + '</span>' + icon('next') + '</button></li>'
  }
  function listHTML() {
    const act = S.goals.map((g, i) => [g, i]).filter(([g]) => !g.done), dn = S.goals.map((g, i) => [g, i]).filter(([g]) => g.done)
    return '<ul class=mtItems>' + act.map(([g, i]) => row(g, i)).join('') + '</ul>' +
      (dn.length ? '<div class=mtDoneBox><button class=mtDoneTog data-act=doneTog aria-expanded="' + S.doneOpen + '"><span class=ch>' + icon('next') + '</span>Đã xong<em>' + dn.length + '</em></button>' +
        (S.doneOpen ? '<ul class=mtItems>' + dn.map(([g, i]) => row(g, i)).join('') + '</ul>' : '') + '</div>' : '')
  }

  /* ---------- chi tiết ---------- */
  function stageHTML(g, m, i) {
    const cur = i === curIdx(g) && !g.done, open = S.open[m.id] !== undefined ? S.open[m.id] : (cur && !allDone(g))
    const dn = stDone(m), lt = stLate(m), n = m.tasks.filter((t) => t.done).length
    const due = lt ? 'Quá hạn ' + short(m.due) : dn ? '' : m.due ? 'hạn ' + short(m.due) : ''
    const meta = dn ? 'Xong · ' + m.tasks.length + ' việc' : m.tasks.length ? n + '/' + m.tasks.length + ' việc' : 'Chưa có việc'
    const rows = m.tasks.map((t) => '<li class="' + (t.done ? 'done' : '') + '">' + tick(t, g) + '<span class=tt>' + esc(t.title) + '</span><small>' + t.min + 'p</small></li>').join('')
    let add = ''
    if (!g.done) add = S.adding === m.id
      ? '<li class=mtAddRow><form data-form=addTask data-m="' + m.id + '" autocomplete=off><input id=mtAddIn aria-label="Việc mới trong chặng ' + esc(m.title) + '" placeholder="Việc tiếp theo trong chặng này"><button class="mtTx acc">Thêm</button></form></li>'
      : '<li class=mtAddLi>' + tx('addOpen" data-m="' + m.id, 'Thêm việc', 'plus') + '</li>'
    return '<div class="mtStage' + (open ? ' open' : '') + (dn ? ' done' : '') + (lt ? ' late' : '') + (cur ? ' cur' : '') + '">' +
      '<button class=mtStHd data-act=tog data-m="' + m.id + '" aria-expanded="' + open + '"><span class=ic>' + icon('next') + '</span>' +
      '<span class=nm><b>' + esc(m.title) + '</b><small>' + meta + (due ? '<span class=mo> · ' + due + '</span>' : '') + '</small></span>' +
      '<span class=st>' + (dn ? icon('check') + 'Xong' : due) + '</span></button>' +
      (open ? '<ul class=mtTasks>' + rows + add + '</ul>' : '') + '</div>'
  }
  function detailHTML() {
    const g = sel()
    const lb = lab(g.labelId), dueN = g.due ? days(g.due) : null
    const nx = nextTask(g), ci = curIdx(g), pc = pace(g)
    let h = '<button class=mtBack data-act=back>' + icon('mtLeft') + 'Mục tiêu</button>' +
      '<header class=mtHd><p class=mtLab>' + esc(lb.name) + (g.done ? ' · Đã xong ' + full(g.doneAt) : '') + '</p><h2>' + esc(g.title) + '</h2>' +
      (g.doneWhen ? '<p class=mtWhen>Xong khi <b>' + esc(g.doneWhen.charAt(0).toLowerCase() + g.doneWhen.slice(1)) + '</b></p>' : '') +
      (g.due ? '<p class=mtDue>Hạn ' + wd(g.due) + ' ' + full(g.due) + (g.done ? '' : dueN >= 0 ? ' · còn ' + dueN + ' ngày' : ' · đã quá ' + -dueN + ' ngày') + (pc ? paceMark(pc) : '') + '</p>' : g.done ? '' : '<p class=mtDue>Chưa đặt hạn</p>') + '</header>'

    if (g.done) {
      h += '<div class=mtNote><p>Mục tiêu này đã xong ngày ' + full(g.doneAt) + '. Tổng cộng bạn đã tập trung <b>' + hm(g.total || 0) + '</b>.</p>' + tx('reopen', 'Mở lại', 'mtUndo', 'acc') + '</div>'
    } else if (allDone(g)) {
      h += '<div class=mtBanner><p>Mọi việc đã xong. Đánh dấu hoàn thành mục tiêu?</p><button class=cta data-act=finish>' + icon('check') + 'Đánh dấu hoàn thành</button></div>'
    } else if (noTasks(g)) {
      h += '<div class=mtNext><p class=mtEy>Bước đầu tiên</p><p class=mtQ>Bước đầu tiên là gì?</p>' +
        '<form class=mtFirst data-form=first autocomplete=off><input id=mtFirstIn aria-label="Bước đầu tiên" placeholder="Một việc nhỏ cho hôm nay" value="' + esc(S.first) + '"><button class="mtTx acc">Thêm</button></form>' +
        '</div>'
    } else if (nx) {
      h += '<div class=mtNext><p class=mtEy>Bước tiếp theo</p><div class=mtNextRow>' + tick(nx.t, g) + '<div><span class=tt>' + esc(nx.t.title) + '</span><small>' + esc(nx.m.title) + ' · ' + nx.t.min + ' phút</small></div></div>' +
        '<div class=mtNextAct>' + tx('focus', 'Tập trung', 'focus', 'acc') + tx('plan', 'Xếp lịch', 'cal', 'acc') + tx('today', 'Làm hôm nay', 'sun', 'acc') + '</div></div>'
    }

    if (g.milestones.length) {
      const dn = g.milestones.filter(stDone).length
      h += '<section class=mtSec><div class=mtSecHd><h3 class=mtEy>' + (g.done ? 'Các chặng' : allDone(g) ? 'Tiến độ' : 'Chặng ' + (ci + 1) + '/' + g.milestones.length + ' · ' + esc(g.milestones[ci].title)) + '</h3></div>' +
        '<div class=mtBig role=img aria-label="Tiến độ theo chặng">' + g.milestones.map((m, i) => '<div class="' + (stLate(m) ? 'late ' : '') + (i === ci && !g.done ? 'cur' : '') + '" title="' + esc(m.title) + '"><i><u style="--w:' + stPct(m) + '%"></u></i></div>').join('') + '</div>' + '</section>' +
        '<section class=mtSec><h3 class=mtEy>Các chặng</h3><div class=mtStages>' + g.milestones.map((m, i) => stageHTML(g, m, i)).join('') + '</div></section>'
    }

    // tuần này / thói quen
    const wk = weekMin(g), target = (g.hours || 0) * 60
    let week = ''
    if (g.done) {
      week = '<div class=mtWk id=mtWeek><h3 class=mtEy>Tổng thời gian</h3><p class=mtBigNum>' + hm(g.total || 0) + '<span> đã tập trung</span></p></div>'
    } else {
      const pp = target ? Math.min(100, Math.round((wk / target) * 100)) : 0
      week = '<div class=mtWk id=mtWeek><h3 class=mtEy>Tuần này</h3>' + (target ? '<div class=mtWkRow title="Tuần này ' + hm(wk) + ' trên dự kiến ' + hm(target) + '"><div class=mtLine><u style="width:' + pp + '%"></u></div><b>' + hmS(wk) + ' / ' + hmS(target) + '</b></div>' : '<p class=mtBigNum>' + (wk ? hm(wk) : 'Chưa có phiên nào') + '</p>') +
        (g.sessions && g.sessions.length ? tx('sess', S.sessOpen ? 'Ẩn các phiên' : 'Xem ' + g.sessions.length + ' phiên tập trung', 'focus', 'soft') : '') +
        (S.sessOpen && g.sessions ? '<ul class=mtSess>' + g.sessions.map((s) => '<li><time>' + short(s[0]) + ' · ' + s[1] + '</time><span>' + esc(s[3]) + '</span><small>' + s[2] + ' phút</small></li>').join('') + '<li class=sum><time>Tổng</time><span></span><small>' + hm(wk) + '</small></li></ul>' : '') + '</div>'
    }
    const hb = g.habit
    const habit = '<div class=mtHab><h3 class=mtEy>Thói quen gắn kèm</h3>' + (hb
      ? '<p class=mtHabRow>' + icon('leaf') + '<span><b>' + esc(hb.name) + '</b><small>' + hb.now + '/' + hb.per + ' buổi tuần này</small></span></p>'
      : '<p class=mtHabRow none><span><small>Chưa gắn thói quen nào</small></span></p>' + (g.done ? '' : tx('habit', 'Gắn thói quen', 'leaf', 'soft'))) + '</div>'
    h += '<section class="mtSec mtFoot">' + week + habit + '</section>'
    h += g.done ? '' : '<div class=mtActs>' + tx('edit', 'Sửa', 'mtPen', 'soft') + (allDone(g) ? '' : tx('finish', 'Đánh dấu hoàn thành', 'check', 'soft')) + '</div>'
    return '<article style="--gc:' + g.col + '" class="mtDetail' + (g.done ? ' isDone' : '') + '" aria-label="Chi tiết mục tiêu">' + h + '</article>'
  }

  /* ---------- màn trống ---------- */
  const EX = [
    ['Hoàn thành đồ án tốt nghiệp', 'Nộp bản hoàn chỉnh cho thầy hướng dẫn', 'doan'],
    ['Đạt IELTS 7.0', 'Thi và có kết quả 7.0 trở lên', 'hoc'],
    ['Chạy được 10 km', 'Chạy liền 10 km không nghỉ', 'sk'],
  ]
  function emptyHTML() {
    return '<div class=mtEmpty><h2>Chưa có mục tiêu nào</h2><p>Mục tiêu là điều bạn muốn xong trong vài tuần hoặc vài tháng. Chia thành vài chặng, mỗi chặng có vài việc nhỏ.</p>' +
      '<button class=cta data-act=newGoal>' + icon('plus') + 'Tạo mục tiêu đầu tiên</button>' +
      '<h3 class=mtEy>Hoặc bắt đầu từ một ví dụ</h3><ul class=mtItems>' + EX.map((e, i) => '<li><button class=mtRow data-act=example data-i="' + i + '"><i class=dot style="background:' + lab(e[2]).color + '"></i><span class=tx><b>' + e[0] + '</b><small>Xong khi ' + e[1].charAt(0).toLowerCase() + e[1].slice(1) + '</small></span>' + icon('next') + '</button></li>').join('') + '</ul></div>'
  }

  /* ---------- vẽ ---------- */
  function render() {
    const el = $('goals'), n = S.goals.filter((g) => !g.done).length
    el.className = (S.mob && sel() ? 'mtDet' : '') + (S.goals.length ? '' : ' mtNone')
    el.innerHTML = '<header class=mtHead><div><h1>Mục tiêu</h1><p class=mtSub>' + (n ? n + ' đang theo đuổi' : S.goals.length ? 'Chưa có mục tiêu đang theo đuổi' : 'Chưa có mục tiêu nào') + '</p></div>' +
      (S.goals.length ? '<button class=mtNew data-act=newGoal>' + icon('plus') + 'Mục tiêu mới</button>' : '') + '</header>' +
      (S.goals.length
        ? '<div class=mtGrid><div class=mtList role=region aria-label="Danh sách mục tiêu">' + listHTML() + '</div><div class=mtCol>' + detailHTML() + '</div></div>'
        : '<div class=mtGrid><div class=mtList>' + emptyHTML() + '</div></div>')
    if (S.adding) $('mtAddIn')?.focus()
  }

  /* ---------- hành động ---------- */
  const find = (id) => { const g = sel(); for (const m of g.milestones) { const t = m.tasks.find((x) => x.id === id); if (t) return { t, m } } return null }
  function save(msg, undo) { render(); if (msg) notify(msg, () => { undo(); render() }) }

  const act = {
    pick: (b) => { S.sel = +b.dataset.i; S.mob = true; S.adding = null; render(); if (matchMedia('(max-width:840px)').matches) scrollTo(0, 0) },
    back: () => { S.mob = false; render(); scrollTo(0, 0) },
    doneTog: () => { S.doneOpen = !S.doneOpen; render() },
    tog: (b) => {
      const g = sel(), m = g.milestones.find((x) => x.id === b.dataset.m), i = g.milestones.indexOf(m)
      const cur = S.open[m.id] !== undefined ? S.open[m.id] : (i === curIdx(g) && !allDone(g) && !g.done)
      S.open[m.id] = !cur; render()
    },
    tick: (b) => {
      const g = sel(), f = find(b.dataset.t); if (!f || g.done) return
      const was = f.t.done; f.t.done = !was
      const wasAll = allDone(g)
      save(was ? 'Đã mở lại “' + f.t.title + '”' : (allDone(g) ? 'Xong hết việc của “' + g.title + '”' : 'Đã xong “' + f.t.title + '”'), () => { f.t.done = was })
    },
    focus: () => { const n = nextTask(sel()); notify('Mở Tập trung với “' + n.t.title + '”', () => {}) },
    plan: () => { const n = nextTask(sel()); notify('Chọn giờ trống cho “' + n.t.title + '”', () => {}) },
    today: () => { const n = nextTask(sel()); notify('Đã thêm “' + n.t.title + '” vào hôm nay', () => {}) },
    sess: () => { S.sessOpen = !S.sessOpen; render() },
    addOpen: (b) => { S.adding = b.dataset.m; render() },
    finish: () => {
      const g = sel(); const prev = { done: g.done, doneAt: g.doneAt, total: g.total }
      g.done = true; g.doneAt = TODAY; g.total = Math.round(weekMin(g) * 3 + 600); S.doneOpen = true
      save('Đã chuyển “' + g.title + '” sang Đã xong', () => Object.assign(g, prev))
    },
    reopen: () => {
      const g = sel(); const prev = { done: g.done }
      g.done = false
      save('Đã mở lại “' + g.title + '”', () => Object.assign(g, prev))
    },
    edit: () => goalForm(sel()),
    habit: () => goalForm(sel(), true),
    newGoal: () => goalForm(null),
    example: (b) => { const e = EX[+b.dataset.i]; goalForm(null, false, { title: e[0], doneWhen: e[1], labelId: e[2] }) },
  }

  /* ---------- form tạo / sửa (dùng chung desktop và mobile) ---------- */
  function goalForm(g, openMore, seed) {
    const v = g || seed || {}
    const F = { label: v.labelId || 'hoc', col: v.col || GC[S.goals.length % GC.length][0], habit: v.habit ? v.habit.name : '', due: v.due ? 'date' : null, dueTxt: v.due ? v.due.slice(8, 10) + '/' + v.due.slice(5, 7) + '/' + v.due.slice(0, 4) : '' }
    const more = !!openMore || !!(g && (g.hours || g.why || g.habit))
    const opts = (name, list, cur) => '<div class=mtOpts role=group>' + list.map(([k, t, c]) => '<button type=button data-opt="' + name + '" data-k="' + esc(k) + '" aria-pressed="' + (cur === k) + '">' + (c ? '<i class=dot style="background:' + c + '"></i>' : '') + esc(t) + '</button>').join('') + '</div>'
    const tag = (t) => '<em class=tag>· ' + t + '</em>'
    const PH = ['Đề cương', 'Viết chương 1–2', 'Chỉnh sửa và nộp']
    const stg = (v.milestones || []).map((m) => m.title)
    if (!stg.length) stg.push('', '', '')
    if (g && stg.length === 1 && !stg[0]) stg.length = 1
    const stgRow = (val, i) => '<li class=mtStgRow><i aria-hidden=true>' + (i + 1) + '</i><input aria-label="Chặng ' + (i + 1) + '" data-ph="' + i + '" placeholder="' + (g ? '' : PH[i] || '') + '" value="' + esc(val) + '"><button type=button class=mtStgX data-opt=delStage aria-label="Xóa chặng ' + (i + 1) + '">' + icon('x') + '</button></li>'
    const DUES = [['m1', '1 tháng', 1], ['m3', '3 tháng', 3], ['m6', '6 tháng', 6], ['date', 'Chọn ngày']]
    const addM = (n) => { const d = new Date(D0.getFullYear(), D0.getMonth() + n, D0.getDate()); return p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + d.getFullYear() }
    const dueHTML = () => '<div class=mtOpts role=group aria-label="Hạn">' + DUES.map(([k, t]) => '<button type=button data-opt=due data-k="' + k + '" aria-pressed="' + (F.due === k) + '">' + t + '</button>').join('') + '</div>' +
      '<p class=mtDueTo id=fDueTo' + (/^m\d$/.test(F.due || '') ? '' : ' hidden') + '>' + (/^m\d$/.test(F.due || '') ? '→ ' + addM(+F.due[1]) : '') + '</p>' +
      '<div id=fDueBox' + (F.due === 'date' ? '' : ' hidden') + '><input id=fDue inputmode=numeric aria-label="Hạn (ngày/tháng/năm)" placeholder="vd 15/01/2027" value="' + esc(F.dueTxt) + '"><em class=err id=fDueErr hidden>Nhập ngày dạng 15/01/2027</em></div>'
    show(g ? 'Sửa mục tiêu' : 'Mục tiêu mới',
      '<form class=mtForm id=mtForm autocomplete=off novalidate>' +
      '<label><span>Tên mục tiêu</span><input id=fTitle placeholder="Ví dụ: Hoàn thành đồ án tốt nghiệp" value="' + esc(v.title || '') + '"><em class=err id=fErr hidden>Đặt cho mục tiêu một cái tên nhé</em></label>' +
      '<label><span>Xong khi…' + tag('không bắt buộc') + '</span><input id=fDone placeholder="Nộp bản hoàn chỉnh cho thầy hướng dẫn" value="' + esc(v.doneWhen || '') + '"></label>' +
      '<div class=fld id=fDueFld><span>Hạn' + tag('không bắt buộc') + '</span>' + dueHTML() + '</div>' +
      '<div class=fld><span>' + (g ? 'Các chặng' : 'Chặng ban đầu') + tag('không bắt buộc') + '</span><ol class=mtStg id=fStages>' + stg.map(stgRow).join('') + '</ol><button type=button class="mtTx acc mtStgAdd" data-opt=addStage' + (stg.length >= 8 ? ' hidden' : '') + '>+ Thêm chặng</button></div>' +
      '<div class=fld><span>Màu</span><div class=hbCols role=radiogroup aria-label="Màu">' + GC.map(([c, n]) => '<button type=button role=radio data-opt=col data-k="' + c + '" aria-checked="' + (F.col === c) + '" aria-label="' + n + '" title="' + n + '" style="--c:' + c + '">' + icon('check') + '</button>').join('') + '</div></div>' +
      '<button type=button class=mtMore data-opt=more aria-expanded="' + more + '"><span class=ch>' + icon('next') + '</span>Thêm chi tiết</button>' +
      '<div class=mtMoreBox' + (more ? '' : ' hidden') + ' id=fMore>' +
      '<label><span>Giờ mỗi tuần</span><input id=fHours type=number min=1 max=40 step=0.5 inputmode=decimal placeholder="6" value="' + (v.hours || '') + '"></label>' +
      '<div class=fld><span>Nhãn</span><div id=fLabel>' + opts('label', D.labels.map((l) => [l.id, l.name, l.color]), F.label) + '</div></div>' +
      '<label><span>Lý do</span><textarea id=fWhy rows=2 placeholder="Vì sao bạn muốn làm điều này?">' + esc(v.why || '') + '</textarea></label>' +
      '<div class=fld><span>Thói quen gắn kèm</span><div id=fHabit>' + opts('habit', [['', 'Không gắn']].concat(HABITS.map((h) => [h, h])), F.habit) + '</div></div></div>' +
      '<div class=mtFormAct><button class=cta type=submit>' + (g ? 'Lưu thay đổi' : 'Tạo mục tiêu') + '</button><button type=button class="mtTx soft" onclick="closePanel()">Hủy</button></div></form>')
    const rows = () => [...$('fStages').querySelectorAll('.mtStgRow')]
    const renum = () => { const r = rows(); r.forEach((li, i) => { li.querySelector('i').textContent = i + 1; li.querySelector('input').setAttribute('aria-label', 'Chặng ' + (i + 1)); li.querySelector('button').setAttribute('aria-label', 'Xóa chặng ' + (i + 1)) }); document.querySelector('.mtStgAdd').hidden = r.length >= 8 }
    const addStage = () => { if (rows().length >= 8) return; $('fStages').insertAdjacentHTML('beforeend', stgRow('', rows().length)); renum(); const r = rows(); r[r.length - 1].querySelector('input').focus() }
    const parseDue = (t) => { const m = t.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); if (!m) return null; const d = new Date(+m[3], +m[2] - 1, +m[1]); return d.getMonth() === +m[2] - 1 && d.getDate() === +m[1] ? m[3] + '-' + p2(+m[2]) + '-' + p2(+m[1]) : null }
    const dueVal = () => { if (/^m\d$/.test(F.due || '')) { const t = addM(+F.due[1]); return t.slice(6) + '-' + t.slice(3, 5) + '-' + t.slice(0, 2) } if (F.due === 'date') return parseDue($('fDue').value) || undefined }
    const f = $('mtForm')
    f.onclick = (e) => {
      const b = e.target.closest('[data-opt]'); if (!b) return
      const k = b.dataset.opt
      if (k === 'more') { const x = b.getAttribute('aria-expanded') !== 'true'; b.setAttribute('aria-expanded', x); $('fMore').hidden = !x; return }
      if (k === 'col') { F.col = b.dataset.k; b.parentElement.querySelectorAll('button').forEach((x) => x.setAttribute('aria-checked', x === b)); return }
      if (k === 'addStage') return addStage()
      if (k === 'delStage') {
        const li = b.closest('li'), r = rows()
        if (r.length === 1) { li.querySelector('input').value = ''; li.querySelector('input').focus(); return }
        const i = r.indexOf(li); li.remove(); renum(); const n = rows(); n[Math.min(i, n.length - 1)].querySelector('input').focus(); return
      }
      if (k === 'due') {
        F.due = F.due === b.dataset.k ? null : b.dataset.k
        b.parentElement.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x.dataset.k === F.due))
        const pre = /^m\d$/.test(F.due || ''); $('fDueTo').hidden = !pre; $('fDueTo').textContent = pre ? '→ ' + addM(+F.due[1]) : ''
        $('fDueBox').hidden = F.due !== 'date'; $('fDueErr').hidden = true
        if (F.due === 'date') $('fDue').focus()
        return
      }
      F[k] = b.dataset.k; b.parentElement.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b))
    }
    f.onkeydown = (e) => {
      if (e.key !== 'Enter' || !e.target.closest('.mtStgRow')) return
      e.preventDefault()
      const r = rows(), i = r.indexOf(e.target.closest('li'))
      if (i < r.length - 1) r[i + 1].querySelector('input').focus()
      else if (e.target.value.trim()) addStage()
    }
    f.onsubmit = (e) => {
      e.preventDefault()
      const title = $('fTitle').value.trim()
      if (!title) { $('fErr').hidden = false; $('fTitle').focus(); return }
      if (F.due === 'date' && $('fDue').value.trim() && !parseDue($('fDue').value)) { $('fDueErr').hidden = false; $('fDue').focus(); return }
      const lines = rows().map((li) => li.querySelector('input').value.trim()).filter(Boolean)
      const data = { col: F.col, title, doneWhen: $('fDone').value.trim() || undefined, due: dueVal(), hours: +$('fHours').value || undefined, why: $('fWhy').value.trim() || undefined, labelId: F.label, habit: F.habit ? { name: F.habit, now: 0, per: 3 } : null }
      closePanel()
      if (g) {
        const old = JSON.stringify(g)
        const ms = lines.map((t, i) => { const m = g.milestones[i]; return m ? Object.assign(m, { title: t }) : M(t, null, []) })
        g.milestones.slice(lines.length).forEach((m) => { if (m.tasks.length) ms.push(m) })
        Object.assign(g, data, { milestones: ms.length ? ms : g.milestones })
        save('Đã lưu “' + g.title + '”', () => { const o = JSON.parse(old); Object.keys(g).forEach((k) => delete g[k]); Object.assign(g, o) })
      } else {
        const ng = G(Object.assign(data, { milestones: (lines.length ? lines : ['Chặng 1']).map((t) => M(t, null, [])) }))
        S.goals.unshift(ng); S.sel = 0; S.mob = true; S.adding = null
        save('Đã tạo “' + ng.title + '”', () => { S.goals.splice(S.goals.indexOf(ng), 1); S.sel = 0; if (!S.goals.length) S.mob = false })
        scrollTo(0, 0)
      }
    }
    setTimeout(() => (g && !openMore ? null : $('fTitle')?.focus()), 80)
  }

  /* ---------- gắn việc từ Hộp việc (đề xuất 5) ---------- */
  const FROM = 'Viết phần 3.2 phương pháp'
  function attach(step, gi) {
    const act0 = S.goals.filter((g) => !g.done)
    if (step === 1) {
      show('Gắn vào mục tiêu',
        '<p class=mtFrom>Từ Hộp việc: “' + FROM + '”</p><p class=mtStep><b>Bước 1/2</b> · Chọn mục tiêu</p>' +
        '<ul class="mtItems mtPick">' + act0.map((g) => '<li><button class=mtRow data-a=goal data-id="' + g.id + '">' + dot(g) + '<span class=tx><b>' + esc(g.title) + '</b><small>' + esc(stageLine(g)) + '</small></span>' + icon('next') + '</button></li>').join('') + '</ul>')
    } else {
      const g = S.goals.find((x) => x.id === gi), ci = curIdx(g)
      show('Gắn vào mục tiêu',
        '<p class=mtFrom>Từ Hộp việc: “' + FROM + '”</p><button class="mtTx soft mtBack2" data-a=again>' + icon('mtLeft') + 'Chọn lại mục tiêu</button>' +
        '<p class=mtStep><b>Bước 2/2</b> · Chọn chặng của “' + esc(g.title) + '”</p>' +
        '<ul class="mtItems mtPick">' + g.milestones.map((m, i) => { const dn = stDone(m); return '<li><button class=mtRow data-a=stage data-id="' + g.id + '" data-m="' + m.id + '"' + (dn ? ' disabled' : '') + '><span class=tx><b>' + esc(m.title) + '</b><small>' + (dn ? 'Đã xong' : (m.due ? 'hạn ' + short(m.due) + ' · ' : '') + m.tasks.filter((t) => t.done).length + '/' + m.tasks.length + ' việc') + '</small></span>' + (i === ci && !dn ? '<em class=now>Đang làm</em>' : dn ? '' : icon('next')) + '</button></li>' }).join('') + '</ul>')
    }
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('#content [data-a]'); if (!b) return
    const a = b.dataset.a
    if (a === 'goal') attach(2, b.dataset.id)
    else if (a === 'again') attach(1)
    else if (a === 'stage') {
      const g = S.goals.find((x) => x.id === b.dataset.id), m = g.milestones.find((x) => x.id === b.dataset.m), t = T(FROM, 0, 45)
      closePanel(); m.tasks.push(t); S.sel = S.goals.indexOf(g); S.open[m.id] = true; S.mob = true
      save('Đã gắn vào “' + g.title + '” · ' + m.title, () => { m.tasks.splice(m.tasks.indexOf(t), 1) })
    }
  })

  /* ---------- sự kiện ---------- */
  $('goals').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b || !act[b.dataset.act]) return
    act[b.dataset.act](b)
  })
  document.addEventListener('submit', (e) => {
    const f = e.target
    if (f.dataset.form === 'addTask') {
      e.preventDefault(); const v = f.querySelector('input').value.trim(); if (!v) return
      const g = sel(), m = g.milestones.find((x) => x.id === f.dataset.m), t = T(v, 0, 30)
      m.tasks.push(t); S.adding = null
      save('Đã thêm “' + v + '”', () => { m.tasks.splice(m.tasks.indexOf(t), 1) })
    } else if (f.dataset.form === 'first') {
      e.preventDefault(); const v = $('mtFirstIn').value.trim(); if (!v) { $('mtFirstIn').focus(); return }
      const g = sel(); if (!g.milestones.length) g.milestones.push(M('Chặng 1', null, []))
      const m = g.milestones[0], t = T(v, 0, 30); m.tasks.push(t); S.first = ''
      save('Bước đầu tiên: “' + v + '”', () => { m.tasks.splice(m.tasks.indexOf(t), 1) })
    }
  })
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.adding) { S.adding = null; render() } })

  render()
  if (KEY === 'form') goalForm(null)
  if (KEY === 'gan-viec') attach(1)
  if (KEY === 'gan-viec-2') attach(2, sel().id)
  if (KEY === 'gio-tap-trung') setTimeout(() => { const el = $('mtWeek'); if (el) scrollTo(0, el.getBoundingClientRect().top + scrollY - 90) }, 60)
  if (P.get('canh') && typeof scenes !== 'undefined' && scenes[P.get('canh')]) { scene = P.get('canh'); refreshDay() }
})()
