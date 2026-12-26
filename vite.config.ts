/// <reference types="vitest/config" />
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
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

const VENDOR_CHUNKS: Array<[string, RegExp]> = [
  ['vendor-react', /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler|zustand|@remix-run|cookie|set-cookie-parser)[\\/]/],
  ['vendor-supabase', /node_modules[\\/]@supabase[\\/]/],
  ['vendor-zod', /node_modules[\\/]zod[\\/]/],
];

export default defineConfig({
  plugins: [react(), assetManifest(), cssSauCanhMo()],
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
