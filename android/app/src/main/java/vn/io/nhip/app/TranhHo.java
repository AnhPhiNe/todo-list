package vn.io.nhip.app;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.RadialGradient;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.text.TextPaint;
import android.text.TextUtils;
import androidx.core.content.res.ResourcesCompat;

/**
 * Tranh hồ của widget và thông báo, ghép đúng theo cỡ ô để thuyền và đèn luôn nằm trên mặt nước, còn phần dưới tan vào màu nền cho chữ dễ đọc.
 * Mọi số đo tính bằng dp. Bản xem trước ở scripts/xem_widget.py dùng cùng công thức, sửa một bên thì sửa cả hai.
 */
final class TranhHo {

    /** Cao trên rộng của tranh gốc, và đường chân nước tính từ đỉnh tranh. */
    private static final float TI_LE = 0.6256f, CHAN_NUOC = 0.553f;

    private final Context c;
    private final String canh;
    private final int w, h, nen;
    private final Bitmap anh;
    private final Canvas ve;
    private final Paint son = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);

    private TranhHo(Context c, int w, int h) {
        this.c = c;
        this.canh = Kho.canh(c);
        this.w = Math.max(80, Math.min(700, w));
        this.h = Math.max(60, Math.min(700, h));
        this.nen = mau(canh);
        // ảnh gửi sang màn hình chính bị giới hạn dung lượng: nét vừa đủ, ô rất to thì giảm nét
        float k = Math.min(Math.min(2.5f, c.getResources().getDisplayMetrics().density), (float) Math.sqrt(1_100_000d / (this.w * this.h)));
        anh = Bitmap.createBitmap(Math.round(this.w * k), Math.round(this.h * k), Bitmap.Config.ARGB_8888);
        ve = new Canvas(anh);
        ve.scale(k, k);
        ve.drawColor(nen);
    }

    /** Chiều cao phần tiêu đề của Hôm nay: ô cao thì cảnh rộng rãi, ô thấp thì nhường chỗ cho việc. */
    static int dauHomNay(int h) {
        return h >= 220 ? Math.max(96, Math.min(114, h - 6 - 5 * 32)) : 70;
    }

    /** Còn việc: cảnh ở phần đầu, danh sách nằm trên nền trơn. {@code phan} là phần việc đã xong, 0 tới 1. */
    static Bitmap homNay(Context c, int w, int h, float phan) {
        TranhHo t = new TranhHo(c, w, h);
        int dau = dauHomNay(h);
        boolean rong = dau > 90;
        float nuoc = dau - (rong ? 42 : 26), rongTranh = Math.max(t.w, 322);
        t.canh(rongTranh, t.w - rongTranh, nuoc - rongTranh * TI_LE * CHAN_NUOC, dau + (rong ? 48 : 30), 0.5f);
        if (t.w >= 250) {
            float co = rong ? 70 : 54;
            t.vat(phan, t.w * 0.52f, dau - co - 2, co);
        }
        return t.anh;
    }

    /** Xong hết hoặc chưa có việc: cả ô là bức tranh. */
    static Bitmap toanCanh(Context c, int w, int h, float phan) {
        TranhHo t = new TranhHo(c, w, h);
        float cao = t.h + 30, rongTranh = Math.max(t.w, cao / TI_LE), y = (cao - rongTranh * TI_LE) * 0.62f;
        t.canh(rongTranh, (t.w - rongTranh) / 2, y, cao, 0.8f);
        float co = Math.min(92, t.h * 0.52f), day = Math.min(t.h - 16, y + rongTranh * TI_LE * CHAN_NUOC + co * 0.62f);
        t.vat(phan, t.w * 0.37f, day - co, co);
        return t.anh;
    }

    /** Mỗi thói quen đã xong là một đèn trời, tối đa bốn chiếc cho khỏi rối. */
    static Bitmap thoiQuen(Context c, int w, int h, int xong) {
        TranhHo t = new TranhHo(c, w, h);
        float rongTranh = Math.max(t.w, 240);
        t.canh(rongTranh, (t.w - rongTranh) * 0.08f, 0, 98, 0.4f);
        float[][] cho = { { 59, 30, 15 }, { 35, 38, 12 }, { 83, 38, 9 }, { 21, 30, 9 } };
        Bitmap den = BitmapFactory.decodeResource(c.getResources(), R.drawable.den_troi);
        for (int i = 0; i < Math.min(xong, cho.length); i++) {
            float x = t.w - cho[i][0], y = cho[i][1], r = cho[i][2];
            t.quang(x + r / 2, y + r * 0.8f, r * 1.3f, r * 1.3f, 0x59FFB05C);
            t.ve.drawBitmap(den, null, new RectF(x, y, x + r, y + r * 1.26f), t.son);
        }
        return t.anh;
    }

    static Bitmap tapTrung(Context c, int w, int h) {
        TranhHo t = new TranhHo(c, w, h);
        float cao = t.h * 0.91f, rongTranh = Math.max(t.w, cao / TI_LE);
        t.canh(rongTranh, t.w - rongTranh, 0, cao, 0.45f);
        return t.anh;
    }

    /** Tranh ngang trong thông báo hết phiên: hôm nay được bao nhiêu trên mục tiêu, thuyền (tối là đèn) đi tới đâu trên thanh. */
    static Bitmap tienDo(Context c, int da, int muc) {
        TranhHo t = tranhNgang(c);
        float phan = Math.max(0, Math.min(1, da / (float) Math.max(1, muc))), trai = 26, dai = t.w - 52, co = 84;
        t.dongChu("Hôm nay", 22, false, 38);
        t.dongChu(da + "/" + muc + " phút", 46, true, 92);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setColor(0x66FFFFFF);
        t.ve.drawRoundRect(new RectF(trai, 196, trai + dai, 206), 5, 5, p);
        p.setColor(ThongBao.MAU);
        if (phan > 0) t.ve.drawRoundRect(new RectF(trai, 196, trai + Math.max(10, dai * phan), 206), 5, 5, p);
        t.vat(phan, Math.max(10, Math.min(t.w - 10 - co, trai + dai * phan - co / 2)), 199 - co, co);
        return t.anh;
    }

    /** Dải tranh thấp trong thông báo phiên đang chạy: đèn (ban ngày là thuyền) trôi từ trái về căn nhà theo phần giờ đã qua. */
    static Bitmap dai(Context c, float phan) {
        TranhHo t = new TranhHo(c, 352, 64);
        Bitmap nen = BitmapFactory.decodeResource(c.getResources(), Kho.tranh(c, "canh", t.canh));
        t.ve.drawBitmap(nen, null, new RectF(0, -96, t.w, -96 + t.w * TI_LE), t.son);
        float co = 34, x = t.w * (0.08f + 0.66f * Math.max(0, Math.min(1, phan))), day = 57;
        t.vet(10, x, 51, 2.4f, 0xF2FFE2B0);
        t.vet(10 + (x - 10) * 0.35f, x - 4, 55, 1.5f, 0x99FFE2B0);
        boolean den = "night".equals(t.canh) || "sunset".equals(t.canh);
        t.quang(x, day - 16, 45, 28, den ? 0x99FFCF86 : 0x40FFFFFF);
        t.ve.drawBitmap(BitmapFactory.decodeResource(c.getResources(), ThongBao.vatId(t.canh)), null, new RectF(x - co / 2, day - co, x + co / 2, day), t.son);
        // bo góc
        Bitmap o = Bitmap.createBitmap(t.anh.getWidth(), t.anh.getHeight(), Bitmap.Config.ARGB_8888);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setShader(new BitmapShader(t.anh, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP));
        float r = 14f * o.getHeight() / t.h;
        new Canvas(o).drawRoundRect(new RectF(0, 0, o.getWidth(), o.getHeight()), r, r, p);
        return o;
    }

    /** Vệt sáng trên mặt nước, mờ ở đuôi, rõ dần tới vật đang trôi. */
    private void vet(float tu, float den, float y, float day, int mau) {
        if (den <= tu) return;
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setShader(new LinearGradient(tu, 0, den, 0, mau & 0x00FFFFFF, mau, Shader.TileMode.CLAMP));
        ve.drawRoundRect(new RectF(tu, y, den, y + day), day / 2, day / 2, p);
    }

    /** Tranh ngang trong thông báo nhắc việc: việc kéo dài tới mấy giờ, sau đó là việc gì. */
    static Bitmap nhacViec(Context c, String gio, String sau) {
        TranhHo t = tranhNgang(c);
        t.vat(1, 40, 108, 96);
        t.dongChu(gio, 42, true, 58);
        if (!sau.isEmpty()) t.dongChu(sau, 22, false, 92);
        return t.anh;
    }

    private static TranhHo tranhNgang(Context c) {
        TranhHo t = new TranhHo(c, 450, 225);
        t.canh(t.w, 0, (t.h - t.w * TI_LE) * 0.62f, 290, 0.5f);
        return t;
    }

    private void dongChu(String s, float co, boolean lon, float y) {
        TextPaint p = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        p.setTypeface(lon ? ResourcesCompat.getFont(c, R.font.newsreader) : Typeface.create("sans-serif-medium", Typeface.NORMAL));
        p.setTextSize(co);
        p.setColor(0xFFFFFFFF);
        p.setShadowLayer(4, 0, 1.5f, 0xAA000000);
        ve.drawText(TextUtils.ellipsize(s, p, w - 52, TextUtils.TruncateAt.END).toString(), 26, y, p);
    }

    /** Vẽ cảnh cao {@code cao}, trên cùng tối nhẹ cho chữ, từ mốc {@code tan} thì tan dần vào màu nền. */
    private void canh(float rongTranh, float x, float y, float cao, float tan) {
        Bitmap b = BitmapFactory.decodeResource(c.getResources(), Kho.tranh(c, "canh", canh));
        ve.save();
        ve.clipRect(0, 0, w, Math.min(h, cao));
        ve.drawBitmap(b, null, new RectF(x, y, x + rongTranh, y + rongTranh * TI_LE), son);
        Paint lop = new Paint();
        int trong = nen & 0x00FFFFFF;
        lop.setShader(new LinearGradient(0, 0, 0, cao, new int[] { 0x4D000000 | trong, trong, trong, nen, nen }, new float[] { 0, Math.min(0.35f, tan), tan, 0.98f, 1 }, Shader.TileMode.CLAMP));
        ve.drawRect(0, 0, w, cao, lop);
        ve.restore();
    }

    /** Thuyền căng buồm dần (ban ngày), đèn sáng dần (chiều tối) theo phần việc đã xong. */
    private void vat(float phan, float x, float y, float co) {
        boolean den = "night".equals(canh) || "sunset".equals(canh);
        int i = Math.max(0, Math.min(5, Math.round(phan * 5)));
        if (den) quang(x + co / 2, y + co, co * 0.45f, co * 0.24f, 0x8CFFC98A);
        Bitmap b = BitmapFactory.decodeResource(c.getResources(), den ? R.drawable.dai_den : R.drawable.dai_thuyen);
        int s = b.getHeight();
        ve.drawBitmap(b, new Rect(i * s, 0, i * s + s, s), new RectF(x, y, x + co, y + co), son);
    }

    private void quang(float x, float y, float rx, float ry, int mau) {
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setShader(new RadialGradient(0, 0, 1, mau, mau & 0x00FFFFFF, Shader.TileMode.CLAMP));
        ve.save();
        ve.translate(x, y);
        ve.scale(rx, ry);
        ve.drawCircle(0, 0, 1, p);
        ve.restore();
    }

    private static int mau(String canh) {
        switch (canh) {
            case "dawn": return 0xFF3E3A68;
            case "day": return 0xFF14345C;
            case "sunset": return 0xFF34204A;
            case "rain": return 0xFF16303A;
            default: return 0xFF10163A;
        }
    }
}
