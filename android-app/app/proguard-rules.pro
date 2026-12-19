# Bản release hiện tắt minify (isMinifyEnabled = false) nên các quy tắc dưới đây chưa có tác dụng.
# Khi bật minify: giữ nguyên lớp của Wear Engine và thư viện tác vụ HMS mà ứng dụng gọi qua callback.
# Chưa xác minh với tài liệu Huawei: dự án tham chiếu không có quy tắc ProGuard riêng.
-keep class com.huawei.wearengine.** { *; }
-keep class com.huawei.hmf.tasks.** { *; }
-dontwarn com.huawei.**
