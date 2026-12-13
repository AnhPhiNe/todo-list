import { looksLikeAsk } from '../components/CommandPalette';
import { useAssistant } from '../store/assistant';
import { useStore } from '../store/store';
import { emptyData } from '../store/seed';
import type { AppData, Task } from '../store/types';
import { askAgent, closeOlderProposals, CONSENT_KEY, decideProposal, hasConsent, outcomeNote, sendToAgent, stopAgent } from './agentActions';
import { DEFAULT_IMAGE_PROMPT, IMAGE_HISTORY_MARKER } from './imageAttach';
import { SUPERSEDED, WITHDRAWN } from './agentOps';
import type { AgentOp } from './agentClient';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  useStore.getState().resetDemo();
  useAssistant.setState({ msgs: [], busy: false, panelOpen: false, fallback: null });
});

describe('Hỏi Nhịp từ Ctrl K', () => {
  it('nhận ra câu giống yêu cầu hoặc câu hỏi', () => {
    for (const q of [
      'Xếp hết việc vào tuần tới',
      'dời việc đi chợ sang mai',
      'tuần này mình tập trung bao nhiêu',
      'Mai có gì cần làm?',
      'xep viec vao toi mai',
      'Từ giờ đừng xếp việc sau 9 giờ tối',
      'Từ nay đừng xếp việc sau 21:00',
      'Xếp việc gọi nha sĩ 9h',
    ])
      expect(looksLikeAsk(q)).toBe(true);
  });
  it('tên việc ngắn hay chữ thường thì vẫn là thêm việc', () => {
    for (const q of ['Mua sữa', 'Nhóm học Giải tích', 'gọi mẹ', 'Mai sinh nhật', 'Xếp quần áo vào tủ', 'Chuẩn bị quà sinh nhật cho mẹ'])
      expect(looksLikeAsk(q)).toBe(false);
  });
});

describe('askAgent', () => {
  it('chưa bật Trợ lý thì mở khung, giữ câu hỏi, chưa gửi gì', () => {
    askAgent('Xếp giúp mình việc chiều nay');
    const st = useAssistant.getState();
    expect(st.panelOpen).toBe(true);
    expect(st.msgs).toHaveLength(0);
    expect(hasConsent()).toBe(false);
  });

  it('đang trả lời câu trước thì báo, không lặng lẽ bỏ yêu cầu', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    useAssistant.setState({ busy: true });
    askAgent('Xếp giúp', { fallback: { label: 'Xếp nhanh', run: vi.fn() } });
    expect(useAssistant.getState().msgs).toHaveLength(0);
    expect(useStore.getState().toast?.message).toContain('đang trả lời');
  });

  it('ở trang Trợ lý thì không mở khung; phương án dự phòng gắn đúng câu trả lời bị lỗi', async () => {
    localStorage.setItem(CONSENT_KEY, '1');
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    askAgent('Xếp giúp', { onAssistantPage: true, fallback: { label: 'Xếp nhanh', run: vi.fn() } });
    await vi.waitFor(() => expect(useAssistant.getState().busy).toBe(false));
    const st = useAssistant.getState();
    const answer = st.msgs[st.msgs.length - 1];
    expect(st.panelOpen).toBe(false);
    expect(answer.error).toBeTruthy();
    expect(st.fallback?.msgId).toBe(answer.id);
  });

  it('luồng SSE đứt ngang không có final vẫn báo lỗi và giữ phương án dự phòng', async () => {
    localStorage.setItem(CONSENT_KEY, '1');
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new TextEncoder().encode('event: token\ndata: {"text":"Đang..."}\n\n'));
        c.close();
      },
    });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(body, { status: 200 }));
    askAgent('Xếp giúp', { onAssistantPage: true, fallback: { label: 'Xếp nhanh', run: vi.fn() } });
    await vi.waitFor(() => expect(useAssistant.getState().busy).toBe(false));
    const st = useAssistant.getState();
    const answer = st.msgs[st.msgs.length - 1];
    expect(answer.error).toContain('Mất kết nối');
    expect(st.fallback?.msgId).toBe(answer.id);
  });

  it('hủy ngay lúc fetch vẫn ghi “Đã dừng.” và không báo lỗi', async () => {
    localStorage.setItem(CONSENT_KEY, '1');
    const err = new DOMException('Aborted', 'AbortError');
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(err);
    askAgent('Xếp giúp', { onAssistantPage: true });
    await vi.waitFor(() => expect(useAssistant.getState().busy).toBe(false));
    const answer = useAssistant.getState().msgs[useAssistant.getState().msgs.length - 1];
    expect(answer.text).toBe('Đã dừng.');
    expect(answer.error).toBeUndefined();
  });

  it('gửi lại cùng câu sau lỗi kết nối với cùng mã lượt', async () => {
    localStorage.setItem(CONSENT_KEY, '1');
    const browserCrypto = globalThis.crypto;
    vi.stubGlobal('crypto', {
      randomUUID: () => browserCrypto.randomUUID(),
      subtle: { digest: async () => new Uint8Array([1, 2, 3]).buffer },
    });
    const fetchChat = vi.spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new TypeError('Network error'))
      .mockResolvedValueOnce(Response.json({ error: 'Đã xử lý lượt cũ', code: 'turn_already_seen' }, { status: 409 }));
    askAgent('Xếp giúp mình ngày mai');
    await vi.waitFor(() => expect(useAssistant.getState().busy).toBe(false));
    askAgent('Xếp giúp mình ngày mai');
    await vi.waitFor(() => expect(useAssistant.getState().busy).toBe(false));
    const ids = fetchChat.mock.calls.map(([, options]) => JSON.parse(String(options?.body)).request_id);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toMatch(/^[0-9a-f-]{36}$/i);
    expect(ids[0]).toBe(ids[1]);
  });
});

