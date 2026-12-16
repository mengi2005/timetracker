import { appDay, civilDate, clockDuration, dateKey, dayEnd, dayStart, duration, formatTime,
  fromInputs, HOUR, hourLabel, shiftDay, slotIndex } from './time.mjs';
import { DEMO_NOW, demoData, itemsForDay, loadData, PALETTE, STORAGE_PREFIX } from './model.mjs';
import { createGrid } from './grid.js';
import { button, element, icon, mix, palette, swatch } from './ui.js';
import { createSync } from './sync.js';

const $ = selector => document.querySelector(selector);
const demo = new URLSearchParams(location.search).get('demo') === '1';
const now = () => demo ? DEMO_NOW : Date.now();
const weekdays = ['일', '월', '화', '수', '목', '금', '토'];
const tabNames = { record: '기록하기', review: '돌아보기', plan: '계획하기' };
const screen = $('#screen');
const overlay = $('#overlay');
const calendarButton = $('#calendar-button');
const positions = new Map();
let data = demo ? demoData() : loadData(localStorage);
let ymd = appDay(now());
let today = ymd;
let tab = 'record';
let expanded = true;
let selectedId = null;
let freeTitle = '';
let freeColor = null;
let grid;
let viewScroll;
let modal = null;
let restoreFocus;
let lastMinute = -1;
let storageError = false;
let pendingRefresh = false;

const sync = createSync({
  demo,
  getData: () => data,
  applyData: merged => {
    data = merged;
    persist();
    renderWhenIdle();
  },
  onStatus: renderSyncStatus
});

if (demo) document.documentElement.classList.add('demo');
// 포커스 이동 등으로 #app 이 밀려 올라가도 바로 제자리로 돌린다(하단 탭이 뜨는 현상 방지).
$('#app').addEventListener('scroll', event => { event.currentTarget.scrollTop = 0; });
// 키보드가 닫히거나 앱으로 돌아올 때 iOS 가 남기는 페이지 오프셋을 걷어낸다.
// iOS 홈 화면 앱은 innerHeight 가 실제 화면보다 작게(상단 상태바 높이만큼) 잡힐 때가 있어
// 하단 탭이 위로 뜬다. 이때만 실제 화면 높이(screen.height)로 앱 높이를 직접 맞춘다.
function fitHeight() {
  const app = $('#app');
  if (navigator.standalone !== true) return;
  const portrait = innerHeight >= innerWidth;
  const full = portrait ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
  app.style.height = `${Math.max(innerHeight, full)}px`;
}
const resetViewport = () => { scrollTo(0, 0); $('#app').scrollTop = 0; fitHeight(); };
addEventListener('focusout', () => setTimeout(resetViewport, 50));
addEventListener('pageshow', resetViewport);
addEventListener('resize', resetViewport);
addEventListener('orientationchange', () => setTimeout(resetViewport, 200));
document.addEventListener('visibilitychange', () => { if (!document.hidden) resetViewport(); });
resetViewport();
calendarButton.innerHTML = icon('calendar');
calendarButton.addEventListener('click', () => modal === 'calendar' ? closeModal() : openCalendar(ymd));
const tabs = Object.entries(tabNames).map(([name, title]) => {
  const node = button('tab', title, () => {
    if (tab === name) return;
    rememberScroll();
    tab = name;
    selectedId = null;
    render();
  }, name, 26);
  node.append(element('span', '', title));
  $('#tabs').append(node);
  return [name, node];
});

function persist() {
  if (demo) return;
  try {
    localStorage.setItem(STORAGE_PREFIX + 'plans', JSON.stringify(data.plans));
    localStorage.setItem(STORAGE_PREFIX + 'records', JSON.stringify(data.records));
    storageError = false;
  } catch {
    storageError = true;
  }
  renderSyncStatus();
}

function nextStamp() {
  return [...data.plans, ...data.records].reduce((stamp, item) => Math.max(stamp, item.updatedAt + 1), now());
}

function put(key, item) {
  data[key] = [...data[key].filter(old => old.id !== item.id), item];
}

function localChange() {
  persist();
  sync.changed();
  render({ preserve: true });
}

function activeRecord() {
  return data.records.find(record => !record.deleted && record.end === null);
}

