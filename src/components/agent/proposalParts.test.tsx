import { render, screen } from '@testing-library/react';
import { RuleNote, ProposalTags, elapsedLabel, AFTER_DUE_NOTE } from './proposalParts';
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
  it('đề xuất thường không có câu giải thích', () => {
    const { container } = render(<RuleNote o={op({})} />);
    expect(container.textContent).toBe('');
  });
});
