import './styles.css';
import { ChristmasTreeScene, FORMATIONS } from './scene/ChristmasTreeScene.js';
import { FORMATION_META, THEME_LIST, THEMES } from './scene/themes.js';
import { HandTracker, GESTURES } from './gestures/HandTracker.js';
import { ChristmasMusic } from './audio/ChristmasMusic.js';
import {
  fetchCloudPhotos,
  uploadCloudPhotosBatch,
  deleteCloudPhoto,
  clearCloudPhotos,
} from './storage/photoStore.js';

const GESTURE_TEXT = {
  [GESTURES.NONE]: '手势待机',
  [GESTURES.FIST]: '✊ 握拳 · 聚拢圣诞树',
  [GESTURES.ONE]: '☝️ 1指 · 圣诞树',
  [GESTURES.TWO]: '✌️ 2指 · 星光云',
  [GESTURES.THREE]: '🤟 3指 · 圣诞花环',
  [GESTURES.FOUR]: '🖖 4指 · 爱心',
  [GESTURES.OPEN]: '🖐️ 张手 · 漫天星光云',
  [GESTURES.PINCH]: '👌 捏合 · 打开照片',
  [GESTURES.TWO_HAND_SPREAD]: '🙌 双手拉开 · 缩放星云',
};

const isTouchDevice =
  window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 820;

// DOM Elements
const canvasContainer = document.getElementById('canvas-container');
const loader = document.getElementById('loader');
const uiLayer = document.getElementById('ui-layer');
const dropOverlay = document.getElementById('drop-overlay');
const toastEl = document.getElementById('toast');
const statusBanner = document.getElementById('status-banner');

const handCursorEl = document.getElementById('hand-cursor');
const hoverTooltipEl = document.getElementById('hover-tooltip');

const themeSwitcherEl = document.getElementById('theme-switcher');
const formationDockEl = document.getElementById('formation-dock');
const formationEnEl = document.getElementById('formation-en');
const formationSubEl = document.getElementById('formation-sub');
const interactionHintEl = document.getElementById('interaction-hint');

const btnMusic = document.getElementById('btn-music');
const musicLabel = document.getElementById('music-label');
const musicPopover = document.getElementById('music-popover');
const btnPlayBuiltin = document.getElementById('btn-play-builtin');
const builtinStatus = document.getElementById('builtin-status');
const btnUploadMusic = document.getElementById('btn-upload-music');
const musicNowPlaying = document.getElementById('music-now-playing');

const btnPhotos = document.getElementById('btn-photos');
const photoCountBadge = document.getElementById('photo-count-badge');
const btnGestureToggle = document.getElementById('btn-gesture-toggle');
const gestureBtnText = document.getElementById('gesture-btn-text');
const btnGuide = document.getElementById('btn-guide');
const btnReplayIntro = document.getElementById('btn-replay-intro');
const btnFullscreen = document.getElementById('btn-fullscreen');

const introOverlay = document.getElementById('intro-overlay');
const introTitleCard = document.getElementById('intro-title-card');
const introCodeCard = document.getElementById('intro-code-card');
const introCodeLines = document.getElementById('intro-code-lines');
const btnIntroSkip = document.getElementById('btn-intro-skip');

const webcamPanel = document.getElementById('webcam-panel');
const webcamVideo = document.getElementById('webcam-video');
const webcamCanvas = document.getElementById('webcam-canvas');
const webcamIdle = document.getElementById('webcam-idle');
const webcamMsg = document.getElementById('webcam-msg');
const webcamBadge = document.getElementById('webcam-badge');
const webcamGestureText = document.getElementById('webcam-gesture-text');
const btnWebcamStart = document.getElementById('btn-webcam-start');
const btnWebcamClose = document.getElementById('btn-webcam-close');

const photoViewer = document.getElementById('photo-viewer');
const viewerCard = document.getElementById('viewer-card');
const viewerImg = document.getElementById('viewer-img');
const viewerTitle = document.getElementById('viewer-title');
const viewerCounter = document.getElementById('viewer-counter');
const btnViewerClose = document.getElementById('btn-viewer-close');
const btnViewerPrev = document.getElementById('btn-viewer-prev');
const btnViewerNext = document.getElementById('btn-viewer-next');

