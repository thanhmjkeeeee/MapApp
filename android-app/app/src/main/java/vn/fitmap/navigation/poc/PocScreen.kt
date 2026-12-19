// Màn hình thử nghiệm P1: kiểm tra kênh Wear Engine, gửi dữ liệu mẫu, đo độ trễ và thông lượng.
package vn.fitmap.navigation.poc

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import vn.fitmap.navigation.R
import vn.fitmap.navigation.settings.AppSettings
import vn.fitmap.navigation.settings.Settings
import vn.fitmap.navigation.watch.LinkState
import vn.fitmap.navigation.watch.PermissionState
import vn.fitmap.navigation.watch.StatsSummary
import vn.fitmap.navigation.watch.WearEngineLink
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PocScreen(
    viewModel: PocViewModel,
    /** Xin quyền vị trí và thông báo của hệ thống. */
    onRequestRuntimePermissions: () -> Unit,
    /** Bắt đầu gửi tọa độ GPS (Activity xin quyền trước nếu thiếu). */
    onStartStream: () -> Unit
) {
    val link by viewModel.link.collectAsState()
    val stats by viewModel.stats.collectAsState()
    val settings by viewModel.settings.collectAsState()
    val session by viewModel.session.collectAsState()
    val ui by viewModel.ui.collectAsState()

    Scaffold(
        topBar = { TopAppBar(title = { Text(stringResource(R.string.poc_title)) }) }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            LinkSection(
                link = link,
                onGrant = viewModel::requestWearPermission,
                onFind = viewModel::findWatch,
                onPing = viewModel::ping
            )
            SendSection(
                ui = ui,
                session = session,
                onTextChange = viewModel::setText,
                onSendText = viewModel::sendText,
                onSendMap = viewModel::sendSampleMap,
                onStartStream = onStartStream,
                onStopStream = viewModel::stopStream,
                onRequestRuntimePermissions = onRequestRuntimePermissions
            )
            StatsSection(
                stats = stats,
                ui = ui,
                onExport = viewModel::exportCsv,
                onReset = viewModel::resetStats
            )
            SettingsSection(
                settings = settings,
                onSync = viewModel::setSyncEnabled,
                onInterval = viewModel::setUpdateInterval,
                onZoom = viewModel::setZoomHint,
                onVibration = viewModel::setVibration,
                onReconnect = viewModel::setAutoReconnect
            )
            LogSection(lines = session.log)
            Spacer(Modifier.height(24.dp))
        }
    }
}

@Composable
private fun SectionCard(title: String, content: @Composable () -> Unit) {
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Text(title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
            content()
        }
    }
}

@Composable
private fun InfoRow(label: String, value: String, isError: Boolean = false) {
    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.Top) {
        Text(
            label,
            modifier = Modifier.weight(0.45f),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        Spacer(Modifier.width(8.dp))
        Text(
            value,
            modifier = Modifier.weight(0.55f),
            style = MaterialTheme.typography.bodyMedium,
            color = if (isError) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface
        )
    }
}

@Composable
private fun LinkSection(link: LinkState, onGrant: () -> Unit, onFind: () -> Unit, onPing: () -> Unit) {
    SectionCard(stringResource(R.string.section_link)) {
        InfoRow(
            stringResource(R.string.label_health),
            stringResource(if (link.healthInstalled) R.string.health_installed else R.string.health_missing),
            isError = !link.healthInstalled
        )
        InfoRow(
            stringResource(R.string.label_wear_permission),
            stringResource(
                when (link.permission) {
                    PermissionState.GRANTED -> R.string.permission_granted
                    PermissionState.DENIED -> R.string.permission_denied
                    PermissionState.UNKNOWN -> R.string.permission_unknown
                }
            ),
            isError = link.permission == PermissionState.DENIED
        )
        val deviceName = link.deviceName
        InfoRow(
            stringResource(R.string.label_device),
            when {
                deviceName == null -> stringResource(R.string.device_none)
                link.connected -> stringResource(R.string.device_connected, deviceName)
                else -> stringResource(R.string.device_disconnected, deviceName)
            },
            isError = deviceName != null && !link.connected
        )
        InfoRow(
            stringResource(R.string.label_receiver),
            stringResource(if (link.receiverRegistered) R.string.receiver_registered else R.string.receiver_not_registered)
        )
        InfoRow(
            stringResource(R.string.label_peer),
            stringResource(if (link.peerConfigured) R.string.peer_configured else R.string.peer_missing),
            isError = !link.peerConfigured
        )
        val pingCode = link.lastPingCode
        val pingMs = link.lastPingMs ?: 0L
        val pingText = if (pingCode == null) {
            stringResource(R.string.ping_none)
        } else {
            val template = when (pingCode) {
                WearEngineLink.PING_NOT_INSTALLED -> R.string.ping_not_installed
                WearEngineLink.PING_NOT_RUNNING -> R.string.ping_not_running
                WearEngineLink.PING_RUNNING -> R.string.ping_running
                else -> R.string.ping_other
            }
            stringResource(template, pingCode, pingMs)
        }
        InfoRow(stringResource(R.string.label_ping), pingText)
        val error = link.lastError
        if (error != null) InfoRow(stringResource(R.string.label_error), error, isError = true)

        Button(onClick = onGrant, modifier = Modifier.fillMaxWidth(), enabled = link.healthInstalled) {
            Text(stringResource(R.string.btn_grant_wear))
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(
                onClick = onFind,
                modifier = Modifier.weight(1f),
                enabled = link.permission == PermissionState.GRANTED
            ) {
                Text(stringResource(R.string.btn_find_watch))
            }
            OutlinedButton(onClick = onPing, modifier = Modifier.weight(1f), enabled = link.connected) {
                Text(stringResource(R.string.btn_ping))
            }
        }
    }
}

