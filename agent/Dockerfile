FROM python:3.11-slim

WORKDIR /srv
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
# Sau proxy của nền tảng (Render, Fly…) cần tin X-Forwarded-For để giới hạn lượt theo người dùng thật.
# Đặt thành địa chỉ proxy cụ thể nếu nền tảng cho biết; "*" chỉ an toàn khi máy chủ không lộ trực tiếp ra Internet.
ENV FORWARDED_ALLOW_IPS="*"

COPY pyproject.toml ./
COPY app ./app
RUN pip install --no-cache-dir .

# Khóa và cấu hình truyền qua biến môi trường khi chạy, không bao giờ nằm trong ảnh
RUN useradd -m agent
USER agent
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers"]
