import { useMemo, useState } from 'react';
import { Icon } from '../../components/Icon';
import { copyText } from '../../lib/clipboard';
import { MA_MO, PHONG_TOI_DA, chuPin, linkPhong, type Phong } from '../../lib/phong';
import { duongQr, maQr, QR_CO } from '../../lib/qr';
import { chuongPhong, datChuongPhong, doiLink } from '../../store/phong';
import { useStore } from '../../store/store';
import { Button } from '../../ui/Button';
import { doorbell } from '../focus/audio';
import { Hop } from './Hop';
import { NutHoi, type CauHoi } from './hoiLai';

const HONG_MANG = 'Chưa gửi được. Bạn kiểm tra mạng rồi thử lại nhé.';

/** Mời bạn: mã sáu số, link, mã QR. */
export function HopMoi({ phong, mo = false, onDong, onHoi }: { phong: Phong; /** phòng có người lạ: ai có mã cũng vào được, không có chuông và đổi mã */ mo?: boolean; onDong: () => void; onHoi: (c: CauHoi) => void }) {
  const say = useStore((s) => s.say);
  const link = linkPhong(mo ? `${MA_MO}?p=${phong.id}` : phong.code);
  const [chep, setChep] = useState<'ma' | 'link' | null>(null);
  const qr = useMemo(() => maQr(link), [link]);
  const loi = `Vào phòng “${phong.name}” học cùng mình nhé${phong.pin ? `. Mã phòng: ${chuPin(phong.pin)}` : ''}`;
  const chia = typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const day = phong.members.length >= PHONG_TOI_DA;
  const saoChep = async (gi: 'ma' | 'link') => {
    const ok = await copyText(gi === 'ma' ? phong.pin! : link);
    setChep(ok ? gi : null);
    if (!ok) say('Chưa chép được. Bạn thử lại nhé.');
  };
  return (
    <Hop title="Mời bạn vào phòng" onClose={onDong} phu={day ? 'Phòng đủ 8 người rồi.' : `Còn ${PHONG_TOI_DA - phong.members.length} ghế trống. Bạn bè bấm link, hoặc nhập mã này.`} san={{ g: 5, w: 560, day: 680 }}>
      {phong.pin && (
        <p className="phg-pin" role="img" aria-label={`Mã phòng ${[...phong.pin].join(' ')}`}>
          {[...phong.pin].map((so, i) => (
            <b key={i}>{so}</b>
          ))}
        </p>
      )}
      <div className={phong.pin ? 'nut doi' : 'nut'}>
        {phong.pin && <Button onClick={() => void saoChep('ma')}>{chep === 'ma' ? 'Đã chép' : 'Chép mã'}</Button>}
        {chia ? (
          <Button variant={phong.pin ? 'quiet' : 'primary'} onClick={() => void navigator.share({ text: loi, url: link }).catch(() => undefined)}>
            Gửi link
          </Button>
        ) : (
          <Button variant={phong.pin ? 'quiet' : 'primary'} onClick={() => void saoChep('link')}>
            {chep === 'link' ? 'Đã chép' : 'Chép link'}
          </Button>
        )}
      </div>
      {qr && (
        <div className="phg-qr">
          <svg viewBox={`-3 -3 ${QR_CO + 6} ${QR_CO + 6}`} shapeRendering="crispEdges" role="img" aria-label="Mã QR để vào phòng">
            <path fill="#1c2350" d={duongQr(qr)} />
          </svg>
          <p>Hoặc quét mã này để vào.</p>
        </div>
      )}
      {!mo && <ChuongCua />}
      {phong.owner && !mo && (
        <div className="nut">
          <NutHoi
            onHoi={onHoi}
            c={{
              ten: phong.pin ? 'Đổi mã và link mời' : 'Đổi link mời',
              hoi: 'Mã phòng, link và mã QR cũ sẽ không vào được nữa. Người đang trong phòng không bị ảnh hưởng.',
              dongY: 'Đổi',
              lam: async () => {
                const r = await doiLink();
                say(r === 'ok' ? 'Đã đổi mã và link mời.' : HONG_MANG);
              },
            }}
          />
        </div>
      )}
    </Hop>
  );
}

/** Bật tắt chuông cửa, nằm trong hộp Mời bạn. Bật thì nghe thử luôn. */
function ChuongCua() {
  const [bat, setBat] = useState(chuongPhong);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={bat}
      className="fcv-trow phg-chuong"
      onClick={() => {
        datChuongPhong(!bat);
        setBat(!bat);
        if (!bat) doorbell();
      }}
    >
      <Icon name="bell" />
      <span className="tx">Chuông khi có người vào</span>
      <b className="sw" aria-hidden="true" />
    </button>
  );
}
