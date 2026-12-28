package vn.io.nhip.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioAttributes;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.PowerManager;
import android.view.View;
import android.widget.RemoteViews;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Vẽ thông báo. Nhắc việc giữ gọn, kéo ra mới thấy thẻ cảnh hồ; thông báo vui chỉ hiện khi có dịp. */
final class ThongBao {

    static final String KENH_NHAC = "nhac";
    static final String KENH_HET_GIO = "tap-trung";
    static final String KENH_DONG_HO = "dong-ho";
    static final String KENH_VUI = "vui";
    static final String KENH_NHAC_KIN = "nhac-kin";
    static final String KENH_HET_KIN = "het-kin";
    static final int MA_DONG_HO = 1;
    static final int MA_HET_GIO = 2;
    static final int MA_XONG_HET = 3;
    static final int MAU = 0xFFFFD2A1;

    static final AudioAttributes AM = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();

    private ThongBao() {}

    private static NotificationChannel kenhKin(Context c, String ma, String ten, String chuong) {
        NotificationChannel k = new NotificationChannel(ma, ten, NotificationManager.IMPORTANCE_HIGH);
        k.setSound(Uri.parse("android.resource://" + c.getPackageName() + "/raw/" + chuong), AM);
        k.enableVibration(true);
        k.setVibrationPattern(new long[] { 0, 140, 110, 140 });
        k.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        return k;
    }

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
        for (NotificationChannel k : new NotificationChannel[] { nhac, het, dongHo, vui, kenhKin(c, KENH_NHAC_KIN, "Nhắc kín màn hình", "chuong_gio"), kenhKin(c, KENH_HET_KIN, "Hết giờ tập trung, kín màn hình", "chuong_tram") }) m.createNotificationChannel(k);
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

    /** Nút trong thẻ: chữ và việc làm khi bấm. */
    private static final class Nut {

        final String chu;
        final PendingIntent bam;

        Nut(String chu, PendingIntent bam) {
            this.chu = chu;
            this.bam = bam;
        }
    }

    private static RemoteViews xepNut(Context c, int layout, Nut... nut) {
        RemoteViews v = new RemoteViews(c.getPackageName(), layout);
        int[] o = { R.id.nut1, R.id.nut2, R.id.nut3 };
        for (int i = 0; i < o.length; i++) {
            v.setViewVisibility(o[i], i < nut.length ? View.VISIBLE : View.GONE);
            if (i >= nut.length) continue;
            v.setTextViewText(o[i], nut[i].chu);
            v.setOnClickPendingIntent(o[i], nut[i].bam);
        }
        v.setViewVisibility(R.id.hang, nut.length == 0 ? View.GONE : View.VISIBLE);
        return v;
    }

    /**
     * Ba dạng của một thông báo: chưa mở là hai dòng chữ kèm hình nhỏ {@code ben}; trượt xuống trên màn hình thì thêm hai nút đầu;
     * kéo mở thì thấy thẻ cảnh hồ và đủ nút. Hình nhỏ nằm trong khung tự vẽ chứ không dùng setLargeIcon, vì ảnh đó ép hẹp cả thẻ mở.
     * {@code doc} là lời cho trình đọc màn hình.
     */
    private static void the(Context c, NotificationCompat.Builder b, Bitmap the, Bitmap ben, String doc, String ten, String phu, Nut... nut) {
        RemoteViews lon = xepNut(c, R.layout.tb_the, nut);
        lon.setImageViewBitmap(R.id.tranh, the);
        lon.setContentDescription(R.id.tranh, doc);
        RemoteViews nho = new RemoteViews(c.getPackageName(), R.layout.tb_nho);
        nho.setImageViewBitmap(R.id.tranh, ben);
        RemoteViews nhanh = xepNut(c, R.layout.tb_nhanh, nut.length > 2 ? new Nut[] { nut[0], nut[1] } : nut);
        for (RemoteViews v : new RemoteViews[] { nho, nhanh }) {
            v.setTextViewText(R.id.ten, ten);
            v.setTextViewText(R.id.phu, phu);
        }
        b.setContentTitle(ten).setContentText(phu).setShowWhen(false).setStyle(new NotificationCompat.DecoratedCustomViewStyle()).setCustomContentView(nho).setCustomBigContentView(lon).setCustomHeadsUpContentView(nhanh);
    }

