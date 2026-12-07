import type { JournalEntry } from '../store/types';
import {
  addChip,
  asTaskTitle,
  dayFull,
  dayLabel,
  draftDiffers,
  draftToEntry,
  emptyDraft,
  entryQuote,
  entryToDraft,
  greeting,
  listEntries,
  matrixRange,
  moodDef,
  moodMatrix,
  MOODS,
  removeEntry,
  sameEntry,
  streak,
  upsertEntry,
  whisper,
} from './journal';

const e = (date: string, mood = 2, extra: Partial<JournalEntry> = {}): JournalEntry => ({ date, mood, answers: [], ...extra });

describe('chuỗi ngày viết', () => {
  const today = '2026-11-22';
  it('không có nhật ký thì bằng 0', () => expect(streak([], today)).toBe(0));
  it('đếm cả hôm nay', () => expect(streak([e('2026-11-22'), e('2026-11-21'), e('2026-11-20')], today)).toBe(3));
  it('hôm nay chưa viết thì chuỗi vẫn tính tới hôm qua', () => expect(streak([e('2026-11-21'), e('2026-11-20')], today)).toBe(2));
  it('bị đứt khi thiếu một ngày', () => expect(streak([e('2026-11-22'), e('2026-11-20')], today)).toBe(1));
  it('hôm qua cũng chưa viết thì về 0', () => expect(streak([e('2026-11-20')], today)).toBe(0));
  it('qua tháng, qua năm vẫn liền nhau', () => expect(streak([e('2027-01-01'), e('2026-12-31'), e('2026-12-30')], '2027-01-01')).toBe(3));
});

describe('ma trận 4 tuần', () => {
  const today = '2026-11-22'; // chủ nhật
  it('28 ô, bắt đầu từ thứ hai cách 3 tuần, hôm nay chủ nhật là ô cuối', () => {
    const cells = moodMatrix([], today);
    expect(cells).toHaveLength(28);
    expect(cells[0].date).toBe('2026-10-26');
    expect(cells[27].date).toBe('2026-11-22');
    expect(matrixRange(today)).toEqual({ from: '2026-10-26', to: '2026-11-22' });
  });
  it('đánh dấu hôm nay, ngày tương lai, ngày trống và ngày có cảm xúc', () => {
    const cells = moodMatrix([e('2026-11-20', 4), e('2026-11-22', 0)], today);
    const at = (d: string) => cells.find((c) => c.date === d)!;
    expect(at('2026-11-22')).toMatchObject({ isToday: true, state: 'mood', mood: 0 });
    expect(at('2026-11-20')).toMatchObject({ state: 'mood', mood: 4, isToday: false });
    expect(at('2026-11-21').state).toBe('empty');
    expect(cells.some((c) => c.state === 'future')).toBe(false); // chủ nhật là ô cuối
  });
  it('giữa tuần: các ngày sau hôm nay là tương lai, lưới vẫn đủ 4 tuần', () => {
    const cells = moodMatrix([], '2026-11-18'); // thứ tư
    expect(cells[0].date).toBe('2026-10-26');
    expect(cells[27].date).toBe('2026-11-22');
    expect(cells.filter((c) => c.state === 'future')).toHaveLength(4);
  });
  it('bỏ qua nhật ký nằm ngoài 4 tuần', () => {
    const cells = moodMatrix([e('2026-09-01')], today);
    expect(cells.some((c) => c.state === 'mood')).toBe(false);
  });
});

describe('lời chào theo giờ', () => {
  it('đổi theo buổi', () => {
    expect(greeting(3 * 60)).toMatch(/Khuya/);
    expect(greeting(8 * 60)).toMatch(/sáng/);
    expect(greeting(12 * 60)).toMatch(/chiều/);
    expect(greeting(17 * 60 + 59)).toMatch(/chiều/);
    expect(greeting(18 * 60)).toMatch(/tối/);
    expect(greeting(23 * 60 + 59)).toMatch(/tối/);
  });
});

