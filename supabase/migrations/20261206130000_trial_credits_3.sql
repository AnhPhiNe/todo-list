-- Lượt thử cho tài khoản mới: 5 -> 3 (quyết định 06/12/2026 vì ngân sách beta ~4 USD, xem reports/gia-ban-2026-12/).
-- Chỉ đổi mặc định cột: tài khoản đã có giữ nguyên số lượt. Thưởng góp ý +3 không đổi.
-- Khớp FREE_BETA_CREDITS (src/store/auth.ts) và free_ai_credits (agent/app/config.py).
-- Áp được độc lập với các migration khác; nên áp trước khi deploy app mới để số hiển thị khớp DB.
alter table public.profiles alter column ai_credits set default 3;
