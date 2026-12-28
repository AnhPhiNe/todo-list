package vn.io.nhip.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.drawable.Icon;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import androidx.annotation.Nullable;
import com.getcapacitor.JSObject;
import org.json.JSONObject;

/**
 * Bộ điều khiển nhạc của máy: thông báo, màn hình khóa, nút trên tai nghe. Tiếng vẫn do khung SoundCloud trong app phát
 * (src/lib/nhac); ở đây chỉ báo đang phát bài gì và chuyển nút bấm về app. Có dịch vụ này thì thu app lại nhạc không bị máy ngắt.
 */
public class NhacNen extends Service {

    private static final String KENH = "nhac-nen";
    private static final int MA = 4;
    /** Dừng lâu thế này thì cất bộ điều khiển đi. */
    private static final long CAT_MS = 10 * 60_000L;
    private static final long NUT = PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE
        | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_SEEK_TO;

    /** Trạng thái mới nhất app gửi sang; null là không còn nhạc. */
    @Nullable
    private static JSONObject nhac;
    @Nullable
    private static NhacNen dang;

    private final Handler tay = new Handler(Looper.getMainLooper());
    private final Runnable cat = this::stopSelf;
    private MediaSession phien;
    private String canhAnh = "";
    private Bitmap anh;

    /** Gọi trên luồng chính. */
    static void dat(Context c, @Nullable JSONObject moi) {
        nhac = moi;
        if (moi == null) {
            if (dang != null) dang.stopSelf();
            return;
        }
        if (dang != null) {
            dang.ve();
            return;
        }
        if (!moi.optBoolean("phat") && !moi.optBoolean("cho")) return;
        try {
            c.startForegroundService(new Intent(c, NhacNen.class));
        } catch (IllegalStateException e) {
            /* app đang ở nền nên máy không cho mở: nhạc vẫn phát, lần sau mở app sẽ có lại bộ điều khiển */
        }
    }

    static void tat() {
        nhac = null;
        if (dang != null) dang.stopSelf();
    }

    private static void bam(String viec) {
        NhipPlugin.nutNhac(new JSObject().put("viec", viec));
    }

    @Override
    public void onCreate() {
        super.onCreate();
        dang = this;
        NotificationChannel k = new NotificationChannel(KENH, "Nhạc đang phát", NotificationManager.IMPORTANCE_LOW);
        k.setShowBadge(false);
        k.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        getSystemService(NotificationManager.class).createNotificationChannel(k);
        phien = new MediaSession(this, "Nhip");
        phien.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                bam("phat");
            }

            @Override
            public void onPause() {
                bam("dung");
            }

            @Override
            public void onStop() {
                bam("dung");
            }

            @Override
            public void onSkipToNext() {
                bam("sau");
            }

            @Override
            public void onSkipToPrevious() {
                bam("truoc");
            }

            @Override
            public void onSeekTo(long vt) {
                NhipPlugin.nutNhac(new JSObject().put("viec", "tua").put("vt", vt));
            }
        }, tay);
        phien.setActive(true);
    }

    @Override
    public int onStartCommand(Intent i, int flags, int id) {
        if (i != null && i.getAction() != null) bam(i.getAction());
        ve();
        // máy tắt app rồi thì không tự dựng lại: khung phát nhạc nằm trong app
        return START_NOT_STICKY;
    }

    private Notification.Action nut(int hinh, String ten, String viec) {
        PendingIntent pi = PendingIntent.getService(this, 0, new Intent(viec, null, this, NhacNen.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Action.Builder(Icon.createWithResource(this, hinh), ten, pi).build();
    }

    private Bitmap tranh() {
        String canh = Kho.canh(this);
        if (anh == null || !canh.equals(canhAnh)) {
            Bitmap g = BitmapFactory.decodeResource(getResources(), Kho.tranh(canh));
            // phần có nhà thủy tạ và mặt hồ
            int c = Math.min(g.getWidth(), g.getHeight());
            anh = Bitmap.createBitmap(g, g.getWidth() - c, g.getHeight() - c, c, c);
            canhAnh = canh;
        }
        return anh;
    }

    private void ve() {
        JSONObject n = nhac;
        boolean co = n != null;
        boolean phat = co && n.optBoolean("phat"), cho = co && n.optBoolean("cho");
        String ten = co ? n.optString("ten", "Nhạc") : "Nhạc", ai = co ? n.optString("ai") : "";
        long dai = co ? n.optLong("dai") : 0;
        MediaMetadata.Builder m = new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, ten)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, ai)
            .putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, tranh());
        if (dai > 0) m.putLong(MediaMetadata.METADATA_KEY_DURATION, dai);
        phien.setMetadata(m.build());
        phien.setPlaybackState(new PlaybackState.Builder()
            .setActions(NUT)
            .setState(cho ? PlaybackState.STATE_BUFFERING : phat ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, co ? n.optLong("vt") : 0, phat && !cho ? 1f : 0f, SystemClock.elapsedRealtime())
            .build());

        boolean chay = phat || cho;
        Intent mo = new Intent(this, MainActivity.class).setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        Notification t = new Notification.Builder(this, KENH)
            .setSmallIcon(R.drawable.ic_stat_nhip)
            .setColor(ThongBao.MAU)
            .setLargeIcon(tranh())
            .setContentTitle(ten)
            .setContentText(ai)
            .setContentIntent(PendingIntent.getActivity(this, MA, mo, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE))
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setCategory(Notification.CATEGORY_TRANSPORT)
            .setShowWhen(false)
            .setOnlyAlertOnce(true)
            .setOngoing(chay)
            .addAction(nut(R.drawable.nhac_truoc, "Bài trước", "truoc"))
            .addAction(chay ? nut(R.drawable.nhac_dung, "Dừng", "dung") : nut(R.drawable.nhac_phat, "Phát", "phat"))
            .addAction(nut(R.drawable.nhac_sau, "Bài sau", "sau"))
            .setStyle(new Notification.MediaStyle().setMediaSession(phien.getSessionToken()).setShowActionsInCompactView(0, 1, 2))
            .build();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) startForeground(MA, t, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            else startForeground(MA, t);
        } catch (IllegalStateException e) {
            getSystemService(NotificationManager.class).notify(MA, t);
        }
        tay.removeCallbacks(cat);
        if (!co) stopSelf();
        else if (!chay) tay.postDelayed(cat, CAT_MS);
    }

    /** Vuốt bỏ app khỏi danh sách gần đây thì nhạc cũng tắt theo. */
    @Override
    public void onTaskRemoved(Intent goc) {
        stopSelf();
    }

    @Override
    public void onDestroy() {
        tay.removeCallbacks(cat);
        dang = null;
        phien.setActive(false);
        phien.release();
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent i) {
        return null;
    }
}
