package vn.io.nhip.app;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.function.Predicate;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Phần tính của việc tự cập nhật giao diện, không dính tới Android để test được.
 * Bản giao diện là danh sách tệp {p, h: sha256, n: số byte}. Tệp không đổi thì chép từ bản đang dùng, chỉ tải tệp mới;
 * tệp nào sai mã là bỏ cả bản, nên không bao giờ chạy bản tải dở.
 */
final class BanMoi {

    interface Nguon {
        InputStream mo(String p) throws IOException;
    }

    private static final long TOI_DA = 80L * 1024 * 1024;
    private static final int SO_TEP = 2000;

    private BanMoi() {}

    /** Danh sách hợp lệ: tên tệp nằm gọn trong thư mục, có trang chính, không quá lớn. */
    static boolean hopLe(JSONObject b) {
        JSONArray tep = b == null ? null : b.optJSONArray("tep");
        if (tep == null || tep.length() == 0 || tep.length() > SO_TEP || !b.optString("id").matches("[0-9a-f]{16}")) return false;
        long tong = 0;
        boolean trang = false;
        Set<String> da = new HashSet<>();
        for (int i = 0; i < tep.length(); i++) {
            JSONObject t = tep.optJSONObject(i);
            if (t == null) return false;
            String p = t.optString("p");
            long n = t.optLong("n", -1);
            if (!p.matches("[A-Za-z0-9_-][A-Za-z0-9._-]*(/[A-Za-z0-9_-][A-Za-z0-9._-]*)*") || !t.optString("h").matches("[0-9a-f]{64}") || n < 0 || n > TOI_DA || !da.add(p)) return false;
            tong += n;
            trang |= p.equals("index.html");
        }
        return trang && tong <= TOI_DA;
    }

    static Map<String, String> ma(JSONObject b) {
        Map<String, String> m = new HashMap<>();
        JSONArray tep = b == null ? null : b.optJSONArray("tep");
        for (int i = 0; tep != null && i < tep.length(); i++) m.put(tep.optJSONObject(i).optString("p"), tep.optJSONObject(i).optString("h"));
        return m;
    }

    /** Ghép bản mới vào thư mục `dich`. Trả về số tệp phải tải. Hỏng giữa chừng thì ném lỗi, thư mục để người gọi xóa. */
    static int ghep(JSONObject moi, JSONObject nay, Nguon tepNay, Nguon mang, File dich) throws IOException, JSONException {
        Map<String, String> co = ma(nay);
        JSONArray tep = moi.getJSONArray("tep");
        int tai = 0;
        for (int i = 0; i < tep.length(); i++) {
            JSONObject t = tep.getJSONObject(i);
            String p = t.getString("p"), h = t.getString("h");
            File f = new File(dich, p);
            File cha = f.getParentFile();
            if (cha == null || (!cha.isDirectory() && !cha.mkdirs())) throw new IOException("Không tạo được thư mục cho " + p);
            if (h.equals(co.get(p)) && chepDung(tepNay, p, h, t.getLong("n"), f)) continue;
            if (!chepDung(mang, p, h, t.getLong("n"), f)) throw new IOException("Tệp tải về không khớp: " + p);
            tai++;
        }
        try (OutputStream o = new FileOutputStream(new File(dich, "ban.json"))) {
            o.write(moi.toString().getBytes(StandardCharsets.UTF_8));
        }
        return tai;
    }

    private static boolean chepDung(Nguon tu, String p, String h, long n, File f) throws IOException {
        MessageDigest md;
        try {
            md = MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException e) {
            throw new IOException(e);
        }
        long dem = 0;
        try (InputStream in = tu.mo(p); OutputStream o = new FileOutputStream(f)) {
            byte[] b = new byte[16384];
            for (int k; (k = in.read(b)) > 0; ) {
                dem += k;
                if (dem > n) return false;
                md.update(b, 0, k);
                o.write(b, 0, k);
            }
        }
        StringBuilder s = new StringBuilder();
        for (byte x : md.digest()) s.append(String.format("%02x", x));
        return dem == n && s.toString().equals(h);
    }

    static String docChu(InputStream in, int toiDa) throws IOException {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        byte[] b = new byte[8192];
        for (int k; (k = in.read(b)) > 0; ) {
            o.write(b, 0, k);
            if (o.size() > toiDa) throw new IOException("Quá lớn");
        }
        return new String(o.toByteArray(), StandardCharsets.UTF_8);
    }

    /*
     * Trạng thái: ma (phiên bản APK), dang (bản đang dùng, rỗng = bản trong APK), truoc (để quay về),
     * cho (đã tải, đợi lần mở sau), thu (số lần đã mở mà chưa thấy chạy ổn; 0 = ổn), hong (các bản đã hỏng, không tải lại).
     */

    /** Mở app: đổi sang bản đang chờ, hoặc quay về nếu bản mới đã mở mấy lần mà không lên. */
    static JSONObject moApp(JSONObject st, int ma, Predicate<String> con) throws JSONException {
        // vừa cài APK khác: giao diện trong APK là mới nhất đi cùng nó
        if (st.optInt("ma") != ma) return new JSONObject().put("ma", ma);
        String cho = st.optString("cho");
        if (!cho.isEmpty()) {
            st.put("cho", "");
            if (con.test(cho)) return st.put("truoc", st.optString("dang")).put("dang", cho).put("thu", 1);
        }
        int thu = st.optInt("thu");
        if (thu >= 3) lui(st);
        else if (thu > 0) st.put("thu", thu + 1);
        if (!st.optString("dang").isEmpty() && !con.test(st.optString("dang"))) st.put("dang", "").put("thu", 0);
        return st;
    }

    static JSONObject lui(JSONObject st) throws JSONException {
        JSONArray hong = st.optJSONArray("hong");
        if (hong == null) hong = new JSONArray();
        return st.put("hong", hong.put(st.optString("dang"))).put("dang", st.optString("truoc")).put("truoc", "").put("thu", 0);
    }

    static boolean daHong(JSONObject st, String id) {
        JSONArray h = st.optJSONArray("hong");
        for (int i = 0; h != null && i < h.length(); i++) if (id.equals(h.optString(i))) return true;
        return false;
    }

    /** Có nên lấy bản này không: mới hơn bản đang dùng và chưa từng hỏng. */
    static boolean nenLay(JSONObject st, JSONObject nay, JSONObject moi) {
        return moi.optLong("so") > nay.optLong("so") && !moi.optString("id").equals(nay.optString("id")) && !daHong(st, moi.optString("id"));
    }
}
