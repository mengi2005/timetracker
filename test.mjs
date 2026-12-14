import assert from 'node:assert/strict';
import { appDay, dayStart, dragRange, formatTime, fromInputs, hourLabel, shiftDay, slotIndex } from './time.mjs';
import { assignSlots, enforceSingle, mergeData } from './model.mjs';
import { createSync } from './sync.js';

const day = '2026-12-13';
const time = clock => fromInputs(day, clock);
const block = (id, start, end, updatedAt = 1, extra = {}) => ({
  id, title: id, start: time(start), end: end === null ? null : time(end), updatedAt, color: 0, ...extra
});
const dataset = (plans = [], records = []) => ({ version: 1, plans, records });

async function check(label, test) {
  try {
    await test();
    console.log('PASS ' + label);
  } catch (error) {
    console.error('FAIL ' + label);
    console.error(error);
    process.exitCode = 1;
  }
}

await check('04:00 day boundary and overnight input', () => {
  const tomorrow = shiftDay(day, 1);
  assert.equal(appDay(new Date(2026, 11, 13, 3, 59, 59, 999)), '2026-12-12');
  assert.equal(appDay(dayStart(day)), day);
  assert.equal(dayStart(day), new Date(2026, 11, 13, 4).getTime());
  assert.equal(appDay(dayStart(tomorrow) - 1), day);
  assert.equal(appDay(dayStart(tomorrow)), tomorrow);
  assert.equal(time('02:15'), new Date(2026, 11, 14, 2, 15).getTime());
  assert.equal(time('00:00'), new Date(2026, 11, 14).getTime());
  assert.equal(formatTime(time('02:15')), '02:15');
  assert.equal(hourLabel(20), '24');
  assert.equal(hourLabel(23), '03');
  assert.equal(slotIndex(time('03:59'), day), 287);
});

await check('slot overlap, later tie and 12:46 start', () => {
  const start = slotIndex(time('12:45'), day);
  const a = block('a', '12:45', '12:46');
  const b = block('b', '12:46', '13:00');
  assert.equal(assignSlots([b, a], day, time('15:17'))[start], b);
  const t1 = { ...a, end: time('12:45') + 150_000 };
  const t2 = { ...b, start: t1.end };
  assert.equal(assignSlots([t2, t1], day, time('15:17'))[start], t2);
  const long = block('long', '12:45', '12:50');
  assert.equal(assignSlots([long, b], day, time('15:17'))[start], long);
  assert.equal(assignSlots([long, b], day, time('15:17'), true)[start], long);
  assert.equal(assignSlots([long, { ...b, createdAt: 2 }], day, time('15:17'), true)[start].id, 'b');
  const active = block('active', '15:12', null);
  assert.equal(assignSlots([active], day, time('15:17'))[slotIndex(time('15:17'), day)], active);
});

await check('drag inclusive end and reverse drag', () => {
  const first = slotIndex(time('19:00'), day);
  const last = slotIndex(time('21:20'), day);
  const expected = { start: time('19:00'), end: time('21:25') };
  assert.deepEqual(dragRange(first, last, day), expected);
  assert.deepEqual(dragRange(last, first, day), expected);
  assert.equal(dragRange(287, 287, day).end, dayStart(shiftDay(day, 1)));
});

await check('updatedAt merge, union and tombstones', () => {
  const a = block('a', '04:00', '05:00', 2);
  const b = block('b', '05:00', '06:00', 1);
  const tombstone = { ...a, deleted: true, updatedAt: 3 };
  assert.deepEqual(mergeData(dataset([b, a]), dataset([tombstone])).plans, [tombstone, b]);
  assert.deepEqual(mergeData(dataset([tombstone]), dataset([a])).plans, [tombstone]);
  const sameTime = { ...a, deleted: true };
  assert.deepEqual(mergeData(dataset([a]), dataset([sameTime])).plans, [sameTime]);
  assert.deepEqual(mergeData(dataset([sameTime]), dataset([a])).plans, [sameTime]);
});

await check('single in-progress record after merge', () => {
  const old = block('old', '15:00', null, 20);
  const next = block('next', '15:12', null, 19);
  const deleted = block('deleted', '15:20', null, 21, { deleted: true });
  const result = mergeData(dataset([], [old]), dataset([], [next, deleted])).records;
  assert.equal(result.filter(record => !record.deleted && record.end === null).length, 1);
  assert.equal(result.find(record => record.id === old.id).end, next.start);
  assert.ok(result.find(record => record.id === old.id).updatedAt > old.updatedAt);
  assert.deepEqual(enforceSingle(result), result);
});

await check('Gist discovery, merge and demo isolation (mock API)', async () => {
  const key = 'timetracker.v1.sync';
  const filename = 'timetracker-data.json';
  const localPlan = block('local', '05:00', '06:00');
  const remotePlan = block('remote', '06:00', '07:00');
  const stored = new Map();
  const storage = {
    getItem: name => stored.get(name),
    setItem: (name, value) => stored.set(name, value),
    removeItem: name => stored.delete(name)
  };
  const gist = {
    id: 'abc123', public: false, description: 'timetracker-data',
    files: { [filename]: { content: JSON.stringify(dataset([remotePlan])) } }
  };
  const requests = [];
  let data = dataset([localPlan]);
  const options = {
    storage, getData: () => data, applyData: merged => { data = merged; },
    request: async (url, options) => {
      const parsed = new URL(url);
      assert.equal(parsed.origin, 'https://api.github.com');
      assert.equal(options.headers.Authorization, 'Bearer mocked-token');
      requests.push(options.method + ' ' + parsed.pathname + parsed.search);
      if (parsed.searchParams.get('page') === '1') {
        return new Response('[]', { headers: { Link: '<https://api.github.com/gists?page=2>; rel="next"' } });
      }
      if (parsed.searchParams.get('page') === '2') return Response.json([gist]);
      if (options.method === 'PATCH') gist.files[filename] = JSON.parse(options.body).files[filename];
      return Response.json(gist);
    }
  };
  const connection = createSync(options);
  assert.equal(await connection.configure('mocked-token'), true, connection.settings().error);
  assert.deepEqual(requests, [
    'GET /gists?per_page=100&page=1', 'GET /gists?per_page=100&page=2', 'GET /gists/abc123', 'PATCH /gists/abc123'
  ]);
  assert.deepEqual(data.plans, [localPlan, remotePlan]);
  assert.equal(JSON.parse(stored.get(key)).gistId, gist.id);
  assert.equal(Object.hasOwn(connection.settings(), 'token'), false);
  const demo = createSync({ ...options, demo: true });
  assert.equal(await demo.now(), false);
  assert.equal(requests.length, 4);
  connection.disconnect();
  assert.equal(stored.has(key), false);
});