describe('gửi kèm ảnh', () => {
  const IMG = 'data:image/jpeg;base64,/9j/AAAA';
  const done = () =>
    new Response('event: final\ndata: {"text":"Mình đã đọc ảnh.","thread_id":"t","tokens":1,"ms":1,"pending":false}\n\n', { status: 200 });

  it('ảnh chỉ đi cùng lượt của nó; lượt sau chỉ còn dấu "[đã gửi kèm 1 ảnh]" trong lịch sử', async () => {
    localStorage.setItem(CONSENT_KEY, '1');
    const fetchChat = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => done());
    await sendToAgent('', IMG);
    const user = useAssistant.getState().msgs[0];
    expect(user).toMatchObject({ role: 'user', text: DEFAULT_IMAGE_PROMPT, image: IMG });
    await sendToAgent('Thêm nốt thứ 7');
    const [first, second] = fetchChat.mock.calls.map(([, options]) => JSON.parse(String(options?.body)));
    expect(first.image).toBe(IMG);
    expect(first.message).toBe(DEFAULT_IMAGE_PROMPT);
    expect(second.image).toBeUndefined();
    expect(second.history[0]).toEqual({ role: 'user', content: `${IMAGE_HISTORY_MARKER} ${DEFAULT_IMAGE_PROMPT}` });
    expect(JSON.stringify(second)).not.toContain('base64');
  });

  it('cùng câu nhưng khác ảnh là lượt mới (mã lượt khác)', async () => {
    localStorage.setItem(CONSENT_KEY, '1');
    const fetchChat = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new TypeError('Network error'))
      .mockImplementation(async () => done());
    await sendToAgent('Thêm lịch này', IMG);
    await sendToAgent('Thêm lịch này', 'data:image/jpeg;base64,/9j/BBBB');
    const ids = fetchChat.mock.calls.map(([, options]) => JSON.parse(String(options?.body)).request_id);
    expect(ids).toHaveLength(2);
    expect(ids[0]).not.toBe(ids[1]);
  });
});

