// Kiểm tra ứng dụng đồng hồ bằng Node, không cần DevEco Studio và không cần đồng hồ.
//   node watch-app/tools/check-page.mjs
// Việc làm:
//   1. Soát HML / CSS / JS của watch-app và watch-probe theo danh sách thành phần, thuộc tính, kiểu dáng,
//      cú pháp đã đối chiếu với dự án mẫu và tài liệu ArkUI.Lite (xem README, mục "Nguồn đối chiếu").
//   2. Chép mã JS của trang vào thư mục tạm, thay các lệnh import '@system.*' và wearengine bằng bản giả,
//      rồi chạy kịch bản: NS → RD → MD → LU (lấy từ shared/protocol/test-vectors.json) trên một canvas giả.
//      Canvas giả ném lỗi khi trang dùng lệnh hoặc thuộc tính ngoài danh sách Lite Wearable hỗ trợ.
// Giới hạn: chỉ kiểm tra logic JS. Không kiểm tra được việc dựng HAP, bố cục thật, phông chữ, bộ nhớ, Wear Engine thật.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const APP = join(ROOT, 'watch-app');
const PROBE = join(ROOT, 'watch-probe');
const ABILITY = 'entry/src/main/js/MainAbility';
const WEARENGINE_SHA256 = 'fb66264d585c94af9ca96fb58673891f740d36586f22112262f6f7f0acae230b';

const vectors = JSON.parse(readFileSync(join(ROOT, 'shared/protocol/test-vectors.json'), 'utf8'));
const codec = await import(pathToFileURL(join(ROOT, 'shared/codec.js')).href);
const navigator = await import(pathToFileURL(join(ROOT, 'shared/navigator.js')).href);
const renderer = await import(pathToFileURL(join(ROOT, 'shared/watch-renderer.js')).href);

let failed = 0;
const lines = [];
function ok(cond, text, detail) {
  if (!cond) failed++;
  lines.push((cond ? '  ĐẠT   ' : '  LỖI   ') + text + (!cond && detail !== undefined ? ' → ' + detail : ''));
}
function section(title) { lines.push('', title); }
function eq(actual, expected, text) {
  ok(JSON.stringify(actual) === JSON.stringify(expected), text, 'nhận ' + JSON.stringify(actual) + ', cần ' + JSON.stringify(expected));
}

// ====================================================================================================
// 1. Soát tĩnh
// ====================================================================================================
const ALLOWED_TAGS = ['stack', 'text', 'canvas'];
const ALLOWED_ATTRS = ['class', 'ref', 'show', 'onclick', 'onswipe'];
const STYLE_COMMON = ['width', 'height', 'left', 'top', 'background-color'];
const STYLE_BY_TAG = {
  stack: STYLE_COMMON,
  canvas: STYLE_COMMON,
  text: STYLE_COMMON.concat(['color', 'font-size', 'letter-spacing', 'text-align', 'text-overflow'])
};
const ALLOWED_SYSTEM = ['@system.app', '@system.brightness', '@system.vibrator', '@system.device'];
// Cú pháp và hàm ngoài tập ES6 mà Lite Wearable hỗ trợ, hoặc chưa thấy trong dự án mẫu.
const FORBIDDEN_JS = [
  [/\.\.\./, 'spread / rest'], [/\basync\b|\bawait\b/, 'async/await'], [/\byield\b|function\s*\*/, 'generator'],
  [/\bPromise\b/, 'Promise'], [/\bnew\s+(Map|Set|WeakMap|WeakSet|Proxy)\b/, 'Map/Set/Proxy'], [/\bSymbol\b/, 'Symbol'],
  [/\bReflect\b/, 'Reflect'], [/\?\./, 'optional chaining'], [/\?\?/, 'nullish'], [/\*\*/, 'toán tử **'],
  [/\bObject\.(assign|entries|values|fromEntries)\b/, 'Object.assign/entries/values'],
  [/\bArray\.(from|of)\b/, 'Array.from/of'],
  [/\.(includes|padStart|padEnd|startsWith|endsWith|repeat|find|findIndex|flat|flatMap)\s*\(/, 'hàm ES2015+ của String/Array'],
  [/\beval\b|\bimport\s*\(/, 'eval / import()'], [/\brequestAnimationFrame\b|\bdocument\b|\bwindow\b/, 'API trình duyệt']
];

function listFiles(dir, out) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) listFiles(p, out); else out.push(p);
  }
  return out;
}

// Bỏ chú thích và nội dung chuỗi để soát cú pháp không bắt nhầm chữ trong chuỗi.
function stripJs(src) {
  let out = '', i = 0;
  while (i < src.length) {
    const c = src[i], d = src[i + 1];
    if (c === '/' && d === '/') { while (i < src.length && src[i] !== '\n') i++; }
    else if (c === '/' && d === '*') { i = src.indexOf('*/', i + 2) + 2; }
    else if (c === '\'' || c === '"' || c === '`') {
      let j = i + 1;
      while (j < src.length && src[j] !== c) j += src[j] === '\\' ? 2 : 1;
      out += c + c;
      i = j + 1;
    } else { out += c; i++; }
  }
  return out;
}

