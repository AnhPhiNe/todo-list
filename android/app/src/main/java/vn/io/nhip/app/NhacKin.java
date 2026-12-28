package vn.io.nhip.app;

import android.app.Activity;
import android.app.KeyguardManager;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextClock;
import android.widget.TextView;
import androidx.core.content.res.ResourcesCompat;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Nhắc kín màn hình: màn hình tự sáng, cảnh hồ hiện trên cả màn hình khóa. Android chỉ mở màn này khi máy đang khóa hoặc tắt màn;
 * đang dùng máy thì chỉ có thông báo thường. Không dùng WebView để hiện ngay, kể cả khi app đã tắt.
 */
public class NhacKin extends Activity {

    /** Không ai chạm thì sau chừng này tự đóng, thông báo vẫn nằm trên màn hình khóa. */
    private static final long TU_DONG = 60_000L;
    private static final long REO_LAI = 20_000L;

    private final Handler tay = new Handler(Looper.getMainLooper());
    private CanhKin canh;
    private LinearLayout chu, nut;
    private TextView ket;
    private JSONObject man = new JSONObject();
    private MediaPlayer chuong;

    static PendingIntent mo(Context c, JSONObject man) {
        Intent i = new Intent(c, NhacKin.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION).putExtra("man", man.toString());
        return PendingIntent.getActivity(c, man.optInt("maTb"), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** `lam`: mo (mở app ở `url`), sau (nhắc lại sau 10 phút), tat. */
    static JSONObject nut(String chu, String lam, String url) throws JSONException {
        return new JSONObject().put("chu", chu).put("lam", lam).put("url", url);
    }

    static boolean dangKhoa(Context c) {
        return c.getSystemService(KeyguardManager.class).isKeyguardLocked();
    }

    /** Android 14 trở lên có thể tắt riêng quyền này trong Cài đặt máy. */
    static boolean duoc(Context c) {
        return Build.VERSION.SDK_INT < 34 || c.getSystemService(NotificationManager.class).canUseFullScreenIntent();
    }

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        dung();
        hien(getIntent());
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        hien(i);
    }

    @Override
    protected void onDestroy() {
        tay.removeCallbacksAndMessages(null);
        imChuong();
        super.onDestroy();
    }

    private int dp(float v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    /** Chữ to của máy vẫn được theo, nhưng không quá mức làm vỡ màn. */
    private TextView dong(float co, boolean tua) {
        TextView v = new TextView(this);
        v.setTextSize(TypedValue.COMPLEX_UNIT_DIP, co * Math.min(1.2f, getResources().getConfiguration().fontScale));
        v.setTextColor(0xFFFFF8EE);
        v.setTypeface(tua ? ResourcesCompat.getFont(this, R.font.newsreader) : Typeface.create("sans-serif-medium", Typeface.NORMAL));
        v.setShadowLayer(dp(7), 0, dp(1), 0x99080820);
        return v;
    }

    private void dung() {
        FrameLayout goc = new FrameLayout(this);
        goc.setBackgroundColor(Color.BLACK);
        canh = new CanhKin(this);
        goc.addView(canh, new FrameLayout.LayoutParams(-1, -1));

        chu = new LinearLayout(this);
        chu.setOrientation(LinearLayout.VERTICAL);
        FrameLayout.LayoutParams lc = new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM);
        lc.leftMargin = lc.rightMargin = dp(26);
        lc.bottomMargin = Math.round(getResources().getDisplayMetrics().heightPixels * .505f);
        goc.addView(chu, lc);

        ket = dong(30, true);
        ket.setGravity(Gravity.CENTER);
        ket.setAlpha(0);
        FrameLayout.LayoutParams lk = new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM);
        lk.leftMargin = lk.rightMargin = dp(30);
        lk.bottomMargin = Math.round(getResources().getDisplayMetrics().heightPixels * .56f);
        goc.addView(ket, lk);

        nut = new LinearLayout(this);
        nut.setOrientation(LinearLayout.VERTICAL);
        FrameLayout.LayoutParams ln = new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM);
        ln.leftMargin = ln.rightMargin = dp(22);
        goc.addView(nut, ln);
        ViewCompat.setOnApplyWindowInsetsListener(goc, (v, in) -> {
            ln.bottomMargin = dp(14) + in.getInsets(WindowInsetsCompat.Type.systemBars()).bottom;
            nut.setLayoutParams(ln);
            return in;
        });
        nut.addOnLayoutChangeListener((v, l, t, r, b, a1, a2, a3, a4) -> canh.nutTu(t));
        if (Build.VERSION.SDK_INT >= 29) getWindow().setNavigationBarContrastEnforced(false);
        setContentView(goc);
    }

    private void hien(Intent i) {
        tay.removeCallbacksAndMessages(null);
        imChuong();
        try {
            man = new JSONObject(String.valueOf(i.getStringExtra("man")));
        } catch (JSONException e) {
            finish();
            return;
        }
        canh.dat(Kho.canh(this), "thuyen".equals(man.optString("vat")));
        float cao = getResources().getDisplayMetrics().heightPixels / getResources().getDisplayMetrics().density;
        chu.removeAllViews();
        TextClock gio = new TextClock(this);
        gio.setFormat12Hour("HH:mm");
        gio.setFormat24Hour("HH:mm");
        gio.setTextSize(TypedValue.COMPLEX_UNIT_DIP, Math.min(88, cao * .104f));
        gio.setTextColor(0xFFFFF8EE);
        gio.setTypeface(ResourcesCompat.getFont(this, R.font.newsreader));
        gio.setIncludeFontPadding(false);
        gio.setShadowLayer(dp(7), 0, dp(1), 0x99080820);
        TextView ten = dong(cao < 700 ? 25 : 31, true), phu = dong(17, false);
        ten.setText(man.optString("ten"));
        ten.setMaxLines(2);
        ten.setEllipsize(TextUtils.TruncateAt.END);
        phu.setText(man.optString("phu"));
        phu.setPadding(0, dp(5), 0, 0);
        chu.addView(gio);
        chu.addView(ten);
        if (!man.optString("phu").isEmpty()) chu.addView(phu);

        nut.removeAllViews();
        JSONArray ds = Kho.ds(man, "nut");
        for (int n = 0; n < ds.length(); n++) nut.addView(taoNut(ds.optJSONObject(n), n, ds.length()));
        ket.setAlpha(0);
        chu.setVisibility(View.VISIBLE);
        chu.setAlpha(1);
        nut.setVisibility(View.VISIBLE);
        nut.setAlpha(1);
        for (int n = 0; n < chu.getChildCount(); n++) vao(chu.getChildAt(n), 550 + n * 110L);
        for (int n = 0; n < nut.getChildCount(); n++) vao(nut.getChildAt(n), 900 + n * 60L);
        // chuông đầu do thông báo phát; chưa ai chạm thì ngân thêm đúng một lần
        tay.postDelayed(this::reo, REO_LAI);
        tay.postDelayed(this::finish, TU_DONG);
    }

    private void vao(View v, long tre) {
        if (!CanhKin.dong()) return;
        v.setAlpha(0);
        v.setTranslationY(dp(14));
        v.animate().alpha(1).translationY(0).setStartDelay(tre).setDuration(600).start();
    }

    private View taoNut(JSONObject o, int n, int tong) {
        boolean chinh = n == 0, cuoi = n == tong - 1 && tong > 1;
        TextView v = new TextView(this);
        v.setText(o.optString("chu"));
        v.setTextSize(TypedValue.COMPLEX_UNIT_DIP, cuoi ? 16 : 18);
        v.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        v.setGravity(Gravity.CENTER);
        v.setTextColor(chinh ? 0xFF2A2036 : Color.WHITE);
        GradientDrawable nen = new GradientDrawable(), mat = new GradientDrawable();
        nen.setCornerRadius(dp(14));
        mat.setCornerRadius(dp(14));
        mat.setColor(Color.WHITE);
        nen.setColor(chinh ? 0xFFFFF6E9 : cuoi ? Color.TRANSPARENT : 0xD93A3662);
        v.setBackground(new RippleDrawable(ColorStateList.valueOf(chinh ? 0x222A2036 : 0x33FFFFFF), nen, mat));
        LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(-1, dp(cuoi ? 48 : 58));
        l.topMargin = n == 0 ? 0 : dp(cuoi ? 4 : 10);
        v.setLayoutParams(l);
        v.setAccessibilityDelegate(new View.AccessibilityDelegate() {
            @Override
            public void onInitializeAccessibilityNodeInfo(View h, android.view.accessibility.AccessibilityNodeInfo t) {
                super.onInitializeAccessibilityNodeInfo(h, t);
                t.setClassName("android.widget.Button");
            }
        });
        v.setOnClickListener((x) -> bam(o));
        return v;
    }

    private void bam(JSONObject o) {
        tay.removeCallbacksAndMessages(null);
        imChuong();
        an(true);
        String lam = o.optString("lam");
        if ("mo".equals(lam)) {
            canh.di();
            tay.postDelayed(() -> moApp(o.optString("url")), CanhKin.dong() ? 900 : 0);
            return;
        }
        ThongBao.bo(this, man.optInt("maTb"));
        if (!"sau".equals(lam)) {
            tat();
            return;
        }
        JSONObject tin = man.optJSONObject("tin");
        if (tin != null) Viec.nhacSau(this, tin, Viec.NHAC_SAU_PHUT);
        ket.setText("Sẽ nhắc lại lúc " + Kho.gioLuc(System.currentTimeMillis() + Viec.NHAC_SAU_PHUT * 60_000L));
        ket.animate().alpha(1).setDuration(300).start();
        tay.postDelayed(this::tat, 1700);
    }

    private void an(boolean an) {
        for (View v : new View[] { chu, nut }) {
            v.animate().cancel();
            if (an) v.animate().alpha(0).setDuration(300).withEndAction(() -> v.setVisibility(View.INVISIBLE)).start();
            else {
                v.setVisibility(View.VISIBLE);
                v.animate().alpha(1).setDuration(300).start();
            }
        }
    }

    private void tat() {
        finish();
        overridePendingTransition(0, android.R.anim.fade_out);
    }

    /** Máy khóa thì mở khóa trước rồi app mở đúng chỗ; đổi ý không mở khóa thì các nút hiện lại. */
    private void moApp(String url) {
        KeyguardManager km = getSystemService(KeyguardManager.class);
        if (!km.isKeyguardLocked()) {
            xongMo(url);
            return;
        }
        km.requestDismissKeyguard(this, new KeyguardManager.KeyguardDismissCallback() {
            @Override
            public void onDismissSucceeded() {
                xongMo(url);
            }

            @Override
            public void onDismissCancelled() {
                lai();
            }

            @Override
            public void onDismissError() {
                lai();
            }
        });
    }

    private void lai() {
        canh.ve();
        an(false);
        tay.postDelayed(this::finish, TU_DONG);
    }

    private void xongMo(String url) {
        ThongBao.bo(this, man.optInt("maTb"));
        startActivity(Viec.moTrang(this, url));
        tat();
    }

    private void reo() {
        AudioManager am = getSystemService(AudioManager.class);
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (am.getRingerMode() != AudioManager.RINGER_MODE_NORMAL || nm.getCurrentInterruptionFilter() > NotificationManager.INTERRUPTION_FILTER_ALL) return;
        chuong = MediaPlayer.create(this, man.optBoolean("het") ? R.raw.chuong_tram : R.raw.chuong_gio, ThongBao.AM, am.generateAudioSessionId());
        if (chuong != null) chuong.start();
    }

    private void imChuong() {
        if (chuong == null) return;
        chuong.release();
        chuong = null;
    }
}