describe('lời thì thầm và cảm xúc', () => {
  it('mỗi cảm xúc một câu, chưa chọn thì mời chọn', () => {
    const all = MOODS.map((_, i) => whisper(i));
    expect(new Set(all).size).toBe(5);
    expect(whisper(null)).toMatch(/Chạm/);
  });
  it('chỉ số lạ không làm hỏng giao diện', () => {
    expect(moodDef(9).name).toBe('Bình thường');
    expect(moodDef(-1).name).toBe('Bình thường');
    expect(moodDef(4).name).toBe('Tuyệt');
  });
});

describe('nhãn ngày', () => {
  it('thứ và ngày/tháng', () => {
    expect(dayLabel('2026-11-20')).toContain('Thứ Sáu, 20 tháng 11');
    expect(dayLabel('2026-11-22')).toContain('Chủ nhật, 22 tháng 11');
    expect(dayFull('2026-11-22')).toContain('Chủ nhật, 22 tháng 11');
  });
});

describe('danh sách ký ức', () => {
  const list = [e('2026-11-18', 3), e('2026-11-20', 4), e('2026-11-19', 3)];
  it('mới nhất lên đầu', () => expect(listEntries(list, null).map((x) => x.date)).toEqual(['2026-11-20', '2026-11-19', '2026-11-18']));
  it('lọc theo cảm xúc, không đổi danh sách gốc', () => {
    expect(listEntries(list, 3).map((x) => x.date)).toEqual(['2026-11-19', '2026-11-18']);
    expect(list[0].date).toBe('2026-11-18');
  });
  it('trích dẫn: câu đầu, rồi viết tự do, rồi câu khác, rồi lời mặc định', () => {
    expect(entryQuote(e('d', 1, { answers: ['a', 'b', 'c'] }))).toBe('a');
    expect(entryQuote(e('d', 1, { free: 'tự do' }))).toBe('tự do');
    expect(entryQuote(e('d', 1, { answers: ['', 'b', ''] }))).toBe('b');
    expect(entryQuote(e('d', 1))).toBe('Đã lưu cảm xúc trong ngày.');
  });
});

