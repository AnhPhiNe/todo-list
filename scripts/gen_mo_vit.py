"""Sinh hình con vịt cho cảnh mở app: public/mo/vit-<cảnh>.webp, mỗi tệp bốn ô vuông: thân, cánh, đầu, đầu cười.

Chạy từ gốc dự án:  python scripts/gen_mo_vit.py   (cần node, playwright + Edge, Pillow). Chạy lại khi đổi src/components/duck/duckSvg.ts.
Thân và đầu trong hình gốc dính liền nhau; ở đây tách ra để public/mo-canh.js cho đầu gật, cánh vỗ riêng.
"""

from __future__ import annotations

import base64
import io
import json
import subprocess
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
RA = ROOT / "public" / "mo"
O = 400  # cạnh một ô, px

LAY = "require('esbuild').buildSync({entryPoints:['src/components/duck/duckSvg.ts'],bundle:true,write:false,format:'cjs'}).outputFiles[0].text"
JS = "const m={exports:{}};new Function('module','exports'," + LAY + ")(m,m.exports);const r={};for(const c of ['dawn','day','sunset','night','rain'])r[c]=m.exports.duckSvgBody(c);process.stdout.write(JSON.stringify(r))"

VE = """async ([than, O]) => {
  const k = O / 64;
  const an = '.rp,.bub,.spl,.drop,.refl,.tw,.dots,.spk,.mep{display:none}';
  const mot = (c) => an + `.duck *{visibility:hidden}.duck .${c},.duck .${c} *{visibility:visible}`;
  const ve = async (css) => {
    const i = new Image();
    i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${O}" height="${O}" viewBox="0 0 64 64"><style>${css}</style>${than}</svg>`);
    await i.decode();
    return i;
  };
  const o = (w) => { const c = document.createElement('canvas'); c.width = w; c.height = O; return [c, c.getContext('2d')]; };
  const [t, canh, d1, d2] = [await ve(an + '.hd,.wing{display:none}'), await ve(mot('wing')), await ve(mot('hd') + '.happy{opacity:0}'), await ve(mot('hd') + '.eyes{display:none}')];
  const tron = (x) => { x.beginPath(); x.arc(39 * k, 26.3 * k, 10.9 * k, 0, 7); };
  const [thanC, a] = o(O);
  a.drawImage(t, 0, 0);
  a.globalCompositeOperation = 'destination-out'; tron(a); a.fill();
  a.globalCompositeOperation = 'destination-over'; // chỗ cổ, che dưới đầu
  const g = a.createLinearGradient(0, 25 * k, 0, 41 * k); g.addColorStop(0, '#fbe6ab'); g.addColorStop(1, '#f0cf86');
  a.fillStyle = g; a.beginPath(); a.ellipse(35.5 * k, 34.5 * k, 7.6 * k, 6.4 * k, 0, 0, 7); a.fill();
  const dau = (d) => { const [c, x] = o(O); x.save(); tron(x); x.clip(); x.drawImage(t, 0, 0); x.restore(); x.drawImage(d, 0, 0); return c; };
  const [ra, x] = o(4 * O);
  [thanC, canh, dau(d1), dau(d2)].forEach((c, i) => x.drawImage(c, i * O, 0));
  return ra.toDataURL('image/png').split(',')[1];
}"""


def main() -> None:
    than = json.loads(subprocess.run(["node", "-e", JS], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", check=True).stdout)
    RA.mkdir(exist_ok=True)
    with sync_playwright() as p:
        b = p.chromium.launch(channel="msedge")
        g = b.new_page()
        for canh, s in than.items():
            png = Image.open(io.BytesIO(base64.b64decode(g.evaluate(VE, [s, O]))))
            tep = RA / f"vit-{canh}.webp"
            png.save(tep, "WEBP", quality=88, method=6)
            print(tep.name, tep.stat().st_size // 1024, "KB")
        b.close()


if __name__ == "__main__":
    main()