@Composable
private fun SendSection(
    ui: PocUiState,
    session: SessionState,
    onTextChange: (String) -> Unit,
    onSendText: () -> Unit,
    onSendMap: () -> Unit,
    onStartStream: () -> Unit,
    onStopStream: () -> Unit,
    onRequestRuntimePermissions: () -> Unit
) {
    SectionCard(stringResource(R.string.section_send)) {
        OutlinedTextField(
            value = ui.text,
            onValueChange = onTextChange,
            modifier = Modifier.fillMaxWidth(),
            label = { Text(stringResource(R.string.field_text)) },
            singleLine = true
        )
        Button(onClick = onSendText, modifier = Modifier.fillMaxWidth()) {
            Text(stringResource(R.string.btn_send_text))
        }
        Button(onClick = onSendMap, modifier = Modifier.fillMaxWidth()) {
            Text(stringResource(R.string.btn_send_map))
        }
        if (session.streaming) {
            Button(onClick = onStopStream, modifier = Modifier.fillMaxWidth()) {
                Text(stringResource(R.string.btn_stream_stop))
            }
        } else {
            Button(onClick = onStartStream, modifier = Modifier.fillMaxWidth()) {
                Text(stringResource(R.string.btn_stream_start))
            }
        }
        HorizontalDivider()
        InfoRow(
            stringResource(R.string.label_location_permission),
            stringResource(if (ui.locationGranted) R.string.permission_granted else R.string.permission_denied),
            isError = !ui.locationGranted
        )
        InfoRow(
            stringResource(R.string.label_notification_permission),
            stringResource(if (ui.notificationsGranted) R.string.permission_granted else R.string.permission_denied)
        )
        InfoRow(
            stringResource(R.string.label_gps),
            stringResource(if (ui.gpsEnabled) R.string.gps_on else R.string.gps_off),
            isError = !ui.gpsEnabled
        )
        if (!ui.locationGranted || !ui.notificationsGranted) {
            OutlinedButton(onClick = onRequestRuntimePermissions, modifier = Modifier.fillMaxWidth()) {
                Text(stringResource(R.string.btn_grant_runtime))
            }
        }
        Text(
            stringResource(R.string.background_location_note),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        HorizontalDivider()
        val routeId = session.routeId
        InfoRow(
            stringResource(R.string.label_stream),
            when {
                !session.streaming -> stringResource(R.string.stream_idle)
                session.waitingForGps || routeId == null -> stringResource(R.string.stream_waiting)
                else -> stringResource(R.string.stream_running, routeId)
            }
        )
        val fix = session.lastFix
        InfoRow(
            stringResource(R.string.label_fix),
            if (fix == null) stringResource(R.string.fix_none)
            else stringResource(
                R.string.fix_value,
                String.format(Locale.US, "%.6f", fix.lat),
                String.format(Locale.US, "%.6f", fix.lon),
                Math.round(fix.accuracyM),
                Math.round(fix.speedKmh)
            )
        )
        InfoRow(stringResource(R.string.label_lu_count), session.locationUpdates.toString())
        InfoRow(
            stringResource(R.string.label_watch_message),
            session.lastWatchMessage ?: stringResource(R.string.watch_message_none)
        )
    }
}

@Composable
private fun StatsSection(stats: StatsSummary, ui: PocUiState, onExport: () -> Unit, onReset: () -> Unit) {
    SectionCard(stringResource(R.string.section_stats)) {
        InfoRow(stringResource(R.string.label_frames), stats.frames.toString())
        InfoRow(stringResource(R.string.label_frames_ok), stats.okFrames.toString())
        InfoRow(stringResource(R.string.label_failures), stats.failures.toString(), isError = stats.failures > 0)
        InfoRow(stringResource(R.string.label_bytes), stats.bytes.toString())
        InfoRow(stringResource(R.string.label_latency_min), stringResource(R.string.value_ms, stats.minLatencyMs))
        InfoRow(stringResource(R.string.label_latency_avg), stringResource(R.string.value_ms, stats.avgLatencyMs))
        InfoRow(stringResource(R.string.label_latency_max), stringResource(R.string.value_ms, stats.maxLatencyMs))
        InfoRow(
            stringResource(R.string.label_throughput),
            stringResource(R.string.value_bytes_per_second, stats.bytesPerSecond)
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(onClick = onExport, modifier = Modifier.weight(1f), enabled = stats.frames > 0) {
                Text(stringResource(R.string.btn_export_csv))
            }
            OutlinedButton(onClick = onReset, modifier = Modifier.weight(1f)) {
                Text(stringResource(R.string.btn_reset_stats))
            }
        }
        val path = ui.exportedPath
        val exportError = ui.exportError
        if (path != null) {
            Text(stringResource(R.string.export_done, path), style = MaterialTheme.typography.bodySmall)
        }
        if (exportError != null) {
            Text(
                stringResource(R.string.export_failed, exportError),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.error
            )
        }
    }
}

@Composable
private fun SwitchRow(label: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(label, modifier = Modifier.weight(1f), style = MaterialTheme.typography.bodyLarge)
        Switch(checked = checked, onCheckedChange = onChange)
    }
}