function updateHeader() {
  const date = civilDate(ymd);
  $('#day-title').textContent = `${date.getMonth() + 1}월 ${date.getDate()}일 ${weekdays[date.getDay()]}`;
  tabs.forEach(([name, node]) => {
    node.classList.toggle('active', tab === name);
    if (tab === name) node.setAttribute('aria-current', 'page');
    else node.removeAttribute('aria-current');
  });
  renderSyncStatus();
}

function renderSyncStatus() {
  const state = sync.settings();
  const indicator = storageError ? '기기에 저장할 공간이 부족해요' :
    state.error || (state.busy ? '동기화 중' : state.connected ? '동기화 연결됨' : '');
  calendarButton.dataset.status = storageError || state.error ? 'error' : state.busy ? 'busy' : state.connected ? 'ok' : '';
  calendarButton.title = indicator;
  const message = $('#sync-status');
  if (message && modal === 'sync') {
    const time = state.lastSync && new Date(state.lastSync).toLocaleString('ko-KR', { hour12: false });
    message.textContent = state.error || (state.busy ? '동기화 중…' : time ? `마지막 동기화 ${time}` : '연결된 동기화가 없어요');
    const field = $('#gist-id');
    if (document.activeElement !== field && !field.value) field.value = state.gistId || '';
  }
}

const scrollKey = () => `${tab}:${ymd}`;
function rememberScroll() {
  if (viewScroll) positions.set(scrollKey(), viewScroll.scrollTop);
}

function render({ preserve = false } = {}) {
  if (preserve) rememberScroll();
  updateHeader();
  screen.replaceChildren();
  const plans = itemsForDay(data.plans, ymd, now());
  const records = itemsForDay(data.records, ymd, now());
  if (tab === 'review') {
    viewScroll = renderReview(plans, records);
  } else {
    const selected = tab === 'record' && records.find(item => item.id === selectedId);
    grid = createGrid({
      ymd, now: now(), items: tab === 'plan' ? plans : records, plan: tab === 'plan',
      selected: selected?.id, summary: selected ? summaryRow(selected) : null,
      onSelect: item => {
        if (tab === 'plan') {
          if (item) openEdit('plans', item);
        } else {
          selectedId = item?.id === selectedId ? null : item?.id ?? null;
          if (selectedId) expanded = false;
          render({ preserve: true });
          revealNode($('.record-summary'));
        }
      },
      onAdd: tab === 'plan' ? range => openEdit('plans', { ...range, title: '', color: 8 }, true) : addPastRecord
    });
    viewScroll = grid.scroll;
    screen.append(grid.wrapper);
    if (tab === 'record') screen.append(renderRecordSheet());
  }
  const previous = positions.get(scrollKey());
  if (previous !== undefined) {
    viewScroll.scrollTop = previous;
  } else if (ymd === today) {
    const row = Math.floor(slotIndex(now(), ymd) / 12);
    const visible = tab === 'review' ? Math.floor(viewScroll.clientHeight / 46) :
      Math.max(1, Math.floor(viewScroll.clientHeight / (grid.row(0)?.offsetHeight || 29)));
    const first = demo && tab === 'plan' ? 3 :
      Math.max(0, row - Math.max(0, visible - (tab === 'plan' ? 3 : 1)));
    viewScroll.scrollTop = tab === 'review' ? first * 46 : (grid.row(first)?.offsetTop ?? 0);
  }
}

// scrollIntoView 는 overflow:hidden 인 #app 까지 밀어 올려 하단 탭이 떠 보이게 하므로
// 그리드 스크롤 영역만 직접 움직인다.
function revealNode(node) {
  const scroller = viewScroll;
  if (!node || !scroller) return;
  const box = scroller.getBoundingClientRect();
  const rect = node.getBoundingClientRect();
  if (rect.bottom > box.bottom) scroller.scrollTop += rect.bottom - box.bottom;
  else if (rect.top < box.top) scroller.scrollTop -= box.top - rect.top;
}
const revealRow = index => revealNode(grid.row(index));

// 기록하기 탭: 현재 시각 이전의 빈 칸을 드래그해 지난 활동을 기록한다.
function addPastRecord(range) {
  const end = Math.min(range.end, Math.floor(now() / 60000) * 60000);
  if (end <= range.start) return;
  openEdit('records', { start: range.start, end, title: '', color: 8 }, true);
}

