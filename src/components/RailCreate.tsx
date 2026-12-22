import { useEffect, useState } from 'react';
import { TaskForm } from './task-form/TaskForm';
import { Icon } from './Icon';

/** Nút "Thêm việc" ở thanh bên: một nút duy nhất mở form việc (phím N gửi sự kiện nhip:add tới đây). */
export function RailCreate() {
  const [inboxOpen, setInboxOpen] = useState(false);

  useEffect(() => {
    const on = () => setInboxOpen(true);
    window.addEventListener('nhip:add', on);
    return () => window.removeEventListener('nhip:add', on);
  }, []);

  return (
    <>
      <div className="rail-create">
        <button type="button" className="rail-add" title="Thêm việc (N)" onClick={() => setInboxOpen(true)}>
          <Icon name="plus" />
          <span>Thêm việc</span>
          <kbd>N</kbd>
        </button>
      </div>
      {inboxOpen && <TaskForm onClose={() => setInboxOpen(false)} />}
    </>
  );
}
