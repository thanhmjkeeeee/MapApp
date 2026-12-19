// Dịch vụ tiền cảnh giữ GPS và việc gửi xuống đồng hồ chạy khi tắt màn hình.
// Kiểu dịch vụ: location (bắt buộc khai báo từ Android 14). Dịch vụ chỉ được khởi động khi ứng dụng
// đang hiển thị và đã có quyền vị trí, nên không cần quyền ACCESS_BACKGROUND_LOCATION.
package vn.fitmap.navigation.service

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import vn.fitmap.navigation.AppContainer
import vn.fitmap.navigation.FitMapApp
import vn.fitmap.navigation.MainActivity
import vn.fitmap.navigation.R

class NavigationService : Service() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var streamJob: Job? = null

    private val container: AppContainer
        get() = (application as FitMapApp).container

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopStreaming()
        } else {
            startStreaming()
        }
        return START_NOT_STICKY
    }

    private fun startStreaming() {
        // Phải gọi startForeground ngay sau startForegroundService, trước mọi việc khác.
        try {
            ServiceCompat.startForeground(
                this, NOTIFICATION_ID, buildNotification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
            )
        } catch (e: Exception) {
            // Android 14: thiếu quyền vị trí hoặc ứng dụng không ở tiền cảnh thì hệ thống từ chối.
            Log.w(TAG, "Không chạy được dịch vụ tiền cảnh: ${e.message}")
            container.session.log("Không chạy được dịch vụ nền: " + (e.message ?: e.javaClass.simpleName))
            stopSelf()
            return
        }
        if (streamJob != null) return
        if (!hasLocationPermission()) {
            container.session.log("Chưa có quyền vị trí: không gửi được tọa độ GPS")
            stopStreaming()
            return
        }
        val c = container
        c.session.startStream()
        streamJob = scope.launch {
            // Đồng hồ gửi lệnh STOP.
            launch { c.session.stopRequested.collect { stopStreaming() } }
            // Báo mất GPS khi quá hạn chưa có vị trí mới.
            launch {
                while (isActive) {
                    delay(1000)
                    c.session.tick()
                }
            }
            // Đổi chu kỳ cập nhật trong Thiết lập thì đăng ký lại GPS với chu kỳ mới.
            c.settings.state.map { it.updateIntervalSec }.distinctUntilChanged().collectLatest { seconds ->
                c.gps.updates(seconds * 1000L)
                    .catch { e ->
                        c.session.log("Lỗi GPS: " + (e.message ?: e.javaClass.simpleName))
                        stopStreaming()
                    }
                    .collect { location -> c.session.onFix(location) }
            }
        }
    }

    private fun stopStreaming() {
        val job = streamJob
        streamJob = null
        container.session.stopStream()
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
        job?.cancel()
    }

    override fun onDestroy() {
        streamJob = null
        container.session.stopStream()
        scope.cancel()
        super.onDestroy()
    }

    private fun hasLocationPermission(): Boolean =
        ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED

    private fun buildNotification(): Notification {
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channel = NotificationChannel(
            CHANNEL_ID, getString(R.string.notification_channel_name), NotificationManager.IMPORTANCE_LOW
        )
        channel.description = getString(R.string.notification_channel_description)
        manager.createNotificationChannel(channel)

        val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), flags)
        val stop = PendingIntent.getService(this, 1, stopIntent(this), flags)
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_navigation)
            .setContentTitle(getString(R.string.notification_title))
            .setContentText(getString(R.string.notification_text))
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(open)
            .addAction(0, getString(R.string.notification_stop), stop)
            .build()
    }

    companion object {
        private const val TAG = "NavigationService"
        private const val CHANNEL_ID = "navigation"
        private const val NOTIFICATION_ID = 1001
        const val ACTION_START = "vn.fitmap.navigation.action.START"
        const val ACTION_STOP = "vn.fitmap.navigation.action.STOP"

        fun startIntent(context: Context): Intent =
            Intent(context, NavigationService::class.java).setAction(ACTION_START)

        fun stopIntent(context: Context): Intent =
            Intent(context, NavigationService::class.java).setAction(ACTION_STOP)
    }
}