function renderWhenIdle() {
  if (modal || grid?.wrapper.querySelector('.pointer-active') ||
    screen.contains(document.activeElement) && document.activeElement.matches('input')) {
    pendingRefresh = true;
    return;
  }
  pendingRefresh = false;
  render({ preserve: true });
}

function summaryRow(record) {
  const end = record.end ?? now();
  const row = button('record-summary', '', () => openEdit('records', record));
  const title = element('strong', '', record.title);
  const time = element('span', 'summary-time',
    `${formatTime(record.start)}~${record.end === null ? '' : formatTime(end)} (${duration(end - record.start)})`);
  const chevron = element('span', 'chevron');
  chevron.innerHTML = icon('next', 16);
  row.append(swatch('summary-bar', record.color), title, time, chevron);
  return row;
}

function startRecording(title, color, planId) {
  const start = Math.max(now(), activeRecord()?.start ?? -Infinity);
  const updatedAt = nextStamp();
  const current = activeRecord();
  if (current) put('records', { ...current, end: start, updatedAt });
  put('records', { id: crypto.randomUUID(), title, color, start, end: null, planId, updatedAt, createdAt: updatedAt });
  freeTitle = '';
  freeColor = null;
  selectedId = null;
  localChange();
}

function renderRecordSheet() {
  const current = activeRecord();
  const sheet = element('section', 'record-sheet' + (expanded ? ' expanded' : ' collapsed'));
  const toggle = () => {
    expanded = !expanded;
    if (expanded) selectedId = null;
    render({ preserve: true });
    if (expanded && ymd === today) revealRow(Math.floor(slotIndex(now(), ymd) / 12));
  };
  // 누르는 버튼(화살표). 탭은 click 하나로만 처리하고, 스와이프는 pointer 이벤트로 보조한다.
  const handle = button('handle-button', expanded ? '기록 패널 접기' : '기록 패널 펼치기', null,
    expanded ? 'down' : 'up', 24);
  handle.setAttribute('aria-expanded', expanded);
  let press;
  let swiped = false;
  handle.addEventListener('pointerdown', event => {
    press = event.clientY;
    swiped = false;
  });
  handle.addEventListener('pointerup', event => {
    if (press === undefined) return;
    const offset = event.clientY - press;
    press = undefined;
    if (Math.abs(offset) < 12) return; // 탭 → click 이 처리
    swiped = true; // 이어지는 click 은 무시
    if (expanded ? offset > 0 : offset < 0) toggle();
  });
  handle.addEventListener('pointercancel', () => { press = undefined; });
  handle.addEventListener('click', () => {
    if (swiped) {
      swiped = false;
      return;
    }
    toggle();
  });
  sheet.append(handle);
  const name = element('div', 'current-name');
  if (current) name.append(swatch('activity-dot', current.color));
  name.append(element('span', '', current?.title ?? '진행 중인 기록이 없어요'));
  if (!expanded) {
    if (current) name.append(element('span', 'peek-timer', `· ${clockDuration(now() - current.start)}`));
    sheet.append(name);
    return sheet;
  }
  const timer = element('div', 'timer');
  timer.innerHTML = '<span></span><b>:</b><span></span><b>:</b><span></span>';
  const end = button('end-record accent', '기록 종료하기', () => {
    const running = activeRecord();
    if (!running) return;
    put('records', { ...running, end: Math.max(now(), running.start), updatedAt: nextStamp() });
    localChange();
  });
  end.prepend(element('i'));
  end.disabled = !current;
  sheet.append(name, timer, end);
  setTimer(timer, current);
  const list = element('div', 'preset-card');
  const header = element('div', 'preset-heading', '오늘 일정');
  header.append(element('span', '', '계획하기에서 자동으로 불러와요'));
  list.append(header);
  const presets = itemsForDay(data.plans, today, now()).sort((a, b) => a.start - b.start);
  if (!presets.length) list.append(element('p', 'empty-presets', '오늘 일정이 없어요'));
  for (const plan of presets) {
    const row = button('preset-row', '', () => startRecording(plan.title, plan.color, plan.id));
    row.append(swatch('activity-dot', plan.color), element('strong', '', plan.title),
      element('span', 'preset-time', `${formatTime(plan.start)}–${formatTime(plan.end)}`));
    list.append(row);
  }
  const alert = element('p', 'inline-alert');
  alert.setAttribute('role', 'status');
  const form = element('form', 'free-entry');
  const preview = swatch('color-preview', freeColor);
  const input = element('input');
  input.placeholder = '직접 입력 (색 선택 필수)';
  input.setAttribute('aria-label', '활동 이름');
  input.value = freeTitle;
  input.addEventListener('input', () => { freeTitle = input.value; });
  const colors = palette(freeColor, index => {
    freeColor = index;
    preview.style.backgroundColor = PALETTE[index];
    colors.classList.remove('needs-color');
    alert.textContent = '';
  });
  const confirm = button('round accent', '기록 시작', null, 'check', 24);
  confirm.type = 'submit';
  form.append(preview, input, confirm);
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!freeTitle.trim()) {
      input.focus();
      return;
    }
    if (freeColor === null) {
      colors.classList.add('needs-color');
      alert.textContent = '색을 선택해 주세요';
      return;
    }
    startRecording(freeTitle.trim(), freeColor);
  });
  sheet.append(list, form, alert, colors);
  return sheet;
}

