import { lazy, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../../components/Icon';
import type { Canh } from '../../lib/canh';
import { dayStats, fmtTimer, fractionLeft, graceSeconds, isInGrace, isOvertime, isPaused, isTryRun, leftSeconds, overtimeSeconds, pauseRun, resumeRun, startRun, suggestBreak } from '../../lib/focus';
import { PHIEN_TOI_THIEU, hangBat, hangCua } from '../../lib/hang';
import { chuNgayHen, henVuaToi } from '../../lib/henPhong';
import { CO_VU, MA_CHON, PHONG_TOI_DA, PHUT_PHONG, chuPin, chuTrangThai, dangHoc, keTen, soNguoiHoc, type Phong } from '../../lib/phong';
import { useGiuSang } from '../../lib/nhacKin';
import { fmtDuration } from '../../lib/time';
import { useClock } from '../../lib/useClock';
import { chotKet, completeWorkToBreak, docKet, enterOvertime, ketRaw, loadPrefs, stopRun } from '../../store/focus';
import { chuongPhong, coVu, datHen, doiDo, ketRu, moiRa, nghePhong, nhanVatToi, ruCaPhong, taiPhong, useDo, usePhong, vaoCung } from '../../store/phong';
import { coVuMo, moiRaMo, useMo } from '../../store/phongMo';
import { workspaceKey } from '../../store/workspace';
import { useStore } from '../../store/store';
import { useFocusRun, usePhienVuaGhi } from '../../store/useFocusRun';
import { Button } from '../../ui/Button';
import { doorbell } from '../focus/audio';
import { ChonViec, type Pick } from '../focus/ChonViec';
import { HopKet, type BuocKe } from '../focus/HopKet';
import { KetPhienBan } from './KetPhienBan';
import { boCuc, choNgoi } from './boCuc';
import { CanhHoc } from './CanhHoc';
import type { Bay } from './CanhPhong';
import { useCuDong } from './cuDong';
import { HoiLai, type CauHoi } from './hoiLai';
import { Hop } from './Hop';
import { HopDo } from './HopDo';
import { HopHen } from './HopHen';
import { HopMoi } from './HopMoi';
import { HopNguoi } from './HopNguoi';
import { HopRa } from './HopRa';
import { CungAi, TheDem, TheMoi } from './TheRu';
import { useTruot } from '../../ui/truot';
import { coToan, useLang, useToan } from '../../ui/toanManHinh';
import { NhapMa } from './NhapMa';
import { quaToi, raNgoai } from './moCua';
import { sonCua, useCoBa } from './thuvien/kho';

const TrangHang = lazy(() => import('../../components/hang/TrangHang'));
const LenHang = lazy(() => import('../../components/hang/LenHang'));

const PHUT: readonly number[] = PHUT_PHONG;
const TRONG: Pick = { title: '', labelId: '' };
/** Vào cùng được tới 2 phút sau khi nhóm bắt đầu; thêm một phút cho mạng chậm. */
const VAO_MUON_MS = 3 * 60_000;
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

/** Lời rủ hoặc giờ hẹn đã xử lý xong (đã học, hoặc bấm Để sau): tải lại trang cũng không hỏi lại. */
const RU_KEY = 'nhip-phong-ru';
const docXong = () => localStorage.getItem(workspaceKey(RU_KEY)) ?? '';

/** Bên trong phòng: dùng chung đồng hồ với trang Tập trung, nên phiên đang chạy đi theo ra vào phòng. */
export function TrongPhong({ phong, canh, mo = false }: { phong: Phong; canh: Canh; /** phòng mở: người lạ, không mời, rời trang là ra */ mo?: boolean }) {
  const navigate = useNavigate();
  const ba = useCoBa(true);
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
  const [bang, setBang] = useState<'viec' | 'moi' | 'ra' | 'hang' | 'ma' | 'do' | 'hen' | null>(null);
  const [xem, setXem] = useState<string | null>(null);
  const [hoi, setHoi] = useState<CauHoi | null>(null);
  const [canhHang, setCanhHang] = useState<number | null>(null);
  const [veBan, setVeBan] = useState(false);
  const [bay, setBay] = useState<Bay | null>(null);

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
  const taiBan = active && veBan;
  // ngồi ở bàn mình lúc đồng hồ đang chạy thì màn hình không tự tắt; tạm dừng hay hết giờ thì máy tắt như thường
  useGiuSang(taiBan && !dung && !cho && !them);
  useEffect(() => {
    if (!active) setVeBan(false);
  }, [active]);

  /* ngồi bàn mình thì xem toàn màn hình được; để yên một lúc thì chỉ còn đồng hồ và cảnh */
  const [toan, datToan] = useToan();
  const lang = useLang(toan && hoc && !them && !bang && !xem);
  useEffect(() => {
    if (toan && !active) datToan(false);
  }, [toan, active, datToan]);
  useEffect(() => {
    document.body.classList.toggle('phg-lang', lang);
    return () => document.body.classList.remove('phg-lang');
  }, [lang]);

  const batDau = (m = phut, p: Pick = pick) => {
    chotKet();
    commit(startRun({ phase: 'work', minutes: m, title: p.title, taskId: p.taskId, labelId: p.labelId || 'canhan', work: m, brk: suggestBreak(m) }, Date.now()));
  };
  /** Học chung: cả nhóm hết giờ cùng lúc, ai vào sau thì học ngắn hơn một chút. */
  const batDauChung = (m: number, tu: number) => {
    const bay_ = Date.now();
    const end = tu + m * 60_000;
    chotKet();
    commit({ ...startRun({ phase: 'work', minutes: m, title: pick.title, taskId: pick.taskId, labelId: pick.labelId || 'canhan', work: m, brk: suggestBreak(m) }, bay_), end, total: Math.round((end - bay_) / 1000) });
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
      const p = daTra?.xong && daTra.id === ket?.id ? TRONG : run?.title ? { title: run.title, taskId: run.taskId, labelId: run.labelId } : pick;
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
  /* đã xong việc chưa: xong thì gạch việc và cất thẻ, còn dở thì phiên sau giữ nguyên */
  const [daTra, setDaTra] = useState<{ id: string; xong: boolean } | null>(null);
  const soSach = data.focus.filter((f) => f.date === td && f.minutes >= PHIEN_TOI_THIEU).length;
  const hopKet = !!ket && !!phienKet && canhHang === null && !(active && !nghi);

  /* người trong phòng */
  const tong = phong.members.reduce((a, m) => a + m.week, 0);
  const soHoc = soNguoiHoc(phong, luc);
  const banHoc = phong.members.filter((m) => !m.me && dangHoc(m, luc));
  const ban = banHoc.length;
  const motMinh = phong.members.length === 1;
  const dong = nghi
    ? ban ? `${ban} người vẫn đang học` : 'Đang giờ nghỉ'
    : hoc
      ? ban ? `${ban + 1} trong ${phong.members.length} người đang học` : 'Bạn là người đầu tiên thắp đèn'
      : motMinh
        ? mo ? 'Bạn là người đầu tiên lúc này' : `Còn ${PHONG_TOI_DA - 1} chỗ trống`
        : soHoc ? `${soHoc} trong ${phong.members.length} người đang học` : 'Chưa ai học, bạn mở màn nhé';
  const nguoi = phong.members.find((m) => m.id === xem && !m.me);
  const toi = phong.members.find((m) => m.me);
  const choDo = useDo((s) => s.cho);
  const nv = nhanVatToi(toi ?? phong.members[0]!, choDo);
  const khoaNv = JSON.stringify(nv);
  const members = useMemo(() => phong.members.map((m) => (m.me ? { ...m, nv: JSON.parse(khoaNv) as typeof nv } : m)), [phong.members, khoaNv]);

  /* rủ cả phòng và giờ hẹn */
  const [xong, setXong] = useState(docXong);
  const danhXong = (id: string) => {
    setXong(id);
    try {
      localStorage.setItem(workspaceKey(RU_KEY), id);
    } catch {
      /* không nhớ được thì tải lại trang sẽ hỏi lại */
    }
  };
  const ru = phong.ru && phong.ru.id !== xong ? phong.ru : null;
  const cuaToi = !!ru && ru.by === toi?.id;
  const nguoiRu = ru && phong.members.find((m) => m.id === ru.by);
  const daVao = !!ru && (cuaToi || ru.joined.includes(toi?.id ?? ''));
  const ranh = !hoc && !cho && !them && !dung;
  const [thoiRu, setThoiRu] = useState('');
  const chayChung = useRef(batDauChung);
  chayChung.current = batDauChung;
  useEffect(() => {
    if (!ru || !daVao || thoiRu === ru.id) return;
    const { id, minutes, luc: tu } = ru;
    const hen = window.setTimeout(() => {
      danhXong(id);
      // máy ngủ trong lúc đếm lùi: nhóm đã học lâu rồi thì thôi
      if (Date.now() - tu > VAO_MUON_MS) return say('Nhóm đã bắt đầu từ lâu rồi. Bạn rủ lại hoặc tự học nhé.');
      // đang học dở phiên khác thì không đè lên
      if (ranh) chayChung.current(minutes, tu);
    }, Math.max(0, tu - Date.now()));
    return () => window.clearTimeout(hen);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ru?.id, ru?.luc, daVao, ranh, thoiRu]);
  /** Thôi rủ: máy chủ nhận rồi mới cất thẻ, kẻo mình tưởng đã thôi mà cả phòng vẫn học. */
  const thoiKhongRu = async (id: string, tu: number) => {
    setThoiRu(id);
    const r = await ketRu(id, false);
    const hong = r === 'loi' || r === 'chuaMo';
    const tre = Date.now() >= tu;
    if (!hong || tre) danhXong(id);
    if (hong) say(tre ? 'Chưa báo được cho cả phòng nên các bạn có thể vẫn vào học.' : HONG_MANG);
    setThoiRu('');
  };
  const henLuc = mo || active ? null : henVuaToi(phong.hen, luc);
  const khoaHen = henLuc === null ? '' : `hen-${henLuc}`;
  const toiHen = henLuc !== null && khoaHen !== xong;
  const [dangRu, setDangRu] = useState(false);
  const rucap = () => {
    setDangRu(true);
    void ruCaPhong(phut)
      .then((r) => {
        if (r === 'wait') say('Bạn vừa rủ xong. Đợi vài giây rồi rủ lại nhé.');
        else if (r !== 'ok' && r !== 'busy') say(HONG_MANG);
      })
      .finally(() => setDangRu(false));
  };
  // hết phiên thì về bàn mình: quyển sách vừa học xong nằm trên chồng
  useEffect(() => {
    if (!hopKet || !ba) return;
    setVeBan(true);
    // thẻ đã nói xong bao nhiêu phút, khỏi thông báo lần nữa
    const { toast, dismissToast } = useStore.getState();
    if (toast?.message.startsWith('Xong ')) dismissToast();
  }, [hopKet, ba]);
  const cuDong = useCuDong(members, luc, hopKet);
  const vay = new Set([...cuDong.vay, ...(ru && ru.luc > luc && ranh ? [ru.by, ...ru.joined] : [])]);
  const khach = ru ? phong.members.filter((m) => m.id !== ru.by && (ru.joined.includes(m.id) || !dangHoc(m, luc))).map((m) => ({ m: m.me ? { ...m, nv } : m, co: ru.joined.includes(m.id) })) : [];

  // bạn vừa cổ vũ mình: máy bay giấy tới nơi thì đèn bừng lên. Đang học nên không hiện lời, hết phiên mới kể
  const sangCu = useRef(sang);
  useEffect(() => {
    if (sang === sangCu.current) return;
    sangCu.current = sang;
    const gui = phong.members.find((m) => m.name === phong.cheers[phong.cheers.length - 1]);
    if (toi) setBay({ tu: gui?.id, den: toi.id });
  }, [sang, phong, toi]);

  // phòng mở không giữ chỗ nên ra là ra luôn, không cần hỏi lại
  const roi = () => raNgoai(() => navigate('/tap-trung'));
  const raMo = () => {
    // đang học thì về nơi có đồng hồ; chưa học thì về chọn phòng khác
    if (!active) return quaToi(() => navigate(`/phong/${MA_CHON}`));
    roi();
    say('Bạn đã ra khỏi phòng. Đồng hồ vẫn chạy ở đây.');
  };
  const dk = useRef<HTMLElement>(null);
  useTruot(dk, hopKet && ba ? `ket-${daTra?.id === ket.id}` : ranh && ru ? `ru-${daVao}` : toiHen ? 'hen' : active || run?.ended ? (nghi ? 'nghi' : run?.ended ? 'het' : cho || them ? 'qua' : dung ? 'dung' : 'hoc') : 'cho');
  const chuGio = them ? `+${fmtTimer(overtimeSeconds(run, now))}` : cho ? '00:00' : fmtTimer(left);

  return (
    <>
      <CanhHoc
        canh={canh}
        son={sonCua(phong.chuDe)}
        members={members}
        now={luc}
        goc={taiBan ? 'ban' : 'phong'}
        hoc={hoc}
        qua={nghi ? 1 : active ? frac : 0}
        bong={Math.floor(tong / 60)}
        vay={vay}
        mung={cuDong.mung}
        bay={bay}
        the={run?.title || 'Tập trung'}
        sach={soSach}
        moi={motMinh && !active && !mo}
        chuToi={active && toi ? chuTrangThai(toi, luc) : 'Đổi nhân vật'}
        doiDuoc={!active}
        onNguoi={(id) => (id === toi?.id ? setBang('do') : setXem(id))}
        onMoi={() => setBang('moi')}
      />

      <header className={'phg-dau' + (phong.name.length > (active ? 10 : 16) ? ' dai' : '') + (active || mo ? ' it' : ' nhieu')}>
        <div>
          <h1>{phong.name}</h1>
          <p>
            <span aria-live="polite">{dong}</span>
            {phong.pin && !taiBan && (
              <button type="button" className="phg-so" aria-haspopup="dialog" onClick={() => setBang('moi')}>
                Mã phòng <b>{chuPin(phong.pin)}</b>
              </button>
            )}
          </p>
        </div>
        {active ? (
          <Button variant="quiet" className="phg-goc" onClick={() => setVeBan((v) => !v)}>
            {taiBan ? 'Nhìn cả phòng' : 'Về bàn mình'}
          </Button>
        ) : (
          !mo && (
            <>
              {phong.coRu && (
                <Button variant="quiet" className={'phg-hen' + (phong.hen ? ' co' : '')} icon="clock" onClick={() => setBang('hen')}>
                  {phong.hen ? `${phong.hen.time}, ${chuNgayHen(phong.hen.days)}` : 'Hẹn giờ học'}
                </Button>
              )}
              {/* một mình thì nút Mời bạn nằm ngay ghế bên cạnh */}
              {!motMinh && (
                <Button variant="quiet" className="phg-moib" icon="moi" onClick={() => setBang('moi')}>
                  Mời bạn
                </Button>
              )}
            </>
          )
        )}
        {!taiBan && (
          <Button variant="quiet" className="phg-ra" icon="logout" onClick={() => (mo ? raMo() : setBang('ra'))}>
            Ra ngoài
          </Button>
        )}
      </header>

      {!mang && (
        <p className="phg-mat" role="status">
          <b>Mất mạng.</b> {active ? 'Giờ của bạn vẫn chạy, có mạng lại phòng sẽ tự cập nhật.' : 'Bạn vẫn học được, có mạng lại phòng sẽ tự cập nhật.'}
        </p>
      )}

      <section ref={dk} className="phg-dk" aria-label="Phiên học của bạn">
        {hopKet && ba ? (
          <KetPhienBan
            key={ket.id}
            ket={ket}
            phien={phienKet}
            data={data}
            tong={dayStats(data.focus, td).total}
            sach={soSach}
            coVu={mo ? phong.soCoVu : phong.cheers}
            dem={nghi ? fmtTimer(left) : undefined}
            tra={daTra?.id === ket.id ? daTra.xong : null}
            onTra={(xong) => {
              setDaTra({ id: ket.id, xong });
              setPick(xong ? TRONG : { title: ket.title, taskId: ket.taskId, labelId: run?.labelId ?? '' });
              const viec = xong && ket.taskId ? data.tasks.find((t) => t.id === ket.taskId) : undefined;
              if (viec && viec.status !== 'done') useStore.getState().patchTask(viec.id, { status: 'done' }, 'Xong');
            }}
            buoc={buoc}
            thoi={thoiHoc}
            onXemHang={(b) => { chot(); setCanhHang(b); }}
          />
        ) : ru && ranh && daVao ? (
          <TheDem
            cuaToi={cuaToi}
            ten={nguoiRu?.name ?? 'bạn'}
            phut={ru.minutes}
            luc={ru.luc}
            khach={khach}
            dang={thoiRu === ru.id}
            onThoi={() => (cuaToi ? void thoiKhongRu(ru.id, ru.luc) : danhXong(ru.id))}
            onChay={() => void ketRu(ru.id, true).then((r) => r === 'loi' && say(HONG_MANG))}
          />
        ) : ru && ranh && nguoiRu ? (
          <TheMoi
            tieu={`${nguoiRu.name} rủ học ${ru.minutes} phút`}
            phu={ru.luc > luc ? 'Chung đồng hồ, chung giờ nghỉ.' : 'Cả nhóm vừa bắt đầu, bạn vào vẫn kịp.'}
            nut="Vào cùng"
            nv={nguoiRu.nv}
            onSau={() => danhXong(ru.id)}
            onVao={async () => {
              const r = await vaoCung(ru.id);
              if (r === 'gone') {
                danhXong(ru.id);
                say(`${nguoiRu.name} vừa thôi rủ rồi.`);
              } else if (r !== 'ok') say(HONG_MANG);
            }}
          />
        ) : toiHen ? (
          <TheMoi
            tieu={`${phong.hen!.time} rồi, vào học thôi`}
            phu={ban ? `${keTen(banHoc.map((m) => m.name))} đã ngồi vào bàn.` : `Cả phòng hẹn học ${phong.hen!.minutes} phút.`}
            nut="Vào học"
            nv={banHoc[0]?.nv ?? nv}
            onSau={() => danhXong(khoaHen)}
            onVao={() => {
              danhXong(khoaHen);
              batDauChung(phong.hen!.minutes, henLuc!);
            }}
          />
        ) : active || run?.ended ? (
          <>
            <div className="phg-dong">
              <div className="phg-gio" role="timer">
                {chuGio}
              </div>
              {hoc && !them && (
                <div className="phg-vach" role="progressbar" aria-label="Đã học" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(frac * 100)}>
                  <i style={{ transform: `scaleX(${frac.toFixed(4)})` }} />
                </div>
              )}
              {hoc && !them && !taiBan ? (
                <CungAi ds={banHoc} dau="Học cùng" rong="Đang học một mình" viec={run?.title} />
              ) : (
                <p className={'phg-viec' + (ba && taiBan && hoc && !them ? ' the' : '')}>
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
              )}
            </div>
            <div className="phg-nut">
              {nghi || run?.ended ? (
                <>
                  <Button onClick={() => hocTiep.lam()}>{hocTiep.chu}</Button>
                  <Button variant="quiet" onClick={thoi}>
                    Thôi học
                  </Button>
                </>
              ) : (
                <>
                  {dung && <Button onClick={() => commit(resumeRun(run!, Date.now()))}>Tiếp tục</Button>}
                  {(cho || them) && !isTryRun(run!) && <Button onClick={nghiNgay}>Nghỉ {run!.brk || suggestBreak(run!.work)} phút</Button>}
                  {cho && (
                    <Button variant="quiet" onClick={() => enterOvertime(run!, Date.now())}>
                      Học thêm
                    </Button>
                  )}
                  {hoc && !them && (
                    <Button variant="quiet" onClick={() => commit(pauseRun(run!, Date.now()))}>
                      Tạm dừng
                    </Button>
                  )}
                  {(dung || them) && (
                    <Button variant="quiet" onClick={thoi}>
                      Kết thúc
                    </Button>
                  )}
                  {hoc && !them && (
                    <Button variant="quiet" className="phg-toan" onClick={(e) => { datToan(!toan); if (!toan && (e.nativeEvent as PointerEvent).pointerType === 'touch') say('Chạm vào màn hình để hiện lại nút.'); }}>
                      <Icon name={toan ? 'shrink' : 'expand'} />
                      {coToan() ? (toan ? 'Thu nhỏ' : 'Toàn màn hình') : toan ? 'Luôn hiện nút' : 'Ẩn hết nút'}
                    </Button>
                  )}
                </>
              )}
            </div>
          </>
        ) : (
          <>
            <div className={'phg-thanh' + (motMinh || !phong.coRu ? ' mot' : '')}>
              <button type="button" className="phg-chon" aria-haspopup="dialog" onClick={() => setBang('viec')}>
                <Icon name="book" />
                <small>Việc sẽ học</small>
                <b>{pick.title || 'Chọn việc'}</b>
              </button>
              <div className="phg-phut" role="radiogroup" aria-label="Học bao lâu" style={{ ['--i' as string]: PHUT.indexOf(phut) }}>
                {PHUT.map((p) => (
                  <button key={p} type="button" role="radio" aria-checked={p === phut} onClick={() => setPhut(p)}>
                    <b>{p}</b> phút
                  </button>
                ))}
              </div>
              {!motMinh && phong.coRu && !mo ? (
                <>
                  <Button variant="quiet" disabled={dangRu} onClick={rucap}>
                    Rủ cả phòng
                  </Button>
                  <Button onClick={() => batDau()}>Học một mình</Button>
                </>
              ) : (
                <Button onClick={() => batDau()}>Bắt đầu</Button>
              )}
            </div>
            <p className="phg-tuan">
              {mo ? (
                motMinh && (phong.chuDe ? 'Bạn bắt đầu học thì phòng hiện trong danh sách cho người khác vào.' : 'Cứ học trước, ai vào sau sẽ ngồi cùng bạn.')
              ) : tong >= 60 ? (
                <>
                  Tuần này cả phòng đã học <b>{fmtDuration(tong)}</b>
                  {!ba && <>, sáng <b>{Math.min(24, Math.floor(tong / 60))} bóng đèn</b></>}
                </>
              ) : (
                !ba && 'Cả phòng học đủ 1 giờ là sáng bóng đèn đầu tiên.'
              )}
            </p>
          </>
        )}
      </section>

      <ChonViec open={bang === 'viec'} onClose={() => setBang(null)} data={data} td={td} chon={pick} tuGo={ba} ghiChu="Chỉ mình bạn thấy việc này." onChon={(p) => { setPick(p); setBang(null); }} />
      {hoi && <HoiLai c={hoi} onThoi={() => setHoi(null)} />}
      {!hoi && bang === 'moi' && <HopMoi phong={phong} mo={mo} onHoi={setHoi} onDong={() => setBang(null)} />}
      {!hoi && bang === 'ra' && <HopRa phong={phong} nv={nv} hoc={active} onVe={roi} onMa={() => setBang('ma')} onHoi={setHoi} onDong={() => setBang(null)} />}
      {!hoi && bang === 'ma' && (
        <Hop title="Vào phòng khác" onClose={() => setBang(null)}>
          <NhapMa focus />
        </Hop>
      )}
      {bang === 'do' && (
        <HopDo
          nv={nv}
          onDoi={doiDo}
          hang={coHang ? { b: hang.b, sao: hang.sao } : undefined}
          onHang={() => setBang('hang')}
          phu={mo ? `Ở đây mọi người gọi bạn là ${toi?.name}, không thấy tên thật hay ảnh của bạn.` : 'Bạn trong phòng thấy đúng bộ này.'}
          onDong={() => setBang(null)}
        />
      )}
      {bang === 'hen' && (
        <HopHen
          hen={phong.hen}
          nv={nv}
          onDong={() => setBang(null)}
          onLuu={async (h) => {
            if ((await datHen(h)) !== 'ok') return say(HONG_MANG);
            setBang(null);
            say(h ? `Đã hẹn cả phòng ${h.time}, ${chuNgayHen(h.days)}.` : 'Đã bỏ hẹn.');
          }}
        />
      )}
      {!hoi && nguoi && (
        <HopNguoi
          m={nguoi}
          luc={luc}
          g={choNgoi(boCuc(window.innerWidth, window.innerHeight), Math.max(0, [toi, ...phong.members.filter((m) => !m.me)].findIndex((m) => m?.id === nguoi.id))).g}
          mo={mo}
          onDong={() => setXem(null)}
          onHoi={setHoi}
          gui={async (i) => {
            const r = await (mo ? coVuMo : coVu)(nguoi.id, i + 1);
            if (r === 'gone') {
              setXem(null);
              return say(`${nguoi.name} vừa ra khỏi phòng.`);
            }
            if (r !== 'ok') return say(r === 'not_studying' ? `${nguoi.name} vừa học xong rồi.` : HONG_MANG);
            setXem(null);
            // ngồi ở bàn mình thì không thấy máy bay, nên nói bằng chữ
            if (taiBan) say(`Đã gửi “${CO_VU[i]}” tới ${nguoi.name}.`);
            setBay({ tu: toi?.id, den: nguoi.id, chu: CO_VU[i] });
          }}
          moiRa={
            phong.owner
              ? async () => {
                  const r = await (mo ? moiRaMo : moiRa)(nguoi.id);
                  // đóng hẳn hộp: hộp mở lại sẽ xóa mất dòng báo
                  setXem(null);
                  if (r === 'loi') return say(HONG_MANG);
                  if (r !== 'ok' && r !== 'gone') return say(`Chưa mời ${nguoi.name} ra được. Bạn thử lại nhé.`);
                  if (r === 'gone') return say(`${nguoi.name} vừa ra khỏi phòng.`);
                  say(`Đã mời ${nguoi.name} ra.${mo ? '' : ' Mã và link cũ không dùng được nữa.'}`);
                }
              : undefined
          }
        />
      )}

      {hopKet && !ba && (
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
