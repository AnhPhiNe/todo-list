import { create } from 'zustand';
import { nounOf } from '../components/agent/proposalParts';
import { useAssistant, type Msg } from './assistant';

/** Lượt Trợ lý vừa xong mà người dùng chưa xem: trang khác hiện thẻ báo, rồi thu về nhãn trên nút Trợ lý tới khi mở chat. */
export interface TinXong {
  tieu: string;
  phu: string;
  /** có đề xuất đang chờ duyệt */
  duyet: boolean;
}

export const useBaoTroLy = create<{ xong: TinXong | null; /** thẻ còn đang hiện */ hien: boolean }>()(() => ({ xong: null, hien: false }));

export const daXemTroLy = () => useBaoTroLy.getState().xong && useBaoTroLy.setState({ xong: null, hien: false });
export const thuThe = () => useBaoTroLy.setState({ hien: false });

const gon = (s: string) => {
  const mot = s.replace(/[*_#`>]/g, '').replace(/^\s*-\s*/gm, '').replace(/\s+/g, ' ').trim();
  return mot.length > 90 ? mot.slice(0, 88).trimEnd() + '…' : mot;
};

/** Câu báo cho lượt vừa xong. null: không có gì để báo (người dùng bấm Dừng). */
export function tinXong(m: Msg | undefined): TinXong | null {
  if (!m || m.role !== 'assistant') return null;
  if (m.error) return { tieu: 'Trợ lý chưa làm xong', phu: 'Mở ra để thử lại', duyet: false };
  const p = m.proposal;
  if (p?.state === 'pending') {
    const n = p.ops.length;
    return { tieu: nounOf(p.ops) === 'việc' ? `Đã xếp xong ${n} việc` : `Đã soạn xong ${n} thay đổi`, phu: 'Chưa lưu, chờ bạn duyệt', duyet: true };
  }
  return m.text ? { tieu: 'Trợ lý đã trả lời', phu: gon(m.text), duyet: false } : null;
}

const DANG_XEP = /^(propose_|find_free_slots|guard)/;
/** Nhãn ngắn trên nút Trợ lý ở các trang khác; rỗng là không có gì. */
export function useNhanTroLy(): { chu: string; dang: boolean } {
  const chu = useAssistant((s) => {
    if (!s.busy) return '';
    const m = s.msgs.at(-1);
    return m?.draft?.length || m?.steps.some((x) => DANG_XEP.test(x.tool)) ? 'Đang xếp' : 'Đang nghĩ';
  });
  const xong = useBaoTroLy((s) => s.xong);
  return chu ? { chu, dang: true } : { chu: xong ? (xong.duyet ? 'Chờ duyệt' : 'Xem trả lời') : '', dang: false };
}
