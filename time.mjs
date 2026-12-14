export const DAY_START_HOUR = 4;
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const SLOT = 5 * MINUTE;
export const SLOT_COUNT = 288;
export const pad = value => String(value).padStart(2, '0');

export function civilDate(ymd) {
  const [year, month, date] = ymd.split('-').map(Number);
  return new Date(year, month - 1, date, 12);
}

export function dateKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function shiftDay(ymd, days) {
  const date = civilDate(ymd);
  date.setDate(date.getDate() + days);
  return dateKey(date);
}

export function appDay(timestamp) {
  const date = new Date(timestamp);
  const key = dateKey(date);
  return date.getHours() < DAY_START_HOUR ? shiftDay(key, -1) : key;
}

export function dayStart(ymd) {
  return civilDate(ymd).setHours(DAY_START_HOUR, 0, 0, 0);
}

export const dayEnd = ymd => dayStart(shiftDay(ymd, 1));
export const slotIndex = (timestamp, ymd) => Math.floor((timestamp - dayStart(ymd)) / SLOT);
export const slotTime = (index, ymd) => index === SLOT_COUNT ? dayEnd(ymd) : dayStart(ymd) + index * SLOT;
export const hourLabel = row => pad((row + DAY_START_HOUR) % 24 || 24);

export function formatTime(timestamp) {
  const date = new Date(timestamp);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function fromInputs(ymd, time) {
  const [hours, minutes] = time.split(':').map(Number);
  return civilDate(hours < DAY_START_HOUR ? shiftDay(ymd, 1) : ymd).setHours(hours, minutes, 0, 0);
}

export function dragRange(first, last, ymd) {
  return { start: slotTime(Math.min(first, last), ymd), end: slotTime(Math.max(first, last) + 1, ymd) };
}

export function clockDuration(milliseconds) {
  const sec = Math.max(0, Math.floor(milliseconds / 1000));
  return [Math.floor(sec / 3600), Math.floor(sec / 60) % 60, sec % 60].map(pad).join(':');
}

export function duration(milliseconds) {
  const total = Math.max(0, Math.floor(milliseconds / MINUTE));
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return [hours && `${hours}시간`, (minutes || !hours) && `${minutes}분`].filter(Boolean).join(' ');
}
