/* =====================================================================
   05 — Right-hand style panel (text, spacing, size, position, border,
   lists, images, nav dropdowns), copy/paste, and "Move styles to stylesheet".
   Style changes are written as inline styles on the element; the
   "Move styles to stylesheet" button turns them into a CSS class rule.
   ===================================================================== */
const {
  styleFontFamily, styleFontSize, styleFontSizeOut, styleColor, styleBgColor, styleBgClearBtn,
  styleBoldBtn, styleItalicBtn, styleUnderlineBtn, alignLeftBtn, alignCenterBtn, alignRightBtn, alignJustifyBtn,
  styleMargin, styleMarginOut, stylePadding, stylePaddingOut, styleGap, styleGapOut,
  styleWidthSlider, styleWidth, styleWidthComputed, styleHeightSlider, styleHeight, styleHeightComputed, styleSizeResetBtn, styleSizeFullBtn,
  stylePosition, posOffsetGroup, styleTopSlider, styleTop, styleLeftSlider, styleLeft, styleRightSlider, styleRight, styleBottomSlider, styleBottom,
  styleZIndex, styleZIndexOut, styleCenterAbsoluteBtn, styleResetPositionBtn,
  borderTopBtn, borderRightBtn, borderBottomBtn, borderLeftBtn, styleBorderWidth, styleBorderWidthOut, styleBorderStyle, styleBorderColor, styleRadius, styleRadiusOut,
  listGroup, styleListType, imageGroup, styleImgWidth, styleImgWidthOut, imgAlignLeftBtn, imgAlignCenterBtn, imgAlignRightBtn, imgResetBtn,
  imgAddHeaderBtn, imgAddFooterBtn, imgRemoveHeaderBtn, imgRemoveFooterBtn,
  navGroup, navGroupSelLabel, makeDropdownBtn, addDropdownItemBtn, styleToCssBtn,
  clipboardStatus, pasteAfterBtn, pasteTopBtn,
  dropdownItemPanel, dropdownItemTarget, dropdownItemLabel, dropdownItemPageSelect, dropdownItemCancelBtn, dropdownItemAddBtn,
} = ui;

const px = v => { const n = parseFloat(v); return isNaN(n) ? 0 : n; };
const csOf = el => el.ownerDocument.defaultView.getComputedStyle(el);
function rgbToHex(rgb) {
  const m = String(rgb).match(/\d+(\.\d+)?/g);
  return m ? '#' + m.slice(0, 3).map(n => Math.round(+n).toString(16).padStart(2, '0')).join('') : '#000000';
}
const isLiInNav = el => { const li = el && el.closest && el.closest('li'); return li && li.closest('nav') ? li : null; };
const ALIGN_BTNS = { left: alignLeftBtn, center: alignCenterBtn, right: alignRightBtn, justify: alignJustifyBtn };
const BORDER_SIDES = [['Top', borderTopBtn], ['Right', borderRightBtn], ['Bottom', borderBottomBtn], ['Left', borderLeftBtn]];
const setOut = (out, v, unit = 'px') => { out.textContent = Math.round(v) + unit; };

