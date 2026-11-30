import { PageHeader } from '../components/PageHeader';
import { PlansView } from '../components/PlansView';

/** Gói và lượt: số dư lượt Trợ lý, nhập mã nạp lượt, các gói và cách liên hệ mua. */
export function PlansPage() {
  return (
    <div className="pg-plans" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <PageHeader title="Gói và lượt" />
      <div className="body">
        <PlansView variant="desktop" />
      </div>
    </div>
  );
}
