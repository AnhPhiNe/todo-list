import { supabase } from './supabase';
import { useAuth } from '../store/auth';

export const CREDIT_CODE_FORMAT = /^NHIP-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

type FailReason = 'format' | 'invalid' | 'rate_limited' | 'not_signed_in' | 'unavailable' | 'error';

export type RedeemResult =
  | { ok: true; added: number; label: string; paid: number; remaining: number }
  | { ok: false; reason: FailReason; message: string };

export interface CreditKeyRecord {
  label: string;
  credits: number;
  codeTail: string;
  redeemedAt: string;
}

export const REDEEM_MESSAGES: Record<FailReason, string> = {
  format: 'Mã có dạng NHIP-XXXX-XXXX-XXXX. Bạn kiểm tra lại nhé.',
  invalid: 'Mã không đúng hoặc đã được dùng.',
  rate_limited: 'Bạn nhập sai nhiều lần, thử lại sau 1 giờ.',
  not_signed_in: 'Bạn cần đăng nhập để nhập mã.',
  unavailable: 'Chưa kết nối được để nhập mã. Bạn thử lại sau nhé.',
  error: 'Chưa nhập được mã lúc này. Bạn thử lại nhé.',
};

/** Bỏ khoảng trắng và viết hoa: " nhip-ab12-cd34-ef56 " -> "NHIP-AB12-CD34-EF56". */
export function normalizeCreditCode(raw: string): string {
  const code = raw.replace(/\s+/g, '').toUpperCase();
  // gõ liền không gạch nối ("NHIP7KQ2XM9D4TFA") cũng nhận, giống máy chủ
  return /^NHIP[A-Z0-9]{12}$/.test(code) ? `NHIP-${code.slice(4, 8)}-${code.slice(8, 12)}-${code.slice(12)}` : code;
}

export function isCreditCode(code: string): boolean {
  return CREDIT_CODE_FORMAT.test(code);
}

const fail = (reason: FailReason): RedeemResult => ({ ok: false, reason, message: REDEEM_MESSAGES[reason] });

/** Nhập mã nạp lượt qua RPC redeem_credit_key; thành công thì đọc lại hồ sơ để số dư cập nhật ngay. */
export async function redeemCreditKey(raw: string): Promise<RedeemResult> {
  const code = normalizeCreditCode(raw);
  if (!isCreditCode(code)) return fail('format');
  if (!supabase) return fail('unavailable');
  try {
    const { data, error } = await supabase.rpc('redeem_credit_key', { p_code: code });
    if (error || !data || typeof data !== 'object') return fail('error');
    const r = data as { ok?: boolean; reason?: string; credits_added?: number; label?: string; paid_credits?: number; remaining?: number };
    if (r.ok !== true) {
      if (r.reason === 'invalid' || r.reason === 'rate_limited' || r.reason === 'not_signed_in') return fail(r.reason);
      return fail('error');
    }
    await useAuth.getState().refreshProfile();
    return {
      ok: true,
      added: typeof r.credits_added === 'number' ? r.credits_added : 0,
      label: typeof r.label === 'string' ? r.label : '',
      paid: typeof r.paid_credits === 'number' ? r.paid_credits : 0,
      remaining: typeof r.remaining === 'number' ? r.remaining : 0,
    };
  } catch {
    return fail('error');
  }
}

/** Lịch sử nạp (mới nhất trước); null khi không đọc được. */
export async function listMyCreditKeys(): Promise<CreditKeyRecord[] | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.rpc('my_credit_keys');
    if (error || !Array.isArray(data)) return null;
    return (data as Array<Record<string, unknown>>).map((r) => ({
      label: typeof r.label === 'string' ? r.label : '',
      credits: typeof r.credits === 'number' ? r.credits : 0,
      codeTail: typeof r.code_tail === 'string' ? r.code_tail : '',
      redeemedAt: typeof r.redeemed_at === 'string' ? r.redeemed_at : '',
    }));
  } catch {
    return null;
  }
}
