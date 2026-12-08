FROM python:3.11-slim

WORKDIR /srv
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=7860 \
    DEPLOYMENT=beta \
    FORWARDED_ALLOW_IPS="127.0.0.1"

# Khóa và cấu hình truyền qua biến môi trường / HF Space Secrets khi chạy, không bao giờ nằm trong ảnh.
# Trên HF Spaces / Render production, bắt buộc đặt FORWARDED_ALLOW_IPS thành IP/CIDR proxy nội bộ đã được nền tảng xác nhận.
COPY pyproject.toml ./
COPY app ./app
RUN pip install --no-cache-dir . && \
    useradd -m -u 1000 user && \
    mkdir -p /srv/logs && \
    chown -R user:user /srv

USER user
EXPOSE 7860
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-7860} --proxy-headers --forwarded-allow-ips=\"${FORWARDED_ALLOW_IPS:-127.0.0.1}\""]
