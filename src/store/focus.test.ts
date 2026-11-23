import { startRun, pauseRun } from '../lib/focus';
import { captureTask, finishRun, loadPrefs, loadRun, RUN_KEY, saveRun, savePrefs, stopRun } from './focus';
import { useStore } from './store';

const mk = (minutes = 25, title = 'Viết báo cáo', at = Date.now()) => startRun({ phase: 'work', minutes, title, labelId: 'viec', work: minutes, brk: 5 }, at);

beforeEach(() => {
  localStorage.clear();
  useStore.getState().resetDemo();
});

describe('phiên tập trung trong kho', () => {
  it('lưu và đọc lại phiên đang chạy, bỏ dữ liệu hỏng', () => {
    const r = mk();
    saveRun(r);
    expect(loadRun()).toEqual(r);
    localStorage.setItem(RUN_KEY, '{không phải json');
    expect(loadRun()).toBeNull();
    saveRun(null);
    expect(localStorage.getItem(RUN_KEY)).toBeNull();
  });

  it('hết giờ thì ghi đúng một phiên, gọi lại không ghi trùng, hoàn tác được', () => {
    const before = useStore.getState().data.focus.length;
    const r = mk(25, 'Viết báo cáo', Date.now() - 26 * 60000);
    saveRun(r);
    const ended = finishRun(r);
    expect(ended.ended).toBe(true);
    expect(loadRun()?.ended).toBe(true);
    finishRun(r);
    finishRun(ended);
    const f = useStore.getState().data.focus;
    expect(f.length).toBe(before + 1);
    expect(f[f.length - 1]).toMatchObject({ minutes: 25, title: 'Viết báo cáo', labelId: 'viec' });
    useStore.getState().undo();
    expect(useStore.getState().data.focus.length).toBe(before);
  });

  it('chưa hết giờ thì không ghi gì', () => {
    const before = useStore.getState().data.focus.length;
    const r = mk();
    saveRun(r);
    expect(finishRun(r)).toBe(r);
    expect(useStore.getState().data.focus.length).toBe(before);
  });

  it('nhãn đã bị xóa thì phiên ghi về Cá nhân', () => {
    const r = { ...mk(25, 'X', Date.now() - 26 * 60000), labelId: 'khong-con' };
    finishRun(r);
    const f = useStore.getState().data.focus;
    expect(f[f.length - 1].labelId).toBe('canhan');
  });

  it('dừng sớm ghi phần đã làm từ 1 phút, dưới 1 phút thì không ghi', () => {
    const before = useStore.getState().data.focus.length;
    const r = mk(25, 'Học', Date.now() - 10 * 60000);
    saveRun(r);
    expect(stopRun(r)).toBe(10);
    expect(loadRun()).toBeNull();
    expect(useStore.getState().data.focus.length).toBe(before + 1);
    expect(stopRun(mk())).toBe(0);
    expect(useStore.getState().data.focus.length).toBe(before + 1);
  });

  it('thời gian tạm dừng không được tính', () => {
    const t = Date.now();
    const r = pauseRun(mk(25, 'Học', t - 5 * 60000), t);
    expect(stopRun(r, t + 60 * 60000)).toBe(5);
  });

  it('ghi nhanh một ý vào Hộp việc, có hoàn tác, bỏ chuỗi rỗng', () => {
    const n = useStore.getState().data.tasks.length;
    expect(captureTask('   ')).toBe(false);
    expect(captureTask('gọi cho mẹ')).toBe(true);
    const t = useStore.getState().data.tasks[0];
    expect(t).toMatchObject({ title: 'Gọi cho mẹ', status: 'inbox' });
    expect(useStore.getState().data.tasks.length).toBe(n + 1);
    useStore.getState().undo();
    expect(useStore.getState().data.tasks.length).toBe(n);
  });

  it('nhớ mức thời lượng đã chọn, bỏ giá trị vô lý', () => {
    expect(loadPrefs()).toEqual({ work: 25, brk: 5 });
    savePrefs({ work: 40, brk: 0 });
    expect(loadPrefs()).toEqual({ work: 40, brk: 0 });
    localStorage.setItem('nhip-focus-prefs', JSON.stringify({ work: 9999, brk: 5 }));
    expect(loadPrefs()).toEqual({ work: 25, brk: 5 });
  });
});
