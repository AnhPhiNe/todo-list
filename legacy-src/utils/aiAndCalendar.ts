import type { AppState, Subtask, Task, TimeSlot } from '../types';
import { addDays, calcEndTime, dateKey, fmtDur, getStreak, getTodayDate, minsToTime, PRIO_ORD, slotFromTime, SLOTS, timeToMins } from './dates';

/**
 * 1. Hybrid AI Subtask Breakdown:
 *    - Works 100% locally offline via smart Vietnamese task heuristics
 *    - Automatically upgrades to Gemini 2.5 Flash if user optionally provides a personal Gemini API key in Settings (BYOK)
 */
export async function generateSubtasksForTask(
  taskText: string,
  taskNote: string,
  geminiApiKey?: string
): Promise<{ steps: string[]; usedGemini: boolean }> {
  const cleanKey = (geminiApiKey || '').trim();
  if (cleanKey) {
    try {
      const prompt = `Bạn là trợ lý năng suất cho ứng dụng Nhịp. Hãy chia nhỏ công việc sau thành đúng 4 bước hành động ngắn gọn, cụ thể bằng tiếng Việt (mỗi bước tối đa 10 từ, không đánh số thứ tự, trả về đúng mảng JSON chuỗi, ví dụ ["Bước 1","Bước 2","Bước 3","Bước 4"]).\nCông việc: ${taskText}${taskNote ? `\nGhi chú: ${taskNote}` : ''}`;
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(cleanKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.4, responseMimeType: 'application/json' },
          }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const parsed = JSON.parse(rawText);
        if (Array.isArray(parsed) && parsed.length >= 2) {
          return {
            steps: parsed
              .slice(0, 5)
              .map((s) => String(s).replace(/^\d+[.)]\s*/, '').trim())
              .filter(Boolean),
            usedGemini: true,
          };
        }
      }
    } catch {
      // gracefully fallback to local smart heuristics
    }
  }

  return { steps: buildLocalSubtasks(taskText), usedGemini: false };
}

function buildLocalSubtasks(text: string): string[] {
  const lower = text.toLowerCase();
  if (/báo cáo|report|slide|trình bày|tổng kết/.test(lower)) {
    return [
      'Tổng hợp số liệu & tài liệu đầu vào',
      'Lập dàn ý 3 điểm nhấn cốt lõi',
      'Hoàn thiện nội dung & biểu đồ chính',
      'Rà soát lỗi chính tả và gửi duyệt',
    ];
  }
  if (/email|thư|phản hồi|khách hàng|trả lời/.test(lower)) {
    return [
      'Đọc kỹ câu hỏi & gạch đầu dòng ý cần trả lời',
      'Kiểm tra thông tin đính kèm hoặc báo giá',
      'Soạn phản hồi ngắn gọn, rõ hạn tiếp theo',
      'Đọc lại một lượt trước khi bấm gửi',
    ];
  }
  if (/họp|gọi|call|trao đổi|chốt|nhóm|team/.test(lower)) {
    return [
      'Liệt kê 3 câu hỏi cần chốt trong cuộc gọi',
      'Chuẩn bị tài liệu hoặc màn hình cần chia sẻ',
      'Ghi lại quyết định và người phụ trách',
      'Gửi tin nhắn tóm tắt sau buổi trao đổi',
    ];
  }
  if (/đọc|sách|học|nghiên cứu|ôn|khóa/.test(lower)) {
    return [
      'Tắt thông báo & chọn không gian yên tĩnh',
      'Đọc tập trung một mạch trong 20–25 phút',
      'Ghi lại 2–3 ý tâm đắc vào sổ tay',
      'Rút ra 1 điều nhỏ để áp dụng thực tế',
    ];
  }
  if (/code|lập trình|fix|bug|thiết kế|giao diện|web|app/.test(lower)) {
    return [
      'Xác định rõ tiêu chí hoàn thành (Done)',
      'Triển khai phần lõi quan trọng nhất trước',
      'Kiểm thử các trường hợp biên & giao diện',
      'Dọn gọn mã nguồn và lưu bản kiểm tra',
    ];
  }
  if (/chợ|mua|dọn|nhà|đồ|chuẩn bị|nấu/.test(lower)) {
    return [
      'Ghi nhanh danh sách món / vật dụng cần thiết',
      'Kiểm tra lại những gì đã có sẵn ở nhà',
      'Hoàn tất mua sắm hoặc sắp xếp gọn gàng',
    ];
  }
  return [
    'Chuẩn bị tài liệu & không gian tập trung',
    `Xử lý phần quan trọng nhất của "${text.slice(0, 26)}"`,
    'Kiểm tra lại kết quả chi tiết',
    'Hoàn tất & đánh dấu kết thúc',
  ];
}