const photoModal = document.getElementById('photo-modal');
const photoGrid = document.getElementById('photo-grid');
const uploadProgressEl = document.getElementById('upload-progress');
const uploadBtnText = document.getElementById('upload-btn-text');
const btnModalClose = document.getElementById('btn-modal-close');
const btnModalSync = document.getElementById('btn-modal-sync');
const btnModalClear = document.getElementById('btn-modal-clear');

const guideModal = document.getElementById('guide-modal');
const btnGuideClose = document.getElementById('btn-guide-close');

const photoFileInput = document.getElementById('photo-file-input');
const audioFileInput = document.getElementById('audio-file-input');

// App State
let activePhotoIndex = -1;
let lockedHandPhoto = null;
let toastTimer = null;
let bannerTimer = null;
let syncedVersion = -1;
let isSyncing = false;
let isUploading = false;

if (!isTouchDevice) {
  webcamPanel.classList.remove('hidden');
}

interactionHintEl.textContent = isTouchDevice
  ? '单指旋转 · 双指缩放 · 轻点照片球观赏 · 双击星空切换形态'
  : '拖拽旋转 · 滚轮缩放 · 点击或隔空捏合打开照片球 · 按 H 隐藏界面';

// Opening Ceremony Code Whisper Script (Synced with ChristmasIntro.js beats)
let introCodeScript = [];
let lastCodeRenderKey = '';

function buildIntroCodeScript(theme) {
  const themeName = theme?.name || '暖金圣诞庭院';
  return [
    { start: 2.05, dur: 0.42, raw: '# 拾光圣诞 · Christmas Eve' },
    { start: 2.42, dur: 0.55, raw: `tree = Pine(theme="${themeName}")` },
    { start: 2.95, dur: 0.42, raw: 'light = gift.open()' },
    { start: 3.45, dur: 0.48, raw: 'await light.spiral()' },
    { start: 5.3, dur: 0.46, raw: 'dust = light.scatter()' },
    { start: 6.32, dur: 0.44, raw: 'tree.form_from(dust)' },
    { start: 6.86, dur: 0.42, raw: 'tree.top = star(dust)' },
  ];
}

function escapeHtml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function highlightPythonLine(line) {
  if (line.trim().startsWith('#')) {
    return `<span class="c-comment">${escapeHtml(line)}</span>`;
  }
  // Single-pass tokenizer so generated <span class="..."> attributes are never re-matched
  return line.replace(
    /("[^"]*"?|\bawait\b|\b(?:Pine|open|spiral|scatter|form_from|star)(?=\()|[&<>])/g,
    (tok) => {
      if (tok === '&' || tok === '<' || tok === '>') return escapeHtml(tok);
      if (tok.startsWith('"')) return `<span class="c-str">${escapeHtml(tok)}</span>`;
      if (tok === 'await') return '<span class="c-kw">await</span>';
      return `<span class="c-fn">${escapeHtml(tok)}</span>`;
    }
  );
}

function updateIntroOverlay(t, duration, theme) {
  if (!introOverlay) return;

  // Title Card ("Merry Christmas / 拾光圣诞 · 致特别的你"): 0.12s – 2.2s
  const showTitle = t >= 0.12 && t < 2.2;
  const exitTitle = t >= 2.2;
  introTitleCard.classList.toggle('visible', showTitle);
  introTitleCard.classList.toggle('exit', exitTitle);

  // Code Whisper Card: 1.95s – 7.45s
  const showCode = t >= 1.95 && t < 7.45;
  introCodeCard.classList.toggle('visible', showCode);

  if (showCode) {
    if (introCodeScript.length === 0) {
      introCodeScript = buildIntroCodeScript(theme);
    }
    const visibleLines = [];
    for (const item of introCodeScript) {
      if (t < item.start) break;
      const frac = Math.min(1, (t - item.start) / item.dur);
      const charCount = Math.max(1, Math.ceil(item.raw.length * frac));
      visibleLines.push(item.raw.slice(0, charCount));
    }
    const renderKey = visibleLines.join('\n');
    if (renderKey !== lastCodeRenderKey) {
      lastCodeRenderKey = renderKey;
      const html = visibleLines.map(highlightPythonLine).join('\n');
      introCodeLines.innerHTML = `${html}<span class="c-caret"></span>`;
    }
  }

  // Gentle fade-out of entire overlay right before UI reveals
  introOverlay.classList.toggle('fading-out', t >= duration - 0.5);
}

