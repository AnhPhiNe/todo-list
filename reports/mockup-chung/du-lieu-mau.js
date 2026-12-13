/*
 * Nhịp · Dữ liệu mẫu chung cho mọi mockup (chốt 13/12/2026)
 *
 * Cùng định dạng AppData trong src/store/types.ts để khi tích hợp có thể nạp thẳng vào app.
 * Nhân vật: An, sinh viên năm cuối, vừa ôn TOEIC vừa làm đồ án, làm thêm buổi tối.
 * Mốc giờ: Chủ nhật 13/12/2026, 17:45 (phút 1065). Giờ tính bằng phút từ 0h.
 *
 * Dùng trong mockup:
 *   <script src="../mockup-chung/du-lieu-mau.js"></script>
 *   const d = NHIP_MAU.tinhHuong('binh-thuong')   // trả về bản sao AppData + { now, today }
 *   NHIP_MAU.danhSach                              // tên và mô tả các tình huống
 */
(function () {
  var TODAY = '2026-12-13';
  var NOW = 1065;

  function addDays(iso, n) {
    var d = new Date(iso + 'T00:00:00');
    d.setDate(d.getDate() + n);
    // theo giờ máy, không dùng toISOString(): ở UTC+7 nó lùi về hôm trước
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  var LABELS = [
    { id: 'hoc', name: 'Học tập', color: '#7CE3B0', core: true },
    { id: 'viec', name: 'Công việc', color: '#FFB45C', core: true },
    { id: 'sk', name: 'Thể thao', color: '#9EC2FF', core: true },
    { id: 'canhan', name: 'Cá nhân', color: '#FF9AC6', core: true },
    { id: 'doan', name: 'Đồ án', color: '#C9B6FF' },
  ];

  var id = 0;
  function t(title, labelId, duration, extra) {
    id += 1;
    var task = { id: 'm' + id, title: title, labelId: labelId, duration: duration, status: 'inbox', createdAt: addDays(TODAY, -2) };
    for (var k in extra) task[k] = extra[k];
    return task;
  }
  function at(start, extra) {
    var o = { status: 'scheduled', date: TODAY, start: start };
    for (var k in extra) o[k] = extra[k];
    return o;
  }

  /* Ngày bình thường: 6 việc có giờ (2 đã xong, 1 đang làm lúc 17:45), 8 việc trong Hộp việc */
  function binhThuong() {
    id = 0;
    var tasks = [
      t('Sửa lỗi đăng nhập trên app nhóm', 'viec', 60, at(480, { status: 'done', doneAt: TODAY })),
      t('Ôn chương 4 Giải tích', 'hoc', 60, at(570, { status: 'done', doneAt: TODAY })),
      t('Chuẩn bị slide thuyết trình nhóm', 'doan', 90, at(840)),
      t('Luyện nghe đề 4', 'hoc', 45, at(1050, { note: 'Part 3 và Part 4, nghe lại câu sai' })),
      t('Đi bộ ven hồ', 'sk', 30, at(1110)),
      t('Tổng kết tuần', 'canhan', 30, at(1230)),
      t('Gửi email cho thầy hướng dẫn về đề cương', 'doan', 15, { urgent: true, due: addDays(TODAY, 2) }),
      t('Đọc paper về mô hình gợi ý', 'doan', 60, { due: addDays(TODAY, 5) }),
      t('Mua quà sinh nhật Mai', 'canhan', 30, { due: addDays(TODAY, 3) }),
      t('Đặt lịch khám răng', 'canhan', 10),
      t('Học 20 từ vựng chủ đề văn phòng', 'hoc', 20),
      t('Nộp bảng chấm công tháng 12', 'viec', 15, { due: TODAY, dueTime: 1320 }),
      t('Đọc Atomic Habits chương 3', 'canhan', 40, { createdAt: addDays(TODAY, -12) }),
      t('Gia hạn thẻ thư viện', 'canhan', 5, { createdAt: addDays(TODAY, -15) }),
      t('Học guitar cơ bản', 'canhan', 30, { status: 'later' }),
    ];
    return base(tasks);
  }

  function base(tasks) {
    return {
      labels: LABELS.slice(),
      tasks: tasks,
      habits: [
        { id: 'h1', name: 'Thiền 10 phút', labelId: 'canhan', perWeek: 7, at: '06:30', log: log([0, 1, 2, 3, 5, 6]) },
        { id: 'h2', name: 'Uống đủ nước', labelId: 'sk', perWeek: 7, log: log([0, 1, 2, 4, 5, 6]) },
        { id: 'h3', name: 'Đọc sách 20 trang', labelId: 'hoc', perWeek: 5, at: '21:30', log: log([1, 2, 3, 4]), goalId: 'g1' },
        { id: 'h4', name: 'Đi bộ', labelId: 'sk', perWeek: 4, at: '18:30', log: log([1, 3]) },
      ],
      goals: [
        {
          id: 'g1', title: 'Đạt TOEIC 750', doneWhen: '750 điểm', why: 'Điều kiện tốt nghiệp đúng hạn', labelId: 'hoc',
          start: '2026-10-01', due: '2027-04-20', hours: 4,
          milestones: [
            { id: 'g1m1', title: 'Nắm chắc ngữ pháp nền', tasks: [1, 2, 3, 4, 5].map(function (n) { return { id: 'g1m1t' + n, title: 'Bài ngữ pháp ' + n, done: true }; }) },
            { id: 'g1m2', title: 'Luyện 8 đề Listening', due: '2027-01-02', tasks: [1, 2, 3, 4, 5, 6, 7, 8].map(function (n) { return { id: 'g1m2t' + n, title: 'Đề ' + n, done: n < 4, taskId: n === 4 ? 'm4' : undefined }; }) },
            { id: 'g1m3', title: 'Thi thử toàn bài', tasks: [] },
          ],
        },
        {
          id: 'g2', title: 'Hoàn thành đồ án tốt nghiệp', doneWhen: 'Bảo vệ thành công', labelId: 'doan', due: '2027-05-30',
          milestones: [
            { id: 'g2m1', title: 'Đề cương', due: addDays(TODAY, 7), tasks: [{ id: 'g2m1t1', title: 'Gửi email cho thầy hướng dẫn về đề cương', done: false, taskId: 'm7' }, { id: 'g2m1t2', title: 'Đọc paper về mô hình gợi ý', done: false, taskId: 'm8' }] },
            { id: 'g2m2', title: 'Xây dựng mô hình', tasks: [] },
          ],
        },
      ],
      focus: [
        { id: 'f1', date: TODAY, start: 480, minutes: 50, title: 'Sửa lỗi đăng nhập trên app nhóm', labelId: 'viec' },
        { id: 'f2', date: TODAY, start: 570, minutes: 25, title: 'Ôn chương 4 Giải tích', labelId: 'hoc' },
        { id: 'f3', date: TODAY, start: 600, minutes: 25, title: 'Ôn chương 4 Giải tích', labelId: 'hoc' },
      ],
      journal: [
        { date: addDays(TODAY, -1), mood: 3, answers: ['Làm xong slide trước hạn, cảm giác nhẹ hẳn.'] },
        { date: addDays(TODAY, -2), mood: 4, answers: ['Chạy hết 5km không nghỉ.'] },
      ],
      settings: { glass: 'canbang', focusGoalMinutes: 120 },
      memories: [],
    };
  }

  function log(daysAgo) {
    var o = {};
    daysAgo.forEach(function (n) { o[addDays(TODAY, -n)] = true; });
    return o;
  }

  var SCENES = {
    'binh-thuong': ['Ngày bình thường', '6 việc có giờ, 2 đã xong, 1 đang làm lúc 17:45, 8 việc chưa xếp giờ.', binhThuong],
    'trong': ['Chưa có gì', 'Người dùng mới: không việc, không thói quen, không mục tiêu.', function () {
      var d = base([]); d.habits = []; d.goals = []; d.focus = []; d.journal = []; return d;
    }],
    'it': ['Ít việc', '2 việc trong Hộp việc, 1 việc có giờ tối nay.', function () {
      id = 0; return base([t('Tổng kết tuần', 'canhan', 30, at(1230)), t('Đặt lịch khám răng', 'canhan', 10), t('Mua quà sinh nhật Mai', 'canhan', 30)]);
    }],
    'day': ['Rất nhiều việc', '50 việc chưa xếp giờ, nhiều nhãn và hạn khác nhau, cộng lịch ngày bình thường.', function () {
      var d = binhThuong();
      var words = ['Ôn', 'Viết', 'Gửi', 'Đọc', 'Sửa', 'Gọi', 'Mua', 'Dọn', 'Đăng ký', 'Chuẩn bị'];
      var objs = ['báo cáo tuần', 'bài tập nhóm', 'hồ sơ học bổng', 'tài liệu đồ án', 'đề thi thử', 'email khách hàng', 'phòng trọ', 'lịch thực tập', 'ghi chú buổi học', 'hóa đơn điện'];
      var labels = ['hoc', 'viec', 'canhan', 'doan', 'sk'];
      for (var i = 0; i < 42; i++) {
        d.tasks.push(t(words[i % 10] + ' ' + objs[(i * 3) % 10] + (i > 9 ? ' (' + (Math.floor(i / 10) + 1) + ')' : ''), labels[i % 5], [10, 15, 25, 30, 45, 60, 90][i % 7],
          i % 6 === 0 ? { due: addDays(TODAY, (i % 9) - 2) } : i % 11 === 0 ? { urgent: true } : { createdAt: addDays(TODAY, -(i % 20)) }));
      }
      return d;
    }],
    'ten-dai': ['Tên việc dài', 'Tên việc hai, ba dòng và ghi chú dài để thử cắt chữ.', function () {
      var d = binhThuong();
      d.tasks[3].title = 'Luyện nghe đề 4 phần Part 3 và Part 4, nghe lại toàn bộ các câu sai và ghi chép từ vựng mới vào sổ';
      d.tasks.push(t('Hoàn thiện chương 2 của báo cáo đồ án: tổng quan các phương pháp gợi ý dựa trên đồ thị tri thức và so sánh với hướng tiếp cận học sâu', 'doan', 120, { due: addDays(TODAY, 4) }));
      return d;
    }],
    'qua-han': ['Việc quá hạn', '3 việc có giờ đã qua mà chưa xong, 2 việc quá hạn chót.', function () {
      var d = binhThuong();
      d.tasks[0].status = 'scheduled'; delete d.tasks[0].doneAt;
      d.tasks.push(t('Nộp bài tập Kinh tế lượng', 'hoc', 60, { due: addDays(TODAY, -1) }));
      d.tasks.push(t('Trả sách thư viện', 'canhan', 15, { due: addDays(TODAY, -3) }));
      return d;
    }],
    'trung-gio': ['Trùng giờ', '2 việc cùng 17:30–18:15, phải chọn việc làm trước.', function () {
      var d = binhThuong();
      d.tasks.push(t('Họp nhóm đồ án qua Meet', 'doan', 45, at(1050)));
      return d;
    }],
    'xong-het': ['Xong hết', 'Mọi việc hôm nay đã xong, 21:45.', function () {
      var d = binhThuong();
      d.tasks.forEach(function (x) { if (x.status === 'scheduled') { x.status = 'done'; x.doneAt = TODAY; } });
      return Object.assign(d, { now: 1305 });
    }],
  };

  window.NHIP_MAU = {
    today: TODAY,
    now: NOW,
    danhSach: Object.keys(SCENES).map(function (k) { return { id: k, ten: SCENES[k][0], moTa: SCENES[k][1] }; }),
    tinhHuong: function (key) {
      var s = SCENES[key] || SCENES['binh-thuong'];
      var d = s[2]();
      var out = JSON.parse(JSON.stringify(d));
      out.today = TODAY;
      out.now = d.now || NOW;
      return out;
    },
  };
})();
