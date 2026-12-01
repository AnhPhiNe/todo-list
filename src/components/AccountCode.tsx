import { useState } from 'react';
import { accountCode } from '../lib/plans';

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* thử cách dự phòng */
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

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
