import { useAuth } from './auth';
import { usePhong } from './phong';
import { useXepHang } from './xepHang';

/** Hai trang cần máy chủ có sẵn bảng dữ liệu; chưa có thì app ẩn lối vào. */
type Trang = 'phong' | 'bang';
const KHOA: Record<Trang, string> = { phong: 'nhip-co-phong', bang: 'nhip-co-bang' };

function nho(t: Trang): '1' | '0' | null {
  try {
    return localStorage.getItem(KHOA[t]) as '1' | '0' | null;
  } catch {
    return null;
  }
}
function ghi(t: Trang, s: { tai: string; gia: boolean }): void {
  if (s.gia || (s.tai !== 'xong' && s.tai !== 'chuaMo')) return;
  const v = s.tai === 'xong' ? '1' : '0';
  if (nho(t) === v) return;
  try {
    localStorage.setItem(KHOA[t], v);
  } catch {
    /* không nhớ được thì lần sau hỏi lại */
  }
}
usePhong.subscribe((s) => ghi('phong', s));
useXepHang.subscribe((s) => ghi('bang', s));

/**
 * Có hiện lối vào không. Chưa có câu trả lời thì theo lần trước; chưa từng hỏi thì đợi biết chắc rồi mới hiện,
 * để không có ô nào hiện ra rồi biến mất làm cả trang nhảy chỗ. Khách chưa đăng nhập không hỏi được nên vẫn thấy.
 */
function moKhong(t: Trang, tai: string, vao: boolean): boolean {
  if (tai === 'xong') return true;
  if (tai === 'chuaMo') return false;
  const n = nho(t);
  return n === '1' || (n === null && !vao);
}

export function useCoPhong(): boolean {
  const vao = useAuth((s) => !!s.user);
  return usePhong((s) => s.gia || moKhong('phong', s.tai, vao));
}
export function useCoBang(): boolean {
  const vao = useAuth((s) => !!s.user);
  return useXepHang((s) => s.gia || moKhong('bang', s.tai, vao));
}
