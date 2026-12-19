import org.jetbrains.kotlin.gradle.dsl.JvmTarget

// Lõi thuần Kotlin/JVM: giao thức, hình học, dẫn đường, đồng bộ đồng hồ, nguồn bản đồ.
// Không phụ thuộc Android để chạy test trên JVM thường.
plugins {
    alias(libs.plugins.kotlin.jvm)
}

java {
    sourceCompatibility = JavaVersion.VERSION_11
    targetCompatibility = JavaVersion.VERSION_11
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_11)
    }
}

dependencies {
    testImplementation(libs.junit)
}

tasks.test {
    useJUnit()
    // Bộ vector dùng chung với bản JS, nằm ở gốc kho mã.
    val vectors = rootProject.file("../shared/protocol/test-vectors.json")
    inputs.file(vectors)
    systemProperty("fitmap.vectors", vectors.absolutePath)
    testLogging {
        events("failed", "skipped")
        showStandardStreams = true
    }
}