/* ---------- Fill the panel from the selected element ---------- */
function populateStylePanel(el) {
  if (!el || el.nodeType !== 1) { show(styleControls, false); return; }
  show(styleControls, true);
  const cs = csOf(el);
  styleFontFamily.value = el.style.fontFamily || '';
  styleFontSize.value = px(cs.fontSize); setOut(styleFontSizeOut, px(cs.fontSize));
  styleColor.value = rgbToHex(cs.color);
  styleBgColor.value = /^rgba?\(/.test(cs.backgroundColor) && !/,\s*0\)$/.test(cs.backgroundColor) ? rgbToHex(cs.backgroundColor) : '#ffffff';
  styleBoldBtn.classList.toggle('toggled', parseInt(cs.fontWeight, 10) >= 600);
  styleItalicBtn.classList.toggle('toggled', cs.fontStyle === 'italic');
  styleUnderlineBtn.classList.toggle('toggled', (cs.textDecorationLine || '').includes('underline'));
  Object.entries(ALIGN_BTNS).forEach(([k, b]) => b.classList.toggle('toggled', cs.textAlign === k || (k === 'left' && cs.textAlign === 'start')));

  const margin = px(cs.marginTop) || px(cs.marginLeft), padding = px(cs.paddingTop) || px(cs.paddingLeft), gap = px(cs.columnGap || cs.gap);
  styleMargin.value = Math.min(margin, 100); setOut(styleMarginOut, margin);
  stylePadding.value = Math.min(padding, 100); setOut(stylePaddingOut, padding);
  styleGap.value = Math.min(gap, 120); setOut(styleGapOut, gap);

  const w = px(cs.width), h = px(cs.height);
  styleWidthComputed.textContent = 'computed: ' + Math.round(w) + 'px';
  styleHeightComputed.textContent = 'computed: ' + Math.round(h) + 'px';
  styleWidthSlider.max = Math.max(1200, w * 1.5); styleHeightSlider.max = Math.max(800, h * 1.5);
  styleWidthSlider.value = el.style.width ? px(el.style.width) : w;
  styleHeightSlider.value = el.style.height ? px(el.style.height) : h;
  styleWidth.value = el.style.width || ''; styleHeight.value = el.style.height || '';

  stylePosition.value = cs.position || 'static';
  show(posOffsetGroup, cs.position !== 'static');
  OFFSETS.forEach(([prop, slider, input]) => { slider.value = px(cs[prop]); input.value = el.style[prop] || ''; });
  const zi = parseInt(cs.zIndex, 10) || 0;
  styleZIndex.value = Math.max(-10, Math.min(100, zi)); styleZIndexOut.textContent = zi;

  let maxW = 0, sStyle = 'solid', sColor = cs.color;
  BORDER_SIDES.forEach(([side, btn]) => {
    const bw = px(cs['border' + side + 'Width']), on = bw > 0 && cs['border' + side + 'Style'] !== 'none';
    btn.classList.toggle('toggled', on);
    if (on) { maxW = Math.max(maxW, bw); sStyle = cs['border' + side + 'Style']; sColor = cs['border' + side + 'Color']; }
  });
  styleBorderWidth.value = Math.min(maxW, 20); setOut(styleBorderWidthOut, maxW);
  styleBorderStyle.value = sStyle; styleBorderColor.value = rgbToHex(sColor);
  styleRadius.value = Math.min(px(cs.borderTopLeftRadius), 100); setOut(styleRadiusOut, px(cs.borderTopLeftRadius));

  const isList = el.tagName === 'UL' || el.tagName === 'OL';
  show(listGroup, isList);
  if (isList) styleListType.value = cs.listStyleType || 'disc';
  show(imageGroup, el.tagName === 'IMG');
  if (el.tagName === 'IMG') {
    const iw = el.style.width.endsWith('%') ? px(el.style.width) : 100;
    styleImgWidth.value = Math.min(iw, 100); styleImgWidthOut.textContent = styleImgWidth.value + '%';
  }
  const navLi = isLiInNav(el);
  show(navGroup, !!navLi);
  if (navLi) {
    navGroupSelLabel.textContent = describeEl(navLi);
    const hasMenu = !!navLi.querySelector(':scope > .dropdown-menu');
    show(addDropdownItemBtn, hasMenu, 'inline-block');
    makeDropdownBtn.textContent = hasMenu ? 'Dropdown already added ✓' : '+ Add Dropdown to This Item';
    makeDropdownBtn.disabled = hasMenu;
  }
  styleToCssBtn.disabled = !(el.getAttribute('style') || '').trim();
}

/* Apply a change to the selected element. Slider drags are merged into one undo step. */
function withSelected(fn, { discrete = false } = {}) {
  if (!selected) return;
  fn(selected);
  discrete ? syncHtmlFromFrame() : syncSoon();
  styleToCssBtn.disabled = !(selected.getAttribute('style') || '').trim();
  positionToolbar();
}
const onInput = (input, fn, evt = 'input') => input.addEventListener(evt, () => withSelected(fn, { discrete: evt !== 'input' }));
const onClick = (btn, fn) => btn.addEventListener('click', () => withSelected(fn, { discrete: true }));

