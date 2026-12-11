import { act, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { FLOW_PING_SEC, startRun } from '../lib/focus';
import * as audio from '../pages/focus/audio';
import { loadRun, savePrefs, saveRun } from '../store/focus';
import { useStore } from '../store/store';
import { useFocusWatcher } from './useFocusWatcher';

function Probe() {
  useFocusWatcher();
  return null;
}

describe('useFocusWatcher — tự động nghỉ, chuông nhẹ và đếm dư flow', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
    localStorage.clear();
    useStore.getState().resetDemo();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    document.title = 'Nhịp';
  });

  it('hết giờ làm phát chuông 3 nốt, đếm 10s rồi tự chuyển sang nghỉ, và hết giờ nghỉ chỉ phát chuông dịu không tự lặp làm', () => {
    const chimeSpy = vi.spyOn(audio, 'chime').mockImplementation(() => undefined);
    const brkSpy = vi.spyOn(audio, 'breakChime').mockImplementation(() => undefined);
    const before = useStore.getState().data.focus.length;

    const run = startRun({ phase: 'work', minutes: 1, title: 'Ôn đề', labelId: 'hoc', work: 1, brk: 2 }, Date.now());
    saveRun(run);

    render(
      <MemoryRouter initialEntries={['/hom-nay']}>
        <Probe />
      </MemoryRouter>,
    );

    act(() => {
      vi.advanceTimersByTime(60_100);
    });
    expect(chimeSpy).toHaveBeenCalledTimes(1);
    expect(loadRun()?.graceEnd).toBeDefined();
    expect(document.title).toMatch(/^Nghỉ 2p sau 10s/);
    expect(useStore.getState().data.focus.length).toBe(before);

    // Sau 10s chờ -> ghi nhận phiên làm 1 lần và tự động bắt đầu giờ nghỉ
    act(() => {
      vi.advanceTimersByTime(10_100);
    });
    expect(loadRun()?.phase).toBe('break');
    expect(useStore.getState().data.focus.length).toBe(before + 1);
    expect(chimeSpy).toHaveBeenCalledTimes(1);

    // Hết 2p nghỉ -> phát chuông 2 nốt dịu, kết thúc ở ended=true (không tự lặp phiên làm)
    act(() => {
      vi.advanceTimersByTime(120_100);
    });
    expect(brkSpy).toHaveBeenCalledTimes(1);
    expect(loadRun()?.phase).toBe('break');
    expect(loadRun()?.ended).toBe(true);
  });

  it('khi tắt Tự động nghỉ, hết giờ làm vào đếm dư flow và báo 1 nốt nhẹ mỗi 15 phút', () => {
    const chimeSpy = vi.spyOn(audio, 'chime').mockImplementation(() => undefined);
    const pingSpy = vi.spyOn(audio, 'flowPing').mockImplementation(() => undefined);
    savePrefs({ work: 25, brk: 5, autoBreak: false });

    const run = startRun({ phase: 'work', minutes: 1, title: 'Code tính năng', labelId: 'viec', work: 1, brk: 5 }, Date.now());
    saveRun(run);

    render(
      <MemoryRouter initialEntries={['/lich']}>
        <Probe />
      </MemoryRouter>,
    );

    act(() => {
      vi.advanceTimersByTime(60_100);
    });
    expect(chimeSpy).toHaveBeenCalledTimes(1);
    expect(loadRun()?.overtime).toBe(true);
    expect(document.title).toContain('Đang flow');

    act(() => {
      vi.advanceTimersByTime(FLOW_PING_SEC * 1000 + 100);
    });
    expect(pingSpy).toHaveBeenCalledTimes(1);
    expect(document.title).toContain('Nghỉ chút nhé?');

    // Tiến thêm vài giây không được lặp chuông 15p
    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    expect(pingSpy).toHaveBeenCalledTimes(1);
  });

  it('tắt loa chuông báo thì hết giờ làm vẫn vào 10s chờ nhưng không phát chuông', () => {
    const chimeSpy = vi.spyOn(audio, 'chime').mockImplementation(() => undefined);
    savePrefs({ work: 25, brk: 5, chime: false });
    saveRun(startRun({ phase: 'work', minutes: 1, title: 'Im lặng', labelId: 'hoc', work: 1, brk: 2 }, Date.now()));

    render(
      <MemoryRouter initialEntries={['/hom-nay']}>
        <Probe />
      </MemoryRouter>,
    );
    act(() => {
      vi.advanceTimersByTime(60_100);
    });
    expect(loadRun()?.graceEnd).toBeDefined();
    expect(chimeSpy).not.toHaveBeenCalled();
  });

  it('nếu ngủ quên quá ngưỡng CHIME_WINDOW_MS thì ghi phiên êm, không đổ chuông muộn hay bật nghỉ/flow', () => {
    const chimeSpy = vi.spyOn(audio, 'chime').mockImplementation(() => undefined);
    const before = useStore.getState().data.focus.length;

    const run = startRun({ phase: 'work', minutes: 25, title: 'Đọc tài liệu', labelId: 'hoc', work: 25, brk: 5 }, Date.now() - 40 * 60_000);
    saveRun(run);

    render(
      <MemoryRouter initialEntries={['/hom-nay']}>
        <Probe />
      </MemoryRouter>,
    );

    expect(chimeSpy).not.toHaveBeenCalled();
    expect(loadRun()?.ended).toBe(true);
    expect(loadRun()?.graceEnd).toBeUndefined();
    expect(useStore.getState().data.focus.length).toBe(before + 1);
  });
});
