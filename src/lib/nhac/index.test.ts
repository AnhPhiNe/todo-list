import vercel from '../../../vercel.json';
import { BAI_DAU, DS_BAI } from './danhSach';
import { AM_EVENT, __datLaiNhac, baiSau, chonBai, dungNhac, langNhac, NHAC_KEY, ngheTiep, phatNhac, useNhac } from './index';

const g = useNhac.getState;
const khung = () => document.querySelector<HTMLIFrameElement>('.nhac-khung iframe');
let gui: { method: string; value?: unknown }[] = [];
const nhan = (method: string, value?: unknown, origin = 'https://w.soundcloud.com') =>
  window.dispatchEvent(new MessageEvent('message', { origin, source: khung()!.contentWindow, data: JSON.stringify({ method, value }) }));
const THO = DS_BAI.map((b) => ({ id: b.id }));

/** mở khung, trả lời danh sách và cho bài đang chọn có tiếng */
function moVaPhat() {
  phatNhac();
  nghe();
  nhan('ready');
  nhan('getSounds', THO);
  coTieng();
}
const nghe = () => vi.spyOn(khung()!.contentWindow!, 'postMessage').mockImplementation(((d: string) => void gui.push(JSON.parse(d))) as never);
const coTieng = (vt = 500) => nhan('playProgress', { soundId: g().bai[g().i].id, currentPosition: vt });
const lenh = (m: string) => gui.filter((x) => x.method === m);
const daLuu = () => JSON.parse(localStorage.getItem(NHAC_KEY) ?? '{}') as { id: number; vt: number; bat: boolean };

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  gui = [];
  __datLaiNhac();
});
afterEach(() => {
  __datLaiNhac();
  vi.useRealTimers();
});

