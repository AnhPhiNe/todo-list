import { useSearchParams } from 'react-router-dom';
import { useStore } from '../store/store';
import { TaskForm } from './task-form/TaskForm';

export default function LinkedTaskEditor(_props: { mobile?: boolean }) {
  const [params, setParams] = useSearchParams();
  const id = params.get('editTask');
  const task = useStore((s) => s.data.tasks.find((item) => item.id === id));
  if (!task) return null;
  const close = () => {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.delete('editTask');
      return next;
    }, { replace: true });
  };
  return <TaskForm key={task.id} taskId={task.id} onClose={close} />;
}
