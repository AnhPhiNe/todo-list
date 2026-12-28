import { MemoryRouter } from 'react-router-dom';
import { LichPage } from '../../src/pages/LichPage';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { SchedulePreference } from '../../src/components/agent/SchedulePreference';
import { AgentChat } from '../../src/components/agent/AgentChat';
import { CONSENT_KEY, outcomeNote } from '../../src/lib/agentActions';
import { eventsOf, untimedOf } from '../../src/lib/calendar';
import { useAssistant } from '../../src/store/assistant';
import { emptyData } from '../../src/store/seed';
import { useStore } from '../../src/store/store';
import { occurrence } from '../../src/store/repeat';

const python = process.env.NHIP_TEST_PYTHON ?? resolve('agent/.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const day = '2026-12-10';

// With the backend venv installed these scenarios exercise the real API, SSE and approval controls together.
describe.skipIf(!existsSync(python))('Agent approval from request through stored calendar', () => {
  it.each(['approve', 'late', 'verifyStored', 'disconnect', 'series', 'singleSeries', 'elapsedSeries', 'partialHistory', 'conflict', 'duration', 'ruleOnly', 'taskOnly', 'both', 'clockLimits', 'labelChanged', 'sameTitle', 'capacity', 'groupCapacity', 'typo', 'sameDay', 'incompleteQuote', 'deferred', 'bulk', 'overnight', 'overflow'])('%s', async mode => {
    vi.setSystemTime(new Date(2026, 11, 10, 16, 32));
    const server = spawn(python, ['-X', 'utf8', '-u', '-m', 'tests.review_server'], {
      cwd: 'agent', stdio: ['pipe', 'pipe', 'inherit'],
      env: { ...process.env, LANGSMITH_TRACING: 'false', LANGCHAIN_TRACING_V2: 'false' },
    });
    const lines = createInterface({ input: server.stdout })[Symbol.asyncIterator]();
    const decisions: { accept: boolean; applied: boolean }[][] = [];
    let history: { role: string; content: string }[] = [];
    try {
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
        const path = new URL(String(url), 'http://localhost').pathname;
        if (path !== '/agent/chat' && path !== '/agent/resume') return Response.json({});
        const body = JSON.parse(String(init?.body));
        if (path === '/agent/chat') history = body.history;
        server.stdin.write(JSON.stringify([path, body]) + '\n');
        const line = await lines.next();
        if (line.done) throw new Error('Local review server stopped');
        const [status, raw] = JSON.parse(line.value) as [number, string];
        if (path === '/agent/resume') decisions.push(body.decisions);
        const response = mode === 'disconnect' && path === '/agent/chat' ? raw.split('event: final')[0] : raw;
        return new Response(response, { status });
      });
      localStorage.clear();
      localStorage.setItem(CONSENT_KEY, '1');
      const data = emptyData();
      if (mode === 'labelChanged') data.labels.push({id:'work', name:'Work', color:'#123456'});
      const single = mode === 'singleSeries' || mode === 'elapsedSeries';
      if (single) {
        const elapsed = mode === 'elapsedSeries';
        const s = {
          id: 'one-series', title: 'Học TOEIC', duration: 30, start: elapsed ? 945 : 1035,
          firstDate: '2026-12-07', cadence: 'weekly' as const, weekdays: elapsed ? [0,1,2,3,4,5,6] : [0,2,4],
          skipped: [], labelId: 'canhan',
        };
        data.taskSeries = [s];
        data.tasks = (elapsed ? ['2026-12-09',day,'2026-12-11'] : ['2026-12-07','2026-12-09','2026-12-11']).map(d => occurrence(s,d));
      }
      if (mode === 'series') {
        data.taskSeries = [0, 2, 4].map(w => ({
          id: 'series-' + w, title: 'Học TOEIC', duration: 135, start: 1035, firstDate: '2026-12-07',
          cadence: 'weekly' as const, weekdays: [w], skipped: [], labelId: 'canhan',
        }));
        data.tasks = data.taskSeries.map((s, i) => occurrence(s, ['2026-12-07', '2026-12-09', '2026-12-11'][i]));
      }
      if (mode === 'bulk') data.tasks = ['one','two'].map(id => ({ id, labelId:'canhan', title:'Slide ' + id, duration:30, status:'inbox' as const }));
      if (mode === 'overnight') data.tasks = [{id:'night',title:'Báo cáo',duration:60,status:'inbox',labelId:'canhan',due:'2026-12-11',dueTime:420}];
      if (mode === 'overflow') {
        data.tasks = Array.from({length:500}, (_,i)=>({id:String(i),title:'Lịch '+i,duration:5,status:'scheduled' as const,date:'2026-12-13',start:600,labelId:'canhan'}));
        data.tasks.push({id:'buried',title:'Báo cáo cuối kỳ',labelId:'canhan',duration:45,status:'inbox'});
      }
      data.tasks = data.tasks.map(t => ({ createdAt:day, ...t }));
      useStore.setState({ data, history: [] });
      useAssistant.getState().clear();
      const chatView = render(<MemoryRouter><AgentChat /></MemoryRouter>);
      const checkCalendar = async (labels: RegExp[]) => {
        chatView.unmount();
        await act(async () => { await useStore.persist.rehydrate(); });
        vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
        render(<MemoryRouter initialEntries={['/lich?v=w']}><LichPage /></MemoryRouter>);
        for (const label of labels) expect(screen.getAllByLabelText(label)).toHaveLength(1);
      };
      const ask = async (followUp?: string) => {
        const question = followUp ?? (single ? 'Dừng chuỗi Học TOEIC từ hôm nay' : mode === 'series' ? 'Dừng ba chuỗi Học TOEIC'
          : mode === 'partialHistory' ? 'Lưu bốn việc API, PR, Slide và Email'
          : (mode === 'conflict' || mode === 'groupCapacity') ? 'Xếp hai việc gọi điện 16:45 và email 17:00'
          : 'Xếp API, review PR, slide và email. Email cuối ngày trước 17:30.');
        fireEvent.change(screen.getByLabelText('Nhắn Trợ lý'), { target: { value: question } });
        fireEvent.click(screen.getByRole('button', { name: 'Gửi' }));
        await vi.waitFor(() => expect(useAssistant.getState().busy).toBe(false), { timeout: 20000 });
      };
      if (mode === 'deferred') {
        await ask('Lên lịch đọc sách 1.5 tiếng lúc 17:00 hôm nay và gọi bác An');
        const reply=useAssistant.getState().msgs.at(-1)!;
        expect(reply.steps.filter(step=>step.ok===false)).toHaveLength(0);
        expect(reply.text).toContain('Gọi bác An');
        expect(reply.proposal?.ops).toHaveLength(1);
        fireEvent.click(screen.getByRole('button',{ name: /^Duyệt/ }));
        await vi.waitFor(()=>expect(decisions[0]?.[0].applied).toBe(true));
        expect(useStore.getState().data.tasks).toHaveLength(1);
        expect(eventsOf(useStore.getState().data.tasks,day)).toMatchObject([{title:'Đọc sách',start:1020,duration:90}]);
        // chọn buổi ưu tiên nay nằm trong bảng Điều đã nhớ, chạm một buổi là lưu
        const pref = render(<SchedulePreference />);
        expect(useStore.getState().data.memories).toHaveLength(0);
        fireEvent.click(screen.getByRole('button',{name:/chiều/i}));
        expect(useStore.getState().data.memories[0]?.source).toBe('schedule_feedback');
        act(()=>useStore.getState().undo());
        expect(useStore.getState().data.memories).toHaveLength(0);
        pref.unmount();
        await checkCalendar([/^Đọc sách, 17:00 đến 18:30/]);
        return;
      }
      if (mode === 'bulk' || mode === 'overnight' || mode === 'overflow') {
        await ask(mode === 'bulk' ? 'Xếp tất cả slide ngày mai' : mode === 'overnight' ? 'Xếp tự động báo cáo trước 7h sáng mai' : 'Xếp Báo cáo cuối kỳ 17h hôm nay');
        const proposed = useAssistant.getState().msgs.at(-1)?.proposal?.ops ?? [];
        expect(proposed).toHaveLength(mode === 'bulk' ? 2 : 1);
        if (mode === 'overnight') {
          const row = screen.getAllByRole('checkbox')[0]!;
          expect(row).not.toBeChecked();
          expect(screen.getByRole('button',{ name: 'Tích mục muốn duyệt' })).toBeDisabled();
          fireEvent.click(row);
        }
        fireEvent.click(screen.getByRole('button',{ name: /^Duyệt/ }));
        await vi.waitFor(()=>expect(decisions[0]?.filter(d=>d.applied)).toHaveLength(proposed.length));
        const saved = eventsOf(useStore.getState().data.tasks,mode === 'overflow' ? day : '2026-12-11');
        expect(saved.map(e=>e.id).sort()).toEqual(mode === 'bulk' ? ['one','two'] : [mode === 'overflow' ? 'buried' : 'night']);
        for (const op of proposed) expect(saved.find(e=>e.id===op.args.task_id)).toMatchObject({start:op.args.start,duration:op.args.duration});
        if (mode === 'bulk') await checkCalendar([/^Slide one, /, /^Slide two, /]);
        // Trợ lý không tự chọn trước 6:00: hạn 7:00 thì xếp 6:00–7:00, dòng ngoài giờ thường không tích sẵn
        if (mode === 'overnight') await checkCalendar([/^Báo cáo, 0?6:00 đến 0?7:00/]);
        return;
      }
      if (mode === 'typo' || mode === 'sameDay') {
        await ask(mode === 'typo' ? 'Thêm họp Delta 17h trong 90 phút' : 'Thêm Gọi bác hôm nay và ngày mai');
        fireEvent.click(screen.getByRole('button', { name: /^Duyệt/ }));
        await vi.waitFor(()=>expect(decisions).toHaveLength(1));
        const saved = useStore.getState().data.tasks;
        if (mode === 'typo') expect(eventsOf(saved, day)).toMatchObject([{ start:1020, duration:90 }]);
        else expect(saved.map(t=>t.date).sort()).toEqual([day,'2026-12-11']);
        return;
      }
      if (mode === 'incompleteQuote') {
        // mô hình ghi 18:00 trong text của luật nhưng 08:00 trong luật: công cụ từ chối, không có thẻ
        await ask('Từ giờ đừng xếp sau 18 giờ');
        const reply = useAssistant.getState().msgs.at(-1)!;
        expect(reply.error).toBeUndefined();
        expect(reply.steps.some(step => step.ok === false)).toBe(true);
        expect(screen.queryByRole('button', { name: /^(Duyệt|Chưa chọn)/ })).toBeNull();
        expect(useStore.getState().history).toHaveLength(0);
        return;
      }
      const ruleCase = ['ruleOnly', 'taskOnly', 'both'].includes(mode);
      await ask(mode === 'labelChanged' ? 'Email nhãn Work lúc 17:00' : mode === 'clockLimits' ? 'Thử biên giờ Giờ lẻ 16:35, Cuối ngày 23:30 đến 24h và Nửa đêm 0h mai' : ruleCase ? 'Từ giờ đừng xếp việc sau 18 giờ. Thêm Tập đàn lúc 19:00 hôm nay.' : mode === 'duration' ? 'Xếp viết tài liệu lúc 17:00 trong 1.5 tiếng' : undefined);
      if (mode === 'clockLimits') {
        fireEvent.click(screen.getByRole('button', { name: /^Duyệt/ }));
        expect(eventsOf(useStore.getState().data.tasks, day).map(e => [e.start,e.duration])).toEqual([[995,15],[1410,30]]);
        expect(eventsOf(useStore.getState().data.tasks, '2026-12-11').map(e => e.start)).toEqual([0]);
        await vi.waitFor(() => expect(decisions[0]?.filter(d => d.applied)).toHaveLength(3));
        await checkCalendar([/^Giờ lẻ, 16:35 đến 16:50/, /^Cuối ngày, 23:30 đến 24:00/, /^Nửa đêm, 0?0:00 đến 0?0:30/]);
        return;
      }
      if (['labelChanged','sameTitle','capacity'].includes(mode)) {
        act(() => useStore.getState().change('Chỉnh trong lúc xem thẻ', d => mode === 'labelChanged'
          ? { ...d, labels: d.labels.filter(l => l.id !== 'work') }
          : { ...d, tasks: [{ id: 'manual', labelId:'canhan', status:'scheduled', date:day,
            title: mode === 'capacity' ? 'Ca trực' : 'Email', start:360, duration:mode === 'capacity' ? 600 : 15 }] }));
        const before = useStore.getState().data;
        if (mode !== 'capacity') {
          // thẻ nói ngay lý do, không đợi bấm duyệt
          expect(screen.getByText(mode === 'labelChanged' ? /^Không duyệt được: nhãn của mục này đã đổi/ : /^Không duyệt được: vừa có thêm “Email”/)).toBeInTheDocument();
          expect(screen.queryByRole('button', { name: /^Duyệt/ })).toBeNull();
          return;
        }
        fireEvent.click(screen.getByRole('button', { name: /^Duyệt/ }));
        await vi.waitFor(() => expect(decisions[0]?.[0]).toMatchObject({ accept:true, applied:false }));
        expect(useStore.getState().data).toEqual(before);
        return;
      }
      if (ruleCase) {
        const rows = screen.getAllByRole('checkbox');
        const task = rows.find(el => el.closest('li')?.textContent?.includes('Tập đàn'))!;
        const memory = rows.find(el => el !== task)!;
        expect(task).not.toBeChecked();
        // luật tự áp lên mọi lần xếp sau: thẻ ghi khoảng bị chặn và để người dùng tự tích
        expect(memory).not.toBeChecked();
        expect(memory.closest('li')?.textContent).toContain('chặn 18:00–24:00 mọi ngày');
        if (mode !== 'taskOnly') fireEvent.click(memory);
        if (mode !== 'ruleOnly') fireEvent.click(task);
        if (mode === 'both') {
          expect(screen.getByRole('alert')).toHaveTextContent('trái luật');
          const approve = screen.getByRole('button', { name: /^Duyệt/ });
          expect(approve).toBeDisabled();
          fireEvent.click(approve);
          expect(decisions).toHaveLength(0);
          expect(useStore.getState().data.memories).toHaveLength(0);
          expect(useStore.getState().data.tasks).toHaveLength(0);
          return;
        }
        fireEvent.click(screen.getByRole('button', { name: /^Duyệt/ }));
        expect(useStore.getState().data.memories.map(m=>m.rule?.end)).toEqual(mode === 'ruleOnly' ? [1080] : []);
        expect(eventsOf(useStore.getState().data.tasks, day).map(e=>e.start)).toEqual(mode === 'taskOnly' ? [1140] : []);
        await vi.waitFor(()=>expect(decisions[0]?.filter(d=>d.applied)).toHaveLength(1));
        return;
      }
      if (mode === 'duration') {
        const pick = screen.getAllByRole('checkbox')[0];
        expect(pick?.closest('li')?.textContent).toMatch(/17:00.*18:30/);
        fireEvent.click(screen.getByRole('button', { name: /^Duyệt/ }));
        expect(eventsOf(useStore.getState().data.tasks, day)).toMatchObject([{ title: 'Viết tài liệu', start: 1020, duration: 90 }]);
        await vi.waitFor(() => expect(decisions[0]?.[0].applied).toBe(true));
        return;
      }
      if (single) {
        const rows = screen.getAllByRole('checkbox');
        expect(rows).toHaveLength(1);
        expect(rows[0].closest('li')?.textContent).toContain('buổi đầu bị bỏ: 11/12');
        fireEvent.click(rows[0]);
        fireEvent.click(screen.getByRole('button',{ name: /^Duyệt/ }));
        expect(useStore.getState().data.tasks.map(t=>t.repeatOn)).toEqual(
          mode === 'elapsedSeries' ? ['2026-12-09',day] : ['2026-12-07','2026-12-09']);
        await vi.waitFor(()=>expect(decisions[0]?.filter(d=>d.applied)).toHaveLength(1));
        return;
      }
      if (mode === 'partialHistory') {
        const rows = screen.getAllByRole('checkbox');
        expect(rows).toHaveLength(4);
        for (const row of rows) {
          if (!row.closest('li')?.textContent?.includes('Email')) fireEvent.click(row);
        }
        fireEvent.click(screen.getByRole('button',{ name: /^Duyệt/ }));
        await vi.waitFor(()=>expect(decisions[0]?.filter(d=>d.applied)).toHaveLength(1));
        expect(useStore.getState().data.tasks.map(t=>t.title)).toEqual(['Email']);
        await ask('Còn những việc nào?');
        const note = history.find(m=>m.role==='assistant')?.content.split('[Kết quả:').at(-1);
        for (const title of ['API','PR','Slide']) expect(note).toMatch(new RegExp(title+'[^;]*bỏ qua'));
        expect(note).toMatch(/Email[^;]*đã áp/);
        return;
      }
      if (mode === 'disconnect') {
        expect(useAssistant.getState().msgs.at(-1)?.error).toBeTruthy();
        expect(screen.queryByRole('button', { name: /^(Duyệt|Chưa chọn)/ })).toBeNull();
        expect(useStore.getState().data.tasks).toEqual([]);
        return;
      }
      if (mode === 'series') {
        const rows = screen.getAllByRole('checkbox');
        expect(rows).toHaveLength(3);
        const friday = rows.find(el => el.closest('li')?.textContent?.includes('11/12'));
        expect(friday, rows.map(el => el.closest('li')?.textContent).join(' | ')).toBeDefined();
        fireEvent.click(friday!);
        fireEvent.click(screen.getByRole('button', { name: /^Duyệt/ }));
        expect(useStore.getState().data.tasks.map(t => t.repeatOn)).toEqual(['2026-12-07','2026-12-09']);
        await vi.waitFor(() => expect(decisions[0]?.filter(d => d.applied)).toHaveLength(1));
        return;
      }
      if (mode === 'groupCapacity') {
        act(() => useStore.getState().change('Có thêm ca trực', d => ({
          ...d, tasks:[{id:'shift', title:'Ca trực', start:360, duration:570, date:day, status:'scheduled', labelId:'canhan'}],
        })));
        fireEvent.click(screen.getByRole('button',{ name: /^Duyệt/ }));
        await vi.waitFor(()=>expect(decisions[0]?.map(d=>d.applied)).toEqual([true,false]));
        expect(eventsOf(useStore.getState().data.tasks,day).map(e=>e.title)).toEqual(['Ca trực','Gọi điện']);
        return;
      }
      if (mode === 'conflict') {
        act(() => useStore.getState().change('Thêm cuộc họp', d => ({
          ...d, tasks: [...d.tasks, { id: 'meeting', title: 'Họp', start: 1020, date: day, duration: 30, status: 'scheduled', labelId: 'viec' }],
        })));
        fireEvent.click(screen.getByRole('button', { name: /^Duyệt/ }));
        await vi.waitFor(() => expect(decisions).toHaveLength(1));
        expect(decisions[0].map(d => [d.accept, d.applied])).toEqual([[true,true],[true,false]]);
        expect(eventsOf(useStore.getState().data.tasks, day).map(e => e.title)).toEqual(['Gọi điện','Họp']);
        expect(outcomeNote(useAssistant.getState().msgs.at(-1)!)).toMatch(/Email.*trùng giờ/);
        return;
      }
      expect(screen.getByRole('region', { name: /^(Thêm|Xếp giờ|Dời) 1 việc$/ })).toBeInTheDocument();
      expect(useStore.getState().data.tasks).toHaveLength(0);
      if (mode === 'verifyStored') {
        let corrupted = false;
        const stop = useStore.subscribe(state => {
          if (corrupted || !state.data.tasks.length) return;
          corrupted = true;
          useStore.setState({ data: { ...state.data, tasks: state.data.tasks.map(task => ({ ...task, start: 1095 })) } });
        });
        try {
          fireEvent.click(screen.getByRole('button', { name: /^Duyệt/ }));
          await vi.waitFor(() => expect(decisions).toHaveLength(1));
          expect(decisions[0][0]).toMatchObject({ accept: true, applied: false });
          expect(eventsOf(useStore.getState().data.tasks, day)).toEqual([]);
          expect(useStore.getState().history).toHaveLength(0);
          expect(screen.getByText(/Dữ liệu đã được khôi phục/)).toBeInTheDocument();
        } finally {
          stop();
        }
        return;
      }
      if (mode === 'late') vi.setSystemTime(new Date(2026, 11, 10, 17, 12));
      fireEvent.click(screen.getByRole('button', { name: /^Duyệt/ }));
      await vi.waitFor(() => expect(decisions).toHaveLength(1));
      expect(decisions[0][0]).toMatchObject({ accept: true, applied: mode !== 'late' });
      if (mode === 'late') {
        expect(useStore.getState().data.tasks).toHaveLength(0);
        return;
      }
      expect(eventsOf(useStore.getState().data.tasks, day)).toMatchObject([{ title: 'Email', start: 1020, duration: 30 }]);
      expect(untimedOf(useStore.getState().data.tasks, day)).toEqual([]);
      act(() => useStore.getState().undo());
      expect(useStore.getState().data.tasks).toHaveLength(0);
      expect(outcomeNote(useAssistant.getState().msgs.at(-1)!)).toContain('đã hoàn tác');
      vi.setSystemTime(new Date(2026, 11, 10, 16, 34));
      await ask();
      fireEvent.click(screen.getByRole('button', { name: /^Duyệt/ }));
      expect(eventsOf(useStore.getState().data.tasks, day)).toHaveLength(1);
      await vi.waitFor(() => expect(decisions).toHaveLength(2));
    } finally {
      server.stdin.end();
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
      vi.useRealTimers();
    }
  }, 35000);
});
