// Trang duy nhất của ứng dụng đồng hồ FitMap.
// Nhận bản tin từ điện thoại qua Wear Engine → shared/watch-state.js → vẽ bằng shared/watch-renderer.js.
// Cách dùng máy trạng thái và bộ vẽ theo đúng renderWatch() của simulator/src/main.js.
// Trạng thái chạy để ở biến mức mô-đun, không để trong `data`, để khung giao diện không theo dõi các mảng lớn.
import app from '@system.app';
import brightness from '@system.brightness';
import vibrator from '@system.vibrator';
import { P2pClient, Message, Builder } from '../../wearengine/wearengine.js';
import { T, DEFAULT_MAX_FRAME, createAssembler, encodeMessage } from '../../shared/codec.js';
import { createWatchState, SCREEN, MAX_TILES } from '../../shared/watch-state.js';
import { drawWatchMap, pointAt, autoScale } from '../../shared/watch-renderer.js';
import { bearing, angleDiff } from '../../shared/geo.js';
import {
  PHONE_APP_PACKAGE_NAME, PHONE_APP_FINGERPRINT, SCREEN_W, SCREEN_H, ANCHOR_X, ANCHOR_Y,
  BASE_SCALE, NEAR_SCALE, FRAME_MS, TICK_MS, WATCH_MAX_TILES, MAP_LABELS, LABEL_TOP, LABEL_BOTTOM,
  BOTTOM_H, BLOCK_BG, ICON_COLOR, MAP_ICON_X, MAP_ICON_Y, MAP_ICON_SIZE, MAP_ICON_LINE,
  MIN_ICON_X, MIN_ICON_Y, MIN_ICON_SIZE, MIN_ICON_LINE, TAP_DEBOUNCE_MS, SYNC_RETRY_MS, STILL_REDRAW_MS,
  KEEP_ON_AFTER_LOST_MS, NOTE_MAX, DIM_THEME, TOP_BAR_H, SPEED_BOX_X, SPEED_BOX_W, SPEED_BOX_H,
  STATE_BAND_Y, STATE_BAND_H
} from '../../common/constants.js';
import { formatDistance, clockText, instructionText, summaryText } from '../../common/format.js';
import { drawTurnIcon } from '../../common/turn-icons.js';

// Chữ của từng màn hình trạng thái: [tiêu đề, dòng phụ]. Trùng với STATE_TEXT của trình mô phỏng.
var STATE_TEXT = {
  DISCONNECTED: ['Chưa kết nối điện thoại', 'Mở FitMap trên điện thoại'],
  IDLE: ['Chờ bắt đầu hành trình', 'Chọn điểm đến trên điện thoại'],
  LOCATING: ['Đang định vị GPS', 'Giữ điện thoại ở nơi thoáng'],
  RECALCULATING: ['Đang tính lại tuyến đường', ''],
  LINK_LOST: ['Mất kết nối', 'Đang chờ điện thoại'],
  ARRIVED: ['Đã đến điểm đích', ''],
  ENDED: ['Kết thúc hành trình', 'Chạm để về màn hình chờ']
};

// Kiểu hiển thị của canvas.
var KIND_STATE = 0;   // màn hình trạng thái, nền đen hoặc bản đồ mờ
var KIND_MAP = 1;     // đang dẫn đường, chế độ bản đồ
var KIND_MIN = 2;     // đang dẫn đường, chế độ chỉ hướng rẽ

var p2p = new P2pClient();
var outMessage = new Message();
var outBuilder = new Builder();

var st = createWatchState();
var asm = createAssembler();

