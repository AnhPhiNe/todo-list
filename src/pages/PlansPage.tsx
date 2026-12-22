import { PageHeader } from '../components/PageHeader';
import { PlansView } from '../components/PlansView';

/** Lượt Trợ lý: số lượt còn hôm nay, lời nhắn của người làm Nhịp, nhập mã thêm lượt. */
export function PlansPage() {
  return (
    <div className="pg-plans" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <PageHeader title="Lượt Trợ lý" />
      <div className="body">
        <PlansView variant="desktop" />
      </div>
    </div>
  );
}
