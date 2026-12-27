import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Button } from '../ui/Button';
import { chiO } from '../ui/chiO';
import { useLocation, useSearchParams } from 'react-router-dom';
import { Icon } from '../components/Icon';
import type { IconName } from '../components/icons';
import { isFresh, sendFeedback, useFeedbackInbox, type MyFeedback } from '../lib/feedbackInbox';
import { MOODS } from '../lib/journal';
import { GUEST_FEEDBACK_MAX_CHARS, type FeedbackKind } from '../lib/supabase';
import { UPDATES, hasUnseenUpdate, latestUpdate, markUpdatesSeen } from '../lib/updates';
import { MOBILE_Q, useMedia } from '../lib/useMedia';
import { useAuth } from '../store/auth';
import { useStore } from '../store/store';
import { Sheet } from '../ui/Sheet';
import { Face } from './journal/parts';
import './recap/base.css';
import './gop-y.css';

const KINDS: Array<{ id: FeedbackKind; label: string; icon: IconName; lab: string; ph: string }> = [
  { id: 'bug', label: 'Báo lỗi', icon: 'flag', lab: 'Lỗi bạn gặp', ph: 'Bạn bấm vào đâu, rồi chuyện gì xảy ra?' },
  { id: 'idea', label: 'Đề xuất', icon: 'spark', lab: 'Đề xuất của bạn', ph: 'Tính năng nào sẽ khiến bạn muốn mở Nhịp mỗi ngày?' },
  { id: 'feeling', label: 'Cảm nhận', icon: 'heart', lab: 'Cảm nhận của bạn', ph: 'Điều gì làm bạn thích, hoặc thấy vướng?' },
];
const KIND_NAME: Record<FeedbackKind, string> = { bug: 'Báo lỗi', idea: 'Đề xuất', feeling: 'Cảm nhận' };
const KIND_ICON: Record<FeedbackKind, IconName> = { bug: 'flag', idea: 'spark', feeling: 'heart' };
const STATUS: Record<MyFeedback['status'], string> = { new: 'Đã nhận', doing: 'Đang làm', done: 'Đã xong' };

const dm = (iso: string) => {
  const d = new Date(iso);
  return `${d.getDate()}/${d.getMonth() + 1}`;
};

/** Hộp thoại "Nhịp vừa cập nhật": dòng thời gian các bản mới. Máy tính ở giữa màn hình, điện thoại là bảng đáy. */
export function UpdatesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const done = () => {
    markUpdatesSeen();
    onClose();
  };
  return (
    <Sheet open={open} onClose={done} title="Nhịp vừa cập nhật" className="gy-upd" mid={480}>
      <ol className="gy-tl">
        {UPDATES.map((u, i) => (
          <li key={u.id} className={i === 0 ? 'new' : undefined}>
            <time>{u.date}</time>
            <b>{u.title}</b>
            <span>{u.body}</span>
            {u.thanks && <em className="gy-thanks">Nhờ góp ý của bạn</em>}
          </li>
        ))}
      </ol>
    </Sheet>
  );
}

function MyList({ items, seenAt }: { items: MyFeedback[]; seenAt: string }) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, 4);
  return (
    <>
      <ul className="gy-list">
        {shown.map((f) => (
          <li key={f.id} className={'gy-fb' + (isFresh(f, seenAt) ? ' fresh' : '')}>
            <span className="ic" aria-hidden="true"><Icon name={KIND_ICON[f.kind]} /></span>
            <p>{f.message}</p>
            <span className={'gy-st ' + f.status}>{STATUS[f.status]}</span>
            <small>
              {dm(f.created_at)} · {KIND_NAME[f.kind]}
              {f.image_path ? ' · có ảnh' : ''}
            </small>
            {f.reply && (
              <div className="gy-reply">
                <b>Nhịp trả lời{f.replied_at ? ` · ${dm(f.replied_at)}` : ''}</b>
                {f.reply}
              </div>
            )}
          </li>
        ))}
      </ul>
      {items.length > 4 && (
        <button type="button" className="gy-more" onClick={() => setAll((v) => !v)}>
          {all ? 'Thu gọn' : `Xem tất cả ${items.length} góp ý ›`}
        </button>
      )}
    </>
  );
}

