package vn.io.nhip.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioAttributes;
import android.widget.RemoteViews;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Vẽ thông báo. Nhắc việc giữ gọn, kéo ra mới thấy tranh hồ; thông báo vui chỉ hiện khi có dịp. */
final class ThongBao {

    static final String KENH_NHAC = "nhac";
    static final String KENH_HET_GIO = "tap-trung";
    static final String KENH_DONG_HO = "dong-ho";
    static final String KENH_VUI = "vui";
    static final int MA_DONG_HO = 1;
    static final int MA_HET_GIO = 2;
    static final int MA_XONG_HET = 3;
    static final int MAU = 0xFFFFD2A1;

    private ThongBao() {}

    static void taoKenh(Context c) {
        NotificationManager m = c.getSystemService(NotificationManager.class);
        NotificationChannel nhac = new NotificationChannel(KENH_NHAC, "Nhắc việc và thói quen", NotificationManager.IMPORTANCE_HIGH);
        nhac.enableVibration(true);
        NotificationChannel het = new NotificationChannel(KENH_HET_GIO, "Hết giờ tập trung", NotificationManager.IMPORTANCE_HIGH);
        het.enableVibration(true);
        NotificationChannel dongHo = new NotificationChannel(KENH_DONG_HO, "Đồng hồ tập trung", NotificationManager.IMPORTANCE_DEFAULT);
        dongHo.setSound(null, (AudioAttributes) null);
        dongHo.enableVibration(false);
        dongHo.setShowBadge(false);
        dongHo.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        NotificationChannel vui = new NotificationChannel(KENH_VUI, "Tin vui", NotificationManager.IMPORTANCE_DEFAULT);
        for (NotificationChannel k : new NotificationChannel[] { nhac, het, dongHo, vui }) m.createNotificationChannel(k);
    }

