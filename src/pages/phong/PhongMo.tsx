import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { Canh } from '../../lib/canh';
import { MA_CHON } from '../../lib/phong';
import { nghePhong } from '../../store/phong';
import { capNhatMo, guiMo, roiMo, useMo, vaoMo } from '../../store/phongMo';
import { loadRun } from '../../store/focus';
import { useStore } from '../../store/store';
import { theoDoiPhien } from '../../store/useFocusRun';
import { useAuth } from '../../store/auth';
import { Button } from '../../ui/Button';
import { CanhPhong } from './CanhPhong';
import { Hop } from './Hop';
import { vaoXong } from './moCua';
import { TrongPhong } from './TrongPhong';

/** Máy chủ bỏ chỗ sau 3 phút không hỏi, nên hỏi lại mỗi phút. */
const HOI_LAI_MS = 60_000;
const dangChay = () => {
  const r = loadRun();
  return !!r && !r.ended;
};

const HET = { full: 'Phòng đó vừa đủ người. Bạn chọn phòng khác nhé.', gone: 'Phòng đó đã đóng. Bạn chọn phòng khác nhé.', out: 'Chủ phòng đã mời bạn ra. Bạn chọn phòng khác nhé.' } as const;

/** Phòng có người lạ: mở trang là có chỗ, rời trang là trả chỗ. `?p=` là phòng theo chủ đề, không có là phòng chung. */
export function PhongMo({ canh, onVe }: { canh: Canh; onVe: () => void }) {
  const { tai, phong, het } = useMo();
  const navigate = useNavigate();
  const p = useSearchParams()[0].get('p');
  const user = useAuth((s) => s.user?.id);
  const hang = useStore((s) => s.data.settings.hang);
  const focus = useStore((s) => s.data.focus);
  const id = phong?.id;

  useEffect(() => {
    void vaoMo(p);
    const lai = () => document.visibilityState === 'visible' && void capNhatMo();
    // ẩn tab mà không học thì để chỗ tự trống cho người khác
    const hen = window.setInterval(() => (document.visibilityState === 'visible' || dangChay()) && void capNhatMo(), HOI_LAI_MS);
    window.addEventListener('online', lai);
    document.addEventListener('visibilitychange', lai);
    return () => {
      window.clearInterval(hen);
      window.removeEventListener('online', lai);
      document.removeEventListener('visibilitychange', lai);
      void roiMo();
    };
  }, [user, p]);
  useEffect(() => {
    if (!het) return;
    useStore.getState().say(HET[het]);
    navigate(`/phong/${MA_CHON}`, { replace: true });
  }, [het, navigate]);
  // không vào được thì hình bước vào phòng phải tan để thấy lời báo
  useEffect(() => {
    if (tai === 'loi' || tai === 'chuaMo') vaoXong();
  }, [tai]);
  useEffect(() => (id ? nghePhong(`mo:${id}`, capNhatMo) : undefined), [id]);
  useEffect(() => {
    if (!id) return;
    void guiMo();
    return theoDoiPhien(() => void guiMo());
  }, [id, hang, focus]);

  if (phong) return <TrongPhong phong={phong} canh={canh} mo />;
  return (
    <>
      <CanhPhong canh={canh} members={[]} now={0} />
      {(tai === 'loi' || tai === 'chuaMo') && (
        <Hop title={tai === 'loi' ? 'Chưa vào được phòng' : 'Phần này chưa mở'} onClose={onVe}>
          <p>{tai === 'loi' ? 'Chưa kết nối được. Bạn kiểm tra mạng rồi thử lại nhé.' : 'Học cùng mọi người đang được chuẩn bị. Bạn quay lại sau nhé.'}</p>
          <div className="nut">
            {tai === 'loi' && <Button onClick={() => void vaoMo(p)}>Thử lại</Button>}
            <Button variant={tai === 'loi' ? 'quiet' : 'primary'} onClick={onVe}>
              Về Tập trung
            </Button>
          </div>
        </Hop>
      )}
    </>
  );
}
