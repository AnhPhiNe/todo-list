from decimal import Decimal
from functools import lru_cache
from typing import Literal
from urllib.parse import urlsplit

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Cấu hình đọc từ biến môi trường hoặc tệp .env. Khóa API chỉ nằm ở đây, không bao giờ trong mã hay trình duyệt."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", env_ignore_empty=True, extra="ignore")

    openai_api_key: SecretStr | None = None
    openai_model: str = "gpt-6.1-terra"
    agent_fake: bool = False  # chỉ khi phát triển: mô hình giả theo luật, không cần khóa
    max_steps: int = Field(default=10, ge=1, le=10)
    # mức suy luận của mô hình (low nhanh và rẻ hơn); để trống thì dùng mặc định của mô hình
    openai_reasoning_effort: str | None = "medium"
    rate_limit: str = "20/minute"
    daily_token_cap: int = 2_000_000
    allowed_origins: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:5190,http://127.0.0.1:5190"
    telemetry_path: str = "logs/telemetry.jsonl"
    # Supabase Auth + Quota chống spam (để trống khi chạy local dev / pytest)
    supabase_url: str | None = None
    supabase_service_role_key: SecretStr | None = None
    ip_hash_salt: SecretStr | None = None
    free_ai_credits: int = 3  # lượt thử của tài khoản mới, khớp mặc định profiles.ai_credits
    max_accounts_per_device: int = Field(default=2, ge=1, le=2)
    ip_daily_ai_limit: int = Field(default=40, ge=1, le=40)
    require_auth: bool = False
    deployment: Literal["local", "beta"] = "local"
    space_id: str | None = None  # Hugging Face tự đặt cho container
    forwarded_allow_ips: str = "127.0.0.1"
    allow_local_paid_ai: bool = False
    max_model_input_bytes: int = Field(default=128_000, ge=4096, le=200_000)
    max_model_output_tokens: int = Field(default=2500, ge=256, le=16_000)
    # Dự trù token cho MỘT ảnh gửi kèm, ở mỗi bước của lượt có ảnh (ảnh đi cùng mọi lần gọi model của lượt đó).
    # Ảnh ≤ 2048 px mỗi cạnh, detail="high": công thức ô 512 px (gpt-4o/gpt-5) tối đa 85 + 170 × 8 = 1445 token;
    # công thức mảnh 32 px tối đa 2500 mảnh (trần của detail high, model mới) hoặc 1536 mảnh × hệ số 2,46 = 3779
    # (model mini cũ). 6144 chừa biên cho model chưa công bố công thức. Từ bước 2 ảnh thường tính giá đệm prompt.
    max_image_input_tokens: int = Field(default=6144, ge=1024, le=20_000)
    input_usd_per_million: Decimal | None = Field(default=None, gt=0, allow_inf_nan=False)
    output_usd_per_million: Decimal | None = Field(default=None, gt=0, allow_inf_nan=False)
    # Giá token đầu vào trúng bộ nhớ đệm; để trống thì tính như giá đầu vào đầy đủ.
    cached_usd_per_million: Decimal | None = Field(default=None, ge=0, allow_inf_nan=False)
    # Giá token đầu vào được ghi vào bộ nhớ đệm (gpt-5.6 trở lên, kể cả gpt-6.1-terra: 1,25 × giá đầu vào với đệm 30 phút).
    # Để trống thì tính 1,25 × giá đầu vào (an toàn cho mọi model: model cũ không thu phí ghi thì chỉ ước cao hơn).
    cache_write_usd_per_million: Decimal | None = Field(default=None, ge=0, allow_inf_nan=False)
    # Trần ngày dùng để kiểm cấu hình lúc khởi động; đặt khớp beta_ai_switch.daily_cap_micros trong Supabase.
    beta_daily_cap_micros: int = Field(default=2_000_000, gt=0)

    @property
    def beta(self) -> bool:
        return self.deployment == "beta" or bool(self.space_id)

    @property
    def origins(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]

    @property
    def auth_enabled(self) -> bool:
        return self.beta or self.require_auth or bool(self.supabase_url or self.supabase_service_role_key)

    def validate_deployment(self) -> None:
        if not self.beta:
            return
        url = urlsplit(self.supabase_url or "")
        if url.scheme != "https" or not url.hostname or url.username or url.password or not self.supabase_service_role_key:
            raise RuntimeError("Beta cần SUPABASE_URL HTTPS và khóa backend Supabase.")
        if self.ip_hash_salt is None or len(self.ip_hash_salt.get_secret_value()) < 24:
            raise RuntimeError("Beta cần IP_HASH_SALT riêng, tối thiểu 24 ký tự.")
        proxies = {entry.strip() for entry in self.forwarded_allow_ips.split(",")}
        if proxies.intersection({"*", "0.0.0.0/0", "::/0"}):
            raise RuntimeError("Chỉ tin địa chỉ proxy đã xác minh ở FORWARDED_ALLOW_IPS.")
        if not self.origins or any(urlsplit(origin).scheme != "https" or not urlsplit(origin).hostname for origin in self.origins):
            raise RuntimeError("Beta cần ALLOWED_ORIGINS là địa chỉ HTTPS của frontend.")
        if not self.agent_fake and (not self.openai_api_key or self.input_usd_per_million is None or self.output_usd_per_million is None):
            raise RuntimeError("Beta chạy model thật cần khóa OpenAI và giá token đã kiểm của model.")
        if not self.agent_fake:
            from .budget import MAX_STEP_SHARE_OF_DAILY_CAP, step_reserve_micros

            if self.cached_usd_per_million is not None and self.input_usd_per_million is not None:
                if self.cached_usd_per_million > self.input_usd_per_million:
                    raise RuntimeError("CACHED_USD_PER_MILLION không được cao hơn INPUT_USD_PER_MILLION.")
            # bước đắt nhất là một bước của lượt có ảnh gửi kèm
            step = step_reserve_micros(self, image=True)
            if step > self.beta_daily_cap_micros * MAX_STEP_SHARE_OF_DAILY_CAP:
                raise RuntimeError(
                    f"Dự trù một bước model ({step} micro-USD) vượt 25% trần ngày ({self.beta_daily_cap_micros}). "
                    "Giảm MAX_MODEL_INPUT_BYTES/MAX_MODEL_OUTPUT_TOKENS/MAX_IMAGE_INPUT_TOKENS hoặc tăng trần ngày."
                )


@lru_cache
def get_settings() -> Settings:
    return Settings()
