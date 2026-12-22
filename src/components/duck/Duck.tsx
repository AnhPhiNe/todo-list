import { useStore } from '../../store/store';
import { canhGhiDe, canhHienTai } from '../../lib/canh';
import { useClock } from '../../lib/useClock';
import { duckSvgBody, isSleepy, type DuckState } from './duckSvg';
import './duck.css';

/** Vịt con theo cảnh đang hiện. `state`: idle (chờ), think (đang nghĩ), done (xong). Chỉ để trang trí, ẩn với trình đọc màn hình. */
export function Duck({ state = 'idle', size = 48, className }: { state?: DuckState; size?: number; className?: string }) {
  const { now } = useClock();
  const chon = useStore((s) => s.data.settings.canh);
  const canh = canhGhiDe() ?? canhHienTai({ canh: chon }, now);
  const cls = ['ndk', state, isSleepy(canh) && state === 'idle' ? 'sleepy' : '', className ?? ''].filter(Boolean).join(' ');
  return (
    <svg
      className={cls}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
      dangerouslySetInnerHTML={{ __html: duckSvgBody(canh) }}
    />
  );
}
