import { asDeadline, parseQuickAdd } from './quickadd';
import { CORE_LABELS } from '../store/seed';

// 2026-12-01 là thứ ba. Tuần này: T2 30/11 ... CN 6/12. Tuần sau: T2 7/12 ... CN 13/12.
const ctx = { today: '2026-12-01', labels: CORE_LABELS };
const p = (s: string, over: { today?: string; now?: number } = {}) => parseQuickAdd(s, { ...ctx, ...over });
const SUN = { today: '2026-12-06' }; // chủ nhật

describe('các câu từng sai', () => {
  it('"thứ 6 tuần sau" là thứ sáu của tuần kế, không phải thứ sáu tuần này', () => {
    const r = p('Đi khám răng 9h30 thứ 6 tuần sau');
    expect(r).toMatchObject({ title: 'Đi khám răng', date: '2026-12-11', start: 570 });
    expect(r.due).toBeUndefined();
  });

  it('khoảng "từ 17h30 đến 19h30" thành giờ bắt đầu và thời lượng', () => {
    const r = p('Tập gym từ 17h30 đến 19h30 hôm nay');
    expect(r).toMatchObject({ title: 'Tập gym', date: '2026-12-01', start: 1050, duration: 120, labelId: 'sk' });
  });

  it('"ngày 15/12" bỏ luôn chữ ngày', () => {
    const r = p('Nộp báo cáo ngày 15/12');
    expect(r).toMatchObject({ title: 'Nộp báo cáo', date: '2026-12-15' });
    expect(r.start).toBeUndefined();
  });

  it('"mỗi ngày 20h" là việc lặp hằng ngày', () => {
    const r = p('Học tiếng Anh mỗi ngày 20h');
    expect(r).toMatchObject({ title: 'Học tiếng Anh', date: '2026-12-01', start: 1200, repeat: { cadence: 'daily' } });
  });

  it('"cuối tuần" là thứ bảy và "2 tiếng" là thời lượng', () => {
    const r = p('Ôn thi 2 tiếng cuối tuần');
    expect(r).toMatchObject({ title: 'Ôn thi', date: '2026-12-05', duration: 120, labelId: 'hoc' });
    expect(r.start).toBeUndefined();
  });
});

describe('giờ là giờ hẹn, hạn chót phải nói rõ', () => {
  it('câu đầy đủ: giờ là lịch hẹn, không phải hạn', () => {
    const r = p('Nộp báo cáo thực tập thứ 6 lúc 9h 30p #công-việc !cao');
    expect(r).toMatchObject({ title: 'Nộp báo cáo thực tập', date: '2026-12-04', start: 540, duration: 30, labelId: 'viec', urgent: true });
    expect(r.due).toBeUndefined();
    expect(r.dueTime).toBeUndefined();
    expect(r.guessed).toBeUndefined();
  });

  it('"hạn" trước ngày giờ thì là hạn chót', () => {
    const r = p('nộp báo cáo hạn thứ 6 9h');
    expect(r).toMatchObject({ title: 'Nộp báo cáo', due: '2026-12-04', dueTime: 540 });
    expect(r.date).toBeUndefined();
    expect(r.start).toBeUndefined();
  });

  it('"trước 5h chiều" không nói ngày thì hạn là hôm nay', () => {
    const r = p('gửi hồ sơ trước 5h chiều');
    expect(r).toMatchObject({ title: 'Gửi hồ sơ', due: '2026-12-01', dueTime: 1020 });
    expect(r.date).toBeUndefined();
  });

  it('"deadline" và "hạn chót" kèm ngày', () => {
    expect(p('làm slide deadline 15/12')).toMatchObject({ title: 'Làm slide', due: '2026-12-15' });
    expect(p('làm slide hạn chót 20/12 lúc 10h')).toMatchObject({ title: 'Làm slide', due: '2026-12-20', dueTime: 600 });
  });

  it('hạn chót ghép "hạn trước 15/12" cắt sạch cả "hạn" lẫn "trước"', () => {
    const r = p('nộp báo cáo hạn trước 15/12');
    expect(r).toMatchObject({ title: 'Nộp báo cáo', due: '2026-12-15' });
    expect(r.date).toBeUndefined();
    expect(p('nộp báo cáo hạn chót trước 15/12 lúc 17h')).toMatchObject({ title: 'Nộp báo cáo', due: '2026-12-15', dueTime: 1020 });
  });

  it('hạn chót "hạn là 15/12" và "hạn chót là / deadline là" nhận đúng hạn', () => {
    const r = p('nộp báo cáo hạn là 15/12');
    expect(r).toMatchObject({ title: 'Nộp báo cáo', due: '2026-12-15' });
    expect(r.date).toBeUndefined();
    expect(p('nộp báo cáo hạn chót là 15/12')).toMatchObject({ title: 'Nộp báo cáo', due: '2026-12-15' });
    expect(p('làm slide deadline là 15/12')).toMatchObject({ title: 'Làm slide', due: '2026-12-15' });
  });

  it('chữ "hạn" không đứng sát ngày giờ thì không phải hạn chót', () => {
    const r = p('Gia hạn hộ chiếu thứ 6');
    expect(r.due).toBeUndefined();
    expect(r.date).toBe('2026-12-04');
    expect(r.title).toBe('Gia hạn hộ chiếu');
  });

  it('có giờ mà không nói ngày thì hẹn trong hôm nay', () => {
    const r = p('gọi điện lúc 4h chiều');
    expect(r).toMatchObject({ date: '2026-12-01', start: 960 });
    expect(r.due).toBeUndefined();
  });

  it('asDeadline đổi lịch hẹn thành hạn chót', () => {
    const r = asDeadline(p('họp nhóm mai 3h chiều'), '2026-12-01');
    expect(r).toMatchObject({ due: '2026-12-02', dueTime: 900 });
    expect(r.date).toBeUndefined();
    expect(r.start).toBeUndefined();
    expect(asDeadline({ title: 'x' }, '2026-12-01')).toEqual({ title: 'x' });
  });
});