// 1. Initialize 3D Scene
const treeScene = new ChristmasTreeScene(canvasContainer, {
  onFormationChange: (formation) => {
    syncFormationUI(formation);
  },
  onPhotoSelect: (photoId) => {
    openPhotoById(photoId);
  },
  onPhotoHover: (hit) => {
    if (handTracker.running) return;
    if (hit && !isViewerOpen()) {
      hoverTooltipEl.textContent = `点击观赏 · ${hit.title || '圣诞回忆'}`;
      hoverTooltipEl.style.left = `${hit.screenX}px`;
      hoverTooltipEl.style.top = `${hit.screenY}px`;
      hoverTooltipEl.classList.remove('hidden');
    } else {
      hoverTooltipEl.classList.add('hidden');
    }
  },
  onIntroStart: (theme) => {
    introCodeScript = buildIntroCodeScript(theme);
    lastCodeRenderKey = '';
    introCodeLines.innerHTML = '';
    introTitleCard.classList.remove('visible', 'exit');
    introCodeCard.classList.remove('visible');
    introOverlay.classList.remove('hidden', 'fading-out');
    uiLayer.classList.add('intro-hidden');
  },
  onIntroProgress: (t, duration, theme) => {
    updateIntroOverlay(t, duration, theme);
  },
  onIntroComplete: () => {
    introOverlay.classList.add('hidden');
    introOverlay.classList.remove('fading-out');
    uiLayer.classList.remove('intro-hidden');
  },
});

btnIntroSkip?.addEventListener('click', () => {
  treeScene.skipIntro();
});

btnReplayIntro?.addEventListener('click', () => {
  musicPopover.classList.add('hidden');
  photoModal.classList.add('hidden');
  guideModal.classList.add('hidden');
  if (isViewerOpen()) closeViewer();
  treeScene.playIntro();
});

// 2. Render Theme Switcher & 4-Formation Dock
function buildThemeSwitcher() {
  themeSwitcherEl.innerHTML = '';
  for (const theme of THEME_LIST) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `theme-chip${theme.id === treeScene.themeId ? ' active' : ''}`;
    btn.dataset.themeId = theme.id;
    btn.title = `切换风格：${theme.name}`;
    btn.innerHTML = `<span class="theme-dot" style="background:${theme.swatch}"></span><span class="theme-label">${theme.name}</span>`;
    btn.addEventListener('click', () => selectTheme(theme.id));
    themeSwitcherEl.appendChild(btn);
  }
}

function selectTheme(themeId) {
  const theme = THEMES[themeId];
  if (!theme) return;
  treeScene.applyTheme(themeId, false);
  document.documentElement.style.setProperty('--accent', theme.uiAccent);
  document.documentElement.style.setProperty('--accent-glow', theme.uiGlow);
  themeSwitcherEl.querySelectorAll('.theme-chip').forEach((el) => {
    el.classList.toggle('active', el.dataset.themeId === themeId);
  });
  showToast(`已切换为「${theme.name}」风格`);
}

function buildFormationDock() {
  formationDockEl.innerHTML = '';
  const order = [FORMATIONS.TREE, FORMATIONS.CLOUD, FORMATIONS.WREATH, FORMATIONS.HEART];
  for (const key of order) {
    const meta = FORMATION_META[key];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `dock-btn${key === treeScene.formation ? ' active' : ''}`;
    btn.dataset.formation = key;
    btn.innerHTML = `<span class="dock-icon">${meta.icon}</span><span class="dock-name">${meta.name}</span>`;
    btn.addEventListener('click', () => treeScene.setFormation(key));
    formationDockEl.appendChild(btn);
  }
}

function syncFormationUI(formation) {
  const meta = FORMATION_META[formation];
  if (!meta) return;
  formationEnEl.textContent = meta.en;
  formationSubEl.textContent = meta.subtitle;
  formationDockEl.querySelectorAll('.dock-btn').forEach((el) => {
    el.classList.toggle('active', el.dataset.formation === formation);
  });
}

buildThemeSwitcher();
buildFormationDock();
syncFormationUI(FORMATIONS.TREE);

// 3. Ornate Christmas Photo Frame Viewer
function isViewerOpen() {
  return !photoViewer.classList.contains('hidden');
}

function openPhotoById(photoId) {
  const list = treeScene.getPhotos();
  const idx = list.findIndex((p) => p.id === photoId);
  if (idx === -1) return;
  openPhotoAtIndex(idx);
}

