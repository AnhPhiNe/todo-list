export interface DiemSang {
  /** chỗ chiếc thuyền (px trong khung) và cỡ của nó: ánh sáng bay lên từ đây */
  x: number;
  y: number;
  u: number;
  /** dải mặt hồ [trái, phải, trên, dưới] */
  h: [number, number, number, number];
  /** tâm huy hiệu, phần chiều cao khung (0 đến 1) */
  tam: number;
}
/** Chiếu cảnh lên hạng `b` (1 đến 7). `xong` chạy khi huy hiệu mới đã hiện. */
export function canhLenHang(canvas: HTMLCanvasElement, o: DiemSang, b: number, xong: () => void): { boQua(): void; huy(): void };
