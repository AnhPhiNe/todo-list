package vn.io.nhip.app;

import android.content.Context;
import android.content.SharedPreferences;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Bản chép nhỏ của dữ liệu Nhịp cho thông báo và widget, vì hai thứ đó chạy cả khi app đã tắt.
 * App web là nơi giữ dữ liệu thật: việc bấm ngoài app được ghi vào hàng đợi, app mở lên thì lấy về áp dụng.
 */
final class Kho {

    private static final String TEP = "nhip-may";
    private static final String LICH = "lich";
    private static final String HEN_LAI = "hen-lai";
    private static final String BANG = "bang";
    private static final String PHIEN = "phien";
    private static final String HANG_DOI = "hang-doi";
    private static final String KIN = "kin";

    private Kho() {}

    private static SharedPreferences p(Context c) {
        return c.getApplicationContext().getSharedPreferences(TEP, Context.MODE_PRIVATE);
    }

    private static JSONArray mang(Context c, String khoa) {
        try {
            return new JSONArray(p(c).getString(khoa, "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    private static JSONObject vat(Context c, String khoa) {
        try {
            String s = p(c).getString(khoa, null);
            return s == null ? null : new JSONObject(s);
        } catch (JSONException e) {
            return null;
        }
    }

    private static void ghi(Context c, String khoa, Object v) {
        SharedPreferences.Editor e = p(c).edit();
        if (v == null) e.remove(khoa);
        else e.putString(khoa, v.toString());
        // ghi xong hẳn: tiến trình của receiver có thể bị tắt ngay sau đó
        e.commit();
    }

    static synchronized JSONArray lich(Context c) {
        return mang(c, LICH);
    }

    static synchronized void ghiLich(Context c, JSONArray v) {
        ghi(c, LICH, v);
    }

    static synchronized JSONArray henLai(Context c) {
        return mang(c, HEN_LAI);
    }

    static synchronized void ghiHenLai(Context c, JSONArray v) {
        ghi(c, HEN_LAI, v);
    }

    static synchronized JSONObject phien(Context c) {
        return vat(c, PHIEN);
    }

    static synchronized void ghiPhien(Context c, JSONObject v) {
        ghi(c, PHIEN, v);
    }

    static synchronized JSONObject bang(Context c) {
        return vat(c, BANG);
    }

    static synchronized void ghiBang(Context c, JSONObject v) {
        ghi(c, BANG, v);
    }

    /** Nhắc kín màn hình: `het` là khi hết giờ tập trung, `an` là giấu tên việc lúc máy khóa. */
    static synchronized boolean kin(Context c, String muc) {
        JSONObject o = vat(c, KIN);
        return o != null && o.optBoolean(muc);
    }

    static synchronized void ghiKin(Context c, JSONObject v) {
        ghi(c, KIN, v);
    }

    static synchronized void themHangDoi(Context c, JSONObject viec) {
        JSONArray a = mang(c, HANG_DOI);
        a.put(viec);
        ghi(c, HANG_DOI, a);
    }

    static synchronized JSONArray layHangDoi(Context c) {
        JSONArray a = mang(c, HANG_DOI);
        if (a.length() > 0) ghi(c, HANG_DOI, null);
        return a;
    }

    static String homNay() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
    }

    static int phutTrongNgay() {
        Calendar k = Calendar.getInstance();
        return k.get(Calendar.HOUR_OF_DAY) * 60 + k.get(Calendar.MINUTE);
    }

    /** Việc và thói quen của hôm nay; null khi app chưa mở quá lâu nên bản chép không còn tới ngày này. */
    static JSONObject homNay(JSONObject bang) {
        JSONObject ngay = bang == null ? null : bang.optJSONObject("ngay");
        return ngay == null ? null : ngay.optJSONObject(homNay());
    }

    static JSONArray ds(JSONObject o, String khoa) {
        JSONArray a = o == null ? null : o.optJSONArray(khoa);
        return a == null ? new JSONArray() : a;
    }

    static int con(JSONArray ds) {
        int n = 0;
        for (int i = 0; i < ds.length(); i++) if (!ds.optJSONObject(i).optBoolean("xong")) n++;
        return n;
    }

    /** Đánh dấu ngay trong bản chép để widget đổi liền. Trả false khi không thấy mục đó. */
    static synchronized boolean danhDau(Context c, String loai, String id, String ngay, boolean xong) {
        JSONObject b = bang(c);
        JSONObject cacNgay = b == null ? null : b.optJSONObject("ngay");
        JSONArray a = ds(cacNgay == null ? null : cacNgay.optJSONObject(ngay), loai);
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            if (o == null || !id.equals(o.optString("id"))) continue;
            try {
                o.put("xong", xong);
                if ("quen".equals(loai)) noiChuoi(cacNgay, ngay, id, o.optInt("chuoi"), xong);
            } catch (JSONException e) {
                return false;
            }
            ghiBang(c, b);
            return true;
        }
        return false;
    }

    /** Đánh dấu ngoài app thì các ngày sau trong bản chép cũng phải thấy, kẻo hôm sau nhắc là đứt chuỗi. */
    private static void noiChuoi(JSONObject cacNgay, String ngay, String id, int chuoi, boolean xong) throws JSONException {
        for (int n = 1; n <= 6; n++) {
            JSONArray a = ds(cacNgay.optJSONObject(java.time.LocalDate.parse(ngay).plusDays(n).toString()), "quen");
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.optJSONObject(i);
                String t = o.optString("tuan");
                if (!id.equals(o.optString("id")) || t.length() != 6) continue;
                o.put("tuan", t.substring(0, 6 - n) + (xong ? "1" : "0") + t.substring(7 - n));
                if (n == 1) o.put("chuoi", xong ? chuoi + 1 : 0);
            }
        }
    }

