package vn.io.nhip.app;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.ColorMatrix;
import android.graphics.ColorMatrixColorFilter;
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

    /** Ô gọn: cảnh chỉ là nền mờ, hé dần về bên phải. {@code tien} từ 0 tới 1 thì vẽ thanh việc đã xong dưới tiêu đề, số âm thì thôi. */
    static Bitmap nenMo(Context c, int w, int h, float nuoc, float mo, float phai, float tien) {
        TranhHo t = new TranhHo(c, w, h);
        t.canhPhang(nuoc, mo + 0.12f, mo, phai);
        if (tien >= 0) t.thanh(17, 48, t.w - 17 - 74, 3, tien);
        return t.anh;
    }

    /**
     * Hôm nay: cảnh phủ kín ô, {@code mo} là mép trên của danh sách (bằng chiều cao ô khi không còn việc), nên càng ít việc cảnh càng cao.
     * Thuyền (tối là hạc) đi dần về nhà thủy tạ theo {@code phan} việc đã xong, 0 tới 1.
     */
    static Bitmap homNay(Context c, int w, int h, int mo, float phan) {
        TranhHo t = new TranhHo(c, w, h);
        boolean con = mo < t.h, cao = mo > 130;
        float nuoc = con ? Math.max(50, mo - (cao ? 42 : 32)) : t.h * 0.6f, rongTranh = t.canhKin(nuoc, con ? mo : t.h + 60, 1);
        if (t.w < 250) return t.anh;
        float co = Math.min(Math.min(104, nuoc * 0.86f), Math.max(56, rongTranh * 0.205f));
        // cảnh thấp thì thuyền nhường chỗ cho tiêu đề ở bên trái
        float x = t.w * (con && !cao ? 0.40f + 0.12f * phan : 0.06f + 0.36f * phan), day = nuoc + co * 0.20f + (cao || !con ? 18 : 13);
        t.troi(phan, x, day, co);
        return t.anh;
    }

    static Bitmap tiepTheo(Context c, int w, int h) {
        TranhHo t = new TranhHo(c, w, h);
        float nuoc = t.h * 0.55f;
        t.canhKin(nuoc, t.h + 40, 1);
        // bên trái tối dần cho chữ và nút
        Paint lop = new Paint();
        int trong = t.nen & 0x00FFFFFF;
        lop.setShader(new LinearGradient(0, 0, t.w, 0, new int[] { 0xD1000000 | trong, 0x80000000 | trong, trong }, new float[] { 0, 0.46f, 0.72f }, Shader.TileMode.CLAMP));
        t.ve.drawRect(0, 0, t.w, t.h, lop);
        float co = Math.max(54, Math.min(88, t.h * 0.5f));
        if (t.w >= 270) t.vat(1, t.w * 0.59f, t.h * 0.6f + 24 - co, co);
        return t.anh;
    }

    /** Mỗi thói quen là một con hạc, đã làm thì sáng lên; nhiều hơn năm thì vẽ năm con, sáng theo tỉ lệ. */
    static Bitmap thoiQuen(Context c, int w, int h, int mo, int xong, int tong) {
        TranhHo t = new TranhHo(c, w, h);
        t.canhKin(Math.max(40, mo - 8), mo, 0.9f);
        if (tong == 0 || mo < 58) return t.anh;
        int k = Math.min(5, tong), sang = Math.round((float) xong / tong * k);
        // đã làm ít nhất một, hay còn sót một, thì hình không được nói khác đi
        if (xong > 0) sang = Math.max(1, sang);
        if (xong < tong) sang = Math.min(k - 1, sang);
        // ít thói quen thì hạc to lên và đứng giữa, nhiều thì xếp sát hàng
        float cho = (t.w - 28f) / k, co = Math.max(25, Math.min(54, Math.min(cho * 0.9f, (mo - 34) * 0.55f))), buoc = Math.min(cho, co * 1.2f), dau = (t.w - k * buoc) / 2;
        Bitmap hac = BitmapFactory.decodeResource(c.getResources(), R.drawable.vat_den);
        Paint mo2 = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        ColorMatrix xam = new ColorMatrix();
        xam.setSaturation(0);
        xam.postConcat(new ColorMatrix(new float[] { 1.5f, 0, 0, 0, 0, 0, 1.5f, 0, 0, 0, 0, 0, 1.5f, 0, 0, 0, 0, 0, 0.5f, 0 }));
        mo2.setColorFilter(new ColorMatrixColorFilter(xam));
        for (int i = 0; i < k; i++) {
            float x = dau + i * buoc + (buoc - co) / 2, y = mo - co - 3 + (k > 1 && i % 2 == 1 ? 4 : -1);
            if (i < sang) t.quang(x + co / 2, y + co * 0.6f, co * 0.72f, co * 0.72f, 0x80FFB45C);
            t.ve.drawBitmap(hac, null, new RectF(x, y, x + co, y + co), i < sang ? t.son : mo2);
        }
        return t.anh;
    }

    static Bitmap tapTrung(Context c, int w, int h) {
        TranhHo t = new TranhHo(c, w, h);
        t.canhKin(t.h * 0.46f, t.h * 0.52f, 0.95f);
        // quầng tối sau huy hiệu cho nổi trên trời sáng
        if (t.h >= 135) t.quang(t.w / 2f, 39, 55, 35, 0x8C000000 | (t.nen & 0x00FFFFFF));
        return t.anh;
    }

    /** Bề ngang thẻ trong thông báo; khung thông báo tự co giãn ảnh cho vừa. */
    private static final int THE = 300;

    static Bitmap theViec(Context c, String gio, String ten, String sau) {
        TranhHo t = new TranhHo(c, THE, 100);
        t.canhPhang(62, 0.88f, 0.62f, 0.05f);
        // tên dài thì bỏ thuyền, nhường chỗ cho chữ
        boolean dai = t.but(23, true, TRANG).measureText(ten) > 172;
        if (!dai) t.vat(1, 180, 25, 62);
        Paint lop = new Paint();
        lop.setShader(new LinearGradient(0, 54, 0, 100, 0, 0xAA000000, Shader.TileMode.CLAMP));
        t.ve.drawRect(0, 54, THE, 100, lop);
        t.viet(gio, 14, false, MO, 14, 25, 200);
        t.viet(ten, 23, true, TRANG, 14, 50, dai ? THE - 28 : 172);
        t.viet(sau, 13.5f, false, TRANG, 14, 88, THE - 28);
        return t.bo(16);
    }

    /** {@code tuan} là sáu ngày trước, 1 là đã làm; ô thứ bảy là hôm nay, còn trống để người dùng muốn lấp. */
    static Bitmap theQuen(Context c, String ten, int chuoi, String tuan) {
        TranhHo t = new TranhHo(c, THE, 96);
        t.canhPhang(60, 0.88f, 0.72f, 0.5f);
        String lien = chuoi > 0 ? chuoi + " ngày liền" : "";
        float rongLien = lien.isEmpty() ? 0 : t.but(14, false, MO).measureText(lien);
        if (!lien.isEmpty()) t.viet(lien, 14, false, MO, THE - 14 - rongLien, 30, rongLien + 2);
        t.viet(ten, 22, true, TRANG, 14, 31, THE - 38 - rongLien);
        String[] thu = { "CN", "T2", "T3", "T4", "T5", "T6", "T7" };
        java.util.Calendar k = java.util.Calendar.getInstance();
        int nay = k.get(java.util.Calendar.DAY_OF_WEEK) - 1;
        Paint net = new Paint(Paint.ANTI_ALIAS_FLAG);
        net.setStrokeCap(Paint.Cap.ROUND);
        for (int i = 0; i < 7; i++) {
            float x = 29 + i * (THE - 58) / 6f, y = 56;
            boolean homNay = i == 6, lam = !homNay && i < tuan.length() && tuan.charAt(i) == '1';
            net.setStyle(lam ? Paint.Style.FILL : Paint.Style.STROKE);
            net.setStrokeWidth(homNay ? 2 : 1.4f);
            net.setColor(lam || homNay ? MO : 0x80FFFFFF);
            t.ve.drawCircle(x, y, lam ? 10 : 9.4f, net);
            if (lam) {
                net.setStyle(Paint.Style.STROKE);
                net.setStrokeWidth(2);
                net.setColor(0xFF1C2350);
                t.ve.drawLine(x - 4.3f, y + 0.4f, x - 1.3f, y + 3.4f, net);
                t.ve.drawLine(x - 1.3f, y + 3.4f, x + 4.4f, y - 2.8f, net);
            }
            String s = homNay ? "Nay" : thu[(nay + 1 + i) % 7];
            float r = t.but(12.5f, false, TRANG).measureText(s);
            t.viet(s, 12.5f, false, homNay ? MO : TRANG, x - r / 2, 84, 40);
        }
        return t.bo(16);
    }

    /** Buổi sáng: {@code dong} là các cặp giờ, tên; {@code them} là câu cuối, có thể trống. */
    static Bitmap theSang(Context c, String tieu, java.util.List<String[]> dong, String them) {
        TranhHo t = new TranhHo(c, THE, 48 + dong.size() * 23 + (them.isEmpty() ? 0 : 20));
        t.canhPhang(t.h * 0.58f, 0.92f, 0.76f, 0.12f);
        t.viet(tieu, 23, true, TRANG, 14, 31, THE - 28);
        float y = 56;
        for (String[] o : dong) {
            t.viet(o[0], 14, false, MO, 14, y, 44);
            t.viet(o[1], 14, false, TRANG, o[0].isEmpty() ? 14 : 64, y, THE - (o[0].isEmpty() ? 28 : 78));
            y += 23;
        }
        if (!them.isEmpty()) t.viet(them, 13.5f, false, TRANG, 14, y, THE - 28);
        return t.bo(16);
    }

    static Bitmap thePhien(Context c, String tieu, int da, int muc) {
        TranhHo t = new TranhHo(c, THE, 90);
        t.canhPhang(58, 0.88f, 0.66f, 0.38f);
        float phan = Math.max(0, Math.min(1, da / (float) Math.max(1, muc)));
        String so = da + "/" + muc, don = " phút";
        float rSo = t.but(14, false, MO).measureText(so), rDon = t.but(14, false, TRANG).measureText(don);
        t.viet(so, 14, false, MO, THE - 14 - rDon - rSo, 30, rSo + 2);
        t.viet(don, 14, false, TRANG, THE - 14 - rDon, 30, rDon + 2);
        t.viet(tieu, 23, true, TRANG, 14, 31, THE - 38 - rSo - rDon);
        t.thanh(14, 72, THE - 28, 5, phan);
        float co = 46;
        t.vat(1, Math.max(8, Math.min(THE - 8 - co, 14 + (THE - 28) * phan - co / 2)), 77 - co, co);
        return t.bo(16);
    }

    /** Thông báo xong hết việc: vịt cười giữa hồ. {@code phut} là số phút tập trung hôm nay, ít quá thì không kể. */
    static Bitmap theVui(Context c, String tieu, int soViec, int phut) {
        TranhHo t = new TranhHo(c, THE, 136);
        t.canhVui(75, 333, 93, 73);
        t.viet(tieu, 25, true, TRANG, 15, 36, 190);
        float x = t.noi(soViec + " việc", MO, 15, 57);
        if (phut >= 10) t.noi(phut + " phút", MO, t.noi(", tập trung ", TRANG, x, 57), 57);
        else t.noi(" đã xong", TRANG, x, 57);
        return t.bo(16);
    }

    /** Widget Hôm nay khi đã xong hết. */
    static Bitmap xongHet(Context c, int w, int h) {
        TranhHo t = new TranhHo(c, w, h);
        t.canhVui(t.h * 0.567f, t.w * 1.107f, t.w * 0.262f, Math.min(t.h * 0.54f, t.w * 0.36f));
        return t.anh;
    }

    /** Ô nhỏ cạnh thông báo lúc chưa mở: một con số có nghĩa, như 45 phút hay 12 ngày. */
    static Bitmap oSo(Context c, int so, String don) {
        TranhHo t = new TranhHo(c, 96, 96);
        t.canhPhang(62, 0.6f, 0.62f, 0.62f);
        String s = String.valueOf(so);
        float co = s.length() > 2 ? 40 : 48;
        t.viet(s, co, true, TRANG, 48 - t.but(co, true, TRANG).measureText(s) / 2, 53, 96);
        t.viet(don, 24, false, MO, 48 - t.but(24, false, MO).measureText(don) / 2, 81, 96);
        return t.bo(28);
    }

    /** Vòng phần trăm mục tiêu hôm nay, nền trong. */
    static Bitmap vong(Context c, float phan) {
        boolean toi = (c.getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK) == android.content.res.Configuration.UI_MODE_NIGHT_YES;
        Bitmap b = Bitmap.createBitmap(144, 144, Bitmap.Config.ARGB_8888);
        Canvas v = new Canvas(b);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setStyle(Paint.Style.STROKE);
        p.setStrokeWidth(15);
        p.setColor(toi ? 0x2EFFFFFF : 0x241C2350);
        v.drawCircle(72, 72, 60, p);
        p.setColor(0xFFF0994A);
        p.setStrokeCap(Paint.Cap.ROUND);
        phan = Math.max(0, Math.min(1, phan));
        if (phan > 0) v.drawArc(new RectF(12, 12, 132, 132), -90, 360 * phan, false, p);
        TextPaint chu = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        chu.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        chu.setTextSize(38);
        chu.setColor(toi ? 0xFFFFFFFF : 0xFF1C2350);
        chu.setTextAlign(Paint.Align.CENTER);
        v.drawText(Math.round(phan * 100) + "%", 72, 85, chu);
        return b;
    }

    /** Dải tranh thấp trong thông báo phiên đang chạy: đèn (ban ngày là thuyền) trôi từ trái về căn nhà theo phần giờ đã qua. */
    static Bitmap dai(Context c, float phan) {
        TranhHo t = new TranhHo(c, 352, 64);
        Bitmap nen = BitmapFactory.decodeResource(c.getResources(), Kho.tranh(t.canh));
        t.ve.drawBitmap(nen, null, new RectF(0, -96, t.w, -96 + t.w * TI_LE), t.son);
        float co = 34, x = t.w * (0.08f + 0.66f * Math.max(0, Math.min(1, phan))), day = 57;
        t.vet(10, x, 51, 2.4f, 0xF2FFE2B0);
        t.vet(10 + (x - 10) * 0.35f, x - 4, 55, 1.5f, 0x99FFE2B0);
        boolean den = "night".equals(t.canh) || "sunset".equals(t.canh);
        t.quang(x, day - 16, 45, 28, den ? 0x99FFCF86 : 0x40FFFFFF);
        t.ve.drawBitmap(BitmapFactory.decodeResource(c.getResources(), ThongBao.vatId(t.canh)), null, new RectF(x - co / 2, day - co, x + co / 2, day), t.son);
        return t.bo(14);
    }

    /** Vệt sáng trên mặt nước, mờ ở đuôi, rõ dần tới vật đang trôi. */
    private void vet(float tu, float den, float y, float day, int mau) {
        if (den <= tu) return;
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setShader(new LinearGradient(tu, 0, den, 0, mau & 0x00FFFFFF, mau, Shader.TileMode.CLAMP));
        ve.drawRoundRect(new RectF(tu, y, den, y + day), day / 2, day / 2, p);
    }

    private static final int TRANG = 0xFFFFFFFF, MO = 0xFFFFD2A1;

    private TextPaint but(float co, boolean lon, int mau) {
        TextPaint p = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        p.setTypeface(lon ? ResourcesCompat.getFont(c, R.font.newsreader) : Typeface.create("sans-serif-medium", Typeface.NORMAL));
        p.setTextSize(co);
        p.setColor(mau);
        p.setShadowLayer(3, 0, 1, 0x99000000);
        return p;
    }

    /** Một dòng chữ, {@code y} là chân chữ; dài quá {@code rong} thì cắt bằng ba chấm. */
    private void viet(String s, float co, boolean lon, int mau, float x, float y, float rong) {
        TextPaint p = but(co, lon, mau);
        ve.drawText(TextUtils.ellipsize(s, p, rong, TextUtils.TruncateAt.END).toString(), x, y, p);
    }

    private void thanh(float x, float y, float dai, float day, float phan) {
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setColor(0x4DFFFFFF);
        ve.drawRoundRect(new RectF(x, y, x + dai, y + day), day / 2, day / 2, p);
        p.setColor(MO);
        if (phan > 0) ve.drawRoundRect(new RectF(x, y, x + Math.max(day, dai * Math.min(1, phan)), y + day), day / 2, day / 2, p);
    }

    private Bitmap bo(float r) {
        Bitmap o = Bitmap.createBitmap(anh.getWidth(), anh.getHeight(), Bitmap.Config.ARGB_8888);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setShader(new BitmapShader(anh, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP));
        float k = r * o.getHeight() / h;
        new Canvas(o).drawRoundRect(new RectF(0, 0, o.getWidth(), o.getHeight()), k, k, p);
        return o;
    }

    /** Cảnh kín ô, phủ màu nền theo chiều ngang: đậm bên trái cho chữ, nhạt bên phải cho nhà thủy tạ. Ba số là độ phủ trái, giữa, phải. */
    private void canhPhang(float nuoc, float trai, float giua, float phai) {
        float r = Math.max(w * 1.05f, Math.max(nuoc / (TI_LE * CHAN_NUOC), (h - nuoc) / (TI_LE * (1 - CHAN_NUOC)))), y = nuoc - r * TI_LE * CHAN_NUOC;
        ve.drawBitmap(BitmapFactory.decodeResource(c.getResources(), Kho.tranh(canh)), null, new RectF(w - r, y, w, y + r * TI_LE), son);
        int trong = nen & 0x00FFFFFF;
        Paint lop = new Paint();
        lop.setShader(new LinearGradient(0, 0, w, 0, new int[] { phu(trai) | trong, phu(giua) | trong, phu(phai) | trong }, new float[] { 0, 0.52f, 1 }, Shader.TileMode.CLAMP));
        ve.drawRect(0, 0, w, h, lop);
    }

    /** Viết tiếp trên cùng một dòng, trả về chỗ chữ kế tiếp bắt đầu. */
    private float noi(String s, int mau, float x, float y) {
        TextPaint p = but(14, false, mau);
        ve.drawText(s, x, y, p);
        return x + p.measureText(s);
    }

    /** Cảnh sáng rõ, chỉ tối nhẹ ở góc có chữ, vịt cười bơi giữa hồ. */
    private void canhVui(float nuoc, float r, float x, float co) {
        r = Math.max(r, Math.max(nuoc / (TI_LE * CHAN_NUOC), (h - nuoc) / (TI_LE * (1 - CHAN_NUOC))));
        float y = nuoc - r * TI_LE * CHAN_NUOC;
        ve.drawBitmap(BitmapFactory.decodeResource(c.getResources(), Kho.tranh(canh)), null, new RectF(w - r, y, w, y + r * TI_LE), son);
        quang(w * 0.14f, h * 0.2f, w * 0.62f, h * 0.78f, phu(0.62f) | (nen & 0x00FFFFFF));
        float tren = nuoc - co * 0.23f;
        quang(x + co * 0.48f, tren + co * 0.75f, co * 0.36f, co * 0.05f, phu(0.6f) | (nen & 0x00FFFFFF));
        ve.drawBitmap(BitmapFactory.decodeResource(c.getResources(), Kho.vit(canh)), null, new RectF(x, tren, x + co, tren + co), son);
        gon(x, x + co * 0.78f, tren + co * 0.752f, 0xDDFFFFFF);
        gon(x + co * 0.1f, x + co * 0.66f, tren + co * 0.79f, 0x88FFFFFF);
    }

    /** Gợn nước mảnh, hai đầu mờ dần. */
    private void gon(float tu, float den, float y, int mau) {
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setShader(new LinearGradient(tu, 0, den, 0, new int[] { 0x00FFFFFF, mau, 0x00FFFFFF }, null, Shader.TileMode.CLAMP));
        ve.drawRect(tu, y, den, y + 1.6f, p);
    }

    private static int phu(float a) {
        return Math.round(Math.max(0, Math.min(1, a)) * 255) << 24;
    }

    /**
     * Cảnh phủ kín ô với đường chân nước ở {@code nuoc}: phóng tranh vừa đủ để không hở trên dưới. Từ {@code mo} trở xuống tối dần cho chữ.
     * {@code lech} 1 là bám mép phải (có nhà thủy tạ). Trả về bề rộng tranh đã phóng.
     */
    private float canhKin(float nuoc, float mo, float lech) {
        float duoi = h - nuoc, r = Math.max(w * 1.02f, nuoc / (TI_LE * CHAN_NUOC));
        // phần dưới danh sách đã tan vào màu nền; chỉ phóng thêm khi còn nhìn thấy đáy tranh
        if (mo >= h) r = Math.max(r, duoi / (TI_LE * (1 - CHAN_NUOC)));
        float x = (w - r) * lech, y = nuoc - r * TI_LE * CHAN_NUOC;
        Bitmap b = BitmapFactory.decodeResource(c.getResources(), Kho.tranh(canh));
        ve.drawBitmap(b, null, new RectF(x, y, x + r, y + r * TI_LE), son);
        int trong = nen & 0x00FFFFFF;
        Paint lop = new Paint();
        lop.setShader(new LinearGradient(0, 0, 0, 84, new int[] { 0x80000000 | trong, 0x1F000000 | trong, trong }, new float[] { 0, 0.69f, 1 }, Shader.TileMode.CLAMP));
        ve.drawRect(0, 0, w, 84, lop);
        if (mo < h) {
            lop.setShader(new LinearGradient(0, mo - 34, 0, mo + 56, new int[] { trong, 0xCC000000 | trong, 0xF5000000 | trong }, new float[] { 0, 0.44f, 1 }, Shader.TileMode.CLAMP));
            ve.drawRect(0, mo - 34, w, h, lop);
        }
        return r;
    }

    /** Vật trôi kèm vệt nước sau lưng, dài theo đoạn đã đi. */
    private void troi(float phan, float x, float day, float co) {
        int mau = "night".equals(canh) || "sunset".equals(canh) ? 0xF2FFD696 : 0xF2FFFFFF;
        float y = day - co * 0.15f - 2, toi = x + co * 0.3f;
        vet(8, toi, y, 2.4f, mau);
        vet(24, toi, y + 5, 1.6f, 0x99000000 | (mau & 0x00FFFFFF));
        vat(phan, x, day - co, co);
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