function openPhotoAtIndex(index) {
  const list = treeScene.getPhotos();
  if (list.length === 0) return;
  activePhotoIndex = ((index % list.length) + list.length) % list.length;
  const photo = list[activePhotoIndex];

  viewerImg.src = photo.dataUrl;
  viewerTitle.textContent = photo.title || '圣诞回忆';
  viewerCounter.textContent = `${activePhotoIndex + 1} / ${list.length}`;

  hoverTooltipEl.classList.add('hidden');
  photoViewer.classList.remove('hidden');
}

function closeViewer() {
  photoViewer.classList.add('hidden');
  activePhotoIndex = -1;
}

btnViewerClose.addEventListener('click', closeViewer);
btnViewerPrev.addEventListener('click', () => openPhotoAtIndex(activePhotoIndex - 1));
btnViewerNext.addEventListener('click', () => openPhotoAtIndex(activePhotoIndex + 1));

photoViewer.addEventListener('click', (e) => {
  if (e.target === photoViewer) closeViewer();
});

// Touch Swipe Left / Right on the Ornate Photo Frame
let viewerTouchStartX = 0;
let viewerTouchStartY = 0;
viewerCard.addEventListener(
  'touchstart',
  (e) => {
    if (e.touches.length !== 1) return;
    viewerTouchStartX = e.touches[0].clientX;
    viewerTouchStartY = e.touches[0].clientY;
  },
  { passive: true }
);

viewerCard.addEventListener(
  'touchend',
  (e) => {
    if (e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - viewerTouchStartX;
    const dy = e.changedTouches[0].clientY - viewerTouchStartY;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      openPhotoAtIndex(activePhotoIndex + (dx < 0 ? 1 : -1));
    }
  },
  { passive: true }
);