/* ---------- Text ---------- */
onInput(styleFontFamily, el => { el.style.fontFamily = styleFontFamily.value; }, 'change');
onInput(styleFontSize, el => { setOut(styleFontSizeOut, styleFontSize.value); el.style.fontSize = styleFontSize.value + 'px'; });
onInput(styleColor, el => { el.style.color = styleColor.value; });
onInput(styleBgColor, el => { el.style.backgroundColor = styleBgColor.value; });
onClick(styleBgClearBtn, el => { el.style.backgroundColor = ''; });
[[styleBoldBtn, 'fontWeight', 'bold', 'normal'], [styleItalicBtn, 'fontStyle', 'italic', 'normal'], [styleUnderlineBtn, 'textDecoration', 'underline', 'none']]
  .forEach(([btn, prop, on, off]) => onClick(btn, el => {
    const isOn = btn.classList.toggle('toggled');
    el.style[prop] = isOn ? on : off;
  }));
Object.entries(ALIGN_BTNS).forEach(([val, btn]) => onClick(btn, el => {
  el.style.textAlign = val;
  Object.values(ALIGN_BTNS).forEach(b => b.classList.toggle('toggled', b === btn));
}));

/* ---------- Spacing ---------- */
onInput(styleMargin, el => { setOut(styleMarginOut, styleMargin.value); el.style.margin = styleMargin.value + 'px'; });
onInput(stylePadding, el => { setOut(stylePaddingOut, stylePadding.value); el.style.padding = stylePadding.value + 'px'; });
onInput(styleGap, el => {
  setOut(styleGapOut, styleGap.value);
  if (!/flex|grid/.test(csOf(el).display)) { el.style.display = 'flex'; el.style.flexWrap = 'nowrap'; } // only when we turn it into a row
  el.style.gap = styleGap.value + 'px';
});

/* ---------- Size ---------- */
function bindSlider(prop, slider, input, computedOut) {
  onInput(slider, el => {
    input.value = slider.value + 'px';
    el.style[prop] = slider.value + 'px';
    if (computedOut) computedOut.textContent = 'computed: ' + Math.round(px(csOf(el)[prop])) + 'px';
  });
  const applyText = () => withSelected(el => {
    const v = input.value.trim();
    el.style[prop] = v;
    if (!isNaN(parseFloat(v))) slider.value = parseFloat(v);
  }, { discrete: true });
  input.addEventListener('change', applyText);
  input.addEventListener('keydown', e => { if (e.key === 'Enter') applyText(); });
}
bindSlider('width', styleWidthSlider, styleWidth, styleWidthComputed);
bindSlider('height', styleHeightSlider, styleHeight, styleHeightComputed);
onClick(styleSizeResetBtn, el => { el.style.width = el.style.height = ''; populateStylePanel(el); });
onClick(styleSizeFullBtn, el => { el.style.width = '100%'; el.style.height = ''; populateStylePanel(el); });

/* ---------- Position ---------- */
const OFFSETS = [['top', styleTopSlider, styleTop], ['left', styleLeftSlider, styleLeft], ['right', styleRightSlider, styleRight], ['bottom', styleBottomSlider, styleBottom]];
OFFSETS.forEach(([prop, slider, input]) => bindSlider(prop, slider, input));
onInput(stylePosition, el => { el.style.position = stylePosition.value; populateStylePanel(el); }, 'change');
onInput(styleZIndex, el => { styleZIndexOut.textContent = styleZIndex.value; el.style.zIndex = styleZIndex.value; });
onClick(styleCenterAbsoluteBtn, el => {
  Object.assign(el.style, { position: 'absolute', top: '50%', left: '50%', right: '', bottom: '', transform: 'translate(-50%, -50%)' });
  populateStylePanel(el);
});
onClick(styleResetPositionBtn, el => { el.style.top = el.style.left = el.style.right = el.style.bottom = ''; populateStylePanel(el); });

