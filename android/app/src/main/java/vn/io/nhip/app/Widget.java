package vn.io.nhip.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Bundle;
import android.text.Layout;
import android.text.SpannableString;
import android.text.StaticLayout;
import android.text.TextPaint;
import android.text.TextUtils;
import android.text.style.ForegroundColorSpan;
import android.text.style.RelativeSizeSpan;
import android.text.style.StyleSpan;
import android.view.View;
import android.widget.RemoteViews;
import androidx.core.content.res.ResourcesCompat;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/** Bốn widget của Nhịp. Mỗi lớp con là một ô trong bảng chọn widget; phần vẽ dùng chung ở đây. */
public abstract class Widget extends AppWidgetProvider {

    static final String TICH = "vn.io.nhip.app.TICH";
    /** Ô thấp hơn mức này chỉ cao một hàng, hoặc hai hàng với danh sách việc: hiện bản gọn. Kéo cao hơn thì có cảnh hồ. */
    private static final int MOT_HANG = 118, HAI_HANG = 225;

    /** Danh sách việc hôm nay. */
    public static class HomNay extends Widget {

        @Override
        RemoteViews ve(Context c, int ma) {
            JSONObject nay = Kho.homNay(Kho.bang(c));
            JSONArray ds = Kho.ds(nay, "viec");
            int con = Kho.con(ds);
            int tong = ds.length(), xong = tong - con, w = rong(c, ma, 320), h = cao(c, ma);
            float phan = tong == 0 ? 0 : (float) xong / tong;
            String tieu = nay == null ? "Mở Nhịp để xem việc" : tong == 0 ? "Chưa có việc nào" : con == 0 ? "Xong hết rồi" : "Còn " + con + " việc";
            String phu = nay == null ? "Mở một lần để cập nhật" : tong == 0 ? "Bấm dấu + để thêm" : "Đã xong " + xong + "/" + tong;
            if (h < HAI_HANG) return gon(c, nay, tong, con, w, h);
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.w_hom_nay);
            // ô thấp thì dòng sát hơn; phần cao còn lại đều là cảnh
            boolean cao = h >= 220;
            int dau = cao ? 98 : 62, dong = cao ? 31 : 29, hang = con == 0 ? 0 : Math.max(1, Math.min(con, (h - dau - 12 - 7) / dong));
            int mo = con == 0 ? h : h - 12 - 7 - hang * dong;
            v.setImageViewBitmap(R.id.tranh, TranhHo.homNay(c, w, h, mo, phan));
            chu(c, v, R.id.tieu, tieu, w < 230 ? 20 : 25, Math.max(90, w - 80), 1);
            v.setTextViewText(R.id.phu, phu);
            v.setOnClickPendingIntent(android.R.id.background, Viec.moApp(c, "/hom-nay"));
            v.setOnClickPendingIntent(R.id.cong, Viec.moApp(c, "/hop-viec?n=1"));
            v.removeAllViews(R.id.ds);
            if (con > 0) {
                float d = c.getResources().getDisplayMetrics().density;
                v.setViewPadding(R.id.ds, 0, Math.round((mo + 6) * d), 0, Math.round(6 * d));
                danhSach(c, v, "viec", hang, w, true);
            }
            return v;
        }

