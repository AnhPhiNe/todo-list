import { lazy, Suspense, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import { HuyHieuTen, Sao } from '../../components/hang/HuyHieu';
import { NenHang } from '../../components/hang/NenHang';
import { Icon } from '../../components/Icon';
import type { Canh } from '../../lib/canh';
import { copyText } from '../../lib/clipboard';
import { dayStats, fmtTimer, fractionLeft, graceSeconds, isInGrace, isOvertime, isPaused, isTryRun, leftSeconds, overtimeSeconds, resumeRun, startRun, suggestBreak, taskOfFocus } from '../../lib/focus';
import { HANG, conBaoNhieu, hangBat, hangCua } from '../../lib/hang';
import { CO_VU, MA_MO, PHONG_TOI_DA, banDangHoc, chuTrangThai, dangHoc, linkPhong, soNguoiHoc, type Phong } from '../../lib/phong';
import { duongQr, maQr, QR_CO } from '../../lib/qr';
import { fmtDuration } from '../../lib/time';
import { useClock } from '../../lib/useClock';
import { chotKet, completeWorkToBreak, docKet, enterOvertime, ketRaw, loadPrefs, stopRun } from '../../store/focus';
import { coVu, doiLink, moiRa, nghePhong, roiPhong, taiPhong, usePhong } from '../../store/phong';
import { coVuMo, demMo, useMo } from '../../store/phongMo';
import { useStore } from '../../store/store';
import { useFocusRun, usePhienVuaGhi } from '../../store/useFocusRun';
import { Button } from '../../ui/Button';
import { ChonViec, type Pick } from '../focus/ChonViec';
import { HopKet, type BuocKe } from '../focus/HopKet';
import { CanhPhong } from './CanhPhong';
import { Hop } from './PhongPage';

const TrangHang = lazy(() => import('../../components/hang/TrangHang'));
const LenHang = lazy(() => import('../../components/hang/LenHang'));

const PHUT = [25, 50, 90];
const TRONG: Pick = { title: '', labelId: '' };
const HONG_MANG = 'Chưa gửi được. Bạn kiểm tra mạng rồi thử lại nhé.';

const ngheMang = (fn: () => void) => {
  window.addEventListener('online', fn);
  window.addEventListener('offline', fn);
  return () => {
    window.removeEventListener('online', fn);
    window.removeEventListener('offline', fn);
  };
};
const coMang = () => navigator.onLine;

/** Bên trong phòng: dùng chung đồng hồ với trang Tập trung, nên phiên đang chạy đi theo ra vào phòng. */
export function TrongPhong({ phong, canh, mo = false }: { phong: Phong; canh: Canh; /** phòng mở: người lạ, không mời, rời trang là ra */ mo?: boolean }) {
  const navigate = useNavigate();
  const data = useStore((s) => s.data);
  const say = useStore((s) => s.say);
  const patchTask = useStore((s) => s.patchTask);
  const { today: td } = useClock();
  const { run, now, commit } = useFocusRun();
  const cuaBan = usePhong();
  const cuaMo = useMo();
  const { tai, sang } = mo ? cuaMo : cuaBan;
  const mang = useSyncExternalStore(ngheMang, coMang) && tai !== 'loi';

  const [phut, setPhut] = useState(() => (PHUT.includes(loadPrefs().work) ? loadPrefs().work : 25));
  const [pick, setPick] = useState<Pick>(TRONG);
  const [bang, setBang] = useState<'viec' | 'moi' | 'ra' | 'hang' | null>(null);
  const [xem, setXem] = useState<string | null>(null);
  const [canhHang, setCanhHang] = useState<number | null>(null);
  const [xaBan, setXaBan] = useState(false);
  const [sangBan, setSangBan] = useState({ id: '', n: 0 });

  // chỉ nghe phòng khi đang mở trang này; lỡ tín hiệu thì mỗi phút hỏi lại một lần
  useEffect(() => {
    if (mo) return; // PhongMo tự nghe
    const bo = nghePhong(phong.id);
    const id = window.setInterval(() => document.visibilityState === 'visible' && void taiPhong(), 60_000);
    return () => {
      bo();
      window.clearInterval(id);
    };
  }, [phong.id, mo]);
  // không có phiên nào chạy thì vẫn cần đồng hồ để "còn 18 phút" của bạn bè tự lùi
  const [phutNay, setPhutNay] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setPhutNay(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, []);
  const luc = Math.max(now, phutNay);

  /* phiên */
  const active = !!run && !run.ended;
  const nghi = active && run.phase === 'break';
  const cho = !!run && isInGrace(run);
  const them = !!run && isOvertime(run);
  const dung = active && isPaused(run);
  const hoc = active && !nghi && !dung && !cho;
  const left = run ? leftSeconds(run, now) : phut * 60;
  const frac = run ? 1 - fractionLeft(run, now) : 0;
  const taiBan = active && !xaBan;
  useEffect(() => {
    if (!active) setXaBan(false);
  }, [active]);

  const batDau = (m = phut, p: Pick = pick) => {
    chotKet();
    setXaBan(false);
    commit(startRun({ phase: 'work', minutes: m, title: p.title, taskId: p.taskId, labelId: p.labelId || 'canhan', work: m, brk: suggestBreak(m) }, Date.now()));
  };
  const nghiNgay = () => {
    if (run) completeWorkToBreak(run, Date.now());
  };
  const thoi = () => {
    if (!run) return;
    setPick(run.title ? { title: run.title, taskId: run.taskId, labelId: run.labelId } : TRONG);
    stopRun(run, Date.now());
    commit(null);
  };

  /* hộp hết phiên */
  const ketLuu = usePhienVuaGhi(ketRaw);
  const ket = useMemo(() => docKet(ketLuu), [ketLuu]);
  const phienKet = ket && data.focus.find((f) => f.id === ket.id);
  const viecKet = ket ? taskOfFocus(data.tasks, ket, td) : undefined;
  const hang = useMemo(() => hangCua({ focus: data.focus, settings: data.settings }), [data.focus, data.settings]);
  const coHang = hangBat(data);
  const chot = (xong: boolean, chieu = false) => {
    chotKet();
    if (xong && viecKet) {
      patchTask(viecKet.id, { status: 'done' }, 'Xong');
      setPick(TRONG);
    }
    if (chieu && coHang && hang.moi) setCanhHang(hang.b);
  };
  const m0 = run?.work ?? phut;
  const hocTiep: BuocKe = {
    chu: `Học tiếp ${m0} phút`,
    lam: (xong) => {
      const p = xong ? TRONG : run?.title ? { title: run.title, taskId: run.taskId, labelId: run.labelId } : pick;
      chot(xong);
      batDau(m0, p);
    },
  };
  const buoc: BuocKe[] = nghi
    ? [{ chu: 'Nghỉ tiếp', lam: (x) => chot(x, true) }, hocTiep]
    : run?.ended && run.phase === 'work'
      ? [{ chu: `Nghỉ ${run.brk || suggestBreak(run.work)} phút`, lam: (x) => { chot(x, true); nghiNgay(); } }, hocTiep]
      : [hocTiep, { chu: 'Về phòng', lam: (x) => chot(x, true) }];
  const thoiHoc: BuocKe | undefined = run ? { chu: 'Thôi học', lam: (x) => { chot(x, true); thoi(); } } : undefined;
  const hopKet = !!ket && !!phienKet && canhHang === null && !(active && !nghi);

  /* người trong phòng */
  const tong = phong.members.reduce((a, m) => a + m.week, 0);
  const soHoc = soNguoiHoc(phong, luc);
  const ban = banDangHoc(phong, luc);
  const motMinh = phong.members.length === 1;
  const dong = nghi
    ? ban ? `${ban} người vẫn đang học` : 'Cả phòng đang nghỉ'
    : hoc
      ? ban ? `${ban} người đang học cùng bạn` : 'Bạn là người đầu tiên thắp đèn'
      : motMinh
        ? mo ? 'Bạn là người đầu tiên lúc này' : `Mới có mình bạn, còn ${PHONG_TOI_DA - 1} chỗ trống`
        : soHoc ? `${soHoc} trong ${phong.members.length} người đang học` : 'Chưa ai học, bạn mở màn nhé';
  const nguoi = phong.members.find((m) => m.id === xem);

  // phòng mở không giữ chỗ nên ra là ra luôn, không cần hỏi lại
  const raMo = () => {
    navigate('/tap-trung');
    if (active) say('Bạn đã ra khỏi phòng. Đồng hồ vẫn chạy ở đây.');
  };
  const chuGio = them ? `+${fmtTimer(overtimeSeconds(run, now))}` : cho ? '00:00' : fmtTimer(left);

  return (
    <>
      <CanhPhong canh={canh} members={phong.members} now={luc} goc={taiBan ? 'ban' : 'phong'} hoc={hoc} qua={nghi ? 1 : active ? frac : 0} sang={sang} sangBan={sangBan} moi={motMinh && !active && !mo} onNguoi={setXem} onMoi={() => setBang('moi')} />

      <header className={'phg-dau' + (active && !taiBan && phong.name.length > 14 ? ' dai' : '')}>
        <div>
          <h1>{phong.name}</h1>
          <p aria-live="polite">{dong}</p>
        </div>
        {active && (
          <Button variant="quiet" className="nen" onClick={() => setXaBan((v) => !v)}>
            {taiBan ? 'Nhìn cả phòng' : 'Về bàn mình'}
          </Button>
        )}
        {!taiBan && (
          <>
            {!active && !mo && (
              <Button variant={motMinh ? 'primary' : 'quiet'} className={motMinh ? undefined : 'nen'} onClick={() => setBang('moi')}>
                Mời bạn
              </Button>
            )}
            <Button variant="quiet" className="nen phg-ra" onClick={() => (mo ? raMo() : setBang('ra'))}>
              <Icon name="logout" />
              Ra ngoài
            </Button>
          </>
        )}
        {!active && coHang && (
          <button type="button" className="phg-hang" aria-haspopup="dialog" onClick={() => setBang('hang')}>
            <HuyHieuTen ten={phong.members.find((m) => m.me)?.name ?? 'Bạn'} b={hang.b} />
            <span>
              Hạng {HANG[hang.b].ten} <Sao n={hang.sao} />
              <small>{conBaoNhieu(hang)}</small>
            </span>
            <Icon name="chevR" />
          </button>
        )}
      </header>

      {!mang && (
        <p className="phg-mat" role="status">
          <b>Mất mạng.</b> {active ? 'Giờ của bạn vẫn chạy, có mạng lại phòng sẽ tự cập nhật.' : 'Bạn vẫn học được, có mạng lại phòng sẽ tự cập nhật.'}
        </p>
      )}

      <section className={'phg-dk' + (active && !taiBan ? ' nho' : '')} aria-label="Phiên học của bạn">
        {active || run?.ended ? (
          <>
            <div className="phg-dong">
              <div className="phg-gio" role="timer">
                {chuGio}
              </div>
              {hoc && !them && (
                <div className="phg-vach" role="progressbar" aria-label="Đã học" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(frac * 100)}>
                  <i style={{ width: `${frac * 100}%` }} />
                </div>
              )}
              <p className="phg-viec">
                {run?.ended
                  ? run.phase === 'break' ? 'Hết giờ nghỉ, sẵn sàng thì học tiếp.' : 'Hết giờ.'
                  : nghi
                    ? 'Nhìn ra hồ cho đỡ mỏi mắt nhé.'
                    : cho
                      ? `Hết giờ, tự nghỉ sau ${graceSeconds(run!, now)} giây`
                      : dung
                        ? 'Đang tạm dừng'
                        : them
                          ? 'Đã hết giờ, đang đếm thêm'
                          : run?.title || 'Tập trung tự do'}
              </p>
            </div>
            <div className="phg-nut">
              {nghi || run?.ended ? (
                <>
                  <Button onClick={() => hocTiep.lam(false)}>{hocTiep.chu}</Button>
                  <Button variant="quiet" className="nen" onClick={thoi}>
                    Thôi học
                  </Button>
                </>
              ) : (
                <>
                  {dung && <Button onClick={() => commit(resumeRun(run!, Date.now()))}>Tiếp tục</Button>}
                  {(cho || them) && !isTryRun(run!) && <Button onClick={nghiNgay}>Nghỉ {run!.brk || suggestBreak(run!.work)} phút</Button>}
                  {cho && (
                    <Button variant="quiet" className="nen" onClick={() => enterOvertime(run!, Date.now())}>
                      Học thêm
                    </Button>
                  )}
                  {!cho && (
                    <Button variant="quiet" className="nen" onClick={thoi}>
                      Dừng
                    </Button>
                  )}
                </>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="phg-nut">
              <Button variant="quiet" className="nen phg-chon" aria-haspopup="dialog" onClick={() => setBang('viec')}>
                <span>{pick.title || 'Chọn việc'}</span>
                <Icon name="chevR" />
              </Button>
              <div className="phg-phut" role="radiogroup" aria-label="Học bao lâu">
                {PHUT.map((p) => (
                  <button key={p} type="button" role="radio" aria-checked={p === phut} onClick={() => setPhut(p)}>
                    <b>{p}</b> phút
                  </button>
                ))}
              </div>
              <Button variant={motMinh && !mo ? 'quiet' : 'primary'} className={motMinh && !mo ? 'nen' : undefined} onClick={() => batDau()}>
                Bắt đầu
              </Button>
            </div>
            {(!mo || motMinh) && <p className="phg-tuan">
              {mo ? 'Cứ học trước, ai vào sau sẽ ngồi cùng bạn.' : motMinh ? 'Bạn bè mở link mời là đèn của họ sáng lên bàn này.' : <>Tuần này cả phòng đã học <b>{fmtDuration(tong)}</b></>}
            </p>}
          </>
        )}
      </section>

      <ChonViec open={bang === 'viec'} onClose={() => setBang(null)} data={data} td={td} chon={pick} ghiChu="Chỉ mình bạn thấy việc này." onChon={(p) => { setPick(p); setBang(null); }} />
      {bang === 'moi' && <MoiBan phong={phong} onDong={() => setBang(null)} />}
      {bang === 'ra' && (
        <Hop title="Ra khỏi phòng?" onClose={() => setBang(null)}>
          <p>{active ? 'Đồng hồ vẫn chạy ở trang Tập trung. ' : ''}Phòng vẫn ở đó, bạn vào lại lúc nào cũng được.</p>
          <div className="nut">
            <Button onClick={() => navigate('/tap-trung')}>Về Tập trung</Button>
            <Button variant="quiet" onClick={() => setBang(null)}>
              Ở lại
            </Button>
          </div>
          <SangMo />
          <RoiHan phong={phong} />
        </Hop>
      )}
      {nguoi && (
        <Hop title={nguoi.me ? `${nguoi.name} (bạn)` : nguoi.name} onClose={() => setXem(null)}>
          <NenHang b={nguoi.rank ?? 0} />
          <HuyHieuTen ten={nguoi.name} b={nguoi.rank} lon />
          <p className="ten" aria-hidden="true">{nguoi.name}</p>
          {nguoi.rank !== null && (
            <p className="hangm">
              Hạng {HANG[nguoi.rank].ten} <Sao n={nguoi.stars ?? 1} />
            </p>
          )}
          {mo ? (
            nguoi.me && <p className="kin">Tên app đặt cho bạn, không ai thấy tên thật.</p>
          ) : (
          <dl>
            <div>
              <dt>Hôm nay</dt>
              <dd>{fmtDuration(nguoi.today)}</dd>
            </div>
            <div>
              <dt>Tuần này</dt>
              <dd>{fmtDuration(nguoi.week)}</dd>
            </div>
          </dl>
          )}
          {(!nguoi.me || dangHoc(nguoi, luc)) && <p className="phg-tt">{dangHoc(nguoi, luc) ? `Đang học, ${chuTrangThai(nguoi, luc).replace('đang ', '')}` : chuTrangThai(nguoi, luc) === 'đang nghỉ' ? 'Đang nghỉ' : 'Chưa học lúc này'}</p>}
          {!nguoi.me && dangHoc(nguoi, luc) && (
            <CoVu
              ten={nguoi.name}
              da={nguoi.cheered}
              gui={async (i) => {
                const r = await (mo ? coVuMo : coVu)(nguoi.id, i + 1);
                if (r === 'gone') {
                  setXem(null);
                  return say(`${nguoi.name} vừa ra khỏi phòng.`);
                }
                if (r !== 'ok') return say(r === 'not_studying' ? `${nguoi.name} vừa học xong rồi.` : HONG_MANG);
                setXem(null);
                setSangBan((s) => ({ id: nguoi.id, n: s.n + 1 }));
                say(`Đã gửi “${CO_VU[i]}” tới ${nguoi.name}.`);
              }}
            />
          )}
          {!nguoi.me && phong.owner && <MoiRa ten={nguoi.name} lam={async () => {
            const r = await moiRa(nguoi.id);
            if (r === 'loi') return say(HONG_MANG);
            setXem(null);
            say(`Đã mời ${nguoi.name} ra. Link mời cũ không dùng được nữa.`);
          }} />}
        </Hop>
      )}

      {hopKet && (
        <HopKet
          key={ket.id}
          ket={ket}
          phien={phienKet}
          data={data}
          viec={viecKet?.title}
          tomTat={`Hôm nay bạn đã học ${fmtDuration(dayStats(data.focus, td).total)}`}
          coVu={mo ? phong.soCoVu : phong.cheers}
          dangNghi={nghi ? fmtTimer(left) : undefined}
          buoc={buoc}
          phu={thoiHoc}
          onXemHang={(b, xong) => { chot(xong); setCanhHang(b); }}
          onDong={() => chot(false)}
        />
      )}
      <Suspense fallback={null}>
        {canhHang !== null && <LenHang b={canhHang} onXong={() => setCanhHang(null)} />}
        {bang === 'hang' && <TrangHang onDong={() => setBang(null)} />}
      </Suspense>
    </>
  );
}

function CoVu({ ten, da, gui }: { ten: string; da: boolean; gui: (i: number) => Promise<void> }) {
  const [dang, setDang] = useState(false);
  if (da) return <p className="phg-ke">Bạn đã cổ vũ {ten} rồi.</p>;
  return (
    <div className="phg-ke">
      <p>Cổ vũ {ten}</p>
      <div className="covu3">
        {CO_VU.map((c, i) => (
          <Button key={c} variant="quiet" disabled={dang} onClick={() => { setDang(true); void gui(i).finally(() => setDang(false)); }}>
            {c}
          </Button>
        ))}
      </div>
    </div>
  );
}

/** Việc khó lấy lại: bấm lần đầu hỏi lại ngay tại chỗ. */
function HoiLai({ chu, hoi, dongY, lam }: { chu: string; hoi: string; dongY: string; lam: () => Promise<void> }) {
  const [mo, setMo] = useState(false);
  const [dang, setDang] = useState(false);
  if (!mo)
    return (
      <div className="chu">
        <Button variant="text" onClick={() => setMo(true)}>
          {chu}
        </Button>
      </div>
    );
  return (
    <div className="phg-ke">
      <p>{hoi}</p>
      <div className="nut">
        <Button variant="quiet" disabled={dang} onClick={() => { setDang(true); void lam().finally(() => setDang(false)); }}>
          {dongY}
        </Button>
        <Button variant="text" onClick={() => setMo(false)}>
          Thôi
        </Button>
      </div>
    </div>
  );
}
const MoiRa = ({ ten, lam }: { ten: string; lam: () => Promise<void> }) => <HoiLai chu={`Mời ${ten} ra khỏi phòng`} hoi={`${ten} sẽ rời phòng, và link mời đổi sang link mới.`} dongY="Mời ra" lam={lam} />;

/** Ra khỏi phòng bạn bè để ngồi phòng mở một lúc; chỗ trong phòng bạn bè vẫn giữ. */
function SangMo() {
  const navigate = useNavigate();
  const [co, setCo] = useState(false);
  useEffect(() => {
    let bo = false;
    void demMo().then((n) => !bo && setCo(n !== null));
    return () => {
      bo = true;
    };
  }, []);
  return co ? (
    <div className="chu">
      <Button variant="text" onClick={() => navigate(`/phong/${MA_MO}`)}>
        Sang học cùng mọi người
      </Button>
    </div>
  ) : null;
}

function RoiHan({ phong }: { phong: Phong }) {
  const navigate = useNavigate();
  const say = useStore((s) => s.say);
  const ke = phong.owner ? phong.members.find((m) => !m.me) : undefined;
  return (
    <HoiLai
      chu="Rời hẳn phòng"
      hoi={phong.members.length === 1 ? 'Phòng chỉ có mình bạn nên sẽ đóng luôn.' : `Muốn vào lại thì cần link mời.${ke ? ` ${ke.name} sẽ làm chủ phòng.` : ''}`}
      dongY="Rời hẳn"
      lam={async () => {
        const ten = phong.name;
        if ((await roiPhong()) !== 'ok') return say(HONG_MANG);
        navigate('/tap-trung');
        say(`Bạn đã rời phòng “${ten}”.`);
      }}
    />
  );
}

function MoiBan({ phong, onDong }: { phong: Phong; onDong: () => void }) {
  const say = useStore((s) => s.say);
  const link = linkPhong(phong.code);
  const [chep, setChep] = useState(false);
  const qr = useMemo(() => maQr(link), [link]);
  const loi = `Vào phòng “${phong.name}” học cùng mình nhé`;
  const chia = typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const day = phong.members.length >= PHONG_TOI_DA;
  const saoChep = async () => {
    const ok = await copyText(link);
    setChep(ok);
    if (!ok) say('Chưa chép được. Bạn nhấn giữ link để chép nhé.');
  };
  return (
    <Hop title="Mời bạn vào phòng" onClose={onDong}>
      <p>{day ? 'Phòng đang đủ 8 người. Khi có người rời đi thì link này mới vào được.' : `Ai mở link hoặc quét mã là vào được. Còn ${PHONG_TOI_DA - phong.members.length} chỗ.`}</p>
      <div className="phg-link">
        <span>{link.replace(/^https?:\/\//, '')}</span>
        {chia ? (
          <Button variant="text" onClick={() => void saoChep()}>
            {chep ? 'Đã chép' : 'Chép'}
          </Button>
        ) : (
          <Button onClick={() => void saoChep()}>{chep ? 'Đã chép' : 'Chép link'}</Button>
        )}
      </div>
      {chia && (
        <div className="nut">
          <Button onClick={() => void navigator.share({ text: loi, url: link }).catch(() => undefined)}>Gửi link cho bạn</Button>
        </div>
      )}
      {qr && (
        <div className="phg-qr">
          <svg viewBox={`-3 -3 ${QR_CO + 6} ${QR_CO + 6}`} shapeRendering="crispEdges" role="img" aria-label="Mã QR để vào phòng">
            <path fill="#1c2350" d={duongQr(qr)} />
          </svg>
          <p>
            <b>Ngồi cạnh nhau?</b> Mở camera điện thoại, quét mã này là vào phòng.
          </p>
        </div>
      )}
      {phong.owner && (
        <HoiLai
          chu="Đổi link mời"
          hoi="Link và mã QR cũ sẽ không vào được nữa. Người đang trong phòng không bị ảnh hưởng."
          dongY="Đổi link"
          lam={async () => {
            const r = await doiLink();
            setChep(false);
            say(r === 'ok' ? 'Đã đổi link mời.' : HONG_MANG);
          }}
        />
      )}
    </Hop>
  );
}
