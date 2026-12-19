// FitMap Probe: Hello World và bộ kiểm tra năng lực trên Watch Fit 4 thật.
// Màn 1: "FitMap" + giờ. Chạm → màn 2: chạy các phép thử, in kết quả thành từng dòng chữ. Chạm lần nữa: chạy lại.
// Mỗi phép thử nằm trong try/catch riêng; một phép thử lỗi không chặn phép thử khác.
import app from '@system.app';
import device from '@system.device';
import brightness from '@system.brightness';
import vibrator from '@system.vibrator';
import { P2pClient } from '../../wearengine/wearengine.js';
import { PHONE_APP_FINGERPRINT, PHONE_APP_PACKAGE_NAME } from '../../common/constants.js';

var CW = 320, CH = 100;     // kích thước canvas trong index.css
var REDRAWS = 10;

var p2p = new P2pClient();
var page = null;
var ctx = null;
var tickTimer = null;
var drawTimer = null;
var lastTapAt = 0;
var startedAt = 0;
var lastTickAt = 0;
var ticks = 0;
var maxGap = 0;
var rxCount = 0;
var rxBytes = 0;
var regState = 'chờ';
var syncMs = 0;
var drawStartAt = 0;
var drawsLeft = 0;
var textOk = false;

function pad2(n) {
  return (n < 10 ? '0' : '') + n;
}

function clockText() {
  var d = new Date();
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
}

// ---------- Canvas: 20 đường × 10 đoạn = 200 đoạn thẳng, 1 cung tròn, 1 dòng chữ có dấu ----------
function drawOnce(shift) {
  var i, j, y;
  ctx.fillStyle = '#16181c';
  ctx.fillRect(0, 0, CW, CH);
  ctx.strokeStyle = '#727985';
  ctx.lineWidth = 3;
  for (i = 0; i < 20; i++) {
    y = 3 + i * 4;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (j = 1; j <= 10; j++) ctx.lineTo(j * 32, y + ((j + i + shift) % 2 ? 6 : 0));
    ctx.stroke();
  }
  ctx.strokeStyle = '#2b8cff';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(40, 50, 20, 0, 6.2832);
  ctx.stroke();
  try {
    ctx.font = '18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('Đường Láng', 190, 58);
    textOk = true;
  } catch (e) {
    textOk = false;
  }
}

function onDrawTimer() {
  try {
    drawOnce(drawsLeft);
  } catch (e) {
    drawsLeft = 0;
    page.canvasLine = 'Vẽ x10: lỗi khi vẽ theo hẹn giờ';
  }
  drawsLeft--;
  if (drawsLeft <= 0) {
    if (drawTimer !== null) {
      clearInterval(drawTimer);
      drawTimer = null;
    }
    if (drawsLeft === 0) {
      page.canvasLine = 'Vẽ x10: liền ' + syncMs + ', hẹn ' + (Date.now() - drawStartAt) + ' ms';
    }
  }
}

function probeCanvas() {
  var i, t0;
  try {
    ctx = page.$refs.cv.getContext('2d');
  } catch (e) {
    ctx = null;
  }
  if (!ctx) {
    page.canvasLine = 'Vẽ x10: không lấy được context';
    return;
  }
  // (a) 10 lần vẽ liền nhau: thời gian phát lệnh vẽ.
  try {
    t0 = Date.now();
    for (i = 0; i < REDRAWS; i++) drawOnce(i);
    syncMs = Date.now() - t0;
    page.canvasLine = 'Vẽ x10: liền ' + syncMs + ', hẹn ...';
  } catch (e) {
    page.canvasLine = 'Vẽ x10: lỗi khi vẽ';
    return;
  }
  // (b) 10 lần vẽ theo setInterval 50 ms: lý tưởng 500 ms; lớn hơn nhiều = màn hình vẽ không kịp.
  if (drawTimer === null) {
    drawsLeft = REDRAWS;
    drawStartAt = Date.now();
    drawTimer = setInterval(onDrawTimer, 50);
  }
  probeCanvasApi();
}

// Các lệnh canvas không có trong tài liệu: fill() được gọi thử; các lệnh khác chỉ kiểm tra có tồn tại.
function probeCanvasApi() {
  var fill = 'không';
  try {
    ctx.fillStyle = '#ffb84a';
    ctx.beginPath();
    ctx.moveTo(280, 30);
    ctx.lineTo(310, 70);
    ctx.lineTo(250, 70);
    ctx.closePath();
    ctx.fill();
    fill = 'có';
  } catch (e) {
    fill = 'không';
  }
  page.fillLine = 'fill ' + fill + ', chữ canvas ' + (textOk ? 'có' : 'không');
  page.apiLine = has('clearRect', 'clear') + has('rotate', 'rotate') + has('translate', 'transl') + has('drawImage', 'image');
}

// "+" = có hàm này trong context, "-" = không có.
function has(name, label) {
  var ok = false;
  try {
    ok = typeof ctx[name] === 'function';
  } catch (e) {
    ok = false;
  }
  return label + (ok ? '+ ' : '- ');
}

// ---------- Kích thước màn hình: @system.device, gọi sau onShow ----------
function probeScreen() {
  page.screenLine = 'Màn hình: đã gọi';
  try {
    device.getInfo({
      success: function (data) {
        page.screenLine = 'Màn hình: ' + data.windowWidth + 'x' + data.windowHeight + ' ' + data.screenShape +
          ' api ' + data.apiVersion;
      },
      fail: function (data, code) {
        page.screenLine = 'Màn hình: lỗi ' + code;
      }
    });
  } catch (e) {
    page.screenLine = 'Màn hình: không gọi được getInfo';
  }
}