describe('ngày', () => {
  it('mai, mốt, ngày kia, ngày mai', () => {
    expect(p('họp nhóm mai').date).toBe('2026-12-02');
    expect(p('họp nhóm ngày mai').date).toBe('2026-12-02');
    expect(p('họp nhóm mốt').date).toBe('2026-12-03');
    expect(p('họp nhóm ngày kia').date).toBe('2026-12-03');
    expect(p('họp nhóm ngày mai').title).toBe('Họp nhóm');
  });

  it('hôm nay, tối nay, sáng mai, chiều thứ 6: buổi không có giờ thì chỉ đặt ngày', () => {
    expect(p('đi chợ hôm nay')).toMatchObject({ title: 'Đi chợ', date: '2026-12-01' });
    expect(p('đi chợ tối nay')).toMatchObject({ title: 'Đi chợ', date: '2026-12-01' });
    expect(p('đi chợ sáng mai')).toMatchObject({ title: 'Đi chợ', date: '2026-12-02' });
    expect(p('đi chợ chiều thứ 6')).toMatchObject({ title: 'Đi chợ', date: '2026-12-04' });
    for (const s of ['đi chợ tối nay', 'đi chợ sáng mai', 'đi chợ chiều thứ 6']) expect(p(s).start).toBeUndefined();
  });

  it('buổi của ngày đẩy giờ trần sang chiều tối', () => {
    expect(p('họp nhóm mai 3h chiều')).toMatchObject({ title: 'Họp nhóm', date: '2026-12-02', start: 900 });
    expect(p('gọi điện chiều nay lúc 4h')).toMatchObject({ date: '2026-12-01', start: 960 });
    expect(p('xem phim tối nay 8h')).toMatchObject({ date: '2026-12-01', start: 1200 });
    expect(p('họp chiều thứ 6 3h')).toMatchObject({ date: '2026-12-04', start: 900 });
    expect(p('họp 3h thứ 6 chiều')).toMatchObject({ date: '2026-12-04', start: 900 });
  });

  it('thứ X một mình là ngày gần nhất sắp tới, không phải hôm nay', () => {
    expect(p('họp thứ 6').date).toBe('2026-12-04');
    expect(p('họp thứ 3').date).toBe('2026-12-08');
    expect(p('họp thứ 2').date).toBe('2026-12-07');
    expect(p('họp thứ tư').date).toBe('2026-12-02');
    expect(p('đi chợ cn').date).toBe('2026-12-06');
    expect(p('đi chơi t7').date).toBe('2026-12-05');
    expect(p('đi chợ chủ nhật').date).toBe('2026-12-06');
  });

  it('tuần bắt đầu từ thứ hai: thứ X tuần sau', () => {
    expect(p('họp thứ 2 tuần sau').date).toBe('2026-12-07');
    expect(p('họp thứ 6 tuần sau').date).toBe('2026-12-11');
    expect(p('họp chủ nhật tuần sau').date).toBe('2026-12-13');
    expect(p('họp tuần sau thứ 6').date).toBe('2026-12-11');
    expect(p('họp thứ 6 tuần tới').date).toBe('2026-12-11');
    expect(p('họp thứ 6 tuần sau').title).toBe('Họp');
  });

  it('chủ nhật hỏi thứ X tuần sau vẫn là tuần bắt đầu thứ hai kế tiếp', () => {
    expect(p('họp thứ 6 tuần sau', SUN).date).toBe('2026-12-11');
    expect(p('họp thứ 2 tuần sau', SUN).date).toBe('2026-12-07');
    expect(p('họp thứ 6', SUN).date).toBe('2026-12-11');
    expect(p('họp tuần sau', SUN).date).toBe('2026-12-07');
  });

  it('"tuần này" ép thứ về tuần hiện tại, đã qua thì sang tuần sau', () => {
    expect(p('họp thứ 6 tuần này').date).toBe('2026-12-04');
    expect(p('họp thứ 2 tuần này').date).toBe('2026-12-07');
    expect(p('họp thứ 6 này').date).toBe('2026-12-04');
  });

  it('"tuần sau" một mình là thứ hai của tuần sau', () => {
    const r = p('Làm slide tuần sau');
    expect(r).toMatchObject({ title: 'Làm slide', date: '2026-12-07' });
    expect(r.start).toBeUndefined();
  });

  it('"cuối tuần" là thứ bảy; chủ nhật thì là thứ bảy tuần tới', () => {
    expect(p('đi siêu thị cuối tuần').date).toBe('2026-12-05');
    expect(p('đi siêu thị cuối tuần', { today: '2026-12-05' }).date).toBe('2026-12-05');
    expect(p('đi siêu thị cuối tuần', SUN).date).toBe('2026-12-12');
    expect(p('đi siêu thị cuối tuần').title).toBe('Đi siêu thị');
  });

  it('ngày dạng 15/12, ngày 15 tháng 12, mùng 5, ngày 20', () => {
    expect(p('đóng học phí 15/12')).toMatchObject({ title: 'Đóng học phí', date: '2026-12-15' });
    expect(p('đóng học phí ngày 5 tháng 12')).toMatchObject({ title: 'Đóng học phí', date: '2026-12-05' });
    expect(p('cúng mùng 5')).toMatchObject({ title: 'Cúng', date: '2026-12-05' });
    expect(p('trả tiền ngày 20')).toMatchObject({ title: 'Trả tiền', date: '2026-12-20' });
  });

  it('ngày đã qua thì chuyển sang năm sau hoặc tháng sau', () => {
    expect(p('khám răng 3/1').date).toBe('2027-01-03');
    expect(p('khám răng 30/11').date).toBe('2027-11-30');
    expect(p('cúng mùng 1', SUN).date).toBe('2027-01-01');
    expect(p('cúng mùng 1').date).toBe('2026-12-01');
  });

  it('ngày không có thật bị bỏ qua', () => {
    const r = p('nộp bài 31/2');
    expect(r.date).toBeUndefined();
    expect(r.title).toBe('Nộp bài 31/2');
  });

  it('năm trong dd/mm/yyyy chỉ nhận 2 hoặc 4 chữ số, không nhận năm 3 chữ số', () => {
    const bad = p('nộp bài 15/12/202');
    expect(bad.date).toBeUndefined();
    expect(bad.title).toBe('Nộp bài 15/12/202');
    expect(p('nộp bài 15/12/27')).toMatchObject({ title: 'Nộp bài', date: '2027-12-15' });
    expect(p('nộp bài 15/12/2027')).toMatchObject({ title: 'Nộp bài', date: '2027-12-15' });
  });

  it('buổi cạnh ngày tường minh: cắt gọn buổi và áp buổi cho giờ', () => {
    const r1 = p('đi chợ chiều 15/12');
    expect(r1).toMatchObject({ title: 'Đi chợ', date: '2026-12-15' });
    expect(r1.start).toBeUndefined();
    expect(p('họp chiều 15/12 lúc 3h')).toMatchObject({ title: 'Họp', date: '2026-12-15', start: 900 });
    expect(p('đi chợ sáng 15 tháng 12')).toMatchObject({ title: 'Đi chợ', date: '2026-12-15' });
    expect(p('đi chợ tối ngày 20')).toMatchObject({ title: 'Đi chợ', date: '2026-12-20' });
    expect(p('Đi chợ với Chiều 15/12')).toMatchObject({ title: 'Đi chợ với Chiều', date: '2026-12-15' });
  });

  it('"ngay <số>" không dấu không bị nhận thành ngày trong tháng', () => {
    expect(p('trả ngay 20 triệu')).toMatchObject({ title: 'Trả ngay 20 triệu' });
    expect(p('trả ngay 20 triệu').date).toBeUndefined();
    expect(p('làm ngay 5 bài')).toMatchObject({ title: 'Làm ngay 5 bài' });
    expect(p('làm ngay 5 bài').date).toBeUndefined();
  });

  it('phân số với các đơn vị bài, ký, chương, sao, việc, mục, cuốn, tập, trang không phải ngày', () => {
    for (const s of [
      'làm 3/5 bài tập',
      'mua 1/2 ký gạo',
      'đọc 2/5 chương',
      'đánh giá 4/5 sao',
      'xong 3/5 việc',
      'hoàn thành 2/4 mục',
      'đọc 1/3 cuốn sách',
      'xem 3/12 tập phim',
      'đọc 5/10 trang',
    ]) {
      expect(p(s).date).toBeUndefined();
    }
    expect(p('ngày 15/12 tập gym')).toMatchObject({ title: 'Tập gym', date: '2026-12-15' });
  });
});