var page = null;        // đối tượng trang khi trang còn sống
var ctx = null;         // ngữ cảnh 2D của canvas
var visible = false;
var shownOnce = false;
var tickTimer = null;
var frameTimer = null;
var mode = 'map';       // 'map' | 'turn'
var heading = 0;
var scale = BASE_SCALE;
var snapView = true;    // true: lần vẽ kế tiếp đặt thẳng hướng và mức phóng, không làm mượt
var staticKey = '';     // nội dung canvas tĩnh đang hiển thị
var redraw = 0;         // số lần còn phải vẽ lại canvas tĩnh
var keepOn = false;
var lastTapAt = 0;
var lastSyncAt = -1e9;
var regFailed = false;
var noteText = '';
var counters = { rx: 0, tx: 0, txFail: 0, drawError: 0, frames: 0, skipped: 0, segs: 0 };
// Khung hình bản đồ vẽ gần nhất: dùng để bỏ qua lần vẽ khi không có gì đổi (ví dụ đang dừng đèn đỏ).
var last = { x: 0, y: 0, heading: 0, scale: 0, tiles: -1, sign: null, routeId: null, hasRoute: false, at: -1e9 };

// Tham số vẽ bản đồ, dùng lại cho mọi khung hình.
var view = {
  W: SCREEN_W, H: SCREEN_H, cx: ANCHOR_X, cy: ANCHOR_Y,
  x: 0, y: 0, along: 0, heading: 0, scale: BASE_SCALE,
  caps: { fill: false, text: true },
  labels: MAP_LABELS, labelTop: LABEL_TOP, labelBottom: LABEL_BOTTOM,
  theme: null
};

// Bản tin giả dùng để ghi nhận "điện thoại còn kết nối" khi nhận bản tin thử TX.
var ALIVE = { t: T.CONNECTION_STATUS, gps: 1 };
var KEEP_ON = { keepScreenOn: true, success: noop, fail: onKeepFail };
var KEEP_OFF = { keepScreenOn: false, success: noop, fail: onKeepFail };
var VIBRATE_SHORT = { mode: 'short' };
var VIBRATE_LONG = { mode: 'long' };

function noop() {}

function onKeepFail() {
  console.info('FitMap: setKeepScreenOn fail');
}

// ---------- Wear Engine ----------
var sendCallback = {
  onSuccess: noop,
  onFailure: function () { counters.txFail++; },
  onSendResult: noop,
  onSendProgress: noop
};

var receiver = {
  onSuccess: function () {
    regFailed = false;
    requestSync(Date.now());
  },
  onFailure: function () {
    regFailed = true;
  },
  onReceiveMessage: function (data) {
    onFrame(data);
  }
};

var unregisterCallback = { onSuccess: noop };

function sendMsg(msg) {
  try {
    var frames = encodeMessage(msg, 'w', DEFAULT_MAX_FRAME);
    for (var i = 0; i < frames.length; i++) {
      outBuilder.setDescription(frames[i]);
      outMessage.builder = outBuilder;
      p2p.send(outMessage, sendCallback);
      counters.tx++;
    }
  } catch (e) {
    counters.txFail++;
  }
}

// Xin điện thoại gửi lại toàn bộ trạng thái (NS → RD → MD).
function requestSync(now) {
  lastSyncAt = now;
  sendMsg({ t: T.SYNC_REQUEST, r: st.routeId });
}

function register() {
  try {
    p2p.setPeerPkgName(PHONE_APP_PACKAGE_NAME);
    p2p.setPeerFingerPrint(PHONE_APP_FINGERPRINT);
    p2p.registerReceiver(receiver);
  } catch (e) {
    regFailed = true;
  }
}

// Giữ số ô bản đồ không vượt WATCH_MAX_TILES: bỏ ô xa vị trí hiện tại nhất (cùng quy tắc với watch-state.js).
function limitTiles() {
  if (WATCH_MAX_TILES >= MAX_TILES) return;
  var cx = st.loc ? st.loc.x : 0, cy = st.loc ? st.loc.y : 0;
  while (st.tileCount > WATCH_MAX_TILES) {
    var far = null, farD = -1, key;
    for (key in st.tiles) {
      var t = st.tiles[key];
      var dx = (t.tx + 0.5) * st.tileSize - cx, dy = (t.ty + 0.5) * st.tileSize - cy;
      var d = dx * dx + dy * dy;
      if (d > farD) { farD = d; far = key; }
    }
    if (far === null) return;
    delete st.tiles[far];
    st.tileCount--;
  }
}

