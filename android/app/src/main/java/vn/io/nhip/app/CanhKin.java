package vn.io.nhip.app;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffXfermode;
import android.graphics.RadialGradient;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.Shader;
import android.os.SystemClock;
import android.view.View;
import java.io.IOException;
import java.io.InputStream;

/**
 * Mặt hồ của màn nhắc: tranh nền lấy ngay trong app (public/ho), nước gợn, đèn thủy tạ sáng lần lượt, cành đào đung đưa,
 * hạc (việc) hay thuyền (phiên tập trung) dập dềnh có bóng nước. Số đo theo tranh gốc 1600 x 1001.
 */
final class CanhKin extends View {

    private static final float RONG = 1600, CAO = 1001, MEP_NUOC = .6405f;
    private static final int[][] DEN = { { 1283, 586 }, { 1341, 595 }, { 1374, 594 }, { 1432, 593 }, { 1465, 583 } };

    private final Paint p = new Paint(Paint.FILTER_BITMAP_FLAG | Paint.ANTI_ALIAS_FLAG), sang = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Rect tu = new Rect();
    private final RectF toi = new RectF();
    private final Path canhHoa = new Path();
    private final float d;
    private final float[][] hoaRoi = new float[9][];
    private Bitmap nen, hoa, vat, den;
    private String canh = "day";
    private boolean thuyen, denDem;
    private long batDau, diLuc;
    private float k, dx, nutTren = Float.MAX_VALUE;
    private Shader quangDen, quangVat, bong, day;

