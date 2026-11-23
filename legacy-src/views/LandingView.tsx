import { useState } from 'react';
import type { ClockInfo, Task, ThemeMode } from '../types';
import { HCOLS, SPECIES_META } from '../utils/dates';
import { FlowerCrownStandalone, HarvestVaseSvg } from '../components/BotanicalArt';
import { HeroMeadow } from '../components/HeroMeadow';
import { Ic } from '../components/IconSprite';

const DEMO_VASE_TASKS: Task[] = [
  { id: 1, slot: 0, time: '08:00', prio: 'high', done: true, text: 'A', note: '' },
  { id: 2, slot: 0, time: '09:30', prio: 'high', done: true, text: 'B', note: '' },
  { id: 3, slot: 1, time: '14:00', prio: 'mid', done: true, text: 'C', note: '' },
  { id: 4, slot: 1, time: '16:00', prio: 'low', done: true, text: 'D', note: '' },
  { id: 5, slot: 2, time: '20:00', prio: 'low', done: false, text: 'E', note: '' },
];

export function LandingView({
  clk,
  theme,
  onToggleTheme,
  onCycleSky,
  onStartOnboarding,
  onEnterDemo,
}: {
  clk: ClockInfo;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onCycleSky: () => void;
  onStartOnboarding: () => void;
  onEnterDemo: () => void;
}) {
  const [demoPct, setDemoPct] = useState(58);

  const handleWaterDemo = () => {
    setDemoPct((p) => (p >= 100 ? 36 : Math.min(100, p + 21)));
  };

  return (
    <div className="land-page">
      <header className="bar">
        <div className="bar-in">
          <div className="brand">
            <svg viewBox="0 0 32 32" aria-hidden="true">
              <circle cx="16" cy="16" r="16" fill="#2fa865" />
              <path d="M16 26V15" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
              <path d="M16 16c0-4-3-6-8-6 0 4 3 6 8 6zM16 18c0-3 2-5 8-5 0 3-2 5-8 5z" fill="#ffc233" />
            </svg>
            Nhịp
          </div>

          <div className="bar-r">
            <button type="button" className="land-link-btn" onClick={onEnterDemo}>
              Dùng thử với vườn mẫu
            </button>
            <button type="button" className="add-go" onClick={onStartOnboarding}>
              <Ic name="sprout" />
              Bắt đầu miễn phí
            </button>
            <button type="button" className="rbtn" onClick={onToggleTheme} aria-label="Đổi giao diện sáng tối">
              <Ic name={theme === 'dark' ? 'sun' : 'moon'} />
            </button>
          </div>
        </div>
      </header>

      <main className="wrap land-main">
        <div className="land-hero-wrap">
          <HeroMeadow
            clk={clk}
            name="vườn của bạn"
            editableName={false}
            onCycleSky={onCycleSky}
            pct={demoPct}
            tasksDone={Math.round((demoPct / 100) * 6)}
            tasksTotal={6}
            habitsDone={Math.round((demoPct / 100) * 4)}
            habitsTotal={4}
            focusMins={75}
            primaryCta={{ label: 'Tạo khu vườn trong 20 giây', icon: 'arrow-r', onClick: onStartOnboarding }}
            secondaryCta={{
              label: demoPct >= 100 ? 'Tưới lại từ đầu' : 'Thử tưới đồng cỏ (+21%)',
              icon: 'sprout',
              onClick: handleWaterDemo,
            }}
            uid="landHero"
          />
        </div>

        <section className="land-pillars" aria-label="Điểm nổi bật của Nhịp">
          <div className="land-sec-h">
            <span className="land-eyebrow">Không còn bảng biểu khô khan</span>
            <h2>Mỗi việc xong là một bông hoa, mỗi chuỗi đều đặn là một khu vườn rực rỡ</h2>
            <p>
              Nhịp gom trọn <strong>Việc cần làm</strong>, <strong>Đồng hồ tập trung Zen</strong>,{' '}
              <strong>Nhà kính thói quen</strong> và <strong>Báo cáo tuần</strong> vào một không gian dịu mắt — lưu ngay trên trình duyệt, không cần tạo tài khoản rườm rà.
            </p>
          </div>

          <div className="land-grid">
            <article className="land-card">
              <div className="land-card-vis">
                <HarvestVaseSvg tasks={DEMO_VASE_TASKS} compact uid="landVase" />
              </div>
              <div className="land-card-body">
                <span className="land-tag">Việc làm &amp; Tập trung Zen</span>
                <h3>Trục thời gian nở hoa × Lọ hoa gốm</h3>
                <p>
                  Sắp xếp việc theo Sáng · Chiều · Tối, ghim tiêu điểm kèm đồng hồ 15p/25p/45p và chế độ Zen toàn màn hình. Mỗi việc hoàn thành tự cắm thêm một loài hoa mới vào lọ gốm.
                </p>
              </div>
            </article>

            <article className="land-card">
              <div className="land-card-vis land-flowers-row">
                {SPECIES_META.map((sp, i) => (
                  <div key={sp.id} className="land-fl-item">
                    <FlowerCrownStandalone sp={sp.id} color={HCOLS[i]} size={64} uid={`landFl${i}`} />
                    <span>{sp.name.split(' ').slice(0, 2).join(' ')}</span>
                  </div>
                ))}
              </div>
              <div className="land-card-body">
                <span className="land-tag">Nhà kính tiến hóa 5 cấp</span>
                <h3>Chuỗi càng dài, hoa càng rực rỡ Hoàng Kim</h3>
                <p>
                  Từ cây khát nước, nụ đọng sương, mầm mới hé nở (1–2 ngày) đến Nở rộ (3–6 ngày) và bậc Hoàng Kim (7+ ngày) có bông phụ &amp; ánh sao lấp lánh, nối liền bằng dải Streak mượt mà.
                </p>
              </div>
            </article>

            <article className="land-card">
              <div className="land-card-vis land-kpi-preview">
                <div className="land-mini-kpi">
                  <small>TỔNG TẬP TRUNG TUẦN</small>
                  <b>4g 55p</b>
                  <span>+28% vs tuần trước · 98% mục tiêu</span>
                </div>
                <div className="land-mini-bars" aria-hidden="true">
                  {[52, 92, 68, 78].map((h, i) => (
                    <i key={i} style={{ height: `${h}%`, background: i === 0 ? 'var(--morn)' : 'var(--leaf)' }} />
                  ))}
                  <i className="ghost" style={{ height: '30%' }} />
                  <i className="ghost" style={{ height: '30%' }} />
                </div>
              </div>
              <div className="land-card-body">
                <span className="land-tag">Vườn tuần &amp; Bộ sưu tập</span>
                <h3>Nhìn rõ nhịp độ cả tuần, không áp lực</h3>
                <p>
                  Biểu đồ Cột tập trung nở hoa &amp; Đồi % hoàn thành đồng bộ thời gian thực, xem lại các tuần trước, mở khóa bộ sưu tập thành tựu và sao lưu dữ liệu JSON chỉ với 1 chạm.
                </p>
              </div>
            </article>
          </div>
        </section>

        <section className="land-cta-banner">
          <div>
            <h2>Sẵn sàng gieo hạt giống đầu tiên hôm nay?</h2>
            <p>Chỉ mất 20 giây để đặt tên khu vườn và chọn vài thói quen bạn muốn nuôi dưỡng.</p>
          </div>
          <div className="land-cta-btns">
            <button type="button" className="btn pri" onClick={onStartOnboarding}>
              <Ic name="sprout" />
              Bắt đầu tạo vườn (20s)
            </button>
            <button type="button" className="land-sec-cta" onClick={onEnterDemo}>
              Khám phá ngay với vườn mẫu
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