export function createSubtaskItems(steps: string[]): Subtask[] {
  const base = Date.now();
  return steps.map((text, i) => ({ id: base + i, text, done: false }));
}

/**
 * 2. Smart Day Auto-Scheduler (Google Calendar + Sunsama inspired):
 *    - Resolves overlapping slots, respects priorities (High -> morning/early slot),
 *      staggers durations cleanly with a 5-min breathing buffer.
 */
export function smartOrganizeDayTasks(tasks: Task[], currentSlot: TimeSlot): { tasks: Task[]; movedCount: number } {
  const doneTasks = tasks.filter((t) => t.done);
  const undone = [...tasks.filter((t) => !t.done)].sort(
    (a, b) => PRIO_ORD[a.prio] - PRIO_ORD[b.prio] || a.time.localeCompare(b.time)
  );

  // Start placing from the later of 08:30 or the start of the active slot when organizing today
  const slotStartMap: Record<TimeSlot, number> = { 0: 8 * 60 + 30, 1: 13 * 60 + 30, 2: 19 * 60 + 30 };
  let cursor = slotStartMap[currentSlot];
  let movedCount = 0;

  const scheduled: Task[] = undone.map((t) => {
    const dur = t.duration || 30;
    const origMins = timeToMins(t.time);
    // Keep original time if it's already >= cursor and doesn't overlap; otherwise place cleanly at cursor
    const targetMins = origMins >= cursor ? origMins : cursor;
    const clamped = Math.min(23 * 60 + 15, targetMins);
    const nextTime = minsToTime(clamped);
    const nextSlot = slotFromTime(nextTime);
    if (nextTime !== t.time || nextSlot !== t.slot) movedCount++;
    cursor = clamped + dur + 5; // 5-minute breathing gap
    return { ...t, time: nextTime, slot: nextSlot };
  });

  return {
    tasks: [...doneTasks, ...scheduled].sort((a, b) => a.time.localeCompare(b.time) || PRIO_ORD[a.prio] - PRIO_ORD[b.prio]),
    movedCount,
  };
}

/**
 * 3. Hybrid AI Daily & Weekly Garden Coach Insight
 */
