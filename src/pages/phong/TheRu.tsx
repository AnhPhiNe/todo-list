import { useEffect, useState } from 'react';
import type { NhanVat } from '../../lib/nhanVat';
import { keTen, tenGon, type ThanhVien } from '../../lib/phong';
import { Button } from '../../ui/Button';
import { MatNhanVat } from './AnhNhanVat';

/** Đồng hồ nhanh, chỉ chạy khi thẻ rủ đang mở. */
function useNhip(ms = 250): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return now;
}

/** Giờ bắt đầu đổi (máy chủ báo giờ chính thức) thì tính lại chỗ đứng của thanh, kẻo thanh chạy lại từ đầu. */
function ThanhDem({ luc }: { luc: number }) {
  const [tre] = useState(() => Math.min(0, luc - Date.now() - 12000));
  return <i className="dem" style={{ animationDelay: `${tre.toFixed()}ms` }} />;
}

/** Mình đang rủ, hoặc đã bấm vào cùng: đếm lùi và xem ai vào. */
export function TheDem({ cuaToi, ten, phut, luc, khach, dang, onThoi, onChay }: { cuaToi: boolean; /** người rủ */ ten: string; phut: number; luc: number; khach: { m: ThanhVien; co: boolean }[]; /** đang gửi lệnh thôi rủ */ dang: boolean; onThoi: () => void; onChay: () => void }) {
  const now = useNhip();
  const con = Math.max(0, luc - now);
  return (
    <div className="phg-ru ngang">
      <div>
        <h2>{cuaToi ? `Rủ cả phòng học ${phut} phút` : `Học ${phut} phút cùng ${ten}`}</h2>
        <p role="timer">{con ? <>Bắt đầu sau <b>{Math.ceil(con / 1000)}</b> giây</> : 'Bắt đầu nào'}</p>
      </div>
      {khach.length ? (
        <div className="khach">
          {khach.map(({ m, co }) => (
            <div key={m.id} className={co ? 'co' : undefined}>
              <MatNhanVat nv={m.nv} />
              <span>{m.me ? 'Bạn' : tenGon(m.name, khach.map((k) => k.m.name))}</span>
            </div>
          ))}
        </div>
      ) : (
        <p>Các bạn đang học dở, lát nữa rủ lại nhé.</p>
      )}
      <div className="phg-vach" aria-hidden="true">
        {/* một chuyển động duy nhất do trình duyệt tự chạy, không vẽ lại cả thẻ mỗi nhịp */}
        <ThanhDem key={luc} luc={luc} />
      </div>
      <div className="nuts">
        {cuaToi ? (
          <>
            <Button variant="quiet" disabled={dang} onClick={onThoi}>
              Thôi
            </Button>
            <Button disabled={dang} onClick={onChay}>Bắt đầu luôn</Button>
          </>
        ) : (
          <Button variant="quiet" onClick={onThoi}>
            Thôi, không vào
          </Button>
        )}
      </div>
    </div>
  );
}

/** Lời mời tới mình: bạn rủ, hoặc tới giờ hẹn của phòng. */
export function TheMoi({ tieu, phu, nut, nv, onSau, onVao }: { tieu: string; phu: string; nut: string; nv: NhanVat; onSau: () => void; onVao: () => Promise<void> | void }) {
  const [dang, setDang] = useState(false);
  return (
    <div className="phg-ru" role="region" aria-label="Lời mời học chung" aria-live="polite">
      <div className="hai">
        <MatNhanVat nv={nv} co={72} />
        <div>
          <h2>{tieu}</h2>
          <p>{phu}</p>
        </div>
      </div>
      <div className="nuts">
        <Button variant="quiet" onClick={onSau}>
          Để sau
        </Button>
        <Button disabled={dang} onClick={() => { setDang(true); void Promise.resolve(onVao()).finally(() => setDang(false)); }}>
          {nut}
        </Button>
      </div>
    </div>
  );
}

/** "Học cùng Minh Anh và 2 người nữa", kèm mặt của tối đa ba người. */
export function CungAi({ ds, dau, rong, viec }: { ds: ThanhVien[]; dau: string; rong: string; viec?: string }) {
  return (
    <div className="phg-cung">
      {ds.length > 0 && (
        <span className="chum">
          {ds.slice(0, 3).map((m) => (
            <MatNhanVat key={m.id} nv={m.nv} co={36} />
          ))}
        </span>
      )}
      <p>
        {ds.length ? `${dau} ${keTen(ds.map((m) => m.name))}` : rong}
        {viec && <b>{viec}</b>}
      </p>
    </div>
  );
}