    CanhKin(Context c) {
        super(c);
        d = getResources().getDisplayMetrics().density;
        sang.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.SCREEN));
        for (int i = 0; i < hoaRoi.length; i++) hoaRoi[i] = new float[] { (float) Math.random(), (float) Math.random(), .035f + (float) Math.random() * .03f, (4 + (float) Math.random() * 4) * d, i * 1.7f };
        canhHoa.moveTo(0, -1);
        canhHoa.cubicTo(1, -.6f, .7f, .7f, 0, 1);
        canhHoa.cubicTo(-.7f, .7f, -1, -.6f, 0, -1);
    }

    /** Người dùng tắt hiệu ứng chuyển động của máy thì cảnh đứng yên. */
    static boolean dong() {
        return ValueAnimator.areAnimatorsEnabled();
    }

    void dat(String canh, boolean thuyen) {
        this.canh = canh;
        this.thuyen = thuyen;
        denDem = "night".equals(canh) || "sunset".equals(canh);
        batDau = SystemClock.uptimeMillis();
        diLuc = 0;
        int id = getResources().getIdentifier("kin_" + (thuyen ? "thuyen_" : "hac_") + canh, "drawable", getContext().getPackageName());
        vat = BitmapFactory.decodeResource(getResources(), id, goc());
        den = denDem ? BitmapFactory.decodeResource(getResources(), "night".equals(canh) ? R.drawable.kin_den_night : R.drawable.kin_den_sunset, goc()) : null;
        nen = null;
        if (getWidth() > 0) dungNen(getWidth(), getHeight());
        invalidate();
    }

    /** Mép trên của hàng nút: hạc, thuyền đậu phía trên, không bị nút che. */
    void nutTu(float y) {
        nutTren = y;
    }

    /** Hạc cất cánh, thuyền trôi về nhà. */
    void di() {
        diLuc = SystemClock.uptimeMillis();
        invalidate();
    }

    void ve() {
        diLuc = 0;
        invalidate();
    }

    private static BitmapFactory.Options goc() {
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inScaled = false;
        return o;
    }

    private Bitmap tranh(String ten) {
        try (InputStream in = getContext().getAssets().open("public/ho/" + ten + ".webp")) {
            return BitmapFactory.decodeStream(in, null, goc());
        } catch (IOException e) {
            return null;
        }
    }

    @Override
    protected void onSizeChanged(int w, int h, int ow, int oh) {
        if (w > 0 && h > 0 && vat != null) dungNen(w, h);
    }

    private void dungNen(int w, int h) {
        k = Math.max(h / CAO, w / 1486f);
        dx = Math.min(0, w - 1486 * k);
        Bitmap goc = tranh(canh), troi = tranh("troi-" + canh), mat = tranh("hoa");
        nen = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(nen);
        if (goc == null) {
            c.drawBitmap(BitmapFactory.decodeResource(getResources(), Kho.tranh(canh), goc()), null, new RectF(dx, 0, dx + RONG * k, CAO * k), p);
            hoa = null;
        } else {
            c.drawBitmap(goc, null, new RectF(dx, 0, dx + RONG * k, CAO * k), p);
            hoa = null;
            if (troi != null && mat != null) {
                // cành đào tách khỏi nền để đung đưa được
                c.drawBitmap(troi, null, new RectF(dx + 992 * k, 0, dx + RONG * k, 440 * k), p);
                RectF o = new RectF(0, 0, Math.round(608 * k), Math.round(440 * k));
                hoa = Bitmap.createBitmap((int) o.width(), (int) o.height(), Bitmap.Config.ARGB_8888);
                Canvas ch = new Canvas(hoa);
                ch.drawBitmap(mat, null, o, p);
                Paint trong = new Paint(Paint.FILTER_BITMAP_FLAG);
                trong.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.SRC_IN));
                ch.drawBitmap(goc, new Rect(992, 0, 1600, 440), o, trong);
            }
        }
        // vùng trời sau chữ dịu xuống
        int m = "day".equals(canh) ? 0x8C0B3F86 : "rain".equals(canh) ? 0x700C2A44 : "night".equals(canh) ? 0x500A0F3A : "dawn".equals(canh) ? 0xA63B2A5E : 0xA03A1840;
        float r = w * .86f;
        Paint diu = new Paint();
        diu.setDither(true);
        diu.setShader(new RadialGradient(0, 0, r, new int[] { m, m, m & 0xFFFFFF }, new float[] { 0, .45f, 1 }, Shader.TileMode.CLAMP));
        c.save();
        c.translate(w * .26f, h * .395f);
        c.scale(1, .42f);
        c.drawRect(-w, -r, w * 2, r, diu);
        c.restore();
        quangDen = new RadialGradient(0, 0, 1, new int[] { 0xFFFFC27A, 0x99FF9D55, 0x00FF9D55 }, new float[] { 0, .3f, 1 }, Shader.TileMode.CLAMP);
        quangVat = new RadialGradient(0, 0, 1, 0xFFFFAB5C, 0x00FFAB5C, Shader.TileMode.CLAMP);
        bong = new RadialGradient(0, 0, 1, 0xFF06122C, 0x0006122C, Shader.TileMode.CLAMP);
        day = new LinearGradient(0, h * .68f, 0, h, "day".equals(canh) ? 0x0000234B : 0x000A0A23, "day".equals(canh) ? 0xB800234B : 0xA80A0A23, Shader.TileMode.CLAMP);
    }

    private static float kep(float v) {
        return Math.max(0, Math.min(1, v));
    }

    private void tron(Canvas c, Shader s, float x, float y, float rx, float ry, float a, Paint b) {
        b.setShader(s);
        b.setAlpha(Math.round(255 * kep(a)));
        c.save();
        c.translate(x, y);
        c.scale(rx, ry);
        c.drawCircle(0, 0, 1, b);
        c.restore();
        b.setShader(null);
        b.setAlpha(255);
    }

    @Override
    protected void onDraw(Canvas c) {
        if (nen == null) return;
        boolean dong = dong();
        long nay = SystemClock.uptimeMillis();
        float w = getWidth(), h = getHeight(), t = dong ? (nay - batDau) / 1000f : 0;
        p.setAlpha(255);
        c.drawBitmap(nen, 0, 0, p);
        if (dong) {
            int buoc = Math.round(3 * d), y0 = Math.round(h * MEP_NUOC);
            for (int y = y0 + buoc; y < h; y += buoc) {
                float g = (y - y0) / (h - y0), yd = y / d;
                float l = (float) (Math.sin(yd * .16 / (.35 + g) - t * 1.5) + Math.sin(yd * .07 + t * .9)) * (.35f + g * 2.1f) * d;
                tu.set(0, y, (int) w, (int) Math.min(h, y + buoc));
                toi.set(l, y, l + w, tu.bottom + .3f * d);
                c.drawBitmap(nen, tu, toi, p);
            }
        }
        if (den != null) veDen(c, dong ? t : 9);

        float n = Math.max(h * .665f, Math.min(h * .71f, nutTren - 16 * d)), x = w * .215f, y = n + (float) Math.sin(t * 1.25) * 2.2f * d, s = (thuyen ? 128 : 138) * d, q = (float) Math.sin(t * .9) * .025f, mo = 1, cao = 0;
        int o = 0;
        if (diLuc > 0) {
            float u = dong ? kep((nay - diLuc) / (thuyen ? 2600f : 1500f)) : 1, e = u < .5f ? 2 * u * u : 1 - (1 - u) * (1 - u) * 2;
            if (thuyen) {
                x += e * w * .33f;
                y -= e * h * .052f;
                s *= 1 - .46f * e;
                q += (float) Math.sin(u * Math.PI) * .05f;
            } else {
                x += e * w * .62f;
                cao = (float) Math.pow(u, 1.5) * h * .62f + (float) Math.sin(u * Math.PI) * 12 * d;
                s *= 1 - .5f * e;
                q = -.16f * (float) Math.sin(Math.min(1, u * 1.6) * Math.PI);
                float f = (u * 5.2f * 14) % 14;
                o = Math.round(f > 7 ? 14 - f : f);
                mo = 1 - Math.max(0, (u - .86f) / .14f);
            }
        }
        if (cao < h * .1f) tron(c, bong, x, y, s * .34f, s * .34f * .13f, .34f * (1 - cao / (h * .1f)), p);
        veBong(c, x, y, s, o, cao, t, h);
        if (denDem) tron(c, quangVat, x, y - cao - s * .2f, s * .75f, s * .75f, ("night".equals(canh) ? .36f : .2f) * mo, sang);
        if (hoa != null) {
            c.save();
            c.translate(dx + RONG * k, 45 * k);
            c.rotate((float) Math.toDegrees(Math.sin(t * .55) * .006));
            c.drawBitmap(hoa, -608 * k, -130 * k, p);
            c.restore();
        }
        veVat(c, x, y - cao, s, q, o, mo);
        if (cao < 6 * d) veGon(c, x, y, s, t);
        if (dong) veRoi(c, w, h, t);
        p.setShader(day);
        c.drawRect(0, h * .68f, w, h, p);
        p.setShader(null);
        // màn hình vừa sáng: hiện dần từ đen
        float den1 = dong ? 1 - kep((nay - batDau) / 1100f) : 0;
        if (den1 > 0) c.drawColor(Math.round(255 * den1 * den1) << 24);
        if (dong) postInvalidateOnAnimation();
    }

    private void veDen(Canvas c, float s) {
        for (int i = 0; i < DEN.length; i++) {
            float z = s - .85f - i * .2f, u = kep(z / .3f);
            if (u < 1) {
                p.setAlpha(Math.round(255 * (1 - u)));
                tu.set(0, i * 170, 380, i * 170 + 170);
                toi.set(dx + 1120 * k, 530 * k, dx + 1500 * k, 700 * k);
                c.drawBitmap(den, tu, toi, p);
                p.setAlpha(255);
            }
            float a = u * (.3f + .7f * (float) Math.exp(-Math.max(0, z) * 2.2)), r = (40 + 34 * (float) Math.exp(-Math.max(0, z) * 2)) * k;
            if (a > .01f) tron(c, quangDen, dx + DEN[i][0] * k, DEN[i][1] * k, r, r, a * .8f, sang);
        }
    }

    private int oVat() {
        return thuyen ? 384 : 192;
    }

    private float chan() {
        return thuyen ? .776f : .74f;
    }

    private void veVat(Canvas c, float x, float y, float s, float q, int o, float mo) {
        int v = oVat();
        c.save();
        c.translate(x, y);
        c.rotate((float) Math.toDegrees(q));
        tu.set(o * v, 0, o * v + v, v);
        toi.set(-s / 2, -s * chan(), s / 2, s * (1 - chan()));
        p.setAlpha(Math.round(255 * kep(mo)));
        c.drawBitmap(vat, tu, toi, p);
        p.setAlpha(255);
        c.restore();
    }

    /** Bóng nước: cắt từng dải, lệch theo sóng, nhạt dần. */
    private void veBong(Canvas c, float x, float y, float s, int o, float cao, float t, float h) {
        float xa = 1 - cao / (h * .16f);
        if (xa <= 0) return;
        int v = oVat(), dai = 26;
        float cg = s * chan() * .8f, cs = v * chan();
        for (int i = 0; i < dai; i++) {
            float u = i / (float) dai, l = (float) Math.sin(t * 2.1 + i * .75) * (1 + u * 4.5f) * d, tren = cs * (1 - u - 1f / dai), y1 = y - 2 * d + cao * .8f + u * cg;
            tu.set(o * v, Math.max(0, Math.round(tren)), o * v + v, Math.max(1, Math.round(tren + cs / dai)));
            toi.set(x - s / 2 + l, y1, x + s / 2 + l, y1 + cg / dai + .7f);
            p.setAlpha(Math.round(255 * .5f * xa * (float) Math.pow(1 - u, 1.25)));
            c.drawBitmap(vat, tu, toi, p);
        }
        p.setAlpha(255);
    }

    private void veGon(Canvas c, float x, float y, float s, float t) {
        p.setStyle(Paint.Style.STROKE);
        p.setStrokeWidth(d);
        p.setColor("night".equals(canh) ? 0xFFA9B6FF : 0xFFFFF3E2);
        for (int i = 0; i < 3; i++) {
            float u = (t * .22f + i / 3f) % 1, rx = s * (.22f + u * .36f), ry = s * (.022f + u * .045f);
            p.setAlpha(Math.round(255 * .28f * (1 - u) * Math.min(1, u * 6)));
            toi.set(x - rx, y - ry, x + rx, y + ry);
            c.drawArc(toi, 0, 180, false, p);
        }
        p.setStyle(Paint.Style.FILL);
        p.setColor(0xFF000000);
    }

    private void veRoi(Canvas c, float w, float h, float t) {
        if ("rain".equals(canh)) {
            p.setColor(0x33DFEAFF);
            p.setStrokeWidth(d);
            for (int i = 0; i < 55; i++) {
                float a = (i * .618f) % 1 * w * 1.1f, y = ((t * (.9f + (i % 5) * .1f) + i * .37f) % 1) * h * 1.1f - 20 * d;
                c.drawLine(a, y, a - 2.5f * d, y + 15 * d, p);
            }
        } else {
            for (float[] r : hoaRoi) {
                float u = (r[1] + t * r[2]) % 1;
                c.save();
                c.translate(w * (1.02f - .75f * r[0]) - u * 46 * d + (float) Math.sin(t * .8 + r[4]) * 13 * d, h * (.1f + u * .62f));
                c.rotate((float) Math.toDegrees(t * .6 + r[4]));
                c.scale(r[3], r[3] * (.45f + .4f * (float) Math.abs(Math.sin(t * 1.1 + r[4]))));
                p.setColor("night".equals(canh) ? 0xFFC777AD : 0xFFF7A6BD);
                p.setAlpha(Math.round(255 * .85f * kep(Math.min(u * 8, (1 - u) * 7))));
                c.drawPath(canhHoa, p);
                c.restore();
            }
        }
        p.setColor(0xFF000000);
    }
}