/* Free-drag for absolute/fixed elements in Edit Mode. */
frameLoadHooks.push(fdoc => {
  let drag = null;
  fdoc.addEventListener('mousedown', e => {
    if (!editMode || !selected || e.target !== selected) return;
    const cs = csOf(selected);
    if (cs.position !== 'absolute' && cs.position !== 'fixed') return;
    e.preventDefault();
    drag = { el: selected, x: e.clientX, y: e.clientY, left: px(cs.left), top: px(cs.top) };
  }, true);
  fdoc.addEventListener('mousemove', e => {
    if (!drag) return;
    drag.el.style.left = (drag.left + e.clientX - drag.x) + 'px';
    drag.el.style.top = (drag.top + e.clientY - drag.y) + 'px';
    styleLeft.value = drag.el.style.left; styleTop.value = drag.el.style.top;
    claimEditorChanges();
    positionToolbar();
  });
  fdoc.addEventListener('mouseup', () => { if (drag) { drag = null; syncHtmlFromFrame(); } });
});

/* ---------- Border & shape ---------- */
function applyBorder(el) {
  BORDER_SIDES.forEach(([side, btn]) => {
    const on = btn.classList.contains('toggled');
    el.style['border' + side + 'Width'] = on ? styleBorderWidth.value + 'px' : '0';
    el.style['border' + side + 'Style'] = on ? styleBorderStyle.value : 'none';
    if (on) el.style['border' + side + 'Color'] = styleBorderColor.value;
  });
}
BORDER_SIDES.forEach(([, btn]) => onClick(btn, el => {
  if (btn.classList.toggle('toggled') && px(styleBorderWidth.value) === 0) { styleBorderWidth.value = 2; setOut(styleBorderWidthOut, 2); }
  applyBorder(el);
}));
onInput(styleBorderWidth, el => { setOut(styleBorderWidthOut, styleBorderWidth.value); applyBorder(el); });
onInput(styleBorderStyle, applyBorder, 'change');
onInput(styleBorderColor, applyBorder);
onInput(styleRadius, el => { setOut(styleRadiusOut, styleRadius.value); el.style.borderRadius = styleRadius.value + 'px'; });

/* ---------- Lists ---------- */
onInput(styleListType, el => { el.style.listStyleType = styleListType.value; }, 'change');
function insertList(tag) {
  if (!selected) return;
  const doc = frame.contentDocument, list = doc.createElement(tag);
  ['First item', 'Second item', 'Third item'].forEach(t => { const li = doc.createElement('li'); li.textContent = t; list.appendChild(li); });
  insertAfterSelected(list);
}
ui.insertBulletListBtn.addEventListener('click', () => insertList('ul'));
ui.insertNumberListBtn.addEventListener('click', () => insertList('ol'));

/* ---------- Images ---------- */
onInput(styleImgWidth, el => { styleImgWidthOut.textContent = styleImgWidth.value + '%'; el.style.width = styleImgWidth.value + '%'; el.style.height = 'auto'; });
[[imgAlignLeftBtn, '0', 'auto'], [imgAlignCenterBtn, 'auto', 'auto'], [imgAlignRightBtn, 'auto', '0']].forEach(([btn, ml, mr]) =>
  onClick(btn, el => Object.assign(el.style, { display: 'block', marginLeft: ml, marginRight: mr, float: 'none' })));
onClick(imgResetBtn, el => { ['width', 'height', 'display', 'marginLeft', 'marginRight', 'float'].forEach(p => el.style[p] = ''); populateStylePanel(el); });

function ensureFigure(img) {
  if (img.parentElement.tagName === 'FIGURE') return img.parentElement;
  const figure = frame.contentDocument.createElement('figure');
  figure.style.margin = '0';
  img.parentElement.insertBefore(figure, img);
  figure.appendChild(img);
  return figure;
}
function addImageText(isHeader) {
  if (!selected || selected.tagName !== 'IMG') return;
  const figure = ensureFigure(selected);
  if (!figure.querySelector(isHeader ? ':scope > .img-header' : ':scope > figcaption')) {
    const node = frame.contentDocument.createElement(isHeader ? 'div' : 'figcaption');
    if (isHeader) { node.className = 'img-header'; node.textContent = 'Image header text'; Object.assign(node.style, { fontWeight: 'bold', marginBottom: '6px' }); figure.insertBefore(node, selected); }
    else { node.textContent = 'Image caption'; Object.assign(node.style, { marginTop: '6px', fontSize: '0.9em' }); figure.appendChild(node); }
  }
  syncHtmlFromFrame();
  setStatus(isHeader ? 'Added image header — click it to edit the text.' : 'Added image caption — click it to edit the text.');
}
function removeImageText(isHeader) {
  const fig = selected && selected.tagName === 'IMG' && selected.parentElement.tagName === 'FIGURE' ? selected.parentElement : null;
  const node = fig && fig.querySelector(isHeader ? ':scope > .img-header' : ':scope > figcaption');
  if (node) { node.remove(); syncHtmlFromFrame(); }
}
imgAddHeaderBtn.addEventListener('click', () => addImageText(true));
imgAddFooterBtn.addEventListener('click', () => addImageText(false));
imgRemoveHeaderBtn.addEventListener('click', () => removeImageText(true));
imgRemoveFooterBtn.addEventListener('click', () => removeImageText(false));

