/** Cắt chữ theo độ dài mà không cắt đôi một emoji: nửa emoji lẻ làm máy chủ không đọc được cả yêu cầu. */
export function cutText(s: string, max: number): string {
  const cut = s.slice(0, max);
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
}

/** Chuỗi để so hai giá trị: không phụ thuộc thứ tự khóa, nhưng giữ thứ tự của danh sách. */
export function storedValue(value: unknown): string {
  return JSON.stringify(value, (_, item: unknown) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    const fields = item as Record<string, unknown>;
    return Object.fromEntries(Object.keys(fields).sort().map(key => [key, fields[key]]));
  }) ?? '';
}
