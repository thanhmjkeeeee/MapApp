// Chép các mô-đun dùng chung vào ứng dụng đồng hồ. Chạy sau mỗi lần sửa shared/.
import { cpSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'watch-app/entry/src/main/js/MainAbility/shared');
mkdirSync(out, { recursive: true });
for (const f of ['geo.js', 'codec.js', 'watch-state.js', 'watch-renderer.js']) {
  cpSync(join(root, 'shared', f), join(out, f));
  console.log('shared/' + f + ' → watch-app/.../shared/' + f);
}
