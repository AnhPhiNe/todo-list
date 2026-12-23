package vn.io.nhip.app;

import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;
import androidx.activity.EdgeToEdge;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /** App đang hiện trước mặt người dùng. */
    static volatile boolean dangMo = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // mở lại từ danh sách app gần đây: Android đưa lại đúng link lần trước, đừng làm lại (vd. tự bắt đầu một phiên học)
        boolean moLai = savedInstanceState != null || (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
        if (moLai && getIntent().getData() != null) setIntent(new Intent(this, MainActivity.class));
        CapNhat.moApp(this);
        registerPlugin(NhipPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        phuBanPhim();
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
        // vào app là hộp hết phiên đã nói đủ, thông báo không cần nằm lại
        ThongBao.bo(this, ThongBao.MA_HET_GIO);
    }

    @Override
    public void onPause() {
        dangMo = false;
        super.onPause();
    }
}