describe('nháp và nhật ký', () => {
  it('chưa chọn cảm xúc thì chưa lưu được', () => {
    expect(draftToEntry('2026-11-22', { ...emptyDraft(), free: 'abc' })).toBeNull();
  });
  it('lưu có cắt khoảng trắng; câu trả lời trống hết thì bỏ', () => {
    expect(draftToEntry('2026-11-22', { mood: 3, answers: ['  a ', '', ' '], free: '' })).toEqual({ date: '2026-11-22', mood: 3, answers: ['a', '', ''] });
    expect(draftToEntry('2026-11-22', { mood: 0, answers: ['', '', ''], free: '  ' })).toEqual({ date: '2026-11-22', mood: 0, answers: [] });
    expect(draftToEntry('2026-11-22', { mood: 1, answers: ['', '', ''], free: ' xin chào ' })).toEqual({ date: '2026-11-22', mood: 1, answers: [], free: 'xin chào' });
  });
  it('đi một vòng nhật ký -> nháp -> nhật ký không đổi', () => {
    const saved = e('2026-11-20', 4, { answers: ['a', 'b', 'c'], free: 'x' });
    expect(draftToEntry(saved.date, entryToDraft(saved))).toEqual(saved);
    expect(entryToDraft(undefined)).toEqual(emptyDraft());
  });
  it('nháp khác bản đã lưu khi nào', () => {
    const saved = e('2026-11-20', 4, { answers: ['a', 'b', 'c'] });
    expect(draftDiffers(entryToDraft(saved), saved, saved.date)).toBe(false);
    expect(draftDiffers({ ...entryToDraft(saved), mood: 1 }, saved, saved.date)).toBe(true);
    expect(draftDiffers({ ...entryToDraft(saved), answers: ['a ', 'b', 'c'] }, saved, saved.date)).toBe(false);
    expect(draftDiffers(emptyDraft(), undefined, '2026-11-22')).toBe(false);
    expect(draftDiffers({ ...emptyDraft(), mood: 2 }, undefined, '2026-11-22')).toBe(true);
  });
  it('sameEntry bỏ qua khoảng trắng đầu cuối', () => {
    expect(sameEntry(e('d', 1, { answers: ['a '] }), e('d', 1, { answers: ['a'] }))).toBe(true);
    expect(sameEntry(e('d', 1), e('d', 2))).toBe(false);
  });
  it('upsert thay bản cùng ngày và giữ thứ tự ngày tăng dần', () => {
    const l = upsertEntry([e('2026-11-20', 1), e('2026-11-22', 2)], e('2026-11-21', 3));
    expect(l.map((x) => x.date)).toEqual(['2026-11-20', '2026-11-21', '2026-11-22']);
    const r = upsertEntry(l, e('2026-11-21', 0));
    expect(r).toHaveLength(3);
    expect(r[1].mood).toBe(0);
  });
  it('upsert giữ trường lạ của entry cũ cùng ngày và vẫn xóa free khi để trống', () => {
    const prev = { ...e('2026-11-21', 2, { answers: ['cũ'], free: 'ghi chú cũ' }), extraJournal: 'giu-lai', tags: ['v2'] } as JournalEntry;
    const cleared = upsertEntry([prev], e('2026-11-21', 4, { answers: ['mới'] }));
    expect(cleared).toHaveLength(1);
    expect(cleared[0]).toMatchObject({ date: '2026-11-21', mood: 4, answers: ['mới'], extraJournal: 'giu-lai', tags: ['v2'] });
    expect(cleared[0].free).toBeUndefined();
    expect('free' in cleared[0]).toBe(false);

    const explicitUndef = upsertEntry([prev], { date: '2026-11-21', mood: 1, answers: [], free: undefined });
    expect(explicitUndef[0]).toMatchObject({ extraJournal: 'giu-lai', tags: ['v2'] });
    expect('free' in explicitUndef[0]).toBe(false);

    const withNewFree = upsertEntry([prev], e('2026-11-21', 3, { free: 'ghi chú mới' }));
    expect(withNewFree[0]).toMatchObject({ mood: 3, free: 'ghi chú mới', extraJournal: 'giu-lai', tags: ['v2'] });
  });
  it('xóa nhật ký một ngày', () => expect(removeEntry([e('a'), e('b')], 'a').map((x) => x.date)).toEqual(['b']));
});

describe('gợi ý một chạm', () => {
  it('ô trống thì điền thẳng', () => expect(addChip('', 'Ngủ hơi muộn')).toBe('Ngủ hơi muộn'));
  it('đã có chữ thì nối bằng dấu chấm giữa', () => expect(addChip('Mệt', 'Ngủ hơi muộn')).toBe('Mệt · Ngủ hơi muộn'));
  it('câu đã kết thúc bằng dấu câu thì nối bằng khoảng trắng', () => expect(addChip('Mệt.', 'Ngủ hơi muộn')).toBe('Mệt. Ngủ hơi muộn'));
  it('bấm lại cùng gợi ý không lặp', () => expect(addChip('Ngủ hơi muộn', 'Ngủ hơi muộn')).toBe('Ngủ hơi muộn'));
});

describe('đặt câu trả lời thành việc', () => {
  it('viết hoa, gọn khoảng trắng, cắt độ dài', () => {
    expect(asTaskTitle('  ôn chương 4   Giải tích ')).toBe('Ôn chương 4 Giải tích');
    expect(asTaskTitle('   ')).toBe('');
    expect(asTaskTitle('a'.repeat(300)).length).toBe(120);
  });
});
