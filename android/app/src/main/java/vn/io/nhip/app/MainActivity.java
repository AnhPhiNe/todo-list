package vn.io.nhip.app;

import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {

    /** App đang hiện trước mặt người dùng. */
    static volatile boolean dangMo = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // mở lại từ danh sách app gần đây: Android đưa lại đúng link lần trước, đừng làm lại (vd. tự bắt đầu một phiên học)
        boolean moLai = savedInstanceState != null || (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
        if (moLai && getIntent().getData() != null) setIntent(new Intent(this, MainActivity.class));
        manLogo();
        CapNhat.moApp(this);
        registerPlugin(NhipPlugin.class);
        bridgeBuilder.addWebViewListener(
            new WebViewListener() {
                @Override
                public void onPageCommitVisible(WebView view, String url) {
                    trangHien = true;
                }
            }
        );
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        phuBanPhim();
    }

    /** Trang web đã vẽ khung đầu (màn chờ có thuyền). */
    private volatile boolean trangHien = false;

    /**
     * Màn khởi động của Android (nền trơn, không logo) ở lại tới khi cảnh mở app của Nhịp đã vẽ ở bên dưới, rồi tan dần.
     * Không giữ thì nó tắt lúc trang còn trống và màn hình chớp một nhịp. Chờ tối đa 2,5 giây.
     */
    private void manLogo() {
        SplashScreen man = SplashScreen.installSplashScreen(this);
        long han = SystemClock.uptimeMillis() + 2500;
        man.setKeepOnScreenCondition(() -> !trangHien && SystemClock.uptimeMillis() < han);
        man.setOnExitAnimationListener((v) -> v.getView().animate().alpha(0f).setDuration(260).withEndAction(() -> {
            v.remove();
            // giờ người dùng mới nhìn thấy trang: cho vịt bắt đầu bơi (public/mo-canh.js)
            if (getBridge() != null) getBridge().getWebView().evaluateJavascript("window.__nhipThay=1;window.NhipMo&&window.NhipMo.thay&&window.NhipMo.thay()", null);
        }).start());
    }

    private int caoPhim = -1;

    /**
     * Bàn phím phủ lên app thay vì co cả trang lại (co trang làm mọi bảng trượt bị giật).
     * Giao diện nhận độ cao bàn phím rồi tự nhấc ô đang gõ lên (src/lib/banPhim.ts). Android 10 trở xuống không báo được độ cao nên giữ cách cũ.
     */
    private void phuBanPhim() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return;
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING);
        ViewCompat.setOnApplyWindowInsetsListener(findViewById(android.R.id.content), (v, insets) -> {
            WindowInsetsCompat goc = ViewCompat.getRootWindowInsets(v);
            int px = goc != null && goc.isVisible(WindowInsetsCompat.Type.ime()) ? goc.getInsets(WindowInsetsCompat.Type.ime()).bottom : 0;
            int cao = Math.round(px / getResources().getDisplayMetrics().density);
            if (cao != caoPhim && getBridge() != null) {
                caoPhim = cao;
                getBridge().getWebView().evaluateJavascript("window.__nhipPhim&&window.__nhipPhim(" + cao + ")", null);
            }
            return insets;
        });
    }

    @Override
    public void onResume() {
        super.onResume();
        dangMo = true;
        GiuMang.veLai();
        // vào app là hộp hết phiên đã nói đủ, thông báo không cần nằm lại
        ThongBao.bo(this, ThongBao.MA_HET_GIO);
    }

    @Override
    public void onDestroy() {
        // khung phát nhạc mất theo app
        NhacNen.tat();
        GiuMang.dat(false);
        super.onDestroy();
    }

    @Override
    public void onPause() {
        dangMo = false;
        GiuMang.roi(this);
        super.onPause();
    }
}
