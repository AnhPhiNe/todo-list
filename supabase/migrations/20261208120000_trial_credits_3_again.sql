-- Lượt thử của tài khoản mới: 4 -> 3 (08/12/2026). Tài khoản đã có giữ nguyên số lượt.
-- Khớp FREE_BETA_CREDITS (src/store/auth.ts) và free_ai_credits (agent/app/config.py).
alter table public.profiles alter column ai_credits set default 3;
