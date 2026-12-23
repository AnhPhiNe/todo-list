import { useEffect, useState } from 'react';
import { greetingName } from '../../lib/greetingName';
import { HANG } from '../../lib/hang';
import { laApp } from '../../lib/laApp';
import { luuTep } from '../../lib/luuTep';
import { useAuth } from '../../store/auth';
import { useStore } from '../../store/store';
import { veThe } from './veThe';

const chiaDuoc = () => {
  try {
    return matchMedia('(pointer:coarse)').matches && navigator.canShare({ files: [new File(['a'], 'a.jpg', { type: 'image/jpeg' })] });
  } catch {
    return false;
  }
};

/** Thẻ khoe hạng: vẽ ngay trên máy, chỉ rời máy khi người dùng tự chia sẻ hoặc lưu. */
export function TheKhoe({ b, onDong }: { b: number; onDong: () => void }) {
  const goi = greetingName(useStore((s) => s.data.settings), useAuth((s) => s.profile));
  const ten = goi === 'bạn' ? 'Tôi' : goi;
  const [doc, setDoc] = useState(true);
  const [anh, setAnh] = useState<{ tep: File; url: string } | null>(null);
  const [loi, setLoi] = useState(false);
  const [lan, setLan] = useState(0);

  useEffect(() => {
    let bo = false;
    let url = '';
    setLoi(false);
    veThe(b, { ten, gio: HANG[b].gio, doc })
      .then((x) => {
        if (bo) return;
        if (!x) throw new Error('empty');
        const tep = new File([x], `nhip-${HANG[b].anh.slice(3)}.jpg`, { type: 'image/jpeg' });
        url = URL.createObjectURL(tep);
        setAnh({ tep, url });
      })
      .catch(() => !bo && setLoi(true));
    return () => {
      bo = true;
      setAnh(null);
      if (url) URL.revokeObjectURL(url);
    };
  }, [b, ten, doc, lan]);

  const luu = () => {
    if (anh) luuTep(anh.tep, anh.tep.name);
  };
  const chia = () => {
    if (anh) navigator.share({ files: [anh.tep] }).catch(() => undefined); // đóng bảng chia sẻ thì thôi
  };
  const chiaSe = chiaDuoc();

  return (
    <div className="hg-khoe">
      <div className={'hg-anh' + (doc ? '' : ' ngang')}>
        {anh && <img key={anh.url} src={anh.url} alt={`Thẻ hạng ${HANG[b].ten} của ${ten}`} />}
        {!anh && <p role="status">{loi ? 'Chưa vẽ được thẻ.' : 'Đang vẽ thẻ…'}</p>}
      </div>
      <div className="hg-ben">
        <h2>Khoe với bạn bè</h2>
        <div className="hg-dang" role="group" aria-label="Dạng ảnh">
          <button type="button" aria-pressed={doc} onClick={() => setDoc(true)}>
            Story
          </button>
          <button type="button" aria-pressed={!doc} onClick={() => setDoc(false)}>
            Bài đăng
          </button>
        </div>
        <div className="hg-nut">
          {loi ? (
            <button type="button" className="u-btn u-btn--primary" onClick={() => setLan((n) => n + 1)}>
              Vẽ lại
            </button>
          ) : (
            <>
              {chiaSe && (
                <button type="button" className="u-btn u-btn--primary" disabled={!anh} onClick={chia}>
                  Chia sẻ
                </button>
              )}
              {/* trong app, bảng chia sẻ của điện thoại đã có mục lưu ảnh */}
              {!(chiaSe && laApp()) && (
                <button type="button" className={`u-btn ${chiaSe ? 'u-btn--quiet' : 'u-btn--primary'}`} disabled={!anh} onClick={luu}>
                  Lưu ảnh
                </button>
              )}
            </>
          )}
          <button type="button" className="u-btn u-btn--text" onClick={onDong}>
            Xong
          </button>
        </div>
      </div>
    </div>
  );
}
