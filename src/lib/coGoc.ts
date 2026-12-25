import { useLayoutEffect } from 'react';

/**
 * Báo cho cả trang biết một trạng thái bằng lớp trên thẻ html, để css ở nơi khác ẩn hiện theo.
 * Dùng cái này thay cho `body:has(...)` hay `:root:has(...)`: hai kiểu đó bắt trình duyệt tính lại kiểu của cả trang
 * mỗi khi có bất cứ thứ gì hiện ra hay mất đi, làm mở bảng nào cũng khựng trên máy chậm.
 */
export function useCoGoc(ten: string, bat: boolean) {
  useLayoutEffect(() => {
    if (!bat) return;
    document.documentElement.classList.add(ten);
    return () => document.documentElement.classList.remove(ten);
  }, [ten, bat]);
}