describe('gom chữ đang chảy về', () => {
  const sse = (events: Array<[string, unknown]>) =>
    events.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join('');
  const WORDS = ['Chiều ', 'nay ', 'còn ', 'trống ', '**14:00**', '\n- ', 'Ôn bài'];
  const answer = () => useAssistant.getState().msgs.at(-1)!;
  /** khung hình không bao giờ tới: chữ chỉ được ghi khi có sự kiện khác hoặc lượt kết thúc */
  const noFrames = () => {
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
  };

  it('không dựng lại theo từng mẩu; final rỗng vẫn giữ đúng nguyên văn chữ đã chảy về', async () => {
    localStorage.setItem(CONSENT_KEY, '1');
    noFrames();
    const body = sse([...WORDS.map((text): [string, unknown] => ['token', { text }]), ['final', { text: '', thread_id: 't', tokens: 1, ms: 1, pending: false }]]);
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(body, { status: 200 }));
    const seen: string[] = [];
    const unsub = useAssistant.subscribe((s) => {
      const last = s.msgs.at(-1);
      if (last?.role === 'assistant' && last.text !== seen.at(-1)) seen.push(last.text);
    });
    await sendToAgent('Xếp giúp');
    unsub();
    expect(answer().text).toBe(WORDS.join(''));
    expect(answer().streaming).toBe(false);
    // chỉ một lần ghi chữ cho cả bảy mẩu
    expect(seen.filter((t) => t)).toEqual([WORDS.join('')]);
  });

  it('chữ chờ được ghi trước bước công cụ và trước lỗi, đúng thứ tự', async () => {
    localStorage.setItem(CONSENT_KEY, '1');
    noFrames();
    const body = sse([
      ['token', { text: 'Để mình ' }],
      ['token', { text: 'xem lịch.' }],
      ['step', { tool: 'get_calendar', phase: 'start' }],
      ['token', { text: ' Xong' }],
      ['error', { message: 'Trợ lý đang bận' }],
    ]);
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(body, { status: 200 }));
    const textAtStep: string[] = [];
    const unsub = useAssistant.subscribe((s) => {
      const m = s.msgs.at(-1);
      if (m?.steps.length && !textAtStep.length) textAtStep.push(m.text);
    });
    await sendToAgent('Xếp giúp');
    unsub();
    expect(textAtStep).toEqual(['Để mình xem lịch.']);
    expect(answer()).toMatchObject({ text: 'Để mình xem lịch. Xong', error: 'Trợ lý đang bận', streaming: false });
  });

  it('bấm Dừng giữa chừng: chữ đang chờ vẫn được ghi đủ, không thay bằng “Đã dừng.”', async () => {
    localStorage.setItem(CONSENT_KEY, '1');
    noFrames();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const enc = new TextEncoder();
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(enc.encode(sse([['token', { text: 'Một ' }], ['step', { tool: 'get_tasks', phase: 'start' }], ['token', { text: 'hai ' }], ['token', { text: 'ba' }]])));
          init?.signal?.addEventListener('abort', () => c.error(new DOMException('Aborted', 'AbortError')));
        },
      });
      return new Response(body, { status: 200 });
    });
    const run = sendToAgent('Xếp giúp');
    await vi.waitFor(() => expect(answer().steps).toHaveLength(1));
    // để vòng đọc kịp nhận hai mẩu sau bước công cụ (chúng chỉ nằm trong bộ đệm, chưa ghi)
    await new Promise((r) => setTimeout(r, 20));
    stopAgent();
    await run;
    expect(answer()).toMatchObject({ text: 'Một hai ba', streaming: false });
    expect(answer().error).toBeUndefined();
    expect(useAssistant.getState().busy).toBe(false);
  });
});

