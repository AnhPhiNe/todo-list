import { useEffect, useState } from 'react';
import type { Habit } from '../types';
import { HCOLS, SPECIES_META } from '../utils/dates';
import { FlowerCrownStandalone } from './BotanicalArt';
import { Ic } from './IconSprite';

export function HabitEditModal({
  habit,
  onClose,
  onSave,
}: {
  habit: Habit | null;
  onClose: () => void;
  onSave: (id: number, patch: Pick<Habit, 'text' | 'short' | 'species' | 'color'>) => void;
}) {
  const [text, setText] = useState('');
  const [short, setShort] = useState('');
  const [species, setSpecies] = useState<0 | 1 | 2 | 3>(0);
  const [color, setColor] = useState<string>(HCOLS[0]);

  useEffect(() => {
    if (!habit) return;
    setText(habit.text);
    setShort(habit.short);
    setSpecies(habit.species);
    setColor(habit.color);
  }, [habit]);

  useEffect(() => {
    if (!habit) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [habit, onClose]);

  if (!habit) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Chỉnh sửa thói quen" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h3>Chăm chỉnh loài hoa</h3>
            <p>Đổi tên, chọn loài hoa và sắc màu hiển thị trong nhà kính</p>
          </div>
          <button type="button" className="modal-x" onClick={onClose} aria-label="Đóng">
            <Ic name="x" />
          </button>
        </div>

        <form
          className="modal-form"
          onSubmit={(e) => {
            e.preventDefault();
            const cleanText = text.trim();
            if (!cleanText) return;
            const cleanShort = short.trim() || cleanText.split(' ').slice(0, 2).join(' ').slice(0, 12);
            onSave(habit.id, { text: cleanText, short: cleanShort, species, color });
            onClose();
          }}
        >
          <div className="modal-preview">
            <FlowerCrownStandalone sp={species} color={color} size={96} uid="editPrev" />
            <div>
              <b>{text.trim() || 'Thói quen mới'}</b>
              <span>{SPECIES_META[species].name} · {SPECIES_META[species].desc}</span>
            </div>
          </div>

          <div className="modal-grid">
            <label className="field">
              <span>Tên thói quen</span>
              <input
                type="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={40}
                required
                placeholder="Ví dụ: Thiền 10 phút"
              />
            </label>
            <label className="field">
              <span>Nhãn ngắn trên thẻ gỗ</span>
              <input
                type="text"
                value={short}
                onChange={(e) => setShort(e.target.value)}
                maxLength={14}
                placeholder="Ví dụ: Thiền"
              />
            </label>
          </div>

          <div className="field">
            <span>Chọn loài hoa trong nhà kính</span>
            <div className="species-grid">
              {SPECIES_META.map((sp) => (
                <button
                  key={sp.id}
                  type="button"
                  className={`sp-pick ${species === sp.id ? 'on' : ''}`}
                  onClick={() => setSpecies(sp.id)}
                >
                  <FlowerCrownStandalone sp={sp.id} color={color} size={48} uid={`spOpt${sp.id}`} />
                  <b>{sp.name}</b>
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <span>Chọn sắc màu hoa &amp; con dấu</span>
            <div className="sws">
              {HCOLS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`sw ${color === c ? 'on' : ''}`}
                  style={{ background: c }}
                  onClick={() => setColor(c)}
                  aria-label="Chọn màu hoa"
                />
              ))}
            </div>
          </div>

          <div className="modal-foot">
            <button type="button" className="foot-btn" onClick={onClose}>Hủy</button>
            <button type="submit" className="add-go">
              <Ic name="check" />
              Lưu thay đổi
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