/* ---------- Copy / paste across pages ---------- */
function updatePasteButtons() {
  pasteTopBtn.disabled = !clipboardHTML || !hasHtmlOpen();
  pasteAfterBtn.disabled = !clipboardHTML || !selected || selected.tagName === 'BODY';
}
function copyElement(el) {
  // blob: URLs inside the copy stay valid across pages and get turned back into paths on save.
  clipboardHTML = cleanEditorAttrs(el.cloneNode(true), false).outerHTML;
  clipboardLabel = describeEl(el);
  clipboardStatus.textContent = 'Copied ' + clipboardLabel + ' — open any page and use Paste below.';
  updatePasteButtons();
  setStatus('Copied ' + clipboardLabel);
}
function pasteNode(atTop) {
  const fdoc = frame.contentDocument;
  if (!clipboardHTML || !fdoc || !fdoc.body) return;
  const tpl = fdoc.createElement('template');
  tpl.innerHTML = clipboardHTML;
  const node = tpl.content.firstElementChild;
  if (!node) return;
  if (!atTop && insertAfterSelected(node)) { /* inserted */ }
  else { fdoc.body.insertBefore(node, fdoc.body.firstChild); syncHtmlFromFrame(); }
  setStatus('Pasted ' + clipboardLabel + (atTop ? ' at the top of the page.' : '.'));
}
pasteAfterBtn.addEventListener('click', () => pasteNode(false));
pasteTopBtn.addEventListener('click', () => pasteNode(true));

/* ---------- Nav dropdowns ---------- */
let dropdownTargetLi = null;
makeDropdownBtn.addEventListener('click', () => {
  const li = isLiInNav(selected);
  if (!li || li.querySelector(':scope > .dropdown-menu')) return;
  li.classList.add('dropdown');
  li.style.position = 'relative';
  const menu = frame.contentDocument.createElement('ul');
  menu.className = 'dropdown-menu';
  Object.assign(menu.style, { position: 'absolute', top: '100%', left: '0', display: 'none', listStyle: 'none', margin: '0', padding: '6px 0', background: '#fff', border: '1px solid #ccc', minWidth: '160px', zIndex: '50' });
  li.setAttribute('onmouseenter', "this.querySelector('.dropdown-menu').style.display='block'");
  li.setAttribute('onmouseleave', "this.querySelector('.dropdown-menu').style.display='none'");
  li.appendChild(menu);
  syncHtmlFromFrame();
  populateStylePanel(li);
  openDropdownItemPanel(li);
});
function openDropdownItemPanel(li) {
  dropdownTargetLi = li;
  const a = li.querySelector(':scope > a');
  dropdownItemTarget.textContent = a ? a.textContent.trim() : 'this item';
  dropdownItemPageSelect.innerHTML = '';
  dropdownItemPageSelect.add(new Option('— custom link (edit it after adding) —', ''));
  htmlPaths().forEach(p => dropdownItemPageSelect.add(new Option(p, p)));
  dropdownItemLabel.value = '';
  openModal(dropdownItemPanel);
  dropdownItemLabel.focus();
}
addDropdownItemBtn.addEventListener('click', () => { const li = isLiInNav(selected); if (li) openDropdownItemPanel(li); });
dropdownItemCancelBtn.addEventListener('click', () => { closeModal(dropdownItemPanel); dropdownTargetLi = null; });
dropdownItemAddBtn.addEventListener('click', () => {
  const menu = dropdownTargetLi && dropdownTargetLi.isConnected && dropdownTargetLi.querySelector(':scope > .dropdown-menu');
  if (!menu) { closeModal(dropdownItemPanel); return; }
  const page = dropdownItemPageSelect.value;
  const label = dropdownItemLabel.value.trim() || (page ? titleCase(baseName(page)) : 'New link');
  const doc = frame.contentDocument, li = doc.createElement('li'), a = doc.createElement('a');
  a.setAttribute('href', page ? relPath(dirOf(currentPreviewPath || ''), page) : '#');
  a.textContent = label;
  Object.assign(a.style, { display: 'block', padding: '6px 14px', whiteSpace: 'nowrap', color: '#222' });
  li.appendChild(a); menu.appendChild(li);
  syncHtmlFromFrame();
  dropdownItemLabel.value = ''; dropdownItemPageSelect.value = '';
  dropdownItemLabel.focus();
  setStatus('Added "' + label + '" to the dropdown.');
});

