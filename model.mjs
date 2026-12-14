import { dayEnd, dayStart, fromInputs, SLOT_COUNT, slotTime } from './time.mjs';

export const PALETTE = ['#FFD3DC', '#FFB3C6', '#FF8FAB', '#F7678A', '#EF4B5F', '#D62839', '#B5173B', '#9C2A6B', '#7A1F4E', '#4A1230'];
export const STORAGE_PREFIX = 'timetracker.v1.';
export const DEMO_DAY = '2026-12-13';
export const DEMO_NOW = fromInputs(DEMO_DAY, '15:17');

const byId = (a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
const ordered = (a, b) => a.start - b.start || a.updatedAt - b.updatedAt || byId(a, b);
const planOrder = (a, b) => (a.createdAt ?? a.updatedAt) - (b.createdAt ?? b.updatedAt) || byId(a, b);

function validItem(item, record, legacy = false) {
  return item && typeof item.id === 'string' && item.id.length > 0
    && typeof item.title === 'string' && (item.comment == null || typeof item.comment === 'string')
    && Number.isFinite(item.start) && ((record && item.end === null) || Number.isFinite(item.end))
    && Number.isInteger(item.color) && item.color >= 0 && item.color < PALETTE.length
    && (Number.isFinite(item.updatedAt) || (legacy && item.updatedAt === undefined))
    && (item.createdAt === undefined || Number.isFinite(item.createdAt))
    && (item.deleted === undefined || item.deleted === true)
    && (item.planId === undefined || typeof item.planId === 'string');
}

export function validData(data) {
  return data?.version === 1 && Array.isArray(data.plans) && Array.isArray(data.records)
    && data.plans.every(item => validItem(item, false)) && data.records.every(item => validItem(item, true));
}

export function enforceSingle(records) {
  const active = records.filter(item => !item.deleted && item.end === null).sort(ordered);
  if (active.length < 2) return records;
  const repairs = new Map(active.slice(0, -1).map((item, i) => {
    const next = active[i + 1];
    return [item.id, { ...item, end: next.start, updatedAt: Math.max(item.updatedAt, next.updatedAt) + 1 }];
  }));
  return records.map(item => repairs.get(item.id) ?? item);
}

function mergeItems(local, remote) {
  const items = new Map();
  const canonical = item => JSON.stringify(item, Object.keys(item).sort());
  for (const item of [...local, ...remote]) {
    const current = items.get(item.id);
    if (!current || item.updatedAt > current.updatedAt
      || (item.updatedAt === current.updatedAt && (item.deleted && !current.deleted
        || item.deleted === current.deleted && canonical(item) > canonical(current)))) {
      items.set(item.id, item);
    }
  }
  return [...items.values()].sort(byId);
}

export function mergeData(local, remote) {
  return {
    version: 1,
    plans: mergeItems(local.plans, remote.plans),
    records: enforceSingle(mergeItems(local.records, remote.records))
  };
}

export function loadData(storage) {
  const read = (name, record) => {
    try {
      const items = JSON.parse(storage.getItem(STORAGE_PREFIX + name));
      return Array.isArray(items) ? items.filter(item => validItem(item, record, true))
        .map(item => ({ ...item, updatedAt: item.updatedAt ?? 0 })) : [];
    } catch {
      return [];
    }
  };
  return mergeData({ plans: [], records: [] }, { plans: read('plans', false), records: read('records', true) });
}

export function itemsForDay(items, ymd, now) {
  const start = dayStart(ymd);
  const end = dayEnd(ymd);
  return items.filter(item => !item.deleted && item.start < end &&
    ((item.end ?? now) > start || (item.end === null && item.start >= start && item.start <= now)));
}

export function assignSlots(items, ymd, now, plan = false) {
  const sorted = [...items].sort(plan ? planOrder : ordered);
  return Array.from({ length: SLOT_COUNT }, (_, index) => {
    const left = slotTime(index, ymd);
    const right = slotTime(index + 1, ymd);
    let best = null;
    let bestOverlap = 0;
    for (const item of sorted) {
      if (item.deleted) continue;
      const overlap = Math.min(right, item.end ?? now) - Math.max(left, item.start);
      const activeAtStart = item.end === null && item.start <= now && now >= left && now < right;
      if ((overlap > 0 && (plan || overlap >= bestOverlap)) || (!best && activeAtStart)) {
        best = item;
        bestOverlap = overlap;
      }
    }
    return best;
  });
}

export function demoData() {
  const build = (values, prefix) => values.map(([title, start, end, color], i) => ({
    id: `${prefix}-${i}`, title, start: fromInputs(DEMO_DAY, start),
    end: end && fromInputs(DEMO_DAY, end), color, updatedAt: i, createdAt: i
  }));
  return {
    version: 1,
    plans: build([
      ['교회', '11:00', '12:30', 2], ['설렘단 첫번째 작성', '12:40', '14:00', 5],
      ['미적분 공부', '14:00', '15:00', 4], ['앱 가이드라인 작성', '15:00', '16:00', 3],
      ['마태복음 1장-27장', '16:00', '17:30', 7]
    ], 'plan'),
    records: build([
      ['수면', '04:00', '10:36', 9], ['휴식', '10:36', '11:00', 0], ['교회', '11:00', '12:15', 2],
      ['이동', '12:15', '12:38', 1], ['설렘단 첫번째 작성', '12:46', '15:12', 5],
      ['앱 가이드라인 작성', '15:12', null, 3]
    ], 'record')
  };
}
