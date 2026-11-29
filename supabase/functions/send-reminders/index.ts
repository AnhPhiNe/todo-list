// Gửi thông báo đẩy (Web Push) cho các nhắc đã đến hạn.
// pg_cron gọi hàm này mỗi phút qua public.invoke_send_reminders() kèm header x-cron-secret.
// Deploy: supabase functions deploy send-reminders --no-verify-jwt (xác thực bằng CRON_SECRET, không dùng JWT).
// Secrets: CRON_SECRET, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT.
// SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY do Supabase Functions cấp sẵn.
// Không ghi log tiêu đề, nội dung nhắc hay endpoint của thiết bị.

// @deno-types="npm:@types/web-push@3"
import webpush from "npm:web-push@3";
import { createClient } from "npm:@supabase/supabase-js@2";

type Reminder = {
  id: string;
  user_id: string;
  key: string;
  title: string;
  body: string | null;
  url: string;
};

type Subscription = {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
};

const CLAIM_LIMIT = 200;
const USERS_PER_QUERY = 50;
const IDS_PER_QUERY = 100;
const CONCURRENCY = 10;
const PUSH_TIMEOUT_MS = 10_000;

// Chỉ gửi tới dịch vụ đẩy của các trình duyệt lớn, tránh dùng hàm này để POST tới địa chỉ tùy ý.
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^android\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^[a-z0-9-]+\.notify\.windows\.com$/,
  /^web\.push\.apple\.com$/,
  /^[a-z0-9-]+\.push\.apple\.com$/,
];

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function sameSecret(given: string, expected: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(given)),
    crypto.subtle.digest("SHA-256", enc.encode(expected)),
  ]);
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

function allowedEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" && PUSH_HOSTS.some((re) => re.test(url.hostname));
  } catch {
    return false;
  }
}

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

async function runPool<T>(items: T[], limit: number, worker: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const lanes = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++];
      await worker(item);
    }
  });
  await Promise.all(lanes);
}

function statusOf(err: unknown): number | undefined {
  if (err && typeof err === "object" && "statusCode" in err) {
    const code = (err as { statusCode?: unknown }).statusCode;
    return typeof code === "number" ? code : undefined;
  }
  return undefined;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const cronSecret = Deno.env.get("CRON_SECRET") ?? "";
  if (cronSecret.length < 16 || !(await sameSecret(req.headers.get("x-cron-secret") ?? "", cronSecret))) {
    return json({ error: "unauthorized" }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const vapidPublic = Deno.env.get("VAPID_PUBLIC_KEY");
  const vapidPrivate = Deno.env.get("VAPID_PRIVATE_KEY");
  const vapidSubject = Deno.env.get("VAPID_SUBJECT");
  if (!supabaseUrl || !serviceKey || !vapidPublic || !vapidPrivate || !vapidSubject) {
    console.error("send-reminders: missing configuration");
    return json({ error: "misconfigured" }, 500);
  }

  try {
    webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);
  } catch {
    console.error("send-reminders: invalid VAPID configuration");
    return json({ error: "misconfigured" }, 500);
  }

  const db = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Nhận nhắc: sent_at được đặt ngay khi nhận nên mỗi nhắc chỉ được gửi tối đa một lần.
  const { data: claimedRows, error: claimError } = await db.rpc("claim_due_push_reminders", {
    p_limit: CLAIM_LIMIT,
  });
  if (claimError) {
    console.error("send-reminders: claim failed", claimError.code);
    return json({ error: "claim_failed" }, 500);
  }
  const reminders = (claimedRows ?? []) as Reminder[];
  if (reminders.length === 0) return json({ claimed: 0, sent: 0, failed: 0, removed: 0 });

  const userIds = [...new Set(reminders.map((r) => r.user_id))];
  const subsByUser = new Map<string, Subscription[]>();
  for (const group of chunks(userIds, USERS_PER_QUERY)) {
    const { data, error } = await db
      .from("push_subscriptions")
      .select("id,user_id,endpoint,p256dh,auth")
      .in("user_id", group);
    if (error) {
      console.error("send-reminders: subscriptions query failed", error.code);
      return json({ claimed: reminders.length, sent: 0, failed: reminders.length, removed: 0 }, 500);
    }
    for (const sub of (data ?? []) as Subscription[]) {
      const list = subsByUser.get(sub.user_id) ?? [];
      list.push(sub);
      subsByUser.set(sub.user_id, list);
    }
  }

  const jobs: { reminder: Reminder; sub: Subscription }[] = [];
  for (const reminder of reminders) {
    for (const sub of subsByUser.get(reminder.user_id) ?? []) jobs.push({ reminder, sub });
  }

  let sent = 0;
  let failed = 0;
  const okIds = new Set<string>();
  const goneIds = new Set<string>();

  await runPool(jobs, CONCURRENCY, async ({ reminder, sub }) => {
    if (goneIds.has(sub.id)) return;
    if (!allowedEndpoint(sub.endpoint)) {
      failed++;
      return;
    }
    const payload = JSON.stringify({
      title: reminder.title,
      body: reminder.body ?? "",
      url: reminder.url,
      tag: reminder.key,
    });
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        payload,
        { TTL: 600, urgency: "high", timeout: PUSH_TIMEOUT_MS },
      );
      sent++;
      okIds.add(sub.id);
    } catch (err) {
      const status = statusOf(err);
      if (status === 404 || status === 410) {
        goneIds.add(sub.id);
      } else {
        failed++;
      }
    }
  });

  for (const id of goneIds) okIds.delete(id);

  let removed = 0;
  for (const group of chunks([...goneIds], IDS_PER_QUERY)) {
    const { error, count } = await db
      .from("push_subscriptions")
      .delete({ count: "exact" })
      .in("id", group);
    if (error) console.error("send-reminders: cleanup failed", error.code);
    else removed += count ?? group.length;
  }

  const nowIso = new Date().toISOString();
  for (const group of chunks([...okIds], IDS_PER_QUERY)) {
    const { error } = await db.from("push_subscriptions").update({ last_ok_at: nowIso }).in("id", group);
    if (error) console.error("send-reminders: last_ok_at update failed", error.code);
  }

  const result = { claimed: reminders.length, sent, failed, removed };
  console.log("send-reminders", JSON.stringify(result));
  return json(result);
});
