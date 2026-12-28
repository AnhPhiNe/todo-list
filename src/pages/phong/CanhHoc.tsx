import { Component, type ReactNode } from 'react';
import type { Canh } from '../../lib/canh';
import { lazyPage } from '../../lib/lazyRoute';
import { CanhPhong, type CanhPhongProps } from './CanhPhong';
import { GIO, baoHong, useCoBa } from './thuvien/kho';
import './thuvien/thuvien.css';

const CanhThuVien = lazyPage(() => import('./thuvien/CanhThuVien'), <div className="phg-canh" />);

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
  if (!useCoBa(true)) return <CanhPhong {...p} />;
  return (
    <Do>
      <CanhThuVien {...p} />
    </Do>
  );
}

const anhNen = (canh: Canh) => `/phong/tv/nen-${GIO[canh]}.webp`;
/** Thư viện không có ai, ở Chọn phòng trong lúc chờ cảnh 3D, đúng góc camera nên lên hình không nhảy: khung ngang, khung rất dẹt (camera lại gần hơn, xem chupPhong), và khung dọc trên điện thoại. */
export const anhBia = (canh: Canh, kieu: '' | '-rong' | '-doc' = '') => `/phong/tv/bia-${GIO[canh]}${kieu}.webp`;
/** Phòng trống đúng góc nhìn của ô phòng ở Chọn phòng: hiện trong lúc chờ cảnh 3D, lên hình không đổi cảnh. */
export const anhCua = (canh: Canh) => `/phong/tv/cua-${GIO[canh]}.webp`;

/** Căn phòng phía sau khi chưa vào phòng nào: chỉ là tranh tĩnh. */
export function NenPhong({ canh }: { canh: Canh }) {
  return useCoBa() ? <div className="tv-nen" style={{ backgroundImage: `url(${anhNen(canh)})` }} aria-hidden="true" /> : <CanhPhong canh={canh} members={[]} now={0} />;
}