function setTimer(timer, current) {
  const value = clockDuration(current ? now() - current.start : 0).split(':');
  timer.querySelectorAll('span').forEach((node, index) => { node.textContent = value[index]; });
}

function renderReview(plans, records) {
  const headings = element('div', 'review-headings');
  headings.append(element('span', '', '계획'), element('span', '', '실제 하루'));
  const scroll = element('div', 'review-scroll');
  const timeline = element('div', 'timeline');
  const begin = dayStart(ymd);
  const finish = dayEnd(ymd);
  const offset = timestamp => (timestamp - begin) / HOUR * 46;
  for (let i = 0; i < 24; i++) {
    const ruler = element('div', 'time-rule');
    ruler.style.top = `${46 * i}px`;
    ruler.append(element('span', '', hourLabel(i)));
    timeline.append(ruler);
  }
  const time = now();
  if (ymd === appDay(time)) {
    const line = element('div', 'now-line');
    line.style.top = `${offset(time)}px`;
    line.append(element('span', '', formatTime(time)), element('i'));
    timeline.append(line);
  }
  function column(items, kind) {
    const list = element('div', 'review-column ' + kind);
    for (const item of items) {
      const left = Math.max(begin, item.start);
      const right = Math.min(finish, item.end ?? time);
      const height = Math.max(16, offset(right) - offset(left) - 1.5);
      const color = PALETTE[item.color];
      const block = element('div', 'review-block' + (height > 36 ? ' tall' : ''));
      block.style.top = `${offset(left)}px`;
      block.style.height = `${height}px`;
      block.style.setProperty('--block-color', color);
      block.style.backgroundColor = mix(color, kind === 'planned' ? .20 : .42);
      block.style.color = mix(color, .42, '#3A0F1D');
      block.append(element('strong', '', item.title), element('small', '',
        `${formatTime(item.start)}${item.end === null ? '~' : '–' + formatTime(item.end)}`));
      list.append(block);
    }
    return list;
  }
  timeline.append(column([...plans].sort((a, b) => (a.createdAt ?? a.updatedAt) - (b.createdAt ?? b.updatedAt)), 'planned'),
    column(records.sort((a, b) => a.start - b.start), 'actual'));
  scroll.append(timeline);
  screen.append(headings, scroll);
  return scroll;
}

function showModal(kind, panel, dismiss, name) {
  if (!modal) restoreFocus = document.activeElement;
  const backdrop = button('backdrop', '', dismiss);
  backdrop.setAttribute('aria-label', '팝업 닫기');
  backdrop.tabIndex = -1;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-label', name);
  panel.tabIndex = -1;
  modal = kind;
  screen.inert = true;
  $('#tabs').inert = true;
  calendarButton.inert = kind !== 'calendar';
  calendarButton.classList.toggle('calendar-open', kind === 'calendar');
  calendarButton.setAttribute('aria-expanded', kind === 'calendar');
  overlay.replaceChildren(backdrop, panel);
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      dismiss();
    }
    if (event.key !== 'Tab') return;
    const focusable = [...panel.querySelectorAll('button:not(:disabled), input:not(:disabled), textarea:not(:disabled)')];
    if (kind === 'calendar') focusable.unshift(calendarButton);
    const edge = event.shiftKey ? focusable[0] : focusable.at(-1);
    if (document.activeElement === edge || document.activeElement === panel && event.shiftKey) {
      event.preventDefault();
      (event.shiftKey ? focusable.at(-1) : focusable[0])?.focus();
    }
  });
  panel.focus({ preventScroll: true });
}

