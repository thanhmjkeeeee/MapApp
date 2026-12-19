package vn.fitmap.navigation.poc

import android.Manifest
import android.app.Application
import android.content.pm.PackageManager
import android.location.Location
import android.os.Build
import androidx.core.content.ContextCompat
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import vn.fitmap.navigation.FitMapApp
import vn.fitmap.navigation.service.NavigationService
import vn.fitmap.navigation.settings.Settings
import vn.fitmap.navigation.watch.LinkState
import vn.fitmap.navigation.watch.StatsSummary
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Trạng thái riêng của màn hình thử nghiệm. */
data class PocUiState(
    val text: String = "Xin chào Fit 4",
    val locationGranted: Boolean = false,
    val notificationsGranted: Boolean = false,
    val gpsEnabled: Boolean = false,
    /** Đường dẫn tệp CSV vừa xuất, null khi chưa xuất. */
    val exportedPath: String? = null,
    val exportError: String? = null
)

class PocViewModel(app: Application) : AndroidViewModel(app) {
    private val container = (app as FitMapApp).container

    val link: StateFlow<LinkState> = container.link.state
    val stats: StateFlow<StatsSummary> = container.stats.summary
    val settings: StateFlow<Settings> = container.settings.state
    val session: StateFlow<SessionState> = container.session.state

    private val _ui = MutableStateFlow(PocUiState())
    val ui: StateFlow<PocUiState> = _ui.asStateFlow()

    /** Gọi khi màn hình hiện lại: đọc lại quyền hệ thống, trạng thái Huawei Health và quyền Wear Engine. */
    fun refresh() {
        val app = getApplication<Application>()
        val location = ContextCompat.checkSelfPermission(app, Manifest.permission.ACCESS_FINE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED
        val notifications = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(app, Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED
        _ui.value = _ui.value.copy(
            locationGranted = location,
            notificationsGranted = notifications,
            gpsEnabled = container.gps.isGpsEnabled()
        )
        if (container.link.refreshHealthInstalled()) container.link.checkPermission()
    }

    // ---- Kết nối đồng hồ ----

    fun requestWearPermission() = container.link.requestPermission()

    fun findWatch() = container.link.findDevice()

    fun ping() = container.link.ping()

    // ---- Gửi thử ----

    fun setText(value: String) {
        _ui.value = _ui.value.copy(text = value)
    }

    fun sendText() {
        container.session.sendText(_ui.value.text)
    }

    fun sendSampleMap() {
        val location: Location? = if (_ui.value.locationGranted) container.gps.lastKnown() else null
        container.session.sendSampleMap(location)
    }

    /** Bắt đầu gửi tọa độ GPS. Trả về false khi chưa có quyền vị trí (màn hình phải xin quyền trước). */
    fun startStream(): Boolean {
        refresh()
        if (!_ui.value.locationGranted) return false
        val app = getApplication<Application>()
        try {
            ContextCompat.startForegroundService(app, NavigationService.startIntent(app))
        } catch (e: Exception) {
            container.session.log("Không khởi động được dịch vụ nền: " + (e.message ?: e.javaClass.simpleName))
        }
        return true
    }

    fun stopStream() {
        val app = getApplication<Application>()
        try {
            app.startService(NavigationService.stopIntent(app))
        } catch (e: Exception) {
            // Ứng dụng không ở tiền cảnh: dừng phiên trực tiếp, dịch vụ tự kết thúc khi bị hủy.
            container.session.stopStream()
        }
    }

    // ---- Độ trễ và thông lượng ----

    fun resetStats() {
        container.stats.reset()
        _ui.value = _ui.value.copy(exportedPath = null, exportError = null)
    }

    /** Ghi các mẫu độ trễ ra tệp CSV trong thư mục riêng của ứng dụng trên bộ nhớ ngoài. */
    fun exportCsv() {
        val app = getApplication<Application>()
        viewModelScope.launch {
            val result = withContext(Dispatchers.IO) {
                try {
                    val dir = app.getExternalFilesDir(null) ?: app.filesDir
                    val name = "fitmap-do-tre-" + SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(Date()) + ".csv"
                    val file = File(dir, name)
                    file.writeText(container.stats.toCsv(), Charsets.UTF_8)
                    Result.success(file.absolutePath)
                } catch (e: Exception) {
                    Result.failure<String>(e)
                }
            }
            _ui.value = _ui.value.copy(
                exportedPath = result.getOrNull(),
                exportError = result.exceptionOrNull()?.let { it.message ?: it.javaClass.simpleName }
            )
        }
    }

    // ---- Thiết lập ----

    fun setSyncEnabled(value: Boolean) = container.settings.update { it.copy(syncEnabled = value) }

    fun setUpdateInterval(seconds: Int) = container.settings.update { it.copy(updateIntervalSec = seconds) }

    fun setZoomHint(value: Int) = container.settings.update { it.copy(zoomHint = value) }

    fun setVibration(value: Boolean) = container.settings.update { it.copy(vibration = value) }

    fun setAutoReconnect(value: Boolean) = container.settings.update { it.copy(autoReconnect = value) }
}
