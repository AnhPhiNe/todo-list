import { useState } from 'react';
import { Button } from '../../ui/Button';
import { Hop } from './Hop';

export interface CauHoi {
  ten: string;
  hoi: string;
  dongY: string;
  lam: () => Promise<void>;
}
/** Việc khó lấy lại: hộp đang mở nhường chỗ cho đúng một câu hỏi, "Thôi" thì về lại hộp cũ. */
export function HoiLai({ c, onThoi }: { c: CauHoi; onThoi: () => void }) {
  const [dang, setDang] = useState(false);
  return (
    <Hop title={`${c.ten}?`} onClose={onThoi} phu={c.hoi}>
      <div className="nut doi">
        <Button variant="quiet" className="nguy" disabled={dang} onClick={() => { setDang(true); void c.lam().finally(onThoi); }}>
          {c.dongY}
        </Button>
        <Button onClick={onThoi}>Thôi</Button>
      </div>
    </Hop>
  );
}
export const NutHoi = ({ c, onHoi }: { c: CauHoi; onHoi: (c: CauHoi) => void }) => (
  <Button variant="text" className="nguy" onClick={() => onHoi(c)}>
    {c.ten}
  </Button>
);
