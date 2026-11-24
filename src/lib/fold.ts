/** Bỏ dấu tiếng Việt, chữ thường: "Xếp Đồ" -> "xep do". */
export function foldVi(s: string): string {
  return s
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
}