describe('giờ', () => {
  it.each([
    ['họp 3h chiều', 900],
    ['họp 9h tối', 1260],
    ['họp 12h trưa', 720],
    ['họp 9h kém 15', 525],
    ['họp 9 giờ kém 15', 525],
    ['họp 17h30', 1050],
    ['họp 5 rưỡi chiều', 1050],
    ['họp 9h rưỡi', 570],
    ['họp 9:30', 570],
    ['họp 9 giờ sáng', 540],
    ['họp lúc 9 giờ', 540],
    ['họp lúc 9', 540],
    ['họp 1h trưa', 780],
    ['họp 7h sáng', 420],
    ['họp chiều 3h', 900],
    ['họp 3 giờ 15 chiều', 915],
  ])('%s', (s, start) => {
    const r = p(s);
    expect(r.start).toBe(start);
    expect(r.title).toBe('Họp');
    expect(r.date).toBe('2026-12-01');
  });

  it('khoảng giờ có buổi và dấu gạch', () => {
    expect(p('họp từ 5h chiều đến 7h tối')).toMatchObject({ title: 'Họp', start: 1020, duration: 120 });
    expect(p('họp từ 5h đến 7h tối')).toMatchObject({ start: 1020, duration: 120 });
    expect(p('họp từ 9h đến 3h chiều')).toMatchObject({ start: 540, duration: 360 });
    expect(p('họp 9h-10h30')).toMatchObject({ title: 'Họp', start: 540, duration: 90 });
    expect(p('họp 9h - 10h')).toMatchObject({ start: 540, duration: 60 });
    expect(p('chiều nay họp từ 3h đến 5h')).toMatchObject({ start: 900, duration: 120 });
  });

  it('thời lượng: phút, tiếng, rưỡi, 1g30, nửa tiếng', () => {
    expect(p('đọc sách 1.5 tiếng').duration).toBe(90);
    expect(p('đọc sách 1,5 tiếng').duration).toBe(90);
    expect(p('chạy bộ 45 phút').duration).toBe(45);
    expect(p('chạy bộ 30p').duration).toBe(30);
    expect(p('ôn bài 1g30').duration).toBe(90);
    expect(p('ôn bài 2 tiếng 30 phút').duration).toBe(150);
    expect(p('ôn bài 1 tiếng rưỡi').duration).toBe(90);
    expect(p('ôn bài nửa tiếng').duration).toBe(30);
    expect(p('ôn bài 2 giờ')).toMatchObject({ title: 'Ôn bài', duration: 120 });
    expect(p('ôn bài 2 giờ').start).toBeUndefined();
  });

  it('bỏ thời lượng vô lý và giữ nguyên trong tên', () => {
    const r1 = p('đọc sách 5000 phút');
    expect(r1.duration).toBeUndefined();
    expect(r1.title).toBe('Đọc sách 5000 phút');

    const r2 = p('đọc sách 2 phút');
    expect(r2.duration).toBeUndefined();
    expect(r2.title).toBe('Đọc sách 2 phút');

    const r3 = p('họp 25 giờ');
    expect(r3.start).toBeUndefined();
    expect(r3.duration).toBeUndefined();
    expect(r3.title).toBe('Họp 25 giờ');

    expect(p('đọc sách 5 phút')).toMatchObject({ title: 'Đọc sách', duration: 5 });
    expect(p('đọc sách 90 phút')).toMatchObject({ title: 'Đọc sách', duration: 90 });
  });

  it('giờ 24h với chữ "giờ" (13..23 giờ) là giờ hẹn, không phải thời lượng', () => {
    const r1 = p('Họp 14 giờ');
    expect(r1).toMatchObject({ title: 'Họp', date: '2026-12-01', start: 840 });
    expect(r1.duration).toBeUndefined();

    const r2 = p('Tập gym 18 giờ');
    expect(r2).toMatchObject({ title: 'Tập gym', date: '2026-12-01', start: 1080 });
    expect(r2.duration).toBeUndefined();

    expect(p('Mua 15 giỏ cam')).toMatchObject({ title: 'Mua 15 giỏ cam' });
    expect(p('Mua 15 giỏ cam').start).toBeUndefined();
    expect(p('Mua 2 giò lụa').duration).toBeUndefined();
  });

  it('thời lượng XhYp không cướp giờ hẹn có "lúc" hoặc buổi', () => {
    const r1 = p('Họp lúc 3h30p chiều');
    expect(r1).toMatchObject({ title: 'Họp', date: '2026-12-01', start: 930 });
    expect(r1.duration).toBeUndefined();

    const r2 = p('Họp 3h30p chiều');
    expect(r2).toMatchObject({ title: 'Họp', date: '2026-12-01', start: 930 });
    expect(r2.duration).toBeUndefined();

    const r3 = p('Họp chiều 3h30p');
    expect(r3).toMatchObject({ title: 'Họp', date: '2026-12-01', start: 930 });
    expect(r3.duration).toBeUndefined();

    const r4 = p('Họp lúc 3h30p');
    expect(r4).toMatchObject({ title: 'Họp', date: '2026-12-01', start: 930 });
    expect(r4.duration).toBeUndefined();

    const r5 = p('Thức 1h30p đêm');
    expect(r5).toMatchObject({ title: 'Thức', date: '2026-12-02', start: 90 });
    expect(r5.duration).toBeUndefined();

    expect(p('Họp 11h đêm')).toMatchObject({ title: 'Họp', date: '2026-12-01', start: 1380 });
  });

  it('thời lượng dính liền loại phút >= 60 và vẫn nhận XhYp trơn là thời lượng', () => {
    expect(p('Ôn bài 1g99')).toMatchObject({ title: 'Ôn bài 1g99' });
    expect(p('Ôn bài 1g99').duration).toBeUndefined();
    expect(p('Ôn bài 1h99p').duration).toBeUndefined();
    expect(p('Ôn bài 1h99p').start).toBeUndefined();

    expect(p('Học bài 1h30p')).toMatchObject({ title: 'Học bài', duration: 90 });
    expect(p('Học bài 1h30p').start).toBeUndefined();
    expect(p('Đọc sách 1h30p tối nay')).toMatchObject({ title: 'Đọc sách', date: '2026-12-01', duration: 90 });
    expect(p('Đọc sách 1h30p tối nay').start).toBeUndefined();
  });

  it('"lúc 1 trưa" là 13:00, "lúc 12 trưa" là 12:00', () => {
    expect(p('ăn cơm lúc 1 trưa')).toMatchObject({ title: 'Ăn cơm', date: '2026-12-01', start: 780 });
    expect(p('họp lúc 12 trưa')).toMatchObject({ title: 'Họp', date: '2026-12-01', start: 720 });
  });

  it('khoảng giờ suy buổi chiều/tối cho giờ sau khi giờ đầu có buổi', () => {
    expect(p('Họp từ 1h chiều đến 3h')).toMatchObject({ title: 'Họp', start: 780, duration: 120 });
    expect(p('Họp từ 7h tối đến 9h')).toMatchObject({ title: 'Họp', start: 1140, duration: 120 });
    expect(p('Ăn trưa từ 11h trưa đến 1h')).toMatchObject({ title: 'Ăn trưa', start: 660, duration: 120 });
    expect(p('Họp từ 3h30p đến 5h chiều')).toMatchObject({ title: 'Họp', start: 930, duration: 90 });
  });

  it('khoảng giờ cho phép buổi đứng trước khoảng và cắt gọn chữ buổi', () => {
    expect(p('Họp chiều 3h-5h')).toMatchObject({ title: 'Họp', start: 900, duration: 120 });
    expect(p('Học tối từ 7h đến 9h')).toMatchObject({ title: 'Học', start: 1140, duration: 120 });
    expect(p('Chạy bộ sáng 6h-7h')).toMatchObject({ title: 'Chạy bộ', start: 360, duration: 60 });
    expect(p('Ăn tối từ 7h đến 9h tối')).toMatchObject({ title: 'Ăn tối', start: 1140, duration: 120 });
  });

  it('khoảng giờ không dấu nhận "tu ... toi ..."', () => {
    expect(p('tap gym tu 17h30 toi 19h30')).toMatchObject({ title: 'Tap gym', start: 1050, duration: 120, labelId: 'sk' });
    expect(p('hop tu 9h toi 11h')).toMatchObject({ title: 'Hop', start: 540, duration: 120 });
  });

  it('khoảng qua nửa đêm không rơi xuống giờ đơn làm rách tên', () => {
    const r1 = p('Trực đêm từ 22h đến 2h');
    expect(r1.start).toBeUndefined();
    expect(r1.duration).toBeUndefined();
    expect(r1.title).toBe('Trực đêm từ 22h đến 2h');

    const r2 = p('Trực đêm 22h-2h');
    expect(r2.start).toBeUndefined();
    expect(r2.duration).toBeUndefined();
    expect(r2.title).toBe('Trực đêm 22h-2h');

    const r3 = p('Trực đêm từ 22 giờ đến 2 giờ');
    expect(r3.start).toBeUndefined();
    expect(r3.duration).toBeUndefined();
    expect(r3.title).toBe('Trực đêm từ 22 giờ đến 2 giờ');
  });

  it('giờ và thời lượng cùng câu', () => {
    const r = p('Tập yoga 7h sáng mai 45p');
    expect(r).toMatchObject({ title: 'Tập yoga', date: '2026-12-02', start: 420, duration: 45 });
  });

  it('"đến 9h" và "tới 9h" không phải giờ hẹn nên để nguyên', () => {
    const r = p('Làm bài đến 9h');
    expect(r.start).toBeUndefined();
    expect(r.title).toBe('Làm bài đến 9h');

    expect(p('Đi học đến lúc 9h').start).toBeUndefined();
    expect(p('Đi học đến lúc 9h').title).toBe('Đi học đến lúc 9h');
    expect(p('Đi học tới lúc 9').start).toBeUndefined();
  });

  it('"Tắt đèn 9h" và "Mua áo đen 3h chiều" không bị nhầm với "đến"', () => {
    expect(p('Tắt đèn 9h')).toMatchObject({ title: 'Tắt đèn', date: '2026-12-01', start: 540 });
    expect(p('Mua áo đen 3h chiều')).toMatchObject({ title: 'Mua áo đen', date: '2026-12-01', start: 900 });
    expect(p('Mua áo đen 3h30 chiều')).toMatchObject({ title: 'Mua áo đen', date: '2026-12-01', start: 930 });
  });
});

