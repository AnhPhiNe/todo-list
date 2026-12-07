import type { Label } from './types';

/** Màu gợi ý cho nhãn mới. */
export const LABEL_SWATCHES = ['#C9B6FF', '#FF8A8A', '#6FD3E0', '#E6D26F', '#B5E36B', '#FF9AE0'];

/** Màu cho nhãn mới: màu gợi ý đầu tiên chưa nhãn nào dùng; dùng hết thì xoay vòng. */
export function nextLabelColor(labels: readonly Pick<Label, 'color'>[]): string {
  const used = new Set(labels.map((l) => l.color.toLowerCase()));
  return LABEL_SWATCHES.find((c) => !used.has(c.toLowerCase())) ?? LABEL_SWATCHES[labels.length % LABEL_SWATCHES.length];
}
