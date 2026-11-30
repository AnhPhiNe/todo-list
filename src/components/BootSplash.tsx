/** Màn chờ giống hệt khung trong index.html (cùng lớp CSS), dùng khi chờ đăng nhập hoặc tải nhánh giao diện. */
export function BootSplash() {
  return (
    <div className="boot" role="status">
      <div className="boot-sun" aria-hidden="true" />
      <div className="boot-word" aria-hidden="true">Nhịp</div>
      <span className="boot-sr">Đang mở Nhịp…</span>
    </div>
  );
}
