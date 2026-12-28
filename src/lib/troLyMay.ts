import { useAssistant } from '../store/assistant';
import { Nhip } from './nhacApp';

/** Báo Android biết Trợ lý đang làm, để rời app hay khóa máy giữa chừng vẫn còn mạng tới lúc xong. APK 2.9 trở xuống chưa có hàm này thì thôi. */
export function noiTroLyMay(): () => void {
  let gui = false;
  const xem = () => {
    const { busy } = useAssistant.getState();
    if (busy === gui) return;
    gui = busy;
    void Nhip.datTroLy({ dang: busy }).catch(() => undefined);
  };
  xem();
  return useAssistant.subscribe(xem);
}
