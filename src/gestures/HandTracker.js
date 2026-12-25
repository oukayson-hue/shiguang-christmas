import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

export const GESTURES = {
  NONE: 'NONE',
  FIST: 'FIST',             // 握拳 (0指) -> 聚拢圣诞树
  ONE: 'ONE',               // 1指 -> 圣诞树
  TWO: 'TWO',               // 2指 -> 星光云
  THREE: 'THREE',           // 3指 -> 圣诞花环
  FOUR: 'FOUR',             // 4指 -> 爱心
  OPEN: 'OPEN',             // 5指张开 -> 散开星光云 & 旋转
  PINCH: 'PINCH',           // 拇指+食指捏合 -> 精准打开当前锁定照片
  TWO_HAND_SPREAD: 'SPREAD', // 双手张开 -> 拉开/缩放星云
};

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

/**
 * High-responsiveness, precision MediaPipe HandTracker supporting:
 * - Adaptive 1-Euro-style cursor smoothing (fast sweeps + steady hover lock)
 * - Instant pinch detection with hysteresis (no jitter!)
 * - Accurate per-finger counting (0–5 fingers) for instant formation switching
 * - Two-hand spread zoom
 * - Left/right flick swipe detection for browsing opened photos
 */
export class HandTracker {
  constructor({
    videoEl,
    canvasEl,
    onGesture,
    onPinchStart,
    onPinchEnd,
    onCursorMove,
    onSwipe,
    onTwoHandSpread,
    onStatus,
  }) {
    this.videoEl = videoEl;
    this.canvasEl = canvasEl;
    this.ctx = canvasEl.getContext('2d');

    this.onGesture = onGesture;
    this.onPinchStart = onPinchStart;
    this.onPinchEnd = onPinchEnd;
    this.onCursorMove = onCursorMove;
    this.onSwipe = onSwipe;
    this.onTwoHandSpread = onTwoHandSpread;
    this.onStatus = onStatus;

    this.landmarker = null;
    this.stream = null;
    this.running = false;
    this.rafId = null;
    this.lastVideoTime = -1;

    // Adaptive smoothed cursor coordinates [0..1]
    this.cursorX = 0.5;
    this.cursorY = 0.5;
    this.cursorInitialized = false;

    // Pinch state with hysteresis (fast 2-frame confirm, steady lock)
    this.isPinching = false;
    this.pinchConfirmFrames = 0;

    // Mode gesture debounce (fast 3-frame confirm + short cooldown)
    this.pendingGesture = GESTURES.NONE;
    this.pendingFrames = 0;
    this.activeGesture = GESTURES.NONE;
    this.lastModeSwitchAt = 0;

    // Swipe flick tracking
    this.palmHistory = [];
    this.lastSwipeAt = 0;
  }