// 4. Precision Webcam Hand Tracker
const handTracker = new HandTracker({
  videoEl: webcamVideo,
  canvasEl: webcamCanvas,
  onGesture: (gesture) => {
    const label = GESTURE_TEXT[gesture] || '手势待机';
    webcamGestureText.textContent = label;

    if (gesture === GESTURES.NONE) return;
    showBanner(label);

    if (gesture === GESTURES.FIST) {
      if (isViewerOpen()) closeViewer();
      else treeScene.setFormation(FORMATIONS.TREE);
    } else if (gesture === GESTURES.ONE) {
      if (!isViewerOpen()) treeScene.setFormation(FORMATIONS.TREE);
    } else if (gesture === GESTURES.TWO) {
      if (!isViewerOpen()) treeScene.setFormation(FORMATIONS.CLOUD);
    } else if (gesture === GESTURES.THREE) {
      if (!isViewerOpen()) treeScene.setFormation(FORMATIONS.WREATH);
    } else if (gesture === GESTURES.FOUR) {
      if (!isViewerOpen()) treeScene.setFormation(FORMATIONS.HEART);
    } else if (gesture === GESTURES.OPEN) {
      if (isViewerOpen()) closeViewer();
      else treeScene.setFormation(FORMATIONS.CLOUD);
    }
  },
  onCursorMove: ({ visible, normX, normY, palmX, palmY, isPinching, isOpenPalm }) => {
    if (!visible) {
      handCursorEl.classList.add('hidden');
      hoverTooltipEl.classList.add('hidden');
      treeScene.setHoveredPhoto(null);
      treeScene.setHandSteering(0.5, 0.5, false);
      lockedHandPhoto = null;
      return;
    }

    const screenX = normX * window.innerWidth;
    const screenY = normY * window.innerHeight;

    treeScene.setHandSteering(palmX ?? normX, palmY ?? normY, isOpenPalm && !isViewerOpen());

    if (isViewerOpen()) {
      handCursorEl.classList.add('hidden');
      hoverTooltipEl.classList.add('hidden');
      treeScene.setHoveredPhoto(null);
      return;
    }

    const hit = treeScene.pickPhotoAtScreenPoint(screenX, screenY, 78);
    lockedHandPhoto = hit;
    treeScene.setHoveredPhoto(hit ? hit.id : null);

    const displayX = hit ? screenX * 0.45 + hit.screenX * 0.55 : screenX;
    const displayY = hit ? screenY * 0.45 + hit.screenY * 0.55 : screenY;

    handCursorEl.classList.remove('hidden');
    handCursorEl.style.transform = `translate3d(${displayX}px, ${displayY}px, 0)`;
    handCursorEl.classList.toggle('locked', Boolean(hit));
    handCursorEl.classList.toggle('pinching', isPinching);

    if (hit) {
      hoverTooltipEl.textContent = `👌 捏合打开 · ${hit.title || '圣诞回忆'}`;
      hoverTooltipEl.style.left = `${hit.screenX}px`;
      hoverTooltipEl.style.top = `${hit.screenY}px`;
      hoverTooltipEl.classList.remove('hidden');
    } else {
      hoverTooltipEl.classList.add('hidden');
    }
  },
  onPinchStart: (normX, normY) => {
    if (isViewerOpen()) return;
    const sx = normX * window.innerWidth;
    const sy = normY * window.innerHeight;
    const target = lockedHandPhoto || treeScene.pickPhotoAtScreenPoint(sx, sy, 130);
    if (target) {
      openPhotoById(target.id);
    } else {
      const fallback = treeScene.pickPhotoAtScreenPoint(sx, sy, 9999);
      if (fallback) openPhotoById(fallback.id);
    }
  },
  onSwipe: (dir) => {
    if (isViewerOpen()) {
      openPhotoAtIndex(activePhotoIndex + (dir === 'left' ? 1 : -1));
      showBanner(dir === 'left' ? '👋 下一张照片' : '👋 上一张照片');
    }
  },
  onTwoHandSpread: (spreadRatio) => {
    if (isViewerOpen()) return;
    if (treeScene.formation !== FORMATIONS.CLOUD) {
      treeScene.setFormation(FORMATIONS.CLOUD);
    }
    treeScene.setTwoHandZoom(spreadRatio);
  },
  onStatus: (status, message) => {
    if (status === 'idle') {
      webcamPanel.classList.remove('active');
      webcamIdle.classList.remove('hidden');
      webcamMsg.classList.add('hidden');
      webcamBadge.classList.add('hidden');
      btnGestureToggle.classList.remove('active-pill');
      gestureBtnText.textContent = '手势';
      handCursorEl.classList.add('hidden');
      hoverTooltipEl.classList.add('hidden');
    } else if (status === 'loading') {
      webcamIdle.classList.add('hidden');
      webcamMsg.classList.remove('hidden');
      webcamMsg.textContent = message;
      webcamBadge.classList.add('hidden');
    } else if (status === 'active') {
      webcamPanel.classList.add('active');
      webcamIdle.classList.add('hidden');
      webcamMsg.classList.add('hidden');
      webcamBadge.classList.remove('hidden');
      webcamGestureText.textContent = message;
      btnGestureToggle.classList.add('active-pill');
      gestureBtnText.textContent = '停止手势';
      showBanner('手势已开启 · 移动指尖瞄准照片球，轻捏即打开');
    } else if (status === 'error') {
      webcamPanel.classList.remove('active');
      webcamIdle.classList.add('hidden');
      webcamMsg.classList.remove('hidden');
      webcamMsg.textContent = message;
      webcamBadge.classList.add('hidden');
      btnGestureToggle.classList.remove('active-pill');
      gestureBtnText.textContent = '手势';
    }
  },
});

btnWebcamStart.addEventListener('click', () => handTracker.start());

btnWebcamClose.addEventListener('click', () => {
  handTracker.stop();
  webcamPanel.classList.add('hidden');
});

btnGestureToggle.addEventListener('click', () => {
  if (handTracker.running) {
    handTracker.stop();
  } else {
    webcamPanel.classList.remove('hidden');
    handTracker.start();
  }
});

// 5. Music Engine
const music = new ChristmasMusic(({ mode, isPlaying, trackName }) => {
  btnMusic.classList.toggle('active-pill', isPlaying);
  musicLabel.textContent = isPlaying ? '播放中' : '音乐';
  builtinStatus.textContent = mode === 'builtin' && isPlaying ? '播放中' : '';
  if (mode === 'none') {
    musicNowPlaying.classList.add('hidden');
  } else {
    musicNowPlaying.classList.remove('hidden');
    musicNowPlaying.textContent = `${isPlaying ? '♪ 正在播放：' : '♪ 已暂停：'}${trackName}`;
  }
});

btnMusic.addEventListener('click', (e) => {
  e.stopPropagation();
  musicPopover.classList.toggle('hidden');
});

