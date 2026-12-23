import { laApp } from './laApp';

const docBase64 = (tep: Blob): Promise<string> =>
  new Promise((ok, hong) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(',')[1] ?? '');
    r.onerror = () => hong(r.error);
    r.readAsDataURL(tep);
  });

/** App Android: ghi tệp tạm rồi mở bảng chia sẻ của điện thoại (chọn lưu vào Tệp, Drive, gửi bạn bè...). */
async function chiaTep(tep: Blob, ten: string): Promise<void> {
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
  const { uri } = await Filesystem.writeFile({ path: ten, data: await docBase64(tep), directory: Directory.Cache });
  await Share.share({ files: [uri] });
}

/** Đưa một tệp cho người dùng: web thì tải xuống, app thì qua bảng chia sẻ vì WebView không tải tệp được. */
export function luuTep(tep: Blob, ten: string): void {
  if (laApp()) {
    void chiaTep(tep, ten).catch(() => undefined); // đóng bảng chia sẻ thì thôi
    return;
  }
  const url = URL.createObjectURL(tep);
  const a = document.createElement('a');
  a.href = url;
  a.download = ten;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** WebView Android không có navigator.share: gắn bản dùng bảng chia sẻ của điện thoại để mọi nút Chia sẻ chạy như trên web. */
export function ganChiaSe(): void {
  if (!laApp()) return;
  const chia = async (d: ShareData = {}): Promise<void> => {
    const tep = d.files?.[0];
    if (tep) return chiaTep(tep, tep.name);
    const { Share } = await import('@capacitor/share');
    await Share.share({ title: d.title, text: d.text, url: d.url });
  };
  Object.assign(navigator, { share: chia, canShare: () => true });
}
