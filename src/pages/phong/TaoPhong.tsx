import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { CHU_DE, MA_MO, TEN_PHONG_MAX } from '../../lib/phong';
import { taoPhong } from '../../store/phong';
import { moPhong } from '../../store/phongMo';
import { Button } from '../../ui/Button';
import { OTen, useGui, useTenToi } from './bieuMau';
import { Hop } from './Hop';
import { NhapMa } from './NhapMa';

/** Tạo phòng bạn bè, hoặc phòng ai cũng vào được theo chủ đề có sẵn (không tự đặt tên, nên không cần lọc lời lẽ). */
export function TaoPhong({ onVe, coChuDe = false, phongBan }: { onVe: () => void; /** máy chủ đã có phòng theo chủ đề */ coChuDe?: boolean; /** đang ở phòng bạn bè này nên chỉ mở được phòng theo chủ đề */ phongBan?: string }) {
  const navigate = useNavigate();
  const [ai, setAi] = useState<'ban' | 'mo'>(phongBan && coChuDe ? 'mo' : 'ban');
  const [chuDe, setChuDe] = useState(1);
  const [phong, setPhong] = useState('');
  const [ten, setTen] = useTenToi();
  const { dang, loi, chay } = useGui(async () => {
    if (ai === 'ban') {
      const r = await taoPhong(phong, ten);
      if (r === 'ok') navigate('/phong');
      return r;
    }
    const id = await moPhong(chuDe);
    if (id) navigate(`/phong/${MA_MO}?p=${id}`);
    return id ? 'ok' : 'loi';
  });
  if (phongBan && !coChuDe)
    return (
      <Hop title="Tạo phòng" onClose={onVe}>
        <p>Bạn đang ở phòng “{phongBan}”. Mỗi người ở một phòng bạn bè, nên muốn tạo phòng mới thì rời phòng đó trước.</p>
        <div className="nut">
          <Button onClick={() => navigate('/phong')}>Về phòng “{phongBan}”</Button>
        </div>
      </Hop>
    );
  const gui = (e: FormEvent) => {
    e.preventDefault();
    if (ai === 'mo' || (phong.trim() && ten.trim())) void chay();
  };
  return (
    <Hop title="Tạo phòng" onClose={onVe}>
      <form className="phg-form" onSubmit={gui}>
        {coChuDe && !phongBan && (
          <div className="nhom" role="group" aria-label="Ai vào được?">
            <b>Ai vào được?</b>
            <div className="phg-ai">
              <button type="button" aria-pressed={ai === 'ban'} onClick={() => setAi('ban')}>
                <b>Bạn bè có mã</b>
                <span>Phòng không hiện trong danh sách.</span>
              </button>
              <button type="button" aria-pressed={ai === 'mo'} onClick={() => setAi('mo')}>
                <b>Ai cũng vào được</b>
                <span>Phòng hiện trong danh sách khi có người học.</span>
              </button>
            </div>
          </div>
        )}
        {ai === 'ban' ? (
          <>
            {!coChuDe && <p>Rủ tối đa 7 người bạn vào học cùng. Chỉ ai có mã phòng hoặc link mời mới vào được.</p>}
            <label>
              Tên phòng
              <input value={phong} onChange={(e) => setPhong(e.target.value)} maxLength={TEN_PHONG_MAX} required placeholder="Ví dụ: Ôn thi cuối kỳ" autoComplete="off" autoFocus={!coChuDe} />
            </label>
            <OTen ten={ten} onTen={setTen} />
            <small>Bạn bè chỉ thấy tên này, ảnh Google, hạng và số phút bạn học.</small>
          </>
        ) : (
          <>
            {phongBan && <p>Ai cũng vào được phòng này. Chỗ của bạn ở phòng “{phongBan}” vẫn giữ nguyên.</p>}
            <div className="nhom" role="group" aria-label="Cùng học gì?">
              <b>Cùng học gì?</b>
              <div className="chon" style={{ ['--c' as string]: 3 }}>
                {CHU_DE.map((t, i) => (
                  <button key={t} type="button" aria-pressed={chuDe === i + 1} onClick={() => setChuDe(i + 1)}>
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <small>Mọi người thấy biệt danh app đặt và nhân vật của bạn, không thấy tên thật hay ảnh Google.</small>
          </>
        )}
        {loi && <p role="alert" className="loi">{loi}</p>}
        <div className="nut doi chan">
          <Button variant="quiet" onClick={onVe}>
            Để sau
          </Button>
          <Button type="submit" disabled={dang}>
            {dang ? 'Đang tạo…' : 'Tạo phòng'}
          </Button>
        </div>
      </form>
      {!coChuDe && !phongBan && <NhapMa />}
    </Hop>
  );
}
