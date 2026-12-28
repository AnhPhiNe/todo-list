package vn.io.nhip.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.os.Build;
import android.os.SystemClock;
import android.widget.RemoteViews;
import androidx.core.app.NotificationCompat;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Đồng hồ tập trung trên màn hình khóa: tên việc, số đếm to và một dải tranh hồ, đèn hay thuyền trôi về căn nhà bên bờ, tới nhà là xong.
 * Số đếm do hệ thống tự chạy; vật trên hồ nhích theo báo thức nhẹ, chỉ chạy lúc máy đang thức.
 */
final class Phien {

    static final String HET = "vn.io.nhip.app.HET_PHIEN";
    static final String NHICH = "vn.io.nhip.app.NHICH_THUYEN";

    private Phien() {}

    /** Đặt đồng hồ theo phiên đang chạy; null là không còn phiên. */
    static synchronized void dat(Context c, JSONObject p) {
        JSONObject cu = Kho.phien(c);
        // app tắt đồng hồ đúng lúc hết giờ: vẫn phải báo hết phiên
        if (p == null && cu != null && !cu.has("left") && System.currentTimeMillis() >= cu.optLong("end") - 1500) {
            het(c);
            return;
        }
        Kho.ghiPhien(c, p);
        AlarmManager am = c.getSystemService(AlarmManager.class);
        PendingIntent het = LichNhac.hen(c, HET), nhich = LichNhac.hen(c, NHICH);
        am.cancel(nhich);
        if (p == null || p.has("left")) am.cancel(het);
        else LichNhac.baoThuc(c, p.optLong("end"), het);
        if (p == null) {
            ThongBao.bo(c, ThongBao.MA_DONG_HO);
            return;
        }
        ThongBao.bo(c, ThongBao.MA_HET_GIO);
        ve(c, p);
    }

    static synchronized void het(Context c) {
        JSONObject p = Kho.phien(c);
        if (p == null || p.has("left")) return;
        if (System.currentTimeMillis() < p.optLong("end") - 1500) {
            LichNhac.baoThuc(c, p.optLong("end"), LichNhac.hen(c, HET));
            return;
        }
        Kho.ghiPhien(c, null);
        c.getSystemService(AlarmManager.class).cancel(LichNhac.hen(c, NHICH));
        c.getSystemService(AlarmManager.class).cancel(LichNhac.hen(c, HET));
        ThongBao.bo(c, ThongBao.MA_DONG_HO);
        // đang mở app thì hộp hết phiên trong app đã báo; hết quá lâu (máy tắt) thì thôi
        if (p.optBoolean("bao") && !MainActivity.dangMo && System.currentTimeMillis() - p.optLong("end") < 30 * 60_000L) ThongBao.hetPhien(c, p);
    }

    static synchronized void veLai(Context c) {
        JSONObject p = Kho.phien(c);
        if (p == null) return;
        if (!p.has("left") && System.currentTimeMillis() >= p.optLong("end")) het(c);
        else ve(c, p);
    }

    /** Máy vừa khởi động lại: báo thức cũ đã mất. */
    static void datLai(Context c) {
        JSONObject p = Kho.phien(c);
        if (p != null) dat(c, p);
    }

    private static PendingIntent nut(Context c, String viec) {
        try {
            return Viec.bam(c, Viec.PHIEN, new JSONObject().put("viec", viec));
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    private static void ve(Context c, JSONObject p) {
        long now = System.currentTimeMillis();
        boolean dung = p.has("left"), nghi = "break".equals(p.optString("loai"));
        long con = dung ? p.optLong("left") : Math.max(0, (p.optLong("end") - now) / 1000);
        int tong = (int) Math.max(1, p.optLong("total"));
        int da = (int) Math.max(0, Math.min(tong, tong - con));
        String ten = nghi ? "Giờ nghỉ" : Kho.kin(c, "an") ? "Đang tập trung" : p.optString("ten").isEmpty() ? "Tập trung tự do" : p.optString("ten");
        String phu = dung ? "Đang tạm dừng, còn " + Math.max(1, Math.round(con / 60f)) + " phút" : "Xong lúc " + Kho.gioLuc(p.optLong("end"));

        NotificationCompat.Builder b = ThongBao.khung(c, ThongBao.KENH_DONG_HO, "/tap-trung")
            .setContentTitle(ten)
            .setContentText(phu)
            .setAutoCancel(false)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC);
        if (!dung) b.setTimeoutAfter(p.optLong("end") - now + 60_000L);
        b.setShowWhen(false); // số đếm đã nằm to cạnh tên việc

        b.addAction(0, dung ? "Tiếp tục" : "Tạm dừng", nut(c, dung ? "tiep" : "tam-dung"));
        if (p.optBoolean("them") && !nghi) b.addAction(0, "Thêm 5 phút", nut(c, "them"));
        b.addAction(0, nghi ? "Dừng nghỉ" : "Kết thúc", nut(c, "ket-thuc"));

        b.setStyle(new NotificationCompat.DecoratedCustomViewStyle())
            .setCustomContentView(khung(c, R.layout.tb_dong_ho_nho, ten, phu, con, dung))
            .setCustomBigContentView(khungLon(c, ten, phu, con, dung, da / (float) tong));
        ThongBao.hien(c, ThongBao.MA_DONG_HO, b.build());
        if (!dung) {
            long buoc = Math.max(20_000L, tong * 1000L / 60);
            AlarmManager am = c.getSystemService(AlarmManager.class);
            PendingIntent pi = LichNhac.hen(c, NHICH);
            // RTC không đánh thức máy: màn hình tắt thì đợi, bật lên là thuyền về đúng chỗ
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms()) am.setExact(AlarmManager.RTC, now + buoc, pi);
            else am.set(AlarmManager.RTC, now + buoc, pi);
        }
    }

    private static RemoteViews khung(Context c, int layout, String ten, String phu, long con, boolean dung) {
        RemoteViews v = new RemoteViews(c.getPackageName(), layout);
        v.setTextViewText(R.id.ten, ten);
        v.setTextViewText(R.id.phu, phu);
        v.setChronometer(R.id.dem, SystemClock.elapsedRealtime() + con * 1000, null, !dung);
        v.setChronometerCountDown(R.id.dem, true);
        return v;
    }

    private static RemoteViews khungLon(Context c, String ten, String phu, long con, boolean dung, float phan) {
        RemoteViews v = khung(c, R.layout.tb_dong_ho_lon, ten, phu, con, dung);
        v.setImageViewBitmap(R.id.duong, TranhHo.dai(c, phan));
        return v;
    }
}