describe('lặp lại', () => {
  it('hằng ngày, mỗi ngày', () => {
    expect(p('uống thuốc hằng ngày 8h')).toMatchObject({ title: 'Uống thuốc', start: 480, repeat: { cadence: 'daily' } });
    expect(p('uống thuốc mỗi ngày 8h').repeat).toEqual({ cadence: 'daily' });
  });

  it('mỗi thứ 2: ngày đầu là thứ hai sắp tới', () => {
    const r = p('họp nhóm mỗi thứ 2 8h');
    expect(r).toMatchObject({ title: 'Họp nhóm', date: '2026-12-07', start: 480, repeat: { cadence: 'weekly', weekdays: [0] } });
  });

  it('thứ 3 và thứ 5 hằng tuần', () => {
    const r = p('học đàn thứ 3 và thứ 5 hằng tuần 19h');
    expect(r).toMatchObject({ title: 'Học đàn', date: '2026-12-01', start: 1140, repeat: { cadence: 'weekly', weekdays: [1, 3] } });
  });

  it('mỗi tuần lấy thứ của ngày đã chọn', () => {
    expect(p('họp nhóm mỗi tuần thứ 6 9h')).toMatchObject({ date: '2026-12-04', repeat: { cadence: 'weekly', weekdays: [4] } });
    expect(p('họp nhóm mỗi tuần 9h')).toMatchObject({ date: '2026-12-01', repeat: { cadence: 'weekly', weekdays: [1] } });
    expect(p('họp nhóm mỗi tuần mai 9h')).toMatchObject({ date: '2026-12-02', repeat: { cadence: 'weekly', weekdays: [2] } });
  });

  it('mỗi cuối tuần là thứ bảy', () => {
    expect(p('đi chợ mỗi cuối tuần 7h')).toMatchObject({ date: '2026-12-05', repeat: { cadence: 'weekly', weekdays: [5] } });
  });

  it('có giờ hiện tại thì lần đầu là lần kế tiếp', () => {
    expect(p('chạy bộ mỗi ngày 6h', { now: 7 * 60 }).date).toBe('2026-12-02');
    expect(p('chạy bộ mỗi ngày 6h', { now: 6 * 60 }).date).toBe('2026-12-02');
    expect(p('chạy bộ mỗi ngày 6h', { now: 5 * 60 }).date).toBe('2026-12-01');
    expect(p('họp mỗi thứ 3 8h', { now: 9 * 60 }).date).toBe('2026-12-08');
  });

  it('"mỗi tuần" có giờ hiện tại đã qua thì dời sang tuần sau', () => {
    expect(p('họp mỗi tuần 6h', { now: 7 * 60 })).toMatchObject({
      date: '2026-12-08',
      start: 360,
      repeat: { cadence: 'weekly', weekdays: [1] },
    });
    expect(p('họp mỗi tuần 6h', { now: 5 * 60 }).date).toBe('2026-12-01');
  });

  it('danh sách nhiều thứ lặp: "mỗi thứ 2, 4, 6" và "thứ 2, 4, 6 hằng tuần"', () => {
    expect(p('tập gym mỗi thứ 2, 4, 6 18h')).toMatchObject({
      title: 'Tập gym',
      date: '2026-12-02',
      start: 1080,
      repeat: { cadence: 'weekly', weekdays: [0, 2, 4] },
    });
    expect(p('tập gym thứ 2, 4, 6 hằng tuần 18h')).toMatchObject({
      title: 'Tập gym',
      date: '2026-12-02',
      start: 1080,
      repeat: { cadence: 'weekly', weekdays: [0, 2, 4] },
    });
    expect(p('học tiếng Anh mỗi thứ 2, 4 và 6 20h')).toMatchObject({
      title: 'Học tiếng Anh',
      start: 1200,
      repeat: { cadence: 'weekly', weekdays: [0, 2, 4] },
    });
    expect(p('học đàn thứ 2, 4, 6, cn hàng tuần 19h')).toMatchObject({
      title: 'Học đàn',
      start: 1140,
      repeat: { cadence: 'weekly', weekdays: [0, 2, 4, 6] },
    });
  });

  it('danh sách nhiều thứ lặp dạng chữ, gạch chéo và biên không nuốt nhầm', () => {
    expect(p('chạy bộ mỗi thứ hai, tư, sáu 6h')).toMatchObject({
      title: 'Chạy bộ',
      start: 360,
      repeat: { cadence: 'weekly', weekdays: [0, 2, 4] },
    });
    expect(p('tập gym mỗi thứ 2/4/6 7h')).toMatchObject({
      title: 'Tập gym',
      start: 420,
      repeat: { cadence: 'weekly', weekdays: [0, 2, 4] },
    });
    expect(p('họp mỗi thứ 2, 5h chiều')).toMatchObject({
      title: 'Họp',
      start: 1020,
      repeat: { cadence: 'weekly', weekdays: [0] },
    });
    expect(p('họp mỗi thứ 2 và tu bổ')).toMatchObject({
      title: 'Họp và tu bổ',
      repeat: { cadence: 'weekly', weekdays: [0] },
    });
  });

  it('bẫy "giao hàng ngày 15/12", "nhập hàng ngày mai", "giao hàng ngày 20" không phải lặp', () => {
    const r1 = p('giao hàng ngày 15/12');
    expect(r1).toMatchObject({ title: 'Giao hàng', date: '2026-12-15' });
    expect(r1.repeat).toBeUndefined();

    const r2 = p('nhập hàng ngày mai');
    expect(r2).toMatchObject({ title: 'Nhập hàng', date: '2026-12-02' });
    expect(r2.repeat).toBeUndefined();

    expect(p('giao hàng ngày 20')).toMatchObject({ title: 'Giao hàng', date: '2026-12-20' });
    expect(p('giao hàng ngày 20').repeat).toBeUndefined();
    expect(p('giao hàng ngày hôm nay')).toMatchObject({ title: 'Giao hàng', date: '2026-12-01' });
    expect(p('giao hàng ngày hôm nay').repeat).toBeUndefined();
    expect(p('giao hàng ngay')).toMatchObject({ title: 'Giao hàng ngay' });
    expect(p('giao hàng ngay').repeat).toBeUndefined();
  });

  it('bẫy "bán hàng tuần sau", "nhập hàng tuần tới", "kiểm hàng tuần này/trước" không phải lặp', () => {
    const r = p('bán hàng tuần sau');
    expect(r).toMatchObject({ title: 'Bán hàng', date: '2026-12-07' });
    expect(r.repeat).toBeUndefined();

    expect(p('nhập hàng tuần tới')).toMatchObject({ title: 'Nhập hàng', date: '2026-12-07' });
    expect(p('nhập hàng tuần tới').repeat).toBeUndefined();
    expect(p('kiểm hàng tuần này').repeat).toBeUndefined();
    expect(p('kiểm hàng tuần trước').repeat).toBeUndefined();
  });

  it('"tập thể dục hằng ngày", "đọc sách hàng ngày 20h", "họp nhóm hàng tuần 9h" vẫn là lặp', () => {
    expect(p('tập thể dục hằng ngày')).toMatchObject({ title: 'Tập thể dục', date: '2026-12-01', repeat: { cadence: 'daily' } });
    expect(p('đọc sách hàng ngày 20h')).toMatchObject({ title: 'Đọc sách', date: '2026-12-01', start: 1200, repeat: { cadence: 'daily' } });
    expect(p('đọc sách hàng ngày 30p')).toMatchObject({ title: 'Đọc sách', duration: 30, repeat: { cadence: 'daily' } });
    expect(p('đọc sách hàng ngày 1.5 tiếng')).toMatchObject({ title: 'Đọc sách', duration: 90, repeat: { cadence: 'daily' } });
    expect(p('họp nhóm hàng tuần 9h')).toMatchObject({ title: 'Họp nhóm', start: 540, repeat: { cadence: 'weekly', weekdays: [1] } });
  });

  it('không có giờ thì vẫn nhận ra lặp để nơi lưu quyết định', () => {
    const r = p('tưới cây mỗi ngày');
    expect(r).toMatchObject({ title: 'Tưới cây', date: '2026-12-01', repeat: { cadence: 'daily' } });
    expect(r.start).toBeUndefined();
  });

  it('"mới ngày" hay "thứ 6" trơn không phải lặp', () => {
    expect(p('làm mới ngày 15/12')).toMatchObject({ title: 'Làm mới', date: '2026-12-15' });
    expect(p('làm mới ngày 15/12').repeat).toBeUndefined();
    expect(p('mới ngày đầu tuần').repeat).toBeUndefined();
    expect(p('họp thứ 6').repeat).toBeUndefined();
    expect(p('họp thứ 3 và thứ 5').repeat).toBeUndefined();
    // ba thứ trở lên thì không thể là một ngày: hiểu là lặp dù không có chữ "mỗi"
    expect(p('họp thứ 2, 4, 6')).toMatchObject({ title: 'Họp', repeat: { cadence: 'weekly', weekdays: [0, 2, 4] } });
    expect(p('chạy bộ t2 t4 t6 6h')).toMatchObject({ title: 'Chạy bộ', start: 360, repeat: { cadence: 'weekly', weekdays: [0, 2, 4] } });
  });
});

