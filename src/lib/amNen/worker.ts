import { renderAm, type AmKey } from './gen';

/** Luồng riêng tạo âm (0,3–0,7 giây mỗi âm) để không làm giật trang. */
self.onmessage = (e: MessageEvent<{ key: AmKey; sr: number; id: number }>) => {
  const { key, sr, id } = e.data;
  const [l, r] = renderAm(key, sr);
  (self as unknown as Worker).postMessage({ id, key, l, r }, [l.buffer, r.buffer]);
};
