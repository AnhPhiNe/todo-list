FROM python:3.11-slim

WORKDIR /srv
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
# Mặc định 127.0.0.1 chống giả mạo X-Forwarded-For khi lộ trực tiếp ra Internet.
# Khi triển khai sau proxy tin cậy (Render, Fly, Railway…), ghi đè FORWARDED_ALLOW_IPS bằng địa chỉ/dải proxy qua biến môi trường.
ENV FORWARDED_ALLOW_IPS="127.0.0.1"

COPY pyproject.toml ./
COPY app ./app
RUN pip install --no-cache-dir .

# Khóa và cấu hình truyền qua biến môi trường khi chạy, không bao giờ nằm trong ảnh
RUN useradd -m agent
USER agent
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers"]