  async initLandmarker() {
    if (this.landmarker) return;
    this.onStatus?.('loading', '正在加载双手指尖模型...');

    let vision;
    try {
      vision = await FilesetResolver.forVisionTasks('./mediapipe/wasm');
    } catch {
      vision = await FilesetResolver.forVisionTasks(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm'
      );
    }

    try {
      this.landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: './mediapipe/hand_landmarker.task',
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.45,
        minHandPresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      });
    } catch {
      this.landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: './mediapipe/hand_landmarker.task',
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.45,
        minHandPresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      });
    }
  }

  async start() {
    if (this.running) return true;

    if (!navigator.mediaDevices?.getUserMedia) {
      this.onStatus?.('error', '当前浏览器不支持摄像头，可直接用鼠标/触屏操控');
      return false;
    }

    try {
      this.onStatus?.('loading', '正在请求摄像头权限...');
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 480 },
          height: { ideal: 360 },
          frameRate: { ideal: 30 },
        },
        audio: false,
      });

      this.videoEl.srcObject = this.stream;
      await this.videoEl.play();

      await this.initLandmarker();

      this.canvasEl.width = this.videoEl.videoWidth || 480;
      this.canvasEl.height = this.videoEl.videoHeight || 360;

      this.running = true;
      this.cursorInitialized = false;
      this.onStatus?.('active', '手势已就绪');
      this.loop();
      return true;
    } catch (err) {
      this.stop();
      const denied = err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError';
      this.onStatus?.(
        'error',
        denied ? '未授予摄像头权限，可用鼠标或触屏畅玩' : '未能打开摄像头，请检查设备'
      );
      return false;
    }
  }

  stop() {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.videoEl.srcObject = null;
    this.ctx.clearRect(0, 0, this.canvasEl.width, this.canvasEl.height);

    this.isPinching = false;
    this.pinchConfirmFrames = 0;
    this.activeGesture = GESTURES.NONE;
    this.pendingGesture = GESTURES.NONE;
    this.pendingFrames = 0;
    this.palmHistory = [];
    this.cursorInitialized = false;

    this.onCursorMove?.({ visible: false, normX: 0.5, normY: 0.5, isPinching: false, isOpenPalm: false });
    this.onStatus?.('idle', '');
  }

  loop() {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(() => this.loop());

    if (!this.landmarker || this.videoEl.readyState < 2) return;
    if (this.videoEl.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = this.videoEl.currentTime;

    const now = performance.now();
    const results = this.landmarker.detectForVideo(this.videoEl, now);
    this.ctx.clearRect(0, 0, this.canvasEl.width, this.canvasEl.height);

    const hands = results.landmarks || [];
    if (hands.length === 0) {
      this.handleNoHand();
      return;
    }

    // Draw clean cyan-gold skeletons for all detected hands
    for (const lm of hands) {
      this.drawSkeleton(lm);
    }

    // Check Two-Hand Spread Zoom first when 2 hands are open
    if (hands.length >= 2) {
      const h1 = this.analyzeHand(hands[0]);
      const h2 = this.analyzeHand(hands[1]);
      if (h1.extendedCount >= 4 && h2.extendedCount >= 4) {
        const spread = Math.hypot(hands[0][9].x - hands[1][9].x, hands[0][9].y - hands[1][9].y);
        this.onTwoHandSpread?.(spread);
        this.commitGesture(GESTURES.TWO_HAND_SPREAD, now);
        this.onCursorMove?.({ visible: false, normX: 0.5, normY: 0.5, isPinching: false, isOpenPalm: false });
        return;
      }
    }

    // Primary hand interaction
    const lm = hands[0];
    const info = this.analyzeHand(lm);

    // Compute precision cursor point: midpoint between thumb tip (#4) and index tip (#8),
    // mapped with slightly expanded active zone (0.12..0.88 -> 0..1) so corners are effortlessly reachable!
    const rawX = 1 - (lm[4].x * 0.35 + lm[8].x * 0.65);
    const rawY = lm[4].y * 0.35 + lm[8].y * 0.65;

    const mappedX = Math.min(1, Math.max(0, (rawX - 0.1) / 0.8));
    const mappedY = Math.min(1, Math.max(0, (rawY - 0.1) / 0.8));

    if (!this.cursorInitialized) {
      this.cursorX = mappedX;
      this.cursorY = mappedY;
      this.cursorInitialized = true;
    } else {
      // Adaptive smoothing: ultra-steady when aiming finely, fast & snappy when moving across screen
      const speed = Math.hypot(mappedX - this.cursorX, mappedY - this.cursorY);
      const alpha = Math.min(0.62, Math.max(0.18, speed * 3.8 + 0.16));
      this.cursorX += (mappedX - this.cursorX) * alpha;
      this.cursorY += (mappedY - this.cursorY) * alpha;
    }

    // Detect quick horizontal swipe (for flipping photos while photo frame is open)
    const palmX = 1 - lm[9].x;
    this.trackSwipe(palmX, now, info.extendedCount >= 3 && !this.isPinching);

    // 1) Pinch detection with hysteresis (very sensitive & crisp!)
    const pinchEnter = info.pinchRatio < 0.48 && info.midRingPinkyAvg > 0.95;
    const pinchStay = info.pinchRatio < 0.66;

    if (!this.isPinching) {
      if (pinchEnter) {
        this.pinchConfirmFrames++;
        if (this.pinchConfirmFrames >= 2) {
          this.isPinching = true;
          this.pinchConfirmFrames = 0;
          this.activeGesture = GESTURES.PINCH;
          this.onGesture?.(GESTURES.PINCH);
          this.onPinchStart?.(this.cursorX, this.cursorY);
        }
      } else {
        this.pinchConfirmFrames = 0;
      }
    } else if (!pinchStay) {
      this.isPinching = false;
      this.onPinchEnd?.();
    }

    // Emit continuous cursor state so the 3D scene can lock onto & highlight the exact Photo Orb under hand
    const isOpenPalm = !this.isPinching && info.extendedCount === 5;
    this.onCursorMove?.({
      visible: info.extendedCount >= 1 || this.isPinching,
      normX: this.cursorX,
      normY: this.cursorY,
      palmX: 1 - lm[9].x,
      palmY: lm[9].y,
      isPinching: this.isPinching,
      isOpenPalm,
    });

    // 2) Formation switching via finger counts (only when not actively pinching)
    if (!this.isPinching) {
      let detected = GESTURES.NONE;
      if (info.extendedCount === 0) detected = GESTURES.FIST;
      else if (info.extendedCount === 1 && info.fingers.index) detected = GESTURES.ONE;
      else if (info.extendedCount === 2 && info.fingers.index && info.fingers.middle) detected = GESTURES.TWO;
      else if (info.extendedCount === 3) detected = GESTURES.THREE;
      else if (info.extendedCount === 4) detected = GESTURES.FOUR;
      else if (info.extendedCount === 5) detected = GESTURES.OPEN;

      if (detected !== GESTURES.NONE) {
        this.commitGesture(detected, now);
      }
    }
  }

  handleNoHand() {
    if (this.isPinching) {
      this.isPinching = false;
      this.onPinchEnd?.();
    }
    this.pinchConfirmFrames = 0;
    this.palmHistory = [];
    this.cursorInitialized = false;
    this.onCursorMove?.({ visible: false, normX: 0.5, normY: 0.5, isPinching: false, isOpenPalm: false });
    if (this.activeGesture !== GESTURES.NONE) {
      this.activeGesture = GESTURES.NONE;
      this.onGesture?.(GESTURES.NONE);
    }
  }

  /**
   * Accurate, scale- & tilt-invariant finger analysis.
   */
  analyzeHand(lm) {
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z - b.z) * 0.45);
    const wrist = lm[0];
    const palmScale = Math.max(0.04, dist(wrist, lm[9]));

    // A finger is extended when its tip is notably farther from wrist than its PIP joint
    const isFingerUp = (tipIdx, pipIdx, mcpIdx) => {
      const tipD = dist(wrist, lm[tipIdx]);
      const pipD = dist(wrist, lm[pipIdx]);
      const mcpD = dist(wrist, lm[mcpIdx]);
      return tipD > pipD * 1.12 && tipD > mcpD * 1.28;
    };

    const index = isFingerUp(8, 6, 5);
    const middle = isFingerUp(12, 10, 9);
    const ring = isFingerUp(16, 14, 13);
    const pinky = isFingerUp(20, 18, 17);

    // Thumb is extended when tip (#4) is far from pinky MCP (#17) compared to IP (#3)
    const thumb = dist(lm[4], lm[17]) > dist(lm[3], lm[17]) * 1.14 && dist(lm[4], lm[5]) > palmScale * 0.48;

    const extendedCount = (thumb ? 1 : 0) + (index ? 1 : 0) + (middle ? 1 : 0) + (ring ? 1 : 0) + (pinky ? 1 : 0);

    const pinchRatio = dist(lm[4], lm[8]) / palmScale;
    const midRingPinkyAvg =
      (dist(wrist, lm[12]) + dist(wrist, lm[16]) + dist(wrist, lm[20])) / (3 * palmScale);

    return {
      fingers: { thumb, index, middle, ring, pinky },
      extendedCount,
      pinchRatio,
      midRingPinkyAvg,
    };
  }

  commitGesture(gesture, now) {
    if (gesture === this.pendingGesture) {
      this.pendingFrames++;
    } else {
      this.pendingGesture = gesture;
      this.pendingFrames = 1;
    }

    // Fast 3-frame confirmation (~90ms) with gentle cooldown for formation switches
    const needed = gesture === GESTURES.TWO_HAND_SPREAD ? 2 : 3;
    if (this.pendingFrames >= needed && gesture !== this.activeGesture) {
      if (
        [GESTURES.FIST, GESTURES.ONE, GESTURES.TWO, GESTURES.THREE, GESTURES.FOUR, GESTURES.OPEN].includes(gesture) &&
        now - this.lastModeSwitchAt < 520
      ) {
        return;
      }
      this.activeGesture = gesture;
      this.lastModeSwitchAt = now;
      this.onGesture?.(gesture);
    }
  }

  trackSwipe(palmX, now, eligible) {
    if (!eligible) {
      this.palmHistory = [];
      return;
    }
    this.palmHistory.push({ x: palmX, t: now });
    // Keep last 220ms
    while (this.palmHistory.length > 0 && now - this.palmHistory[0].t > 220) {
      this.palmHistory.shift();
    }
    if (this.palmHistory.length >= 4 && now - this.lastSwipeAt > 560) {
      const oldest = this.palmHistory[0];
      const dx = palmX - oldest.x;
      if (Math.abs(dx) > 0.23) {
        this.lastSwipeAt = now;
        this.palmHistory = [];
        this.onSwipe?.(dx > 0 ? 'right' : 'left');
      }
    }
  }

  drawSkeleton(lm) {
    const w = this.canvasEl.width;
    const h = this.canvasEl.height;
    const ctx = this.ctx;

    ctx.save();
    ctx.strokeStyle = 'rgba(150, 232, 255, 0.78)';
    ctx.lineWidth = 1.8;

    for (const [start, end] of HAND_CONNECTIONS) {
      const a = lm[start];
      const b = lm[end];
      ctx.beginPath();
      ctx.moveTo(a.x * w, a.y * h);
      ctx.lineTo(b.x * w, b.y * h);
      ctx.stroke();
    }

    for (let i = 0; i < lm.length; i++) {
      const p = lm[i];
      const isPinchTip = i === 4 || i === 8;
      ctx.fillStyle = isPinchTip ? (this.isPinching ? '#ffd76b' : '#ffffff') : '#8be8ff';
      ctx.beginPath();
      ctx.arc(p.x * w, p.y * h, isPinchTip ? 4.2 : 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
