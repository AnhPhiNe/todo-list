import { act, fireEvent, render, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import { useSapLai } from './sapLai';
import { Sheet } from './Sheet';

const giamCu = window.matchMedia;
let goi: Array<{ e: Element; k: Keyframe[] }>;
beforeEach(() => {
  goi = [];
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  Element.prototype.animate = function (this: Element, k: Keyframe[]) {
    goi.push({ e: this, k });
    return { cancel() {}, onfinish: null, playState: 'finished' } as unknown as Animation;
  } as unknown as typeof Element.prototype.animate;
  Element.prototype.getAnimations = () => [];
  // mỗi phần tử có data-cao xếp chồng từ trên xuống
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    let y = 0;
    for (let t = this.previousElementSibling; t; t = t.previousElementSibling) y += Number((t as HTMLElement).dataset.cao ?? 0);
    const h = Number((this as HTMLElement).dataset.cao ?? 0);
    return { top: y, bottom: y + h, left: 0, right: 300, width: 300, height: h, x: 0, y, toJSON() {} };
  });
});
afterEach(() => {
  window.matchMedia = giamCu;
  delete (Element.prototype as Partial<Element>).animate;
  delete (Element.prototype as Partial<Element>).getAnimations;
  vi.restoreAllMocks();
});

function Thu() {
  const r = useRef<HTMLDivElement>(null);
  const [mo, setMo] = useState(false);
  useSapLai(r);
  return (
    <div ref={r}>
      <button type="button" data-cao="40" onClick={() => setMo(!mo)}>Mở</button>
      {mo && <section data-cao="100" data-testid="moi">mới</section>}
      <section data-cao="60" data-testid="duoi">dưới</section>
    </div>
  );
}
const khung = () => act(() => new Promise<void>((x) => requestAnimationFrame(() => x())));

it('mở thêm một phần: phần dưới trượt tới chỗ mới, phần mới hiện dần, nút đứng yên', async () => {
  render(<Thu />);
  fireEvent.click(screen.getByText('Mở'));
  await khung();
  const cua = (id: string) => goi.filter((g) => g.e === screen.getByTestId(id)).map((g) => g.k[0]);
  expect(cua('duoi')).toEqual([{ transform: 'translateY(-100px)' }]);
  expect(cua('moi')[0]).toMatchObject({ opacity: 0 });
  expect(goi).toHaveLength(2);
});

it('bấm mà không có gì đổi chỗ thì không động gì', async () => {
  render(<Thu />);
  fireEvent.click(screen.getByTestId('duoi'));
  await khung();
  expect(goi).toHaveLength(0);
});

it('đóng hộp trên máy tính: bản sao tan đi, không bấm hay đọc được, rồi tự gỡ', async () => {
  const { rerender } = render(<Sheet open onClose={() => {}} title="Thử"><input defaultValue="chữ đang gõ" /></Sheet>);
  rerender(<Sheet open={false} onClose={() => {}} title="Thử"><input /></Sheet>);
  expect(screen.queryByRole('dialog')).toBeNull();
  await act(async () => {});
  const ma = document.querySelector('.dang-tan')!;
  expect(ma).toHaveAttribute('inert');
  expect(ma.querySelector('input')).toHaveValue('chữ đang gõ');
  await act(() => new Promise((x) => setTimeout(x, 230)));
  expect(document.querySelector('.dang-tan')).toBeNull();
});
