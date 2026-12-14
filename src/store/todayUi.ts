import { create } from 'zustand';

/** Trạng thái giao diện tạm của Hôm nay, chia sẻ giữa đầu trang mobile (MobileShell) và trang Hôm nay. Không lưu, không nằm trong dữ liệu. */
interface TodayUi {
  /** bảng chọn cảnh đang mở */
  scenePanel: boolean;
  /** đang ngắm cảnh: ẩn hết giao diện, chỉ còn tranh và hiệu ứng */
  ngam: boolean;
  setScenePanel: (v: boolean) => void;
  setNgam: (v: boolean) => void;
}

export const useTodayUi = create<TodayUi>((set) => ({
  scenePanel: false,
  ngam: false,
  setScenePanel: (scenePanel) => set({ scenePanel }),
  setNgam: (ngam) => set({ ngam }),
}));