/** Trang Góp ý (mockup gop-y-trang.html, duyệt 20/12): gửi góp ý · góp ý của bạn · dòng "Mới" mở hộp thoại cập nhật. */
export function GopYPage() {
  const mobile = useMedia(MOBILE_Q);
  const { pathname } = useLocation();
  const [params, setParams] = useSearchParams();
  const user = useAuth((s) => s.user);
  const openAuth = useAuth((s) => s.openAuthModal);
  const say = useStore((s) => s.say);
  const { items, unavailable, seenAt, load, markSeen, prepend } = useFeedbackInbox();
  const userId = user && !user.is_anonymous ? user.id : null;

  const [kem, setKem] = useState(false);
  const [kind, setKind] = useState<FeedbackKind>('idea');
  const [mood, setMood] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  const [image, setImage] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [unseen, setUnseen] = useState(hasUnseenUpdate);
  const fileRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const upOpen = params.get('moi') === '1';
  const k = KINDS.find((x) => x.id === kind) ?? KINDS[1];
  const latest = latestUpdate();
  const preview = useMemo(() => (image ? URL.createObjectURL(image) : null), [image]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  useEffect(() => {
    void load(userId, true);
  }, [userId, load]);
  // rời trang thì coi như đã xem các thay đổi của góp ý (chấm ở menu tắt)
  useEffect(() => () => markSeen(), [markSeen]);

  const openUpdates = (v: boolean) => {
    const next = new URLSearchParams(params);
    if (v) next.set('moi', '1');
    else next.delete('moi');
    setParams(next, { replace: true });
    if (!v) setUnseen(hasUnseenUpdate());
  };

  const send = async () => {
    if (busy) return;
    if (message.trim().length < 3) return chiO(textRef.current);
    setBusy(true);
    setErr(null);
    const r = await sendFeedback({ kind, mood, message, contact, page: pathname, viewport: mobile ? 'mobile' : 'desktop', userId, image });
    setBusy(false);
    if (!r.ok) {
      setErr(r.error ?? 'Chưa gửi được, bạn thử lại nhé.');
      return;
    }
    if (r.item) prepend(r.item);
    else if (userId) void load(userId, true);
    setMessage('');
    setMood(null);
    setImage(null);
    setContact('');
    say(r.localOnly ? 'Đã lưu góp ý trên máy này.' : 'Cảm ơn bạn! Nhịp đã nhận góp ý.');
  };

  const guest = !userId;
  const showMine = !unavailable;

  return (
    <div className="v2pg pg-gopy">
      <div className="v2in">
        <header className="gy-head">
          <h1>Góp ý</h1>
          <p className="d-only">Mỗi góp ý đều được đọc. Bạn thấy được Nhịp đang làm gì với nó.</p>
          {latest && (
            <button type="button" className="gy-news" onClick={() => openUpdates(true)} aria-label={`Nhịp vừa cập nhật: ${latest.title}. Xem các bản cập nhật`}>
              {unseen && <span className="dot" aria-hidden="true" />}
              <span className="k">Mới {latest.date}</span>
              <span className="t">{latest.title}</span>
              <span className="all">{UPDATES.length} bản cập nhật ›</span>
            </button>
          )}
        </header>

        <div className={'gy-grid' + (showMine ? '' : ' one')}>
          <section className="gy-panel" aria-label="Gửi góp ý">
            <h2>Bạn muốn nói gì?</h2>
            <div className="gy-seg" role="group" aria-label="Loại góp ý">
              {KINDS.map((x) => (
                <button key={x.id} type="button" aria-pressed={kind === x.id} onClick={() => setKind(x.id)}>
                  <Icon name={x.icon} />
                  {x.label}
                </button>
              ))}
            </div>

            <div className="gy-lab">Hôm nay dùng Nhịp thấy sao? <span>(không bắt buộc)</span></div>
            <div className="gy-moods" role="group" aria-label="Cảm nhận hôm nay">
              {MOODS.map((m, i) => (
                <button key={m.name} type="button" className="gy-mood" aria-pressed={mood === i}
                  style={{ '--mc': m.color } as CSSProperties} onClick={() => setMood((c) => (c === i ? null : i))}>
                  <Face mood={i} />
                  {m.name}
                </button>
              ))}
            </div>

            <label className="gy-lab" htmlFor="gy-msg">{k.lab}</label>
            <textarea id="gy-msg" ref={textRef} className="gy-text" value={message} placeholder={k.ph}
              maxLength={guest ? GUEST_FEEDBACK_MAX_CHARS : 2000}
              onChange={(e) => { setMessage(e.target.value); if (err) setErr(null); }} />

            {guest ? (
              <input className="gy-contact" type="text" value={contact} maxLength={160} onChange={(e) => setContact(e.target.value)}
                placeholder="Email hoặc @Threads (không bắt buộc)" aria-label="Liên hệ (không bắt buộc)" />
            ) : (
              <div className="gy-extra">
                {image && preview && (
                  <div className="gy-shot">
                    <img src={preview} alt="" />
                    <span className="fn">{image.name}</span>
                    <button type="button" aria-label="Bỏ ảnh" onClick={() => setImage(null)}><Icon name="x" /></button>
                  </div>
                )}
                <button type="button" className="gy-add" onClick={() => fileRef.current?.click()}>
                  <Icon name="image" />
                  {image ? 'Đổi ảnh' : 'Thêm ảnh'}
                </button>
                <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden
                  onChange={(e) => { setImage(e.target.files?.[0] ?? null); e.target.value = ''; }} />
              </div>
            )}

            {err && <p className="gy-err" role="alert">{err}</p>}
            <div className="gy-foot">
              <button type="button" className="gy-hoi" aria-label="Góp ý gửi kèm những gì?" aria-expanded={kem} aria-controls="gy-kem" onClick={() => setKem((v) => !v)}>
                Gửi kèm những gì?
              </button>
              <span id="gy-kem" className={'meta' + (kem ? '' : ' d-only')}>Kèm trang đang dùng và loại máy để Nhịp tìm lỗi nhanh hơn.</span>
              <Button dang={busy} chuDang="Đang gửi…" aria-disabled={message.trim().length < 3 || undefined} onClick={() => void send()}>
                {message.trim().length < 3 ? 'Viết vài chữ để gửi' : 'Gửi góp ý'}
              </Button>
            </div>
          </section>

          {showMine && (
            <section className="gy-panel" aria-label="Góp ý của bạn">
              <h2>Góp ý của bạn</h2>
              {guest ? (
                <div className="gy-empty">
                  <p>Đăng nhập để xem lại góp ý đã gửi, biết Nhịp đang làm tới đâu và đọc câu trả lời.</p>
                  <button type="button" className="u-btn u-btn--quiet" onClick={openAuth}>Đăng nhập</button>
                </div>
              ) : items.length ? (
                <MyList items={items} seenAt={seenAt} />
              ) : (
                <div className="gy-empty">
                  <p>Chưa có góp ý nào. Góp ý đầu tiên của bạn sẽ hiện ở đây, kèm trạng thái và câu trả lời của Nhịp.</p>
                </div>
              )}
            </section>
          )}
        </div>
      </div>
      <UpdatesDialog open={upOpen} onClose={() => openUpdates(false)} />
    </div>
  );
}
