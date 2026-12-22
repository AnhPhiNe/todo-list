"""Tách cành hoa khỏi tranh hồ thành lớp riêng, để hoa vẽ đúng độ nét màn hình và đung đưa mà không kéo theo bầu trời.

Đọc public/canh/day-1600.webp (cành sạch viền nhất) và public/ho/{cảnh}.webp. Ghi public/ho/:
  hoa.webp           cành hoa nền trong, gấp đôi cỡ tranh, vùng VUNG
  troi-{cảnh}.webp   miếng trời vá chỗ cành hoa cũ, vùng VUNG
  mat-na-2.webp      mặt nạ của cảnh, bỏ phần cành hoa
In ra ma trận màu của từng cảnh (hoa ban ngày -> hoa cảnh đó) để dán vào engine.ts.
"""
import sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd

VUNG = (992, 0, 1600, 440)
X0, Y0, X1, Y1 = VUNG
CANH = ("dawn", "day", "sunset", "night", "rain")
HO = "public/ho/"


def doc(p):
    return np.asarray(Image.open(p).convert("RGB")).astype(np.float64)[Y0:Y1, X0:X1] / 255


def va(img, lo):
    """Vá vùng `lo` bằng màu loang êm từ trời xung quanh (nghiệm Laplace, giải từ thô đến mịn)."""
    h, w = lo.shape
    if min(h, w) > 24:
        g = (~lo).astype(float)
        H, W = (h + 1) // 2, (w + 1) // 2
        pad = lambda a: np.pad(a, ((0, h % 2), (0, w % 2)) + ((0, 0),) * (a.ndim - 2), mode="edge")
        G = pad(g).reshape(H, 2, W, 2).sum((1, 3))
        S = pad(img * g[..., None]).reshape(H, 2, W, 2, 3).sum((1, 3))
        nho = va(np.where(G[..., None] > 0, S / np.maximum(G, 1)[..., None], 0), G == 0)
        to = np.stack([nd.zoom(nho[..., c], 2, order=1)[:h, :w] for c in range(3)], -1)
        out = np.where(lo[..., None], to, img)
    else:
        out = np.where(lo[..., None], img[~lo].mean(0), img)
    for _ in range(200):
        q = np.pad(out, ((1, 1), (1, 1), (0, 0)), mode="edge")
        out = np.where(lo[..., None], (q[:-2, 1:-1] + q[2:, 1:-1] + q[1:-1, :-2] + q[1:-1, 2:]) / 4, img)
    return out


def va_troi(img, lo):
    """Trời đổi màu theo chiều cao là chính: vá bằng màu của từng hàng (không tính mây), mép thì hòa dần vào trời thật."""
    may = (img[..., 0] > 0.42) & (img[..., 2] > 0.8) & (np.median(img[~lo], 0)[2] > 0.8)  # chỉ cảnh ngày có mây sáng
    ok = ~lo & ~nd.binary_dilation(may, iterations=6)
    hang = np.array([np.median(img[y][ok[y]], 0) if ok[y].sum() > 30 else [np.nan] * 3 for y in range(len(img))])
    ys = np.arange(len(hang))
    co = ~np.isnan(hang[:, 0])
    hang = np.stack([np.interp(ys, ys[co], hang[co, c]) for c in range(3)], -1)
    hang = nd.gaussian_filter1d(hang, 12, axis=0)[:, None]
    xa = nd.distance_transform_edt(lo)[..., None]
    # cảnh ngày: chặn màu mây trắng loang vào; cảnh khác loang êm hết miếng vá thì mới không lộ mảng
    tan = np.exp(-((xa / 16) ** 2)) if may.any() else 1
    return hang + va(img - hang, lo) * tan


def main():
    day = doc("public/canh/day-1600.webp")
    r, g, b = np.moveaxis(day, -1, 0)
    yy = np.arange(Y0, Y1)[:, None] / 1001
    # trời và mây ban ngày: xanh không kém đỏ. Hoa và cành thì đỏ trội hơn xanh, hoặc rất tối
    tho = ((r - b > 0.02) & (r - g > 0.06)) | (day.max(-1) < 0.42)
    nhan, n = nd.label(nd.binary_closing(tho, iterations=3))
    co = nd.sum(tho, nhan, np.arange(n + 1))
    tho &= (co > 60)[nhan]
    tho[:, :122] = False  # bên trái chỗ này chỉ có mây
    lo = nd.binary_dilation(tho, iterations=9)
    troi = va_troi(day, lo)
    lech = np.sqrt(((day - troi) ** 2).sum(-1))
    a = np.clip((lech - 0.10) / 0.22, 0, 1) * lo
    # lấp lỗ li ti giữa cánh hoa sáng
    a = np.maximum(a, nd.binary_erosion(nd.binary_closing(tho, iterations=2), iterations=2))
    a *= np.where(day.max(-1) > 0.42, 1 - np.clip((b - r - 0.02) * 8, 0, 1), 1)  # khe trời lọt giữa hai cánh
    # mép lấy màu từ trong cánh ra, khỏi dính màu trời
    trong = nd.binary_erosion(a > 0.97, iterations=1)
    _, (iy, ix) = nd.distance_transform_edt(~trong, return_indices=True)
    keo = day[iy, ix]
    w = np.clip(a, 0, 1)[..., None] ** 2 * trong[..., None]
    mau = day * w + keo * (1 - w)
    for c in CANH:
        s = doc(f"{HO}{c}.webp")
        lo2 = nd.binary_dilation(tho, iterations=12 if c == "day" else 24)
        t = va_troi(s, lo2)
        Image.fromarray((np.clip(t, 0, 1) * 255 + 0.5).astype("uint8")).save(f"{HO}troi-{c}.webp", quality=88, method=6)
        P = np.c_[day[trong], np.ones(trong.sum())]
        M, *_ = np.linalg.lstsq(P, s[trong], rcond=None)
        sai = np.abs(P @ M - s[trong]).mean()
        print(f"  {c}: [{', '.join(f'{v:.3f}'.rstrip('0').rstrip('.') for v in M.flatten())}],  // sai {sai:.3f}")
    # phóng đôi, làm nét, mép gọn
    size = ((X1 - X0) * 2, (Y1 - Y0) * 2)
    M2 = Image.fromarray((np.clip(mau, 0, 1) * 255 + 0.5).astype("uint8")).resize(size, Image.LANCZOS)
    m = np.asarray(M2).astype(float)
    m = np.clip(m + 0.9 * (m - nd.gaussian_filter(m, (1.6, 1.6, 0))), 0, 255)
    A = np.asarray(Image.fromarray((a * 255).astype("uint8")).resize(size, Image.LANCZOS)).astype(float) / 255
    A = np.clip((nd.gaussian_filter(A, 1.5) - 0.5) * 2.1 + 0.5, 0, 1)
    nh, k = nd.label(A > 0.3)
    A *= (nd.sum(A > 0.3, nh, np.arange(k + 1)) > 220)[nh] | (A == 0)
    Image.fromarray(np.dstack([m, A * 255]).round().astype("uint8"), "RGBA").save(HO + "hoa.webp", quality=88, alpha_quality=95, method=6)
    # mặt nạ: vùng cành hoa trở lại thành trời
    k = np.asarray(Image.open(HO + "mat-na.webp" if len(sys.argv) < 2 else sys.argv[1]).convert("RGB")).copy()
    h = k.shape[0] // 2
    y = int(0.41 * h)
    k[:y] = k[y, 0]
    k[h : h + y] = (0, 255, 0)
    Image.fromarray(k).save(HO + "mat-na-2.webp", quality=92, method=6)


if __name__ == "__main__":
    main()
