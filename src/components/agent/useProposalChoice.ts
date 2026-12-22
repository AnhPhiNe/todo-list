import { useState } from 'react';
import type { AgentOp } from '../../lib/agentClient';
import { selectionConflict } from '../../lib/agentOps';
import { snapshotVersion } from '../../lib/agentSnapshot';
import { useAssistant, type Msg, type Proposal } from '../../store/assistant';
import { useStore } from '../../store/store';
import { MAX_MEMORIES } from '../../store/types';
import { goneReason, groupByDay, groupPickable, hasNewerProposal, initialChoice, opLabelColor } from './proposalParts';

/** Trạng thái của một thẻ đề xuất: mục nào đang chọn, chọn được, còn duyệt được. Dùng chung cho thẻ máy tính và thẻ điện thoại. */
export function useProposalChoice(m: Msg, p: Proposal) {
  // đề xuất sau hạn chót, trái điều đã nhớ hoặc trùng giờ để trống sẵn: người dùng phải tự tích, không thể vô tình duyệt
  const [picked, setPicked] = useState(() => initialChoice(p));
  const tasks = useStore((s) => s.data.tasks);
  const labels = useStore((s) => s.data.labels);
  const memories = useStore((s) => s.data.memories);
  const series = useStore((s) => s.data.taskSeries);
  const newer = useAssistant((s) => hasNewerProposal(s.msgs, m));
  const pending = p.state === 'pending';
  // mục bị thẻ mới thay hay bị rút lại sau khi thẻ đã hiện: bỏ khỏi lựa chọn, không duyệt được nữa
  const chosen = new Set([...picked].filter((id) => !p.superseded?.[id]));

  /** Ô của một mục, hoặc ô "Chọn mọi đề xuất" của một nhóm: đã chọn hết thì bỏ chọn, còn thiếu thì chọn hết. */
  const toggle = (ops: readonly AgentOp[]) => {
    const open = ops.filter((o) => !goneReason(p, o));
    if (!pending || !open.length) return;
    setPicked((prev) => {
      const all = open.every((o) => prev.has(o.id));
      const next = new Set(prev);
      open.forEach((o) => (all ? next.delete(o.id) : next.add(o.id)));
      return next;
    });
  };

  return {
    pending,
    chosen,
    toggle,
    newer,
    /** dữ liệu đã đổi từ lúc Trợ lý đọc */
    stale: pending && p.version !== snapshotVersion(tasks, memories.slice(0, MAX_MEMORIES), series),
    /** lý do hai mục đang chọn không duyệt cùng nhau được */
    conflict: selectionConflict(p.ops, chosen, labels),
    /** số mục còn duyệt được */
    liveCount: p.ops.filter((o) => !goneReason(p, o)).length,
    colorOf: (o: AgentOp) => opLabelColor(o, tasks, labels),
    groups: groupByDay(p.ops).map(([day, ops]) => {
      const pickable = groupPickable(p, ops);
      return {
        day,
        ops,
        pickable,
        allPicked: pickable.length > 0 && pickable.every((o) => chosen.has(o.id)),
        somePicked: pickable.some((o) => chosen.has(o.id)),
      };
    }),
  };
}