export async function generateGardenCoachInsight(state: AppState): Promise<{ text: string; usedGemini: boolean }> {
  const td = getTodayDate();
  const tk = dateKey(td);
  const todayTasks = state.tasksByDate[tk] || [];
  const tdDone = todayTasks.filter((t) => t.done).length;
  const tdAll = todayTasks.length;
  const focusToday = state.focusLog[tk] || 0;
  const habitsDone = state.habits.filter((h) => h.log[tk] || h.freezeLog?.[tk]).length;
  const habitsAll = state.habits.length;

  // Find strongest and most fragile habit
  const sortedHabits = [...state.habits].sort((a, b) => getStreak(b) - getStreak(a));
  const bestHabit = sortedHabits[0];
  const weakHabit = [...state.habits].sort((a, b) => {
    let ca = 0;
    let cb = 0;
    for (let i = 0; i < 7; i++) {
      const k = dateKey(addDays(td, -i));
      if (a.log[k] || a.freezeLog?.[k]) ca++;
      if (b.log[k] || b.freezeLog?.[k]) cb++;
    }
    return ca - cb;
  })[0];

  const cleanKey = (state.geminiApiKey || '').trim();
  if (cleanKey) {
    try {
      const summaryPrompt = `Bạn là người đồng hành dịu dàng của ứng dụng vườn thói quen "Nhịp". Hãy viết đúng 2 câu nhận xét ấm áp, cụ thể bằng tiếng Việt (tối đa 45 từ, không dùng markdown hay emoji) cho ${state.name} cuối ngày hôm nay:\n- Việc hôm nay: xong ${tdDone}/${tdAll} việc\n- Tập trung hôm nay: ${fmtDur(focusToday)} (mục tiêu ${state.goalMins}p)\n- Thói quen nhà kính: ${habitsDone}/${habitsAll} loài\n- Thói quen bền nhất: ${bestHabit ? `${bestHabit.text} (${getStreak(bestHabit)} ngày)` : 'chưa có'}\n- Thói quen cần chăm hơn: ${weakHabit ? weakHabit.text : 'không có'}`;
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(cleanKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: summaryPrompt }] }],
            generationConfig: { temperature: 0.7 },
          }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        const text = (data?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
        if (text) return { text, usedGemini: true };
      }
    } catch {
      // fallback below
    }
  }

  // Local intelligent coaching heuristic
  const parts: string[] = [];
  if (tdAll > 0 && tdDone === tdAll && habitsDone === habitsAll) {
    parts.push(`Một ngày trọn vẹn 100% với ${fmtDur(focusToday)} tập trung — khu vườn của ${state.name} hôm nay nở rộ rực rỡ.`);
  } else if (focusToday >= state.goalMins) {
    parts.push(`Hôm nay ${state.name} đã vượt ngưỡng tập trung ${state.goalMins}p (${fmtDur(focusToday)}) và hoàn thành ${tdDone}/${tdAll} việc.`);
  } else {
    parts.push(`Hôm nay bạn đã đi được ${tdDone}/${tdAll} đầu việc và chăm ${habitsDone}/${habitsAll} loài cây trong nhà kính.`);
  }

  if (weakHabit && !weakHabit.log[tk]) {
    parts.push(`Gợi ý nhỏ: ngày mai thử dành 10 phút sớm hơn cho "${weakHabit.text}" để nối lại nhịp nhé.`);
  } else if (bestHabit && getStreak(bestHabit) >= 5) {
    parts.push(`Phong độ "${bestHabit.text}" (${getStreak(bestHabit)} ngày liền) đang là điểm tựa rất vững cho cả tuần.`);
  } else {
    parts.push('Hãy dời gọn các việc chưa kịp làm sang ngày mai rồi nghỉ ngơi thật nhẹ đầu.');
  }

  return { text: parts.join(' '), usedGemini: false };
}

/**
 * 4. Standard iCalendar (.ics) Export for Google Calendar / Apple Calendar
 */
export function exportTasksToIcs(tasks: Task[], dateKeyStr: string): void {
  const compactDate = dateKeyStr.replace(/-/g, '');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

  const escapeIcs = (s: string) =>
    s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');

  const events = tasks.map((t) => {
    const startClean = (t.time || '09:00').replace(':', '') + '00';
    const endClean = calcEndTime(t.time || '09:00', t.duration || 30).replace(':', '') + '00';
    const subLines = (t.subtasks || []).map((st) => `${st.done ? '[x]' : '[ ]'} ${st.text}`).join('\n');
    const desc = [t.note, subLines].filter(Boolean).join('\n');
    const rrule =
      t.repeat === 'daily'
        ? '\r\nRRULE:FREQ=DAILY'
        : t.repeat === 'weekdays'
          ? '\r\nRRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR'
          : '';
    return [
      'BEGIN:VEVENT',
      `UID:nhip-${dateKeyStr}-${t.id}@nhip.app`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${compactDate}T${startClean}`,
      `DTEND:${compactDate}T${endClean}`,
      `SUMMARY:${escapeIcs(t.text)}`,
      desc ? `DESCRIPTION:${escapeIcs(desc)}` : null,
      rrule ? rrule.trim() : null,
      'END:VEVENT',
    ]
      .filter(Boolean)
      .join('\r\n');
  });

  const icsContent = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Nhip//Botanical Focus & Tasks//VI',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...events,
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `nhip-lich-${dateKeyStr}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}