describe('duyệt đề xuất', () => {
  it('chỉ áp một lần, cả lô một bước Hoàn tác', () => {
    useStore.getState().updateTask('t1', { due: undefined });
    const op = { id: 'op1', type: 'schedule' as const, args: { task_id: 't1', date: '2099-01-05', start: 540 }, preview: 'x', risk: 'low' as const };
    const id = useAssistant.getState().push({
      role: 'assistant',
      text: 'đề xuất',
      steps: [],
      proposal: { threadId: 'th', ops: [op], version: 'v', state: 'pending' },
    });
    const msg = () => useAssistant.getState().msgs.find((m) => m.id === id)!;
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));
    decideProposal(msg(), new Set(['op1']));
    expect(useStore.getState().data.tasks.find((t) => t.id === 't1')).toMatchObject({ date: '2099-01-05', start: 540 });
    expect(msg().proposal?.state).toBe('applied');
    // bấm lần nữa không áp thêm
    useStore.getState().updateTask('t1', { start: 600 });
    decideProposal(msg(), new Set(['op1']));
    expect(useStore.getState().data.tasks.find((t) => t.id === 't1')?.start).toBe(600);
  });

  it('thẻ mới thay mục cùng việc ở thẻ cũ; mục còn lại vẫn duyệt được, mục bị thay không áp', () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));
    const call = { id: 'a', type: 'add_task' as const, args: { title: 'Gọi mẹ', duration: 15, date: '2099-01-05', start: 540 }, preview: 'Gọi mẹ 9:00', risk: 'low' as const };
    const shop = { id: 'b', type: 'add_task' as const, args: { title: 'Đi chợ phiên', duration: 30, date: '2099-01-05', start: 1020 }, preview: 'Đi chợ phiên', risk: 'low' as const };
    const oldId = useAssistant.getState().push({ role: 'assistant', text: 'cũ', steps: [], proposal: { threadId: 'th1', ops: [call, shop], version: 'v', state: 'pending' } });
    const newer = { ...call, id: 'n1', args: { ...call.args, start: 600 } };
    const newId = useAssistant.getState().push({ role: 'assistant', text: 'mới', steps: [], proposal: { threadId: 'th2', ops: [newer], version: 'v', state: 'pending' } });
    closeOlderProposals(newId, [newer], SUPERSEDED);
    const old = () => useAssistant.getState().msgs.find((m) => m.id === oldId)!;
    expect(old().proposal?.superseded).toEqual({ a: SUPERSEDED });
    const before = useStore.getState().data.tasks.length;
    decideProposal(old(), new Set(['a', 'b']));
    const titles = useStore.getState().data.tasks.slice(0, useStore.getState().data.tasks.length - before).map((t) => t.title);
    expect(titles).toEqual(['Đi chợ phiên']);
    expect(old().proposal?.state).toBe('applied');
  });

  it('khớp theo tên chỉ với thẻ của lượt ngay trước; thẻ xa hơn chỉ khớp theo id việc', () => {
    const add = (id: string, title: string) => ({ id, type: 'add_task' as const, args: { title, duration: 15 }, preview: title, risk: 'low' as const });
    const move = { id: 'mv', type: 'move' as const, args: { task_id: 't1', date: '2099-01-05', start: 540, duration: 60 }, preview: 'dời', risk: 'low' as const };
    const push = (text: string, ops?: AgentOp[]) => {
      useAssistant.getState().push({ role: 'user', text: 'hỏi', steps: [] });
      return useAssistant.getState().push({
        role: 'assistant', text, steps: [], ...(ops ? { proposal: { threadId: text, ops, version: 'v', state: 'pending' as const } } : {}),
      });
    };
    const far = push('xa', [add('a', 'Gọi mẹ'), move]);
    const near = push('gần', [add('b', 'Gọi mẹ')]);
    const fresh: AgentOp[] = [add('n', 'gọi mẹ'), { ...move, id: 'n2' }];
    const newId = push('mới', fresh);
    closeOlderProposals(newId, fresh, SUPERSEDED);
    const sup = (id: number) => useAssistant.getState().msgs.find((m) => m.id === id)!.proposal?.superseded;
    // thẻ xa: chỉ mục cùng task_id bị thay, mục cùng tên vẫn duyệt được
    expect(sup(far)).toEqual({ mv: SUPERSEDED });
    // thẻ lượt ngay trước: cùng tên (bỏ dấu, hoa thường) là cùng việc
    expect(sup(near)).toEqual({ b: SUPERSEDED });
  });

  it('Trợ lý rút lại: mọi mục còn chờ ở thẻ cũ đóng lại, lượt sau biết thẻ đã thay', () => {
    const op = { id: 'x', type: 'add_task' as const, args: { title: 'Bơi', duration: 60 }, preview: 'Bơi', risk: 'low' as const };
    const oldId = useAssistant.getState().push({ role: 'assistant', text: 'cũ', steps: [], proposal: { threadId: 'th', ops: [op], version: 'v', state: 'pending' } });
    const newId = useAssistant.getState().push({ role: 'assistant', text: 'mới', steps: [] });
    closeOlderProposals(newId, null, WITHDRAWN);
    const old = useAssistant.getState().msgs.find((m) => m.id === oldId)!;
    expect(old.proposal?.superseded).toEqual({ x: WITHDRAWN });
    expect(outcomeNote(old)).toContain('đã được thay bằng đề xuất sau hoặc rút lại');
  });
});

