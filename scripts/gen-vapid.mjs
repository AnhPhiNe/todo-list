#!/usr/bin/env node
// Tạo cặp khóa VAPID cho Web Push (P-256) và một CRON_SECRET ngẫu nhiên. Chỉ dùng node:crypto.
// Cách dùng: node scripts/gen-vapid.mjs
// Khóa riêng và CRON_SECRET là bí mật: đặt vào Supabase secrets/Vault, không commit, không dán vào chat.
import { createECDH, randomBytes } from "node:crypto";

const ecdh = createECDH("prime256v1");
ecdh.generateKeys();

// Khóa công khai dạng uncompressed (65 byte, bắt đầu 0x04) theo base64url, dùng cho applicationServerKey.
const publicKey = ecdh.getPublicKey(undefined, "uncompressed");
// Khóa riêng 32 byte; getPrivateKey có thể bỏ byte 0 ở đầu nên đệm lại cho đủ.
const rawPrivate = ecdh.getPrivateKey();
const privateKey = Buffer.concat([Buffer.alloc(Math.max(0, 32 - rawPrivate.length)), rawPrivate]);

if (publicKey.length !== 65 || publicKey[0] !== 0x04 || privateKey.length !== 32) {
  console.error("gen-vapid: unexpected key size");
  process.exit(1);
}

process.stdout.write(
  [
    `VAPID_PUBLIC_KEY=${publicKey.toString("base64url")}`,
    `VAPID_PRIVATE_KEY=${privateKey.toString("base64url")}`,
    `CRON_SECRET=${randomBytes(32).toString("base64url")}`,
    "",
  ].join("\n"),
);
console.error(
  "Đặt VITE_VAPID_PUBLIC_KEY = VAPID_PUBLIC_KEY trên Vercel; VAPID_PRIVATE_KEY và CRON_SECRET chỉ đặt trong Supabase.",
);
