import { assignSlots, PALETTE } from './model.mjs';
import { appDay, dragRange, formatTime, hourLabel, SLOT, slotIndex, slotTime } from './time.mjs';
import { button, element, mix, swatch } from './ui.js';

export function createGrid({
  ymd, now, items, plan = false, mini = false, firstRow = 0, lastRow = 23, selected,
  summary, onSelect, onAdd
}) {
  const wrapper = element('section', 'time-grid' + (mini ? ' mini-grid' : ''));
  const headings = element('div', 'grid-line minute-headings');
  headings.setAttribute('aria-hidden', 'true');
  for (let c = 0; c < 12; c++) headings.append(element('span', '', c * 5));
  const scroll = element('div', 'grid-scroll');
  const rows = element('div', 'grid-rows');
  rows.classList.toggle('interactive', !mini);
  const slots = assignSlots(items, ymd, now, plan);
  const cells = [];
  const rowNodes = [];
  const marker = new Map();
  const labels = new Map();
  const nowSlot = appDay(now) === ymd ? slotIndex(now, ymd) : -1;
  const same = (index, item) => slots[index] === item;
  const summaryRow = Math.floor(slots.findLastIndex(item => item?.id === selected) / 12);

  function renderPlanRun(row, item, first, last) {
    const run = element('div', 'plan-run');
    run.style.gridColumn = `${first % 12 + 1} / ${last % 12 + 2}`;
    const color = PALETTE[item.color];
    run.style.setProperty('--plan-fill', mix(color, .30));
    run.style.color = mix(color, .42, '#3A0F1D');
    const corners = [same(first - 12, item), same(last - 12, item),
      same(last + 12, item), same(first + 12, item)];
    run.style.borderRadius = corners.map(joined => joined ? '0' : '8px').join(' ');
    const overhangStart = Array.from({ length: last - first + 1 }, (_, i) => first + i)
      .filter(index => same(index + 12, item));
    if (overhangStart.length) {
      const connector = element('i', 'plan-connector');
      connector.style.left = `${(overhangStart[0] - first) * 100 / (last - first + 1)}%`;
      connector.style.width = `${overhangStart.length * 100 / (last - first + 1)}%`;
      run.append(connector);
    }
    if (!marker.has(item)) {
      marker.set(item, true);
      run.append(swatch('start-mark', item.color));
    }
    const length = last - first + 1;
    if ((labels.get(item)?.length ?? 0) < length) labels.set(item, { run, length });
    row.append(run);
  }

  for (let r = firstRow; r <= lastRow; r++) {
    const line = element('div', 'hour-line');
    line.dataset.row = r;
    line.append(element('span', 'hour-label', hourLabel(r)));
    const row = element('div', 'grid-line tiles');
    for (let c = 0; c < 12; c++) {
      const i = r * 12 + c;
      const item = slots[i];
      const cell = element('div', 'tile');
      cell.dataset.slot = i;
      cells[i] = cell;
      if (!item && mini) cell.classList.add('blank');
      if (item && plan) {
        cell.classList.add('blank');
        if (c === 0 || !same(i - 1, item)) {
          let end = i;
          while (end % 12 < 11 && same(end + 1, item)) end++;
          renderPlanRun(row, item, i, end);
        }
      } else if (item) {
        const color = PALETTE[item.color];
        cell.style.backgroundColor = color;
        const l = c > 0 && same(i - 1, item);
        const right = c < 11 && same(i + 1, item);
        const above = same(i - 12, item);
        const below = same(i + 12, item);
        cell.style.borderRadius = [l || above, right || above, right || below, l || below]
          .map(joined => joined ? '6px' : '13px').join(' ');
        if (item.id === selected) cell.classList.add('highlighted');
        if (item.end === null && i === nowSlot) {
          const pct = Math.min(100, Math.max(0, (now - slotTime(i, ymd)) / SLOT * 100));
          cell.style.backgroundImage = `linear-gradient(90deg,${color} ${pct}%,${mix(color, .33)} ${pct}%)`;
        }
        if (!marker.has(item)) {
          marker.set(item, true);
          const mark = element('i', item.end === null ? 'start-mark active-mark' : 'start-mark');
          cell.append(mark);
        }
      }
      if (plan && i === nowSlot) cell.classList.add('hatched');
      if (item && !mini && !rowNodes.some(previous => previous === item)) {
        rowNodes.push(item);
        const key = button('slot-key', item.title, () => onSelect(item));
        cell.append(key);
      }
      cell.style.gridColumn = c + 1;
      row.append(cell);
    }
    line.append(row);
    rows.append(line);
    if (summary && r === summaryRow) rows.append(summary);
  }
  for (const [item, { run }] of labels) run.append(element('span', 'plan-title', item.title));
  scroll.append(rows);
  wrapper.classList.toggle('plan-grid', plan && !mini);
  wrapper.append(headings, scroll);
  // 계획: 빈 칸 어디든 추가. 기록: 이미 지나간(칸 끝이 현재 이전인) 빈 칸만 추가.
  const canAdd = index => plan || slotTime(index + 1, ymd) <= now;
  if (!mini) enablePointer(rows, scroll, cells, slots, ymd, canAdd, onSelect, onAdd);
  return {
    wrapper, scroll, row: index => rows.querySelector(`[data-row="${index}"]`),
    clearPreview: () => rows.querySelectorAll('.dragged').forEach(cell => cell.classList.remove('dragged'))
  };
}

