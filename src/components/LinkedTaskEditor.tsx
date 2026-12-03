import { useSearchParams } from 'react-router-dom';
import { useStore } from '../store/store';
import { TaskEditor } from './TaskEditor';

export default function LinkedTaskEditor({ mobile }: { mobile: boolean }) {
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
  return <TaskEditor key={task.id} taskId={task.id} variant={mobile ? 'sheet' : 'dialog'} onClose={close} />;
}
