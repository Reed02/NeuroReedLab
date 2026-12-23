/* =====================================================================
   02 — DOM references, status line, and the app's dialogs
   (uiAlert / uiConfirm / uiPrompt / pickLink / guard) which replace the
   browser's alert()/confirm()/prompt().
   ===================================================================== */
const $ = id => document.getElementById(id);
const show = (el, on = true, display = 'block') => { el.style.display = on ? display : 'none'; };

// Every name below matches its element id in index.html.
const REF_IDS = `
  folderInput openFolderEditBtn fileInput newFileBtn navToolbarBtn linkFilesToolbarBtn validateBtn editToggle
  helpBtn statusText dirtyBadge saveBtn
  fileTreeList fileTreeBreadcrumb
  curFileLabel tabVisual tabCode undoBtn redoBtn widthDesktopBtn widthTabletBtn widthMobileBtn deleteFileBtn
  stage placeholder frameWrap previewFrame visualPane codePane codePaneHint codeTextarea
  quickStartToggle quickStartContent navDetectBanner navDetectBannerText navDetectBannerEdit navbarBtn linkFilesBtn
  selInfo selNote styleControls
  styleFontFamily styleFontSize styleFontSizeOut styleColor styleBgColor styleBgClearBtn
  styleBoldBtn styleItalicBtn styleUnderlineBtn alignLeftBtn alignCenterBtn alignRightBtn alignJustifyBtn
  styleMargin styleMarginOut stylePadding stylePaddingOut styleGap styleGapOut
  styleWidthSlider styleWidth styleWidthComputed styleHeightSlider styleHeight styleHeightComputed styleSizeResetBtn styleSizeFullBtn
  stylePosition posOffsetGroup styleTopSlider styleTop styleLeftSlider styleLeft styleRightSlider styleRight styleBottomSlider styleBottom
  styleZIndex styleZIndexOut styleCenterAbsoluteBtn styleResetPositionBtn
  borderTopBtn borderRightBtn borderBottomBtn borderLeftBtn styleBorderWidth styleBorderWidthOut styleBorderStyle styleBorderColor styleRadius styleRadiusOut
  listGroup styleListType
  imageGroup styleImgWidth styleImgWidthOut imgAlignLeftBtn imgAlignCenterBtn imgAlignRightBtn imgResetBtn
  imgAddHeaderBtn imgAddFooterBtn imgRemoveHeaderBtn imgRemoveFooterBtn
  navGroup navGroupSelLabel makeDropdownBtn addDropdownItemBtn styleToCssBtn
  insertTextBtn insertImageBtn insertLinkBtn insertBulletListBtn insertNumberListBtn
  clipboardStatus pasteAfterBtn pasteTopBtn
  validatePanel validateResults validateCloseBtn validateExportBtn
  floatToolbar
  defContextMenu defPanel defTermInput defTextInput defLinksList defAddLinkBtn defRemoveBtn defCancelBtn defSaveBtn defCloseBtn
  linkFilesPanel linkFilesCurName linkFilesList linkFilesCancelBtn linkFilesApplyBtn
  navbarPanel navHelpToggle navHelpBox navScanBtn navDetectedList navEditStep navEditStepTitle navbarSubtitle navbarList
  navbarAddCustomBtn navbarCancelBtn navbarApplyBtn navNewJsPath navSrcNewJsBtn
  dropdownItemPanel dropdownItemTarget dropdownItemLabel dropdownItemPageSelect dropdownItemCancelBtn dropdownItemAddBtn
  newFilePanel newFileContextNote newFileFolderSelect newFileCustomFolderWrap newFileCustomFolder newFileNameInput
  newFilePathPreview newFileWarn newFileCancelBtn newFileCreateBtn
  savePanel folderAccessBanner folderAccessName noFolderAccessBanner saveAllToFolderRow saveAllToFolderBtn saveCurrentToFolderBtn
  saveFileName saveCancelBtn saveCurrentSameBtn saveCurrentAsBtn saveAllZipBtn
  helpModal helpCloseBtn helpTabs helpBody
`.trim().split(/\s+/);
const ui = {};
REF_IDS.forEach(id => { ui[id] = $(id); if (!ui[id]) console.warn('[editor] missing element #' + id); });
const {
  folderInput, openFolderEditBtn, fileInput, newFileBtn, navToolbarBtn, linkFilesToolbarBtn, validateBtn, editToggle,
  helpBtn, statusText, dirtyBadge, saveBtn, fileTreeList, fileTreeBreadcrumb,
  curFileLabel, tabVisual, tabCode, undoBtn, redoBtn, widthDesktopBtn, widthTabletBtn, widthMobileBtn, deleteFileBtn,
  stage, placeholder, frameWrap, visualPane, codePane, codePaneHint, codeTextarea,
  quickStartToggle, quickStartContent, navDetectBanner, navDetectBannerText, navDetectBannerEdit, navbarBtn, linkFilesBtn,
  selInfo, selNote, styleControls, floatToolbar,
} = ui;
const frame = ui.previewFrame;