    /** Màn hình khóa đang hiện và người dùng chọn giấu tên việc. */
    private static boolean phaiAn(Context c) {
        if (!Kho.kin(c, "an")) return false;
        // màn hình vừa tắt mà máy chưa kịp khóa cũng tính là đang khóa
        return NhacKin.dangKhoa(c) || !c.getSystemService(PowerManager.class).isInteractive();
    }

    /** Gắn màn nhắc kín màn hình cho một việc tới giờ. */
    private static void kinViec(Context c, NotificationCompat.Builder b, JSONObject kem, boolean an) {
        try {
            JSONObject v = kem.optString("ngay").equals(Kho.homNay()) ? Kho.tim(c, "viec", kem.optString("taskId")) : null;
            String ten = kem.optString("ten"), phu = kem.optString("phu"), url = kem.optString("urlTapTrung");
            if (v != null && v.optInt("g", -1) >= 0) {
                int g = v.optInt("g"), con = g - Kho.phutTrongNgay();
                ten = v.optString("ten");
                phu = con > 0 ? "Bắt đầu " + Kho.gio(g) + ", còn " + con + " phút" : "Đến " + Kho.gio((g + v.optInt("dai")) % 1440);
            }
            JSONArray nut = new JSONArray();
            if (an) nut.put(NhacKin.nut("Mở khóa để xem", "mo", kem.optString("url", "/hom-nay")));
            else nut.put(NhacKin.nut("Bắt đầu tập trung", "mo", url.startsWith("/tap-trung?") ? url + "&go=1" : url.isEmpty() ? "/tap-trung?go=1" : url));
            nut.put(NhacKin.nut("Nhắc lại sau 10 phút", "sau", "")).put(NhacKin.nut("Tắt nhắc", "tat", ""));
            b.setFullScreenIntent(NhacKin.mo(c, new JSONObject().put("ten", an ? AN_VIEC : ten).put("phu", an ? "" : phu).put("vat", "hac").put("nut", nut).put("maTb", kem.optInt("maTb")).put("tin", kem)), true);
        } catch (JSONException e) {
            /* vẫn còn thông báo thường */
        }
    }

    private static final String AN_VIEC = "Bạn có một việc lúc này";

    /** Một lần nhắc do app hẹn sẵn: việc, thói quen hoặc bản tin sáng. */
    /** Kêu một tiếng theo đúng chuông người dùng đặt cho kênh; máy im lặng hay kênh bị tắt thì thôi. */
    private static void keu(Context c, String kenh) {
        taoKenh(c);
        NotificationChannel k = c.getSystemService(NotificationManager.class).getNotificationChannel(kenh);
        if (!coQuyen(c) || k == null || k.getImportance() < NotificationManager.IMPORTANCE_DEFAULT || k.getSound() == null) return;
        Ringtone r = RingtoneManager.getRingtone(c.getApplicationContext(), k.getSound());
        if (r == null) return;
        r.setAudioAttributes(AM);
        r.play();
        tieng = r;
    }

    /** Giữ lại để tiếng không bị dọn giữa chừng. */
    private static Ringtone tieng;

