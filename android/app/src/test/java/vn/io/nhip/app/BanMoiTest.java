package vn.io.nhip.app;

import static org.junit.Assert.*;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class BanMoiTest {

    @Rule public TemporaryFolder tam = new TemporaryFolder();

    private static JSONObject ban(String id, long so, Map<String, String> tep) throws Exception {
        JSONArray a = new JSONArray();
        for (Map.Entry<String, String> e : tep.entrySet()) {
            byte[] b = e.getValue().getBytes(StandardCharsets.UTF_8);
            StringBuilder h = new StringBuilder();
            for (byte x : MessageDigest.getInstance("SHA-256").digest(b)) h.append(String.format("%02x", x));
            a.put(new JSONObject().put("p", e.getKey()).put("h", h.toString()).put("n", b.length));
        }
        return new JSONObject().put("id", id).put("so", so).put("tep", a);
    }

    private static BanMoi.Nguon nguon(Map<String, String> tep, List<String> goi) {
        return (p) -> {
            goi.add(p);
            if (!tep.containsKey(p)) throw new FileNotFoundException(p);
            return new ByteArrayInputStream(tep.get(p).getBytes(StandardCharsets.UTF_8));
        };
    }

    private static final String A = "aaaaaaaaaaaaaaaa", B = "bbbbbbbbbbbbbbbb";
    private final Map<String, String> cu = new HashMap<>(Map.of("index.html", "cũ", "ho/nen.webp", "hồ")), moi = new HashMap<>(Map.of("index.html", "mới", "ho/nen.webp", "hồ", "assets/a.js", "1"));

    @Test public void chiTaiTepDoi() throws Exception {
        List<String> mang = new ArrayList<>();
        File d = tam.newFolder();
        assertEquals(2, BanMoi.ghep(ban(B, 2, moi), ban(A, 1, cu), nguon(cu, new ArrayList<>()), nguon(moi, mang), d));
        assertFalse(mang.contains("ho/nen.webp"));
        assertEquals("mới", new String(Files.readAllBytes(new File(d, "index.html").toPath()), StandardCharsets.UTF_8));
        assertEquals("hồ", new String(Files.readAllBytes(new File(d, "ho/nen.webp").toPath()), StandardCharsets.UTF_8));
        assertTrue(new File(d, "ban.json").isFile());
    }

    @Test public void tepSaiMaHayDutMangThiBoCaBan() throws Exception {
        Map<String, String> hong = new HashMap<>(moi);
        hong.put("assets/a.js", "2");
        for (Map<String, String> m : List.of(hong, cu)) {
            File d = tam.newFolder();
            assertThrows(IOException.class, () -> BanMoi.ghep(ban(B, 2, moi), ban(A, 1, cu), nguon(cu, new ArrayList<>()), nguon(m, new ArrayList<>()), d));
            assertFalse(new File(d, "ban.json").exists());
        }
    }

    @Test public void chanTenTepThoatRaNgoai() throws Exception {
        assertTrue(BanMoi.hopLe(ban(A, 1, cu)));
        for (String p : List.of("../x", "/etc/x", "a/../../x", "a//b", ".an", "a\\b", "C:/x")) assertFalse(p, BanMoi.hopLe(ban(A, 1, Map.of("index.html", "x", p, "x"))));
        assertFalse(BanMoi.hopLe(ban(A, 1, Map.of("a.js", "x"))));
        assertFalse(BanMoi.hopLe(ban("../../thoat", 1, cu)));
        assertFalse(BanMoi.hopLe(new JSONObject()));
    }

    @Test public void moLanSauDungBanMoiRoiGiu() throws Exception {
        JSONObject st = BanMoi.moApp(new JSONObject(), 2, (x) -> true).put("cho", A);
        st = BanMoi.moApp(st, 2, (x) -> true);
        assertEquals(A, st.getString("dang"));
        assertEquals("", st.getString("cho"));
        st.put("thu", 0);
        for (int i = 0; i < 5; i++) st = BanMoi.moApp(st, 2, (x) -> true);
        assertEquals(A, st.getString("dang"));
    }

    @Test public void banMoiKhongLenThiQuayVeVaKhongTaiLai() throws Exception {
        JSONObject st = new JSONObject().put("ma", 2).put("dang", A).put("cho", B);
        for (int i = 0; i < 3; i++) {
            st = BanMoi.moApp(st, 2, (x) -> true);
            assertEquals(B, st.getString("dang"));
        }
        st = BanMoi.moApp(st, 2, (x) -> true);
        assertEquals(A, st.getString("dang"));
        assertFalse(BanMoi.nenLay(st, new JSONObject().put("id", A).put("so", 1), new JSONObject().put("id", B).put("so", 9)));
    }

    @Test public void caiApkMoiHayMatThuMucThiVeBanTrongApk() throws Exception {
        JSONObject st = new JSONObject().put("ma", 2).put("dang", A);
        assertEquals("", BanMoi.moApp(st, 2, (x) -> false).getString("dang"));
        assertEquals("", BanMoi.moApp(new JSONObject().put("ma", 2).put("dang", A), 3, (x) -> true).optString("dang"));
    }

    @Test public void khongLayBanCuHon() throws Exception {
        JSONObject nay = new JSONObject().put("id", A).put("so", 5);
        assertFalse(BanMoi.nenLay(new JSONObject(), nay, new JSONObject().put("id", B).put("so", 4)));
        assertFalse(BanMoi.nenLay(new JSONObject(), nay, new JSONObject().put("id", A).put("so", 9)));
        assertTrue(BanMoi.nenLay(new JSONObject(), nay, new JSONObject().put("id", B).put("so", 9)));
    }
}