btnPlayBuiltin.addEventListener('click', () => music.startBuiltin());

btnUploadMusic.addEventListener('click', () => {
  musicPopover.classList.add('hidden');
  audioFileInput.value = '';
  audioFileInput.click();
});

audioFileInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (file) {
    music.loadCustomFile(file);
    showToast(`开始播放：${file.name}`);
  }
});

document.addEventListener('click', (e) => {
  if (!musicPopover.classList.contains('hidden') && !e.target.closest('.music-wrap')) {
    musicPopover.classList.add('hidden');
  }
});

// 6. Real-Time Cross-Device Cloud Photo Sync (NO hardcoded/embedded photos!)
async function syncPhotosFromCloud({ manual = false } = {}) {
  if (isSyncing || isUploading) return;
  isSyncing = true;
  try {
    const { version, photos: remotePhotos } = await fetchCloudPhotos();
    if (!manual && version === syncedVersion) {
      return;
    }

    const remoteMap = new Map(remotePhotos.map((p) => [p.id, p]));
    const currentPhotos = treeScene.getPhotos();
    const currentIds = new Set(currentPhotos.map((p) => p.id));

    let changed = false;

    // Remove photos deleted on another device
    for (const cur of currentPhotos) {
      if (!remoteMap.has(cur.id)) {
        treeScene.removePhoto(cur.id);
        changed = true;
      }
    }

    // Add photos uploaded from another device in gentle batches so mobile opening animation stays silky smooth
    const toAdd = remotePhotos.filter((p) => !currentIds.has(p.id));
    if (toAdd.length > 0) {
      const LOAD_CONCURRENCY = isTouchDevice ? 8 : 14;
      for (let i = 0; i < toAdd.length; i += LOAD_CONCURRENCY) {
        await Promise.all(toAdd.slice(i, i + LOAD_CONCURRENCY).map((p) => treeScene.addPhoto(p)));
        updatePhotoCount();
      }
      changed = true;
    }

    const firstLoad = syncedVersion === -1;
    syncedVersion = version;
    updatePhotoCount();

    if (!photoModal.classList.contains('hidden')) {
      renderPhotoManagerGrid();
    }

    if (manual) {
      showToast(`云端同步完成 · 共 ${remotePhotos.length} 张照片`);
    } else if (!firstLoad && changed) {
      showBanner(`✨ 已从云端自动同步最新照片（共 ${remotePhotos.length} 张）`);
    }
  } catch {
    if (manual) {
      showToast('云端同步失败，请稍后重试');
    }
  } finally {
    isSyncing = false;
  }
}

async function initCloudAlbum() {
  // Start the warm-gold opening ceremony immediately while cloud photos sync quietly in parallel!
  treeScene.playIntro();
  setTimeout(() => {
    loader.classList.add('fade-out');
  }, 180);

  syncPhotosFromCloud();

  // Automatic real-time background sync every 5 seconds & on tab focus
  setInterval(() => {
    if (!document.hidden) syncPhotosFromCloud();
  }, 5000);

  window.addEventListener('focus', () => syncPhotosFromCloud());
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) syncPhotosFromCloud();
  });
}

initCloudAlbum();

function updatePhotoCount() {
  photoCountBadge.textContent = String(treeScene.getPhotos().length);
}

