import { Navigate } from 'react-router-dom';

/** Máy tính đã có chế độ Bảng trong Hộp việc (gồm cột Để sau), nên /de-sau chuyển thẳng tới đó. */
export function LaterRedirect() {
  return <Navigate to="/hop-viec?y=c" replace />;
}
