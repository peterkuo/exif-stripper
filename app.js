'use strict';

(() => {
  const el = id => document.getElementById(id);
  const STORAGE_KEY = 'exif-stripper.state';
  const LANG_KEY = 'exif-stripper.language';
  const SCHEMA_VERSION = 1;
  const MAX_UNDO_MS = 5000;

  // Global error escape hatch (never leave a silent broken screen).
  window.addEventListener('error', () => {
    try {
      const t = messages[currentLang()] || messages.en;
      showToast(t.runtimeError, 4500);
    } catch {}
  });
  window.addEventListener('unhandledrejection', () => {
    try {
      const t = messages[currentLang()] || messages.en;
      showToast(t.runtimeError, 4500);
    } catch {}
  });

  // Safe browser storage persistence with schemaVersion and corrupt-JSON fallback.
  function loadPrefs() {
    const defaults = { schemaVersion: SCHEMA_VERSION, keepIcc: false, suffix: 'clean' };
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return defaults;
      return {
        schemaVersion: SCHEMA_VERSION,
        keepIcc: Boolean(parsed.keepIcc),
        suffix: parsed.suffix === 'keep' ? 'keep' : 'clean'
      };
    } catch {
      return defaults;
    }
  }

  function savePrefs() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        schemaVersion: SCHEMA_VERSION,
        keepIcc: prefs.keepIcc,
        suffix: prefs.suffix
      }));
    } catch {}
  }

  const prefs = loadPrefs();
  let langChoice = matchLanguage(new URLSearchParams(location.search).get('lang'));
  try { langChoice ||= matchLanguage(localStorage.getItem(LANG_KEY)); } catch {}

  let items = []; // [{ id, name, mime, isSample, originalBytes, cleanBytes, info, cleanInfo, status, thumbUrl }]
  let selectedId = null;
  let nextItemId = 1;
  let undoBatch = null;
  let toastTimer = 0;
  let primaryMode = 'strip'; // 'strip' | 'download' | 'download-zip'

  // Exposed for site.js manual-update guard: never discard uncleaned user photos.
  window.appHasUncleanUserPhotos = () =>
    items.some(item => !item.isSample && item.status === 'dirty');

  const languageSelect = el('language');
  const helpDialog = el('helpDialog');
  const toastEl = el('toast');
  const toastTextEl = el('toastText');
  const toastUndoBtn = el('toastUndo');

  function currentLang() {
    return langChoice || detectLanguage(navigator.languages, navigator.language);
  }

  function t(key, vars) {
    const code = currentLang();
    let str = (messages[code] && messages[code][key]) || messages.en[key] || key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        str = str.replaceAll('{' + k + '}', String(v));
      }
    }
    return str;
  }

  function showToast(message, durationMs = 1800, undoAction = null) {
    if (!toastEl || !toastTextEl) return;
    clearTimeout(toastTimer);
    toastTextEl.textContent = String(message ?? '');
    if (undoAction) {
      undoBatch = undoAction;
      toastUndoBtn.hidden = false;
      toastUndoBtn.textContent = t('undo');
    } else {
      undoBatch = null;
      toastUndoBtn.hidden = true;
    }
    if (typeof toastEl.showPopover === 'function') {
      try { if (toastEl.matches(':popover-open')) toastEl.hidePopover(); } catch {}
      try { toastEl.showPopover(); } catch {}
    }
    toastEl.classList.add('show');
    toastTimer = setTimeout(() => {
      toastEl.classList.remove('show');
      if (typeof toastEl.hidePopover === 'function') {
        try { if (toastEl.matches(':popover-open')) toastEl.hidePopover(); } catch {}
      }
      undoBatch = null;
      toastUndoBtn.hidden = true;
    }, durationMs);
  }

  toastUndoBtn.onclick = () => {
    if (typeof undoBatch === 'function') {
      const fn = undoBatch;
      undoBatch = null;
      clearTimeout(toastTimer);
      toastEl.classList.remove('show');
      if (typeof toastEl.hidePopover === 'function') {
        try { if (toastEl.matches(':popover-open')) toastEl.hidePopover(); } catch {}
      }
      toastUndoBtn.hidden = true;
      fn();
    }
  };

  function formatBytes(n) {
    if (!Number.isFinite(n) || n <= 0) return '0 B';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  }

  function renderRichText(node, rawText) {
    node.textContent = '';
    const parts = String(rawText || '').split(/(\*\*[^*]+\*\*)/g);
    for (const part of parts) {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        const strong = document.createElement('strong');
        strong.textContent = part.slice(2, -2);
        node.append(strong);
      } else if (part) {
        node.append(document.createTextNode(part));
      }
    }
  }

  function renderVersion() {
    el('version').textContent = RELEASE + ' · ' + t('beta');
  }

  function updateFeedbackLink(code) {
    const fb = el('feedback');
    if (fb) {
      const params = new URLSearchParams({
        app: 'exif-stripper',
        v: typeof RELEASE === 'string' ? RELEASE : 'v001',
        lang: code
      });
      fb.setAttribute('href', 'https://peterkuo.github.io/webApps/feedback/?' + params.toString());
    }
    const more = el('moreApps');
    if (more) {
      more.setAttribute('aria-label', t('moreAppsAria'));
    }
  }

  function translate() {
    const code = currentLang();
    const dict = messages[code] || messages.en;
    document.documentElement.lang = code;
    document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
    document.title = dict.appName;
    el('appTitle').textContent = dict.appName;
    renderVersion();
    languageSelect.options[0].textContent = dict.auto;
    languageSelect.value = langChoice || 'auto';
    el('language').setAttribute('aria-label', dict.language);
    el('help').setAttribute('aria-label', dict.help);
    el('close').setAttribute('aria-label', dict.close);
    for (const node of document.querySelectorAll('[data-text]')) {
      const k = node.dataset.text;
      if (dict[k]) node.textContent = dict[k];
    }
    for (const node of document.querySelectorAll('[data-rich]')) {
      const k = node.dataset.rich;
      renderRichText(node, dict[k] || messages.en[k] || '');
    }
    updateFeedbackLink(code);
    renderUI();
  }

  languageSelect.add(new Option('', 'auto'));
  for (const [code, text] of Object.entries(messages)) {
    languageSelect.add(new Option(text.name, code));
  }
  languageSelect.onchange = () => {
    langChoice = matchLanguage(languageSelect.value);
    try {
      if (langChoice) localStorage.setItem(LANG_KEY, langChoice);
      else localStorage.removeItem(LANG_KEY);
    } catch {}
    if (location.protocol !== 'file:') {
      try {
        const url = new URL(location.href);
        url.searchParams.delete('lang');
        history.replaceState(null, '', url);
      } catch {}
    }
    translate();
  };
  window.addEventListener('languagechange', () => {
    if (!langChoice) translate();
  });

  // Preferences inside Help
  const keepIccEl = el('keepIcc');
  const suffixSelectEl = el('suffixSelect');
  keepIccEl.checked = prefs.keepIcc;
  suffixSelectEl.value = prefs.suffix;

  keepIccEl.onchange = () => {
    prefs.keepIcc = keepIccEl.checked;
    savePrefs();
    // Re-strip any already cleaned photos so preview & downloads match the new preference.
    for (const item of items) {
      if (item.status === 'clean' && item.info.supported) {
        applyStripToItem(item);
      }
    }
    renderUI();
  };
  suffixSelectEl.onchange = () => {
    prefs.suffix = suffixSelectEl.value === 'keep' ? 'keep' : 'clean';
    savePrefs();
  };

  // Share tool button (R053: inside Help top, zero private photo info).
  el('shareBtn').onclick = async () => {
    const shareUrl = location.protocol.startsWith('http')
      ? location.origin + location.pathname
      : 'https://peterkuo.github.io/exif-stripper/';
    const summary = t('shareText');
    if (navigator.share) {
      try {
        await navigator.share({ title: t('appName'), text: summary, url: shareUrl });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    const payload = summary + '\n' + shareUrl;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(payload);
        showToast(t('shareCopied'));
        return;
      }
    } catch {}
    // Fallback copy via temporary textarea
    try {
      const ta = document.createElement('textarea');
      ta.value = payload;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.append(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      showToast(t('shareCopied'));
    } catch {
      showToast(shareUrl, 3500);
    }
  };

  el('help').onclick = () => {
    if (!helpDialog.open) helpDialog.showModal();
  };

  // Keyboard shortcuts: '?' opens Help, 'Escape' closes Help naturally via <dialog>.
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    const tag = event.target?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (event.key === '?' && !helpDialog.open) {
      event.preventDefault();
      helpDialog.showModal();
    }
  });

  // Procedural minimalist sample JPEG (coastal dawn horizon, Muji calm colors) + genuine EXIF/GPS/XMP/ICC/COM metadata.
  function dataUrlToBytes(dataUrl) {
    const comma = dataUrl.indexOf(',');
    const bin = atob(dataUrl.slice(comma + 1));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  // Tiny valid fallback 1x1 JPEG if canvas encoding is unavailable
  const FALLBACK_JPEG = new Uint8Array([
    0xff,0xd8,0xff,0xe0,0x00,0x10,0x4a,0x46,0x49,0x46,0x00,0x01,0x01,0x00,0x00,0x01,0x00,0x01,0x00,0x00,
    0xff,0xdb,0x00,0x43,0x00,0x08,0x06,0x06,0x07,0x06,0x05,0x08,0x07,0x07,0x07,0x09,0x09,0x08,0x0a,0x0c,
    0x14,0x0d,0x0c,0x0b,0x0b,0x0c,0x19,0x12,0x13,0x0f,0x14,0x1d,0x1a,0x1f,0x1e,0x1d,0x1a,0x1c,0x1c,0x20,
    0x24,0x2e,0x27,0x20,0x22,0x2c,0x23,0x1c,0x1c,0x28,0x37,0x29,0x2c,0x30,0x31,0x34,0x34,0x34,0x1f,0x27,
    0x39,0x3d,0x38,0x32,0x3c,0x2e,0x33,0x34,0x32,0xff,0xc0,0x00,0x0b,0x08,0x00,0x01,0x00,0x01,0x01,0x01,
    0x11,0x00,0xff,0xc4,0x00,0x1f,0x00,0x00,0x01,0x05,0x01,0x01,0x01,0x01,0x01,0x01,0x00,0x00,0x00,0x00,
    0x00,0x00,0x00,0x00,0x01,0x02,0x03,0x04,0x05,0x06,0x07,0x08,0x09,0x0a,0x0b,0xff,0xc4,0x00,0xb5,0x10,
    0x00,0x02,0x01,0x03,0x03,0x02,0x04,0x03,0x05,0x05,0x04,0x04,0x00,0x00,0x01,0x7d,0x01,0x02,0x03,0x00,
    0x04,0x11,0x05,0x12,0x21,0x31,0x41,0x06,0x13,0x51,0x61,0x07,0x22,0x71,0x14,0x32,0x81,0x91,0xa1,0x08,
    0x23,0x42,0xb1,0xc1,0x15,0x52,0xd1,0xf0,0x24,0x33,0x62,0x72,0x82,0x09,0x0a,0x16,0x17,0x18,0x19,0x1a,
    0x25,0x26,0x27,0x28,0x29,0x2a,0x34,0x35,0x36,0x37,0x38,0x39,0x3a,0x43,0x44,0x45,0x46,0x47,0x48,0x49,
    0x4a,0x53,0x54,0x55,0x56,0x57,0x58,0x59,0x5a,0x63,0x64,0x65,0x66,0x67,0x68,0x69,0x6a,0x73,0x74,0x75,
    0x76,0x77,0x78,0x79,0x7a,0x83,0x84,0x85,0x86,0x87,0x88,0x89,0x8a,0x92,0x93,0x94,0x95,0x96,0x97,0x98,
    0x99,0x9a,0xa2,0xa3,0xa4,0xa5,0xa6,0xa7,0xa8,0xa9,0xaa,0xb2,0xb3,0xb4,0xb5,0xb6,0xb7,0xb8,0xb9,0xba,
    0xc2,0xc3,0xc4,0xc5,0xc6,0xc7,0xc8,0xc9,0xca,0xd2,0xd3,0xd4,0xd5,0xd6,0xd7,0xd8,0xd9,0xda,0xe1,0xe2,
    0xe3,0xe4,0xe5,0xe6,0xe7,0xe8,0xe9,0xea,0xf1,0xf2,0xf3,0xf4,0xf5,0xf6,0xf7,0xf8,0xf9,0xfa,0xff,0xda,
    0x00,0x08,0x01,0x01,0x00,0x00,0x3f,0x00,0xfb,0xd5,0x00,0x00,0x00,0x1f,0xff,0xd9
  ]);

  function generateSampleJpegBytes() {
    try {
      const c = document.createElement('canvas');
      c.width = 480;
      c.height = 320;
      const ctx = c.getContext('2d');
      if (ctx) {
        const sky = ctx.createLinearGradient(0, 0, 0, 210);
        sky.addColorStop(0, '#c8d6cf');
        sky.addColorStop(0.55, '#e9e5d7');
        sky.addColorStop(1, '#f3dfd0');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, 480, 320);

        // Soft morning sun
        ctx.beginPath();
        ctx.arc(340, 118, 34, 0, Math.PI * 2);
        ctx.fillStyle = '#fff9ee';
        ctx.fill();

        // Distant ridge
        ctx.beginPath();
        ctx.moveTo(0, 205);
        ctx.quadraticCurveTo(110, 132, 220, 185);
        ctx.quadraticCurveTo(335, 138, 480, 198);
        ctx.lineTo(480, 320);
        ctx.lineTo(0, 320);
        ctx.closePath();
        ctx.fillStyle = '#8fa397';
        ctx.fill();

        // Foreground ridge
        ctx.beginPath();
        ctx.moveTo(0, 244);
        ctx.quadraticCurveTo(160, 188, 310, 232);
        ctx.quadraticCurveTo(400, 206, 480, 240);
        ctx.lineTo(480, 320);
        ctx.lineTo(0, 320);
        ctx.closePath();
        ctx.fillStyle = '#4f6b5c';
        ctx.fill();

        // Calm sea/mist base
        ctx.fillStyle = '#345747';
        ctx.fillRect(0, 272, 480, 48);

        const url = c.toDataURL('image/jpeg', 0.9);
        if (url && url.startsWith('data:image/jpeg;base64,')) {
          return ExifEngine.injectSampleMetadata(dataUrlToBytes(url));
        }
      }
    } catch {}
    return ExifEngine.injectSampleMetadata(FALLBACK_JPEG);
  }

  function mimeForFormat(fmt) {
    if (fmt === 'JPEG') return 'image/jpeg';
    if (fmt === 'PNG') return 'image/png';
    if (fmt === 'WEBP') return 'image/webp';
    return 'application/octet-stream';
  }

  function createItemRecord(name, bytes, isSample = false) {
    const info = ExifEngine.inspectImage(bytes);
    const mime = mimeForFormat(info.format);
    const thumbUrl = info.supported
      ? URL.createObjectURL(new Blob([bytes], { type: mime }))
      : '';
    return {
      id: nextItemId++,
      name,
      mime,
      isSample,
      originalBytes: bytes,
      cleanBytes: null,
      info,
      cleanInfo: null,
      status: !info.supported ? 'unsupported' : (info.tags.length > 0 || info.blocks.length > 0 ? 'dirty' : 'clean'),
      thumbUrl
    };
  }

  function loadSample(announce = false) {
    const bytes = generateSampleJpegBytes();
    const record = createItemRecord('morning-ridge-sample.jpg', bytes, true);
    items = [record, ...items.filter(i => !i.isSample)];
    selectedId = record.id;
    renderUI();
    if (announce) showToast(t('sampleLoaded'));
  }

  function revokeItem(item) {
    if (item?.thumbUrl) {
      try { URL.revokeObjectURL(item.thumbUrl); } catch {}
      item.thumbUrl = '';
    }
  }

  function applyStripToItem(item) {
    if (!item.info.supported) return false;
    const stripped = ExifEngine.stripImage(item.originalBytes, { keepIcc: prefs.keepIcc });
    const rechecked = ExifEngine.inspectImage(stripped);
    item.cleanBytes = stripped;
    item.cleanInfo = rechecked;
    item.status = 'clean';
    return true;
  }

  function outputFilename(item) {
    if (prefs.suffix === 'keep') return item.name;
    const dot = item.name.lastIndexOf('.');
    if (dot > 0) return item.name.slice(0, dot) + '-clean' + item.name.slice(dot);
    return item.name + '-clean';
  }

  function triggerDownload(bytes, filename, mime) {
    const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
    const a = document.createElement('a');
    a.setAttribute('href', url);
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch {} }, 10000);
  }

  async function ingestFiles(fileList) {
    const incoming = [...(fileList || [])].filter(Boolean);
    if (!incoming.length) return;

    // Replace built-in sample when the user brings their own photos
    const hadOnlySample = items.length === 1 && items[0].isSample;
    const added = [];
    let skipped = 0;

    for (const file of incoming) {
      try {
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        const rec = createItemRecord(file.name || 'photo.jpg', bytes, false);
        if (!rec.info.supported) skipped++;
        added.push(rec);
      } catch {
        skipped++;
      }
    }

    if (added.length) {
      if (hadOnlySample) {
        for (const old of items) revokeItem(old);
        items = added;
      } else {
        items = [...items, ...added];
      }
      selectedId = added[0].id;
      renderUI();
      if (skipped > 0) showToast(t('addedToast', { n: added.length }) + ' · ' + t('unsupportedToast', { n: skipped }), 2800);
      else showToast(t('addedToast', { n: added.length }));
    } else if (skipped > 0) {
      showToast(t('unsupportedToast', { n: skipped }), 2600);
    }
  }

  // Primary workbench button (Strip -> Download single or ZIP)
  function updatePrimaryButton() {
    const btn = el('primaryBtn');
    const clearBtn = el('clearBtn');
    clearBtn.disabled = items.length === 0;

    const supported = items.filter(i => i.info.supported);
    const dirty = supported.filter(i => i.status === 'dirty');
    const clean = supported.filter(i => i.status === 'clean');

    if (dirty.length > 0) {
      primaryMode = 'strip';
      btn.disabled = false;
      btn.textContent = supported.length === 1 ? t('stripOne') : t('stripAll');
    } else if (clean.length === 1) {
      primaryMode = 'download';
      btn.disabled = false;
      btn.textContent = t('downloadClean');
    } else if (clean.length > 1) {
      primaryMode = 'download-zip';
      btn.disabled = false;
      btn.textContent = t('downloadZip');
    } else {
      primaryMode = 'strip';
      btn.disabled = true;
      btn.textContent = t('stripAll');
    }
  }

  el('primaryBtn').onclick = () => {
    if (primaryMode === 'strip') {
      let count = 0;
      for (const item of items) {
        if (item.info.supported && item.status === 'dirty') {
          if (applyStripToItem(item)) count++;
        }
      }
      renderUI();
      if (count > 0) showToast(t('strippedToast', { n: count }));
    } else if (primaryMode === 'download') {
      const target = items.find(i => i.info.supported && i.status === 'clean');
      if (!target) return;
      const bytes = target.cleanBytes || target.originalBytes;
      triggerDownload(bytes, outputFilename(target), target.mime);
      showToast(t('downloadedToast'));
    } else if (primaryMode === 'download-zip') {
      const targets = items.filter(i => i.info.supported && i.status === 'clean');
      if (!targets.length) return;
      const entries = targets.map(item => ({
        name: outputFilename(item),
        bytes: item.cleanBytes || item.originalBytes
      }));
      const zipBytes = ExifEngine.createZip(entries);
      triggerDownload(zipBytes, 'cleaned-photos.zip', 'application/zip');
      showToast(t('zipToast', { n: targets.length }));
    }
  };

  // Safe destructive clear with 5-second Undo (R099)
  el('clearBtn').onclick = () => {
    if (!items.length) return;
    const backup = items;
    const prevSelected = selectedId;
    items = [];
    selectedId = null;
    renderUI();
    showToast(t('clearedToast'), MAX_UNDO_MS, () => {
      items = backup;
      selectedId = prevSelected;
      renderUI();
    });
  };

  el('sampleBtn').onclick = () => loadSample(true);
  el('emptySampleBtn').onclick = () => loadSample(true);

  el('singleStripBtn').onclick = () => {
    const item = items.find(i => i.id === selectedId);
    if (!item || !item.info.supported) return;
    applyStripToItem(item);
    renderUI();
    showToast(t('strippedToast', { n: 1 }));
  };

  el('singleDownloadBtn').onclick = () => {
    const item = items.find(i => i.id === selectedId);
    if (!item || !item.info.supported) return;
    const bytes = item.cleanBytes || item.originalBytes;
    triggerDownload(bytes, outputFilename(item), item.mime);
    showToast(t('downloadedToast'));
  };

  el('singleRemoveBtn').onclick = () => {
    const idx = items.findIndex(i => i.id === selectedId);
    if (idx === -1) return;
    const removed = items[idx];
    items.splice(idx, 1);
    selectedId = items[Math.min(idx, items.length - 1)]?.id ?? null;
    renderUI();
    showToast(t('removeItem') + ': ' + removed.name, MAX_UNDO_MS, () => {
      items.splice(Math.min(idx, items.length), 0, removed);
      selectedId = removed.id;
      renderUI();
    });
  };

  // File drop zone & paste support
  const dropZone = el('dropZone');
  const fileInput = el('fileInput');
  el('browseBtn').onclick = e => {
    e.stopPropagation();
    fileInput.value = '';
    fileInput.click();
  };
  dropZone.onclick = () => {
    fileInput.value = '';
    fileInput.click();
  };
  dropZone.onkeydown = e => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInput.value = '';
      fileInput.click();
    }
  };
  fileInput.onchange = () => ingestFiles(fileInput.files);

  ['dragenter', 'dragover'].forEach(ev => {
    dropZone.addEventListener(ev, e => {
      e.preventDefault();
      dropZone.classList.add('drag-over');
    });
  });
  ['dragleave', 'drop'].forEach(ev => {
    dropZone.addEventListener(ev, e => {
      e.preventDefault();
      dropZone.classList.remove('drag-over');
    });
  });
  dropZone.addEventListener('drop', e => {
    if (e.dataTransfer?.files?.length) ingestFiles(e.dataTransfer.files);
  });
  window.addEventListener('dragover', e => e.preventDefault());
  window.addEventListener('drop', e => {
    e.preventDefault();
    if (e.dataTransfer?.files?.length) ingestFiles(e.dataTransfer.files);
  });
  window.addEventListener('paste', e => {
    const files = [...(e.clipboardData?.files || [])];
    if (files.length) ingestFiles(files);
  });

  function badgeFor(item) {
    if (item.status === 'unsupported') return { cls: 'badge badge-unsupported', text: t('statusUnsupported') };
    if (item.status === 'clean') return { cls: 'badge badge-clean', text: t('statusClean') };
    if (item.info.hasGps) return { cls: 'badge badge-gps', text: t('statusGps') };
    return { cls: 'badge badge-dirty', text: t('statusDirty') };
  }

  function renderSummary() {
    const summaryText = el('summaryText');
    const summaryBadge = el('summaryBadge');
    const supported = items.filter(i => i.info.supported);
    if (!items.length) {
      summaryText.textContent = t('summaryEmpty');
      summaryBadge.hidden = true;
      return;
    }
    const dirty = supported.filter(i => i.status === 'dirty');
    if (dirty.length > 0) {
      const totalTags = dirty.reduce((acc, i) => acc + i.info.tags.length, 0);
      const anyGps = dirty.some(i => i.info.hasGps);
      summaryText.textContent = t('summaryReady', { n: items.length, t: totalTags });
      summaryBadge.hidden = !anyGps;
      summaryBadge.textContent = t('summaryGps');
    } else if (supported.length > 0) {
      summaryText.textContent = t('summaryClean', { n: supported.length });
      summaryBadge.hidden = true;
    } else {
      summaryText.textContent = t('statusUnsupported');
      summaryBadge.hidden = true;
    }
  }

  function renderQueue() {
    const list = el('queueList');
    list.replaceChildren();
    for (const item of items) {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'queue-item';
      btn.setAttribute('aria-current', item.id === selectedId ? 'true' : 'false');
      btn.onclick = () => {
        selectedId = item.id;
        renderUI();
      };

      const img = document.createElement('img');
      img.className = 'queue-thumb';
      img.alt = '';
      if (item.thumbUrl) img.setAttribute('src', item.thumbUrl);

      const info = document.createElement('div');
      info.className = 'queue-info';
      const name = document.createElement('span');
      name.className = 'queue-name';
      name.textContent = item.name;
      const sub = document.createElement('span');
      sub.className = 'queue-sub';
      const sizeStr = item.cleanBytes ? formatBytes(item.cleanBytes.length) : formatBytes(item.originalBytes.length);
      sub.textContent = `${item.info.format} · ${sizeStr}`;
      info.append(name, sub);

      const b = badgeFor(item);
      const badge = document.createElement('span');
      badge.className = b.cls;
      badge.textContent = b.text;

      btn.append(img, info, badge);
      li.append(btn);
      list.append(li);
    }
  }

  function renderInspector() {
    const empty = el('emptyState');
    const card = el('detailCard');
    const item = items.find(i => i.id === selectedId) || items[0];
    if (!item) {
      empty.hidden = false;
      card.hidden = true;
      return;
    }
    selectedId = item.id;
    empty.hidden = true;
    card.hidden = false;

    const preview = el('previewImg');
    if (item.thumbUrl) {
      preview.setAttribute('src', item.thumbUrl);
      preview.hidden = false;
    } else {
      preview.removeAttribute('src');
      preview.hidden = true;
    }

    el('detailName').textContent = item.name;
    el('detailSampleBadge').hidden = !item.isSample;
    const b = badgeFor(item);
    const statusBadge = el('detailStatusBadge');
    statusBadge.className = b.cls;
    statusBadge.textContent = b.text;

    const dims = item.info.width && item.info.height ? ` · ${item.info.width}×${item.info.height}` : '';
    el('detailSpecs').textContent = `${item.info.format}${dims} · ${formatBytes(item.originalBytes.length)}`;

    const deltaEl = el('detailDelta');
    if (item.cleanBytes) {
      const removed = Math.max(0, item.originalBytes.length - item.cleanBytes.length);
      deltaEl.textContent = t('savedBytes', {
        before: formatBytes(item.originalBytes.length),
        after: formatBytes(item.cleanBytes.length),
        delta: formatBytes(removed)
      });
      deltaEl.hidden = false;
    } else {
      deltaEl.hidden = true;
    }

    el('singleStripBtn').hidden = !(item.info.supported && item.status === 'dirty');
    el('singleDownloadBtn').hidden = !(item.info.supported && item.status === 'clean');

    const warnEl = el('detailWarning');
    if (item.info.supported && item.info.orientation >= 2 && item.info.orientation <= 8) {
      warnEl.textContent = t('orientationWarn', { o: item.info.orientation });
      warnEl.hidden = false;
    } else {
      warnEl.hidden = true;
    }

    const okEl = el('detailVerified');
    if (item.cleanInfo) {
      const remaining = item.cleanInfo.tags.length;
      okEl.textContent = remaining === 0
        ? t('verifiedClean')
        : `${t('statusClean')} · ${remaining} tag(s) kept (ICC)`;
      okEl.hidden = false;
    } else {
      okEl.hidden = true;
    }

    const errEl = el('detailError');
    if (!item.info.supported) {
      errEl.textContent = t('unsupportedHint');
      errEl.hidden = false;
    } else {
      errEl.hidden = true;
    }

    // Metadata categories (always rendered with textContent — zero XSS risk!)
    const container = el('tagsContainer');
    container.replaceChildren();
    const activeInfo = item.cleanInfo || item.info;
    if (!item.info.supported) return;

    if (!activeInfo.tags.length) {
      const p = document.createElement('div');
      p.className = 'clean-placeholder';
      p.textContent = t('noTags');
      container.append(p);
      return;
    }

    const groups = [
      { key: 'gps', title: t('catGps'), isGps: true },
      { key: 'camera', title: t('catCamera'), isGps: false },
      { key: 'date', title: t('catDate'), isGps: false },
      { key: 'other', title: t('catOther'), isGps: false }
    ];

    for (const g of groups) {
      const rows = activeInfo.tags.filter(tag => tag.category === g.key);
      if (!rows.length) continue;

      const box = document.createElement('div');
      box.className = g.isGps ? 'tag-group is-gps' : 'tag-group';

      const heading = document.createElement('h3');
      heading.className = 'tag-group-title';
      const titleSpan = document.createElement('span');
      titleSpan.textContent = g.title;
      const countSpan = document.createElement('span');
      countSpan.className = 'tag-count';
      countSpan.textContent = String(rows.length);
      heading.append(titleSpan, countSpan);

      const table = document.createElement('table');
      table.className = 'tag-table';
      const tbody = document.createElement('tbody');
      for (const row of rows) {
        const tr = document.createElement('tr');
        const th = document.createElement('th');
        th.scope = 'row';
        th.textContent = row.key;
        const td = document.createElement('td');
        td.textContent = row.value;
        tr.append(th, td);
        tbody.append(tr);
      }
      table.append(tbody);
      box.append(heading, table);
      container.append(box);
    }
  }

  function renderUI() {
    updatePrimaryButton();
    renderSummary();
    renderQueue();
    renderInspector();
  }

  // Boot: translate UI, then load the built-in interactive sample immediately!
  translate();
  loadSample(false);
})();
