import { PlansView } from '../components/PlansView';

export function MobilePlans() {
  return (
    <>
      <header className="m-topbar">
        <h1 className="m-topbar-title">Gói và lượt</h1>
      </header>
      <div className="m-scroll-area m-no-sb">
        <PlansView variant="mobile" />
      </div>
    </>
  );
}