    /** @param trongApp app đang mở trước mặt: thẻ trong app đã nhắc, thông báo chỉ nằm trong khay, không trượt xuống đè lên thẻ. */
    static void nhac(Context c, JSONObject t, boolean trongApp) {
        String loai = t.optString("loai", "task");
        String ten = t.optString("ten"), phu = t.optString("phu").replace('\n', ' ');
        boolean kin = !trongApp && t.optBoolean("kin") && "task".equals(loai);
        NotificationCompat.Builder b = khung(c, kin ? KENH_NHAC_KIN : KENH_NHAC, t.optString("url", "/hom-nay"))
            .setContentTitle(ten)
            .setContentText(phu)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setWhen(t.optLong("luc", System.currentTimeMillis()))
            .setShowWhen(true)
            .setCategory(NotificationCompat.CATEGORY_REMINDER);
        if (trongApp) {
            b.setSilent(true);
            keu(c, KENH_NHAC);
        }
        int ma = maCua(t.optString("ma"));
        JSONObject kem = t;
        try {
            kem = new JSONObject(t.toString()).put("maTb", ma);
        } catch (JSONException e) {
            /* giữ tin gốc */
        }
        boolean dungNgay = t.optString("ngay").equals(Kho.homNay());
        PendingIntent sau = Viec.bam(c, Viec.NHAC_SAU, kem), xong = Viec.bam(c, Viec.XONG, kem);
        boolean an = phaiAn(c);
        if (kin) kinViec(c, b, kem, an);
        if (Kho.kin(c, "an")) {
            String chung = !t.optString("chung").isEmpty() ? t.optString("chung") : "digest".equals(loai) ? "Bản tin sáng của bạn" : "habit".equals(loai) ? "Đến giờ một thói quen" : AN_VIEC;
            if (an) {
                b.setContentTitle(chung).setContentText("Mở khóa để xem");
                if (!"digest".equals(loai)) b.addAction(0, "Nhắc sau 10 phút", sau);
                hien(c, ma, b);
                return;
            }
            // báo lúc đang mở máy, sau đó máy mới khóa: giấu hẳn khỏi màn hình khóa, mở khóa ra lại thấy.
            // Không dùng PRIVATE: máy đặt "hiện toàn bộ nội dung" thì Android vẫn để lộ tên.
            b.setVisibility(NotificationCompat.VISIBILITY_SECRET);
        }
        if ("digest".equals(loai)) {
            String nut = t.optString("nut");
            // Trợ lý làm xong lúc app đang ở nền: nút mở thẳng chỗ duyệt
            if (!nut.isEmpty()) b.setStyle(new NotificationCompat.BigTextStyle().bigText(t.optString("phu"))).addAction(0, nut, Viec.moApp(c, t.optString("url", "/tro-ly")));
            else if (!dungNgay || !banTin(c, b)) b.setStyle(new NotificationCompat.BigTextStyle().bigText(t.optString("phu"))).addAction(0, "Mở Hôm nay", Viec.moApp(c, "/hom-nay"));
        } else if ("habit".equals(loai)) {
            JSONObject q = dungNgay ? Kho.tim(c, "quen", t.optString("habitId")) : null;
            if (q != null) {
                String tenQuen = q.optString("ten"), tuan = q.optString("tuan");
                int chuoi = q.optInt("chuoi");
                String loi = chuoi > 0 ? "Làm tiếp để giữ chuỗi " + chuoi + " ngày" : tuan.contains("1") ? "Bắt đầu lại từ hôm nay nhé" : "Đến giờ rồi, mình làm nhé";
                the(c, b, TranhHo.theQuen(c, tenQuen, chuoi, tuan), chuoi > 0 ? TranhHo.oSo(c, chuoi, "ngày") : anh(c, R.drawable.vat_den), tenQuen + ". " + loi, tenQuen, loi, new Nut("Đã làm", xong), new Nut("Nhắc sau 10 phút", sau));
            } else {
                b.setLargeIcon(vat(c, Kho.canh(c)));
                b.addAction(0, "Đã làm", xong).addAction(0, "Nhắc sau 10 phút", sau);
            }
        } else {
            JSONObject v = dungNgay ? Kho.tim(c, "viec", t.optString("taskId")) : null;
            String tapTrung = t.optString("urlTapTrung");
            if (v != null && v.optInt("g", -1) >= 0 && !tapTrung.isEmpty()) {
                int g = v.optInt("g"), dai = v.optInt("dai");
                String tenViec = v.optString("ten"), gio = Kho.gio(g) + " đến " + Kho.gio((g + dai) % 1440), ke = sauDo(c, v);
                Bitmap ben = dai < 60 ? TranhHo.oSo(c, dai, "phút") : dai % 60 == 0 ? TranhHo.oSo(c, dai / 60, "giờ") : vat(c, Kho.canh(c));
                the(c, b, TranhHo.theViec(c, gio, tenViec, ke), ben, tenViec + ", " + gio + ". " + ke, tenViec, phu.isEmpty() ? gio : gio + " · " + phu,
                    new Nut("Tập trung", Viec.moApp(c, tapTrung)), new Nut("Xong", xong), new Nut("Nhắc sau 10 phút", sau));
            } else {
                b.setLargeIcon(vat(c, Kho.canh(c)));
                if (!tapTrung.isEmpty()) b.addAction(0, "Tập trung", Viec.moApp(c, tapTrung));
                if (!t.optString("taskId").isEmpty()) b.addAction(0, "Xong", xong);
                b.addAction(0, "Nhắc sau 10 phút", sau);
            }
        }
        hien(c, ma, b);
    }

