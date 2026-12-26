import { CO_CHU, hamChu } from './hamChu';

const nhip = () => new Promise((r) => setTimeout(r, 0));

it('dựng chữ từng cỡ một lúc rảnh, dừng được giữa chừng và không để lại gì trên trang', async () => {
  const cho: Array<() => void> = [];
  vi.stubGlobal('requestIdleCallback', (f: () => void) => cho.push(f));
  vi.stubGlobal('cancelIdleCallback', () => undefined);
  const them = vi.spyOn(document.body, 'append');
  const dung = hamChu();
  await nhip();
  cho.shift()!();
  expect(them).toHaveBeenCalledTimes(1);
  expect(document.body.childElementCount).toBe(0);
  dung();
  cho.shift()!();
  expect(them).toHaveBeenCalledTimes(1);

  hamChu();
  await nhip();
  while (cho.length) cho.shift()!();
  expect(them).toHaveBeenCalledTimes(1 + CO_CHU.length);
  hamChu();
  await nhip();
  expect(cho).toHaveLength(0);
  vi.unstubAllGlobals();
});