function setStatus(msg) { statusText.textContent = msg; statusText.title = msg; }

/* ---------- Modal helpers ---------- */
// All modals are .modalOverlay elements; Escape closes the top-most one.
const openModal = el => show(el, true, 'flex');
const closeModal = el => show(el, false);
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  const open = [...document.querySelectorAll('.modalOverlay')].filter(m => m.style.display === 'flex');
  if (open.length) { const top = open[open.length - 1]; top._onEscape ? top._onEscape() : closeModal(top); }
});
document.addEventListener('mousedown', e => { // click on the dark backdrop closes a modal
  if (e.target.classList && e.target.classList.contains('modalOverlay') && !e.target.dataset.noBackdropClose) {
    e.target._onEscape ? e.target._onEscape() : closeModal(e.target);
  }
});

/* Generic promise-based dialog. Resolves to null on cancel, otherwise true or the input/select value.
   opts: { title, message, html, input, value, placeholder, select:[{value,label}], selectValue,
           selectFillsInput, okLabel, cancelLabel, danger, alertOnly }
   With both a select and an input (and no selectFillsInput) it resolves to { value, choice }. */
function uiDialog(opts) {
  return new Promise(resolve => {
    const overlay = document.createElement('div');
    overlay.className = 'modalOverlay';
    overlay.style.zIndex = 30000;
    const box = document.createElement('div');
    box.className = 'box';
    box.innerHTML = `<h3></h3><div class="dlgMsg"></div>`;
    box.querySelector('h3').textContent = opts.title || '';
    const msg = box.querySelector('.dlgMsg');
    if (opts.html) msg.innerHTML = opts.html; else msg.textContent = opts.message || '';
    let select = null, input = null;
    if (opts.select) {
      select = document.createElement('select');
      select.className = 'input';
      opts.select.forEach(o => select.add(new Option(o.label, o.value)));
      if (opts.selectValue != null) select.value = opts.selectValue;
      box.appendChild(select);
    }
    if (opts.input) {
      input = document.createElement('input');
      input.type = 'text'; input.className = 'input';
      input.value = opts.value || ''; input.placeholder = opts.placeholder || '';
      box.appendChild(input);
      if (select && opts.selectFillsInput) select.addEventListener('change', () => { if (select.value) input.value = select.value; });
    }
    const row = document.createElement('div');
    row.className = 'row';
    const cancel = document.createElement('button');
    cancel.textContent = opts.cancelLabel || 'Cancel';
    const ok = document.createElement('button');
    ok.textContent = opts.okLabel || 'OK';
    ok.className = opts.danger ? 'btn-danger' : 'btn-primary';
    if (!opts.alertOnly) row.appendChild(cancel);
    row.appendChild(ok);
    box.appendChild(row);
    overlay.appendChild(box);
    document.body.appendChild(overlay);
    openModal(overlay);
    const done = val => { overlay.remove(); resolve(val); };
    overlay._onEscape = () => done(null);
    cancel.onclick = () => done(null);
    ok.onclick = () => done(input && select && !opts.selectFillsInput ? { value: input.value, choice: select.value }
      : input ? input.value : (select ? select.value : true));
    (input || ok).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ok.click(); } });
    setTimeout(() => (input || select || ok).focus(), 0);
  });
}
const uiAlert = (title, message) => uiDialog({ title, message, alertOnly: true });
const uiConfirm = (title, message, okLabel = 'OK', danger = false) => uiDialog({ title, message, okLabel, danger }).then(v => v === true);
const uiPrompt = (title, message, value = '', placeholder = '') => uiDialog({ title, message, input: true, value, placeholder });

/* Shows a friendly explanation instead of silently doing nothing. Returns `conditionMet`. */
function guard(conditionMet, title, message) {
  if (!conditionMet) uiAlert(title, message);
  return conditionMet;
}

/* Link picker: choose a project page or type any URL. Resolves to the href (relative to the
   page currently in the preview) or null. */
function pickLink(currentHref, title = 'Link destination') {
  const pages = htmlPaths();
  const baseDir = dirOf(currentPreviewPath || '');
  const options = [{ value: '', label: '— choose a page in this project —' }]
    .concat(pages.map(p => ({ value: relPath(baseDir, p), label: p })));
  return uiDialog({
    title, message: 'Pick a page from your project, or type any URL (https://…, #section, mailto:…).',
    select: options, selectValue: options.some(o => o.value === currentHref) ? currentHref : '',
    selectFillsInput: true, input: true, value: currentHref || '', placeholder: 'https://… or about.html', okLabel: 'Use this link',
  });
}