@Composable
private fun ChoiceRow(labels: List<String>, values: List<Int>, selected: Int, onSelect: (Int) -> Unit) {
    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        for (i in values.indices) {
            val value = values[i]
            Row(modifier = Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically) {
                RadioButton(selected = value == selected, onClick = { onSelect(value) })
                Text(labels[i], style = MaterialTheme.typography.bodyMedium)
            }
        }
    }
}

@Composable
private fun SettingsSection(
    settings: Settings,
    onSync: (Boolean) -> Unit,
    onInterval: (Int) -> Unit,
    onZoom: (Int) -> Unit,
    onVibration: (Boolean) -> Unit,
    onReconnect: (Boolean) -> Unit
) {
    SectionCard(stringResource(R.string.section_settings)) {
        SwitchRow(stringResource(R.string.setting_sync), settings.syncEnabled, onSync)
        Text(stringResource(R.string.setting_interval), style = MaterialTheme.typography.bodyLarge)
        val intervalLabels = ArrayList<String>()
        for (seconds in AppSettings.INTERVALS) intervalLabels.add(stringResource(R.string.interval_seconds, seconds))
        ChoiceRow(intervalLabels, AppSettings.INTERVALS, settings.updateIntervalSec, onInterval)
        Text(stringResource(R.string.setting_zoom), style = MaterialTheme.typography.bodyLarge)
        ChoiceRow(
            listOf(
                stringResource(R.string.zoom_near),
                stringResource(R.string.zoom_medium),
                stringResource(R.string.zoom_far)
            ),
            listOf(1, 2, 3),
            settings.zoomHint,
            onZoom
        )
        SwitchRow(stringResource(R.string.setting_vibration), settings.vibration, onVibration)
        SwitchRow(stringResource(R.string.setting_reconnect), settings.autoReconnect, onReconnect)
    }
}

@Composable
private fun LogSection(lines: List<String>) {
    SectionCard(stringResource(R.string.section_log)) {
        if (lines.isEmpty()) {
            Text(stringResource(R.string.log_empty), style = MaterialTheme.typography.bodySmall)
        } else {
            for (line in lines.asReversed()) {
                Text(line, style = MaterialTheme.typography.bodySmall, fontFamily = FontFamily.Monospace)
            }
        }
    }
}