describe('không dấu và nhập nhằng', () => {
  it('không dấu vẫn hiểu khi rõ nghĩa', () => {
    expect(p('nop bao cao thu 6 luc 9h')).toMatchObject({ title: 'Nop bao cao', date: '2026-12-04', start: 540 });
    expect(p('di kham rang thu 6 tuan sau')).toMatchObject({ date: '2026-12-11' });
    expect(p('hop nhom 9h toi')).toMatchObject({ start: 1260 });
    expect(p('hop nhom 3h chieu mai')).toMatchObject({ date: '2026-12-02', start: 900 });
    expect(p('hop thu 6 tuan toi')).toMatchObject({ date: '2026-12-11' });
    expect(p('hoc bai moi ngay 20h')).toMatchObject({ start: 1200, repeat: { cadence: 'daily' } });
    expect(p('di cho toi nay')).toMatchObject({ date: '2026-12-01' });
  });

  it('câu nhắn tin quen tay', () => {
    expect(p('hnay 3h chiều lấy đồ')).toMatchObject({ title: 'Lấy đồ', date: '2026-12-01', start: 900 });
    expect(p('Mai nhé 8h học')).toMatchObject({ title: 'Học', date: '2026-12-02', start: 480 });
    expect(p('3 ngày nữa nộp báo cáo')).toMatchObject({ title: 'Nộp báo cáo', date: '2026-12-04' });
    expect(p('nộp đồ án 2 tuần nữa')).toMatchObject({ title: 'Nộp đồ án', date: '2026-12-15' });
    expect(p('mỗi sáng 6h chạy bộ')).toMatchObject({ title: 'Chạy bộ', start: 360, repeat: { cadence: 'daily' } });
    expect(p('Mỗi tối đọc sách').repeat).toBeUndefined();
  });

  it('"Mai", "Mốt" đầu câu là ngày mai, ngày mốt vì bàn phím tự viết hoa; viết hoa giữa câu là tên người', () => {
    expect(p('Mai 8h kiểm tra Lý')).toMatchObject({ title: 'Kiểm tra Lý', date: '2026-12-02', start: 480 });
    expect(p('Mai nộp bài')).toMatchObject({ title: 'Nộp bài', date: '2026-12-02' });
    expect(p('Mốt 8h đi khám')).toMatchObject({ title: 'Đi khám', date: '2026-12-03', start: 480 });
    expect(p('Gọi Mai 8h')).toMatchObject({ title: 'Gọi Mai', date: '2026-12-01' });
    expect(p('Mua 2 quà sinh nhật Mai')).toMatchObject({ title: 'Mua 2 quà sinh nhật Mai' });
    expect(p('Mua 2 quà sinh nhật Mai').date).toBeUndefined();
    expect(p('gọi cho Mai chiều')).toMatchObject({ title: 'Gọi cho Mai chiều' });
  });

  it.each([
    // viết hoa hết hoặc hoa đầu mọi chữ thì chữ hoa không nói lên tên riêng
    ['HỌP NHÓM MAI 8H', 'HỌP NHÓM', '2026-12-02', 480],
    ['Họp Nhóm Mai 8h', 'Họp Nhóm', '2026-12-02', 480],
    ['HỌP VỚI CHỊ MAI 9H', 'HỌP VỚI CHỊ MAI', '2026-12-01', 540],
    ['xem phim Tối Mai 8h', 'Xem phim', '2026-12-02', 1200],
    ['Sáng Mốt họp 9h', 'Họp', '2026-12-03', 540],
    ['Họp 9 Giờ Sáng', 'Họp', '2026-12-01', 540],
    // cách nói miền Nam, nói khuya, nói áng chừng
    ['bữa mốt 9h nộp bài', 'Nộp bài', '2026-12-03', 540],
    ['bữa nay 9h họp', 'Họp', '2026-12-01', 540],
    ['chúa nhật 9h đi lễ', 'Đi lễ', '2026-12-06', 540],
    ['sáng sớm mai chạy bộ 5h', 'Chạy bộ', '2026-12-02', 300],
    ['đêm nay 11h xem bóng đá', 'Xem bóng đá', '2026-12-01', 1380],
    ['khuya nay 1h xem bóng đá', 'Xem bóng đá', '2026-12-02', 60],
    ['ngủ 11h khuya', 'Ngủ', '2026-12-01', 1380],
    ['họp khoảng 9h', 'Họp', '2026-12-01', 540],
    // cách ghi giờ khác
    ['họp 9g sáng', 'Họp', '2026-12-01', 540],
    ['họp 9g30 sáng mai', 'Họp', '2026-12-02', 570],
    ['họp 20g', 'Họp', '2026-12-01', 1200],
    ['họp 9 giờ', 'Họp', '2026-12-01', 540],
    ['họp tám giờ sáng', 'Họp', '2026-12-01', 480],
    ['họp bảy giờ rưỡi tối mai', 'Họp', '2026-12-02', 1170],
    ['họp 3pm', 'Họp', '2026-12-01', 900],
    ['họp 9:30 AM mai', 'Họp', '2026-12-02', 570],
    // 1 tới 4 giờ không nói buổi là buổi chiều; nói rõ sáng hoặc gõ 03:00 thì giữ
    ['đón con 4h rưỡi', 'Đón con', '2026-12-01', 990],
    ['dậy 4h', 'Dậy', '2026-12-01', 240],
    ['tối nay 12h ngủ', 'Ngủ', '2026-12-02', 0],
    ['họp mai!', 'Họp', '2026-12-02', undefined],
    ['nộp hồ sơ ngày 31.12', 'Nộp hồ sơ', '2026-12-31', undefined],
    ['về quê thứ 7 và chủ nhật', 'Về quê thứ 7 và chủ nhật', '2026-12-05', undefined],
    ['họp 3h sáng', 'Họp', '2026-12-01', 180],
    ['họp 03:00', 'Họp', '2026-12-01', 180],
    // ngày
    ['cuối tuần sau dọn nhà', 'Dọn nhà', '2026-12-12', undefined],
    ['nộp bài đầu tuần sau', 'Nộp bài', '2026-12-07', undefined],
    ['nộp bài 30-12', 'Nộp bài', '2026-12-30', undefined],
    ['nộp bài 30.12.2026', 'Nộp bài', '2026-12-30', undefined],
    ['về quê mồng 2 tết', 'Về quê mồng 2 tết', undefined, undefined],
  ])('nhiều cách gõ: %s', (cau, title, date, start) => {
    const r = p(cau);
    expect([r.title, r.date, r.start]).toEqual([title, date, start]);
  });

  it.each(['họp nhóm mai #8h# 10h #học', 'họp nhóm mai #8h #10h #học', 'họp nhóm mai #8h-10h #học', 'họp nhóm #học mai 8h-10h', 'mai #8h# 10h# #học họp nhóm'])('dấu # trước giờ: %s', (cau) => {
    const r = p(cau);
    expect([r.title, r.date, r.start, r.duration, r.labelId, r.newLabel]).toEqual(['Họp nhóm', '2026-12-02', 480, 120, 'hoc', undefined]);
  });

  it('chữ dễ nhầm thì không cắt mất', () => {
    expect(p('mua 20g trà')).toMatchObject({ title: 'Mua 20g trà' });
    expect(p('mua trà 20g').start).toBeUndefined();
    expect(p('ngủ 8 giờ')).toMatchObject({ title: 'Ngủ', duration: 480 });
    expect(p('đọc trang 20-12').date).toBeUndefined();
    expect(p('tạo một tiếng vang').duration).toBeUndefined();
    expect(p('nghe bài Năm Anh Em').date).toBeUndefined();
    expect(p('học 8-10h')).toMatchObject({ title: 'Học', start: 480, duration: 120 });
    expect(p('học từ 8 đến 10h tối')).toMatchObject({ title: 'Học', start: 1200, duration: 120 });
    expect(p('đi bơi 17g-18g')).toMatchObject({ title: 'Đi bơi', start: 1020, duration: 60 });
    expect(p('họp 3h-5h')).toMatchObject({ start: 900, duration: 120 });
    expect(p("học 30'")).toMatchObject({ title: 'Học', duration: 30 });
    expect(p('học trong 2 tiếng')).toMatchObject({ title: 'Học', duration: 120 });
    expect(p('đá bóng #Thể thao mai')).toMatchObject({ title: 'Đá bóng', labelId: 'sk', date: '2026-12-02' });
    expect(p('gọi mẹ #Sức khỏe mai')).toMatchObject({ title: 'Gọi mẹ', labelId: 'sk', date: '2026-12-02' });
    expect(p('Mỗi Sáng 6h chạy bộ')).toMatchObject({ title: 'Chạy bộ', start: 360, repeat: { cadence: 'daily' } });
  });

  it('"tối" không dấu có thể là "tôi", "tới" có thể là "tối": không đoán', () => {
    expect(p('toi di hoc').date).toBeUndefined();
    expect(p('toi di hoc').title).toBe('Toi di hoc');
    expect(p('họp mai toi 9h')).toMatchObject({ date: '2026-12-02', start: 540, title: 'Họp toi' });
    expect(p('đi học tới 9h').start).toBeUndefined();
    expect(p('họp thứ 6 tới').date).toBe('2026-12-04');
  });

  it('"gặp" không bị hiểu là "gấp"', () => {
    expect(p('gặp thầy').urgent).toBeUndefined();
    expect(p('gap thay').urgent).toBeUndefined();
    expect(p('nộp bài gấp')).toMatchObject({ title: 'Nộp bài', urgent: true });
    expect(p('nộp bài !cao').urgent).toBe(true);
  });

  it('chữ giống thứ nhưng không phải ngày thì giữ nguyên', () => {
    expect(p('xếp thu tu ưu tiên').date).toBeUndefined();
    expect(p('Thu 5 triệu tiền nhà').date).toBeUndefined();
    expect(p('mua 1/2 kg gạo').date).toBeUndefined();
    expect(p('Đi chợ với Chiều 3h')).toMatchObject({ title: 'Đi chợ với Chiều', start: 900 });
    expect(p('ôn bài v5/12').date).toBeUndefined();
    expect(p('họp thứ tư').date).toBe('2026-12-02');
  });
});