// 7. Photo Upload & Cloud Manager Modal (iOS Safari / WeChat / Android bulletproof!)
function isLikelyImageFile(file) {
  if (!file) return false;
  if (file.type && file.type.startsWith('image/')) return true;
  // Mobile WeChat / Android pickers frequently leave file.type empty ("") or generic
  if (!file.type || file.type === 'application/octet-stream') return true;
  return /\.(jpe?g|png|webp|gif|heic|heif|bmp)$/i.test(file.name || '');
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function readRawDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function readImageAsDataUrl(file) {
  let objectUrl = null;
  try {
    let img;
    if (typeof URL !== 'undefined' && URL.createObjectURL) {
      objectUrl = URL.createObjectURL(file);
      try {
        img = await loadImageElement(objectUrl);
      } catch {
        const raw = await readRawDataUrl(file);
        img = await loadImageElement(raw);
      }
    } else {
      const raw = await readRawDataUrl(file);
      img = await loadImageElement(raw);
    }

    const maxSide = 960;
    const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.78);
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

function setUploadProgress(text) {
  if (!text) {
    uploadProgressEl.classList.add('hidden');
    uploadProgressEl.textContent = '';
    if (uploadBtnText) uploadBtnText.textContent = '+ 上传照片';
    return;
  }
  uploadProgressEl.textContent = text;
  uploadProgressEl.classList.remove('hidden');
  if (uploadBtnText) uploadBtnText.textContent = '上传中...';
}

async function handleUploadedPhotos(files) {
  const imageFiles = Array.from(files || []).filter(isLikelyImageFile);
  if (imageFiles.length === 0) {
    showToast('未检测到图片文件，请重新选择');
    return;
  }

  isUploading = true;
  let added = 0;
  let failed = 0;
  let lastError = '';
  const BATCH_SIZE = 5;

  for (let start = 0; start < imageFiles.length; start += BATCH_SIZE) {
    const slice = imageFiles.slice(start, start + BATCH_SIZE);
    const endIdx = Math.min(start + BATCH_SIZE, imageFiles.length);
    setUploadProgress(`正在压缩并上传第 ${start + 1}–${endIdx} / ${imageFiles.length} 张照片...`);

    const prepared = [];
    for (const file of slice) {
      try {
        const dataUrl = await readImageAsDataUrl(file);
        const title = (file.name || '').replace(/\.[^.]+$/, '') || '圣诞回忆';
        prepared.push({ title, dataUrl });
      } catch (err) {
        failed++;
        lastError = err?.message || '图片读取失败';
      }
    }

    if (prepared.length === 0) continue;

    try {
      const { version, photos } = await uploadCloudPhotosBatch(prepared);
      syncedVersion = version;
      await Promise.all(photos.map((p) => treeScene.addPhoto(p)));
      added += photos.length;
      updatePhotoCount();
      renderPhotoManagerGrid();
    } catch (err) {
      // Fallback: upload items one by one if batch payload was too large
      for (const item of prepared) {
        try {
          const { version, photos } = await uploadCloudPhotosBatch([item]);
          syncedVersion = version;
          await Promise.all(photos.map((p) => treeScene.addPhoto(p)));
          added += photos.length;
          updatePhotoCount();
        } catch (innerErr) {
          failed++;
          lastError = innerErr?.message || err?.message || '网络上传失败';
        }
      }
      renderPhotoManagerGrid();
    }
  }

  isUploading = false;
  setUploadProgress('');
  updatePhotoCount();
  renderPhotoManagerGrid();

  if (added > 0) {
    photoGrid.scrollTo({ top: photoGrid.scrollHeight, behavior: 'smooth' });
    const msg =
      failed > 0
        ? `已上传 ${added} 张（${failed} 张跳过）`
        : `✓ 已上传并云同步 ${added} 张照片（手机电脑实时可见）`;
    showToast(msg);
  } else {
    showToast(`照片上传失败（${lastError || '请检查网络或分批选择照片'}）`);
  }
}

function renderPhotoManagerGrid() {
  const list = treeScene.getPhotos();
  photoGrid.innerHTML = '';

  if (list.length === 0) {
    const empty = document.createElement('div');
    empty.style.gridColumn = '1 / -1';
    empty.style.textAlign = 'center';
    empty.style.padding = '48px 16px';
    empty.style.color = 'rgba(235, 224, 198, 0.72)';
    empty.style.fontSize = '13px';
    empty.style.lineHeight = '1.8';
    empty.innerHTML =
      '云端相册目前还是空的 ✦<br>点击下方「+ 上传照片」（或直接把图片拖进网页），<br>上传后电脑和手机都会自动实时同步！';
    photoGrid.appendChild(empty);
    return;
  }

  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    const card = document.createElement('div');
    card.className = 'photo-item';

    const thumbBox = document.createElement('div');
    thumbBox.className = 'photo-thumb-box';

    const img = document.createElement('img');
    img.src = p.dataUrl;
    img.alt = p.title || '照片';
    img.loading = 'lazy';
    thumbBox.appendChild(img);

    const label = document.createElement('div');
    label.className = 'photo-item-label';
    label.textContent = `${i + 1}. ${p.title || '圣诞回忆'}`;

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'photo-delete-btn';
    del.title = '从云端移除';
    del.textContent = '✕';
    del.addEventListener('click', async (e) => {
      e.stopPropagation();
      try {
        const res = await deleteCloudPhoto(p.id);
        syncedVersion = res.version ?? syncedVersion;
        treeScene.removePhoto(p.id);
        updatePhotoCount();
        renderPhotoManagerGrid();
        showToast('已删除并同步到所有设备');
      } catch {
        showToast('删除失败，请稍后重试');
      }
    });

    card.addEventListener('click', () => {
      photoModal.classList.add('hidden');
      openPhotoById(p.id);
    });

    card.append(thumbBox, label, del);
    photoGrid.appendChild(card);
  }
}

btnPhotos.addEventListener('click', () => {
  musicPopover.classList.add('hidden');
  renderPhotoManagerGrid();
  photoModal.classList.remove('hidden');
  syncPhotosFromCloud();
});

btnModalClose.addEventListener('click', () => photoModal.classList.add('hidden'));
photoModal.addEventListener('click', (e) => {
  if (e.target === photoModal) photoModal.classList.add('hidden');
});

photoFileInput.addEventListener('change', (e) => {
  const selected = Array.from(e.target.files || []);
  // Reset input AFTER capturing FileList so selecting the same photo again still fires 'change'
  e.target.value = '';
  if (selected.length > 0) {
    handleUploadedPhotos(selected);
  }
});

btnModalSync.addEventListener('click', () => {
  syncPhotosFromCloud({ manual: true });
});

btnModalClear.addEventListener('click', async () => {
  if (treeScene.getPhotos().length === 0) return;
  try {
    const res = await clearCloudPhotos();
    syncedVersion = res.version ?? syncedVersion;
    for (const p of treeScene.getPhotos()) treeScene.removePhoto(p.id);
    updatePhotoCount();
    renderPhotoManagerGrid();
    showToast('已清空云端相册并同步到所有设备');
  } catch {
    showToast('清空失败，请稍后重试');
  }
});

// Guide Modal & Fullscreen
btnGuide.addEventListener('click', () => guideModal.classList.remove('hidden'));
btnGuideClose.addEventListener('click', () => guideModal.classList.add('hidden'));
guideModal.addEventListener('click', (e) => {
  if (e.target === guideModal) guideModal.classList.add('hidden');
});

btnFullscreen?.addEventListener('click', async () => {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
    else await document.exitFullscreen();
  } catch {
    showToast('当前浏览器不支持全屏模式');
  }
});

