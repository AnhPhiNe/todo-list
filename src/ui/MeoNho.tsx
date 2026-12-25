import { useSyncExternalStore, type ReactNode } from 'react';
import { useStore } from '../store/store';
import './meo-nho.css';

/** Mẹo cho thao tác không có nút (kéo, vuốt, chạm thuyền). Hiện ngay tại trang, làm thử được hoặc bấm Đã hiểu thì thôi hẳn. */
export type MeoId = 'lich-keo' | 'hop-viec-vuot' | 'ho-thuyen';

const khoa = (id: MeoId) => `nhip.meo.${id}`;
const nghe = new Set<() => void>();
/** nhớ thêm trong phiên, phòng khi bộ nhớ máy bị chặn */
const biet = new Set<MeoId>();

export function daBiet(id: MeoId): boolean {
  if (biet.has(id)) return true;
  try {
    return localStorage.getItem(khoa(id)) === '1';
  } catch {
    return false;
  }
}

/** Người dùng vừa tự làm được thao tác, hoặc bấm Đã hiểu. */
export function bietMeo(id: MeoId): void {
  if (daBiet(id)) return;
  biet.add(id);
  try {
    localStorage.setItem(khoa(id), '1');
  } catch {
    /* bộ nhớ bị chặn: chỉ nhớ trong phiên này */
  }
  nghe.forEach((f) => f());
}

const theoDoi = (f: () => void) => {
  nghe.add(f);
  return () => void nghe.delete(f);
};

/** Mẹo này đã làm được hay đã bấm Đã hiểu chưa. */
export const useDaBiet = (id: MeoId) => useSyncExternalStore(theoDoi, () => daBiet(id), () => true);

/** `noi`: nổi trên thanh dưới; không thì nằm trong dòng. Đang có thông báo thì mẹo nhường chỗ. */
export function MeoNho({ id, noi, children }: { id: MeoId; noi?: boolean; children: ReactNode }) {
  const xong = useDaBiet(id);
  const coTin = useStore((s) => s.toast !== null);
  if (xong || (noi && coTin)) return null;
  return (
    <div className={`meo-nho${noi ? ' noi' : ''}`} role="note">
      <p>{children}</p>
      <button type="button" onClick={() => bietMeo(id)}>
        Đã hiểu
      </button>
    </div>
  );
}
