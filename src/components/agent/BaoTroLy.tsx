import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { showLocalNotification } from '../../lib/notify';
import { notifyOf } from '../../lib/reminders';
import { useAssistant } from '../../store/assistant';
import { daXemTroLy, thuThe, tinXong, useBaoTroLy } from '../../store/baoTroLy';
import { useStore } from '../../store/store';
import { NutTat, useVuotTat } from '../../ui/tatNhanh';
import './bao.css';

/** Thẻ đứng chừng này rồi thu về nhãn trên nút Trợ lý. */
export const THE_MS = 12_000;

/** Báo khi Trợ lý làm xong mà người dùng đang ở trang khác (thẻ trong app) hoặc đã rời app (thông báo của máy). */
export function BaoTroLy() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const panel = useAssistant((s) => s.panelOpen);
  const busy = useAssistant((s) => s.busy);
  const { xong, hien } = useBaoTroLy();
  // khung chat trượt không có trong phòng học trên máy tính, nên chỉ trang Trợ lý và khung đang mở mới tính là đang xem
  const dangXem = pathname.startsWith('/tro-ly') || panel;
  const xem = useRef(dangXem);
  xem.current = dangXem;
  const vuot = useVuotTat(thuThe);

  useEffect(
    () =>
      useAssistant.subscribe((s, cu) => {
        if (!cu.busy || s.busy) return;
        const tin = tinXong(s.msgs.at(-1));
        if (!tin) return;
        if (!xem.current) useBaoTroLy.setState({ xong: tin, hien: true });
        if (document.visibilityState === 'hidden' && notifyOf(useStore.getState().data).enabled)
          void showLocalNotification({ title: tin.tieu, body: tin.duyet ? 'Chưa lưu. Chạm để xem và duyệt.' : tin.phu, url: '/tro-ly', tag: 'tro-ly', nut: tin.duyet ? 'Xem và duyệt' : 'Mở Trợ lý', chung: 'Trợ lý đã làm xong' });
      }),
    [],
  );
  useEffect(() => {
    if (dangXem || busy) daXemTroLy();
  }, [dangXem, busy]);
  useEffect(() => {
    if (!hien) return;
    let id = 0;
    // đang ở app khác thì chưa tính giờ: quay lại vẫn còn thấy thẻ
    const dem = () => {
      window.clearTimeout(id);
      if (document.visibilityState === 'visible') id = window.setTimeout(thuThe, THE_MS);
    };
    dem();
    document.addEventListener('visibilitychange', dem);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener('visibilitychange', dem);
    };
  }, [hien, xong]);

  if (!xong || !hien) return null;
  return createPortal(
    <div className="bao-tl" role="status" {...vuot}>
      <span>
        <b>{xong.tieu}</b>
        <small>{xong.phu}</small>
      </span>
      <button
        type="button"
        className="xem"
        onClick={() => {
          daXemTroLy();
          navigate('/tro-ly');
        }}
      >
        Xem
      </button>
      <NutTat tat={thuThe} />
    </div>,
    document.body,
  );
}
