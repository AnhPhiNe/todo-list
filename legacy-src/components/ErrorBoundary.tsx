import { Component, type ErrorInfo, type ReactNode } from 'react';
import { STORE_KEY } from '../utils/storage';

interface State {
  hasError: boolean;
  errorMsg: string;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false, errorMsg: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, errorMsg: error?.message || 'Đã xảy ra lỗi không mong muốn.' };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Nhip ErrorBoundary caught:', error, info);
  }

  handleRescueDownload = () => {
    try {
      const raw = localStorage.getItem(STORE_KEY) || '{}';
      const blob = new Blob([raw], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nhip-cuu-ho-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
  };

  handleSafeReset = () => {
    try {
      localStorage.removeItem(STORE_KEY);
    } catch {
      // ignore
    }
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          padding: 24,
          background: '#fbf3e4',
          color: '#162d20',
          fontFamily: "'DM Sans', system-ui, sans-serif",
        }}
      >
        <div
          style={{
            maxWidth: 520,
            width: '100%',
            padding: '28px 30px',
            borderRadius: 28,
            background: '#fffdf7',
            border: '1.5px solid rgba(22,45,32,0.16)',
            boxShadow: '0 22px 44px -22px rgba(22,45,32,0.28)',
          }}
        >
          <h2 style={{ fontFamily: "'Bricolage Grotesque', sans-serif", fontSize: '1.5rem', marginBottom: 8 }}>
            Khu vườn Nhịp tạm vấp một lỗi nhỏ
          </h2>
          <p style={{ fontSize: '0.92rem', color: '#354e40', marginBottom: 16 }}>
            Dữ liệu cục bộ của bạn vẫn an toàn trên trình duyệt. Hãy tải ngay file sao lưu JSON bên dưới trước khi làm mới lại ứng dụng.
          </p>
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 12,
              background: '#f2eadb',
              fontSize: '0.78rem',
              marginBottom: 18,
              wordBreak: 'break-word',
            }}
          >
            {this.state.errorMsg}
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={this.handleRescueDownload}
              style={{
                padding: '10px 18px',
                borderRadius: 99,
                background: '#1c7d4b',
                color: '#fff',
                fontWeight: 700,
                cursor: 'pointer',
                border: 0,
              }}
            >
              Tải bản cứu hộ dữ liệu (.json)
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                padding: '10px 16px',
                borderRadius: 99,
                background: '#162d20',
                color: '#faf3e5',
                fontWeight: 700,
                cursor: 'pointer',
                border: 0,
              }}
            >
              Thử tải lại trang
            </button>
            <button
              type="button"
              onClick={this.handleSafeReset}
              style={{
                padding: '10px 16px',
                borderRadius: 99,
                background: '#fff1ec',
                color: '#d94826',
                fontWeight: 700,
                cursor: 'pointer',
                border: '1px solid #f3b5a3',
              }}
            >
              Khởi tạo lại mặc định
            </button>
          </div>
        </div>
      </div>
    );
  }
}
