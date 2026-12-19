#!/usr/bin/env bash
# Biên dịch và chạy test của mô-đun :core chỉ bằng kotlinc, không cần Gradle, Maven hay Android SDK.
# Dùng khi máy không truy cập được kho Maven. Trên máy thường, dùng `./gradlew :core:test`.
# Cần: JDK 17 trở lên; biến KOTLINC trỏ tới thư mục kotlinc (tải từ trang phát hành của JetBrains/kotlin trên GitHub).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
core="$here/../core"
kc="${KOTLINC:?Đặt KOTLINC=/đường/dẫn/kotlinc}"
out="$(mktemp -d)"
javac -d "$out/shim" "$here"/junit-shim/org/junit/*.java "$here"/junit-shim/Runner.java
"$kc/bin/kotlinc" $(find "$core/src/main/kotlin" -name '*.kt') -d "$out/core.jar"
"$kc/bin/kotlinc" $(find "$core/src/test/kotlin" -name '*.kt') -cp "$out/core.jar:$out/shim" -d "$out/tests.jar"
cd "$core"
java -cp "$out/core.jar:$out/tests.jar:$out/shim:$kc/lib/kotlin-stdlib.jar" Runner vn.fitmap.core.ParityTest vn.fitmap.core.MapProviderTest
