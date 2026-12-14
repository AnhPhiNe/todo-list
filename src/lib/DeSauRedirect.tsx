import { Navigate, useLocation } from 'react-router-dom';

/** /de-sau cũ sang Hộp việc: ?tab=done thành ?xem=da-xong, còn lại ?xem=de-sau; giữ ?id=, ?editTask=. */
export function DeSauRedirect() {
  const { search } = useLocation();
  const sp = new URLSearchParams(search);
  const done = sp.get('tab') === 'done';
  sp.delete('tab');
  sp.set('xem', done ? 'da-xong' : 'de-sau');
  return <Navigate to={`/hop-viec?${sp}`} replace />;
}
