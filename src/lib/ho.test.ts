import { capTranh } from '../components/ho/engine';
import { cauHo, gioCanh, oTranh, trang, vatCua } from './ho';

const cau = (o: Partial<Parameters<typeof cauHo>[0]>) => cauHo({ key: 'sap-toi', open: 3, done: 1, late: 0, h: 11, rain: false, name: 'Hà', hour: 11, ...o }).join(' ');

describe('câu chữ của hồ', () => {
  it('ban ngày là chiếc thuyền, chập tối là cánh hạc, mưa là chiếc thuyền', () => {
    expect(vatCua(9, false)).toBe('chiếc thuyền');
    expect(vatCua(18.2, false)).toBe('cánh hạc');
    expect(vatCua(2, false)).toBe('cánh hạc');
    expect(vatCua(9, true)).toBe('chiếc thuyền');
  });
  it('câu lớn theo giờ và số việc còn lại', () => {
    expect(cau({})).toBe('Còn ba chiếc thuyền. Cứ thong thả.');
    expect(cau({ open: 11 })).toBe('Mười một chiếc thuyền. Cứ từng chiếc một.');
    expect(cau({ open: 14 })).toBe('14 chiếc thuyền. Cứ từng chiếc một.');
    expect(cau({ h: 6.2, done: 0, open: 6 })).toBe('Chào buổi sớm. Sáu chiếc thuyền đang chờ ra khơi.');
    expect(cau({ h: 18.2, open: 4 })).toBe('Chiều buông rồi. Còn bốn cánh hạc.');
    expect(cau({ h: 21 })).toBe('Đêm xuống rồi. Còn ba cánh hạc.');
    expect(cau({ rain: true })).toBe('Mưa trên hồ. Còn ba chiếc thuyền.');
    expect(cau({ rain: true, tuyet: true })).toBe('Tuyết trên hồ. Còn ba chiếc thuyền.');
    expect(cau({ key: 'tre', late: 2, open: 4, toi: 2 })).toBe('Hai việc đã lỡ, hai việc sắp tới.');
    expect(cau({ key: 'tre', late: 2, open: 3 })).toBe('Hai việc đã lỡ, còn một việc nữa.');
    expect(cau({ key: 'tre', late: 1, open: 1, h: 21 })).toBe('Một việc đã lỡ, xếp lại nhé.');
    expect(cau({ key: 'xong', open: 0, hour: 20 })).toBe('Hết việc rồi. Đêm nay là của bạn.');
  });
});

describe('giờ, tranh và trăng', () => {
  it('chọn tay một cảnh thì đứng yên ở giờ của cảnh đó', () => {
    expect(gioCanh('day', true, 990)).toEqual({ h: 16.5, rain: false });
    expect(gioCanh('night', false, 990)).toEqual({ h: 21.6, rain: false });
    expect(gioCanh('rain', false, 990).rain).toBe(true);
    expect(gioCanh('snow', false, 990)).toEqual({ h: 14, rain: true, tuyet: true });
  });
  it('hòa hai tranh liền nhau theo giờ', () => {
    expect(capTranh(12)).toEqual(['day', 'day', 0]);
    const [a, b, m] = capTranh(16.4);
    expect([a, b]).toEqual(['day', 'sunset']);
    expect(m).toBeCloseTo(0.5, 5);
  });
  it('tranh phủ kín bề ngang màn hình ở mọi cỡ', () => {
    for (const [w, h] of [[1440, 900], [1920, 700], [1024, 1366], [390, 844], [320, 568]] as const) {
      const o = oTranh(w, h);
      expect(o.x).toBeLessThanOrEqual(0);
      expect(o.x + o.w).toBeGreaterThanOrEqual(w);
    }
  });
  it('ngày âm lịch', () => {
    expect(trang('2026-02-17').ngay).toBe(1); // mùng 1 Tết Bính Ngọ
    expect(trang('2026-09-25').ngay).toBe(15); // Trung thu
  });
});