function lintHml(appName, hml, pageDef) {
  const dataKeys = Object.keys(pageDef.data);
  const classes = {};
  const tagRe = /<(\/?)([a-zA-Z-]+)((?:\s+[a-zA-Z:-]+="[^"]*")*)\s*>/g;
  const stack = [];
  let m, problems = [];
  while ((m = tagRe.exec(hml))) {
    const tag = m[2];
    if (m[1]) { stack.pop(); continue; }
    if (!ALLOWED_TAGS.includes(tag)) problems.push('thẻ <' + tag + '>');
    const parent = stack[stack.length - 1] || null;
    stack.push(tag);
    const attrRe = /([a-zA-Z:-]+)="([^"]*)"/g;
    let a;
    while ((a = attrRe.exec(m[3]))) {
      const name = a[1], value = a[2];
      if (!ALLOWED_ATTRS.includes(name)) problems.push('thuộc tính ' + name + ' trên <' + tag + '>');
      if (name === 'class') {
        for (const c of value.split(/\s+/)) {
          classes[c] = classes[c] || { tags: [], inStack: false };
          classes[c].tags.push(tag);
          if (parent === 'stack') classes[c].inStack = true;
        }
      }
      if (name === 'onclick' || name === 'onswipe') {
        if (typeof pageDef[value] !== 'function') problems.push('hàm xử lý ' + value + ' không có trong trang');
      }
      if (name === 'show') {
        const b = /^\{\{\s*([a-zA-Z]\w*)\s*\}\}$/.exec(value);
        if (!b || !dataKeys.includes(b[1])) problems.push('show="' + value + '"');
      }
    }
  }
  // Ràng buộc dữ liệu trong nội dung thẻ: chỉ {{ tên }} với tên có trong data.
  const bindRe = /\{\{([^}]*)\}\}/g;
  while ((m = bindRe.exec(hml))) {
    const name = m[1].trim();
    if (!/^[a-zA-Z]\w*$/.test(name)) problems.push('biểu thức {{' + m[1] + '}}');
    else if (!dataKeys.includes(name)) problems.push('{{ ' + name + ' }} không có trong data');
  }
  ok(/^\s*<stack[\s>]/.test(hml) && stack.length === 0, appName + ': HML có một gốc <stack>, thẻ đóng mở khớp');
  ok(problems.length === 0, appName + ': HML chỉ dùng ' + ALLOWED_TAGS.join(', ') + ' và ' + ALLOWED_ATTRS.join(', '), problems.join('; '));
  const badKeys = dataKeys.filter((key) => /^[$_]/.test(key) || ['for', 'if', 'show', 'tid'].includes(key));
  ok(badKeys.length === 0, appName + ': tên trong data không bắt đầu bằng $ hoặc _, không trùng từ dành riêng', badKeys.join(', '));
  return classes;
}

function lintCss(appName, css, classes) {
  const problems = [], defined = {};
  const body = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const ruleRe = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = ruleRe.exec(body))) {
    const sel = m[1].trim();
    if (!/^\.[a-z][a-z0-9-]*$/.test(sel)) { problems.push('bộ chọn ' + sel); continue; }
    const cls = sel.slice(1);
    defined[cls] = true;
    const use = classes[cls];
    if (!use) { problems.push('lớp .' + cls + ' không dùng trong HML'); continue; }
    for (const decl of m[2].split(';')) {
      if (!decl.trim()) continue;
      const k = decl.split(':')[0].trim(), v = decl.slice(decl.indexOf(':') + 1).trim();
      for (const tag of use.tags) {
        if (!(STYLE_BY_TAG[tag] || []).includes(k)) problems.push('.' + cls + ': ' + k + ' trên <' + tag + '>');
      }
      let valid;
      if (k === 'width' || k === 'height') valid = /^\d+px$/.test(v) || (v === '100%' && !use.inStack);
      else if (k === 'left' || k === 'top' || k === 'font-size' || k === 'letter-spacing') valid = /^\d+px$/.test(v);
      else if (k === 'color' || k === 'background-color') valid = /^#[0-9a-f]{6}$/.test(v);
      else if (k === 'text-align') valid = ['left', 'center', 'right'].includes(v);
      else if (k === 'text-overflow') valid = ['clip', 'ellipsis'].includes(v);
      else valid = false;
      if (!valid) problems.push('.' + cls + ': ' + k + ': ' + v);
    }
  }
  for (const cls in classes) if (!defined[cls]) problems.push('lớp .' + cls + ' chưa định nghĩa');
  ok(problems.length === 0, appName + ': CSS chỉ dùng bộ chọn lớp, kiểu dáng và giá trị trong danh sách đã đối chiếu', problems.join('; '));

  // Chữ cách mép trái/phải ít nhất 40px (góc bo của màn hình).
  const inset = [];
  ruleRe.lastIndex = 0;
  while ((m = ruleRe.exec(body))) {
    const cls = m[1].trim().slice(1);
    if (!classes[cls] || !classes[cls].tags.includes('text')) continue;
    const left = /left:\s*(\d+)px/.exec(m[2]), width = /width:\s*(\d+)px/.exec(m[2]);
    if (left && (Number(left[1]) < 40 || (width && Number(left[1]) + Number(width[1]) > 408 - 40))) inset.push('.' + cls);
  }
  ok(inset.length === 0, appName + ': mọi ô chữ nằm trong khoảng x = 40…368', inset.join(', '));
}

