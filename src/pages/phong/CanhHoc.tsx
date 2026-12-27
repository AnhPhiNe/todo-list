import { Component, lazy, Suspense, type ReactNode } from 'react';
import type { Canh } from '../../lib/canh';
import { CanhPhong, type CanhPhongProps } from './CanhPhong';
import { GIO, baoHong, useCoBa } from './thuvien/kho';
import './thuvien/thuvien.css';

const CanhThuVien = lazy(() => import('./thuvien/CanhThuVien'));

class Do extends Component<{ children: ReactNode }> {
  override state = { loi: false };
  static getDerivedStateFromError = () => ({ loi: true });
  override componentDidCatch() {
    baoHong();
  }
  override render() {
    return this.state.loi ? null : this.props.children;
  }
}

/** Trong phòng: thư viện 3D; máy yếu, tắt hiệu ứng hay tải hỏng thì về căn phòng gỗ như trước. */
export function CanhHoc(p: CanhPhongProps) {
  if (!useCoBa()) return <CanhPhong {...p} />;
  return (
    <Do>
      <Suspense fallback={<div className="phg-canh" />}>
        <CanhThuVien {...p} />
      </Suspense>
    </Do>
  );
}

/** Căn phòng phía sau khi chưa vào phòng nào: chỉ là tranh tĩnh. */
export function NenPhong({ canh }: { canh: Canh }) {
  return useCoBa() ? <div className="tv-nen" style={{ backgroundImage: `url(/phong/tv/nen-${GIO[canh]}.webp)` }} aria-hidden="true" /> : <CanhPhong canh={canh} members={[]} now={0} />;
}
