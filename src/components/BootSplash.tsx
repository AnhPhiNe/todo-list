import { useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react';
import { dangMo, moMan } from '../lib/moCanh';
import { khiHoSan } from '../lib/moMan';
import { VitThan } from './VitBoi';

/** Nhịp chung của mọi màn chờ: tính từ lúc mở trang, nên hình dựng lại không bị chạy lại từ đầu. */
const nhip = () => ({ '--t0': `-${Math.round(performance.now())}ms` }) as CSSProperties;

/** Vịt bơi tại chỗ trên mặt nước, cùng con vịt lúc chuyển trang. */
export function CanhCho({ tuDau = false }: { tuDau?: boolean }) {
  const t0 = useRef(tuDau ? undefined : nhip());
  return (
    <div style={t0.current} className="boot-canh" aria-hidden="true">
      <div className="boot-vit">
        <VitThan />
      </div>
      <i className="boot-song" />
    </div>
  );
}

/** Màn chờ khi phải dựng lại cả app (đổi tài khoản). Lúc mới mở app thì màn mở app trong index.html (#mo) đang phủ sẵn, ở đây không vẽ gì. Tải xong thì ở lại phủ trang
 * cho tới khi hồ vẽ xong (phần nặng chạy ngay dưới màn này), rồi mới tan dần. */
export function BootSplash() {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const luc = performance.now();
    return () => {
      if (!el || performance.now() - luc < 60 || typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const b = el.cloneNode(true) as HTMLElement;
      b.className = 'boot boot-giu';
      b.removeAttribute('role');
      b.setAttribute('aria-hidden', 'true');
      b.querySelector('.boot-sr')?.remove();
      b.querySelector<HTMLElement>('.boot-canh')?.style.setProperty('--t0', `-${Math.round(performance.now())}ms`);
      document.body.append(b);
      khiHoSan(() => {
        b.className = 'boot boot-di';
        setTimeout(() => b.remove(), 480);
      });
    };
  }, []);
  if (dangMo()) return <span className="boot-sr" role="status">Đang mở Nhịp…</span>;
  return (
    <div className="boot" role="status" ref={ref}>
      <CanhCho />
      <div className="boot-word" aria-hidden="true">Nhịp</div>
      <span className="boot-sr">Đang mở Nhịp…</span>
    </div>
  );
}

/** Đặt cạnh các trang trong Suspense: chạy khi trang đã dựng xong, báo cho màn mở app được phép mở ra. */
export function MoMan() {
  useEffect(() => moMan(), []);
  return null;
}
