/** Đang chạy trong app Android (Capacitor) hay trên web. Cầu nối của app gắn sẵn window.Capacitor trước khi trang chạy. */
export function laApp(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return cap?.isNativePlatform?.() === true;
}

/** Địa chỉ Google trả người dùng về app sau khi đăng nhập. Phải có trong danh sách Redirect URLs của Supabase. */
export const LINK_DANG_NHAP = 'vn.io.nhip.app://dang-nhap';