// Một khung tin từ điện thoại.
function onFrame(data) {
  if (typeof data !== 'string') return;   // bản tin dạng tệp: không dùng
  var now = Date.now();
  var m = null, out, i;
  counters.rx++;
  regFailed = false;
  try {
    m = asm.feed(data, now);
  } catch (e) {
    m = null;
  }
  if (!m) return;
  if (m.t === 'TX') {
    // Bản tin thử của giai đoạn PoC: {"v":1,"t":"TX","m":"..."} → hiện ở màn hình chờ.
    noteText = typeof m.m === 'string' ? m.m.substring(0, NOTE_MAX) : '';
    st.apply(ALIVE, now);
    // Phản hồi để chứng minh đồng hồ nhận đúng nội dung: {"v":1,"t":"TX","m":"RX <nội dung>","n":<số khung đã nhận>}.
    // Điện thoại chỉ ghi nhật ký khi nhận TX (PocSession.onWatchFrame), không trả lời lại, nên không có vòng lặp.
    sendMsg({ t: 'TX', m: 'RX ' + noteText, n: counters.rx });
  } else {
    if (m.t === T.NAVIGATION_START) snapView = true;
    out = st.apply(m, now);
    limitTiles();
    for (i = 0; i < out.length; i++) sendMsg(out[i]);
  }
  buzz();
  if (visible) refresh(now);
}

// ---------- Rung, giữ sáng ----------
function buzz() {
  var why = st.vibrate;
  if (!why) return;
  st.vibrate = null;
  try {
    vibrator.vibrate(why === 'TURN' ? VIBRATE_SHORT : VIBRATE_LONG);
  } catch (e) {
    console.info('FitMap: vibrate fail');
  }
}

function setKeepOn(on) {
  if (on === keepOn) return;
  keepOn = on;
  try {
    brightness.setKeepScreenOn(on ? KEEP_ON : KEEP_OFF);
  } catch (e) {
    onKeepFail();
  }
}

// ---------- Vẽ ----------
function hasFix() {
  return st.loc !== null && st.loc !== undefined;
}

function kindOf() {
  if (st.screen === SCREEN.NAVIGATING && hasFix()) return mode === 'map' ? KIND_MAP : KIND_MIN;
  return KIND_STATE;
}

// Bản đồ mờ phía sau màn hình Đang tính lại tuyến đường và Mất kết nối.
function dimMapShown() {
  return (st.screen === SCREEN.RECALCULATING || st.screen === SCREEN.LINK_LOST) && hasFix();
}

// Một khung hình bản đồ khi đang dẫn đường. Giữa hai bản tin vị trí, tự nội suy dọc tuyến theo tốc độ (tối đa 1,5 s).
function drawMapFrame(now) {
  if (ctx === null || kindOf() !== KIND_MAP) return;
  var loc = st.loc, route = st.route;
  var x = loc.x, y = loc.y, along = loc.along, target = loc.bearing;
  var dt, p, a, b, turn, want, sign;
  if (route && !loc.off && route.pts.length > 1) {
    dt = (now - loc.at) / 1000;
    if (dt > 1.5) dt = 1.5;
    if (dt < 0) dt = 0;
    along = loc.along + loc.speedKmh / 3.6 * dt;
    p = pointAt(route, along);
    x = p[0]; y = p[1];
    a = route.pts[p[2]]; b = route.pts[p[2] + 1];
    target = bearing(a[0], a[1], b[0], b[1]);
  }
  want = autoScale(st.man ? st.man.distance : null, BASE_SCALE, NEAR_SCALE);
  if (snapView) {
    heading = target;
    scale = want;
    snapView = false;
    last.at = -1e9;
  } else {
    turn = angleDiff(heading, target);
    if (turn > 30) turn = 30;
    if (turn < -30) turn = -30;
    heading += turn;
    scale += (want - scale) * 0.3;
  }
  sign = st.man ? st.man.sign : null;
  if (now - last.at < STILL_REDRAW_MS && last.routeId === st.routeId && last.hasRoute === !!route &&
      last.tiles === st.tileCount && last.sign === sign &&
      Math.abs(x - last.x) < 0.5 && Math.abs(y - last.y) < 0.5 &&
      Math.abs(heading - last.heading) < 0.5 && Math.abs(scale - last.scale) < 0.005) {
    counters.skipped++;
    return;
  }
  last.x = x; last.y = y; last.heading = heading; last.scale = scale;
  last.tiles = st.tileCount; last.sign = sign; last.routeId = st.routeId; last.hasRoute = !!route; last.at = now;
  view.x = x; view.y = y; view.along = along;
  view.heading = heading; view.scale = scale; view.theme = null; view.labels = MAP_LABELS;
  try {
    counters.segs = drawWatchMap(ctx, st, view);
    ctx.fillStyle = BLOCK_BG;
    ctx.fillRect(0, 0, SCREEN_W, TOP_BAR_H);
    ctx.fillRect(SPEED_BOX_X, 0, SPEED_BOX_W, SPEED_BOX_H);
    ctx.fillRect(0, SCREEN_H - BOTTOM_H, SCREEN_W, BOTTOM_H);
    if (st.man) drawTurnIcon(ctx, st.man.sign, MAP_ICON_X, MAP_ICON_Y, MAP_ICON_SIZE, ICON_COLOR, MAP_ICON_LINE);
    counters.frames++;
  } catch (e) {
    counters.drawError++;
  }
}