describe('nhạc SoundCloud', () => {
  it('chưa bấm phát thì không mở gì tới SoundCloud; bài đầu là Sao Mình Chưa Nắm Tay Nhau', () => {
    expect(khung()).toBeNull();
    expect(g().bai[g().i].id).toBe(BAI_DAU);
  });

  it('bấm phát: chờ danh sách rồi phát đúng bài, có tiếng mới báo đang phát', () => {
    phatNhac();
    nghe();
    expect(new URL(khung()!.src).origin).toBe('https://w.soundcloud.com');
    nhan('ready');
    expect(lenh('skip')).toHaveLength(0);
    nhan('getSounds', THO);
    expect(lenh('skip').at(-1)?.value).toBe(g().i);
    expect(g().phat).toBe(false);
    coTieng();
    expect(g()).toMatchObject({ phat: true, cho: false, vt: 500 });
  });

  it('bỏ qua tin nhắn không đến từ SoundCloud', () => {
    phatNhac();
    nhan('ready', undefined, 'https://xau.example');
    expect(g().san).toBe(false);
  });

  it('danh sách trên SoundCloud đổi thứ tự thì vẫn phát đúng bài đang chọn', () => {
    phatNhac();
    nghe();
    nhan('ready');
    nhan('getSounds', [{ id: 9, title: 'Bài mới', duration: 1000, user: { username: 'Ai đó' }, permalink_url: 'https://soundcloud.com/a/b' }, ...THO]);
    expect(g().bai[0].ten).toBe('Bài mới');
    expect(g().bai[g().i].id).toBe(BAI_DAU);
    expect(lenh('skip').at(-1)?.value).toBe(g().i);
  });

  it('hết bài thì sang bài kế; đang lặp thì phát lại bài đó', () => {
    moVaPhat();
    const i = g().i;
    nhan('finish');
    expect(g().i).toBe(i + 1);
    coTieng();
    useNhac.setState({ lap: true });
    nhan('finish');
    expect(g().i).toBe(i + 1);
  });

  it('nghe tiếp đúng chỗ đang dở', () => {
    localStorage.setItem(NHAC_KEY, JSON.stringify({ v: 2, id: DS_BAI[4].id, vt: 60000 }));
    __datLaiNhac();
    phatNhac();
    nghe();
    nhan('ready');
    nhan('getSounds', THO);
    coTieng(100);
    expect(lenh('seekTo').at(-1)?.value).toBe(60000);
    expect(g().i).toBe(4);
  });

  it('mất mạng: báo lời dễ hiểu; bật từ màn Chào thì im lặng', () => {
    phatNhac();
    vi.advanceTimersByTime(12_100);
    expect(g().loi).toMatch(/Chưa mở được nhạc/);
    expect(khung()).toBeNull();
    __datLaiNhac();
    phatNhac({ im: true });
    vi.advanceTimersByTime(12_100);
    expect(g()).toMatchObject({ loi: '', cho: false });
  });

  it('trình duyệt chặn tiếng: đưa khung SoundCloud ra để chạm một lần', () => {
    phatNhac();
    nghe();
    nhan('ready');
    nhan('getSounds', THO);
    vi.advanceTimersByTime(7_100);
    expect(document.querySelector('.nhac-khung')).toHaveClass('hien');
    coTieng();
    expect(document.querySelector('.nhac-khung')).not.toHaveClass('hien');
  });

  it('bài lỗi thì tự sang bài khác, ba bài liền thì dừng và báo', () => {
    moVaPhat();
    nhan('error');
    nhan('error');
    expect(g().cho).toBe(true);
    nhan('error');
    expect(g()).toMatchObject({ cho: false, phat: false });
    expect(g().loi).toMatch(/không phát được/);
    expect(g().hong).toHaveLength(3);
  });

  it('hết phiên tập trung: nhỏ dần rồi dừng, vào phiên mới thì phát lại; tự bấm dừng thì không tự phát lại', () => {
    moVaPhat();
    langNhac(true);
    vi.advanceTimersByTime(3_100);
    expect(lenh('pause')).toHaveLength(1);
    nhan('pause');
    gui = [];
    langNhac(false);
    expect(lenh('play')).toHaveLength(1);
    nhan('play');
    langNhac(true);
    vi.advanceTimersByTime(3_100);
    nhan('pause');
    dungNhac();
    gui = [];
    langNhac(false);
    expect(lenh('play')).toHaveLength(0);
  });

  it('bật âm nền của Tập trung thì nhạc dừng', () => {
    const go = ngheTiep();
    moVaPhat();
    window.dispatchEvent(new Event(AM_EVENT));
    expect(g().phat).toBe(false);
    go();
  });

  it('lần sau: đang nghe dở thì chạm đầu tiên mới phát; đã bấm dừng thì thôi', () => {
    moVaPhat();
    expect(daLuu().bat).toBe(true);
    __datLaiNhac();
    let go = ngheTiep();
    expect(khung()).toBeNull();
    document.body.click();
    document.dispatchEvent(new Event('pointerup'));
    expect(khung()).not.toBeNull();
    go();
    dungNhac();
    expect(daLuu().bat).toBe(false);
    __datLaiNhac();
    go = ngheTiep();
    document.dispatchEvent(new Event('pointerup'));
    expect(khung()).toBeNull();
    go();
  });

  describe('tự phát ở Hôm nay', () => {
    const o = (duong: string, daChao = true) => {
      history.replaceState(null, '', duong);
      if (daChao) localStorage.setItem('nhip-welcomed', '1');
    };
    const cham = () => document.dispatchEvent(new Event('pointerup'));
    afterEach(() => history.replaceState(null, '', '/'));

    it('trình duyệt: cú chạm đầu tiên ở Hôm nay thì phát, trang khác thì đợi', () => {
      o('/lich');
      const go = ngheTiep();
      cham();
      expect(khung()).toBeNull();
      o('/hom-nay');
      expect(khung()).toBeNull();
      cham();
      expect(khung()).not.toBeNull();
      go();
    });

    it('trong app: cảnh mở xong là phát, không cần chạm', () => {
      o('/hom-nay');
      let xong = () => {};
      const go = ngheTiep((f) => ((xong = f), () => {}));
      expect(khung()).toBeNull();
      xong();
      expect(khung()).not.toBeNull();
      go();
    });

    it('đang ở màn Chào thì chưa phát', () => {
      o('/', false);
      const go = ngheTiep((f) => (f(), () => {}));
      cham();
      expect(khung()).toBeNull();
      go();
    });

    it('đã bấm dừng thì những lần sau không tự phát', () => {
      o('/hom-nay');
      dungNhac();
      __datLaiNhac();
      const go = ngheTiep((f) => (f(), () => {}));
      cham();
      expect(khung()).toBeNull();
      go();
    });

    it('bản ghi từ trước khi có tự phát: giữ âm lượng, bắt đầu từ bài mở đầu', () => {
      o('/hom-nay');
      localStorage.setItem(NHAC_KEY, JSON.stringify({ id: DS_BAI[0].id, vt: 9000, vol: 25, bat: false }));
      __datLaiNhac();
      expect(g().bai[g().i].id).toBe(BAI_DAU);
      expect(g().vol).toBe(25);
      const go = ngheTiep();
      cham();
      expect(khung()).not.toBeNull();
      go();
    });
  });

  it('âm lượng: máy tính 75, mức mặc định cũ 40 được nâng lên; điện thoại to hết mức vì không có thanh chỉnh', () => {
    expect(g().vol).toBe(75);
    localStorage.setItem(NHAC_KEY, JSON.stringify({ vol: 40, bat: false }));
    __datLaiNhac();
    expect(g().vol).toBe(75);
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    __datLaiNhac();
    expect(g().vol).toBe(100);
    vi.unstubAllGlobals();
  });

  it('chọn bài khác, bài sau; bấm lại bài đang phát là dừng', () => {
    moVaPhat();
    chonBai(7);
    coTieng();
    expect(g().i).toBe(7);
    baiSau();
    coTieng();
    expect(g().i).toBe(8);
    chonBai(8);
    expect(g().phat).toBe(false);
  });

  it('cấu hình bảo mật cho phép đúng khung SoundCloud và không nạp mã của họ', () => {
    const csp = vercel.headers.flatMap((h) => h.headers).find((h) => h.key === 'Content-Security-Policy')!.value;
    expect(csp).toContain('frame-src https://w.soundcloud.com;');
    expect(csp.match(/script-src[^;]*/)![0]).not.toContain('soundcloud');
  });
});