function closeModal() {
  if (modal === 'edit') grid?.clearPreview();
  modal = null;
  overlay.replaceChildren();
  screen.inert = false;
  $('#tabs').inert = false;
  calendarButton.inert = false;
  calendarButton.classList.remove('calendar-open');
  calendarButton.setAttribute('aria-expanded', 'false');
  restoreFocus?.focus({ preventScroll: true });
  if (pendingRefresh) renderWhenIdle();
}

function sheetHeading(title, dismiss) {
  const header = element('div', 'sheet-heading');
  header.append(element('span', 'handle'), button('round', '닫기', dismiss, 'close', 20), element('h2', '', title));
  return header;
}

function dateText(ymd) {
  const date = civilDate(ymd);
  return `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일`;
}

function timeRow(label, timestamp, setter, defaultDate) {
  const row = element('div', 'time-input-row');
  const date = element('input');
  date.type = 'date';
  date.value = timestamp === null ? defaultDate : appDay(timestamp);
  date.setAttribute('aria-label', label + ' 날짜');
  const time = element('input');
  time.type = 'time';
  time.lang = 'en-GB';
  time.value = timestamp === null ? '' : formatTime(timestamp);
  time.setAttribute('aria-label', label + ' 시각');
  const dateTextNode = element('span', '', dateText(date.value));
  const timeTextNode = element('span', '', time.value || '진행 중');
  function chip(input, text) {
    const node = element('label', 'time-chip');
    text.setAttribute('aria-hidden', 'true');
    node.append(text, input);
    return node;
  }
  const refresh = () => {
    dateTextNode.textContent = date.value ? dateText(date.value) : '날짜 선택';
    timeTextNode.textContent = time.value || (timestamp === null ? '진행 중' : '시간 선택');
    setter(date.value && time.value ? fromInputs(date.value, time.value) : timestamp === null && !time.value ? null : NaN);
  };
  date.addEventListener('change', refresh);
  time.addEventListener('change', refresh);
  row.append(element('strong', '', label), chip(date, dateTextNode), chip(time, timeTextNode));
  return row;
}

