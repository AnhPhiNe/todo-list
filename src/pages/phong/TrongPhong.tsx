import { lazy, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import { HuyHieuTen, Sao } from '../../components/hang/HuyHieu';
import { NenHang } from '../../components/hang/NenHang';
import { Icon } from '../../components/Icon';
import type { Canh } from '../../lib/canh';
import { copyText } from '../../lib/clipboard';
import { dayStats, fmtTimer, fractionLeft, graceSeconds, isInGrace, isOvertime, isPaused, isTryRun, leftSeconds, overtimeSeconds, resumeRun, startRun, suggestBreak } from '../../lib/focus';
import { HANG, conBaoNhieu, hangBat, hangCua } from '../../lib/hang';
import { CO_VU, MA_MO, chuPin, PHONG_TOI_DA, banDangHoc, chuTrangThai, dangHoc, keTen, linkPhong, soNguoiHoc, type Phong } from '../../lib/phong';
import { duongQr, maQr, QR_CO } from '../../lib/qr';
import { fmtDuration } from '../../lib/time';
import { useClock } from '../../lib/useClock';
import { chotKet, completeWorkToBreak, docKet, enterOvertime, ketRaw, loadPrefs, stopRun } from '../../store/focus';
import { chuongPhong, coVu, datChuongPhong, doiLink, moiRa, nghePhong, roiPhong, taiPhong, usePhong } from '../../store/phong';
import { coVuMo, demMo, useMo } from '../../store/phongMo';
import { useStore } from '../../store/store';
import { useFocusRun, usePhienVuaGhi } from '../../store/useFocusRun';
import { Button } from '../../ui/Button';
import { doorbell } from '../focus/audio';
import { ChonViec, type Pick } from '../focus/ChonViec';
import { HopKet, type BuocKe } from '../focus/HopKet';
import { CanhPhong } from './CanhPhong';
import { tanRa, useTruot } from '../../ui/truot';
import { useLang, useToan } from '../../ui/toanManHinh';
import { Hop, NhapMa } from './PhongPage';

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
  const { today: td } = useClock();
  const { run, now, commit } = useFocusRun();
  const cuaBan = usePhong();
  const cuaMo = useMo();
  const { tai, sang } = mo ? cuaMo : cuaBan;
  const vua = cuaBan.vua;
  const vuaCu = useRef(vua);
  // bạn vừa vào phòng: chuông cửa nhỏ và một dòng báo. Phòng mở người lạ ra vào liên tục nên không báo.
  useEffect(() => {
    if (mo || vua === vuaCu.current) return;
    vuaCu.current = vua;
    if (!vua) return;
    say(`${keTen(vua.ten)} vừa vào phòng.`);
    if (chuongPhong()) {
      doorbell();
      navigator.vibrate?.(60);
    }
  }, [vua, mo, say]);
  const mang = useSyncExternalStore(ngheMang, coMang) && tai !== 'loi';

  const [phut, setPhut] = useState(() => (PHUT.includes(loadPrefs().work) ? loadPrefs().work : 25));
  const [pick, setPick] = useState<Pick>(TRONG);
  const [bang, setBang] = useState<'viec' | 'moi' | 'ra' | 'hang' | 'ma' | null>(null);
  const [xem, setXem] = useState<string | null>(null);
  const [hoi, setHoi] = useState<CauHoi | null>(null);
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

  /* ngồi bàn mình thì xem toàn màn hình được; để yên một lúc thì chỉ còn đồng hồ và cảnh */
  const [toan, datToan] = useToan();
  const lang = useLang(toan && hoc && !them && !bang && !xem);
  useEffect(() => {
    if (toan && !taiBan) datToan(false);
  }, [toan, taiBan, datToan]);
  useEffect(() => {
    document.body.classList.toggle('phg-lang', lang);
    return () => document.body.classList.remove('phg-lang');
  }, [lang]);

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
  const hang = useMemo(() => hangCua({ focus: data.focus, settings: data.settings }), [data.focus, data.settings]);
  const coHang = hangBat(data);
  const chot = (chieu = false) => {
    chotKet();
    if (chieu && coHang && hang.moi) setCanhHang(hang.b);
  };
  const m0 = run?.work ?? phut;
  const hocTiep: BuocKe = {
    chu: `Học tiếp ${m0} phút`,
    lam: () => {
      const p = run?.title ? { title: run.title, taskId: run.taskId, labelId: run.labelId } : pick;
      chot();
      batDau(m0, p);
    },
  };
  const buoc: BuocKe[] = nghi
    ? [{ chu: 'Nghỉ tiếp', lam: () => chot(true) }, hocTiep]
    : run?.ended && run.phase === 'work'
      ? [{ chu: `Nghỉ ${run.brk || suggestBreak(run.work)} phút`, lam: () => { chot(true); nghiNgay(); } }, hocTiep]
      : [hocTiep, { chu: 'Về phòng', lam: () => chot(true) }];
  const thoiHoc: BuocKe | undefined = run ? { chu: 'Thôi học', lam: () => { chot(true); thoi(); } } : undefined;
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
        ? mo ? 'Bạn là người đầu tiên lúc này' : `Còn ${PHONG_TOI_DA - 1} chỗ trống`
        : soHoc ? `${soHoc} trong ${phong.members.length} người đang học` : 'Chưa ai học, bạn mở màn nhé';
  const nguoi = phong.members.find((m) => m.id === xem);
  const toi = phong.members.find((m) => m.me);

  // phòng mở không giữ chỗ nên ra là ra luôn, không cần hỏi lại
  const roi = () => tanRa(document.querySelector('.phg'), () => navigate('/tap-trung'));
  const raMo = () => {
    roi();
    if (active) say('Bạn đã ra khỏi phòng. Đồng hồ vẫn chạy ở đây.');
  };
  const dk = useRef<HTMLElement>(null);
  useTruot(dk, active || run?.ended ? (nghi ? 'nghi' : run?.ended ? 'het' : cho || them ? 'qua' : dung ? 'dung' : 'hoc') : 'cho');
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
            {/* một mình thì nút Mời bạn nằm ngay ghế trống trên bàn */}
            {!active && !mo && !motMinh && (
              <Button variant="quiet" className="nen phg-moib" onClick={() => setBang('moi')}>
                <Icon name="moi" />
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
            <HuyHieuTen ten={toi?.name ?? 'Bạn'} b={hang.b} anh={toi?.photo} />
            <span>
              <b>
                Hạng {HANG[hang.b].ten} <Sao n={hang.sao} />
              </b>
              <i>
                <i style={{ width: `${hang.toiHang ? ((hang.f * 3) % 1) * 100 : 100}%` }} />
              </i>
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

      <section ref={dk} className={'phg-dk' + (active && !taiBan ? ' nho' : '')} aria-label="Phiên học của bạn">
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
                  <Button onClick={() => hocTiep.lam()}>{hocTiep.chu}</Button>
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
                  {hoc && !them && taiBan && (
                    <Button variant="quiet" className="nen phg-toan" onClick={() => datToan(!toan)}>
                      <Icon name={toan ? 'shrink' : 'expand'} />
                      {toan ? 'Thu nhỏ' : 'Toàn màn hình'}
                    </Button>
                  )}
                </>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="phg-thanh">
              <button type="button" className="phg-chon" aria-haspopup="dialog" onClick={() => setBang('viec')}>
                <span>
                  <small>Việc sẽ học</small>
                  <b>{pick.title || 'Chọn việc'}</b>
                </span>
                <Icon name="chevR" />
              </button>
              <div className="phg-phut" role="radiogroup" aria-label="Học bao lâu">
                {PHUT.map((p) => (
                  <button key={p} type="button" role="radio" aria-checked={p === phut} onClick={() => setPhut(p)}>
                    <b>{p}</b> phút
                  </button>
                ))}
              </div>
              <Button onClick={() => batDau()}>
                <Icon name="play" />
                Bắt đầu
              </Button>
            </div>
            {mo === motMinh && <p className="phg-tuan">
              {mo ? 'Cứ học trước, ai vào sau sẽ ngồi cùng bạn.' : <>Tuần này cả phòng đã học <b>{fmtDuration(tong)}</b></>}
            </p>}
          </>
        )}
      </section>

      <ChonViec open={bang === 'viec'} onClose={() => setBang(null)} data={data} td={td} chon={pick} ghiChu="Chỉ mình bạn thấy việc này." onChon={(p) => { setPick(p); setBang(null); }} />
      {hoi && <HoiLai c={hoi} onThoi={() => setHoi(null)} />}
      {!hoi && bang === 'moi' && <MoiBan phong={phong} onHoi={setHoi} onDong={() => setBang(null)} />}
      {!hoi && bang === 'ra' && (
        <Hop title="Ra khỏi phòng?" onClose={() => setBang(null)}>
          <p>{active ? 'Đồng hồ vẫn chạy ở trang Tập trung. ' : ''}Phòng vẫn ở đó, bạn vào lại lúc nào cũng được.</p>
          <div className="nut">
            <Button onClick={roi}>Về Tập trung</Button>
          </div>
          <SangMo onMa={() => setBang('ma')} coMa={!!phong.pin} />
          <RoiHan phong={phong} onHoi={setHoi} />
        </Hop>
      )}
      {!hoi && bang === 'ma' && (
        <Hop title="Vào phòng khác" onClose={() => setBang(null)}>
          <NhapMa focus />
        </Hop>
      )}
      {!hoi && nguoi && (
        <Hop title={nguoi.me ? `${nguoi.name} (bạn)` : nguoi.name} onClose={() => setXem(null)}>
          <NenHang b={nguoi.rank ?? 0} />
          <HuyHieuTen ten={nguoi.name} b={nguoi.rank} anh={nguoi.photo} lon />
          <p className="ten" aria-hidden="true">{nguoi.name}</p>
          {nguoi.rank !== null && (
            <p className="hangm">
              Hạng {HANG[nguoi.rank].ten} <Sao n={nguoi.stars ?? 1} />
            </p>
          )}
          {mo ? (
            nguoi.me && <p className="kin">Mọi người thấy ảnh và tên app đặt này, không thấy tên thật.</p>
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
          {!nguoi.me && phong.owner && <NutHoi onHoi={setHoi} c={{ ten: `Mời ${nguoi.name} ra khỏi phòng`, hoi: `${nguoi.name} sẽ rời phòng, mã phòng và link mời cũ sẽ đổi.`, dongY: 'Mời ra', lam: async () => {
            const r = await moiRa(nguoi.id);
            if (r === 'loi') return say(HONG_MANG);
            setXem(null);
            say(`Đã mời ${nguoi.name} ra. Mã và link cũ không dùng được nữa.`);
          } }} />}
        </Hop>
      )}

      {hopKet && (
        <HopKet
          key={ket.id}
          ket={ket}
          phien={phienKet}
          data={data}
          tomTat={`Hôm nay bạn đã học ${fmtDuration(dayStats(data.focus, td).total)}`}
          coVu={mo ? phong.soCoVu : phong.cheers}
          dangNghi={nghi ? fmtTimer(left) : undefined}
          buoc={buoc}
          phu={thoiHoc}
          onXemHang={(b) => { chot(); setCanhHang(b); }}
          onDong={() => chot()}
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

interface CauHoi {
  ten: string;
  hoi: string;
  dongY: string;
  lam: () => Promise<void>;
}
/** Việc khó lấy lại: hộp đang mở nhường chỗ cho đúng một câu hỏi, "Thôi" thì về lại hộp cũ. */
function HoiLai({ c, onThoi }: { c: CauHoi; onThoi: () => void }) {
  const [dang, setDang] = useState(false);
  return (
    <Hop title={`${c.ten}?`} onClose={onThoi}>
      <p>{c.hoi}</p>
      <div className="nut hoi">
        <Button variant="quiet" disabled={dang} onClick={() => { setDang(true); void c.lam().finally(onThoi); }}>
          {c.dongY}
        </Button>
        <Button onClick={onThoi}>Thôi</Button>
      </div>
    </Hop>
  );
}
const NutHoi = ({ c, onHoi }: { c: CauHoi; onHoi: (c: CauHoi) => void }) => (
  <div className="chu nguy">
    <Button variant="text" onClick={() => onHoi(c)}>
      {c.ten}
    </Button>
  </div>
);

/** Ra khỏi phòng bạn bè để ngồi phòng mở một lúc; chỗ trong phòng bạn bè vẫn giữ. */
function SangMo({ coMa, onMa }: { coMa: boolean; onMa: () => void }) {
  const navigate = useNavigate();
  const [co, setCo] = useState(false);
  useEffect(() => {
    let bo = false;
    void demMo().then((n) => !bo && setCo(n !== null));
    return () => {
      bo = true;
    };
  }, []);
  return co || coMa ? (
    <div className="chu">
      {coMa && (
        <Button variant="text" onClick={onMa}>
          Nhập mã phòng khác
        </Button>
      )}
      {co && (
        <Button variant="text" onClick={() => navigate(`/phong/${MA_MO}`)}>
          Sang học cùng mọi người
        </Button>
      )}
    </div>
  ) : null;
}

function RoiHan({ phong, onHoi }: { phong: Phong; onHoi: (c: CauHoi) => void }) {
  const navigate = useNavigate();
  const say = useStore((s) => s.say);
  const ke = phong.owner ? phong.members.find((m) => !m.me) : undefined;
  return (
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
  );
}

function MoiBan({ phong, onDong, onHoi }: { phong: Phong; onDong: () => void; onHoi: (c: CauHoi) => void }) {
  const say = useStore((s) => s.say);
  const link = linkPhong(phong.code);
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
    <Hop title="Mời bạn vào phòng" onClose={onDong}>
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
          <p>{day ? 'Phòng đủ 8 người rồi' : `Hoặc quét để vào. Còn ${PHONG_TOI_DA - phong.members.length} chỗ.`}</p>
        </div>
      )}
      <ChuongCua />
      {phong.owner && (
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
