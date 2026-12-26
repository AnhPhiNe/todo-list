import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Canh } from '../lib/canh';
import { LIEN_TIEP, useChuyen, useDuongChon } from '../lib/chuyenTrang';
import { giam } from '../ui/truot';
import { ROUTES } from './routes';
import './vit-boi.css';

const TEN: Record<string, string> = { ...Object.fromEntries(ROUTES.map((r) => [r.path, r.label])), '/khac': 'Tất cả', '/goi': 'Lượt Trợ lý', '/gop-y': 'Góp ý' };
const LUOT = 'cubic-bezier(.4,.1,.2,1)';
/** Đợi lâu hơn chừng này (ms) mới hiện chữ "Đang mở…". */
const BAO_SAU = 450;

/**
 * Chuyển trang: gạch sóng trượt từ mục cũ sang mục mới, vịt nổi lên bơi theo rồi lặn. Trang chưa tải xong thì vịt bơi chờ ở mục vừa bấm.
 * `chon` là mục đang chọn trên thanh điều hướng, `song` là gạch sóng của mục đó. `doc`: thanh bên, bơi dọc.
 */
export function VitBoi({ canh, chon, song, doc = false }: { canh: Canh; chon: string; song: string; doc?: boolean }) {
  const duong = useDuongChon();
  const doi = useChuyen((s) => (s.cho ? s.dich : null));
  const vit = useRef<HTMLDivElement>(null);
  const cu = useRef<{ duong: string; nut: Element | null }>({ duong, nut: null });
  const luc = useRef(-LIEN_TIEP);
  const boi = useRef<{ a: Animation; cho: boolean } | null>(null);
  const [bao, setBao] = useState<{ chu: string; x: number; y: number } | null>(null);

  const cho = (nut: Element) => {
    const r = nut.getBoundingClientRect();
    return doc ? { x: r.width > 100 ? r.right - 62 : r.right - 16, y: r.top - 4 } : { x: r.left + r.width / 2 - 21, y: r.top - 36 };
  };

  useLayoutEffect(() => {
    const truoc = cu.current;
    const nut = document.querySelector(chon);
    cu.current = { duong, nut: nut ?? truoc.nut };
    const v = vit.current;
    if (truoc.duong === duong || !v || typeof v.animate !== 'function' || giam() || duong.startsWith('/phong')) return;
    const nhanh = performance.now() - luc.current < LIEN_TIEP;
    luc.current = performance.now();
    boi.current?.a.cancel();
    boi.current = null;
    v.classList.remove('co', 'vui');
    const tu = truoc.nut?.isConnected && truoc.nut.getClientRects().length ? truoc.nut : null;
    if (!nut || !nut.getClientRects().length) return;
    if (tu && tu !== nut) {
      const a = tu.getBoundingClientRect();
      const b = nut.getBoundingClientRect();
      const tuDau = doc ? `translateY(${a.top - b.top}px)` : `translateX(${a.left + a.width / 2 - b.left - b.width / 2}px)`;
      const [s, gia] = song.split('::');
      nut.querySelector(s!)?.animate([{ transform: tuDau }, { transform: 'none' }], { duration: 320, easing: LUOT, ...(gia ? { pseudoElement: `::${gia}` } : {}) });
    }
    const dang = useChuyen.getState().cho;
    // thanh dưới của điện thoại đổi ngay, chỉ gạch sóng trượt; vịt chỉ ra khi phải đợi tải
    if (!dang && (!doc || nhanh || !tu || tu === nut)) return;
    const q = cho(nut);
    const p = tu && !nhanh ? cho(tu) : q;
    const h = !doc && q.x < p.x ? -1 : 1;
    const M = (o: { x: number; y: number }, dy = 0, s = 1) => `translate(${o.x}px,${o.y + dy}px) scale(${h * s},${s})`;
    v.classList.add('co');
    const a = v.animate(
      dang
        ? [{ opacity: 0, transform: M(p, 12, 0.8) }, { opacity: 1, transform: M(p), offset: 0.25 }, { opacity: 1, transform: M(q) }]
        : [{ opacity: 0, transform: M(p, 12, 0.8) }, { opacity: 1, transform: M(p), offset: 0.18 }, { opacity: 1, transform: M(q), offset: 0.72 }, { opacity: 0, transform: M(q, 14, 0.85) }],
      { duration: dang ? 420 : 560, easing: LUOT, fill: 'both' },
    );
    boi.current = { a, cho: dang };
    if (!dang) a.onfinish = () => { a.cancel(); v.classList.remove('co'); };
  }, [duong]);

  // trang đã tới: vịt nhún một cái rồi lặn
  useEffect(() => {
    if (doi) return;
    const b = boi.current;
    const v = vit.current;
    if (!b?.cho || !v) return;
    b.cho = false;
    b.a.finished.then(() => {
      if (boi.current !== b) return;
      v.classList.add('vui');
      const nen = getComputedStyle(v).transform;
      const a = v.animate([{ opacity: 1, transform: nen }, { opacity: 1, transform: `translateY(-9px) ${nen}`, offset: 0.35 }, { opacity: 0, transform: `translateY(14px) ${nen}` }], { duration: 380, easing: 'ease-in-out', fill: 'both' });
      b.a.cancel();
      boi.current = { a, cho: false };
      a.onfinish = () => { a.cancel(); v.classList.remove('co', 'vui'); };
    }, () => undefined);
  }, [doi]);

  useEffect(() => {
    setBao(null);
    if (!doi) return;
    const hen = window.setTimeout(() => {
      const nut = document.querySelector(chon) ?? cu.current.nut;
      const o = nut?.isConnected ? cho(nut) : null;
      // né khung mẹo và thông báo nằm sẵn ở đáy màn, kẻo chữ chồng lên chữ
      const dinh = doc ? innerHeight : Math.min(innerHeight, ...[...document.querySelectorAll('.meo-nho.noi,.m-toast')].map((e) => e.getBoundingClientRect().top));
      const goc = Object.keys(TEN).find((k) => doi.startsWith(k));
      setBao({ chu: goc ? `Đang mở ${TEN[goc]}…` : 'Đang mở trang…', x: !o ? innerWidth / 2 : doc ? o.x + 74 : Math.min(Math.max(o.x + 21, 92), innerWidth - 92), y: doc && o ? o.y + 6 : Math.min(o ? o.y - 36 : innerHeight - 130, dinh - 42) });
    }, BAO_SAU);
    return () => window.clearTimeout(hen);
  }, [doi]);

  return (
    <>
      <div ref={vit} className="vit-boi" aria-hidden="true" style={{ ['--vit' as string]: `url(/mo/vit-${canh}.webp)` }}>
        <VitThan />
        <i className="nuoc" />
      </div>
      <div className="dang-mo" role="status" data-doc={doc || undefined} style={bao ? { left: bao.x, top: bao.y } : undefined}>
        {bao?.chu}
      </div>
    </>
  );
}

/** Các mảnh của con vịt: thân, cánh, đầu (hình nằm ngang trong một tấm bốn ô). */
export function VitThan() {
  return (
    <span className="than">
      <i className="th" />
      <i className="ca" />
      <i className="da" />
    </span>
  );
}
