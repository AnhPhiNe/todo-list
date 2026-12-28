import { addDays } from './time';
import { insertTip, splitExample, QUICK_EXAMPLES, QUICK_EXAMPLES_SHORT, QUICK_EXAMPLES_TINY, QUICK_TIPS } from './quickTips';
import { parseQuickAdd } from './quickadd';
import { CORE_LABELS } from '../store/seed';

const TODAY = '2026-12-13'; // chủ nhật
const parse = (s: string) => parseQuickAdd(s, { today: TODAY, labels: CORE_LABELS, now: 600 });

describe('ví dụ gõ nhanh: parseQuickAdd hiểu đúng từng ví dụ, theo đúng một thứ tự', () => {
  it('Ôn từ vựng 30 phút #học thứ sáu', () => {
    expect(parse(QUICK_EXAMPLES[0])).toMatchObject({ title: 'Ôn từ vựng', duration: 30, labelId: 'hoc', date: '2026-12-18' });
  });
  it('Gọi khách 15 phút #việc mai 9h gấp', () => {
    expect(parse(QUICK_EXAMPLES[1])).toMatchObject({ title: 'Gọi khách', duration: 15, labelId: 'viec', date: addDays(TODAY, 1), start: 540, urgent: true });
  });
  it('Chạy bộ 45 phút #sức-khỏe thứ bảy', () => {
    expect(parse(QUICK_EXAMPLES[2])).toMatchObject({ title: 'Chạy bộ', duration: 45, labelId: 'sk', date: '2026-12-19' });
  });
  it('bản ngắn và rất ngắn cũng hiểu đúng, không sinh nhãn mới', () => {
    for (const s of [...QUICK_EXAMPLES_SHORT, ...QUICK_EXAMPLES_TINY]) {
      const r = parse(s);
      expect(r.title).not.toBe('');
      expect(r.newLabel).toBeUndefined();
      expect(r.duration).toBeGreaterThan(0);
    }
  });
  it('thứ tự thống nhất: thời lượng, nhãn, ngày, giờ, gấp ở thẻ mẹo; mỗi mẹo được parse hiểu', () => {
    expect(QUICK_TIPS.map((t) => t.note)).toEqual(['thời lượng', 'nhãn', 'ngày', 'giờ làm', 'đánh dấu gấp']);
    expect(parse(`Việc ${QUICK_TIPS[0].insert}`).duration).toBe(15);
    expect(parse(`Việc ${QUICK_TIPS[1].insert}`).labelId).toBe('viec');
    expect(parse(`Việc ${QUICK_TIPS[2].insert}`).date).toBe(addDays(TODAY, 1));
    expect(parse(`Việc ${QUICK_TIPS[3].insert}`).start).toBe(540);
    expect(parse(`Việc ${QUICK_TIPS[4].insert}`).urgent).toBe(true);
    for (const e of QUICK_EXAMPLES) {
      const at = (t: string) => e.indexOf(t);
      const order = [at('phút'), at('#'), at('thứ') >= 0 ? at('thứ') : at('mai'), at('9h'), at('gấp')].filter((n) => n >= 0);
      expect(order).toEqual([...order].sort((a, b) => a - b));
    }
  });
});

describe('splitExample', () => {
  it('tô đúng các phần theo thứ tự thời lượng, nhãn, ngày, giờ, gấp; ghép lại bằng đúng câu gốc', () => {
    expect(splitExample('Gọi khách 15 phút #việc mai 9h gấp').filter((p) => p.kind).map((p) => [p.kind, p.text])).toEqual([['dur', '15 phút'], ['label', '#việc'], ['day', 'mai'], ['time', '9h'], ['urgent', 'gấp']]);
    expect(splitExample('Gọi khách 15 phút #việc mai 9h gấp')[0]).toEqual({ text: 'Gọi khách ' });
    for (const e of QUICK_EXAMPLES) expect(splitExample(e).map((p) => p.text).join('')).toBe(e);
    expect(splitExample('Ôn từ vựng 30 phút #học thứ sáu').map((p) => p.kind)).toEqual([undefined, 'dur', undefined, 'label', undefined, 'day']);
  });
});

describe('insertTip', () => {
  it('chèn cuối câu, cách một dấu cách, kết thúc bằng dấu cách', () => {
    expect(insertTip('', '30 phút')).toBe('30 phút ');
    expect(insertTip('Ôn bài', '30 phút')).toBe('Ôn bài 30 phút ');
    expect(insertTip('Ôn bài   ', '#học')).toBe('Ôn bài #học ');
  });
  it('nhiều dòng: chèn vào dòng cuối', () => {
    expect(insertTip('A\nB', 'gấp')).toBe('A\nB gấp ');
    expect(insertTip('A\n', 'gấp')).toBe('A\ngấp ');
  });
});
