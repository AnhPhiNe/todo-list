export interface KhungNen {
  W: number;
  H: number;
  /** đường mặt nước */
  hz: number;
  /** tâm và bán kính chỗ đặt huy hiệu */
  Y: number;
  R: number;
  bs?: number;
  tx?: number;
  dam?: boolean;
}
export function veNen(b: number, o: KhungNen): HTMLCanvasElement;
/** Vẽ thẻ khoe hạng `b` thành ảnh JPEG: dọc 9:16 (doc) hoặc bài đăng 4:5. */
export function veThe(b: number, o: { ten: string; gio: number; doc?: boolean }): Promise<Blob | null>;
