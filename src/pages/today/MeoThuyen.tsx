import { MepNuoc } from '../../components/canh-ho/CanhHo';
import { Duck } from '../../components/duck/Duck';
import { bietMeo } from '../../ui/MeoNho';

/** Mẹo một lần cho người mới (điện thoại): vịt đậu trên mép nước, nói mỗi chiếc trên hồ là một việc. Gợn nước chỉ chỗ chạm nằm ở HoHits. */
export function MeoThuyen({ vat }: { vat: string }) {
  return (
    <div className="hn-meo" role="note">
      <div className="vit" aria-hidden="true"><Duck canh="day" state="idle" size={76} /></div>
      <div className="the">
        <MepNuoc />
        <p>
          <b>Mỗi {vat} là một việc</b>
          <span>Chạm <i>vào {vat.replace('chiếc ', '')} </i>để xem.</span>
        </p>
        <button type="button" onClick={() => bietMeo('ho-thuyen')}>Đã hiểu</button>
      </div>
    </div>
  );
}
