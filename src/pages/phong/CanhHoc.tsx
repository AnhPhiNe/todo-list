import { Component, lazy, Suspense, useState, type ReactNode } from 'react';
import { useHieuUng, useMay } from '../../lib/mayYeu';
import { CanhPhong, type CanhPhongProps } from './CanhPhong';

const CanhThuVien = lazy(() => import('./thuvien/CanhThuVien'));

/** Đã thử mà máy không vẽ nổi: tới lần mở app sau mới thử lại. */
let daHong = false;
const veDuoc = () => !daHong && typeof WebGL2RenderingContext !== 'undefined' && typeof DecompressionStream !== 'undefined' && !useMay.getState().mem;

class Do extends Component<{ hong: () => void; children: ReactNode }> {
  override state = { loi: false };
  static getDerivedStateFromError = () => ({ loi: true });
  override componentDidCatch() {
    this.props.hong();
  }
  override render() {
    return this.state.loi ? null : this.props.children;
  }
}

/** Trong phòng: thư viện 3D; máy yếu, tắt hiệu ứng hay tải hỏng thì về căn phòng gỗ như trước. */
export function CanhHoc(p: CanhPhongProps) {
  const muc = useHieuUng();
  const [ba, setBa] = useState(() => veDuoc() && muc !== 'off');
  if (!ba) return <CanhPhong {...p} />;
  const hong = () => {
    daHong = true;
    setBa(false);
  };
  return (
    <Do hong={hong}>
      <Suspense fallback={<div className="phg-canh" />}>
        <CanhThuVien {...p} onHong={hong} />
      </Suspense>
    </Do>
  );
}
