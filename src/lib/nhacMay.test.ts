import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const may = vi.hoisted(() => ({ gui: [] as unknown[], nut: null as null | ((o: unknown) => void), thieu: false }));
vi.mock('./nhacApp', () => ({
  Nhip: {
    datNhac: async ({ nhac }: { nhac: unknown }) => {
      may.gui.push(nhac);
      if (may.thieu) throw new Error('not implemented');
    },
    addListener: async (_: string, fn: (o: unknown) => void) => ((may.nut = fn), { remove: () => undefined }),
  },
}));
import { __datLaiNhac, useNhac } from './nhac';
import { noiNhacMay } from './nhacMay';

let go: () => void;
beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 });
  localStorage.clear();
  __datLaiNhac();
  may.gui = [];
  may.thieu = false;
  go = noiNhacMay();
});
afterEach(() => {
  go();
  __datLaiNhac();
  vi.useRealTimers();
});

describe('nhạc trên thông báo của máy', () => {
  it('chưa bật nhạc thì không báo gì; phát thì báo tên bài, đều đều theo giờ thì không báo lại', () => {
    expect(may.gui).toEqual([]);
    useNhac.setState({ phat: true, san: true, vt: 1000 });
    expect(may.gui).toHaveLength(1);
    expect(may.gui[0]).toMatchObject({ phat: true, cho: false, vt: 1000, ten: useNhac.getState().bai[useNhac.getState().i].ten });
    vi.setSystemTime(1_005_000);
    useNhac.setState({ vt: 6000 });
    expect(may.gui).toHaveLength(1);
    useNhac.setState({ vt: 90_000 }); // tua
    expect(may.gui).toHaveLength(2);
    useNhac.setState({ phat: false });
    expect(may.gui.at(-1)).toMatchObject({ phat: false });
    useNhac.setState({ san: false });
    expect(may.gui.at(-1)).toBeNull();
  });

  it('nút trên thông báo điều khiển trình phát', () => {
    const i = useNhac.getState().i;
    may.nut?.({ viec: 'sau' });
    expect(useNhac.getState().i).not.toBe(i);
    may.nut?.({ viec: 'tua', vt: 42_000 });
    expect(useNhac.getState().vt).toBe(42_000);
  });

  it('APK cũ chưa có hàm: thử một lần rồi thôi', async () => {
    may.thieu = true;
    useNhac.setState({ phat: true, san: true });
    await Promise.resolve();
    await Promise.resolve();
    useNhac.setState({ phat: false });
    expect(may.gui).toHaveLength(1);
  });
});
