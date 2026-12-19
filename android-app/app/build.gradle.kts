import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

// Khóa bí mật đọc từ local.properties (không đưa lên git). Thiếu tệp hoặc thiếu khóa thì nhận chuỗi rỗng.
val localProps = Properties().apply {
    val f = rootProject.file("local.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

fun secret(name: String): String {
    val raw = localProps.getProperty(name) ?: ""
    return "\"" + raw.trim().replace("\\", "\\\\").replace("\"", "\\\"") + "\""
}

android {
    namespace = "vn.fitmap.navigation"
    compileSdk = 36

    defaultConfig {
        applicationId = "vn.fitmap.navigation"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "0.1.0-p1"

        buildConfigField("String", "VIETMAP_API_KEY", secret("vietmap.apiKey"))
        buildConfigField("String", "WATCH_PKG_NAME", secret("watch.pkgName"))
        buildConfigField("String", "WATCH_FINGERPRINT", secret("watch.fingerprint"))
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }
    kotlinOptions {
        jvmTarget = "11"
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
}

dependencies {
    implementation(project(":core"))

    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.lifecycle.viewmodel.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.material3)
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.huawei.wearengine)

    debugImplementation(libs.androidx.compose.ui.tooling)
}