    /** Mục (việc hay thói quen) của hôm nay theo id; null khi bản chép không có. */
    static JSONObject tim(Context c, String loai, String id) {
        JSONArray a = ds(homNay(bang(c)), loai);
        for (int i = 0; i < a.length(); i++) if (!id.isEmpty() && id.equals(a.optJSONObject(i).optString("id"))) return a.optJSONObject(i);
        return null;
    }

    /** Phiên vừa hết khi app đóng: cộng vào số phút hôm nay cho widget. */
    static synchronized void ghiPhut(Context c, int phut) {
        JSONObject b = bang(c), nay = homNay(b);
        if (nay == null) return;
        try {
            nay.put("phut", phut);
        } catch (JSONException e) {
            return;
        }
        ghiBang(c, b);
    }

    /** Cảnh theo giờ, khớp canhTheoGio trong src/lib/canh.ts; người dùng chọn cảnh cố định thì theo cảnh đó. */
    static String canh(Context c) {
        JSONObject b = bang(c);
        String chon = b == null ? "auto" : b.optString("canh", "auto");
        for (String s : new String[] { "dawn", "day", "sunset", "rain", "night" }) if (s.equals(chon)) return s;
        int h = phutTrongNgay() / 60;
        if (h >= 5 && h < 8) return "dawn";
        if (h >= 8 && h < 16) return "day";
        if (h >= 16 && h < 19) return "sunset";
        return "night";
    }

    static int vit(String canh) {
        return "dawn".equals(canh) ? R.drawable.vit_dawn : "day".equals(canh) ? R.drawable.vit_day : "sunset".equals(canh) ? R.drawable.vit_sunset : "rain".equals(canh) ? R.drawable.vit_rain : R.drawable.vit_night;
    }

    static int tranh(String canh) {
        boolean dawn = "dawn".equals(canh), day = "day".equals(canh), sunset = "sunset".equals(canh), rain = "rain".equals(canh);
        return dawn ? R.drawable.canh_dawn : day ? R.drawable.canh_day : sunset ? R.drawable.canh_sunset : rain ? R.drawable.canh_rain : R.drawable.canh_night;
    }

    private static final int[] HUY = { R.drawable.hang_0, R.drawable.hang_1, R.drawable.hang_2, R.drawable.hang_3, R.drawable.hang_4, R.drawable.hang_5, R.drawable.hang_6, R.drawable.hang_7 };
    private static final int[] THE = { R.drawable.the_0, R.drawable.the_1, R.drawable.the_2, R.drawable.the_3, R.drawable.the_4, R.drawable.the_5, R.drawable.the_6, R.drawable.the_7 };

    static int huy(int b) {
        return HUY[Math.max(0, Math.min(HUY.length - 1, b))];
    }

    /** Huy hiệu nền trong, cho widget Tập trung. */
    static int the(int b) {
        return THE[Math.max(0, Math.min(THE.length - 1, b))];
    }

    static String gio(int phut) {
        return String.format(Locale.US, "%02d:%02d", phut / 60, phut % 60);
    }

    static String gioLuc(long ms) {
        return new SimpleDateFormat("HH:mm", Locale.US).format(new Date(ms));
    }
}