describe('xác nhận thay đổi đã ghi', () => {
  const day = '2099-01-05';
  const task = (id: string, patch: Partial<Task> = {}): Task => ({
    id, title: id, duration: 30, status: 'scheduled', date: day, start: 540, labelId: 'canhan', createdAt: day, ...patch,
  });
  const op = (id: string, type: AgentOp['type'], args: AgentOp['args']): AgentOp => ({ id, type, args, preview: id, risk: 'low' });
  const approve = (ops: AgentOp[]) => {
    const fetchResume = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({}));
    const id = useAssistant.getState().push({
      role: 'assistant', text: 'Đề xuất', steps: [], proposal: { threadId: 'thread', ops, version: 'v', state: 'pending' },
    });
    const msg = () => useAssistant.getState().msgs.find(m => m.id === id)!;
    decideProposal(msg(), new Set(ops.map(item => item.id)));
    const decisions = JSON.parse(String(fetchResume.mock.calls[0][1]?.body)).decisions;
    return { msg, decisions };
  };

  function interceptWrite(corrupt: (data: AppData) => AppData) {
    const toasts: string[] = [];
    let injected = false;
    const stop = useStore.subscribe(state => {
      if (state.toast) toasts.push(state.toast.message);
      if (injected || !state.toast?.message.startsWith('Đang kiểm tra')) return;
      injected = true;
      useStore.setState({ data: corrupt(state.data) });
    });
    return { stop, toasts };
  }

  it('chỉ báo thành công sau khi ghi đúng lịch, trạng thái, nhắc và phạm vi ghi nhớ, hoàn tác cả nhóm', () => {
    const data = { ...emptyData(), tasks: [task('moving'), task('done', { start: 720 })] };
    useStore.setState({ data, history: [] });
    const { msg, decisions } = approve([
      op('move', 'move', { task_id: 'moving', start: 660, date: day }),
      op('remind', 'update_task', { task_id: 'moving', remind_before: 0 }),
      op('done', 'complete', { task_id: 'done' }),
      op('scope', 'remember', { text: 'Giữ buổi tối trống', rule: { type: 'no_after', end: 1080 },
        valid_from: day, valid_until: '2099-01-09', label_id: 'canhan' }),
    ]);
    expect(decisions.map((d: { applied: boolean }) => d.applied)).toEqual([true, true, true, true]);
    expect(useStore.getState().data).toMatchObject({
      tasks: [{ id: 'moving', status: 'scheduled', date: day, start: 660, remindBefore: 0, moves: 1 },
        { id: 'done', status: 'done', doneAt: expect.any(String) }],
      memories: [{ validFrom: day, validUntil: '2099-01-09', labelId: 'canhan', rule: { type: 'no_after', end: 1080 } }],
    });
    expect(useStore.getState().history).toHaveLength(1);
    expect(useStore.getState().toast).toMatchObject({ message: expect.stringContaining('đã áp 4'), undoable: true });
    useStore.getState().undo();
    expect(useStore.getState().data).toEqual(data);
    expect(msg().proposal?.state).toBe('undone');
  });

  it.each<Partial<Task>>([{ id: 'wrong' }, { start: 610 }, { duration: 45 }, { remindBefore: undefined }, { status: 'inbox' }, { date: '2099-01-06' }])(
    'phục hồi đúng bản trước khi bản ghi việc sai %j', patch => {
      useStore.setState({ data: { ...emptyData(), tasks: [task('manual')] }, history: [] });
      useStore.getState().change('Việc cá nhân', data => ({ ...data, tasks: [...data.tasks, task('manual2')] }));
      const before = useStore.getState();
      const { stop, toasts } = interceptWrite(data => ({ ...data, tasks: data.tasks.map(item => item.title === 'Thử lịch' ? { ...item, ...patch } : item) }));
      try {
        const { msg, decisions } = approve([
          op('scheduled', 'add_task', { title: 'Thử lịch', date: day, start: 600, duration: 30, remind_before: 0 }),
        ]);
        expect(decisions).toEqual([{ op_id: 'scheduled', accept: true, applied: false }]);
        expect(msg().proposal?.results?.[0]).toMatchObject({ ok: false, reason: expect.stringContaining('Dữ liệu đã được khôi phục') });
        expect(toasts).not.toContainEqual(expect.stringContaining('Trợ lý đã áp'));
        expect(useStore.getState().data).toEqual(before.data);
        expect(useStore.getState().history).toEqual(before.history);
      } finally {
        stop();
      }
    },
  );

  it('phục hồi cả nhóm khi bản ghi chuỗi lưu sai và không báo đã ghi nhớ', () => {
    useStore.setState({ data: emptyData(), history: [] });
    const before = useStore.getState().data;
    const { stop } = interceptWrite(data => ({ ...data, taskSeries: data.taskSeries?.map(series => ({ ...series, remindBefore: 30 })) }));
    try {
      const { decisions, msg } = approve([
        op('series', 'add_series', { title: 'Học đều', first_date: day, weekdays: [0], start: 540, duration: 30, remind_before: 10 }),
        op('memory', 'remember', { text: 'Ghi chú kèm nhóm' }),
      ]);
      expect(decisions).toEqual([
        { op_id: 'series', accept: true, applied: false },
        { op_id: 'memory', accept: true, applied: false },
      ]);
      expect(msg().proposal?.results).toHaveLength(2);
      expect(useStore.getState().data).toEqual(before);
      expect(useStore.getState().history).toHaveLength(0);
    } finally {
      stop();
    }
  });

  it('không đánh dấu đã hoàn tác khi dữ liệu sau hoàn tác không khớp', () => {
    useStore.setState({ data: emptyData(), history: [] });
    const { msg } = approve([op('one', 'add_task', { title: 'Việc mới' })]);
    let injected = false;
    const stop = useStore.subscribe(state => {
      if (injected || state.toast?.message !== 'Đã hoàn tác') return;
      injected = true;
      useStore.setState({ data: { ...state.data, tasks: [task('kept')] } });
    });
    try {
      useStore.getState().undo();
      expect(msg().proposal?.state).toBe('applied');
      expect(outcomeNote(msg())).toContain('Không xác nhận được việc hoàn tác');
      expect(useStore.getState().toast?.message).toContain('Không xác nhận được việc hoàn tác');
    } finally {
      stop();
    }
  });
});
