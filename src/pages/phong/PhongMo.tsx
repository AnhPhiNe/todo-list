import { useEffect } from 'react';
import type { Canh } from '../../lib/canh';
import { nghePhong } from '../../store/phong';
import { capNhatMo, guiMo, roiMo, useMo, vaoMo } from '../../store/phongMo';
import { loadRun } from '../../store/focus';
import { useStore } from '../../store/store';
import { theoDoiPhien } from '../../store/useFocusRun';
import { useAuth } from '../../store/auth';
import { Button } from '../../ui/Button';
import { CanhPhong } from './CanhPhong';
import { Hop } from './PhongPage';
import { TrongPhong } from './TrongPhong';

/** Máy chủ bỏ chỗ sau 3 phút không hỏi, nên hỏi lại mỗi phút. */
const HOI_LAI_MS = 60_000;
const dangChay = () => {
  const r = loadRun();
  return !!r && !r.ended;
};

/** Phòng mở: mở trang là có chỗ, rời trang là trả chỗ. */
export function PhongMo({ canh, onVe }: { canh: Canh; onVe: () => void }) {
  const { tai, phong } = useMo();
  const user = useAuth((s) => s.user?.id);
  const hang = useStore((s) => s.data.settings.hang);
  const focus = useStore((s) => s.data.focus);
  const id = phong?.id;

  useEffect(() => {
    void vaoMo();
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
  }, [user]);
  useEffect(() => (id ? nghePhong(`mo:${id}`, capNhatMo) : undefined), [id]);
  useEffect(() => {
    if (!id) return;
    void guiMo();
    return theoDoiPhien(() => void guiMo());
  }, [id, hang, focus]);

  if (phong) return <TrongPhong phong={phong} canh={canh} mo />;
  return (
    <>
      <CanhPhong canh={canh} members={[]} now={0} goc="phong" hoc={false} qua={0} sang={0} sangBan={{ id: '', n: 0 }} moi={false} onNguoi={() => undefined} onMoi={() => undefined} />
      {(tai === 'loi' || tai === 'chuaMo') && (
        <Hop title={tai === 'loi' ? 'Chưa vào được phòng' : 'Phần này chưa mở'} onClose={onVe}>
          <p>{tai === 'loi' ? 'Chưa kết nối được. Bạn kiểm tra mạng rồi thử lại nhé.' : 'Học cùng mọi người đang được chuẩn bị. Bạn quay lại sau nhé.'}</p>
          <div className="nut">
            {tai === 'loi' && <Button onClick={() => void vaoMo()}>Thử lại</Button>}
            <Button variant={tai === 'loi' ? 'quiet' : 'primary'} onClick={onVe}>
              Về Tập trung
            </Button>
          </div>
        </Hop>
      )}
    </>
  );
}