// Canvas của các màn hình không cần vẽ liên tục. Chỉ vẽ lại khi nội dung đổi.
function drawStatic(kind) {
  if (ctx === null) return;
  var dim = kind === KIND_STATE && dimMapShown();
  var key = kind + '|' + st.screen + '|' + (dim ? 1 : 0) + '|' + (kind === KIND_MIN && st.man ? st.man.sign : '');
  if (key === staticKey && redraw <= 0) return;
  staticKey = key;
  if (redraw > 0) redraw--;
  try {
    if (dim) {
      view.x = st.loc.x; view.y = st.loc.y; view.along = st.loc.along;
      view.heading = heading; view.scale = scale; view.theme = DIM_THEME; view.labels = false;
      drawWatchMap(ctx, st, view);
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, STATE_BAND_Y, SCREEN_W, STATE_BAND_H);
    } else {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
    }
    if (kind === KIND_MIN && st.man) {
      drawTurnIcon(ctx, st.man.sign, MIN_ICON_X, MIN_ICON_Y, MIN_ICON_SIZE, ICON_COLOR, MIN_ICON_LINE);
    }
  } catch (e) {
    counters.drawError++;
  }
}

function onFrameTimer() {
  drawMapFrame(Date.now());
}

function stopFrames() {
  if (frameTimer !== null) {
    clearInterval(frameTimer);
    frameTimer = null;
  }
}

function setText(key, value) {
  if (page[key] !== value) page[key] = value;
}

// Cập nhật chữ, cờ hiển thị, giữ sáng và canvas theo trạng thái hiện tại.
function refresh(now) {
  if (page === null) return;
  var scr = st.screen, kind = kindOf();
  var txt, warn, ok;

  setText('time', clockText(now));
  if (kind === KIND_STATE) {
    txt = STATE_TEXT[scr === SCREEN.NAVIGATING ? SCREEN.LOCATING : scr] || STATE_TEXT.IDLE;
    warn = scr === SCREEN.LINK_LOST || scr === SCREEN.DISCONNECTED;
    ok = scr === SCREEN.ARRIVED;
    setText('title', txt[0]);
    setText('sub', scr === SCREEN.ARRIVED ? st.destination : txt[1]);
    setText('note', scr === SCREEN.IDLE ? noteText : '');
    setText('stWarn', warn);
    setText('stOk', ok);
    setText('stNorm', !warn && !ok);
  } else {
    setText('speed', '' + st.loc.speedKmh);
    setText('dist', st.man ? formatDistance(st.man.distance) : '');
    // Dòng quá dài so với bề rộng màn hình: ở chế độ bản đồ chỉ giữ tên đường (giống trình mô phỏng).
    var line = st.man ? instructionText(st.man.sign, st.man.street) : '';
    if (mode === 'map' && line.length > 24 && st.man.street) line = st.man.street;
    setText('street', line);
    setText('sum', summaryText(st.remainingDistance, st.remainingTime, now));
    setText('stWarn', false);
    setText('stOk', false);
    setText('stNorm', false);
  }
  setText('stateOn', kind === KIND_STATE);
  setText('mapOn', kind === KIND_MAP);
  setText('minOn', kind === KIND_MIN);

  setKeepOn(visible && (scr === SCREEN.LOCATING || scr === SCREEN.NAVIGATING || scr === SCREEN.RECALCULATING ||
    (scr === SCREEN.LINK_LOST && now - st.lastRxAt < KEEP_ON_AFTER_LOST_MS)));

  if (kind === KIND_MAP && visible) {
    staticKey = '';
    if (frameTimer === null) {
      frameTimer = setInterval(onFrameTimer, FRAME_MS);
      last.at = -1e9;
      drawMapFrame(now);
    }
  } else {
    stopFrames();
    if (kind !== KIND_MAP) drawStatic(kind);
  }
}