function enablePointer(rows, scroll, cells, slots, ymd, canAdd, onSelect, onAdd) {
  let gesture;
  let frame;
  let painted = [];
  let bubble;
  const locate = (x, y) => {
    const bounds = scroll.getBoundingClientRect();
    const rect = rows.querySelector('.tiles').getBoundingClientRect();
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    const target = document.elementFromPoint(clamp(x, rect.left + 1, rect.right - 1), clamp(y, bounds.top + 1, bounds.bottom - 1));
    const row = target?.closest('.hour-line');
    if (!row) return gesture.last;
    const col = clamp(Math.floor((x - rect.left) / ((rect.width + 3) / 12)), 0, 11);
    return Number(row.dataset.row) * 12 + col;
  };
  function clear() {
    painted.forEach(cell => cell.classList.remove('dragged'));
    painted = [];
    bubble?.remove();
    bubble = null;
  }
  function paint() {
    gesture.last = locate(gesture.x, gesture.y);
    const low = Math.min(gesture.first, gesture.last);
    const high = Math.max(gesture.first, gesture.last);
    painted.forEach(cell => cell.classList.remove('dragged'));
    painted = cells.slice(low, high + 1);
    painted.forEach(cell => cell.classList.add('dragged'));
    const finish = formatTime(dragRange(gesture.first, gesture.last, ymd).end);
    if (!bubble) {
      bubble = element('div', 'drag-bubble');
      bubble.append(element('small', '', '종료 시간'), element('strong'));
      document.body.append(bubble);
    }
    bubble.lastChild.textContent = finish;
    bubble.style.left = `${Math.min(innerWidth - 158, gesture.x + 22)}px`;
    bubble.style.top = `${Math.min(innerHeight - 80, gesture.y + 38)}px`;
  }
  function autoScroll() {
    if (!gesture?.adding) return;
    const bounds = scroll.getBoundingClientRect();
    const y = gesture.y;
    const offset = y < bounds.top + 30 ? -5 : y > bounds.bottom - 30 ? 5 : 0;
    if (offset) {
      scroll.scrollTop += offset;
      paint();
    }
    frame = requestAnimationFrame(autoScroll);
  }
  rows.addEventListener('pointerdown', event => {
    const tile = event.target.closest('[data-slot]');
    if (!tile || !event.isPrimary || event.button !== 0) return;
    const first = Number(tile.dataset.slot);
    gesture = { id: event.pointerId, first, last: first, x: event.clientX, y: event.clientY,
      initialY: event.clientY, initialX: event.clientX, scroll: scroll.scrollTop,
      adding: Boolean(onAdd && !slots[first] && canAdd(first)), moved: false };
    rows.classList.add('pointer-active');
    rows.setPointerCapture(event.pointerId);
    if (gesture.adding) {
      paint();
      frame = requestAnimationFrame(autoScroll);
    }
  });
  rows.addEventListener('pointermove', event => {
    if (gesture?.id !== event.pointerId) return;
    gesture.x = event.clientX;
    gesture.y = event.clientY;
    const distance = event.clientY - gesture.initialY;
    gesture.moved ||= Math.hypot(distance, event.clientX - gesture.initialX) > 7;
    if (gesture.adding) paint();
    else if (gesture.moved) scroll.scrollTop = gesture.scroll - distance;
  });
  function finish(event) {
    if (gesture?.id !== event.pointerId) return;
    const completed = event.type === 'pointerup';
    if (completed && gesture.adding) gesture.last = locate(event.clientX, event.clientY);
    const { adding, first, last, moved } = gesture;
    gesture = null;
    rows.classList.remove('pointer-active');
    cancelAnimationFrame(frame);
    clear();
    if (completed && adding) {
      cells.slice(Math.min(first, last), Math.max(first, last) + 1)
        .forEach(cell => cell.classList.add('dragged'));
      onAdd(dragRange(first, last, ymd));
    } else if (completed && !moved) onSelect(slots[first]);
  }
  rows.addEventListener('pointerup', finish);
  rows.addEventListener('pointercancel', finish);
  rows.addEventListener('lostpointercapture', finish);
}
