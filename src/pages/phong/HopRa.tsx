import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { NhanVat } from '../../lib/nhanVat';
import { MA_CHON, type Phong } from '../../lib/phong';
import { roiPhong } from '../../store/phong';
import { demMo } from '../../store/phongMo';
import { useStore } from '../../store/store';
import { Button } from '../../ui/Button';
import { Hop } from './Hop';
import { NutHoi, type CauHoi } from './hoiLai';

const HONG_MANG = 'Chưa gửi được. Bạn kiểm tra mạng rồi thử lại nhé.';

/** Ra khỏi phòng: về Tập trung (chỗ vẫn giữ), sang phòng khác, hoặc rời hẳn. */
export function HopRa({ phong, nv, hoc, onVe, onMa, onHoi, onDong }: { phong: Phong; nv: NhanVat; hoc: boolean; onVe: () => void; onMa: () => void; onHoi: (c: CauHoi) => void; onDong: () => void }) {
  const navigate = useNavigate();
  const say = useStore((s) => s.say);
  const [coMo, setCoMo] = useState(false);
  useEffect(() => {
    let bo = false;
    void demMo().then((n) => !bo && setCoMo(n !== null));
    return () => {
      bo = true;
    };
  }, []);
  const ke = phong.owner ? phong.members.find((m) => !m.me) : undefined;
  return (
    <Hop title="Ra khỏi phòng?" onClose={onDong} phu={`${hoc ? 'Đồng hồ vẫn chạy ở trang Tập trung. ' : ''}Chỗ của bạn vẫn để đó, vào lại lúc nào cũng được.`} san={{ nv, dang: 'vay', w: 560, day: 680 }}>
      <div className="nut">
        <Button onClick={onVe}>Về Tập trung</Button>
        {coMo && (
          <Button variant="quiet" onClick={() => navigate(`/phong/${MA_CHON}`)}>
            Chọn phòng khác
          </Button>
        )}
        {phong.pin && (
          <Button variant="quiet" onClick={onMa}>
            Nhập mã phòng khác
          </Button>
        )}
        <NutHoi
          onHoi={onHoi}
          c={{
            ten: 'Rời hẳn phòng',
            hoi: phong.members.length === 1 ? 'Phòng chỉ có mình bạn nên sẽ đóng luôn.' : `Muốn vào lại thì cần mã phòng hoặc link mời.${ke ? ` ${ke.name} sẽ làm chủ phòng.` : ''}`,
            dongY: 'Rời hẳn',
            lam: async () => {
              const ten = phong.name;
              if ((await roiPhong()) !== 'ok') return say(HONG_MANG);
              navigate('/tap-trung');
              say(`Bạn đã rời phòng “${ten}”.`);
            },
          }}
        />
      </div>
    </Hop>
  );
}
