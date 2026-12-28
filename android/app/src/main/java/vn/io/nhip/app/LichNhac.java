package vn.io.nhip.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;

/** Lịch nhắc: giữ cả danh sách trên máy và chỉ đặt một báo thức cho lần gần nhất, báo xong thì đặt lần kế. */
final class LichNhac {

    static final String DEN_GIO = "vn.io.nhip.app.DEN_GIO";
    private static final long TRE_TOI_DA = 30 * 60_000L;
    /** Bản tin sáng vẫn có ích khi máy mở muộn. */
    private static final long TRE_BAN_TIN = 3 * 3600_000L;

    private LichNhac() {}

    static PendingIntent hen(Context c, String action) {
        return PendingIntent.getBroadcast(c, 0, new Intent(action, null, c, NhipReceiver.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Báo thức đúng phút, kể cả khi máy đang ngủ. Máy không cho hẹn chính xác thì hẹn gần đúng. */
    static void baoThuc(Context c, long luc, PendingIntent viec) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms()) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, luc, viec);
        else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, luc, viec);
    }

    static void datBaoThuc(Context c) {
        long gan = Math.min(ganNhat(Kho.lich(c)), ganNhat(Kho.henLai(c)));
        PendingIntent pi = hen(c, DEN_GIO);
        if (gan == Long.MAX_VALUE) c.getSystemService(AlarmManager.class).cancel(pi);
        else baoThuc(c, gan, pi);
    }

    private static long ganNhat(JSONArray a) {
        long m = Long.MAX_VALUE;
        for (int i = 0; i < a.length(); i++) m = Math.min(m, a.optJSONObject(i).optLong("luc", Long.MAX_VALUE));
        return m;
    }

    static synchronized void denGio(Context c) {
        Kho.ghiLich(c, bao(c, Kho.lich(c)));
        Kho.ghiHenLai(c, bao(c, Kho.henLai(c)));
        datBaoThuc(c);
    }

    /** Hiện các tin đã tới giờ, trả về phần còn lại. */
    private static JSONArray bao(Context c, JSONArray ds) {
        long now = System.currentTimeMillis();
        JSONArray con = new JSONArray();
        for (int i = 0; i < ds.length(); i++) {
            JSONObject t = ds.optJSONObject(i);
            if (t == null) continue;
            long tre = now - t.optLong("luc");
            if (tre < 0) con.put(t);
            else if (tre <= ("digest".equals(t.optString("loai")) ? TRE_BAN_TIN : TRE_TOI_DA)) ThongBao.nhac(c, t, MainActivity.dangMo);
        }
        return con;
    }

    static synchronized void henLai(Context c, JSONObject tin) {
        JSONArray cu = Kho.henLai(c), moi = new JSONArray();
        for (int i = 0; i < cu.length(); i++) if (!cu.optJSONObject(i).optString("ma").equals(tin.optString("ma"))) moi.put(cu.optJSONObject(i));
        moi.put(tin);
        Kho.ghiHenLai(c, moi);
        datBaoThuc(c);
    }
}
