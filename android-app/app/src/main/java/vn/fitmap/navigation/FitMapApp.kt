package vn.fitmap.navigation

import android.app.Application
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import vn.fitmap.navigation.location.GpsSource
import vn.fitmap.navigation.poc.PocSession
import vn.fitmap.navigation.settings.AppSettings
import vn.fitmap.navigation.watch.SendStats
import vn.fitmap.navigation.watch.WearEngineLink

/** Các đối tượng sống cùng tiến trình, dùng chung giữa màn hình thử nghiệm và dịch vụ nền. */
class AppContainer(app: Application) {
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    val settings = AppSettings(app)
    val stats = SendStats()
    val link = WearEngineLink(app, BuildConfig.WATCH_PKG_NAME, BuildConfig.WATCH_FINGERPRINT, stats)
    val gps = GpsSource(app)
    val session = PocSession(link, settings)

    init {
        scope.launch { link.incoming.collect { frame -> session.onWatchFrame(frame) } }
        scope.launch { link.reconnected.collect { session.onReconnected() } }
        scope.launch {
            settings.state.map { it.autoReconnect }.distinctUntilChanged().collect { enabled ->
                link.setAutoReconnect(enabled)
            }
        }
    }
}

class FitMapApp : Application() {
    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this)
    }
}
