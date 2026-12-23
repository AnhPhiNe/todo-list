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
import android.net.Uri;
import android.os.Bundle;
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextPaint;
import android.text.TextUtils;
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
            String phu = nay == null ? "Mở một lần để cập nhật" : tong == 0 ? "Bấm dấu + để thêm" : (w < 230 ? "Đã xong " : "Hôm nay đã xong ") + xong + "/" + tong;
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.w_hom_nay);
            v.setImageViewBitmap(R.id.tranh, con > 0 ? TranhHo.homNay(c, w, h, phan) : TranhHo.toanCanh(c, w, h, phan));
            chu(c, v, R.id.tieu, tieu, w < 230 ? 20 : 25, Math.max(90, w - 80), 1);
            v.setTextViewText(R.id.phu, phu);
            v.setOnClickPendingIntent(android.R.id.background, Viec.moApp(c, "/hom-nay"));
            v.setOnClickPendingIntent(R.id.cong, Viec.moApp(c, "/hop-viec?n=1"));
            v.removeAllViews(R.id.ds);
            if (con > 0) {
                int dau = TranhHo.dauHomNay(h);
                float d = c.getResources().getDisplayMetrics().density;
                v.setViewPadding(R.id.ds, 0, Math.round(dau * d), 0, Math.round(6 * d));
                danhSach(c, v, "viec", soDong(c, ma, dau + 6, 29));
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
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.w_tiep_theo);
            v.setImageViewResource(R.id.tranh, Kho.tranh(c, "tiep", Kho.canh(c)));
            String nhan = "Tiếp theo", ten, nut, duong;
            if (t != null) {
                int g = t.optInt("g", -1), het = g + t.optInt("dai");
                if (g >= 0) nhan = g <= Kho.phutTrongNgay() && Kho.phutTrongNgay() < het ? "Đang tới giờ · " + Kho.gio(g) : "Tiếp theo · " + Kho.gio(g);
                ten = t.optString("ten");
                nut = "Tập trung";
                duong = t.optString("url", "/tap-trung");
            } else {
                nhan = "Hôm nay";
                ten = nay == null ? "Mở Nhịp để xem việc" : ds.length() > 0 && Kho.con(ds) == 0 ? "Xong hết rồi" : "Không còn việc có giờ";
                nut = nay == null ? "Mở Nhịp" : "Thêm việc";
                duong = nay == null ? "/hom-nay" : "/hop-viec?n=1";
            }
            v.setTextViewText(R.id.nhan, nhan);
            chu(c, v, R.id.tieu, ten, 25, 200, 1);
            v.setTextViewText(R.id.nut, nut);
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
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.w_tap_trung);
            v.setImageViewBitmap(R.id.tranh, TranhHo.tapTrung(c, rong(c, ma, 155), cao(c, ma)));
            if (h == null) {
                v.setImageViewResource(R.id.khung, R.drawable.vat_thuyen);
                chu(c, v, R.id.dong, "Tập trung", 18, 130, 1);
                v.setViewVisibility(R.id.con, View.GONE);
            } else {
                v.setImageViewResource(R.id.khung, Kho.the(h.optInt("b")));
                chu(c, v, R.id.dong, h.optString("ten"), 18, Math.max(100, rong(c, ma, 155) - 20), 1);
                v.setTextViewText(R.id.con, h.optString("con"));
                v.setViewVisibility(R.id.con, h.optString("con").isEmpty() ? View.GONE : View.VISIBLE);
            }
            // ô bị kéo thấp thì nhường chỗ cho chữ và nút
            v.setViewVisibility(R.id.huy, cao(c, ma) < 135 ? View.GONE : View.VISIBLE);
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
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.w_thoi_quen);
            JSONArray ds = Kho.ds(nay, "quen");
            int tong = ds.length(), xong = tong - Kho.con(ds);
            v.setImageViewBitmap(R.id.tranh, TranhHo.thoiQuen(c, rong(c, ma, 155), cao(c, ma), xong));
            chu(c, v, R.id.tieu, "Thói quen", 19, 130, 1);
            v.setTextViewText(R.id.phu, tong == 0 ? "" : xong + "/" + tong + " xong");
            v.setOnClickPendingIntent(android.R.id.background, Viec.moApp(c, "/thoi-quen"));
            v.setTextViewText(R.id.trong, nay == null ? "Mở Nhịp một lần để cập nhật." : "Chưa có thói quen.");
            v.setViewVisibility(R.id.trong, tong == 0 ? View.VISIBLE : View.GONE);
            v.removeAllViews(R.id.ds);
            if (tong > 0) danhSach(c, v, "quen", soDong(c, ma, 57, 27));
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

    /** Số dòng vừa trong ô: phần còn lại sau đầu widget chia cho chiều cao thấp nhất của một dòng. */
    private static int soDong(Context c, int ma, int dau, int dong) {
        return Math.max(1, Math.min(12, (cao(c, ma) - dau) / dong));
    }

    static void veLai(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        if (m == null) return;
        for (Widget w : new Widget[] { new HomNay(), new TiepTheo(), new TapTrung(), new ThoiQuen() }) {
            int[] cac = m.getAppWidgetIds(new ComponentName(c, w.getClass()));
            if (cac.length > 0) w.onUpdate(c, m, cac);
        }
    }

    /** Các dòng chia đều chiều cao nên không dòng nào bị cắt. Chưa xong ở trên; không đủ chỗ thì dòng cuối nói còn bao nhiêu. */
    private static void danhSach(Context c, RemoteViews v, String loai, int cho) {
        boolean viec = "viec".equals(loai);
        JSONArray a = Kho.ds(Kho.homNay(Kho.bang(c)), loai);
        List<JSONObject> ds = new ArrayList<>(), xong = new ArrayList<>();
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            if (o != null) (o.optBoolean("xong") ? xong : ds).add(o);
        }
        ds.addAll(xong);
        // việc sắp tới (hay đang tới giờ) có nền sáng để thấy ngay
        JSONObject toi = viec ? tiep(a) : null;
        int hien = ds.size() <= cho ? ds.size() : Math.max(1, cho - 1);
        for (int i = 0; i < hien; i++) v.addView(R.id.ds, dong(c, ds.get(i), viec, ds.get(i) == toi));
        if (hien < ds.size() && cho > 1) {
            RemoteViews t = new RemoteViews(c.getPackageName(), R.layout.w_dong_them);
            t.setTextViewText(R.id.ten, "Xem thêm " + (ds.size() - hien) + (viec ? " việc" : ""));
            v.addView(R.id.ds, t);
        }
        for (int i = ds.size(); i < cho; i++) v.addView(R.id.ds, new RemoteViews(c.getPackageName(), R.layout.w_dong_trong));
    }

    private static RemoteViews dong(Context c, JSONObject o, boolean viec, boolean toi) {
        boolean xong = o.optBoolean("xong");
        String ten = o.optString("ten"), id = o.optString("id"), ngay = Kho.homNay(), loai = viec ? "viec" : "quen";
        RemoteViews v = new RemoteViews(c.getPackageName(), toi ? R.layout.w_dong_dau : viec ? R.layout.w_dong_viec : R.layout.w_dong_quen);
        v.setTextViewText(R.id.ten, ten);
        v.setTextColor(R.id.ten, xong ? 0xFFC5CAE0 : 0xFFFFFFFF);
        v.setInt(R.id.ten, "setPaintFlags", Paint.ANTI_ALIAS_FLAG | (xong ? Paint.STRIKE_THRU_TEXT_FLAG : 0));
        if (viec) v.setTextViewText(R.id.gio, o.optInt("g", -1) >= 0 ? Kho.gio(o.optInt("g")) : "");
        v.setImageViewResource(R.id.tich, xong ? R.drawable.o_xong : R.drawable.o_chua);
        // thói quen: chạm cả dòng để đánh dấu; việc: chỉ ô tròn, chạm tên thì mở app
        int nut = viec ? R.id.tich : R.id.hang;
        v.setContentDescription(nut, (xong ? "Bỏ dấu xong: " : "Đánh dấu xong: ") + ten);
        // đường dẫn riêng từng dòng để các dòng không dùng chung một lệnh
        Intent i = new Intent(TICH, new Uri.Builder().scheme("nhip").authority("tich").appendPath(loai).appendPath(id).appendPath(ngay).build(), c, NhipReceiver.class)
                .putExtra("loai", loai).putExtra("id", id).putExtra("ngay", ngay).putExtra("xong", !xong);
        v.setOnClickPendingIntent(nut, PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        return v;
    }

    /** Tiêu đề bằng chữ Newsreader của Nhịp. Widget không nạp được phông của app nên vẽ ra ảnh; trình đọc màn hình đọc theo mô tả. */
    static void chu(Context c, RemoteViews v, int id, String s, int sp, int rongDp, int dong) {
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
