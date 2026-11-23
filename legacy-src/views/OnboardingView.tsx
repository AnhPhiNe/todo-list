import { useState } from 'react';
import { HCOLS } from '../utils/dates';
import { ONBOARDING_SEEDS } from '../utils/storage';
import { FlowerCrownStandalone } from '../components/BotanicalArt';
import { Ic } from '../components/IconSprite';

export function OnboardingView({
  onBack,
  onUseDemo,
  onComplete,
}: {
  onBack: () => void;
  onUseDemo: () => void;
  onComplete: (
    name: string,
    goalMins: number,
    selected: Array<{ text: string; short: string; species: 0 | 1 | 2 | 3; color: string }>
  ) => void;
}) {
  const [step, setStep] = useState<1 | 2>(1);
  const [name, setName] = useState('');
  const [goalMins, setGoalMins] = useState(60);
  const [pickedIdx, setPickedIdx] = useState<number[]>([0, 1, 2, 3]);
  const [customHabit, setCustomHabit] = useState('');

  const toggleIdx = (i: number) => {
    setPickedIdx((prev) => (prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i]));
  };

  const handleFinish = () => {
    const selected = pickedIdx.map((i) => ONBOARDING_SEEDS[i]);
    if (customHabit.trim()) {
      const clean = customHabit.trim();
      selected.push({
        text: clean,
        short: clean.split(' ').slice(0, 2).join(' ').slice(0, 12),
        species: (selected.length % 4) as 0 | 1 | 2 | 3,
        color: HCOLS[selected.length % HCOLS.length],
      });
    }
    onComplete(name.trim() || 'bạn', goalMins, selected);
  };

  return (
    <div className="ob-page">
      <div className="ob-card">
        <div className="ob-top">
          <button type="button" className="foot-btn" onClick={step === 1 ? onBack : () => setStep(1)}>
            <Ic name="l" /> {step === 1 ? 'Quay lại' : 'Bước 1'}
          </button>
          <div className="ob-steps tnum">
            <span className={step === 1 ? 'on' : 'done'}>1</span>
            <i />
            <span className={step === 2 ? 'on' : ''}>2</span>
          </div>
          <button type="button" className="land-link-btn" onClick={onUseDemo}>
            Dùng vườn mẫu
          </button>
        </div>

        {step === 1 ? (
          <div className="ob-body fade-in">
            <div className="ob-badge">Bước 1 / 2 · Làm quen</div>
            <h1>Khu vườn này mang tên ai?</h1>
            <p>Nhịp sẽ chào đón bạn theo ánh nắng từng buổi và đồng hành giữ nhịp tập trung mỗi ngày.</p>

            <label className="field ob-name-field">
              <span>Tên gọi thân mật của bạn</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={24}
                placeholder="Ví dụ: Minh, Linh, An..."
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter') setStep(2);
                }}
              />
            </label>

            <div className="field">
              <span>Mục tiêu tập trung mỗi ngày</span>
              <div className="ob-goals">
                {[
                  { m: 45, t: 'Nhẹ nhàng', d: '45 phút · 2 phiên ngắn' },
                  { m: 60, t: 'Cân bằng', d: '60 phút · Khuyên dùng' },
                  { m: 90, t: 'Đi sâu', d: '90 phút · Tập trung cao' },
                ].map((g) => (
                  <button
                    key={g.m}
                    type="button"
                    className={`ob-goal-opt ${goalMins === g.m ? 'on' : ''}`}
                    onClick={() => setGoalMins(g.m)}
                  >
                    <b className="tnum">{g.m}p</b>
                    <strong>{g.t}</strong>
                    <small>{g.d}</small>
                  </button>
                ))}
              </div>
            </div>

            <div className="ob-foot">
              <button type="button" className="btn pri" onClick={() => setStep(2)}>
                Chọn hạt giống đầu tiên
                <Ic name="arrow-r" />
              </button>
            </div>
          </div>
        ) : (
          <div className="ob-body fade-in">
            <div className="ob-badge">Bước 2 / 2 · Gieo hạt nhà kính</div>
            <h1>Chọn 2–4 thói quen bạn muốn nuôi dưỡng</h1>
            <p>Mỗi thói quen sẽ hóa thành một loài hoa riêng trong nhà kính và lớn dần theo chuỗi ngày của bạn.</p>

            <div className="ob-seed-grid">
              {ONBOARDING_SEEDS.map((seed, idx) => {
                const on = pickedIdx.includes(idx);
                return (
                  <button
                    key={seed.text}
                    type="button"
                    className={`ob-seed ${on ? 'on' : ''}`}
                    onClick={() => toggleIdx(idx)}
                  >
                    <FlowerCrownStandalone sp={seed.species} color={seed.color} size={52} uid={`obSeed${idx}`} />
                    <div>
                      <b>{seed.text}</b>
                      <small>{on ? 'Đã chọn gieo' : 'Chạm để chọn'}</small>
                    </div>
                    <span className="ob-chk">{on ? <Ic name="check" /> : <Ic name="plus" />}</span>
                  </button>
                );
              })}
            </div>

            <label className="field" style={{ marginTop: 14 }}>
              <span>Hoặc tự thêm 1 thói quen riêng của bạn (tùy chọn)</span>
              <input
                type="text"
                value={customHabit}
                onChange={(e) => setCustomHabit(e.target.value)}
                maxLength={40}
                placeholder="Ví dụ: Học tiếng Anh 15 phút..."
              />
            </label>

            <div className="ob-foot">
              <button type="button" className="btn pri" onClick={handleFinish}>
                <Ic name="sprout" />
                Gieo hạt &amp; vào khu vườn của {name.trim() || 'bạn'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