function openEdit(key, original, adding = false) {
  const record = key === 'records';
  const heading = adding ? (record ? '기록 추가하기' : '일정 추가하기') : record ? '기록 편집하기' : '일정 편집하기';
  const draft = { ...original };
  const panel = element('section', 'edit-sheet' + (adding ? ' add-sheet' : ''));
  const body = element('div', 'sheet-content');
  const error = element('p', 'inline-alert edit-alert');
  error.setAttribute('role', 'alert');
  const discard = button('discard-edit', '변경 취소', closeModal);
  discard.hidden = true;
  const alert = text => {
    error.textContent = text;
    discard.hidden = !text;
  };
  function dismiss() {
    if (adding) closeModal();
    else save(true);
  }
  function save(closing = false) {
    draft.title = titleInput.value.trim();
    draft.comment = comment.value.trim();
    if (closing && draft.title === original.title && draft.comment === (original.comment ?? '')
      && draft.start === original.start && draft.end === original.end && draft.color === original.color) {
      closeModal();
      return;
    }
    if (!draft.title) return alert('제목을 입력해 주세요');
    if (!Number.isFinite(draft.start) || (draft.end !== null && (!Number.isFinite(draft.end) || draft.end <= draft.start))) {
      return alert('종료 시간은 시작 시간보다 뒤여야 해요');
    }
    if (record) {
      if (draft.end === null && draft.start > now()) return alert('진행 중인 기록은 미래에 시작할 수 없어요');
      const clashes = data.records.some(item => !item.deleted && item.id !== draft.id
        && item.start < (draft.end ?? Infinity) && draft.start < (item.end ?? Infinity));
      if (clashes) return alert('겹치는 기록이 있어요');
    }
    const latest = data[key].find(item => item.id === draft.id);
    if (latest?.deleted) return alert('다른 기기에서 삭제된 항목이에요');
    const updatedAt = nextStamp();
    put(key, { ...draft, id: draft.id ?? crypto.randomUUID(), updatedAt, createdAt: draft.createdAt ?? draft.updatedAt ?? updatedAt });
    closeModal();
    localChange();
  }
  panel.append(sheetHeading(heading, dismiss), body);
  const miniCard = adding ? null : element('div', 'edit-card mini-card');
  function renderMini() {
    if (!miniCard || !Number.isFinite(draft.start) || Number.isNaN(draft.end)) return;
    const day = appDay(draft.start);
    const first = Math.floor(slotIndex(draft.start, day) / 12);
    const last = Math.floor(slotIndex(Math.max(draft.start, (draft.end ?? now()) - 1), day) / 12);
    const mini = createGrid({ ymd: day, now: now(), items: [draft], plan: !record, mini: true,
      firstRow: Math.max(0, first - 1), lastRow: Math.min(23, last + 1) });
    miniCard.replaceChildren(mini.wrapper);
    mini.scroll.scrollTop = draft.start >= dayStart(day) + HOUR ? mini.row(first)?.offsetTop ?? 0 : 0;
  }
  if (miniCard) {
    body.append(miniCard);
    renderMini();
  }
  const details = element('div', 'edit-card');
  const titleRow = element('div', 'title-edit-row');
  const dot = swatch('edit-color', draft.color);
  const titleInput = element('input');
  titleInput.setAttribute('aria-label', '제목');
  titleInput.placeholder = '제목 입력하기';
  titleInput.value = draft.title;
  titleRow.append(dot, titleInput, button('round clear-title', '제목 지우기', () => {
    titleInput.value = '';
    titleInput.focus();
  }, 'close', 13));
  titleInput.addEventListener('input', () => {
    draft.title = titleInput.value;
    alert('');
  });
  const comment = element('textarea', 'comment');
  comment.placeholder = '코멘트 입력하기';
  comment.setAttribute('aria-label', '코멘트');
  comment.value = draft.comment ?? '';
  details.append(titleRow, comment);
  const times = element('div', 'edit-card time-card');
  times.append(timeRow('시작 시간', draft.start, value => {
    draft.start = value;
    alert('');
    renderMini();
  }), timeRow('종료 시간', draft.end, value => {
    draft.end = value;
    alert('');
    renderMini();
  }, appDay(Math.max(now(), draft.start))));
  body.append(details, times);
  if (adding) {
    body.append(element('p', 'drag-hint', '드래그한 시간이 자동으로 입력돼요'));
  } else {
    body.append(button('edit-card delete-item', record ? '기록 삭제하기' : '일정 삭제하기', () => {
      const latest = data[key].find(item => item.id === draft.id) ?? original;
      put(key, { ...latest, updatedAt: nextStamp(), deleted: true });
      selectedId = null;
      closeModal();
      localChange();
    }));
  }
  body.append(error, discard);
  panel.append(palette(draft.color, index => {
    draft.color = index;
    dot.style.backgroundColor = PALETTE[index];
    renderMini();
  }, () => save()));
  showModal('edit', panel, dismiss, heading);
  renderMini();
}

