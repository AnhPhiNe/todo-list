import { memo } from 'react';
import type { Msg } from '../../store/assistant';

/** Câu người dùng trong khung chat. */
export const UserBubble = memo(function UserBubble({ m }: { m: Msg }) {
  return <div className="u">{m.text}</div>;
});
