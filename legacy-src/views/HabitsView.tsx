import { useState, type CSSProperties } from 'react';
import type { Habit, HabitStage } from '../types';
import {
  addDays,
  dateKey,
  getBestStreak,
  getFreezesUsedLast7Days,
  getHabitStage,
  getStreak,
  getTodayDate,
  getTodayKey,
  HCOLS,
  isHabitDoneOrFrozen,
  WD,
} from '../utils/dates';
import { ConservatorySvg, MiniVineSvg, StampSvg } from '../components/BotanicalArt';
import { HabitEditModal } from '../components/HabitEditModal';
import { Ic } from '../components/IconSprite';

function StreakBadge({ st }: { st: HabitStage }) {
  if (!st.s) {
    return (
      <div className="stk-b z" title="Chưa có chuỗi — chạm ô Hôm nay để bắt đầu">
        <b className="tnum">0</b>
        <span>ngày</span>
      </div>
    );
  }
  if (st.s >= 7) {
    return (
      <div className="stk-b gold" title={`Chuỗi vàng ${st.s} ngày liên tiếp!`}>
        <b className="tnum"><Ic name="flame" />{st.s}</b>
        <span>ngày</span>
      </div>
    );
  }
  return (
    <div className={`stk-b live ${st.st === 'bud' ? 'risk' : ''}`} title={`Chuỗi ${st.s} ngày liên tiếp`}>
      <b className="tnum"><Ic name="flame" />{st.s}</b>
      <span>ngày</span>
    </div>
  );
}

