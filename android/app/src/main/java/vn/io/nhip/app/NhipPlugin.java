package vn.io.nhip.app;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.view.WindowManager;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.lang.ref.WeakReference;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Cầu nối với app web (src/lib/nhacApp.ts). */
@CapacitorPlugin(name = "Nhip", permissions = @Permission(strings = { Manifest.permission.POST_NOTIFICATIONS }, alias = "thongBao"))
public class NhipPlugin extends Plugin {

    private static WeakReference<NhipPlugin> dang = new WeakReference<>(null);

    @Override
    public void load() {
        dang = new WeakReference<>(this);
        ThongBao.taoKenh(getContext());
        CapNhat.canh(getContext(), getBridge());
    }

    /** Có việc vừa bấm ở ngoài: app đang chạy thì lấy ngay, không thì lần mở sau. */
    static void baoCoViec() {
        NhipPlugin p = dang.get();
        if (p != null) p.notifyListeners("viecNgoai", new JSObject());
    }

    /** Nút trên bộ điều khiển nhạc của máy. */
    static void nutNhac(JSObject o) {
        NhipPlugin p = dang.get();
        if (p != null) p.notifyListeners("nutNhac", o);
    }

    private JSObject docQuyen() {
        Context c = getContext();
        String q = "granted";
        if (!ThongBao.coQuyen(c)) {
            boolean chuaHoi = Build.VERSION.SDK_INT >= 33 && getPermissionState("thongBao") != PermissionState.DENIED && getPermissionState("thongBao") != PermissionState.GRANTED;
            q = chuaHoi ? "default" : "denied";
        }
        return new JSObject().put("quyen", q);
    }

    @PluginMethod
    public void quyen(PluginCall call) {
        call.resolve(docQuyen());
    }

    @PluginMethod
    public void xinQuyen(PluginCall call) {
        if (Build.VERSION.SDK_INT < 33 || ThongBao.coQuyen(getContext()) || getPermissionState("thongBao") == PermissionState.GRANTED) call.resolve(docQuyen());
        else requestPermissionForAlias("thongBao", call, "xongXinQuyen");
    }

    @PermissionCallback
    private void xongXinQuyen(PluginCall call) {
        Phien.veLai(getContext());
        call.resolve(docQuyen());
    }

    /** Thay cả lịch nhắc. Trả về các lần "nhắc lại sau" còn chờ để app xét bỏ việc đã xong. */
    @PluginMethod
    public void datLich(PluginCall call) {
        Context c = getContext();
        synchronized (LichNhac.class) {
            Kho.ghiLich(c, call.getArray("ds", new JSArray()));
            LichNhac.datBaoThuc(c);
        }
        JSObject o = new JSObject();
        o.put("henLai", Kho.henLai(c));
        call.resolve(o);
    }

    @PluginMethod
    public void henLai(PluginCall call) {
        JSObject t = call.getObject("tin");
        if (t != null) LichNhac.henLai(getContext(), t);
        call.resolve();
    }

    @PluginMethod
    public void boHenLai(PluginCall call) throws JSONException {
        Context c = getContext();
        JSArray bo = call.getArray("ma", new JSArray());
        java.util.HashSet<String> ma = new java.util.HashSet<>(bo.<String>toList());
        synchronized (LichNhac.class) {
            JSONArray cu = Kho.henLai(c), moi = new JSONArray();
            for (int i = 0; i < cu.length(); i++) if (!ma.contains(cu.optJSONObject(i).optString("ma"))) moi.put(cu.optJSONObject(i));
            Kho.ghiHenLai(c, moi);
            LichNhac.datBaoThuc(c);
        }
        call.resolve();
    }

    @PluginMethod
    public void hienNgay(PluginCall call) {
        JSObject t = call.getObject("tin");
        if (t != null) ThongBao.nhac(getContext(), t, false);
        call.resolve();
    }

    @PluginMethod
    public void datKin(PluginCall call) {
        Kho.ghiKin(getContext(), call.getData());
        Phien.veLai(getContext());
        call.resolve();
    }

    @PluginMethod
    public void quyenKin(PluginCall call) {
        call.resolve(new JSObject().put("duoc", NhacKin.duoc(getContext())));
    }

    /** Mở đúng trang cài đặt của máy để bật "Hiện thông báo toàn màn hình" cho Nhịp. */
    @PluginMethod
    public void xinKin(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 34) {
            try {
                getActivity().startActivity(new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:" + getContext().getPackageName())));
            } catch (ActivityNotFoundException e) {
                call.reject("khong-co");
                return;
            }
        }
        call.resolve();
    }

    /** Giữ màn hình sáng khi đang học ở bàn mình. */
    @PluginMethod
    public void giuSang(PluginCall call) {
        boolean bat = Boolean.TRUE.equals(call.getBoolean("bat", false));
        getActivity().runOnUiThread(() -> {
            if (bat) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        });
        call.resolve();
    }

    @PluginMethod
    public void datPhien(PluginCall call) {
        Phien.dat(getContext(), call.getObject("phien"));
        call.resolve();
    }

    /** Trợ lý đang làm hay đã xong: rời app giữa chừng thì giữ mạng tới lúc xong. */
    @PluginMethod
    public void datTroLy(PluginCall call) {
        boolean xep = Boolean.TRUE.equals(call.getBoolean("dang", false));
        getActivity().runOnUiThread(() -> GiuMang.dat(xep));
        call.resolve();
    }

    /** Bài đang phát, để hiện trên thông báo; null là không còn nhạc. */
    @PluginMethod
    public void datNhac(PluginCall call) {
        JSObject n = call.getObject("nhac");
        getActivity().runOnUiThread(() -> NhacNen.dat(getContext(), n));
        call.resolve();
    }

    @PluginMethod
    public void datBang(PluginCall call) {
        JSObject b = call.getObject("bang");
        JSONObject cu = Kho.bang(getContext());
        if (b != null && (cu == null || !cu.toString().equals(b.toString()))) {
            Kho.ghiBang(getContext(), b);
            Widget.veLai(getContext());
        }
        call.resolve();
    }

    @PluginMethod
    public void layViecNgoai(PluginCall call) {
        JSObject o = new JSObject();
        o.put("ds", Kho.layHangDoi(getContext()));
        call.resolve(o);
    }

    /** Giao diện đang chạy lên được bình thường: giữ luôn. */
    @PluginMethod
    public void banOn(PluginCall call) {
        call.resolve(new JSObject().put("vuaDoi", CapNhat.on(getContext())));
    }

    @PluginMethod
    public void banNay(PluginCall call) {
        call.resolve(CapNhat.nay(getContext()));
    }

    /** Hỏi nhip.io.vn có gì mới, có thì tải về để dành. */
    @PluginMethod
    public void timBan(PluginCall call) {
        CapNhat.tim(getContext(), call::resolve);
    }

    @PluginMethod
    public void dungBanMoi(PluginCall call) {
        call.resolve();
        getActivity().runOnUiThread(() -> CapNhat.dungNgay(getContext(), getBridge()));
    }
}
