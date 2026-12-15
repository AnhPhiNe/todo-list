import { PALETTE } from '../lib/palette';
import type { Label } from './types';

/** Màu gợi ý cho nhãn mới: bảng màu nhận diện của Bên hồ chiều (S0). */
export const LABEL_SWATCHES: string[] = PALETTE.map((m) => m.hex);

/** Màu mặc định cũ của 4 nhãn lõi và màu nhận diện thay thế. */
export const CORE_LABEL_MIGRATION: Record<string, { from: string; to: string }> = {
  hoc: { from: '#7ce3b0', to: '#7fd6b8' },
  viec: { from: '#ffb45c', to: '#f6a07e' },
  sk: { from: '#9ec2ff', to: '#8fb8ff' },
  canhan: { from: '#ff9ac6', to: '#f28fb8' },
};

/**
 * Chạy một lần khi đọc dữ liệu: nhãn lõi nào còn đúng màu mặc định cũ thì đổi sang màu nhận diện mới.
 * Nhãn người dùng đã tự đổi màu thì giữ nguyên. Không có gì đổi thì trả lại đúng mảng cũ (cùng tham chiếu).
 */
export function migrateCoreLabelColors<L extends Pick<Label, 'id' | 'color'>>(labels: L[]): L[] {
  let changed = false;
  const out = labels.map((l) => {
    const m = CORE_LABEL_MIGRATION[l.id];
    if (m && l.color.toLowerCase() === m.from) {
      changed = true;
      return { ...l, color: m.to };
    }
    return l;
  });
  return changed ? out : labels;
}

/** Tám màu trong bảng "Nhãn mới": sáu màu nhận diện cộng Lá và San hô (không chữ trên màn hình, tên chỉ để đọc cho trình đọc màn hình). */
export const LABEL_CHOICES: ReadonlyArray<{ hex: string; ten: string }> = [
  ...PALETTE.map((m) => ({ hex: m.hex, ten: m.ten })),
  { hex: '#c9d99a', ten: 'Lá' },
  { hex: '#ff9aa2', ten: 'San hô' },
];

/** Màu đầu tiên trong tám màu chưa nhãn nào dùng; dùng hết thì xoay vòng. */
export function nextChoiceColor(labels: readonly Pick<Label, 'color'>[]): string {
  const used = new Set(labels.map((l) => l.color.toLowerCase()));
  return (LABEL_CHOICES.find((c) => !used.has(c.hex.toLowerCase())) ?? LABEL_CHOICES[labels.length % LABEL_CHOICES.length]).hex;
}

/** Màu cho nhãn mới: màu gợi ý đầu tiên chưa nhãn nào dùng; dùng hết thì xoay vòng. */
export function nextLabelColor(labels: readonly Pick<Label, 'color'>[]): string {
  const used = new Set(labels.map((l) => l.color.toLowerCase()));
  return LABEL_SWATCHES.find((c) => !used.has(c.toLowerCase())) ?? LABEL_SWATCHES[labels.length % LABEL_SWATCHES.length];
}