function openCalendar(month) {
  const first = month.slice(0, 7) + '-01';
  const date = civilDate(first);
  const year = date.getFullYear();
  const monthIndex = date.getMonth();
  const caption = `${year}년 ${monthIndex + 1}월`;
  const panel = element('section', 'calendar-popup');
  const header = element('div', 'calendar-heading');
  const navigation = element('div', 'calendar-nav');
  function move(delta) {
    const next = new Date(year, monthIndex + delta, 1, 12);
    openCalendar(dateKey(next));
    $('button[aria-label="' + (delta < 0 ? '이전 달' : '다음 달') + '"]')?.focus();
  }
  navigation.append(button('round', '이전 달', () => move(-1), 'prev', 16),
    button('round', '다음 달', () => move(1), 'next', 16));
  header.append(element('h2', '', caption), navigation);
  const weekdaysRow = element('div', 'calendar-week');
  '월화수목금토일'.split('').forEach(day => weekdaysRow.append(element('span', '', day)));
  const days = element('div', 'calendar-days');
  const start = shiftDay(first, -((date.getDay() + 6) % 7));
  const count = Math.ceil(((date.getDay() + 6) % 7 + new Date(year, monthIndex + 1, 0).getDate()) / 7) * 7;
  for (let i = 0; i < count; i++) {
    const key = shiftDay(start, i);
    const day = civilDate(key);
    const node = button('calendar-day', '', () => {
      rememberScroll();
      ymd = key;
      selectedId = null;
      closeModal();
      render();
    });
    const matches = day.getMonth() === monthIndex;
    node.classList.toggle('out-month', !matches);
    node.classList.toggle('sunday', day.getDay() === 0);
    node.classList.toggle('today', key === today);
    node.classList.toggle('chosen', key === ymd && key !== today);
    const marked = itemsForDay(data.records, key, now()).length || itemsForDay(data.plans, key, now()).length;
    node.setAttribute('aria-label', dateText(key) + (marked ? ', 기록 또는 일정 있음' : ''));
    if (key === today) node.setAttribute('aria-current', 'date');
    node.append(element('span', '', day.getDate()));
    if (marked) node.append(element('i', 'day-mark'));
    days.append(node);
  }
  const syncEntry = button('calendar-sync', '동기화', openSync);
  const arrow = element('span');
  arrow.innerHTML = icon('next', 15);
  syncEntry.append(arrow);
  panel.append(header, weekdaysRow, days, element('p', 'calendar-hint', '날짜를 누르면 그날의 기록으로 이동해요'), syncEntry);
  showModal('calendar', panel, closeModal, '날짜 선택');
}

function openSync() {
  const panel = element('section', 'edit-sheet sync-sheet');
  panel.append(sheetHeading('동기화', closeModal));
  const status = element('p', 'sync-status');
  status.id = 'sync-status';
  status.setAttribute('role', 'status');
  const form = element('form', 'sync-form');
  const token = element('input');
  token.type = 'password';
  token.autocomplete = 'off';
  token.placeholder = sync.settings().connected ? '새 토큰으로 바꿀 때 입력' : 'GitHub 토큰 붙여넣기';
  const gist = element('input');
  gist.id = 'gist-id';
  gist.autocomplete = 'off';
  gist.autocapitalize = 'none';
  gist.spellcheck = false;
  gist.placeholder = '비워 두면 자동으로 찾아요';
  gist.value = sync.settings().gistId || '';
  const submit = button('accent sync-action', '지금 동기화');
  submit.type = 'submit';
  const disconnect = button('disconnect', '연결 해제', () => {
    token.value = '';
    gist.value = '';
    sync.disconnect();
    token.placeholder = 'GitHub 토큰 붙여넣기';
    disconnect.disabled = true;
  });
  const tokenLabel = element('label', '', 'GitHub 토큰');
  const gistLabel = element('label', '', 'Gist ID');
  tokenLabel.append(token);
  gistLabel.append(gist);
  if (demo) token.disabled = gist.disabled = submit.disabled = true;
  disconnect.disabled = !sync.settings().connected;
  form.append(tokenLabel, gistLabel, status, submit, disconnect);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const secret = token.value;
    token.value = '';
    if (secret || gist.value.trim() !== sync.settings().gistId || !sync.settings().connected) {
      await sync.configure(secret, gist.value);
    } else {
      await sync.now();
    }
    disconnect.disabled = !sync.settings().connected;
  });
  panel.append(form);
  showModal('sync', panel, closeModal, '동기화');
  renderSyncStatus();
  if (demo) status.textContent = '데모에서는 동기화를 사용하지 않아요';
}

function tick() {
  const time = now();
  const nextDay = appDay(time);
  if (nextDay !== today && !modal) {
    if (ymd === today) ymd = nextDay;
    today = nextDay;
    render();
  }
  const timer = $('.timer');
  if (timer) setTimer(timer, activeRecord());
  const peek = $('.peek-timer');
  const running = activeRecord();
  if (peek && running) peek.textContent = `· ${clockDuration(time - running.start)}`;
  const minute = Math.floor(time / 60_000);
  if (minute !== lastMinute) {
    lastMinute = minute;
    renderWhenIdle();
  }
}

render();
lastMinute = Math.floor(now() / 60_000);
setInterval(tick, 1000);
sync.pull();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    tick();
    sync.pull();
  }
});
window.addEventListener('online', () => sync.pull());
window.addEventListener('focus', () => {
  if (!sync.settings().busy) sync.pull();
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./service-worker.js').catch(() => {});
