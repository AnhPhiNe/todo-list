/**
 * Ảnh gửi kèm câu hỏi cho Trợ lý (thời khóa biểu, lịch ca, tờ sự kiện…): thu nhỏ và nén ngay trên máy trước khi gửi.
 *
 * Cạnh dài tối đa 1600 px, JPEG chất lượng ~0,8; còn lớn hơn mức mục tiêu thì giảm chất lượng rồi thu nhỏ thêm.
 * Máy chủ nhận tối đa 400 KB và 2048 px mỗi cạnh (agent/app/images.py), nên mục tiêu ở đây thấp hơn hẳn.
 * Ảnh chỉ nằm trong bộ nhớ của cuộc trò chuyện đang mở, không lưu vào localStorage hay đồng bộ đám mây.
 */

export const MAX_IMAGE_SIDE = 1600;
export const IMAGE_QUALITY = 0.8;
/** Mục tiêu sau khi nén (byte ảnh); máy chủ chặn ở 400 KB. */
export const TARGET_IMAGE_BYTES = 300_000;
export const SERVER_MAX_IMAGE_BYTES = 400_000;
/** Ảnh gốc quá lớn thì không thử giải mã (tránh treo máy yếu). */
export const MAX_SOURCE_BYTES = 25 * 1024 * 1024;
/** Đánh dấu trong lịch sử gửi lại cho Trợ lý: lượt sau chỉ biết từng có ảnh, không gửi lại ảnh. */
export const IMAGE_HISTORY_MARKER = '[đã gửi kèm 1 ảnh]';
/** Câu gửi kèm khi người dùng chỉ chọn ảnh mà không gõ gì. */
export const DEFAULT_IMAGE_PROMPT = 'Đọc ảnh này và thêm vào lịch giúp mình.';

export class ImageAttachError extends Error {}

/** Kích thước sau khi thu nhỏ để cạnh dài nhất không quá `max`; ảnh nhỏ hơn giữ nguyên. */
export function fitSize(width: number, height: number, max = MAX_IMAGE_SIDE): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= max) return { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) };
  const k = max / longest;
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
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
    const qualities = [IMAGE_QUALITY, 0.7, 0.6];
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
      ({ width, height } = fitSize(width, height, Math.round(Math.max(width, height) * 0.8)));
    }
    throw new ImageAttachError('Ảnh quá chi tiết để gửi. Bạn cắt bớt phần không cần rồi thử lại nhé.');
  } finally {
    src.close();
  }
}
