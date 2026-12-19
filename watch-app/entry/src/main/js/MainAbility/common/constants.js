// Cấu hình của ứng dụng đồng hồ FitMap. Sửa tại đây, không sửa trong shared/.

// Ứng dụng điện thoại ghép đôi qua Wear Engine.
// PHONE_APP_FINGERPRINT: vân tay chứng chỉ ký của ứng dụng Android; thay giá trị giữ chỗ trước khi dựng (README, mục 4).
// Hai giá trị này phải trùng với mục metaData.customizeData.supportLists trong config.json.
export const PHONE_APP_PACKAGE_NAME = 'vn.fitmap.navigation';
export const PHONE_APP_FINGERPRINT = 'YOUR_PHONE_APP_FINGERPRINT';

// Màn hình Watch Fit 4 trong SDK (rộng × cao) và điểm neo mũi tên vị trí.
export const SCREEN_W = 408;
export const SCREEN_H = 480;
export const ANCHOR_X = 204;
export const ANCHOR_Y = 248;

// Mức phóng bản đồ (px/m): xa điểm rẽ và gần điểm rẽ. Trùng với trình mô phỏng.
export const BASE_SCALE = 0.8;
export const NEAR_SCALE = 1.7;

// Chu kỳ vẽ lại bản đồ (ms). 350 ms ≈ 2,9 khung/giây. Giữ trong khoảng 250–500.
export const FRAME_MS = 350;
// Khi vị trí, hướng, mức phóng và dữ liệu bản đồ không đổi: bỏ qua khung hình, chỉ vẽ lại sau khoảng này (ms).
export const STILL_REDRAW_MS = 2000;
// Chu kỳ cập nhật chữ và kiểm tra mất kết nối (ms).
export const TICK_MS = 1000;

// Số ô bản đồ giữ trong bộ nhớ đồng hồ. Không lớn hơn MAX_TILES (16) của shared/watch-state.js.
// Hạ xuống 9 hoặc 6 nếu ứng dụng sập do thiếu bộ nhớ; đồng hồ tự xin lại ô thiếu tại vị trí hiện tại.
export const WATCH_MAX_TILES = 16;
// false: không vẽ tên đường trên bản đồ (giảm cấp phát bộ nhớ mỗi khung hình và số lệnh fillText).
export const MAP_LABELS = true;
// Vùng đặt tên đường trên bản đồ (px từ mép trên): dưới hàng trên, trên khối dưới.
export const LABEL_TOP = 96;
export const LABEL_BOTTOM = 300;

// Nền tối sau hàng trên ở chế độ bản đồ, để tuyến đường không chạy sau chữ:
// một dải ngang cao TOP_BAR_H và một ô sau số tốc độ.
export const TOP_BAR_H = 54;
export const SPEED_BOX_X = 148;
export const SPEED_BOX_W = 112;
export const SPEED_BOX_H = 82;

// Khối thông tin phía dưới ở chế độ bản đồ.
export const BOTTOM_H = 156;
export const BLOCK_BG = '#0a0b0d';
export const ICON_COLOR = '#ffffff';
export const MAP_ICON_X = 44;
export const MAP_ICON_Y = 336;
export const MAP_ICON_SIZE = 60;
export const MAP_ICON_LINE = 6;
// Biểu tượng rẽ ở chế độ chỉ hướng rẽ.
export const MIN_ICON_X = 119;
export const MIN_ICON_Y = 72;
export const MIN_ICON_SIZE = 170;
export const MIN_ICON_LINE = 16;

// Bỏ qua lần chạm thứ hai trong khoảng này (canvas và khung ngoài cùng nhận một lần chạm).
export const TAP_DEBOUNCE_MS = 400;
// Gửi lại SYNC_REQUEST khi chưa kết nối hoặc mất kết nối.
export const SYNC_RETRY_MS = 10000;
// Giữ sáng màn hình thêm bao lâu sau khi mất kết nối.
export const KEEP_ON_AFTER_LOST_MS = 60000;
// Số ký tự tối đa của bản tin thử TX hiển thị ở màn hình chờ.
export const NOTE_MAX = 80;

// Dải nền đen sau chữ của màn hình trạng thái khi phía sau có bản đồ mờ.
export const STATE_BAND_Y = 138;
export const STATE_BAND_H = 172;

// Bảng màu bản đồ mờ dùng ở màn hình Đang tính lại tuyến đường và Mất kết nối
// (bằng 30 % độ sáng của WATCH_THEME; canvas của Lite Wearable không có độ trong suốt đã kiểm chứng).
export const DIM_THEME = {
  bg: '#070708',
  minor: '#0f1113',
  secondary: '#16181a',
  main: '#222428',
  route: '#0d2a4d',
  routeDone: '#08111e',
  turn: '#4d4d4d',
  marker: '#0d2a4d',
  markerEdge: '#4d4d4d',
  label: '#343638',
  labelBg: '#070708'
};
