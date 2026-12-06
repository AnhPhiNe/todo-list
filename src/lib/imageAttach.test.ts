import { compressImage, dataUrlBytes, fitSize, IMAGE_QUALITY, ImageAttachError, MAX_IMAGE_SIDE, TARGET_IMAGE_BYTES } from './imageAttach';

/** Canvas giả: toBlob trả blob có cỡ do `sizeOf` quyết định theo kích thước canvas và chất lượng. */
function mockCanvas(sizeOf: (w: number, h: number, q: number) => number) {
  const draws: Array<[number, number]> = [];
  const blobs: Array<{ w: number; h: number; q: number; type: string }> = [];
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    return {
      fillStyle: '',
      fillRect: vi.fn(),
      drawImage: (_src: unknown, _x: number, _y: number, w: number, h: number) => draws.push([w, h]),
    } as unknown as CanvasRenderingContext2D;
  } as unknown as HTMLCanvasElement['getContext']);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
    this: HTMLCanvasElement,
    cb: BlobCallback,
    type?: string,
    q?: number,
  ) {
    blobs.push({ w: this.width, h: this.height, q: q ?? 1, type: type ?? '' });
    cb(new Blob([new Uint8Array(sizeOf(this.width, this.height, q ?? 1))], { type: type ?? 'image/png' }));
  });
  return { draws, blobs };
}

function mockBitmap(width: number, height: number) {
  const close = vi.fn();
  const fn = vi.fn(async () => ({ width, height, close }) as unknown as ImageBitmap);
  vi.stubGlobal('createImageBitmap', fn);
  return { fn, close };
}

const photo = (type = 'image/jpeg', size = 3_000_000) => new File([new Uint8Array(size)], 'tkb.jpg', { type });

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('fitSize', () => {
  it('thu cạnh dài về 1600 px, giữ tỉ lệ; ảnh nhỏ giữ nguyên', () => {
    expect(fitSize(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitSize(1080, 2400)).toEqual({ width: 720, height: 1600 });
    expect(fitSize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(MAX_IMAGE_SIDE).toBe(1600);
  });
});

describe('dataUrlBytes', () => {
  it('đếm đúng số byte của base64 có đệm', () => {
    expect(dataUrlBytes('data:image/jpeg;base64,QUJD')).toBe(3);
    expect(dataUrlBytes('data:image/jpeg;base64,QUI=')).toBe(2);
    expect(dataUrlBytes('data:image/jpeg;base64,QQ==')).toBe(1);
  });
});

describe('compressImage', () => {
  it('ảnh chụp lớn: thu về 1600 px, JPEG chất lượng 0,8, dưới mức mục tiêu', async () => {
    const { close } = mockBitmap(4032, 3024);
    const { draws, blobs } = mockCanvas(() => 180_000);
    const url = await compressImage(photo());
    expect(url.startsWith('data:image/jpeg;base64,')).toBe(true);
    expect(dataUrlBytes(url)).toBe(180_000);
    expect(draws).toEqual([[1600, 1200]]);
    expect(blobs).toEqual([{ w: 1600, h: 1200, q: IMAGE_QUALITY, type: 'image/jpeg' }]);
    expect(close).toHaveBeenCalled();
  });

  it('còn lớn thì giảm chất lượng rồi thu nhỏ thêm cho tới khi vừa', async () => {
    mockBitmap(3000, 2000);
    // chỉ vừa khi cạnh dài ≤ 1280 và chất lượng 0,6
    const { blobs } = mockCanvas((w, _h, q) => (w <= 1280 && q <= 0.6 ? TARGET_IMAGE_BYTES - 1 : TARGET_IMAGE_BYTES * 2));
    const url = await compressImage(photo());
    expect(dataUrlBytes(url)).toBeLessThanOrEqual(TARGET_IMAGE_BYTES);
    expect(blobs.map((b) => [b.w, b.q])).toEqual([
      [1600, 0.8],
      [1600, 0.7],
      [1600, 0.6],
      [1280, 0.8],
      [1280, 0.7],
      [1280, 0.6],
    ]);
  });

  it('nén mãi không vừa thì báo lỗi rõ ràng', async () => {
    mockBitmap(2000, 2000);
    mockCanvas(() => 900_000);
    await expect(compressImage(photo())).rejects.toThrow(/quá chi tiết/);
  });

  it('không phải ảnh hoặc ảnh gốc quá lớn thì từ chối trước khi đọc', async () => {
    const { fn } = mockBitmap(100, 100);
    await expect(compressImage(new File(['x'], 'a.pdf', { type: 'application/pdf' }))).rejects.toThrow(ImageAttachError);
    await expect(compressImage(photo('image/png', 26 * 1024 * 1024))).rejects.toThrow(/25 MB/);
    expect(fn).not.toHaveBeenCalled();
  });

  it('trình duyệt không giải mã được ảnh thì báo chọn ảnh khác', async () => {
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => {
        throw new Error('bad');
      }),
    );
    // cách dự phòng bằng thẻ ảnh cũng không giải mã được
    vi.stubGlobal(
      'Image',
      class {
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_v: string) {
          queueMicrotask(() => this.onerror?.());
        }
      },
    );
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() }));
    await expect(compressImage(photo())).rejects.toThrow(/Không đọc được ảnh/);
  });
});
