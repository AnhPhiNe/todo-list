"""Sinh hình con vịt cho cảnh mở app: public/mo/vit-<cảnh>.webp, mỗi tệp bốn ô vuông: thân, cánh, đầu, đầu cười.

Chạy từ gốc dự án:  python scripts/gen_mo_vit.py   (cần node, playwright + Edge, Pillow). Chạy lại khi đổi src/components/duck/duckSvg.ts.
Thân, cánh, đầu vẽ riêng từng lớp để public/mo-canh.js cho đầu gật, cánh vỗ riêng.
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
JS = "const m={exports:{}};new Function('module','exports'," + LAY + ")(m,m.exports);const r={};for(const c of ['dawn','day','sunset','night','rain','snow'])r[c]=m.exports.duckSvgBody(c);process.stdout.write(JSON.stringify(r))"

VE = """async ([than, O]) => {
  const an = '.rp,.bub,.spl,.drop,.refl,.tw,.spk,.mep{display:none}';
  const mot = (c) => an + `.duck *{visibility:hidden}.duck .${c},.duck .${c} *{visibility:visible}`;
  const ve = async (css) => {
    const i = new Image();
    i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${O}" height="${O}" viewBox="0 0 64 64"><style>${css}</style>${than}</svg>`);
    await i.decode();
    return i;
  };
  const o = (w) => { const c = document.createElement('canvas'); c.width = w; c.height = O; return [c, c.getContext('2d')]; };
  // nhóm không tên trong .duck: ba nét đầu là thân, hai nét sau là đầu, rồi tới cánh
  const g0 = '.duck>g:not([class])>path:nth-child';
  const dau = `${an}.duck *{visibility:hidden}${g0}(4),${g0}(5),.duck .hd,.duck .hd *{visibility:visible}`;
  const bon = [await ve(`${an}.hd,.wing,${g0}(4),${g0}(5){display:none}`), await ve(mot('wing')), await ve(dau + '.happy{opacity:0}'), await ve(dau + '.eyes{display:none}')];
  const [ra, x] = o(4 * O);
  bon.forEach((c, i) => x.drawImage(c, i * O, 0));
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