    /** Việc kế tiếp sau việc này trong hôm nay, lấy từ bản chép trong máy. */
    private static String sauDo(Context c, JSONObject viec) {
        JSONArray ds = Kho.ds(Kho.homNay(Kho.bang(c)), "viec");
        for (int i = 0; i < ds.length(); i++) {
            JSONObject o = ds.optJSONObject(i);
            if (!o.optString("id").equals(viec.optString("id")) && !o.optBoolean("xong") && o.optInt("g", -1) >= viec.optInt("g")) return "Sau đó " + Kho.gio(o.optInt("g")) + " " + o.optString("ten");
        }
        return "Sau đó bạn rảnh";
    }

    /** Buổi sáng: ba việc đầu, còn lại nói bằng số. Trả false khi bản chép không còn gì để kể. */
    private static boolean banTin(Context c, NotificationCompat.Builder b) {
        JSONObject nay = Kho.homNay(Kho.bang(c));
        JSONArray viec = Kho.ds(nay, "viec"), quen = Kho.ds(nay, "quen");
        int soViec = Kho.con(viec), soQuen = Kho.con(quen);
        if (soViec + soQuen == 0) return false;
        JSONArray ds = soViec > 0 ? viec : quen;
        List<String[]> dong = new ArrayList<>();
        for (int i = 0; i < ds.length() && dong.size() < 3; i++) {
            JSONObject o = ds.optJSONObject(i);
            if (!o.optBoolean("xong")) dong.add(new String[] { o.optInt("g", -1) >= 0 ? Kho.gio(o.optInt("g")) : "", o.optString("ten") });
        }
        int con = (soViec > 0 ? soViec : soQuen) - dong.size();
        String don = soViec > 0 ? " việc" : " thói quen", them = con > 0 ? "và " + con + don + " nữa" : "";
        if (soViec > 0 && soQuen > 0) them = (them.isEmpty() ? "và " : them + ", ") + soQuen + " thói quen";
        String ten = "Hôm nay có " + (soViec > 0 ? soViec : soQuen) + don;
        StringBuilder phu = new StringBuilder();
        for (String[] o : dong) phu.append(phu.length() > 0 ? ", " : "").append(o[0]).append(o[0].isEmpty() ? "" : " ").append(o[1]);
        the(c, b, TranhHo.theSang(c, ten, dong, them), soViec > 0 ? TranhHo.oSo(c, soViec, "việc") : anh(c, R.drawable.vat_den), ten + ": " + phu + (them.isEmpty() ? "" : ", " + them), ten, phu.toString(), new Nut("Mở Hôm nay", Viec.moApp(c, "/hom-nay")), new Nut("Xem Lịch", Viec.moApp(c, "/lich")));
        return true;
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
        if (!nghi && p.has("truoc")) Kho.ghiPhut(c, p.optInt("truoc") + Math.round(p.optLong("total") / 60f));
        Widget.veLai(c);
        String ten = Kho.kin(c, "an") ? "" : p.optString("ten");
        JSONObject len = p.optJSONObject("lenHang");
        boolean kin = Kho.kin(c, "het");
        NotificationCompat.Builder b = khung(c, kin ? KENH_HET_KIN : KENH_HET_GIO, "/tap-trung").setPriority(NotificationCompat.PRIORITY_HIGH).setCategory(NotificationCompat.CATEGORY_ALARM);
        if (!nghi && len != null) {
            String phu = "Đã tập trung " + len.optString("gio") + ".";
            b.setContentTitle("Bạn lên hạng " + len.optString("ten")).setContentText(phu).setStyle(new NotificationCompat.BigPictureStyle().bigPicture(anh(c, Kho.huy(len.optInt("b")))).setSummaryText(phu));
            b.addAction(0, "Xem hạng mới", Viec.moApp(c, "/tap-trung"));
        } else if (nghi) {
            b.setContentTitle("Hết giờ nghỉ").setContentText(ten.isEmpty() ? "Mình làm tiếp nhé" : ten);
            if (p.optInt("lam") > 0) b.addAction(0, "Làm tiếp " + p.optInt("lam") + " phút", Viec.moApp(c, "/tap-trung?sau=tiep"));
        } else {
            int phut = Math.max(1, Math.round(p.optLong("total") / 60f)), muc = p.optInt("muc");
            String tieu = "Xong " + phut + " phút";
            List<Nut> nut = new ArrayList<>();
            if (p.optInt("nghi") > 0) nut.add(new Nut("Nghỉ " + p.optInt("nghi") + " phút", Viec.moApp(c, "/tap-trung?sau=nghi")));
            if (p.optInt("lam") > 0) nut.add(new Nut("Làm tiếp " + p.optInt("lam") + " phút", Viec.moApp(c, "/tap-trung?sau=tiep")));
            if (p.has("truoc") && muc > 0) {
                int nay = p.optInt("truoc") + phut;
                String phu = nay >= muc ? "Đủ mục tiêu hôm nay, " + nay + " phút" : "Hôm nay " + nay + "/" + muc + " phút";
                the(c, b, TranhHo.thePhien(c, tieu, nay, muc), TranhHo.vong(c, nay / (float) muc), tieu + ". " + phu, tieu, phu, nut.toArray(new Nut[0]));
            } else {
                b.setContentTitle(tieu).setContentText(ten.isEmpty() ? "Nghỉ một chút nhé" : ten);
                for (Nut n : nut) b.addAction(0, n.chu, n.bam);
            }
        }
        if (kin) kinHet(c, b, p, ten, nghi, nghi ? null : len);
        hien(c, MA_HET_GIO, b);
    }

