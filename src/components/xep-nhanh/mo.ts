import { create } from 'zustand';

/** Bảng Xếp nhanh mở được từ Hộp việc, Lịch và Trợ lý; khung ứng dụng vẽ nó một lần (XepNhanhHost). */
export const useXepNhanhMo = create<{ mo: boolean }>(() => ({ mo: false }));
export const moXepNhanh = () => useXepNhanhMo.setState({ mo: true });
export const dongXepNhanh = () => useXepNhanhMo.setState({ mo: false });
