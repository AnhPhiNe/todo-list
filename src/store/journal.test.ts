import { emptyDraft } from '../lib/journal';
import {
  clearDraft,
  deleteEntry,
  findTomorrowTask,
  getDrafts,
  planForTomorrow,
  resetDraftsFromStorage,
  saveEntry,
  setDraft,
  tomorrowStart,
} from './journal';
import { seedData } from './seed';
import { useStore } from './store';

const TODAY = '2026-11-22';

beforeEach(() => {
  localStorage.clear();
  resetDraftsFromStorage();
  useStore.getState().resetDemo();
});

describe('nháp nhật ký', () => {
  it('giữ nháp trong localStorage và đọc lại được', () => {
    setDraft(TODAY, { mood: 3, answers: ['a', '', ''], free: '' });
    expect(getDrafts()[TODAY].answers[0]).toBe('a');
    resetDraftsFromStorage();
    expect(getDrafts()[TODAY].mood).toBe(3);
  });
  it('nháp trống hẳn thì không giữ', () => {
    setDraft(TODAY, { mood: 1, answers: ['', '', ''], free: '' });
    setDraft(TODAY, emptyDraft());
    expect(getDrafts()[TODAY]).toBeUndefined();
    expect(localStorage.getItem('nhip-journal-drafts')).toBeNull();
  });
  it('xóa nháp một ngày không đụng ngày khác', () => {
    setDraft('2026-11-20', { mood: 1, answers: ['', '', ''], free: '' });
    setDraft(TODAY, { mood: 2, answers: ['', '', ''], free: '' });
    clearDraft(TODAY);
    expect(Object.keys(getDrafts())).toEqual(['2026-11-20']);
  });
  it('dữ liệu nháp hỏng thì bỏ qua, không làm sập', () => {
    localStorage.setItem('nhip-journal-drafts', '{"x":1');
    resetDraftsFromStorage();
    expect(getDrafts()).toEqual({});
    localStorage.setItem('nhip-journal-drafts', JSON.stringify({ [TODAY]: { mood: 9, answers: [], free: 1 } }));
    resetDraftsFromStorage();
    expect(getDrafts()).toEqual({});
  });
  it('bỏ nháp quá cũ khi dọn', () => {
    setDraft('2026-09-01', { mood: 1, answers: ['', '', ''], free: '' });
    setDraft('2026-11-20', { mood: 1, answers: ['', '', ''], free: '' });
    resetDraftsFromStorage(TODAY);
    expect(Object.keys(getDrafts())).toEqual(['2026-11-20']);
  });
});

describe('lưu, sửa, xóa nhật ký', () => {
  it('lưu rồi hoàn tác', () => {
    const n = useStore.getState().data.journal.length;
    saveEntry({ date: TODAY, mood: 3, answers: ['a', 'b', 'c'] }, 'Đã lưu');
    expect(useStore.getState().data.journal.some((e) => e.date === TODAY)).toBe(true);
    useStore.getState().undo();
    expect(useStore.getState().data.journal.length).toBe(n);
  });
  it('sửa cùng ngày thì thay thế, không tạo thêm', () => {
    saveEntry({ date: TODAY, mood: 3, answers: [] }, 'x');
    saveEntry({ date: TODAY, mood: 0, answers: [], free: 'đổi' }, 'y');
    const same = useStore.getState().data.journal.filter((e) => e.date === TODAY);
    expect(same).toHaveLength(1);
    expect(same[0].mood).toBe(0);
  });
  it('xóa rồi hoàn tác khôi phục trang đã lưu và nháp đang viết', () => {
    saveEntry({ date: TODAY, mood: 2, answers: ['a', 'b', 'c'] }, 'x');
    setDraft(TODAY, { mood: 4, answers: ['nháp đang viết', '', ''], free: '' });
    deleteEntry(TODAY, 'xóa');
    expect(useStore.getState().data.journal.some((e) => e.date === TODAY)).toBe(false);
    expect(getDrafts()[TODAY]).toBeUndefined();
    useStore.getState().addTask({ title: 'Việc thêm sau khi xóa' });
    useStore.getState().undo();
    expect(getDrafts()[TODAY]).toBeUndefined();
    useStore.getState().undo();
    expect(useStore.getState().data.journal.find((e) => e.date === TODAY)?.answers[0]).toBe('a');
    resetDraftsFromStorage();
    expect(getDrafts()[TODAY]).toMatchObject({ mood: 4, answers: ['nháp đang viết', '', ''] });
  });
});

describe('đặt việc quan trọng nhất vào ngày mai', () => {
  beforeEach(() => {
    useStore.setState({ data: seedData(TODAY) });
  });
  it('xếp vào giờ trống đầu tiên từ 8:00 và hoàn tác được', () => {
    const before = useStore.getState().data.tasks.length;
    expect(planForTomorrow('ôn chương 5', TODAY)).toBe('scheduled');
    const t = useStore.getState().data.tasks.find((x) => x.title === 'Ôn chương 5')!;
    expect(t).toMatchObject({ status: 'scheduled', date: '2026-11-23', start: 480 });
    useStore.getState().undo();
    expect(useStore.getState().data.tasks.length).toBe(before);
  });
  it('không đặt hai lần cùng một việc', () => {
    expect(planForTomorrow('Ôn chương 5', TODAY)).toBe('scheduled');
    expect(planForTomorrow('  ôn chương 5 ', TODAY)).toBe('exists');
    expect(useStore.getState().data.tasks.filter((x) => x.title === 'Ôn chương 5')).toHaveLength(1);
    expect(findTomorrowTask(useStore.getState().data.tasks, 'ôn chương 5', TODAY)).toBeDefined();
  });
  it('không xếp trùng giờ với việc đã có', () => {
    const s = useStore.getState();
    s.addTask({ title: 'Họp sáng', status: 'scheduled', date: '2026-11-23', start: 480, duration: 90 });
    expect(tomorrowStart(useStore.getState().data.tasks, TODAY)).toBe(570);
    planForTomorrow('Việc mới', TODAY);
    expect(useStore.getState().data.tasks.find((x) => x.title === 'Việc mới')?.start).toBe(570);
  });
  it('ngày mai kín lịch thì để vào Hộp việc', () => {
    useStore.getState().addTask({ title: 'Kín', status: 'scheduled', date: '2026-11-23', start: 480, duration: 840 });
    expect(tomorrowStart(useStore.getState().data.tasks, TODAY)).toBeNull();
    expect(planForTomorrow('Việc muộn', TODAY)).toBe('inbox');
    expect(useStore.getState().data.tasks.find((x) => x.title === 'Việc muộn')).toMatchObject({ status: 'inbox', due: '2026-11-23' });
  });
  it('câu trả lời trống thì không tạo gì', () => {
    const n = useStore.getState().data.tasks.length;
    expect(planForTomorrow('   ', TODAY)).toBe('empty');
    expect(useStore.getState().data.tasks.length).toBe(n);
  });
});
