/* =====================================================================
   06 — Visual editors for .css and .js files: color pickers and sliders
   for the values found in the file. Edits rewrite just that value in the
   file's text, so everything else (comments, formatting) is untouched.
   ===================================================================== */
const NUM_RE = /^(-?\d*\.?\d+)(px|em|rem|%|vh|vw|deg|s|ms)?$/;
const rebuildPreviewThrottled = rafThrottle(() => currentPreviewPath && buildPreview(currentPreviewPath));

function classifyValue(value) {
  if (/^#([0-9a-f]{3,8})$/i.test(value) || /^rgba?\(/i.test(value)) return 'color';
  if (NUM_RE.test(value)) return 'number';
  return 'text';
}
function toHexColor(value) {
  if (/^#[0-9a-f]{3}$/i.test(value)) return '#' + value.slice(1).split('').map(c => c + c).join('');
  if (/^#[0-9a-f]{6}/i.test(value)) return value.slice(0, 7);
  const m = value.match(/rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i);
  return m ? '#' + [m[1], m[2], m[3]].map(n => (+n).toString(16).padStart(2, '0')).join('') : '#000000';
}
/* Keeps the original alpha when the value was rgba(...) or #rrggbbaa. */
function fromHexColor(hex, original) {
  const a = original.match(/rgba\([^)]*?[,/]\s*([\d.]+%?)\s*\)/i);
  if (a) { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); return `rgba(${r}, ${g}, ${b}, ${a[1]})`; }
  if (/^#[0-9a-f]{8}$/i.test(original)) return hex + original.slice(7);
  return hex;
}

/* Shared row builder: label + control(s) that call onChange(newValueString). */
function valueRow(label, value, kind, onChange) {
  const row = document.createElement('div');
  row.className = 'vdecl';
  row.innerHTML = `<span class="prop"></span>`;
  row.firstChild.textContent = label;
  const out = document.createElement('span');
  out.className = 'valOut'; out.textContent = value;
  if (kind === 'color') {
    const input = Object.assign(document.createElement('input'), { type: 'color', value: toHexColor(value) });
    input.addEventListener('input', () => { const v = fromHexColor(input.value, value); out.textContent = v; onChange(v); });
    row.append(input, out);
  } else if (kind === 'number') {
    const [, n, unit = ''] = value.match(NUM_RE), num = parseFloat(n);
    const max = unit === 'deg' ? 360 : unit === '%' ? 100 : unit === 'px' ? Math.max(200, num * 3) : unit === 'ms' ? Math.max(num * 3, 2000) : unit === 's' ? Math.max(num * 3, 5) : Math.max(Math.abs(num) * 3, 10);
    const input = Object.assign(document.createElement('input'), {
      type: 'range', min: num < 0 ? num * 3 : (unit === 'deg' ? -360 : 0), max,
      step: unit === 's' || (Math.abs(num) < 5 && (unit === '' || unit === 'em' || unit === 'rem')) ? 0.05 : 1, value: num,
    });
    input.addEventListener('input', () => { const v = input.value + unit; out.textContent = v; onChange(v); });
    row.append(input, out);
  } else {
    const input = Object.assign(document.createElement('input'), { type: 'text', value });
    input.addEventListener('change', () => onChange(input.value));
    row.append(input);
  }
  return row;
}

/* Replaces items[idx]'s text range with newValue and shifts the later ranges. */
function applyRangeEdit(state, idx, newValue) {
  const it = state.items[idx];
  state.text = state.text.slice(0, it.start) + newValue + state.text.slice(it.end);
  const shift = newValue.length - (it.end - it.start);
  it.value = newValue; it.end = it.start + newValue.length;
  state.items.forEach((o, i) => { if (i !== idx && o.start > it.start) { o.start += shift; o.end += shift; } });
  commitTextDebounced(state.path, state.text, 600);
  rebuildPreviewThrottled();
}

/* ---------- CSS ---------- */
function scanCssDecls(text) {
  const items = [], ruleRe = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = ruleRe.exec(text))) {
    const selector = m[1].replace(/\/\*[\s\S]*?\*\//g, '').trim();
    if (!selector || selector.startsWith('@')) continue;
    const bodyStart = m.index + m[0].indexOf('{') + 1, declRe = /([\w-]+)\s*:\s*([^;]+)(;|$)/g;
    let d;
    while ((d = declRe.exec(m[2]))) {
      const value = d[2].trim();
      if (!value) continue;
      const colon = d[0].indexOf(':'), after = d[0].slice(colon + 1);
      const start = bodyStart + d.index + colon + 1 + (after.length - after.trimStart().length);
      items.push({ selector, label: d[1], value, start, end: start + value.length });
    }
  }
  return items;
}
let cssState = { path: null, text: '', items: [] };
function renderCssVisual(path) {
  cssState = { path, text: files[path].text || '', items: scanCssDecls(files[path].text || '') };
  visualPane.innerHTML = '';
  if (!cssState.items.length) { visualPane.innerHTML = '<p class="hint">No editable rules found — use the Code tab to edit this file.</p>'; return; }
  const groups = {};
  cssState.items.forEach((d, i) => (groups[d.selector] = groups[d.selector] || []).push(i));
  Object.entries(groups).forEach(([selector, idxs]) => {
    const card = document.createElement('div');
    card.className = 'vrule';
    const head = document.createElement('div');
    head.className = 'vrule-head'; head.textContent = selector;
    card.appendChild(head);
    idxs.forEach(i => { const d = cssState.items[i]; card.appendChild(valueRow(d.label, d.value, classifyValue(d.value), v => applyRangeEdit(cssState, i, v))); });
    visualPane.appendChild(card);
  });
}

/* ---------- JS (tweakable numbers and colors) ---------- */
const COLORISH_LINE = /color|background|fill|stroke|border|shadow|style|theme|#[0-9a-f]{6}\b/i;
function scanJsTweakables(text) {
  const found = [];
  const patterns = [
    { re: /\b(duration|delay|speed|distance|scale|rotate|degrees?|opacity|amplitude|frequency|threshold|offset|width|height|radius)\s*[:=]\s*(-?\d*\.?\d+)/gi, kind: 'number' },
    { re: /\b(setTimeout|setInterval)\s*\([\s\S]{1,200}?,\s*(\d+)\s*\)/g, kind: 'number' },
    { re: /\b(translateX|translateY|translate|scale|rotate|rotateX|rotateY|skew)\(\s*(-?\d*\.?\d+)/g, kind: 'number' },
    { re: /()(?<=['"`:\s(,])(#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b)/g, kind: 'color' },
  ];
  patterns.forEach(({ re, kind }) => {
    let m;
    while ((m = re.exec(text))) {
      const value = m[2], start = m.index + m[0].lastIndexOf(value);
      if (kind === 'color') {
        const lineStart = text.lastIndexOf('\n', start) + 1, line = text.slice(lineStart, text.indexOf('\n', start) === -1 ? undefined : text.indexOf('\n', start));
        if (!COLORISH_LINE.test(line.replace(value, ''))) continue; // skip things like querySelector('#add')
      }
      found.push({ label: m[1] || 'color', kind, value, start, end: start + value.length });
    }
  });
  found.sort((a, b) => a.start - b.start);
  let lastEnd = -1;
  return found.filter(f => f.start >= lastEnd && (lastEnd = f.end, true));
}
let jsState = { path: null, text: '', items: [] };
function renderJsVisual(path) {
  jsState = { path, text: files[path].text || '', items: scanJsTweakables(files[path].text || '') };
  visualPane.innerHTML = '';
  if (!jsState.items.length) {
    visualPane.innerHTML = '<p class="hint">No obvious tweakable values found (durations, delays, speeds, transforms, colors). Use the Code tab to edit this file.</p>';
    return;
  }
  visualPane.insertAdjacentHTML('beforeend', '<div class="vgroup-title">Detected animation / style values</div>');
  const card = document.createElement('div');
  card.className = 'vrule';
  jsState.items.forEach((it, i) => card.appendChild(valueRow(it.label, it.value, it.kind, v => applyRangeEdit(jsState, i, v))));
  visualPane.appendChild(card);
}
