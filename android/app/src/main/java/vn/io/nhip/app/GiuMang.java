package vn.io.nhip.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;

/**
 * Trợ lý đang xếp mà người dùng rời app hay khóa máy: giữ app còn mạng tới khi xếp xong, không thì Android cắt kết nối sau
 * vài giây. Chỉ mở lúc rời app (onPause) và tự tắt khi xong, khi quay lại, hoặc quá giờ. Mọi hàm tĩnh gọi trên luồng chính.
 */
public class GiuMang extends Service {
    private static final String KENH = "tro-ly-dang-xep";
    private static final int MA = 5;
    /** máy cho loại dịch vụ này tối đa khoảng 3 phút; một lượt lâu nhất chưa tới 1 phút */
    private static final long TOI_DA_MS = 150_000;

    private static boolean dangXep;
    private static boolean roiApp;
    @Nullable
    private static GiuMang dang;

    private final Handler tay = new Handler(Looper.getMainLooper());
    private final Runnable cat = this::stopSelf;

    static void dat(boolean xep) {
        dangXep = xep;
        if (!xep && dang != null) dang.stopSelf();
    }

    static void roi(Context c) {
        roiApp = true;
        if (!dangXep || dang != null) return;
        try {
            c.startForegroundService(new Intent(c, GiuMang.class));
        } catch (IllegalStateException | SecurityException e) {
            /* máy không cho mở: như trước, quay lại app thì gửi lại câu */
        }
    }

    static void veLai() {
        roiApp = false;
        if (dang != null) dang.stopSelf();
    }

    @Override
    public void onCreate() {
        super.onCreate();
        dang = this;
        NotificationChannel k = new NotificationChannel(KENH, "Trợ lý đang xếp", NotificationManager.IMPORTANCE_LOW);
        k.setShowBadge(false);
        getSystemService(NotificationManager.class).createNotificationChannel(k);
    }

    @Override
    public int onStartCommand(Intent i, int flags, int id) {
        Notification t = ThongBao.khung(this, KENH, "/tro-ly")
            .setContentTitle("Trợ lý đang làm")
            .setContentText("Xong Nhịp báo bạn")
            .setAutoCancel(false)
            .setOngoing(true)
            .setSilent(true)
            .setProgress(0, 0, true)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .build();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) startForeground(MA, t, ServiceInfo.FOREGROUND_SERVICE_TYPE_SHORT_SERVICE);
            else startForeground(MA, t);
        } catch (IllegalStateException e) {
            stopSelf();
            return START_NOT_STICKY;
        }
        // vừa mở thì đã xong hoặc đã quay lại app
        if (!dangXep || !roiApp) stopSelf();
        else tay.postDelayed(cat, TOI_DA_MS);
        return START_NOT_STICKY;
    }

    @Override
    public void onTimeout(int id) {
        stopSelf();
    }

    @Override
    public void onTaskRemoved(Intent goc) {
        stopSelf();
    }

    @Override
    public void onDestroy() {
        tay.removeCallbacks(cat);
        dang = null;
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent i) {
        return null;
    }
}