describe('gõ nhanh: phần còn lại', () => {
  it('nhãn mới chưa tồn tại', () => {
    const r = p('mua sách #đọc-sách');
    expect(r.newLabel).toBe('đọc sách');
    expect(r.labelId).toBeUndefined();
  });

  it('đoán nhãn từ nội dung', () => {
    const r = p('ôn giải tích chương 4');
    expect(r.labelId).toBe('hoc');
    expect(r.guessed).toBe(true);
  });

  it('câu trống thì tên trống', () => {
    expect(p('   ').title).toBe('');
    expect(p('#hoc').title).toBe('');
  });

  it('emoji không làm lệch vị trí cắt', () => {
    const r = p('🔥 họp nhóm thứ 6 lúc 9h');
    expect(r).toMatchObject({ title: '🔥 họp nhóm', date: '2026-12-04', start: 540 });
  });

  it('liên từ treo bị bỏ nhưng chữ thường trong tên được giữ', () => {
    expect(p('Họp vào thứ 6 lúc 9h').title).toBe('Họp');
    expect(p('Họp lúc 9h')).toMatchObject({ title: 'Họp', start: 540 });
    expect(p('Nộp báo cáo vào ngày 15/12')).toMatchObject({ title: 'Nộp báo cáo', date: '2026-12-15' });
    expect(p('Ôn từ vựng 30p').title).toBe('Ôn từ vựng');
    expect(p('Đi từ nhà đến trường').title).toBe('Đi từ nhà đến trường');
  });

  it.each([
    'Viết nhật ký cuối ngày',
    'Đợi hàng đến',
    'Đem đồ vào',
    'Ôn từ',
  ])('liên từ ở cuối câu không bị xóa oan: %s', (s) => {
    expect(p(s).title).toBe(s);
  });

  it('liên từ trước nhãn, !cao hoặc thời lượng vẫn được giữ nguyên trong tên', () => {
    expect(p('Viết nhật ký cuối ngày !cao')).toMatchObject({ title: 'Viết nhật ký cuối ngày', urgent: true });
    expect(p('Đem đồ vào #công-việc')).toMatchObject({ title: 'Đem đồ vào', labelId: 'viec' });
    expect(p('Ôn từ 30p')).toMatchObject({ title: 'Ôn từ', duration: 30 });
  });
});
