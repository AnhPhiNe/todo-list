package vn.io.nhip.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import org.json.JSONException;
import org.json.JSONObject;

/** Nơi nhận báo thức, nút trên thông báo, dấu tích trên widget và lúc máy khởi động lại. Không mở cho app khác gọi vào. */
public class NhipReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context c, Intent i) {
        String a = i.getAction();
        if (a == null) return;
        switch (a) {
            case LichNhac.DEN_GIO:
                LichNhac.denGio(c);
                Widget.veLai(c);
                break;
            case Phien.HET:
                Phien.het(c);
                break;
            case Phien.NHICH:
                Phien.veLai(c);
                break;
            case Viec.PHIEN:
                Viec.phien(c, tin(i).optString("viec"));
                break;
            case Viec.XONG: {
                JSONObject t = tin(i);
                boolean viec = !t.optString("taskId").isEmpty();
                Viec.danhDau(c, viec ? "viec" : "quen", t.optString(viec ? "taskId" : "habitId"), t.optString("ngay"), true);
                if (t.has("maTb")) ThongBao.bo(c, t.optInt("maTb"));
                break;
            }
            case Viec.NHAC_SAU: {
                JSONObject t = tin(i);
                Viec.nhacSau(c, t, Viec.NHAC_SAU_PHUT);
                ThongBao.bo(c, t.optInt("maTb"));
                break;
            }
            case Widget.TICH:
                Viec.danhDau(c, i.getStringExtra("loai"), String.valueOf(i.getStringExtra("id")), String.valueOf(i.getStringExtra("ngay")), i.getBooleanExtra("xong", true));
                break;
            case Intent.ACTION_BOOT_COMPLETED:
            case Intent.ACTION_MY_PACKAGE_REPLACED:
            case Intent.ACTION_TIME_CHANGED:
            case Intent.ACTION_TIMEZONE_CHANGED:
                LichNhac.denGio(c);
                Phien.datLai(c);
                Widget.veLai(c);
                break;
            default:
        }
    }

    private static JSONObject tin(Intent i) {
        try {
            return new JSONObject(String.valueOf(i.getStringExtra("tin")));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }
}
