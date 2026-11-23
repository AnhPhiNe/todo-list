from functools import lru_cache

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Cấu hình đọc từ biến môi trường hoặc tệp .env. Khóa API chỉ nằm ở đây, không bao giờ trong mã hay trình duyệt."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    openai_api_key: SecretStr | None = None
    openai_model: str = "gpt-6.1-terra"
    agent_fake: bool = False  # chỉ khi phát triển: mô hình giả theo luật, không cần khóa
    max_steps: int = 10
    # mức suy luận của mô hình (low nhanh và rẻ hơn); để trống thì dùng mặc định của mô hình
    openai_reasoning_effort: str | None = "medium"
    rate_limit: str = "20/minute"
    daily_token_cap: int = 2_000_000
    allowed_origins: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:5190,http://127.0.0.1:5190"

    @property
    def origins(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
