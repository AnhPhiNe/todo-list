import { render, screen } from '@testing-library/react';
import { RuleNote, ProposalTags, elapsedLabel, AFTER_DUE_NOTE, hasNewerProposal } from './proposalParts';
import type { AgentOp } from '../../lib/agentClient';

const op = (args: Record<string, unknown>): AgentOp => ({ id: 'a', type: 'schedule', preview: 'x', args }) as AgentOp;

describe('proposalParts', () => {
  it('ẩn thời gian khi dưới 1 giây', () => {
    expect(elapsedLabel(400)).toBe('');
    expect(elapsedLabel(2400)).toBe(' · 2,4 giây');
  });
  it('đề xuất sau hạn có tag coral và câu giải thích', () => {
    const { container } = render(
      <>
        <ProposalTags o={op({ after_due: '2026-12-04' })} />
        <RuleNote o={op({ after_due: '2026-12-04' })} />
      </>,
    );
    expect(container.querySelector('em.late')).not.toBeNull();
    expect(screen.getByText(AFTER_DUE_NOTE)).toBeInTheDocument();
  });
  it('thẻ còn chờ duyệt biết có thẻ đề xuất mới bên dưới', () => {
    const proposal = (state: 'pending' | 'applied') => ({ threadId: 't', ops: [], version: 'v', state });
    const oldCard = { id: 2, role: 'assistant' as const, text: 'a', steps: [], proposal: proposal('pending') };
    const plain = { id: 4, role: 'assistant' as const, text: 'b', steps: [] };
    const newCard = { id: 6, role: 'assistant' as const, text: 'c', steps: [], proposal: proposal('pending') };
    expect(hasNewerProposal([oldCard, plain], oldCard)).toBe(false);
    expect(hasNewerProposal([oldCard, plain, newCard], oldCard)).toBe(true);
    expect(hasNewerProposal([oldCard, newCard], newCard)).toBe(false);
    expect(hasNewerProposal([{ ...oldCard, proposal: proposal('applied') }, newCard], { ...oldCard, proposal: proposal('applied') })).toBe(false);
  });
  it('đề xuất thường không có câu giải thích', () => {
    const { container } = render(<RuleNote o={op({})} />);
    expect(container.textContent).toBe('');
  });
});
