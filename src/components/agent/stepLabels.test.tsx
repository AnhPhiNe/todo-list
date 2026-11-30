import { render, screen } from '@testing-library/react';
import { useAssistant, type Msg } from '../../store/assistant';
import { useStore } from '../../store/store';
import { CONSENT_KEY } from '../../lib/agentActions';
import { MobileAssistantContent } from '../../mobile/MobileAssistant';
import { AgentChat } from './AgentChat';
import { runningLabel, UNKNOWN_RUNNING } from './stepLabels';

function streaming(tool: string, extra: Partial<Msg> = {}): Msg {
  return { id: 1, role: 'assistant', text: '', streaming: true, steps: [{ tool, done: false }], ...extra } as Msg;
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(CONSENT_KEY, '1');
  useStore.getState().resetDemo();
  useAssistant.setState({ msgs: [], busy: false, panelOpen: false, fallback: null });
});

describe('Nhãn bước công cụ của Trợ lý', () => {
  it('map tên công cụ sang chữ dễ hiểu, tên lạ thì Đang suy nghĩ', () => {
    expect(runningLabel('get_calendar')).toBe('Đang xem lịch tuần…');
    expect(runningLabel('find_free_slots')).toBe('Đang tìm giờ trống…');
    expect(runningLabel('propose_schedule')).toBe('Đang soạn đề xuất xếp lịch…');
    expect(runningLabel('tool_moi_cua_may_chu')).toBe(UNKNOWN_RUNNING);
    expect(runningLabel('constructor')).toBe(UNKNOWN_RUNNING);
  });

  it('desktop: bước đang chạy hiện chữ dễ hiểu, không lộ tên công cụ hay chỉ số bước', () => {
    useAssistant.setState({ msgs: [streaming('find_free_slots')], busy: true });
    render(<AgentChat />);
    expect(screen.getAllByText('Đang tìm giờ trống…').length).toBeGreaterThan(0);
    expect(screen.queryByText(/find_free_slots/)).toBeNull();
    expect(screen.queryByText(/bước \d/i)).toBeNull();
  });

  it('desktop: tên công cụ lạ hiện Đang suy nghĩ', () => {
    useAssistant.setState({ msgs: [streaming('ten_la_hoac')], busy: true });
    render(<AgentChat />);
    expect(screen.getAllByText('Đang suy nghĩ…').length).toBeGreaterThan(0);
    expect(screen.queryByText(/ten_la_hoac/)).toBeNull();
  });

  it('mobile: cùng nhãn cho bước đang chạy', () => {
    useAssistant.setState({ msgs: [streaming('get_calendar')], busy: true });
    render(<MobileAssistantContent isSheet={false} />);
    expect(screen.getAllByText('Đang xem lịch tuần…').length).toBeGreaterThan(0);
    expect(screen.queryByText(/get_calendar/)).toBeNull();
  });
});
