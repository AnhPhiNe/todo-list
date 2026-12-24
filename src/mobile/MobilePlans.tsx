import { PlansView } from '../components/PlansView';

export function MobilePlans() {
  return (
    <div className="pg-plans-m" style={{ display: 'contents' }}>
      <div className="m-scroll-area m-no-sb">
        <header className="m-topbar">
          <h1 className="m-topbar-title">Lượt Trợ lý</h1>
        </header>
        <PlansView variant="mobile" />
      </div>
    </div>
  );
}
