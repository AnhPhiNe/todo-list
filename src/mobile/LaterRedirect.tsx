import { Navigate } from 'react-router-dom';

/** Máy tính đã có Hộp việc và Lịch cho các việc này, nên /de-sau chuyển về Hộp việc. */
export function LaterRedirect() {
  return <Navigate to="/hop-viec" replace />;
}
