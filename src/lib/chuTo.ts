/* Điện thoại để cỡ chữ lớn thì WebView phóng mọi chữ nhưng không phóng khung, nên vài chỗ sát mép bị tràn.
 * Đo mức phóng rồi đặt lớp `chu-to` và biến --chu để CSS nới đúng những chỗ đó. */

/** Mức phóng chữ, làm tròn hai số lẻ; dưới 1.05 coi như thường. */
export const mucChu = (thay: number, goc: number): number => {
  const k = goc > 0 && thay > 0 ? Math.round((thay / goc) * 100) / 100 : 1;
  return k >= 1.05 ? k : 1;
};

function do_(): void {
  const s = document.createElement('span');
  s.textContent = '0000000000';
  s.style.cssText = 'position:absolute;visibility:hidden;white-space:pre;letter-spacing:0;font:400 100px monospace';
  document.body.append(s);
  const thay = s.getBoundingClientRect().width;
  s.remove();
  const c = document.createElement('canvas').getContext('2d'); // chữ trên canvas không bị máy phóng
  if (!c) return;
  c.font = '400 100px monospace';
  const k = mucChu(thay, c.measureText('0000000000').width);
  const r = document.documentElement;
  r.classList.toggle('chu-to', k > 1);
  if (k > 1) r.style.setProperty('--chu', String(k));
  else r.style.removeProperty('--chu');
}

/** Đo lúc mở app và mỗi lần quay lại app (người dùng có thể vừa đổi cỡ chữ trong Cài đặt máy). */
export function ganChuTo(): void {
  do_();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) do_();
  });
}
