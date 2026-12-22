/** Bảng màu nhận diện dùng chung cho nhãn, mục tiêu và thói quen (khớp token --id-1…--id-6 trong styles/canh.css). */
export interface MauNhanDien {
  key: 'id-1' | 'id-2' | 'id-3' | 'id-4' | 'id-5' | 'id-6';
  hex: string;
  ten: string;
}

export const PALETTE: ReadonlyArray<MauNhanDien> = [
  { key: 'id-1', hex: '#8fb8ff', ten: 'Xanh trời' },
  { key: 'id-2', hex: '#7fd6b8', ten: 'Bạc hà' },
  { key: 'id-3', hex: '#f4cf6b', ten: 'Nắng' },
  { key: 'id-4', hex: '#f6a07e', ten: 'Đào' },
  { key: 'id-5', hex: '#b79cf2', ten: 'Oải hương' },
  { key: 'id-6', hex: '#f28fb8', ten: 'Hồng' },
];

/** Bảng màu tâm trạng 0 đến 4: Mệt, Hơi chán, Bình thường, Ổn, Tuyệt (token --mood-0…--mood-4). */
export const MOOD_COLORS: ReadonlyArray<{ level: 0 | 1 | 2 | 3 | 4; hex: string; ten: string }> = [
  { level: 0, hex: '#7f8fe0', ten: 'Mệt' },
  { level: 1, hex: '#78c2d6', ten: 'Hơi chán' },
  { level: 2, hex: '#9fd39a', ten: 'Bình thường' },
  { level: 3, hex: '#f4cf6b', ten: 'Ổn' },
  { level: 4, hex: '#f6a07e', ten: 'Tuyệt' },
];
