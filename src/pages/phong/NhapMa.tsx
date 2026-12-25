import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { laPin } from '../../lib/phong';
import { timMa } from '../../store/phong';
import { Button } from '../../ui/Button';
import { LOI_MANG } from './bieuMau';

const LOI_MA: Record<string, string> = {
  broken: 'Không có phòng nào dùng mã này. Bạn xem lại 6 số nhé.',
  wait: 'Bạn nhập sai nhiều lần rồi. Đợi 10 phút rồi thử lại, hoặc mở link mời nhé.',
  chuaMo: 'Chưa nhập mã được lúc này. Bạn mở link mời nhé.',
};
/** Gõ mã 6 số để vào phòng; đủ 6 số là tự tìm, dán cả "482 915" cũng được. */
export function NhapMa({ focus }: { focus?: boolean }) {
  const navigate = useNavigate();
  const [ma, setMa] = useState('');
  const [dang, setDang] = useState(false);
  const [loi, setLoi] = useState('');
  const tim = async (pin: string) => {
    if (dang) return;
    if (!laPin(pin)) return setLoi('Mã phòng có đủ 6 số.');
    setDang(true);
    const r = await timMa(pin);
    setDang(false);
    if (r.status === 'ok') navigate(`/phong/${r.code}`);
    else setLoi(LOI_MA[r.status] ?? LOI_MANG);
  };
  return (
    <form
      className="phg-ma"
      onSubmit={(e) => {
        e.preventDefault();
        void tim(ma);
      }}
    >
      <label htmlFor="phg-ma">Có mã phòng của bạn bè?</label>
      <div>
        <input
          id="phg-ma"
          value={ma}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, '').slice(0, 6);
            setMa(v);
            setLoi('');
            if (v.length === 6 && v !== ma) void tim(v);
          }}
          inputMode="numeric"
          autoComplete="off"
          placeholder="Nhập 6 số"
          autoFocus={focus}
          aria-invalid={!!loi}
          aria-describedby={loi ? 'phg-ma-loi' : undefined}
        />
        <Button type="submit" variant="quiet" disabled={dang}>
          {dang ? 'Đang tìm…' : 'Vào phòng'}
        </Button>
      </div>
      {loi && <p role="alert" id="phg-ma-loi" className="loi">{loi}</p>}
    </form>
  );
}
