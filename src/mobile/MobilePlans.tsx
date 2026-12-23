import { PlansView } from '../components/PlansView';

export function MobilePlans() {
  return (
    <div className="pg-plans-m" style={{ display: 'contents' }}>
      <header className="m-topbar">
        <h1 className="m-topbar-title">Lượt Trợ lý</h1>
      </header>
      <div className="m-scroll-area m-no-sb">
        <PlansView variant="mobile" />
      </div>
    </div>
  );
}