function lintJs(appName, appRoot) {
  const base = join(appRoot, ABILITY);
  const problems = [], imports = [];
  for (const file of listFiles(base, [])) {
    if (!file.endsWith('.js')) continue;
    const rel = relative(base, file).replace(/\\/g, '/');
    const src = readFileSync(file, 'utf8');
    const importRe = /import\s+(?:[^'"]+?\s+from\s+)?['"]([^'"]+)['"]/g;
    let m;
    while ((m = importRe.exec(src))) {
      const spec = m[1];
      if (rel === 'wearengine/wearengine.js') continue;
      if (spec.startsWith('@')) {
        if (!ALLOWED_SYSTEM.includes(spec)) problems.push(rel + ': import ' + spec);
        imports.push(spec);
      } else if (!spec.endsWith('.js') || !existsSync(join(dirname(file), spec))) {
        problems.push(rel + ': import ' + spec + ' không tồn tại');
      }
    }
    if (rel.startsWith('wearengine/') || rel.startsWith('shared/')) continue;
    const code = stripJs(src);
    for (const [re, name] of FORBIDDEN_JS) if (re.test(code)) problems.push(rel + ': ' + name);
  }
  ok(problems.length === 0, appName + ': JS chỉ import mô-đun đã đối chiếu, không dùng cú pháp ngoài tập ES6 của Lite Wearable', problems.join('; '));
  return imports;
}

function lintProject(appName, appRoot, bundleName, pageDef) {
  const base = join(appRoot, ABILITY);
  const config = JSON.parse(readFileSync(join(appRoot, 'entry/src/main/config.json'), 'utf8'));
  eq(config.app.bundleName, bundleName, appName + ': bundleName');
  eq(config.module.deviceType, ['liteWearable'], appName + ': deviceType');
  eq(config.module.js[0].pages, ['pages/index/index'], appName + ': trang chủ pages/index/index');
  const constants = readFileSync(join(base, 'common/constants.js'), 'utf8');
  const pkg = /PHONE_APP_PACKAGE_NAME = '([^']*)'/.exec(constants)[1];
  const fp = /PHONE_APP_FINGERPRINT = '([^']*)'/.exec(constants)[1];
  eq(pkg, 'vn.fitmap.navigation', appName + ': PHONE_APP_PACKAGE_NAME');
  eq(config.module.metaData.customizeData[0].value, pkg + ':' + fp, appName + ': supportLists trong config.json trùng constants.js');
  const hash = createHash('sha256').update(readFileSync(join(base, 'wearengine/wearengine.js'))).digest('hex');
  eq(hash, WEARENGINE_SHA256, appName + ': wearengine.js giữ nguyên bản gốc');
  for (const f of ['build-profile.json5', 'hvigorfile.ts', 'oh-package.json5', 'hvigor/hvigor-config.json5', 'entry/build-profile.json5',
    'entry/hvigorfile.ts', 'entry/oh-package.json5', 'entry/src/main/resources/base/element/string.json',
    'entry/src/main/resources/base/media/icon.png', ABILITY + '/app.js', ABILITY + '/i18n/en-US.json']) {
    if (!existsSync(join(appRoot, f))) ok(false, appName + ': thiếu tệp ' + f);
  }
  const classes = lintHml(appName, readFileSync(join(base, 'pages/index/index.hml'), 'utf8'), pageDef);
  lintCss(appName, readFileSync(join(base, 'pages/index/index.css'), 'utf8'), classes);
  lintJs(appName, appRoot);
}

// ====================================================================================================
// 2. Môi trường giả: đồng hồ, bộ hẹn giờ, canvas, mô-đun hệ thống, Wear Engine
// ====================================================================================================
const real = { now: Date.now, setInterval, clearInterval, setTimeout, clearTimeout };
const clock = { now: Date.UTC(2026, 11, 17, 1, 0, 0), timers: new Map(), nextId: 1 };
function installClock() {
  Date.now = () => clock.now;
  globalThis.setInterval = (fn, ms) => { const id = clock.nextId++; clock.timers.set(id, { fn, ms, next: clock.now + ms, repeat: true }); return id; };
  globalThis.setTimeout = (fn, ms) => { const id = clock.nextId++; clock.timers.set(id, { fn, ms, next: clock.now + (ms || 0), repeat: false }); return id; };
  globalThis.clearInterval = globalThis.clearTimeout = (id) => { clock.timers.delete(id); };
}
function restoreClock() {
  Date.now = real.now;
  Object.assign(globalThis, { setInterval: real.setInterval, clearInterval: real.clearInterval, setTimeout: real.setTimeout, clearTimeout: real.clearTimeout });
}
function advance(ms) {
  const end = clock.now + ms;
  for (;;) {
    let due = null, dueId = 0;
    for (const [id, t] of clock.timers) if (t.next <= end && (!due || t.next < due.next)) { due = t; dueId = id; }
    if (!due) break;
    clock.now = due.next;
    if (due.repeat) due.next += due.ms; else clock.timers.delete(dueId);
    due.fn();
  }
  clock.now = end;
}

