// Ghi danh sách tệp giao diện cho app Android tự cập nhật (android/.../CapNhat.java đọc).
//   node scripts/ban-app.mjs dist           sau khi dựng web: ghi dist/app/moi.json để app trên điện thoại hỏi có gì mới
//   node scripts/ban-app.mjs dist-app --app  đóng vào APK: dọn tệp thừa rồi ghi dist-app/ban.json
// android/ban.json: ma/ten = phiên bản APK, canMay = phần Android cũ nhất chạy được giao diện này (tăng khi giao diện
// gọi hàm mới của plugin Nhip), tai/ghiChu = link và lời báo khi có APK mới.
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [ra, kieu] = process.argv.slice(2);
const vaoApk = kieu === '--app';
// chỉ trình duyệt mới cần
const THUA = ['splash', 'screenshots', 'shortcuts', 'og-image.jpg', 'robots.txt', 'sw.js', 'asset-manifest.json', 'manifest.webmanifest', '.well-known', 'tai'];

const js = readdirSync(join(ra, 'assets')).filter((f) => f.endsWith('.js')).map((f) => readFileSync(join(ra, 'assets', f), 'utf8')).join('');
const thieu = [
  [/https:\/\/[a-z0-9]+\.supabase\.co/, 'VITE_SUPABASE_URL'],
  [/\.hf\.space|\.onrender\.com/, 'VITE_AGENT_URL'],
].filter(([re]) => !re.test(js)).map(([, ten]) => ten);
if (thieu.length) {
  console[vaoApk ? 'error' : 'warn'](`Thiếu ${thieu.join(', ')}: ${vaoApk ? 'app sẽ không đăng nhập hay gọi Trợ lý được. Xem .env.example.' : 'không phát hành giao diện này cho app Android.'}`);
  process.exit(vaoApk ? 1 : 0);
}

if (vaoApk) for (const t of THUA) rmSync(join(ra, t), { recursive: true, force: true });
const BO = new Set([...THUA, 'app', 'ban.json']);
const tep = [];
const quet = (thuMuc) => {
  for (const e of readdirSync(join(ra, thuMuc), { withFileTypes: true })) {
    const p = thuMuc ? `${thuMuc}/${e.name}` : e.name;
    if (!thuMuc && BO.has(e.name)) continue;
    if (e.isDirectory()) quet(p);
    else {
      if (!/^[A-Za-z0-9._/-]+$/.test(p)) throw new Error(`Tên tệp app không tải được: ${p}`);
      const b = readFileSync(join(ra, p));
      tep.push({ p, h: createHash('sha256').update(b).digest('hex'), n: b.length });
    }
  }
};
quet('');
tep.sort((a, b) => (a.p < b.p ? -1 : 1));
const id = createHash('sha256').update(tep.map((t) => `${t.p}:${t.h}`).join('|')).digest('hex').slice(0, 16);
const may = JSON.parse(readFileSync('android/ban.json', 'utf8'));
const ban = { id, so: Date.now(), canMay: may.canMay, tep };
if (vaoApk) writeFileSync(join(ra, 'ban.json'), JSON.stringify(ban));
else {
  mkdirSync(join(ra, 'app'), { recursive: true });
  const apk = may.tai ? { apk: { ma: may.ma, ten: may.ten, tai: may.tai, ghiChu: may.ghiChu } } : {};
  writeFileSync(join(ra, 'app', 'moi.json'), JSON.stringify({ ...ban, ...apk }));
}
console.log(`Giao diện cho app: ${id}, ${tep.length} tệp, ${(tep.reduce((s, t) => s + t.n, 0) / 1e6).toFixed(1)} MB`);
