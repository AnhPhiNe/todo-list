"""Dựng ảnh chờ của phòng học (bia, cua, nen) từ chính cảnh 3D, để cảnh 3D lên hình thì không nhảy.

Chạy từ gốc dự án khi đang có  npx vite --port 5341 --strictPort --host 127.0.0.1 :
    python scripts/gen_bia_phong.py tuyet            (sang, ngay, chieu, dem, mua, tuyet)
Ghi public/phong/tv/{bia,cua,nen}-<buổi>*.webp. Cần playwright + Chrome, Pillow. Cỡ và góc theo chupPhong trong thuvien/canh.ts.
"""
import base64, io, sys
from PIL import Image
from playwright.sync_api import sync_playwright

JS = """async (gio) => {
  const { dungCanh } = await import('/src/pages/phong/thuvien/canh.ts');
  const c = await dungCanh(document.createElement('canvas'), { gio, giam: true });
  await c.san();
  const ra = {}, chup = (ten, w, h, ds, son, man) => {
    const e = document.createElement('canvas');
    [e.width, e.height] = [w, h];
    for (let i = 0; i < 2; i++) c.chupPhong(e, ds, gio, son, man);
    ra[ten] = e.toDataURL('image/png').split(',')[1];
  };
  for (const [ten, w, h] of [[`bia-${gio}`, 2040, 680], [`bia-${gio}-rong`, 2430, 450], [`bia-${gio}-doc`, 824, 1422], [`cua-${gio}`, 683, 262]]) chup(ten, w, h, [], '#7fa394');
  const nv = (loai, long, doi, ao) => ({ loai, long, doi, vai: 'mo', kinh: 'khong', co: 'khong', ao, mau: 'cham' });
  const ds = [nv('cao', 'cam', 'khong', 'yem'), nv('tho', 'trang', 'khong', 'khong'), nv('gau', 'trang', 'khong', 'khong'), nv('meo', 'xam', 'khong', 'khong')].map((n, i) => c.soan(i, n, false, 'hoc'));
  chup(`nen-${gio}`, 1120, 700, ds, '#c98f7a', { W: 1120, H: 700, o: { tren: 60, duoi: 60, trai: 0, phai: 0 } });
  return ra;
}"""
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", args=["--use-angle=d3d11"])
    g = b.new_page()
    g.on("pageerror", lambda e: print("LỖI", str(e)[:300]))
    g.goto("http://127.0.0.1:5341/chu/chu.css")
    for ten, s in g.evaluate(JS, sys.argv[1]).items():
        im = Image.open(io.BytesIO(base64.b64decode(s))).convert("RGB")
        im.save(f"public/phong/tv/{ten}.webp", quality=74, method=6)
        print(ten, im.size)
    b.close()
