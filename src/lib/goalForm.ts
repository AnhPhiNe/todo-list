/**
 * Phần dùng chung của form Mục tiêu mới (máy tính và điện thoại): giá trị mặc định, ví dụ mẫu và dòng tóm tắt
 * của phần "Thêm chi tiết" (Mỗi tuần, Nhãn, Lý do) đang thu gọn.
 */
import { foldVi } from './fold';
import type { Label } from '../store/types';

export const DEFAULT_GOAL_HOURS = 3;

/** Nhãn mặc định của mục tiêu mới: Học tập nếu còn, nếu không thì nhãn đầu tiên. */
export function defaultGoalLabel(labels: readonly Pick<Label, 'id'>[]): string {
  return labels.some((l) => l.id === 'hoc') ? 'hoc' : (labels[0]?.id ?? 'hoc');
}

export interface GoalExample {
  title: string;
  doneWhen: string;
  months: number;
  hours: number;
  /** tên nhãn hợp với ví dụ; không có nhãn trùng tên thì giữ nhãn đang chọn */
  label: string;
}

/** Ví dụ bấm để điền nhanh: đích cụ thể rõ ràng để người dùng tham khảo (có thể xóa/bỏ trống). */
export const GOAL_EXAMPLES: readonly GoalExample[] = [
  { title: 'Thi TOEIC', doneWhen: '750 điểm', months: 3, hours: 5, label: 'Học tập' },
  { title: 'Chạy bộ', doneWhen: 'Chạy liền 5 km', months: 2, hours: 3, label: 'Thể thao' },
  { title: 'Đọc sách', doneWhen: 'Đọc xong 6 cuốn', months: 6, hours: 2, label: 'Cá nhân' },
];

/** Nhãn cho một ví dụ: nhãn có tên trùng (không phân biệt hoa thường, dấu), nếu không thì giữ `current`. */
export function exampleLabelId(ex: GoalExample, labels: readonly Pick<Label, 'id' | 'name'>[], current: string): string {
  const want = foldVi(ex.label).trim();
  return labels.find((l) => foldVi(l.name).trim() === want)?.id ?? current;
}

export interface GoalExtras {
  hours: number;
  labelId: string;
  why: string;
}

/** Có giá trị nào khác mặc định trong phần chi tiết không (để mở sẵn khi sửa mục tiêu). */
export function hasGoalExtras(x: GoalExtras, defaultLabelId: string): boolean {
  return x.hours !== DEFAULT_GOAL_HOURS || x.labelId !== defaultLabelId || !!x.why.trim();
}

/** Dòng tóm tắt khi phần chi tiết đang thu gọn, ví dụ "3 giờ/tuần · Học tập". */
export function goalExtrasSummary(x: GoalExtras, labels: readonly Pick<Label, 'id' | 'name'>[]): string {
  const label = labels.find((l) => l.id === x.labelId)?.name;
  return [`${x.hours} giờ/tuần`, label, x.why.trim() ? 'có lý do' : ''].filter(Boolean).join(' · ');
}