function onTick() {
  var now = Date.now();
  st.tick(now);
  if (regFailed) register();
  if ((st.screen === SCREEN.DISCONNECTED || st.screen === SCREEN.LINK_LOST) && now - lastSyncAt >= SYNC_RETRY_MS) {
    requestSync(now);
  }
  buzz();
  refresh(now);
}

export default {
  data: {
    time: '',
    speed: '0',
    dist: '',
    street: '',
    sum: '',
    title: STATE_TEXT.DISCONNECTED[0],
    sub: STATE_TEXT.DISCONNECTED[1],
    note: '',
    mapOn: false,
    minOn: false,
    stateOn: true,
    stNorm: false,
    stWarn: true,
    stOk: false
  },

  onInit() {
    page = this;
    register();
  },

  onShow() {
    var now = Date.now();
    page = this;
    visible = true;
    // Như dự án mẫu: đặt lại tên gói và vân tay mỗi lần trang hiện.
    try {
      p2p.setPeerPkgName(PHONE_APP_PACKAGE_NAME);
      p2p.setPeerFingerPrint(PHONE_APP_FINGERPRINT);
    } catch (e) {
      regFailed = true;
    }
    try {
      ctx = this.$refs.map.getContext('2d');
    } catch (e) {
      ctx = null;
    }
    keepOn = false;      // setKeepScreenOn phải gọi lại trong onShow
    snapView = true;
    staticKey = '';
    redraw = 2;          // vẽ lại canvas tĩnh thêm một lần ở nhịp kế tiếp, phòng khi khung đầu chưa hiện
    if (tickTimer === null) tickTimer = setInterval(onTick, TICK_MS);
    st.tick(now);
    // Trang hiện lại sau khi màn hình tắt: dữ liệu có thể đã cũ, xin đồng bộ lại.
    if (shownOnce) requestSync(now);
    shownOnce = true;
    refresh(now);
  },

  onHide() {
    visible = false;
    stopFrames();
    if (tickTimer !== null) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
    setKeepOn(false);
  },

  onDestroy() {
    visible = false;
    stopFrames();
    if (tickTimer !== null) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
    setKeepOn(false);
    try {
      p2p.unregisterReceiver(unregisterCallback);
    } catch (e) {
      console.info('FitMap: unregister fail');
    }
    page = null;
    ctx = null;
  },

  // Chạm: đổi chế độ bản đồ ↔ chỉ hướng rẽ khi đang dẫn đường; về màn hình chờ khi hành trình đã kết thúc.
  onTap() {
    var now = Date.now();
    if (now - lastTapAt < TAP_DEBOUNCE_MS) return;
    lastTapAt = now;
    if (st.screen === SCREEN.NAVIGATING) {
      mode = mode === 'map' ? 'turn' : 'map';
      snapView = true;
    } else if (st.screen === SCREEN.ENDED) {
      st.screen = SCREEN.IDLE;
    }
    refresh(now);
  },

  // Vuốt sang phải: thoát ứng dụng (quy ước của các dự án mẫu).
  onSwipe(e) {
    if (e && e.direction === 'right') app.terminate();
  }
};