export function HabitsView({
  habits,
  lastAnim,
  onToggleHabitDay,
  onToggleFreezeToday,
  onAddHabit,
  onEditHabit,
  onDeleteHabit,
}: {
  habits: Habit[];
  lastAnim: { id: number; dk: string; ts: number } | null;
  onToggleHabitDay: (habitId: number, dk: string) => void;
  onToggleFreezeToday?: (habitId: number) => void;
  onAddHabit: (text: string, color: string) => void;
  onEditHabit: (id: number, patch: Pick<Habit, 'text' | 'short' | 'species' | 'color'>) => void;
  onDeleteHabit: (id: number) => void;
}) {
  const [view, setView] = useState<'week' | 'freq'>('week');
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState<string>(HCOLS[1]);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);
  const [showLegend, setShowLegend] = useState(false);

  const td = getTodayDate();
  const tk = getTodayKey();
  const d7 = [...Array(7)].map((_, i) => addDays(td, i - 6));
  const d28 = [...Array(28)].map((_, i) => addDays(td, i - 27));
  const doneToday = habits.filter((h) => h.log[tk]).length;
  const total = habits.length;
  const best = habits.reduce((m, h) => Math.max(m, getStreak(h)), 0);
  const nowTs = Date.now();

  return (
    <section className="sec-view fade-in" aria-label="Nhà kính Thói quen">
      <div className="sec-h">
        <div>
          <h2>Nhà kính thói quen</h2>
          <p>Đóng dấu mực ở sổ hoặc chạm trực tiếp vào từng loài cây trong nhà kính để tưới hôm nay</p>
        </div>
        <div className="vseg" role="tablist" aria-label="Chế độ xem thói quen">
          <button type="button" className={`vseg-btn ${view === 'week' ? 'on' : ''}`} onClick={() => setView('week')}>
            <Ic name="cal" /> 7 ngày gần nhất
          </button>
          <button type="button" className={`vseg-btn ${view === 'freq' ? 'on' : ''}`} onClick={() => setView('freq')}>
            <Ic name="grid" /> Tần suất 28 ngày
          </button>
        </div>
      </div>

      <div className="m1-wrap">
        <div className="m1-conservatory">
          <div className="m1-c-beams" />
          <div className="m1-c-head">
            <div className="m1-c-title">
              <b>Nhà kính hôm nay</b>
              <span className="m1-c-sub">
                {doneToday === total && total > 0
                  ? 'Nở rộ 100% — đôi bướm vừa ghé thăm!'
                  : `${doneToday}/${total} loài hoa đang nở rộ`}
              </span>
              <button
                type="button"
                className={`m1-evo-info ${showLegend ? 'on' : ''}`}
                onClick={() => setShowLegend((v) => !v)}
                title="Xem 5 cấp tiến hóa hoa theo chuỗi ngày"
              >
                <Ic name="info" /> 5 cấp tiến hóa
              </button>
            </div>
            <div className="m1-c-stats tnum">
              <span><strong>{doneToday}/{total}</strong> <small>hôm nay</small></span>
              <span><strong style={{ color: 'var(--coral)' }}>{best}</strong> <small>ngày chuỗi đỉnh</small></span>
            </div>
          </div>

          {showLegend && (
            <div className="m1-evo-bar fade-in">
              <span><b>0d:</b> Khát nước</span>
              <span><b>Hôm qua:</b> Nụ chờ nối</span>
              <span><b>1–2d:</b> Mới hé nở</span>
              <span><b>3–6d:</b> Nở rộ</span>
              <span className="gold"><b>7+d:</b> Hoàng Kim (bông phụ + ánh sao)</span>
            </div>
          )}

          <ConservatorySvg
            habits={habits}
            lastAnim={lastAnim}
            onToggleToday={(id) => onToggleHabitDay(id, tk)}
            uid="m1MainGlow"
          />
        </div>

        <div className="m1-sheet">
          {!total ? (
            <div className="empty-txt">Chưa có thói quen nào — gieo hạt giống đầu tiên ở thanh bên dưới nhé.</div>
          ) : view === 'week' ? (
            <>
              <div className="m1-head-7">
                <span>Chuỗi &amp; Thói quen</span>
                <div className="m1-days-head">
                  {d7.map((d, i) => (
                    <span key={i} className={i === 6 ? 'td-h' : ''}>
                      {i === 6 ? 'Hôm nay' : WD[d.getDay()]}
                    </span>
                  ))}
                </div>
                <span>Nhịp tuần</span>
              </div>

              {habits.map((h) => {
                const st = getHabitStage(h);
                const wkDone = d7.filter((d) => isHabitDoneOrFrozen(h, dateKey(d))).length;
                const todayOn = !!h.log[tk];
                const todayFrozen = Boolean(!todayOn && h.freezeLog?.[tk]);
                const freezesUsed = getFreezesUsedLast7Days(h);
                const canFreezeToday = Boolean(onToggleFreezeToday && !todayOn && (todayFrozen || (st.s >= 3 && freezesUsed < 1)));

                return (
                  <div key={h.id} className="m1-row-7" style={{ '--hc': h.color } as CSSProperties}>
                    <div className="m1-id">
                      <StreakBadge st={st} />
                      <div className="m1-id-txt">
                        <b>{h.text}</b>
                        <div className="m1-id-sub">
                          {st.st === 'bud' ? (
                            <div className="m1-sub-acts">
                              <button
                                type="button"
                                className="m1-keep-btn"
                                onClick={() => onToggleHabitDay(h.id, tk)}
                                title="Chạm để nối chuỗi ngay hôm nay"
                              >
                                + Nối ngày {st.s + 1}
                              </button>
                              {canFreezeToday && (
                                <button
                                  type="button"
                                  className="m1-freeze-btn"
                                  onClick={() => onToggleFreezeToday?.(h.id)}
                                  title="Dùng 1 ngày nghỉ dưỡng (1 lần/tuần) để giữ nguyên hoa và không gãy chuỗi"
                                >
                                  <Ic name="shield" /> Nghỉ dưỡng
                                </button>
                              )}
                            </div>
                          ) : todayFrozen ? (
                            <div className="m1-sub-acts">
                              <small className="frozen-lbl">Đã giữ chuỗi hôm nay</small>
                              <button
                                type="button"
                                className="m1-freeze-btn on"
                                onClick={() => onToggleFreezeToday?.(h.id)}
                                title="Bỏ trạng thái nghỉ dưỡng hôm nay"
                              >
                                Bỏ nghỉ dưỡng
                              </button>
                            </div>
                          ) : (
                            <small>{st.lbl}</small>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="m1-days-track">
                      {d7.map((d, i) => {
                        const k = dateKey(d);
                        const on = !!h.log[k];
                        const isFrozen = Boolean(!on && h.freezeLog?.[k]);
                        const activeDay = on || isFrozen;
                        const isTd = i === 6;
                        const prevOn = i > 0 && isHabitDoneOrFrozen(h, dateKey(d7[i - 1]));
                        const nextOn = i < 6 && isHabitDoneOrFrozen(h, dateKey(d7[i + 1]));
                        const fresh = Boolean(on && lastAnim && lastAnim.id === h.id && lastAnim.dk === k && nowTs - lastAnim.ts < 950);
                        const rot = ((h.id * 7 + i * 13) % 13) - 6;
                        const ribCls = activeDay
                          ? prevOn && nextOn
                            ? 'r-mid'
                            : !prevOn && nextOn
                              ? 'r-start'
                              : prevOn && !nextOn
                                ? 'r-end'
                                : 'r-solo'
                          : '';
                        const showBridge = i === 5 && activeDay && !todayOn && !todayFrozen;

                        return (
                          <div key={k} className="m1-slot">
                            {ribCls && <span className={`m1-rib ${ribCls}`} aria-hidden="true" />}
                            {showBridge && <span className="m1-bridge" aria-hidden="true" />}
                            <button
                              type="button"
                              className={`m1-cell ${isTd ? 'td' : ''}`}
                              onClick={() => onToggleHabitDay(h.id, k)}
                              title={`${isTd ? 'Hôm nay' : WD[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1} (${on ? 'Đã đóng dấu' : isFrozen ? 'Nghỉ dưỡng giữ chuỗi' : 'Chạm để đóng dấu'})`}
                            >
                              {on ? (
                                <>
                                  <StampSvg species={h.species} fresh={fresh} rot={rot} />
                                  {fresh && <span className="ink-rip" />}
                                </>
                              ) : isFrozen ? (
                                <span className="m1-freeze-stamp" title="Ngày nghỉ dưỡng giữ chuỗi">
                                  <Ic name="shield" />
                                </span>
                              ) : isTd ? (
                                <>
                                  <span className={`m1-td-ring ${prevOn ? 'pulse' : ''}`} />
                                  <span className="m1-ghost" aria-hidden="true"><StampSvg species={h.species} rot={rot} /></span>
                                </>
                              ) : (
                                <>
                                  <span className="m1-dot" />
                                  <span className="m1-ghost" aria-hidden="true"><StampSvg species={h.species} rot={rot} /></span>
                                </>
                              )}
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    <div className="m1-vine">
                      <MiniVineSvg cnt={wkDone} col="var(--hc-vis)" />
                      <span className={`m1-wk-pill tnum ${wkDone === 7 ? 'full' : ''}`}>
                        {wkDone === 7 && <Ic name="star-f" />}
                        {wkDone}/7
                      </span>
                    </div>

                    <div className="h-row-acts">
                      <button type="button" className="h-act" onClick={() => setEditingHabit(h)} title="Chỉnh sửa loài hoa & tên">
                        <Ic name="edit" />
                      </button>
                      <button type="button" className="h-act del" onClick={() => onDeleteHabit(h.id)} title="Xóa thói quen">
                        <Ic name="x" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </>
          ) : (
            <>
              <div className="m1-head-28">
                <span>Chuỗi &amp; Thói quen</span>
                <span>Tần suất duy trì 28 ngày (bấm từng ô để chỉnh)</span>
                <span>Tỉ lệ &amp; Kỷ lục</span>
              </div>

              {habits.map((h) => {
                const cnt28 = d28.filter((d) => h.log[dateKey(d)]).length;
                const pct28 = Math.round((cnt28 / 28) * 100);
                const rec = getBestStreak(h, 28);
                const st = getHabitStage(h);
                return (
                  <div key={h.id} className="m1-row-28" style={{ '--hc': h.color } as CSSProperties}>
                    <div className="m1-id">
                      <StreakBadge st={st} />
                      <div className="m1-id-txt">
                        <b>{h.text}</b>
                        <div className="m1-id-sub"><small>{cnt28}/28 ngày duy trì</small></div>
                      </div>
                    </div>

                    <div className="heat28">
                      {d28.map((d, i) => {
                        const k = dateKey(d);
                        const on = !!h.log[k];
                        const isTd = i === 27;
                        return (
                          <button
                            key={k}
                            type="button"
                            className={`h28-tile ${on ? 'on' : ''} ${isTd ? 'td' : ''}`}
                            onClick={() => onToggleHabitDay(h.id, k)}
                            title={`${isTd ? 'Hôm nay' : WD[d.getDay()]} · ${d.getDate()}/${d.getMonth() + 1} (${on ? 'Đã làm' : 'Chưa làm'})`}
                          />
                        );
                      })}
                    </div>

                    <div className="m1-28-stat tnum">
                      <big>{pct28}%</big>
                      <small>Kỷ lục {rec} ngày</small>
                    </div>

                    <div className="h-row-acts">
                      <button type="button" className="h-act" onClick={() => setEditingHabit(h)} title="Chỉnh sửa loài hoa & tên">
                        <Ic name="edit" />
                      </button>
                      <button type="button" className="h-act del" onClick={() => onDeleteHabit(h.id)} title="Xóa thói quen">
                        <Ic name="x" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>

        <form
          className="m1-add-foot"
          onSubmit={(e) => {
            e.preventDefault();
            const clean = newName.trim();
            if (!clean) return;
            onAddHabit(clean, newColor);
            setNewName('');
          }}
        >
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="+ Gieo thói quen mới vào nhà kính... (ví dụ: Uống 2L nước, Chạy bộ 15p)"
            maxLength={40}
            autoComplete="off"
          />
          <div className="sws">
            {HCOLS.map((c) => (
              <button
                key={c}
                type="button"
                className={`sw ${newColor === c ? 'on' : ''}`}
                style={{ background: c }}
                onClick={() => setNewColor(c)}
                aria-label="Chọn màu hoa"
              />
            ))}
          </div>
          <button type="submit" className="add-go">
            <Ic name="plus" /> Gieo hạt
          </button>
        </form>
      </div>

      <HabitEditModal habit={editingHabit} onClose={() => setEditingHabit(null)} onSave={onEditHabit} />
    </section>
  );
}
