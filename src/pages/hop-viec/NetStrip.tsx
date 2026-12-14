import { HI } from './icons';
import { useAuth } from '../../store/auth';
import { useSaveHealth } from '../../store/saveHealth';
import { useStore } from '../../store/store';

/** Dải trạng thái lưu và đồng bộ (chỉ đọc): ngoại tuyến, chưa lưu được, đang đồng bộ. Không đổi logic đồng bộ. */
export function NetStrip() {
  const failed = useSaveHealth((s) => s.failed);
  const pending = useStore((s) => s.cloudPending);
  const sync = useAuth((s) => s.syncState);
  const online = typeof navigator === 'undefined' ? true : navigator.onLine;
  if (failed) return <p className="hv-net fail" role="status"><HI name="cloudOff" size={16} />Chưa lưu được thay đổi trên máy này</p>;
  if (!online) return <p className="hv-net off" role="status"><HI name="cloudOff" size={16} />Đang ngoại tuyến{pending ? ' · có thay đổi chờ gửi' : ' · vẫn ghi việc bình thường'}</p>;
  if (sync === 'syncing') return <p className="hv-net sync" role="status"><HI name="refresh" size={16} />Đang đồng bộ…</p>;
  if (sync === 'error') return <p className="hv-net fail" role="status"><HI name="cloudOff" size={16} />Chưa đồng bộ được{pending ? ' · thay đổi vẫn lưu trên máy' : ''}</p>;
  return null;
}