    static boolean coQuyen(Context c) {
        if (android.os.Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(c, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return false;
        return NotificationManagerCompat.from(c).areNotificationsEnabled();
    }

    static NotificationCompat.Builder khung(Context c, String kenh, String duong) {
        return new NotificationCompat.Builder(c, kenh)
            .setSmallIcon(R.drawable.ic_stat_nhip)
            .setColor(MAU)
            .setContentIntent(Viec.moApp(c, duong))
            .setAutoCancel(true);
    }

    static void hien(Context c, int ma, NotificationCompat.Builder b) {
        hien(c, ma, b.build());
    }

    static void hien(Context c, int ma, Notification n) {
        if (!coQuyen(c)) return;
        taoKenh(c);
        try {
            NotificationManagerCompat.from(c).notify(ma, n);
        } catch (SecurityException e) {
            /* quyền vừa bị tắt */
        }
    }

    static void bo(Context c, int ma) {
        NotificationManagerCompat.from(c).cancel(ma);
    }

    static int maCua(String khoa) {
        return 1000 + (khoa.hashCode() & 0x3fffffff);
    }

    private static Bitmap anh(Context c, int id) {
        return BitmapFactory.decodeResource(c.getResources(), id);
    }

    private static NotificationCompat.BigPictureStyle tranh(Context c, int id, String phu) {
        return tranh(anh(c, id), phu);
    }

    /** Tranh chỉ được dùng khi trên tranh có điều đáng đọc; không có gì để nói thì để thông báo gọn. */
    private static NotificationCompat.BigPictureStyle tranh(Bitmap anh, String phu) {
        NotificationCompat.BigPictureStyle s = new NotificationCompat.BigPictureStyle().bigPicture(anh);
        if (!phu.isEmpty()) s.setSummaryText(phu);
        return s;
    }

    /** Một lần nhắc do app hẹn sẵn: việc, thói quen hoặc bản tin sáng. */
    static void nhac(Context c, JSONObject t) {
        String loai = t.optString("loai", "task");
        String ten = t.optString("ten"), phu = t.optString("phu");
        String canh = Kho.canh(c);
        NotificationCompat.Builder b = khung(c, KENH_NHAC, t.optString("url", "/hom-nay"))
            .setContentTitle(ten)
            .setContentText(phu.replace('\n', ' '))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setWhen(t.optLong("luc", System.currentTimeMillis()))
            .setShowWhen(true)
            .setCategory(NotificationCompat.CATEGORY_REMINDER);
        int ma = maCua(t.optString("ma"));
        JSONObject kem = t;
        try {
            kem = new JSONObject(t.toString()).put("maTb", ma);
        } catch (JSONException e) {
            /* giữ tin gốc */
        }
        if ("digest".equals(loai)) {
            RemoteViews lon = new RemoteViews(c.getPackageName(), R.layout.tb_ban_tin);
            lon.setTextViewText(R.id.ten, ten);
            lon.setTextViewText(R.id.dong, phu);
            lon.setImageViewResource(R.id.tranh, Kho.tranh(c, "tb", canh));
            b.setStyle(new NotificationCompat.DecoratedCustomViewStyle()).setCustomBigContentView(lon);
            b.addAction(0, "Mở Hôm nay", Viec.moApp(c, "/hom-nay")).addAction(0, "Xem Lịch", Viec.moApp(c, "/lich"));
        } else if ("habit".equals(loai)) {
            b.setLargeIcon(vat(c, canh));
            b.addAction(0, "Đã làm", Viec.bam(c, Viec.XONG, kem)).addAction(0, "Nhắc sau 10 phút", Viec.bam(c, Viec.NHAC_SAU, kem));
        } else {
            b.setLargeIcon(vat(c, canh));
            Bitmap ke = tranhViec(c, t.optString("taskId"), t.optString("ngay"));
            if (ke != null) b.setStyle(tranh(ke, phu));
            if (!t.optString("urlTapTrung").isEmpty()) b.addAction(0, "Tập trung", Viec.moApp(c, t.optString("urlTapTrung")));
            if (!t.optString("taskId").isEmpty()) b.addAction(0, "Xong", Viec.bam(c, Viec.XONG, kem));
            b.addAction(0, "Nhắc sau 10 phút", Viec.bam(c, Viec.NHAC_SAU, kem));
        }
        hien(c, ma, b);
    }

    /** Việc kéo dài tới mấy giờ và việc kế sau đó, lấy từ bản chép trong máy; null khi không thấy việc hoặc việc không có giờ. */
    private static Bitmap tranhViec(Context c, String id, String ngay) {
        if (id.isEmpty() || !ngay.equals(Kho.homNay())) return null;
        JSONArray ds = Kho.ds(Kho.homNay(Kho.bang(c)), "viec");
        JSONObject viec = null, sau = null;
        for (int i = 0; i < ds.length(); i++) if (id.equals(ds.optJSONObject(i).optString("id"))) viec = ds.optJSONObject(i);
        if (viec == null || viec.optInt("g", -1) < 0) return null;
        int g = viec.optInt("g"), het = g + viec.optInt("dai");
        for (int i = 0; i < ds.length() && sau == null; i++) {
            JSONObject o = ds.optJSONObject(i);
            if (o != viec && !o.optBoolean("xong") && o.optInt("g", -1) >= g) sau = o;
        }
        return TranhHo.nhacViec(c, Kho.gio(g) + " đến " + Kho.gio(het % 1440), sau == null ? "Sau đó bạn rảnh" : "Sau đó: " + Kho.gio(sau.optInt("g")) + " " + sau.optString("ten"));
    }

    /** Ban ngày là thuyền, chiều tối là đèn, như trên hồ. */
    static int vatId(String canh) {
        return "sunset".equals(canh) || "night".equals(canh) ? R.drawable.vat_den : R.drawable.vat_thuyen;
    }

    private static Bitmap vat(Context c, String canh) {
        return anh(c, vatId(canh));
    }

    /** Hết phiên khi app không mở: báo thường, hoặc báo lên hạng nếu phiên này vừa đủ giờ. */
    static void hetPhien(Context c, JSONObject p) {
        boolean nghi = "break".equals(p.optString("loai"));
        String ten = p.optString("ten");
        JSONObject len = p.optJSONObject("lenHang");
        NotificationCompat.Builder b = khung(c, KENH_HET_GIO, "/tap-trung").setPriority(NotificationCompat.PRIORITY_HIGH).setCategory(NotificationCompat.CATEGORY_ALARM);
        if (!nghi && len != null) {
            String phu = "Đã tập trung " + len.optString("gio") + ".";
            b.setContentTitle("Bạn lên hạng " + len.optString("ten")).setContentText(phu).setStyle(tranh(c, Kho.huy(len.optInt("b")), phu));
            b.addAction(0, "Xem hạng mới", Viec.moApp(c, "/tap-trung"));
        } else if (nghi) {
            b.setContentTitle("Hết giờ nghỉ").setContentText(ten.isEmpty() ? "Mình làm tiếp nhé" : ten);
            if (p.optInt("lam") > 0) b.addAction(0, "Làm tiếp " + p.optInt("lam") + " phút", Viec.moApp(c, "/tap-trung?sau=tiep"));
        } else {
            int phut = Math.max(1, Math.round(p.optLong("total") / 60f)), muc = p.optInt("muc");
            b.setContentTitle("Xong " + phut + " phút");
            if (p.has("truoc") && muc > 0) {
                int nay = p.optInt("truoc") + phut;
                boolean du = nay >= muc;
                // số phút hôm nay đã nằm trên tranh: mở rộng ra thì dòng chữ không nhắc lại
                String dong = du ? "Đủ mục tiêu hôm nay" : ten;
                b.setContentText(dong.isEmpty() ? "Hôm nay " + nay + "/" + muc + " phút" : dong).setStyle(tranh(TranhHo.tienDo(c, nay, muc), dong.isEmpty() ? "Nghỉ một chút nhé" : dong));
            } else {
                b.setContentText(ten.isEmpty() ? "Nghỉ một chút nhé" : ten);
            }
            if (p.optInt("nghi") > 0) b.addAction(0, "Nghỉ " + p.optInt("nghi") + " phút", Viec.moApp(c, "/tap-trung?sau=nghi"));
            if (p.optInt("lam") > 0) b.addAction(0, "Làm tiếp " + p.optInt("lam") + " phút", Viec.moApp(c, "/tap-trung?sau=tiep"));
        }
        hien(c, MA_HET_GIO, b);
    }

    /** Việc cuối cùng của hôm nay vừa được đánh dấu xong từ thông báo hoặc widget. */
    static void xongHet(Context c, int soViec) {
        String phu = (soViec > 1 ? "Xong cả " + soViec + " việc." : "Xong việc của hôm nay.") + (Kho.phutTrongNgay() >= 20 * 60 ? " Ngủ ngon nhé." : " Nghỉ một chút nhé.");
        hien(c, MA_XONG_HET, khung(c, KENH_VUI, "/hom-nay").setContentTitle("Hôm nay xong hết rồi").setContentText(phu).setStyle(tranh(c, R.drawable.tb_xong, phu)));
    }
}
