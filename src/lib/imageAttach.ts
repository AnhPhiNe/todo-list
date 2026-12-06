/**
 * Ảnh gửi kèm câu hỏi cho Trợ lý (thời khóa biểu, lịch ca, tờ sự kiện…): thu nhỏ và nén ngay trên máy trước khi gửi.
 *
 * Thu nhỏ theo TỔNG số điểm ảnh (tối đa `MAX_IMAGE_PIXELS`) và cạnh dài ≤ 2048 px, không theo cạnh dài cố định:
 * model tự thu ảnh về cỡ ~1,5 triệu điểm ảnh khi đọc chi tiết, nên gửi lớn hơn mức đó không thêm chữ nào cho model đọc,
 * còn thu theo cạnh dài thì ảnh chụp màn hình rất dài (bảng cuộn) bị hẹp bề ngang tới mức mất chữ nhỏ.
 * JPEG chất lượng ~0,85 cho chữ đen nền trắng còn nét; còn lớn hơn mức mục tiêu thì giảm chất lượng rồi thu nhỏ thêm.
 * Máy chủ nhận tối đa 1,5 MB và 2048 px mỗi cạnh (agent/app/images.py). Tiền tính theo số điểm ảnh model đọc, không theo
 * dung lượng tệp, nên nén chỉ để gửi nhanh và ổn định qua mạng di động.
 * Ảnh chỉ nằm trong bộ nhớ của cuộc trò chuyện đang mở, không lưu vào localStorage hay đồng bộ đám mây.
 */

/** Khớp MAX_IMAGE_SIDE phía máy chủ. */
export const MAX_IMAGE_SIDE = 2048;
/** Trên mức model tự thu về khi đọc chi tiết (~1,5 triệu điểm ảnh), chừa biên cho model đời sau. */
export const MAX_IMAGE_PIXELS = 2_400_000;
export const IMAGE_QUALITY = 0.85;
/** Mục tiêu sau khi nén (byte ảnh); máy chủ chặn ở 1,5 MB. */
export const TARGET_IMAGE_BYTES = 900_000;
export const SERVER_MAX_IMAGE_BYTES = 1_500_000;
/** Ảnh gốc quá lớn thì không thử giải mã (tránh treo máy yếu). */
export const MAX_SOURCE_BYTES = 25 * 1024 * 1024;
/** Đánh dấu trong lịch sử gửi lại cho Trợ lý: lượt sau chỉ biết từng có ảnh, không gửi lại ảnh. */
export const IMAGE_HISTORY_MARKER = '[đã gửi kèm 1 ảnh]';
/** Câu gửi kèm khi người dùng chỉ chọn ảnh mà không gõ gì. */
export const DEFAULT_IMAGE_PROMPT = 'Đọc ảnh này và thêm vào lịch giúp mình.';

export class ImageAttachError extends Error {}

/** Kích thước sau khi thu nhỏ (giữ tỉ lệ) để cạnh dài ≤ `maxSide` và tổng điểm ảnh ≤ `maxPixels`; ảnh nhỏ hơn giữ nguyên. */
export function fitSize(
  width: number,
  height: number,
  maxSide = MAX_IMAGE_SIDE,
  maxPixels = MAX_IMAGE_PIXELS,
): { width: number; height: number } {
  const k = Math.min(1, maxSide / Math.max(width, height), Math.sqrt(maxPixels / (width * height)));
  return { width: Math.max(1, Math.floor(width * k)), height: Math.max(1, Math.floor(height * k)) };
}

/** Số byte thật của ảnh trong data URL base64. */
export function dataUrlBytes(url: string): number {
  const i = url.indexOf(',');
  const b64 = i >= 0 ? url.slice(i + 1) : url;
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - pad;
}

type Source = { width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; close: () => void };

async function decode(file: Blob): Promise<Source> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { width: bmp.width, height: bmp.height, draw: (ctx, w, h) => ctx.drawImage(bmp, 0, 0, w, h), close: () => bmp.close?.() };
    } catch {
      /* thử cách dưới */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('decode'));
      el.src = url;
    });
    return {
      width: img.naturalWidth,
      height: img.naturalHeight,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      close: () => URL.revokeObjectURL(url),
    };
  } catch {
    URL.revokeObjectURL(url);
    throw new ImageAttachError('Không đọc được ảnh này. Bạn thử ảnh JPEG hoặc PNG khác nhé.');
  }
}

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new ImageAttachError('Không đọc được ảnh này. Bạn thử ảnh khác nhé.'));
    r.readAsDataURL(blob);
  });
}

/** Thu nhỏ và nén ảnh người dùng chọn thành data URL JPEG gọn để gửi Trợ lý. */
export async function compressImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new ImageAttachError('Chỉ gửi kèm được ảnh (ví dụ ảnh chụp thời khóa biểu).');
  if (file.size > MAX_SOURCE_BYTES) throw new ImageAttachError('Ảnh quá lớn. Bạn chụp lại hoặc chọn ảnh nhỏ hơn 25 MB nhé.');
  const src = await decode(file);
  try {
    if (!src.width || !src.height) throw new ImageAttachError('Không đọc được ảnh này. Bạn thử ảnh khác nhé.');
    let { width, height } = fitSize(src.width, src.height);
    const qualities = [IMAGE_QUALITY, 0.75, 0.65];
    for (let round = 0; round < 4; round++) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new ImageAttachError('Trình duyệt chưa xử lý được ảnh. Bạn thử trình duyệt khác nhé.');
      // nền trắng: ảnh PNG trong suốt không thành nền đen khi chuyển JPEG
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, width, height);
      src.draw(ctx, width, height);
      for (const q of qualities) {
        const blob = await toBlob(canvas, q);
        if (!blob) throw new ImageAttachError('Trình duyệt chưa xử lý được ảnh. Bạn thử trình duyệt khác nhé.');
        if (blob.size <= TARGET_IMAGE_BYTES) return await blobToDataUrl(blob);
        if (round === 3 && q === qualities[qualities.length - 1] && blob.size <= SERVER_MAX_IMAGE_BYTES) return await blobToDataUrl(blob);
      }
      ({ width, height } = fitSize(width * 0.8, height * 0.8));
    }
    throw new ImageAttachError('Ảnh quá chi tiết để gửi. Bạn cắt bớt phần không cần rồi thử lại nhé.');
  } finally {
    src.close();
  }
}
