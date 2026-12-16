import { PALETTE } from './model.mjs';

const paths = {
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="4"/><path d="M3.5 10h17M8 3v3.5M16 3v3.5M8 15h.1m3.9 0h.1m3.9 0h.1"/>',
  record: '<rect x="3" y="6" width="15" height="15" rx="4.2"/><path d="M19 2.5v6M16 5.5h6"/>',
  review: '<rect x="3" y="3.5" width="18" height="17" rx="4.5"/><circle cx="12" cy="12" r="4.6"/><path d="M12 9.8V12l1.6 1.1"/>',
  plan: '<path d="M20 9v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a4 4 0 0 1 4-4h7"/><circle cx="18" cy="6" r="4"/><path d="m16 6 1.4 1.4L20 5"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  next: '<path d="m9 5 7 7-7 7"/>',
  prev: '<path d="m15 5-7 7 7 7"/>',
  down: '<path d="m5 9 7 7 7-7"/>',
  up: '<path d="m5 15 7-7 7 7"/>'
};

export function icon(name, size = 22) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${name === 'check' ? 2.6 : 1.9}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
}

export function element(tag, className = '', content) {
  const node = document.createElement(tag);
  node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

export function button(className, label, action, glyph, size) {
  const node = element('button', className, glyph ? undefined : label);
  node.type = 'button';
  if (glyph) {
    node.setAttribute('aria-label', label);
    node.innerHTML = icon(glyph, size);
  }
  if (action) node.addEventListener('click', action);
  return node;
}

export function swatch(className, color) {
  const node = element('span', className);
  if (color != null) node.style.backgroundColor = PALETTE[color];
  return node;
}

export function mix(color, weight, base = '#FFFFFF') {
  const rgb = hex => [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16));
  const background = rgb(base);
  return 'rgb(' + rgb(color).map((channel, i) => Math.round(channel * weight + background[i] * (1 - weight))).join(',') + ')';
}

export function palette(selected, change, save) {
  const bar = element('div', save ? 'palette floating-palette' : 'palette');
  if (save) bar.append(button('round accent', '저장', save, 'check', 24));
  const colors = element('div', 'colors');
  const choices = PALETTE.map((color, index) => {
    const sw = button('color-choice', '', () => {
      select(index);
      change(index);
    });
    sw.setAttribute('aria-label', `색상 ${index + 1}`);
    sw.style.backgroundColor = color;
    colors.append(sw);
    return sw;
  });
  function select(index) {
    choices.forEach((choice, i) => choice.setAttribute('aria-pressed', i === index));
  }
  select(selected);
  bar.append(colors);
  return bar;
}