// Drag & Drop Photos on Desktop
let dragDepth = 0;
window.addEventListener('dragenter', (e) => {
  if (e.dataTransfer?.types?.includes('Files')) {
    dragDepth++;
    dropOverlay.classList.remove('hidden');
  }
});
window.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dropOverlay.classList.add('hidden');
});
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  dropOverlay.classList.add('hidden');
  if (e.dataTransfer?.files?.length) handleUploadedPhotos(e.dataTransfer.files);
});

// Keyboard Shortcuts
window.addEventListener('keydown', (e) => {
  if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
  const k = e.key.toLowerCase();

  if (k === 'h') {
    const hidden = uiLayer.classList.toggle('ui-hidden');
    if (hidden) showToast('已隐藏界面，按 "H" 恢复显示');
  } else if (k === '1') {
    treeScene.setFormation(FORMATIONS.TREE);
  } else if (k === '2') {
    treeScene.setFormation(FORMATIONS.CLOUD);
  } else if (k === '3') {
    treeScene.setFormation(FORMATIONS.WREATH);
  } else if (k === '4') {
    treeScene.setFormation(FORMATIONS.HEART);
  } else if (k === 'm') {
    music.toggle();
  } else if (e.key === 'ArrowRight' && isViewerOpen()) {
    openPhotoAtIndex(activePhotoIndex + 1);
  } else if (e.key === 'ArrowLeft' && isViewerOpen()) {
    openPhotoAtIndex(activePhotoIndex - 1);
  } else if (e.key === 'Escape') {
    if (isViewerOpen()) closeViewer();
    else if (!photoModal.classList.contains('hidden')) photoModal.classList.add('hidden');
    else if (!guideModal.classList.contains('hidden')) guideModal.classList.add('hidden');
    else if (!musicPopover.classList.contains('hidden')) musicPopover.classList.add('hidden');
  }
});

// Feedback Helpers
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2400);
}

function showBanner(msg) {
  statusBanner.textContent = msg;
  statusBanner.classList.remove('hidden');
  if (bannerTimer) clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => statusBanner.classList.add('hidden'), 2600);
}
