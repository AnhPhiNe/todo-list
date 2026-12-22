import { useLayoutEffect, useRef, type CSSProperties } from 'react';

/** Nhịp chung của mọi màn chờ: tính từ lúc mở trang, nên hình dựng lại không bị chạy lại từ đầu. */
const nhip = () => ({ '--t0': `-${Math.round(performance.now())}ms` }) as CSSProperties;

/** Hình mặt trời trên mặt hồ (cùng hình với khung trong index.html, kiểu dáng cũng nằm ở đó). */
export function CanhCho({ tuDau = false }: { tuDau?: boolean }) {
  const t0 = useRef(tuDau ? undefined : nhip());
  return (
<svg style={t0.current} className="boot-canh" viewBox="0 0 160 96" aria-hidden="true">
<clipPath id="boot-nuoc">
<path d="M0 0h160v62H0z"/>
</clipPath>
<g clipPath="url(#boot-nuoc)">
<circle className="boot-sun" cx="74" cy="48" r="22"/>
</g>
<path className="boot-bong" d="M56 72h36M62 80h24M68 88h12"/>
<g className="boot-thuyen">
<path d="M118 44v14h-10z M120 47v11h7z" fill="#fff3e0"/>
<path d="M105 60h25q-3 7-8 7h-9q-5 0-8-7z" fill="#e0705a"/>
</g>
<path className="boot-song" d="M-40 62q10-5 20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0"/>
</svg>
  );
}

/** Màn chờ giống hệt khung trong index.html, dùng khi chờ đăng nhập hoặc tải nhánh giao diện. Tải xong thì tan dần vào trang. */
export function BootSplash() {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const luc = performance.now();
    return () => {
      if (!el || performance.now() - luc < 60 || typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const b = el.cloneNode(true) as HTMLElement;
      b.className = 'boot boot-di';
      b.removeAttribute('role');
      b.setAttribute('aria-hidden', 'true');
      b.querySelector('.boot-sr')?.remove();
      b.querySelector<SVGElement>('.boot-canh')?.style.setProperty('--t0', `-${Math.round(performance.now())}ms`);
      document.body.append(b);
      setTimeout(() => b.remove(), 480);
    };
  }, []);
  return (
    <div className="boot" role="status" ref={ref}>
      <CanhCho />
      <div className="boot-word" aria-hidden="true">Nhịp</div>
      <span className="boot-sr">Đang mở Nhịp…</span>
    </div>
  );
}