/* ---------- Move inline styles into a stylesheet as a class rule ---------- */
const cssTexts = () => filesOfKind('css').map(p => files[p].text || '').join('\n');
function uniqueClassName(base) {
  base = base.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^[^a-z_]+/, '') || 'custom';
  const all = cssTexts() + htmlPaths().map(p => files[p].text).join('\n');
  let name = base, n = 2;
  while (new RegExp('[.\\s"\']' + name + '(?![\\w-])').test(all)) name = base + '-' + n++;
  return name;
}
styleToCssBtn.addEventListener('click', async () => {
  const el = selected, page = currentPreviewPath;
  const inline = el && el.style.cssText.trim();
  if (!inline) return uiAlert('No inline styles', 'This element has no styles of its own yet. Change something in the panel first.');
  const linked = [...getLinkedProjectFiles(page)].filter(p => files[p].kind === 'css' && p !== DEFINITIONS_CSS_PATH);
  const NEW = '__new__', fallback = files['css/styles.css'] ? 'css/styles.css' : uniquePath('css/styles.css');
  const options = linked.map(p => ({ value: p, label: p }))
    .concat([{ value: NEW, label: (files[fallback] ? 'Link and use ' : '+ Create ') + fallback }]);
  const res = await uiDialog({
    title: 'Move styles to a stylesheet',
    html: `Moves this element's own styles (<code>${escHtml(inline)}</code>) into a CSS class rule, and gives the element that class. ` +
      'Keeps your HTML clean and lets you reuse the look. <br><br>Stylesheet, then class name:',
    select: options, input: true, value: uniqueClassName((el.classList[0] || el.tagName) + '-style'), okLabel: 'Move styles',
  });
  if (!res || !el.isConnected) return;
  const cls = res.value.trim().replace(/^\./, '');
  if (!/^-?[_a-zA-Z][\w-]*$/.test(cls)) return uiAlert('Invalid class name', 'Use letters, numbers, - and _ (and start with a letter).');
  const cssPath = res.choice === NEW ? fallback : res.choice;
  if (!files[cssPath]) putFile(cssPath, { kind: 'css', text: '/* Styles */\n' });
  const decls = unmapBlobUrls(inline, dirOf(cssPath)).split(/;\s*(?![^(]*\))/).map(s => s.trim()).filter(Boolean);
  const rule = `\n.${cls} {\n${decls.map(d => '  ' + d + ';').join('\n')}\n}\n`;
  setFileText(cssPath, (files[cssPath].text || '').replace(/\s*$/, '\n') + rule);
  el.classList.add(cls);
  el.removeAttribute('style');
  syncHtmlFromFrame();
  if (!getLinkedProjectFiles(page).has(cssPath)) {
    const doc = parseHtml(files[page].text), link = doc.createElement('link');
    link.rel = 'stylesheet'; link.setAttribute('href', relPath(dirOf(page), cssPath));
    doc.head.appendChild(link);
    setFileText(page, serializeDoc(doc));
    recordLinkedAssets(page, [cssPath]);
  }
  buildPreview(page);
  setStatus(`Moved styles into .${cls} in ${cssPath}. If a more specific rule in your CSS wins over it, make the selector more specific there.`);
});
