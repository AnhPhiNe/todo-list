import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { PrivacyPolicyPage, TermsPage } from './LegalPages';

afterEach(() => {
  cleanup();
});

function renderRoute(path: '/chinh-sach-rieng-tu' | '/dieu-khoan') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/chinh-sach-rieng-tu" element={<PrivacyPolicyPage />} />
        <Route path="/dieu-khoan" element={<TermsPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('LegalPages', () => {
  it('hiển thị Chính sách riêng tư với đầy đủ mục cốt lõi và liên kết quay lại', () => {
    renderRoute('/chinh-sach-rieng-tu');

    expect(screen.getByRole('heading', { level: 1, name: 'Chính sách riêng tư' })).toBeInTheDocument();
    const back = screen.getByRole('link', { name: '← Quay lại Nhịp' });
    expect(back).toHaveAttribute('href', '/hom-nay');
    expect(screen.getByRole('link', { name: 'Điều khoản sử dụng' })).toHaveAttribute('href', '/dieu-khoan');

    expect(screen.getByText(/localStorage/)).toBeInTheDocument();
    expect(screen.getByText(/Supabase Auth/)).toBeInTheDocument();
    expect(screen.getByText(/Nhật ký không bao giờ được gửi cho Trợ lý AI/)).toBeInTheDocument();
    expect(screen.getByText(/LangSmith/, { selector: 'h2' })).toBeInTheDocument();
    expect(screen.getByText(/ghi lại ở/)).toHaveTextContent(/14 ngày/);
    expect(screen.getByText(/ghi lại ở/)).not.toHaveTextContent(/ẩn danh/);
    expect(screen.getByText(/máy chủ Trợ lý và/)).toHaveTextContent(/OpenAI/);
    expect(screen.getByText(/calendar|Calendar/, { selector: 'h2' })).toBeInTheDocument();
    expect(screen.getByText(/Vercel Analytics để đếm lượt truy cập/)).toBeInTheDocument();
    expect(screen.getByText(/XÓA/)).toBeInTheDocument();
  });

  it('hiển thị Điều khoản sử dụng với các gói Nhẹ, Pro, hoàn tiền và liên kết quay lại', () => {
    renderRoute('/dieu-khoan');

    expect(screen.getByRole('heading', { level: 1, name: 'Điều khoản sử dụng' })).toBeInTheDocument();
    const back = screen.getByRole('link', { name: '← Quay lại Nhịp' });
    expect(back).toHaveAttribute('href', '/hom-nay');
    expect(screen.getByRole('link', { name: 'Chính sách riêng tư' })).toHaveAttribute('href', '/chinh-sach-rieng-tu');

    expect(screen.getByText(/Gói Nhẹ/)).toBeInTheDocument();
    expect(screen.getByText(/29\.000đ/)).toBeInTheDocument();
    expect(screen.getByText(/Gói Pro/)).toBeInTheDocument();
    expect(screen.getByText(/59\.000đ/)).toBeInTheDocument();
    expect(screen.getByText(/Chưa dùng lượt nào, trong 7 ngày/)).toBeInTheDocument();
    expect(screen.getByText(/XÓA/)).toBeInTheDocument();
  });
});