        private static RemoteViews xongHet(Context c, int tong, int w, int h) {
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.w_xong_gon);
            v.setImageViewBitmap(R.id.tranh, TranhHo.xongHet(c, w, h));
            chu(c, v, R.id.tieu, "Xong hết rồi", 26, Math.max(90, w - 85), 1);
            String so = tong + "/" + tong;
            SpannableString s = new SpannableString(so + " việc hôm nay");
            s.setSpan(new ForegroundColorSpan(0xFFFFD2A1), 0, so.length(), 0);
            v.setTextViewText(R.id.phu, s);
            v.setOnClickPendingIntent(R.id.cong, Viec.moApp(c, "/hop-viec?n=1"));
            v.setOnClickPendingIntent(android.R.id.background, Viec.moApp(c, "/hom-nay"));
            return v;
        }

        private static RemoteViews gon(Context c, JSONObject nay, int tong, int con, int w, int h) {
            if (tong > 0 && con == 0) return xongHet(c, tong, w, h);
            int xong = tong - con, dau = 57, cho = Math.max(1, (h - dau - 4) / 30), hang = Math.min(con, cho);
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.w_viec_gon);
            boolean nhieu = con > 1;
            v.setImageViewBitmap(R.id.tranh, TranhHo.nenMo(c, w, h, h * (nhieu ? 0.53f : 0.62f), nhieu ? 0.82f : 0.6f, nhieu ? 0.72f : con == 1 ? 0.36f : 0.12f, con == 0 ? -1 : (float) xong / tong));
            chu(c, v, R.id.tieu, con > 0 ? "Còn " + con + " việc" : nay == null ? "Mở Nhịp để xem việc" : "Hôm nay chưa có việc", con > 0 ? 21 : 23, Math.max(90, w - (con > 0 ? 150 : 34)), 1);
            v.setTextViewText(R.id.phu, tong == 0 || w < 230 ? "" : "xong " + xong + "/" + tong);
            v.setViewVisibility(R.id.cong, con > 0 ? View.VISIBLE : View.GONE);
            v.setViewVisibility(R.id.nut, con > 0 ? View.GONE : View.VISIBLE);
            v.setTextViewText(R.id.nut, nay == null ? "Mở Nhịp" : "Thêm việc");
            v.setOnClickPendingIntent(R.id.nut, Viec.moApp(c, nay == null ? "/hom-nay" : "/hop-viec?n=1"));
            v.setOnClickPendingIntent(R.id.cong, Viec.moApp(c, "/hop-viec?n=1"));
            v.setOnClickPendingIntent(android.R.id.background, Viec.moApp(c, "/hom-nay"));
            v.removeAllViews(R.id.ds);
            if (con > 0) {
                float d = c.getResources().getDisplayMetrics().density;
                int dong = Math.min(con == 1 ? 46 : 38, (h - dau - 4) / hang);
                v.setViewPadding(R.id.ds, 0, Math.round(dau * d), 0, Math.max(0, Math.round((h - dau - dong * hang) * d)));
                danhSach(c, v, "viec", hang, w, con == 1);
            }
            return v;
        }
    }

    /** Việc sắp tới gần nhất. */
    public static class TiepTheo extends Widget {

        @Override
        RemoteViews ve(Context c, int ma) {
            JSONObject nay = Kho.homNay(Kho.bang(c));
            JSONArray ds = Kho.ds(nay, "viec");
            JSONObject t = tiep(ds);
            int w = rong(c, ma, 320), h = cao(c, ma);
            boolean gon = h < MOT_HANG;
            RemoteViews v = new RemoteViews(c.getPackageName(), gon ? R.layout.w_tiep_gon : R.layout.w_tiep_theo);
            v.setImageViewBitmap(R.id.tranh, gon ? TranhHo.nenMo(c, w, h, h * 0.62f, 0.66f, 0.2f, -1) : TranhHo.tiepTheo(c, w, h));
            String nhan = "Tiếp theo", ten, nut, duong;
            if (t != null) {
                int g = t.optInt("g", -1), het = g + t.optInt("dai");
                if (g >= 0) nhan = g <= Kho.phutTrongNgay() && Kho.phutTrongNgay() < het ? "Đang tới giờ · " + Kho.gio(g) : "Tiếp theo · " + Kho.gio(g);
                ten = t.optString("ten");
                nut = "Tập trung";
                duong = t.optString("url", "/tap-trung");
            } else {
                nhan = "Hôm nay";
                ten = nay == null ? "Mở Nhịp để xem việc" : ds.length() > 0 && Kho.con(ds) == 0 ? "Xong hết rồi" : "Hết việc có giờ";
                nut = nay == null ? "Mở Nhịp" : "Thêm việc";
                duong = nay == null ? "/hom-nay" : "/hop-viec?n=1";
            }
            v.setTextViewText(R.id.nhan, nhan);
            if (gon) {
                chu(c, v, R.id.tieu, ten, 21, Math.max(80, w - 17 - (t != null ? 98 : 122)), 1);
                v.setTextViewText(R.id.nut, t != null ? "Xong" : nut);
                if (t != null) v.setContentDescription(R.id.nut, "Đánh dấu xong: " + ten);
                v.setOnClickPendingIntent(R.id.nut, t != null ? tich(c, "viec", t.optString("id"), true) : Viec.moApp(c, duong));
                v.setOnClickPendingIntent(android.R.id.background, Viec.moApp(c, t != null ? duong : "/hom-nay"));
                return v;
            }
            chu(c, v, R.id.tieu, ten, 25, w >= 270 ? Math.round(w * 0.56f) : w - 32, 1);
            v.setTextViewText(R.id.nut, nut);
            boolean coXong = t != null && w >= 200;
            v.setViewVisibility(R.id.xong, coXong ? View.VISIBLE : View.GONE);
            if (coXong) {
                v.setContentDescription(R.id.xong, "Đánh dấu xong: " + ten);
                v.setOnClickPendingIntent(R.id.xong, tich(c, "viec", t.optString("id"), true));
            }
            v.setOnClickPendingIntent(R.id.nut, Viec.moApp(c, duong));
            v.setOnClickPendingIntent(android.R.id.background, Viec.moApp(c, "/hom-nay"));
            return v;
        }
    }

    /** Hạng và nút học nhanh. */
    public static class TapTrung extends Widget {

        @Override
        RemoteViews ve(Context c, int ma) {
            JSONObject b = Kho.bang(c), h = b == null ? null : b.optJSONObject("hang");
            if (cao(c, ma) < MOT_HANG) return gon(c, b, rong(c, ma, 155), cao(c, ma));
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.w_tap_trung);
            v.setImageViewBitmap(R.id.tranh, TranhHo.tapTrung(c, rong(c, ma, 155), cao(c, ma)));
            if (h == null) {
                v.setImageViewResource(R.id.khung, R.drawable.vat_thuyen);
                chu(c, v, R.id.dong, "Tập trung", 18, 130, 1);
                v.setViewVisibility(R.id.con, View.GONE);
            } else {
                v.setImageViewResource(R.id.khung, Kho.the(h.optInt("b")));
                int sao = h.optInt("sao", -1);
                // tên hạng gọn lại khi có sao đứng cạnh; bản chép cũ chưa có số sao thì giữ nguyên tên
                chu(c, v, R.id.dong, sao < 0 ? h.optString("ten") : kemSao(h.optString("ten").replace("Hạng ", ""), sao), 18, Math.max(100, rong(c, ma, 155) - 20), 1);
                if (sao >= 0) v.setContentDescription(R.id.dong, h.optString("ten") + ", " + sao + " trên 3 sao");
                v.setTextViewText(R.id.con, h.optString("con"));
                v.setViewVisibility(R.id.con, h.optString("con").isEmpty() ? View.GONE : View.VISIBLE);
            }
            // ô bị kéo thấp thì nhường chỗ cho chữ và nút
            v.setViewVisibility(R.id.huy, cao(c, ma) < 135 ? View.GONE : View.VISIBLE);
            v.setOnClickPendingIntent(R.id.nut, Viec.moApp(c, "/tap-trung?min=25&go=1"));
            v.setOnClickPendingIntent(android.R.id.background, Viec.moApp(c, "/tap-trung"));
            return v;
        }

        /** Một hàng: đã học bao nhiêu hôm nay và nút học ngay. */
        private static RemoteViews gon(Context c, JSONObject b, int w, int h) {
            JSONObject nay = Kho.homNay(b);
            int muc = b == null ? 0 : b.optInt("muc"), phut = nay == null ? 0 : nay.optInt("phut");
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.w_hoc_gon);
            v.setImageViewBitmap(R.id.tranh, TranhHo.nenMo(c, w, h, h * 0.58f, 0.7f, 0.42f, -1));
            String so = muc > 0 ? phut + "/" + muc : "";
            SpannableString s = new SpannableString(so.isEmpty() ? "Tập trung" : so + " phút" + (w >= 150 * Math.max(1f, c.getResources().getConfiguration().fontScale) ? " hôm nay" : ""));
            if (!so.isEmpty()) s.setSpan(new ForegroundColorSpan(0xFFFFD2A1), 0, so.length(), 0);
            v.setTextViewText(R.id.con, s);
            v.setOnClickPendingIntent(R.id.nut, Viec.moApp(c, "/tap-trung?min=25&go=1"));
            v.setOnClickPendingIntent(android.R.id.background, Viec.moApp(c, "/tap-trung"));
            return v;
        }
    }

    /** Thói quen hôm nay. */
    public static class ThoiQuen extends Widget {

        @Override
        RemoteViews ve(Context c, int ma) {
            JSONObject nay = Kho.homNay(Kho.bang(c));
            JSONArray ds = Kho.ds(nay, "quen");
            int tong = ds.length(), xong = tong - Kho.con(ds);
            if (cao(c, ma) < MOT_HANG) return gon(c, nay, tong, xong, rong(c, ma, 155), cao(c, ma));
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.w_thoi_quen);
            int w = rong(c, ma, 155), h = cao(c, ma), hang = Math.min(tong, Math.max(1, (h - 62) / 26)), mo = tong == 0 ? h - 60 : h - 5 - hang * 26;
            v.setImageViewBitmap(R.id.tranh, TranhHo.thoiQuen(c, w, h, mo, xong, tong));
            chu(c, v, R.id.tieu, "Thói quen", 18, 110, 1);
            v.setTextViewText(R.id.phu, tong == 0 ? "" : xong + "/" + tong);
            v.setOnClickPendingIntent(android.R.id.background, Viec.moApp(c, "/thoi-quen"));
            v.setTextViewText(R.id.trong, nay == null ? "Mở Nhịp một lần để cập nhật." : "Chưa có thói quen.");
            v.setViewVisibility(R.id.trong, tong == 0 ? View.VISIBLE : View.GONE);
            v.removeAllViews(R.id.ds);
            if (tong > 0) {
                float d = c.getResources().getDisplayMetrics().density;
                v.setContentDescription(R.id.phu, "Đã xong " + xong + " trên " + tong);
                v.setViewPadding(R.id.ds, 0, Math.round(mo * d), 0, Math.round(5 * d));
                danhSach(c, v, "quen", hang, w, false);
            }
            return v;
        }

        /** Một hàng: làm được mấy thói quen và thói quen kế tiếp, chạm là đánh dấu. */
        private static RemoteViews gon(Context c, JSONObject nay, int tong, int xong, int w, int h) {
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.w_quen_gon);
            v.setImageViewBitmap(R.id.tranh, TranhHo.nenMo(c, w, h, h * 0.58f, 0.7f, 0.42f, -1));
            v.setTextViewText(R.id.phu, tong == 0 ? "" : xong + "/" + tong);
            if (tong > 0) v.setContentDescription(R.id.phu, "Đã xong " + xong + " trên " + tong);
            v.setOnClickPendingIntent(android.R.id.background, Viec.moApp(c, "/thoi-quen"));
            v.setTextViewText(R.id.trong, nay == null ? "Mở Nhịp để xem" : tong == 0 ? "Chưa có thói quen" : "Hôm nay làm đủ rồi");
            boolean con = xong < tong;
            v.setViewVisibility(R.id.trong, con ? View.GONE : View.VISIBLE);
            v.removeAllViews(R.id.ds);
            if (con) danhSach(c, v, "quen", 1, w, false);
            return v;
        }
    }

    /** Việc có giờ chưa xong và chưa qua, theo thứ tự giờ. */
    private static JSONObject tiep(JSONArray ds) {
        JSONObject tot = null;
        for (int i = 0; i < ds.length(); i++) {
            JSONObject o = ds.optJSONObject(i);
            int g = o.optInt("g", -1);
            if (o.optBoolean("xong") || g < 0 || g + o.optInt("dai") <= Kho.phutTrongNgay()) continue;
            if (tot == null || g < tot.optInt("g")) tot = o;
        }
        return tot;
    }

    abstract RemoteViews ve(Context c, int ma);

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] cac) {
        for (int ma : cac) m.updateAppWidget(ma, ve(c, ma));
    }

    /** Người dùng kéo to nhỏ: số dòng tính lại theo chiều cao mới. */
    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int ma, Bundle o) {
        m.updateAppWidget(ma, ve(c, ma));
    }

    /** Chiều cao của ô khi cầm máy dọc (dp). */
    private static int cao(Context c, int ma) {
        int h = AppWidgetManager.getInstance(c).getAppWidgetOptions(ma).getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT);
        return h > 0 ? h : 170;
    }

    /** Chiều rộng của ô khi cầm máy dọc (dp). */
    private static int rong(Context c, int ma, int macDinh) {
        int w = AppWidgetManager.getInstance(c).getAppWidgetOptions(ma).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH);
        return w > 0 ? w : macDinh;
    }

    static void veLai(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        if (m == null) return;
        for (Widget w : new Widget[] { new HomNay(), new TiepTheo(), new TapTrung(), new ThoiQuen() }) {
            int[] cac = m.getAppWidgetIds(new ComponentName(c, w.getClass()));
            if (cac.length > 0) w.onUpdate(c, m, cac);
        }
    }

    /** Đúng {@code cho} dòng. Việc: chỉ việc còn lại, việc sắp tới lên đầu và viết to. Thói quen: chưa làm ở trên. Thiếu chỗ thì dòng cuối nói còn bao nhiêu. */
    private static void danhSach(Context c, RemoteViews v, String loai, int cho, int w, boolean dauTo) {
        boolean viec = "viec".equals(loai);
        JSONArray a = Kho.ds(Kho.homNay(Kho.bang(c)), loai);
        List<JSONObject> ds = new ArrayList<>(), xong = new ArrayList<>();
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            if (o != null) (o.optBoolean("xong") ? xong : ds).add(o);
        }
        if (viec) {
            JSONObject toi = tiep(a);
            if (toi != null && ds.remove(toi)) ds.add(0, toi);
        } else {
            ds.addAll(xong);
        }
        int hien = ds.size() <= cho ? ds.size() : Math.max(1, cho - 1);
        for (int i = 0; i < hien; i++) v.addView(R.id.ds, dong(c, ds.get(i), viec, dauTo && i == 0, viec && i == 0, w));
        if (hien < ds.size() && cho > 1) {
            RemoteViews t = new RemoteViews(c.getPackageName(), R.layout.w_dong_them);
            t.setTextViewText(R.id.ten, "Xem thêm " + (ds.size() - hien) + (viec ? " việc" : ""));
            v.addView(R.id.ds, t);
        }
    }

    private static RemoteViews dong(Context c, JSONObject o, boolean viec, boolean dau, boolean dam, int w) {
        boolean xong = o.optBoolean("xong");
        String ten = o.optString("ten"), loai = viec ? "viec" : "quen";
        RemoteViews v = new RemoteViews(c.getPackageName(), dau ? R.layout.w_dong_dau : viec ? R.layout.w_dong_viec : R.layout.w_dong_quen);
        boolean coGio = viec && o.optInt("g", -1) >= 0;
        if (dau) {
            chu(c, v, R.id.ten, ten, 20, Math.max(80, w - 50 - (coGio ? 68 : 16)), 1);
        } else {
            SpannableString s = new SpannableString(ten);
            if (dam) s.setSpan(new StyleSpan(Typeface.BOLD), 0, ten.length(), 0);
            v.setTextViewText(R.id.ten, s);
            v.setTextColor(R.id.ten, xong ? 0xA6FFFFFF : 0xFFFFFFFF);
        }
        if (viec) v.setTextViewText(R.id.gio, coGio ? Kho.gio(o.optInt("g")) : "");
        v.setImageViewResource(R.id.tich, xong ? R.drawable.o_xong : R.drawable.o_chua);
        // thói quen: chạm cả dòng để đánh dấu; việc: chỉ ô tròn, chạm tên thì mở app
        int nut = viec ? R.id.tich : R.id.hang;
        v.setContentDescription(nut, (xong ? "Bỏ dấu xong: " : "Đánh dấu xong: ") + ten);
        v.setOnClickPendingIntent(nut, tich(c, loai, o.optString("id"), !xong));
        return v;
    }

    /** Lệnh đánh dấu xong; đường dẫn riêng từng mục để các mục không dùng chung một lệnh. */
    private static PendingIntent tich(Context c, String loai, String id, boolean xong) {
        String ngay = Kho.homNay();
        Intent i = new Intent(TICH, new Uri.Builder().scheme("nhip").authority("tich").appendPath(loai).appendPath(id).appendPath(ngay).build(), c, NhipReceiver.class)
                .putExtra("loai", loai).putExtra("id", id).putExtra("ngay", ngay).putExtra("xong", xong);
        return PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static CharSequence kemSao(String ten, int sao) {
        SpannableString s = new SpannableString(ten + " ★★★");
        int dau = ten.length() + 1;
        s.setSpan(new RelativeSizeSpan(0.8f), dau, dau + 3, 0);
        s.setSpan(new ForegroundColorSpan(0xFFFFD2A1), dau, dau + Math.min(3, sao), 0);
        if (sao < 3) s.setSpan(new ForegroundColorSpan(0x66FFD2A1), dau + sao, dau + 3, 0);
        return s;
    }

    /** Tiêu đề bằng chữ Newsreader của Nhịp. Widget không nạp được phông của app nên vẽ ra ảnh; trình đọc màn hình đọc theo mô tả. */
    static void chu(Context c, RemoteViews v, int id, CharSequence s, int sp, int rongDp, int dong) {
        android.util.DisplayMetrics d = c.getResources().getDisplayMetrics();
        TextPaint son = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        son.setTypeface(ResourcesCompat.getFont(c, R.font.newsreader));
        son.setTextSize(android.util.TypedValue.applyDimension(android.util.TypedValue.COMPLEX_UNIT_SP, sp, d));
        son.setColor(0xFFFFFFFF);
        son.setShadowLayer(3 * d.density, 0, d.density, 0x99000000);
        int rong = Math.round(rongDp * d.density), le = Math.round(4 * d.density);
        StaticLayout l = StaticLayout.Builder.obtain(s, 0, s.length(), son, rong).setMaxLines(dong).setEllipsize(TextUtils.TruncateAt.END).setAlignment(Layout.Alignment.ALIGN_NORMAL).setIncludePad(false).build();
        int w = 1;
        for (int i = 0; i < l.getLineCount(); i++) w = Math.max(w, (int) Math.ceil(l.getLineWidth(i)));
        Bitmap o = Bitmap.createBitmap(Math.min(rong, w) + le, Math.max(1, l.getHeight()) + le, Bitmap.Config.ARGB_8888);
        o.setDensity(d.densityDpi);
        l.draw(new Canvas(o));
        v.setImageViewBitmap(id, o);
        v.setContentDescription(id, s);
    }
}
