// Sinh shared/protocol/test-vectors.json để kiểm tra bản Kotlin cho kết quả trùng với bản JS.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, asciiJson, encodeMessage, packPoints, T } from '../shared/codec.js';
import { decodePolyline, makeProjector, bearing, angleDiff, projectOnSegment } from '../shared/geo.js';
import { createRouteTracker, signFromAngle, formatDistance, formatDuration } from '../shared/navigator.js';
import { createPhoneSync } from '../shared/phone-sync.js';
import { createMockCity } from '../simulator/src/mock-city.js';

const city = createMockCity();
const route = city.route({ node: city.startNode }, city.places[1], 'motorcycle');
const proj = makeProjector(21.0105, 105.8005);

const frames = [];
const sync = createPhoneSync({ origin: city.origin, tileSize: 400, maxFrame: 900,
  getTile: (tx, ty, z) => city.roadsInTile(tx, ty, z), send: (f) => frames.push(f) });
sync.setRoute(route, { vehicle: 'motorcycle', destination: 'Cơ quan' }, false);
const startFrames = frames.length;

const tracker = createRouteTracker(route);
const fixes = [], results = [];
for (let k = 0, along = 0; along < route.total; k++, along += 9) {
  let i = 0; while (i < route.cum.length - 2 && route.cum[i + 1] < along) i++;
  const t = (along - route.cum[i]) / (route.cum[i + 1] - route.cum[i]);
  const a = route.pts[i], b = route.pts[i + 1];
  const fix = { x: a[0] + t * (b[0] - a[0]) + ((k * 7919) % 7) - 3, y: a[1] + t * (b[1] - a[1]) + ((k * 104729) % 7) - 3,
    speed: 9, bearing: bearing(a[0], a[1], b[0], b[1]), accuracy: 5 };
  const r = tracker.update(fix);
  sync.location(r, fix);
  fixes.push(fix);
  results.push({ seg: r.seg, along: Math.round(r.along), distanceToTurn: Math.round(r.distanceToTurn),
    remainingDistance: Math.round(r.remainingDistance), remainingTime: r.remainingTime, offRoute: r.offRoute,
    maneuverIndex: r.maneuverIndex, sign: r.maneuver.sign, street: r.maneuver.street, arrived: r.arrived });
}

const long = { t: T.ROUTE_DATA, r: 'rz', p: packPoints(Array.from({ length: 400 }, (_, i) => [i * 13, 7 - i * 5])), m: [], n: ['Nguyễn Chí Thanh'], td: 1, tt: 1 };

const vectors = {
  note: 'Sinh bởi scripts/make-test-vectors.mjs. Không sửa tay.',
  crc32: [['123456789', crc32('123456789')], ['', crc32('')], ['FitMap', crc32('FitMap')]],
  asciiJson: [[{ st: 'Đường Láng', d: 150 }, asciiJson({ st: 'Đường Láng', d: 150 })]],
  polyline: [['_p~iF~ps|U_ulLnnqC_mqNvxq`@', decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@')]],
  projector: { lat0: 21.0105, lon0: 105.8005, cases: [[21.04, 105.84, proj.toXY(21.04, 105.84)], [20.99, 105.79, proj.toXY(20.99, 105.79)]] },
  angleDiff: [[350, 10, angleDiff(350, 10)], [10, 350, angleDiff(10, 350)], [0, 180, angleDiff(0, 180)]],
  signFromAngle: [-170, -130, -90, -30, 0, 30, 90, 130, 170].map((a) => [a, signFromAngle(a)]),
  projectOnSegment: [[5, 5, 0, 0, 10, 0, projectOnSegment(5, 5, 0, 0, 10, 0)], [-4, 3, 0, 0, 10, 0, projectOnSegment(-4, 3, 0, 0, 10, 0)]],
  formatDistance: [3240, 12800, 152, 48, 999, 1000].map((m) => [m, formatDistance(m)]),
  formatDuration: [30, 720, 3600, 5400].map((s) => [s, formatDuration(s)]),
  chunking: { maxFrame: 900, xferId: 'q', message: long, frames: encodeMessage(JSON.parse(JSON.stringify(long)), 'q', 900) },
  route: { id: route.id, pts: route.pts, maneuvers: route.maneuvers.map((m) => ({ idx: m.idx, sign: m.sign, street: m.street })), time: route.time, total: route.total },
  tracker: { fixes, results },
  sync: { origin: city.origin, tileSize: 400, meta: { vehicle: 'motorcycle', destination: 'Cơ quan' }, startFrameCount: startFrames, frames: frames.slice(0, startFrames + 40) }
};
const out = join(dirname(fileURLToPath(import.meta.url)), '../shared/protocol/test-vectors.json');
writeFileSync(out, JSON.stringify(vectors));
console.log('Đã ghi', out, Math.round(JSON.stringify(vectors).length / 1024) + ' kB');
