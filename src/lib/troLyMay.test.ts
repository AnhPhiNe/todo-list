import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const may = vi.hoisted(() => ({ gui: [] as boolean[], thieu: false }));
vi.mock('./nhacApp', () => ({
  Nhip: {
    datTroLy: async ({ dang }: { dang: boolean }) => {
      may.gui.push(dang);
      if (may.thieu) throw new Error('not implemented');
    },
  },
}));
import { useAssistant } from '../store/assistant';
import { noiTroLyMay } from './troLyMay';

let go: () => void;
beforeEach(() => {
  useAssistant.setState({ busy: false, draft: '' });
  may.gui = [];
  may.thieu = false;
  go = noiTroLyMay();
});
afterEach(() => go());

describe('báo Android lúc Trợ lý đang làm', () => {
  it('chỉ báo khi bắt đầu và khi xong', () => {
    expect(may.gui).toEqual([]);
    useAssistant.setState({ busy: true });
    useAssistant.setState({ draft: 'x' });
    useAssistant.setState({ busy: false });
    expect(may.gui).toEqual([true, false]);
  });

  it('APK cũ thiếu hàm thì bỏ qua, không lỗi', async () => {
    may.thieu = true;
    useAssistant.setState({ busy: true });
    await Promise.resolve();
    useAssistant.setState({ busy: false });
    expect(may.gui).toEqual([true, false]);
  });
});