function probeVibrate() {
  page.vibrateLine = 'Rung: đã gọi';
  try {
    vibrator.vibrate({
      mode: 'short',
      success: function () { page.vibrateLine = 'Rung: ok'; },
      fail: function (data, code) { page.vibrateLine = 'Rung: lỗi ' + code; }
    });
  } catch (e) {
    page.vibrateLine = 'Rung: không gọi được';
  }
}

function probeKeepOn() {
  page.keepLine = 'Giữ sáng: đã gọi';
  try {
    brightness.setKeepScreenOn({
      keepScreenOn: true,
      success: function () { page.keepLine = 'Giữ sáng: ok'; },
      fail: function (data, code) { page.keepLine = 'Giữ sáng: lỗi ' + code; }
    });
  } catch (e) {
    page.keepLine = 'Giữ sáng: không gọi được';
  }
}

// Những phần của ngôn ngữ mà shared/*.js cần: JSON, RegExp có hàm thay thế, sort có hàm so sánh, for…in.
function probeJs() {
  var json = 0, re = 0, sort = 0, forin = 0, k, o, a;
  try {
    o = JSON.parse('{"t":"TX","m":"\\u0110\\u01b0\\u1eddng","v":1}');
    json = o.v === 1 && o.m.length === 5 && JSON.stringify({ a: [1] }) === '{"a":[1]}' ? 1 : 0;
  } catch (e) { json = 0; }
  try {
    o = 'aé'.replace(new RegExp('[\\u0080-\\uffff]', 'g'), function (ch) { return '<' + ch.charCodeAt(0) + '>'; });
    re = o === 'a<233>' ? 1 : 0;
  } catch (e) { re = 0; }
  try {
    a = [3, 1, 2];
    a.sort(function (x, y) { return y - x; });
    sort = a[0] === 3 && a[2] === 1 ? 1 : 0;
  } catch (e) { sort = 0; }
  try {
    o = { a: 1, b: 2 };
    for (k in o) forin += o[k];
    delete o.a;
    forin = forin === 3 && o.a === undefined ? 1 : 0;
  } catch (e) { forin = 0; }
  page.jsLine = 'JS: json' + json + ' regex' + re + ' sort' + sort + ' forin' + forin;
}

function runProbes() {
  probeScreen();
  probeVibrate();
  probeKeepOn();
  probeJs();
  probeCanvas();
  showLink();
  showTick();
}

// ---------- Nhịp 1 Hz: số nhịp và khoảng hở lớn nhất giữa hai nhịp (thấy được lúc bộ hẹn giờ bị treo) ----------
function showTick() {
  page.tickLine = 'Nhịp ' + ticks + '/' + Math.round((Date.now() - startedAt) / 1000) + ' s, hở ' + maxGap + ' ms';
}

function onTick() {
  var now = Date.now();
  var gap = now - lastTickAt;
  lastTickAt = now;
  ticks++;
  if (gap > maxGap) maxGap = gap;
  if (page === null) return;
  page.time = clockText();
  if (page.probing) showTick();
}

// ---------- Wear Engine: nhận bản tin ----------
function showLink() {
  page.linkLine = 'WE: đăng ký ' + regState + ', nhận ' + rxCount + ', ' + rxBytes + ' B';
}

var receiver = {
  onSuccess: function () {
    regState = 'ok';
    if (page !== null) showLink();
  },
  onFailure: function () {
    regState = 'lỗi';
    if (page !== null) showLink();
  },
  onReceiveMessage: function (data) {
    var text = '';
    rxCount++;
    if (typeof data === 'string') {
      rxBytes += data.length;
      text = data.substring(0, 24);
    } else if (data && data.isFileType) {
      text = 'tệp ' + data.name;
    }
    if (page !== null) {
      page.lastLine = 'Cuối: ' + text;
      showLink();
    }
  }
};

function register() {
  try {
    p2p.setPeerPkgName(PHONE_APP_PACKAGE_NAME);
    p2p.setPeerFingerPrint(PHONE_APP_FINGERPRINT);
    p2p.registerReceiver(receiver);
  } catch (e) {
    regState = 'không gọi được';
  }
}

var unregisterCallback = { onSuccess: function () {} };

export default {
  data: {
    home: true,
    probing: false,
    time: '',
    screenLine: 'Màn hình: ...',
    canvasLine: 'Vẽ x10: ...',
    fillLine: 'fill ...',
    apiLine: '...',
    vibrateLine: 'Rung: ...',
    keepLine: 'Giữ sáng: ...',
    tickLine: 'Nhịp ...',
    linkLine: 'WE: ...',
    lastLine: 'Cuối: chưa nhận',
    jsLine: 'JS: ...'
  },

  onInit() {
    page = this;
    startedAt = Date.now();
    lastTickAt = startedAt;
    this.time = clockText();
    register();
  },

  onShow() {
    page = this;
    if (tickTimer === null) tickTimer = setInterval(onTick, 1000);
  },

  onDestroy() {
    if (tickTimer !== null) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
    if (drawTimer !== null) {
      clearInterval(drawTimer);
      drawTimer = null;
    }
    try {
      brightness.setKeepScreenOn({ keepScreenOn: false });
    } catch (e) {
      console.info('FitMap Probe: keepScreenOn off fail');
    }
    try {
      p2p.unregisterReceiver(unregisterCallback);
    } catch (e) {
      console.info('FitMap Probe: unregister fail');
    }
    page = null;
    ctx = null;
  },

  onTap() {
    var now = Date.now();
    if (now - lastTapAt < 400) return;
    lastTapAt = now;
    this.home = false;
    this.probing = true;
    runProbes();
  },

  onSwipe(e) {
    if (e && e.direction === 'right') app.terminate();
  }
};
