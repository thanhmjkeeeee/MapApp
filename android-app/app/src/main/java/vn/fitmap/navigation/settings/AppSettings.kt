package vn.fitmap.navigation.settings

import android.content.Context
import android.content.SharedPreferences
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** Thiết lập của màn hình thử nghiệm P1. */
data class Settings(
    /** Bật/tắt gửi dữ liệu xuống đồng hồ. */
    val syncEnabled: Boolean = true,
    /** Chu kỳ lấy GPS và gửi LOCATION_UPDATE, giây: 1, 2 hoặc 5. */
    val updateIntervalSec: Int = 1,
    /** Mức thu phóng gợi ý: 1 = gần, 2 = vừa, 3 = xa. Giao thức v1 chưa có trường để gửi giá trị này. */
    val zoomHint: Int = 2,
    /** Rung báo sắp rẽ (trường `al` của MANEUVER_UPDATE). */
    val vibration: Boolean = true,
    /** Tự dò lại đồng hồ và đăng ký lại bộ nhận khi kết nối trở lại. */
    val autoReconnect: Boolean = true
)

class AppSettings(context: Context) {
    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences("fitmap_settings", Context.MODE_PRIVATE)

    private val _state = MutableStateFlow(load())
    val state: StateFlow<Settings> = _state.asStateFlow()

    val current: Settings get() = _state.value

    private fun load(): Settings {
        val d = Settings()
        val interval = prefs.getInt(KEY_INTERVAL, d.updateIntervalSec)
        val zoom = prefs.getInt(KEY_ZOOM, d.zoomHint)
        return Settings(
            syncEnabled = prefs.getBoolean(KEY_SYNC, d.syncEnabled),
            updateIntervalSec = if (interval in INTERVALS) interval else d.updateIntervalSec,
            zoomHint = if (zoom in 1..3) zoom else d.zoomHint,
            vibration = prefs.getBoolean(KEY_VIBRATION, d.vibration),
            autoReconnect = prefs.getBoolean(KEY_RECONNECT, d.autoReconnect)
        )
    }

    fun update(transform: (Settings) -> Settings) {
        val next = transform(_state.value)
        _state.value = next
        prefs.edit()
            .putBoolean(KEY_SYNC, next.syncEnabled)
            .putInt(KEY_INTERVAL, next.updateIntervalSec)
            .putInt(KEY_ZOOM, next.zoomHint)
            .putBoolean(KEY_VIBRATION, next.vibration)
            .putBoolean(KEY_RECONNECT, next.autoReconnect)
            .apply()
    }

    companion object {
        val INTERVALS = listOf(1, 2, 5)
        private const val KEY_SYNC = "sync_enabled"
        private const val KEY_INTERVAL = "update_interval_sec"
        private const val KEY_ZOOM = "zoom_hint"
        private const val KEY_VIBRATION = "vibration"
        private const val KEY_RECONNECT = "auto_reconnect"
    }
}