    private static void kinHet(Context c, NotificationCompat.Builder b, JSONObject p, String viec, boolean nghi, JSONObject len) {
        try {
            int phut = Math.max(1, Math.round(p.optLong("total") / 60f)), brk = p.optInt("nghi"), lam = p.optInt("lam");
            JSONArray nut = new JSONArray();
            if (!nghi && brk > 0) nut.put(NhacKin.nut("Nghỉ " + brk + " phút", "mo", "/tap-trung?sau=nghi"));
            if (lam > 0) nut.put(NhacKin.nut("Làm tiếp " + lam + " phút", "mo", "/tap-trung?sau=tiep"));
            nut.put(NhacKin.nut(nghi ? "Tắt nhắc" : "Kết thúc", "tat", ""));
            String ten = nghi ? "Hết giờ nghỉ" : len != null ? "Bạn lên hạng " + len.optString("ten") : "Hết " + phut + " phút tập trung";
            b.setFullScreenIntent(NhacKin.mo(c, new JSONObject().put("ten", ten).put("phu", viec).put("vat", "thuyen").put("het", true).put("nut", nut).put("maTb", MA_HET_GIO)), true);
        } catch (JSONException e) {
            /* vẫn còn thông báo thường */
        }
    }

    /** Việc cuối cùng của hôm nay vừa được đánh dấu xong từ thông báo hoặc widget. */
    static void xongHet(Context c, int soViec) {
        String phu = (soViec > 1 ? "Xong cả " + soViec + " việc." : "Xong việc của hôm nay.") + (Kho.phutTrongNgay() >= 20 * 60 ? " Ngủ ngon nhé." : " Nghỉ chút nhé.");
        JSONObject nay = Kho.homNay(Kho.bang(c));
        int phut = nay == null ? 0 : nay.optInt("phut");
        String ten = "Hôm nay xong hết rồi";
        NotificationCompat.Builder b = khung(c, KENH_VUI, "/hom-nay");
        the(c, b, TranhHo.theVui(c, "Xong hết rồi", soViec, phut), anh(c, R.drawable.vat_den), ten + ". " + phu, ten, phu);
        hien(c, MA_XONG_HET, b);
    }
}