const CANVAS_METHODS = ['fillRect', 'strokeRect', 'fillText', 'beginPath', 'moveTo', 'lineTo', 'closePath', 'stroke', 'arc', 'rect'];
const CANVAS_PROPS = ['fillStyle', 'strokeStyle', 'lineWidth', 'font', 'textAlign'];
// strict = true: ném lỗi với mọi tên ngoài danh sách (dùng cho watch-app).
// strict = false: tên ngoài danh sách trả undefined như một đối tượng thật (watch-probe cần dò typeof và gọi thử fill()).
function makeCanvas(strict) {
  const cv = { ops: {}, total: 0, frames: [], bad: [], props: {}, log: null };
  for (const name of CANVAS_METHODS) cv.ops[name] = 0;
  function checkNumbers(name, args, n) {
    for (let i = 0; i < n; i++) {
      if (typeof args[i] !== 'number' || !isFinite(args[i])) throw new Error('canvas.' + name + ': tham số ' + i + ' = ' + args[i]);
    }
  }
  const fns = {};
  for (const name of CANVAS_METHODS) {
    fns[name] = function () {
      const args = Array.prototype.slice.call(arguments);
      if (name === 'fillText') { if (typeof args[0] !== 'string') throw new Error('canvas.fillText: không phải chuỗi'); checkNumbers(name, args.slice(1), 2); }
      else if (name === 'arc') { checkNumbers(name, args, 5); if (args[2] <= 0) throw new Error('canvas.arc: bán kính ' + args[2]); }
      else if (name === 'fillRect' || name === 'strokeRect' || name === 'rect') checkNumbers(name, args, 4);
      else if (name === 'moveTo' || name === 'lineTo') checkNumbers(name, args, 2);
      cv.ops[name]++;
      cv.total++;
      if (name === 'fillRect' && args[0] === 0 && args[1] === 0 && args[2] >= 300 && args[3] >= 90) cv.frames.push({ at: clock.now, color: cv.props.fillStyle });
      if (cv.log) cv.log.push([name].concat(args));
    };
  }
  cv.ctx = new Proxy({}, {
    get(_, key) {
      if (typeof key !== 'string') return undefined;
      if (fns[key]) return fns[key];
      if (CANVAS_PROPS.includes(key)) return cv.props[key];
      if (strict) { cv.bad.push(key); throw new Error('canvas: đọc "' + key + '" ngoài danh sách cho phép'); }
      return undefined;
    },
    set(_, key, value) {
      if (!CANVAS_PROPS.includes(key)) { cv.bad.push(String(key)); throw new Error('canvas: gán "' + String(key) + '" ngoài danh sách cho phép'); }
      if ((key === 'fillStyle' || key === 'strokeStyle') && !/^#[0-9a-f]{6}$/i.test(value)) throw new Error('canvas: màu ' + value + ' không ở dạng #rrggbb');
      if (key === 'lineWidth' && !(typeof value === 'number' && value > 0 && isFinite(value))) throw new Error('canvas: lineWidth ' + value);
      if (key === 'font' && !/^\d+px (sans-serif|serif|monospace)$/.test(value)) throw new Error('canvas: font ' + value);
      if (key === 'textAlign' && !['left', 'center', 'right'].includes(value)) throw new Error('canvas: textAlign ' + value);
      cv.props[key] = value;
      if (cv.log) cv.log.push(['=' + key, value]);
      return true;
    }
  });
  return cv;
}

const STUBS = {
  'system.app.js': 'export default { terminate() { globalThis.__fitmap.calls.push(["terminate"]); } };\n',
  'system.brightness.js': 'export default { setKeepScreenOn(o) { globalThis.__fitmap.calls.push(["keepScreenOn", o.keepScreenOn]); if (o.success) o.success(); } };\n',
  'system.vibrator.js': 'export default { vibrate(o) { globalThis.__fitmap.calls.push(["vibrate", o.mode]); if (o.success) o.success(); } };\n',
  'system.device.js': 'export default { getInfo(o) { o.success({ windowWidth: 408, windowHeight: 480, screenShape: "rect", apiVersion: 9 }); } };\n',
  'wearengine.js': [
    'const S = globalThis.__fitmap;',
    'export class P2pClient {',
    '  setPeerPkgName(n) { S.we.pkg = n; }',
    '  setPeerFingerPrint(f) { S.we.fingerprint = f; }',
    '  registerReceiver(r) { S.we.receiver = r; S.we.registered++; }',
    '  unregisterReceiver(r) { S.we.receiver = null; S.we.unregistered++; r.onSuccess(); }',
    '  send(message, cb) { S.we.sent.push(message.getData()); cb.onSuccess(); cb.onSendResult({ code: 207 }); cb.onSendProgress("100%"); }',
    '}',
    'export class Builder { setDescription(d) { this.messageInfo = d; this.messageType = 0; } }',
    'export class Message { getData() { return this.builder.messageInfo; } getType() { return this.builder.messageType; } }',
    'export class PeerDeviceClient {}',
    ''
  ].join('\n')
};

// Chép MainAbility vào thư mục tạm, thay import hệ thống bằng bản giả, nạp trang.
async function loadPage(appRoot, patch) {
  const dir = mkdtempSync(join(tmpdir(), 'fitmap-check-'));
  const src = join(appRoot, ABILITY);
  cpSync(src, join(dir, 'app'), { recursive: true });
  mkdirSync(join(dir, 'stubs'));
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}\n');
  for (const name in STUBS) writeFileSync(join(dir, 'stubs', name), STUBS[name]);
  const stubUrl = (name) => pathToFileURL(join(dir, 'stubs', name)).href;
  for (const file of listFiles(join(dir, 'app'), [])) {
    if (!file.endsWith('.js')) continue;
    let code = readFileSync(file, 'utf8');
    code = code.replace(/from\s+['"]@system\.([a-z]+)['"]/g, (_, n) => 'from \'' + stubUrl('system.' + n + '.js') + '\'');
    code = code.replace(/from\s+['"][./]*\/wearengine\/wearengine\.js['"]/g, 'from \'' + stubUrl('wearengine.js') + '\'');
    if (patch) code = patch(relative(join(dir, 'app'), file).replace(/\\/g, '/'), code);
    writeFileSync(file, code);
  }
  globalThis.__fitmap = { calls: [], we: { pkg: null, fingerprint: null, receiver: null, registered: 0, unregistered: 0, sent: [] } };
  const env = globalThis.__fitmap;
  const mod = await import(pathToFileURL(join(dir, 'app/pages/index/index.js')).href);
  return { dir, mod, env, pageDef: mod.default };
}

// Đối tượng trang như khung ArkUI.Lite cấp: các khóa của data nằm ngay trên `this`, kèm $refs.
function makeVm(pageDef, refName, canvas) {
  const data = JSON.parse(JSON.stringify(pageDef.data));
  const target = Object.create(pageDef);
  Object.assign(target, data);
  target.$refs = {};
  target.$refs[refName] = { getContext(type) { if (type !== '2d') throw new Error('getContext(' + type + ')'); return canvas.ctx; } };
  const info = { writes: 0, unknown: [] };
  const vm = new Proxy(target, {
    set(t, key, value) {
      if (!(key in data)) info.unknown.push(String(key)); else info.writes++;
      t[key] = value;
      return true;
    }
  });
  return { vm, info };
}

function appDebugPatch(rel, code) {
  if (rel === 'pages/index/index.js') return code + '\nexport var __debug = { st: st, counters: counters };\n';
  return code;
}

// ====================================================================================================
// 3. Kịch bản watch-app
// ====================================================================================================
async function runApp() {
  const app = await loadPage(APP, appDebugPatch);
  const { env, pageDef } = app;
  const st = app.mod.__debug.st, counters = app.mod.__debug.counters;
  lintProject('watch-app', APP, 'vn.fitmap.watch', pageDef);

  section('watch-app: mô-đun dùng chung và chữ hiển thị');
  let same = true;
  for (const f of ['geo.js', 'codec.js', 'watch-state.js', 'watch-renderer.js']) {
    if (readFileSync(join(ROOT, 'shared', f), 'utf8') !== readFileSync(join(APP, ABILITY, 'shared', f), 'utf8')) same = false;
  }
  ok(same, 'bản chép trong MainAbility/shared trùng shared/ (đã chạy scripts/sync-shared.mjs)');
  const format = await import(pathToFileURL(join(app.dir, 'app/common/format.js')).href);
  let fmt = true;
  for (const sign of [-98, -7, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 99]) if (format.signText(sign) !== navigator.signText(sign)) fmt = false;
  for (const v of vectors.formatDistance) if (format.formatDistance(v[0]) !== v[1]) fmt = false;
  for (const v of vectors.formatDuration) if (format.formatDuration(v[0]) !== v[1]) fmt = false;
  for (let m = 0; m < 30000; m += 37) if (format.formatDistance(m) !== navigator.formatDistance(m)) fmt = false;
  for (let s = 0; s < 20000; s += 41) if (format.formatDuration(s) !== navigator.formatDuration(s)) fmt = false;
  ok(fmt, 'common/format.js cho kết quả trùng shared/navigator.js và test-vectors.json');

  section('watch-app: biểu tượng hướng rẽ');
  const icons = await import(pathToFileURL(join(app.dir, 'app/common/turn-icons.js')).href);
  let iconOk = true, iconDetail = '';
  for (const sign of [-98, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, -7, 7]) {
    for (const size of [60, 170]) {
      const cv = makeCanvas(true);
      cv.log = [];
      try {
        const segs = icons.drawTurnIcon(cv.ctx, sign, 100, 200, size, '#ffffff', size / 10);
        if (!(segs > 0) || cv.ops.stroke < 1) { iconOk = false; iconDetail = 'mã ' + sign + ' không có nét'; }
        for (const op of cv.log) {
          if (op[0] !== 'moveTo' && op[0] !== 'lineTo' && op[0] !== 'arc') continue;
          const r = op[0] === 'arc' ? op[3] : 0;
          if (op[1] - r < 100 || op[1] + r > 100 + size || op[2] - r < 200 || op[2] + r > 200 + size) { iconOk = false; iconDetail = 'mã ' + sign + ' vẽ ra ngoài ô'; }
        }
      } catch (e) { iconOk = false; iconDetail = 'mã ' + sign + ': ' + e.message; }
    }
  }
  ok(iconOk, 'vẽ được các mã −98, −3, −2, −1, 0, 1, 2, 3, 4, 5, 6, −7, 7 ở cỡ 60 và 170, nét nằm trong ô', iconDetail);
  const left = makeCanvas(true), right = makeCanvas(true);
  left.log = []; right.log = [];
  icons.drawTurnIcon(left.ctx, -2, 0, 0, 48, '#ffffff', 5);
  icons.drawTurnIcon(right.ctx, 2, 0, 0, 48, '#ffffff', 5);
  const lx = left.log.filter((o) => o[0] === 'lineTo').map((o) => o[1]), rx = right.log.filter((o) => o[0] === 'lineTo').map((o) => 48 - o[1]);
  eq(lx, rx, 'rẽ trái là hình rẽ phải lật ngang');

  section('watch-app: kịch bản dẫn đường');
  const canvas = makeCanvas(true);
  const { vm, info } = makeVm(pageDef, 'map', canvas);
  const screens = [];
  function note() { if (screens[screens.length - 1] !== st.screen) screens.push(st.screen); }
  function deliver(frame) { env.we.receiver.onReceiveMessage(frame); note(); }
  function send(msg) { for (const f of codec.encodeMessage(msg, 't', 900)) deliver(f); }
  function sentTypes() { return env.we.sent.map((f) => JSON.parse(f)); }
  function keepCalls() { return env.calls.filter((c) => c[0] === 'keepScreenOn').map((c) => c[1]); }
  function vibrations() { return env.calls.filter((c) => c[0] === 'vibrate').map((c) => c[1]); }
  function mapFramesSince(t) { return canvas.frames.filter((f) => f.at >= t && f.color === '#16181c').length; }

  // A. Khởi động
  vm.onInit();
  eq([env.we.pkg, env.we.fingerprint, env.we.registered], ['vn.fitmap.navigation', 'YOUR_PHONE_APP_FINGERPRINT', 1], 'onInit: đặt tên gói, vân tay, đăng ký nhận bản tin');
  vm.onShow();
  note();
  eq([vm.title, vm.stWarn, vm.stateOn, vm.mapOn, vm.minOn], ['Chưa kết nối điện thoại', true, true, false, false], 'màn hình Chưa kết nối điện thoại');
  eq(clock.timers.size, 1, 'chỉ có bộ hẹn giờ 1 Hz khi chưa dẫn đường');
  ok(canvas.ops.fillRect >= 1 && canvas.ops.stroke === 0, 'canvas ở màn hình trạng thái chỉ tô nền');
  env.we.receiver.onSuccess();
  eq(sentTypes(), [{ t: 'SQ', r: null, v: 1 }], 'đăng ký xong: gửi SYNC_REQUEST');

  // B. Bản tin thử TX
  deliver(codec.asciiJson({ v: 1, t: 'TX', m: 'Xin chào Fit 4' }));
  eq([vm.title, vm.note, vm.stNorm, vm.stWarn], ['Chờ bắt đầu hành trình', 'Xin chào Fit 4', true, false], 'TX: về màn hình chờ, hiện nội dung bản tin');
  eq(st.dropped, 0, 'TX không bị tính là bản tin sai tuyến');
  eq(sentTypes().slice(-1).map((m) => [m.t, m.m, m.n, m.v]), [['TX', 'RX Xin chào Fit 4', 1, 1]], 'TX: gửi phản hồi "RX <nội dung>" kèm số khung đã nhận');

  // C. NS → RD → MD
  const frames = vectors.sync.frames, startCount = vectors.sync.startFrameCount;
  for (let i = 0; i < startCount; i++) { advance(60); deliver(frames[i]); }
  eq([vm.title, st.tileCount, st.route.pts.length > 1], ['Đang định vị GPS', 9, true], 'NS, RD, 9 MD: màn hình Đang định vị GPS, có tuyến và 9 ô');
  eq(keepCalls().slice(-1), [true], 'bắt đầu hành trình: bật giữ sáng màn hình');

  // D. LU: chế độ bản đồ
  let navStart = 0, opsBefore = canvas.total;
  for (let i = startCount; i < frames.length; i++) {
    const isLu = frames[i].indexOf('"t":"LU"') >= 0;
    advance(isLu ? 950 : 50);
    deliver(frames[i]);
    if (isLu && !navStart) navStart = clock.now;
  }
  advance(1000);
  const navMs = clock.now - navStart;
  const fps = mapFramesSince(navStart) / (navMs / 1000);
  eq([st.screen, vm.mapOn, vm.stateOn, vm.minOn], ['NAVIGATING', true, false, false], 'LU: màn hình Đang dẫn đường, chế độ bản đồ');
  ok(fps >= 2 && fps <= 4, 'vẽ lại bản đồ 2–4 lần mỗi giây', fps.toFixed(2) + ' khung/giây');
  eq(clock.timers.size, 2, 'chế độ bản đồ: bộ hẹn giờ 1 Hz và bộ hẹn giờ khung hình');
  const expectedSum = navigator.formatDistance(st.remainingDistance) + ' · ' + navigator.formatDuration(st.remainingTime) + ' · ' +
    format.clockText(clock.now + st.remainingTime * 1000);
  eq([vm.speed, vm.dist, vm.street, vm.sum], ['32', '150 m', 'Huỳnh Thúc Kháng', expectedSum], 'chữ: tốc độ, khoảng cách rẽ, hướng dẫn (dòng dài hơn 24 ký tự chỉ giữ tên đường), tóm tắt');
  ok(/^\d{1,2},?\d? km · \d+ phút · \d\d:\d\d$/.test(vm.sum), 'dòng tóm tắt đúng dạng "3,2 km · 12 phút · 08:30"', vm.sum);
  eq(vibrations(), ['short'], 'MU có al = 1: rung ngắn một lần');
  eq(sentTypes().filter((m) => m.t === 'SQ').length, 1, 'không gửi SYNC_REQUEST thừa khi đủ tuyến và ô bản đồ');
  const opsPerFrame = Math.round((canvas.total - opsBefore) / Math.max(1, mapFramesSince(navStart)));
  ok(counters.drawError === 0, 'không có lỗi vẽ', counters.drawError + ' lỗi');
  ok(canvas.ops.fillText > 0, 'bản đồ có tên đường (fillText)');

  // E. Chạm: chế độ chỉ hướng rẽ, không vẽ lại bản đồ
  let seq = st.lastSeq, along = st.loc.along;
  function locate(extra) {
    along += 9;
    const p = renderer.pointAt(st.route, along);
    const msg = { t: 'LU', r: st.routeId, s: ++seq, x: Math.round(p[0]), y: Math.round(p[1]), b: 17, k: 32, a: Math.round(along),
      d: Math.max(0, 421 - Math.round(along)), rd: 3126 - Math.round(along), rt: 300, g: 1 };
    if (extra) Object.assign(msg, extra);
    send(msg);
  }
  advance(500);
  vm.onTap();
  vm.onTap();   // lần chạm thứ hai trong 400 ms (canvas và khung ngoài cùng nhận một lần chạm) bị bỏ qua
  eq([vm.minOn, vm.mapOn, clock.timers.size], [true, false, 1], 'chạm: sang chế độ chỉ hướng rẽ, dừng bộ hẹn giờ khung hình');
  const minDrawOps = canvas.total;
  const distBefore = vm.dist;
  for (let i = 0; i < 6; i++) { advance(1000); locate(); }
  eq(canvas.total, minDrawOps, 'chế độ chỉ hướng rẽ: 6 giây nhận LU không phát lệnh canvas nào');
  ok(vm.dist !== distBefore, 'chế độ chỉ hướng rẽ: chữ khoảng cách vẫn cập nhật', vm.dist);
  send({ t: 'MU', r: st.routeId, sg: -2, st: 'Đường Láng', d: 90, al: 0 });
  ok(canvas.total > minDrawOps && mapFramesSince(clock.now - 6000) === 0, 'đổi mã rẽ: vẽ lại biểu tượng một lần, không vẽ bản đồ');
  eq(vm.street, 'Rẽ trái vào Đường Láng', 'hướng dẫn theo MU mới');
  advance(1000);
  vm.onTap();
  eq([vm.mapOn, vm.minOn, clock.timers.size], [true, false, 2], 'chạm lần nữa: về chế độ bản đồ');

  // Đứng yên: bỏ qua khung hình không đổi
  advance(2000);
  const stillFrom = clock.now, stillAlong = along;
  for (let i = 0; i < 6; i++) { along = stillAlong - 9; locate({ k: 0 }); advance(1000); }
  const stillFrames = mapFramesSince(stillFrom);
  ok(stillFrames >= 2 && stillFrames <= 6, 'đứng yên 6 giây: bỏ qua khung hình không đổi (tối đa 6 khung thay vì 17)', stillFrames + ' khung');

  // F. Thiếu ô bản đồ tại vị trí hiện tại
  advance(1000);
  locate({ x: 5010, y: 5010, o: 1 });
  eq(sentTypes().slice(-1), [{ t: 'SQ', r: 'r1', tl: [[12, 12]], v: 1 }], 'thiếu ô tại vị trí hiện tại: gửi SYNC_REQUEST kèm tl');

  // G. Mất kết nối
  const lostFrom = clock.now, sentBefore = env.we.sent.length;
  advance(6000);
  note();
  eq([vm.title, vm.sub, vm.stWarn, vm.mapOn, clock.timers.size], ['Mất kết nối', 'Đang chờ điện thoại', true, false, 1], 'im lặng 6 giây: màn hình Mất kết nối');
  ok(canvas.frames.filter((f) => f.at >= lostFrom && f.color === '#070708').length === 1, 'bản đồ mờ được vẽ đúng một lần');
  eq(keepCalls().slice(-1), [true], 'mới mất kết nối: vẫn giữ sáng');
  advance(60000);
  eq(keepCalls().slice(-1), [false], 'mất kết nối quá 60 giây: thôi giữ sáng');
  ok(env.we.sent.length > sentBefore && sentTypes().slice(-1)[0].t === 'SQ', 'mất kết nối: gửi lại SYNC_REQUEST định kỳ');
  locate({ x: Math.round(renderer.pointAt(st.route, along)[0]), y: Math.round(renderer.pointAt(st.route, along)[1]) });
  eq([st.screen, vm.mapOn, keepCalls().slice(-1)[0]], ['NAVIGATING', true, true], 'nhận lại LU: về Đang dẫn đường, bật giữ sáng');

  // H. Tính lại tuyến: RR rồi RD chia 3 khung, đến sai thứ tự
  advance(1000);
  send({ t: 'RR', r: 'rz' });
  eq([vm.title, vm.sub, vm.stNorm, vibrations().slice(-1)[0]], ['Đang tính lại tuyến đường', '', true, 'long'], 'RR: màn hình Đang tính lại tuyến đường, rung dài');
  const chunks = vectors.chunking.frames;
  advance(300); deliver(chunks[2]);
  advance(300); deliver(chunks[0]);
  advance(300); deliver(chunks[1]);
  eq([st.screen, st.routeId, st.route !== null], ['NAVIGATING', 'rz', true], 'RD chia khung ghép lại đúng: về Đang dẫn đường với tuyến mới');
  advance(700);
  send({ t: 'LU', r: 'rz', s: 1, x: 0, y: 7, b: 100, k: 20, a: 0, d: 300, rd: 900, rt: 120, g: 1 });

  // I. Mất GPS, đến nơi, kết thúc
  advance(1000);
  send({ t: 'CS', gps: 0 });
  eq([vm.title, vm.sub], ['Đang định vị GPS', 'Giữ điện thoại ở nơi thoáng'], 'CS gps = 0: màn hình Đang định vị GPS');
  advance(1000);
  send({ t: 'LU', r: 'rz', s: 2, x: 13, y: 2, b: 100, k: 20, a: 14, d: 286, rd: 886, rt: 118, g: 1 });
  eq(st.screen, 'NAVIGATING', 'LU hợp lệ: về Đang dẫn đường');
  advance(1000);
  send({ t: 'AR', r: 'rz' });
  eq([vm.title, vm.sub, vm.stOk, vibrations().slice(-1)[0], keepCalls().slice(-1)[0]], ['Đã đến điểm đích', 'Cơ quan', true, 'long', false],
    'AR: màn hình Đã đến điểm đích, rung dài, thôi giữ sáng');
  advance(1000);
  send({ t: 'NX' });
  eq([vm.title, vm.sub, st.tileCount], ['Kết thúc hành trình', 'Chạm để về màn hình chờ', 0], 'NX: màn hình Kết thúc hành trình, xóa dữ liệu');
  advance(1000);
  vm.onTap();
  note();
  eq([vm.title, vm.note], ['Chờ bắt đầu hành trình', 'Xin chào Fit 4'], 'chạm ở Kết thúc hành trình: về màn hình chờ');
  send({ t: 'LU', r: 'r9', s: 1, x: 0, y: 0, b: 0, k: 0, a: 0, d: 0, rd: 0, rt: 0, g: 1 });
  eq(sentTypes().slice(-1), [{ t: 'SQ', r: 'r9', v: 1 }], 'LU của tuyến chưa biết: gửi SYNC_REQUEST');

  // K. Ẩn, hiện, hủy trang
  vm.onHide();
  eq([clock.timers.size, keepCalls().slice(-1)[0]], [0, false], 'onHide: dừng mọi bộ hẹn giờ, thôi giữ sáng');
  const sentHidden = env.we.sent.length;
  advance(30000);
  vm.onShow();
  eq([clock.timers.size, env.we.sent.length - sentHidden], [1, 1], 'onShow lần sau: chạy lại bộ hẹn giờ 1 Hz, gửi SYNC_REQUEST');
  vm.onSwipe({ direction: 'left' });
  ok(!env.calls.some((c) => c[0] === 'terminate'), 'vuốt trái: không thoát');
  vm.onSwipe({ direction: 'right' });
  ok(env.calls.some((c) => c[0] === 'terminate'), 'vuốt phải: thoát ứng dụng');
  vm.onDestroy();
  eq([clock.timers.size, env.we.unregistered], [0, 1], 'onDestroy: không còn bộ hẹn giờ, đã hủy đăng ký nhận bản tin');

  eq(canvas.bad, [], 'canvas: không dùng lệnh hoặc thuộc tính ngoài danh sách cho phép');
  eq(info.unknown, [], 'trang không gán khóa nào ngoài data');
  eq(screens, ['DISCONNECTED', 'IDLE', 'LOCATING', 'NAVIGATING', 'LINK_LOST', 'NAVIGATING', 'RECALCULATING', 'NAVIGATING', 'LOCATING',
    'NAVIGATING', 'ARRIVED', 'ENDED', 'IDLE'], 'thứ tự màn hình');

  rmSync(app.dir, { recursive: true, force: true });
  return { canvas, screens, fps, opsPerFrame, info, counters };
}

// Hạ WATCH_MAX_TILES: đồng hồ giữ ít ô hơn, vẫn giữ ô tại vị trí hiện tại.
async function runTileLimit() {
  const app = await loadPage(APP, (rel, code) => {
    if (rel === 'common/constants.js') return code.replace('WATCH_MAX_TILES = 16', 'WATCH_MAX_TILES = 6');
    return appDebugPatch(rel, code);
  });
  const st = app.mod.__debug.st;
  const canvas = makeCanvas(true);
  const { vm } = makeVm(app.pageDef, 'map', canvas);
  vm.onInit();
  vm.onShow();
  for (const f of vectors.sync.frames) { advance(100); app.env.we.receiver.onReceiveMessage(f); }
  const here = Math.floor(st.loc.x / 400) + ',' + Math.floor(st.loc.y / 400);
  section('watch-app: WATCH_MAX_TILES = 6');
  ok(st.tileCount === 6 && Object.keys(st.tiles).length === 6 && !!st.tiles[here], 'giữ đúng 6 ô, còn ô tại vị trí hiện tại', st.tileCount + ' ô');
  vm.onDestroy();
  rmSync(app.dir, { recursive: true, force: true });
}

// ====================================================================================================
// 4. Kịch bản watch-probe
// ====================================================================================================
async function runProbe() {
  const app = await loadPage(PROBE, null);
  const { env, pageDef } = app;
  lintProject('watch-probe', PROBE, 'vn.fitmap.probe', pageDef);
  section('watch-probe: kịch bản');
  const canvas = makeCanvas(false);
  const { vm, info } = makeVm(pageDef, 'cv', canvas);
  vm.onInit();
  vm.onShow();
  eq([vm.home, vm.probing, /^\d\d:\d\d:\d\d$/.test(vm.time), env.we.registered], [true, false, true, 1], 'màn 1: FitMap, giờ hiện tại, đã đăng ký nhận bản tin');
  advance(3000);
  vm.onTap();
  eq([vm.home, vm.probing], [false, true], 'chạm: sang màn kết quả');
  eq(vm.screenLine, 'Màn hình: 408x480 rect api 9', 'kích thước màn hình từ @system.device');
  eq([vm.vibrateLine, vm.keepLine], ['Rung: ok', 'Giữ sáng: ok'], 'rung và giữ sáng: ghi kết quả của hàm gọi lại');
  eq(vm.fillLine, 'fill không, chữ canvas có', 'canvas giả không có fill(): báo "không", không dừng các phép thử khác');
  eq(vm.apiLine, 'clear- rotate- transl- image- ', 'dò clearRect, rotate, translate, drawImage');
  eq(vm.jsLine, 'JS: json1 regex1 sort1 forin1', 'phép thử ngôn ngữ JS');
  eq([canvas.ops.lineTo, canvas.ops.arc, canvas.ops.fillText], [10 * 200 + 2, 10, 10], 'mỗi lần vẽ: 200 đoạn thẳng, 1 cung tròn, 1 dòng chữ; 10 lần vẽ liền');
  advance(1000);
  ok(/^Vẽ x10: liền \d+, hẹn 500 ms$/.test(vm.canvasLine), '10 lần vẽ theo bộ hẹn giờ 50 ms', vm.canvasLine);
  ok(/^Nhịp 4\/4 s, hở 1000 ms$/.test(vm.tickLine), 'bộ đếm nhịp 1 Hz và khoảng hở lớn nhất', vm.tickLine);
  env.we.receiver.onSuccess();
  env.we.receiver.onReceiveMessage('{"v":1,"t":"TX","m":"hello"}');
  eq([vm.linkLine, vm.lastLine], ['WE: đăng ký ok, nhận 1, 28 B', 'Cuối: {"v":1,"t":"TX","m":"hel'], 'Wear Engine: số bản tin, số byte, nội dung cuối');
  const longest = Math.max.apply(null, ['screenLine', 'canvasLine', 'fillLine', 'apiLine', 'vibrateLine', 'keepLine', 'tickLine', 'linkLine', 'lastLine', 'jsLine']
    .map((k) => vm[k].length));
  ok(longest <= 31, 'mỗi dòng kết quả không quá 31 ký tự (ô chữ rộng 328px, cỡ 18px)', longest + ' ký tự');
  vm.onDestroy();
  eq([clock.timers.size, env.we.unregistered, info.unknown], [0, 1, []], 'onDestroy: dọn bộ hẹn giờ, hủy đăng ký');
  rmSync(app.dir, { recursive: true, force: true });
}

// ====================================================================================================
installClock();
let result = null, crash = null;
try {
  section('watch-app: soát tĩnh');
  result = await runApp();
  await runTileLimit();
  section('watch-probe: soát tĩnh');
  await runProbe();
} catch (e) {
  crash = e;
  failed++;
} finally {
  restoreClock();
}

console.log(lines.join('\n'));
if (crash) console.log('\n  LỖI   kịch bản dừng giữa chừng: ' + (crash.stack || crash));
if (result) {
  console.log('\nSố liệu của kịch bản watch-app');
  console.log('  Màn hình đã qua: ' + result.screens.join(' → '));
  console.log('  Lệnh canvas: ' + result.canvas.total + ' (' + CANVAS_METHODS.map((n) => n + ' ' + result.canvas.ops[n]).join(', ') + ')');
  console.log('  Khung hình bản đồ: ' + result.counters.frames + ', ' + result.fps.toFixed(2) + ' khung/giây, khoảng ' + result.opsPerFrame + ' lệnh canvas mỗi khung');
  console.log('  Số lần gán dữ liệu hiển thị: ' + result.info.writes);
}
console.log('\n' + (failed ? 'KẾT QUẢ: ' + failed + ' mục lỗi' : 'KẾT QUẢ: đạt toàn bộ'));
process.exit(failed ? 1 : 0);
