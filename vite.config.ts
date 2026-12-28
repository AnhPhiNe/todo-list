/// <reference types="vitest/config" />
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defineConfig, type Plugin, type ResolvedConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Ghi /asset-manifest.json: danh sách mọi tệp /assets/ của bản build (cả chunk lazy).
 * public/sw.js đọc nó khi cài để cache sẵn toàn bộ app, nên các trang tách chunk vẫn mở được khi mất mạng.
 */
function assetManifest(): Plugin {
  let config: ResolvedConfig;
  let buildId = '';
  return {
    name: 'nhip-asset-manifest',
    apply: 'build',
    enforce: 'post', // sau khi Vite bỏ các tệp JS chỉ chứa CSS, kẻo danh sách có tệp không tồn tại
    configResolved(c) {
      config = c;
    },
    generateBundle(_options, bundle) {
      const files = Object.keys(bundle)
        .filter((f) => f.startsWith('assets/') && /\.(js|css)$/.test(f))
        .sort()
        .map((f) => `/${f}`);
      buildId = createHash('sha256').update(files.join('|')).digest('hex').slice(0, 12);
      this.emitFile({ type: 'asset', fileName: 'asset-manifest.json', source: JSON.stringify({ assets: files }) });
    },
    // sw.js đổi byte theo mỗi bản build thì trình duyệt mới cài lại và cache sẵn các chunk mới
    closeBundle() {
      const file = resolve(config.root, config.build.outDir, 'sw.js');
      try {
        const src = readFileSync(file, 'utf8');
        writeFileSync(file, src.replace("const BUILD_ID = 'dev';", `const BUILD_ID = '${buildId}';`));
      } catch {
        /* không có sw.js trong outDir */
      }
    },
  };
}

/**
 * Đưa thẻ CSS của bản build xuống sau cảnh mở app (#mo): để trong head thì trang trắng tới khi CSS tải xong.
 * Mã của app vẫn đợi CSS như cũ, vì trình duyệt không chạy script nằm sau một thẻ CSS chưa tải xong.
 */
function cssSauCanhMo(): Plugin {
  return {
    name: 'nhip-css-sau-canh-mo',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const css: string[] = [];
        const js: string[] = [];
        const con = html
          .replace(/\s*<link rel="stylesheet"[^>]*href="\/assets\/[^>]*>/g, (t) => (css.push(t.trim()), ''))
          .replace(/\s*<script type="module"[^>]*src="\/assets\/[^>]*><\/script>/g, (t) => (js.push(t.trim()), ''));
        return con.replace('</body>', `  ${[...css, ...js].join('\n    ')}\n  </body>`);
      },
    },
  };
}

/**
 * Tranh trong public/ho, canh, phong giữ nguyên tên khi vẽ lại, mà trình duyệt nhớ tới 8 ngày (vercel.json): người cũ sẽ thấy
 * cảnh mới lẫn thuyền cũ. Nên lúc dựng, mọi đường dẫn ảnh trong mã được gắn ?v= theo nội dung cả thư mục.
 */
const THU_MUC_ANH = ['ho', 'canh', 'phong'];
const DUONG_ANH = new RegExp(`(/(${THU_MUC_ANH.join('|')})/[^\\s'"\`)?]*\\.(?:webp|png|jpg|svg|bin|glb|json|tv))(?![\\w?])`, 'g');
export function gan(ma: string, v: Record<string, string>): string {
  return ma.replace(DUONG_ANH, (_, duong: string, thuMuc: string) => `${duong}?v=${v[thuMuc]}`);
}
function anhCoPhienBan(): Plugin {
  const v: Record<string, string> = {};
  let ra = '';
  return {
    name: 'nhip-anh-co-phien-ban',
    apply: 'build',
    enforce: 'pre',
    configResolved(c) {
      ra = resolve(c.root, c.build.outDir);
      for (const t of THU_MUC_ANH) {
        const goc = join(c.publicDir, t);
        const h = createHash('sha256');
        for (const f of (readdirSync(goc, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name))).sort()) h.update(f.slice(goc.length).replace(/\\/g, '/')).update(readFileSync(f));
        v[t] = h.digest('hex').slice(0, 8);
      }
    },
    transform(ma, id) {
      if (!/[\\/]src[\\/].*\.(tsx?|css)$/.test(id.split('?')[0]!)) return null;
      const moi = gan(ma, v);
      return moi === ma ? null : { code: moi, map: null };
    },
    // boot-sky.js tải trước tranh hồ: đường dẫn phải trùng với đường dẫn trong app, không thì tải hai lần
    closeBundle() {
      const file = join(ra, 'boot-sky.js');
      const ma = readFileSync(file, 'utf8');
      const moi = ma.replace(/(-900\.webp|\.webp)(?= (?:900|1600)w)/g, `$1?v=${v.ho}`);
      if (moi === ma) throw new Error('boot-sky.js đổi cách ghi đường dẫn tranh hồ, sửa lại anhCoPhienBan');
      writeFileSync(file, moi);
    },
  };
}

const VENDOR_CHUNKS: Array<[string, RegExp]> = [
  ['vendor-react', /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler|zustand|@remix-run|cookie|set-cookie-parser)[\\/]/],
  ['vendor-supabase', /node_modules[\\/]@supabase[\\/]/],
  ['vendor-zod', /node_modules[\\/]zod[\\/]/],
];

export default defineConfig({
  plugins: [anhCoPhienBan(), react(), assetManifest(), cssSauCanhMo()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          for (const [name, re] of VENDOR_CHUNKS) if (re.test(id)) return name;
          return undefined;
        },
      },
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    // máy chủ Trợ lý (agent/) chạy ở cổng 8000 khi phát triển
    proxy: { '/agent': 'http://127.0.0.1:8000' },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'tests/integration/*.test.tsx'],
  },
});
