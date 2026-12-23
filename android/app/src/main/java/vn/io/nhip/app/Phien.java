package vn.io.nhip.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.PendingIntent;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.os.SystemClock;
import android.widget.RemoteViews;
import androidx.annotation.RequiresApi;
import androidx.core.app.NotificationCompat;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Đồng hồ tập trung trên màn hình khóa. Android 16 trở lên dùng thông báo tiến độ của hệ thống (hiện cả ở thanh trạng thái),
 * máy cũ hơn dùng khung riêng của Nhịp. Số đếm do hệ thống tự chạy; thuyền nhích theo báo thức nhẹ, chỉ chạy lúc máy đang thức.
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
        String ten = nghi ? "Giờ nghỉ" : p.optString("ten").isEmpty() ? "Tập trung tự do" : p.optString("ten");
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
        if (!dung) b.setWhen(p.optLong("end")).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true).setTimeoutAfter(p.optLong("end") - now + 60_000L);
        else b.setShowWhen(false);

        b.addAction(0, dung ? "Tiếp tục" : "Tạm dừng", nut(c, dung ? "tiep" : "tam-dung"));
        if (p.optBoolean("them") && !nghi) b.addAction(0, "Thêm 5 phút", nut(c, "them"));
        b.addAction(0, nghi ? "Dừng nghỉ" : "Kết thúc", nut(c, "ket-thuc"));

        if (Build.VERSION.SDK_INT >= 36) {
            ThongBao.hien(c, ThongBao.MA_DONG_HO, tienDo(c, b.build(), tong, da));
        } else {
            b.setStyle(new NotificationCompat.DecoratedCustomViewStyle())
                .setCustomContentView(khung(c, R.layout.tb_dong_ho_nho, ten, phu, con, dung))
                .setCustomBigContentView(khungLon(c, ten, phu, con, dung, da / (float) tong));
            ThongBao.hien(c, ThongBao.MA_DONG_HO, b.build());
        }
        if (!dung) {
            long buoc = Math.max(20_000L, tong * 1000L / 60);
            AlarmManager am = c.getSystemService(AlarmManager.class);
            PendingIntent pi = LichNhac.hen(c, NHICH);
            // RTC không đánh thức máy: màn hình tắt thì đợi, bật lên là thuyền về đúng chỗ
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms()) am.setExact(AlarmManager.RTC, now + buoc, pi);
            else am.set(AlarmManager.RTC, now + buoc, pi);
        }
    }

    @RequiresApi(36)
    private static Notification tienDo(Context c, Notification n, int tong, int da) {
        Notification.ProgressStyle s = new Notification.ProgressStyle()
            .addProgressSegment(new Notification.ProgressStyle.Segment(tong).setColor(ThongBao.MAU))
            .setProgress(da)
            .setProgressTrackerIcon(Icon.createWithResource(c, R.drawable.vat_thuyen));
        // xin hiện nổi bật trên màn hình khóa và thanh trạng thái (Live Update)
        n.extras.putBoolean(Notification.EXTRA_REQUEST_PROMOTED_ONGOING, true);
        return Notification.Builder.recoverBuilder(c, n).setStyle(s).build();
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
        v.setImageViewBitmap(R.id.duong, duong(c, phan));
        return v;
    }

    /** Thanh tiến độ có thuyền chạy trên. Vẽ ra ảnh vì thông báo không đặt được vị trí một hình theo phần trăm. */
    private static Bitmap duong(Context c, float phan) {
        int w = 960, h = 120, thuyen = 104, day = 104;
        Bitmap o = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas g = new Canvas(o);
        Paint son = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        float x = thuyen / 2f + (w - thuyen) * phan;
        son.setColor(0x55909AB8);
        g.drawRoundRect(new RectF(0, day - 14, w, day), 7, 7, son);
        son.setColor(ThongBao.MAU);
        g.drawRoundRect(new RectF(0, day - 14, x, day), 7, 7, son);
        Bitmap v = BitmapFactory.decodeResource(c.getResources(), R.drawable.vat_thuyen);
        son.setColor(0xFFFFFFFF);
        g.drawBitmap(v, null, new RectF(x - thuyen / 2f, day - thuyen + 4, x + thuyen / 2f, day + 4), son);
        v.recycle();
        return o;
    }
}
