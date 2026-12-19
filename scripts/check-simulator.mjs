// Kiểm thử tự động trình mô phỏng bằng Chrome không giao diện: chạy hết một hành trình có đủ các sự cố.
// Dùng: node scripts/check-simulator.mjs [thư mục lưu ảnh]
import puppeteer from 'puppeteer-core';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mkdirSync } from 'node:fs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shots = process.argv[2] || join(root, 'docs/testing/screenshots');
mkdirSync(shots, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox', '--disable-gpu'] });
const page = await browser.newPage();
await page.setViewport({ width: 1120, height: 1000, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
await page.goto(pathToFileURL(join(root, 'prototype/index.html')).href);

const st = () => page.evaluate(() => { const f = window.__fitmap; return { t: f.sim.t, phone: f.phone.screen, watch: f.watch.state.screen,
  route: f.phone.route && f.phone.route.id, wroute: f.watch.state.routeId, tiles: f.watch.state.tileCount, segs: f.watch.segs,
  dropped: f.watch.state.dropped, crc: f.watch.asm.stats.crcError, parse: f.watch.asm.stats.parseError,
  rem: f.watch.state.remainingDistance, frames: f.link.frames, bytes: f.link.bytes, mode: f.watch.mode }; });
const until = async (label, pred, ms = 30000) => {
  const t0 = Date.now();
  for (;;) {
    const s = await st();
    if (pred(s)) { console.log('ok   ' + label + '  (t=' + s.t.toFixed(1) + ' s)'); return s; }
    if (Date.now() - t0 > ms) { console.log('FAIL ' + label, JSON.stringify(s)); results.fail++; return s; }
    await new Promise((r) => setTimeout(r, 100));
  }
};
const results = { fail: 0 };
const shot = (name) => page.screenshot({ path: join(shots, name + '.png') });

await until('đồng hồ ở màn hình chờ sau khi kết nối', (s) => s.watch === 'IDLE' && s.phone === 'home');
await shot('01-trang-chu');
await page.type('#search', 'lang ha');
await shot('02-tim-kiem');
await page.click('.sg');
await until('chọn điểm đến mở màn hình lập kế hoạch', (s) => s.phone === 'preview');
await shot('03-lap-ke-hoach');
await page.click('#pv-start');
await until('bắt đầu: đồng hồ chuyển sang dẫn đường', (s) => s.watch === 'NAVIGATING' && s.tiles >= 4, 8000);
await page.click('[data-mult="2"]');
await new Promise((r) => setTimeout(r, 4000));
await shot('04-dan-duong');
const before = await st();
await page.click('#wrong');
await page.click('[data-mult="5"]');
await until('đi sai đường: đồng hồ báo đang tính lại', (s) => s.watch === 'RECALCULATING', 40000);
await shot('05-tinh-lai');
await until('nhận tuyến mới và dẫn đường tiếp', (s) => s.watch === 'NAVIGATING' && s.route !== before.route && s.wroute === s.route, 15000);
await page.click('#btx');
await until('mất Bluetooth: đồng hồ báo mất kết nối sau 5 s', (s) => s.watch === 'LINK_LOST', 10000);
await shot('06-mat-ket-noi');
await page.click('#btx');
await until('kết nối lại: đồng bộ lại và dẫn đường tiếp', (s) => s.watch === 'NAVIGATING', 10000);
await page.click('#gps');
await until('mất GPS: đồng hồ báo đang định vị', (s) => s.watch === 'LOCATING', 10000);
await shot('07-mat-gps');
await page.click('#gps');
await until('có GPS lại: dẫn đường tiếp', (s) => s.watch === 'NAVIGATING', 10000);
await page.click('#wscreen');
await new Promise((r) => setTimeout(r, 600));
await until('chạm đồng hồ: chế độ chỉ dẫn tối giản', (s) => s.mode === 'turn');
await shot('08-toi-gian');
await page.click('#wscreen');
await page.click('[data-mult="10"]');
await until('đến nơi trên cả hai thiết bị', (s) => s.phone === 'arrived' && s.watch === 'ARRIVED', 90000);
await shot('09-den-noi');
const end = await st();
console.log(`Tổng: ${end.frames} khung, ${(end.bytes / 1024).toFixed(1)} kB trong ${end.t.toFixed(0)} s mô phỏng; lỗi CRC ${end.crc}, lỗi phân tích ${end.parse}, bản tin bị loại ${end.dropped}`);
if (end.crc || end.parse) results.fail++;
if (errors.length) { console.log('Lỗi trên trang:', errors); results.fail++; }
await browser.close();
console.log(results.fail ? 'KẾT QUẢ: CÓ LỖI' : 'KẾT QUẢ: ĐẠT');
process.exit(results.fail ? 1 : 0);
