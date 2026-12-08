import { useState } from 'react';
import { accountCode } from '../lib/plans';
import { copyText } from '../lib/clipboard';

/** "Mã tài khoản: XXXX-XXXX" kèm nút sao chép, để người dùng gửi cho mình khi liên hệ. */
export function AccountCode({ userId, buttonClass, label = 'Mã tài khoản' }: { userId: string | null | undefined; buttonClass: string; label?: string }) {
  const [state, setState] = useState<'idle' | 'ok' | 'fail'>('idle');
  const code = accountCode(userId);
  if (!code) return null;
  return (
    <div className="acct-code">
      <span>
        {label}: <b>{code}</b>
      </span>
      <button
        type="button"
        className={buttonClass}
        aria-label={`Sao chép mã tài khoản ${code}`}
        onClick={() => {
          void copyText(code).then((ok) => {
            setState(ok ? 'ok' : 'fail');
            window.setTimeout(() => setState('idle'), 1800);
          });
        }}
      >
        {state === 'ok' ? 'Đã chép' : state === 'fail' ? 'Chép tay nhé' : 'Sao chép'}
      </button>
    </div>
  );
}
