/** Bỏ dấu tiếng Việt, chữ thường: "Xếp Đồ" -> "xep do". */
export function foldVi(s: string): string {
  return s
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
}

/** Tên để so trùng: bỏ dấu, chữ thường, gộp khoảng trắng ("Gọi  Mẹ" và "goi me" là một). */
export function foldName(v: unknown): string {
  return typeof v === 'string' ? foldVi(v).replace(/\s+/g, ' ').trim() : '';
}
