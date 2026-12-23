package vn.io.nhip.app;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import com.getcapacitor.Bridge;
import com.getcapacitor.JSObject;
import com.getcapacitor.plugin.WebView;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * App tự lấy giao diện mới từ nhip.io.vn sau mỗi lần deploy: tải ngầm, dùng từ lần mở sau, không lên được thì quay về bản trước.
 * Phần Android (widget, thông báo) không đổi được kiểu này, phải cài APK mới; khi đó chỉ báo cho người dùng.
 */
final class CapNhat {

    private static final String GOC = "https://nhip.io.vn/";
    private static final String TEP = "nhip-ban";
    /** Bản mới mở lên quá lâu mà chưa thấy chạy thì coi như hỏng. */
    private static final long DOI_MS = 25_000;
    private static final ExecutorService VIEC = Executors.newSingleThreadExecutor();
    private static final Handler MAY = new Handler(Looper.getMainLooper());

    private CapNhat() {}

    private static SharedPreferences p(Context c) {
        return c.getApplicationContext().getSharedPreferences(TEP, Context.MODE_PRIVATE);
    }

    private static JSONObject st(Context c) {
        try {
            return new JSONObject(p(c).getString("st", "{}"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    private static File goc(Context c) {
        return new File(c.getNoBackupFilesDir(), "giao-dien");
    }

    private static File thuMuc(Context c, String id) {
        return new File(goc(c), id);
    }

    /** Ghi trạng thái cùng nơi Capacitor đọc thư mục giao diện lúc mở. */
    private static void ghi(Context c, JSONObject st) {
        String dang = st.optString("dang");
        p(c).edit().putString("st", st.toString()).commit();
        c.getSharedPreferences(WebView.WEBVIEW_PREFS_NAME, Activity.MODE_PRIVATE).edit()
            .putString(WebView.CAP_SERVER_PATH, dang.isEmpty() ? "" : thuMuc(c, dang).getAbsolutePath()).commit();
    }

    /** Gọi trước khi Capacitor mở trang. */
    static synchronized void moApp(Context c) {
        try {
            ghi(c, BanMoi.moApp(st(c), BuildConfig.VERSION_CODE, (id) -> new File(thuMuc(c, id), "index.html").isFile()));
        } catch (JSONException e) {
            ghi(c, new JSONObject());
        }
    }

    /** Bản mới đang chạy thử: canh tới khi trang báo ổn, không thì quay về ngay trong lần mở này. */
    static void canh(Context c, Bridge b) {
        MAY.removeCallbacksAndMessages(null);
        if (st(c).optInt("thu") > 0) MAY.postDelayed(() -> xet(c, b), DOI_MS);
    }

    private static synchronized void xet(Context c, Bridge b) {
        JSONObject st = st(c);
        if (st.optInt("thu") == 0) return;
        if (!MainActivity.dangMo) {
            canh(c, b);
            return;
        }
        try {
            ghi(c, BanMoi.lui(st));
            moTrang(c, b);
        } catch (JSONException e) {
            Log.w("Nhip", "Không quay về được bản trước", e);
        }
    }

    private static void moTrang(Context c, Bridge b) {
        String dang = st(c).optString("dang");
        if (dang.isEmpty()) b.setServerAssetPath(Bridge.DEFAULT_WEB_ASSET_DIR);
        else b.setServerBasePath(thuMuc(c, dang).getAbsolutePath());
    }

    /** Trang đã lên bình thường. Trả về true nếu đây là lần đầu của một bản mới. */
    static synchronized boolean on(Context c) {
        JSONObject st = st(c);
        boolean vuaDoi = st.optInt("thu") > 0;
        try {
            if (vuaDoi) ghi(c, st.put("thu", 0).put("truoc", ""));
        } catch (JSONException e) {
            return false;
        }
        MAY.removeCallbacksAndMessages(null);
        VIEC.execute(() -> don(c));
        return vuaDoi;
    }

    private static synchronized void don(Context c) {
        JSONObject st = st(c);
        File[] ds = goc(c).listFiles();
        if (ds == null) return;
        for (File f : ds) {
            String t = f.getName();
            if (!t.equals(st.optString("dang")) && !t.equals(st.optString("cho")) && !t.equals(st.optString("truoc"))) xoa(f);
        }
    }

    private static void xoa(File f) {
        File[] con = f.listFiles();
        if (con != null) for (File x : con) xoa(x);
        if (!f.delete()) Log.w("Nhip", "Chưa xóa được " + f);
    }

    private static InputStream tepNay(Context c, String dang, String ten) throws IOException {
        return dang.isEmpty() ? c.getAssets().open(Bridge.DEFAULT_WEB_ASSET_DIR + "/" + ten) : new FileInputStream(new File(thuMuc(c, dang), ten));
    }

    private static JSONObject banNay(Context c, String dang) {
        try (InputStream in = tepNay(c, dang, "ban.json")) {
            return new JSONObject(BanMoi.docChu(in, 1 << 20));
        } catch (IOException | JSONException e) {
            return new JSONObject();
        }
    }

    static JSObject nay(Context c) {
        JSONObject st = st(c);
        JSObject o = new JSObject();
        o.put("ma", BuildConfig.VERSION_CODE);
        o.put("ten", BuildConfig.VERSION_NAME);
        o.put("so", banNay(c, st.optString("dang")).optLong("so"));
        o.put("cho", !st.optString("cho").isEmpty());
        return o;
    }

    private static InputStream tai(String duong) throws IOException {
        HttpURLConnection n = (HttpURLConnection) new URL(GOC + duong).openConnection();
        n.setConnectTimeout(15_000);
        n.setReadTimeout(20_000);
        n.setUseCaches(false);
        if (n.getResponseCode() != 200) {
            n.disconnect();
            throw new IOException("Máy chủ trả " + n.getResponseCode());
        }
        return n.getInputStream();
    }

    /** kq.tt: moi-nhat, da-tai (dùng từ lần mở sau), can-app (giao diện mới cần APK mới), loi. Kèm apk khi có APK mới hơn. */
    static void tim(Context c, Consumer<JSObject> xong) {
        VIEC.execute(() -> {
            JSObject o = new JSObject();
            try {
                String chu;
                try (InputStream in = tai("app/moi.json?t=" + System.currentTimeMillis())) {
                    chu = BanMoi.docChu(in, 1 << 20).trim();
                }
                // web chưa có phần này thì trả trang chính
                o.put("tt", chu.startsWith("{") ? lay(c, new JSONObject(chu), o) : "moi-nhat");
            } catch (IOException | JSONException | RuntimeException e) {
                Log.w("Nhip", "Chưa lấy được giao diện mới", e);
                o.put("tt", "loi");
            }
            xong.accept(o);
        });
    }

    private static String lay(Context c, JSONObject moi, JSObject o) throws IOException, JSONException {
        JSONObject apk = moi.optJSONObject("apk");
        if (apk != null && apk.optInt("ma") > BuildConfig.VERSION_CODE && apk.optString("tai").startsWith("https://")) o.put("apk", JSObject.fromJSONObject(apk));
        JSONObject st = st(c);
        String dang = st.optString("dang"), id = moi.optString("id");
        JSONObject nay = banNay(c, dang);
        if (!BanMoi.hopLe(moi) || !BanMoi.nenLay(st, nay, moi)) return st.optString("cho").isEmpty() ? "moi-nhat" : "da-tai";
        if (id.equals(st.optString("cho"))) return "da-tai";
        if (moi.optInt("canMay") > BuildConfig.VERSION_CODE) return "can-app";
        File tam = new File(goc(c), "tam");
        xoaNeuCo(tam);
        try {
            BanMoi.ghep(moi, nay, (p) -> tepNay(c, dang, p), CapNhat::tai, tam);
            File dich = thuMuc(c, id);
            xoaNeuCo(dich);
            if (!tam.renameTo(dich)) throw new IOException("Không cất được bản mới");
        } finally {
            xoaNeuCo(tam);
        }
        synchronized (CapNhat.class) {
            ghi(c, st(c).put("cho", id));
        }
        return "da-tai";
    }

    private static void xoaNeuCo(File f) {
        if (f.exists()) xoa(f);
    }

    /** Đổi sang bản đã tải ngay bây giờ: trang tải lại, dữ liệu giữ nguyên. */
    static void dungNgay(Context c, Bridge b) {
        if (st(c).optString("cho").isEmpty()) return;
        moApp(c);
        canh(c, b);
        moTrang(c, b);
    }
}
