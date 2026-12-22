import { useEffect, useRef, useState } from 'react';
import { canImportGuestData, hasContent, importGuestData } from '../lib/cloudSync';
import { describeGuest, guestSummary, type GuestSummary } from '../lib/guestImport';
import { setGuestImportOpen } from '../lib/guestImportOpen';
import { useAuth } from '../store/auth';
import { readGuestData, useStore } from '../store/store';
import { workspaceKey } from '../store/workspace';
import { useDialogFocus } from './useDialogFocus';

const LATER_KEY = 'nhip-guest-import-later';

function choseLater(userId: string): boolean {
  try {
    return localStorage.getItem(workspaceKey(LATER_KEY, userId)) === '1';
  } catch {
    return false;
  }
}

function rememberLater(userId: string): void {
  try {
    localStorage.setItem(workspaceKey(LATER_KEY, userId), '1');
  } catch {
    /* không lưu được thì lần mở sau hỏi lại */
  }
}

/**
 * Đăng nhập vào tài khoản còn trống mà máy này có dữ liệu khách: mời nhập ngay.
 * Chỉ nhập được khi tài khoản còn trống, nên là hộp thoại phải chọn trước khi thêm việc mới. Không bao giờ tự nhập.
 */
export function GuestImportPrompt() {
  const userId = useAuth((s) => s.user?.id ?? null);
  const sync = useAuth((s) => s.syncState);
  const data = useStore((s) => s.data);
  const say = useStore((s) => s.say);
  const [offer, setOffer] = useState<{ userId: string; summary: GuestSummary } | null>(null);
  // App gắn lại cây giao diện khi đổi tài khoản, nên mỗi tài khoản có một lần quyết định riêng
  const decided = useRef(false);

  // Chỉ quyết định một lần, ở lần đồng bộ xong đầu tiên: giữa phiên mà tài khoản trống trở lại (xóa hết, Hoàn tác)
  // thì không bật hộp thoại bất ngờ. Đã mời rồi thì đồng bộ chạy lại ở nền không đóng hộp thoại.
  useEffect(() => {
    if (decided.current || !userId || sync !== 'synced') return;
    decided.current = true;
    if (!canImportGuestData(data) || choseLater(userId)) return;
    const guest = readGuestData();
    const summary = guest && guestSummary(guest);
    if (summary) setOffer({ userId, summary });
  }, [userId, sync, data]);

  // đã nhập, hoặc dữ liệu từ thiết bị khác vừa về: lời mời hết giá trị
  const filled = hasContent(data);
  useEffect(() => {
    if (filled) setOffer(null);
  }, [filled]);

  const open = Boolean(offer && offer.userId === userId && sync !== 'conflict' && !filled);

  const later = () => {
    if (!offer) return;
    rememberLater(offer.userId);
    setOffer(null);
    say('Khi tài khoản còn trống, bạn vẫn nhập được trong Cài đặt.');
  };
  // báo cho dải Bắt đầu: hộp đang mở thì dải ẩn, đóng thì hiện lại
  useEffect(() => {
    setGuestImportOpen(open);
    return () => setGuestImportOpen(false);
  }, [open]);
  const dialog = useDialogFocus(open, later);
  if (!open || !offer) return null;

  return (
    <div className="gi-wrap">
      <div ref={dialog} className="nmod nmod-sm gi-sheet" role="dialog" tabIndex={-1} aria-modal="false" aria-labelledby="gi-title">
        <div className="nmod-h">
          <h3 id="gi-title">Nhập dữ liệu có sẵn trên máy?</h3>
        </div>
        <div className="nmod-b">
          <div className="nmod-card guest-import">
            <p>
              Trước khi đăng nhập, máy này có <b>{describeGuest(offer.summary)}</b>. Tài khoản của bạn đang trống.
            </p>
            {offer.summary.includesSample && <p>Trong đó có cả dữ liệu mẫu bạn đã xem thử, phần này cũng được nhập.</p>}
            <p>Chỉ nhập được khi tài khoản còn trống. Dữ liệu nhập vào, kể cả Nhật ký, sẽ được đồng bộ lên tài khoản. Máy dùng chung thì hãy chắc đây là dữ liệu của bạn.</p>
            <div className="nmod-acts">
              <button
                type="button"
                className="b w"
                disabled={sync !== 'synced'}
                onClick={() => {
                  if (!importGuestData()) say('Chưa nhập được dữ liệu. Hãy kiểm tra trạng thái đồng bộ.');
                }}
              >
                Nhập vào tài khoản
              </button>
              <button type="button" className="b" onClick={later}>
                Để sau
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
