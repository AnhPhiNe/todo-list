package vn.io.nhip.app;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Những việc người dùng làm được ngoài app: đánh dấu xong, nhắc lại sau, chỉnh đồng hồ tập trung. */
final class Viec {

    static final String XONG = "vn.io.nhip.app.XONG";
    static final String NHAC_SAU = "vn.io.nhip.app.NHAC_SAU";
    static final String PHIEN = "vn.io.nhip.app.PHIEN";
    static final int NHAC_SAU_PHUT = 10;

    private Viec() {}

    /** Mở app tới đúng trang. Địa chỉ riêng này chỉ đi bằng intent chỉ đích danh, app khác không mở được. */
    static Intent moTrang(Context c, String duong) {
        return new Intent(Intent.ACTION_VIEW, Uri.parse(c.getString(R.string.custom_url_scheme) + "://mo" + duong), c, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
    }

    static PendingIntent moApp(Context c, String duong) {
        return PendingIntent.getActivity(c, duong.hashCode(), moTrang(c, duong), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static PendingIntent bam(Context c, String action, JSONObject tin) {
        String s = tin.toString();
        Intent i = new Intent(action, Uri.parse("nhip:" + action + "/" + Integer.toHexString(s.hashCode())), c, NhipReceiver.class).putExtra("tin", s);
        return PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void xepHang(Context c, JSONObject viec) {
        try {
            viec.put("luc", System.currentTimeMillis());
            JSONObject b = Kho.bang(c);
            if (!viec.has("kho") && b != null) viec.put("kho", b.optString("kho"));
        } catch (JSONException e) {
            return;
        }
        Kho.themHangDoi(c, viec);
        NhipPlugin.baoCoViec();
    }

    /** `loai` là "viec" hoặc "quen". */
    static void danhDau(Context c, String loai, String id, String ngay, boolean xong) {
        if (id.isEmpty()) return;
        try {
            xepHang(c, new JSONObject().put("loai", loai).put("id", id).put("ngay", ngay).put("xong", xong));
        } catch (JSONException e) {
            return;
        }
        boolean coTrongBang = Kho.danhDau(c, loai, id, ngay, xong);
        if (xong) boNhac(c, loai, id, ngay);
        Widget.veLai(c);
        if (xong && coTrongBang && "viec".equals(loai) && ngay.equals(Kho.homNay())) {
            JSONObject nay = Kho.homNay(Kho.bang(c));
            JSONArray ds = Kho.ds(nay, "viec");
            if (Kho.con(ds) == 0) ThongBao.xongHet(c, ds.length());
        }
    }

    /** Việc đã xong thì các lần nhắc còn lại của nó cũng thôi. */
    private static void boNhac(Context c, String loai, String id, String ngay) {
        String khoa = "viec".equals(loai) ? "taskId" : "habitId";
        JSONArray lich = Kho.lich(c), lai = Kho.henLai(c), lichMoi = new JSONArray(), laiMoi = new JSONArray();
        for (int i = 0; i < lich.length(); i++) if (!trung(lich.optJSONObject(i), khoa, id, ngay)) lichMoi.put(lich.optJSONObject(i));
        for (int i = 0; i < lai.length(); i++) if (!trung(lai.optJSONObject(i), khoa, id, ngay)) laiMoi.put(lai.optJSONObject(i));
        Kho.ghiLich(c, lichMoi);
        Kho.ghiHenLai(c, laiMoi);
        LichNhac.datBaoThuc(c);
    }

    private static boolean trung(JSONObject t, String khoa, String id, String ngay) {
        return t == null || (id.equals(t.optString(khoa)) && ngay.equals(t.optString("ngay")));
    }

    static void nhacSau(Context c, JSONObject tin, int phut) {
        try {
            JSONObject t = new JSONObject(tin.toString());
            t.put("luc", System.currentTimeMillis() + phut * 60_000L);
            t.put("phu", "Nhắc lại");
            t.put("nhacLai", true);
            LichNhac.henLai(c, t);
        } catch (JSONException e) {
            /* tin hỏng thì thôi */
        }
    }

    /** `viec`: tam-dung, tiep, them, ket-thuc. Đồng hồ trên thông báo đổi ngay, app áp dụng lại đúng thời điểm bấm. */
    static void phien(Context c, String viec) {
        JSONObject p = Kho.phien(c);
        if (p == null) return;
        long now = System.currentTimeMillis();
        try {
            xepHang(c, new JSONObject().put("loai", "phien").put("viec", viec).put("kho", p.optString("kho")).put("khoa", p.optString("khoa")).put("end", p.optLong("end")));
            long con = p.has("left") ? p.optLong("left") : Math.max(0, (p.optLong("end") - now + 999) / 1000);
            switch (viec) {
                case "tam-dung":
                    p.put("left", con);
                    break;
                case "tiep":
                    p.remove("left");
                    p.put("end", now + con * 1000);
                    break;
                case "them":
                    p.put("total", p.optLong("total") + 300);
                    if (p.has("left")) p.put("left", con + 300);
                    else p.put("end", p.optLong("end") + 300_000L);
                    p.put("them", p.optLong("total") + 300 <= 300 * 60);
                    break;
                default:
                    p = null;
            }
        } catch (JSONException e) {
            return;
        }
        Phien.dat(c, p);
    }
}
