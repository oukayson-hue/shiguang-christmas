import * as THREE from 'three';

/**
 * Paints a high-resolution cinematic 360-degree City Christmas Night Skyline texture:
 * architectural skyscraper silhouettes, warm glowing window patterns, gentle festive rooftop lights,
 * and dreamy out-of-focus bokeh city orbs along the horizon.
 */
export function createCitySkylineTexture() {
  const w = 2048;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, w, h);

  // Subtle warm urban horizon mist glow
  const horizonGlow = ctx.createLinearGradient(0, h * 0.48, 0, h);
  horizonGlow.addColorStop(0.0, 'rgba(18, 28, 52, 0.0)');
  horizonGlow.addColorStop(0.55, 'rgba(42, 34, 52, 0.28)');
  horizonGlow.addColorStop(0.85, 'rgba(92, 66, 42, 0.36)');
  horizonGlow.addColorStop(1.0, 'rgba(14, 18, 28, 0.92)');
  ctx.fillStyle = horizonGlow;
  ctx.fillRect(0, h * 0.45, w, h * 0.55);

  // Deterministic pseudo-random generator for clean balanced architecture
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Layer 1: Distant hazy skyscrapers (depth backdrop)
  let x = 0;
  while (x < w) {
    const bw = 28 + Math.floor(rand() * 54);
    const bh = 85 + Math.floor(rand() * 195);
    const by = h - bh;

    ctx.fillStyle = 'rgba(14, 22, 40, 0.72)';
    ctx.fillRect(x, by, bw - 3, bh);

    // Occasional sleek spire
    if (rand() > 0.72) {
      ctx.fillRect(x + bw * 0.42, by - 36, 3, 36);
      ctx.fillStyle = 'rgba(255, 110, 110, 0.75)';
      ctx.beginPath();
      ctx.arc(x + bw * 0.42 + 1.5, by - 37, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Soft glowing distant windows
    for (let wy = by + 10; wy < h - 22; wy += 11) {
      for (let wx = x + 5; wx < x + bw - 9; wx += 8) {
        if (rand() > 0.62) {
          const warm = rand();
          ctx.fillStyle =
            warm > 0.35
              ? `rgba(255, 214, 138, ${0.18 + rand() * 0.32})`
              : `rgba(170, 212, 255, ${0.16 + rand() * 0.24})`;
          ctx.fillRect(wx, wy, 4, 5);
        }
      }
    }
    x += bw;
  }

  // Layer 2: Closer refined skyline silhouettes with crisp golden Christmas lighting
  x = 8;
  while (x < w) {
    const bw = 34 + Math.floor(rand() * 68);
    const bh = 60 + Math.floor(rand() * 165);
    const by = h - bh;

    const bGrad = ctx.createLinearGradient(0, by, 0, h);
    bGrad.addColorStop(0, 'rgba(11, 17, 30, 0.94)');
    bGrad.addColorStop(1, 'rgba(6, 10, 18, 0.98)');
    ctx.fillStyle = bGrad;
    ctx.fillRect(x, by, bw - 4, bh);

    // Subtle illuminated roofline trim (luxury skyscraper accent)
    if (rand() > 0.55) {
      ctx.fillStyle = rand() > 0.4 ? 'rgba(255, 224, 148, 0.52)' : 'rgba(150, 218, 255, 0.45)';
      ctx.fillRect(x + 2, by + 2, bw - 8, 2);
    }

    // Crisp illuminated window rows
    const colStep = 9 + Math.floor(rand() * 4);
    const rowStep = 10 + Math.floor(rand() * 4);
    for (let wy = by + 12; wy < h - 18; wy += rowStep) {
      const floorLit = rand() > 0.25;
      for (let wx = x + 6; wx < x + bw - 12; wx += colStep) {
        if (floorLit && rand() > 0.48) {
          const tone = rand();
          ctx.fillStyle =
            tone > 0.28
              ? `rgba(255, 222, 146, ${0.35 + rand() * 0.48})`
              : tone > 0.1
                ? `rgba(195, 226, 255, ${0.28 + rand() * 0.36})`
                : `rgba(255, 165, 130, ${0.35 + rand() * 0.4})`;
          ctx.fillRect(wx, wy, 4.5, 5.5);
        }
      }
    }

    x += bw + Math.floor(rand() * 14);
  }

  // Layer 3: Dreamy Photographic Street-Level City Christmas Bokeh Orbs along the lower skyline
  for (let i = 0; i < 160; i++) {
    const bx = rand() * w;
    const by = h - 12 - rand() * 115;
    const br = 4 + rand() * 16;
    const pick = rand();
    const color =
      pick < 0.55
        ? '255, 212, 122'
        : pick < 0.78
          ? '255, 152, 118'
          : pick < 0.92
            ? '158, 214, 255'
            : '255, 118, 152';
    const alpha = 0.08 + rand() * 0.22;

    const grad = ctx.createRadialGradient(bx, by, 0, bx, by, br);
    grad.addColorStop(0, `rgba(${color}, ${alpha})`);
    grad.addColorStop(0.65, `rgba(${color}, ${alpha * 0.55})`);
    grad.addColorStop(1, `rgba(${color}, 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

/**
 * Ultra-smooth radial bokeh glow texture for fine fairy-tale stardust particles.
 */
export function createSoftBokehTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const c = size / 2;
  const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.24, 'rgba(255, 250, 236, 0.92)');
  grad.addColorStop(0.52, 'rgba(255, 235, 190, 0.34)');
  grad.addColorStop(0.8, 'rgba(255, 220, 150, 0.08)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Delicate 6-branch crystalline snowflake sprite texture for the winter scene.
 */
export function createSnowflakeTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const c = size / 2;

  const soft = ctx.createRadialGradient(c, c, 0, c, c, c * 0.85);
  soft.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  soft.addColorStop(0.45, 'rgba(230, 245, 255, 0.45)');
  soft.addColorStop(1, 'rgba(220, 240, 255, 0)');
  ctx.fillStyle = soft;
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.translate(c, c);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -44);
    ctx.moveTo(0, -20);
    ctx.lineTo(-10, -30);
    ctx.moveTo(0, -20);
    ctx.lineTo(10, -30);
    ctx.moveTo(0, -32);
    ctx.lineTo(-8, -40);
    ctx.moveTo(0, -32);
    ctx.lineTo(8, -40);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Paints a high-resolution, botanically realistic feathery Norway Spruce pine branch bough
 * with true alpha transparency between individual pine needles (used on arched 3D branch cards).
 * Painted in neutral-to-rich luminance so Three.js material color tinting adapts cleanly across themes.
 */
export function createRealisticPineBranchTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  let seed = 7919;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Helper to draw a realistic woody pine shoot densely covered in hundreds of feathered needles
  const drawPineShoot = (x0, y0, x1, y1, needleLen, needleCount, thickness) => {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const baseAngle = Math.atan2(dy, dx);

    // 1) Back-layer dark shadow needles (adds rich real-world evergreen volume)
    for (let i = 0; i < needleCount; i++) {
      const t = Math.pow(i / needleCount, 0.92);
      const bx = x0 + dx * t + (rand() - 0.5) * 4;
      const by = y0 + dy * t + (rand() - 0.5) * 4;
      const side = i % 2 === 0 ? 1 : -1;
      // Needles fan wider near base, taper sharper at shoot tip
      const taper = 0.42 + 0.68 * Math.sin(Math.min(1, t * 1.05) * Math.PI * 0.85);
      const spread = (0.48 + rand() * 0.42) * (1 - t * 0.25);
      const a = baseAngle + side * spread + (rand() - 0.5) * 0.14;
      const len = needleLen * taper * (0.72 + rand() * 0.44);

      const shade = 75 + Math.floor(rand() * 48);
      ctx.strokeStyle = `rgba(${Math.floor(shade * 0.78)}, ${shade}, ${Math.floor(shade * 0.82)}, 0.96)`;
      ctx.lineWidth = thickness * (0.85 + rand() * 0.45);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(a) * len, by + Math.sin(a) * len);
      ctx.stroke();
    }

    // 2) Woody brown central twig stem
    ctx.strokeStyle = 'rgba(72, 48, 30, 0.92)';
    ctx.lineWidth = Math.max(2.5, thickness * 1.9);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    // 3) Mid & front-layer sunlit needles catching warm light (gives feathery 3D texture!)
    for (let i = 0; i < Math.floor(needleCount * 0.85); i++) {
      const t = rand();
      const bx = x0 + dx * t + (rand() - 0.5) * 3;
      const by = y0 + dy * t + (rand() - 0.5) * 3;
      const side = rand() > 0.5 ? 1 : -1;
      const taper = 0.38 + 0.72 * Math.sin(Math.min(1, t * 1.05) * Math.PI * 0.88);
      const spread = (0.35 + rand() * 0.5) * (1 - t * 0.22);
      const a = baseAngle + side * spread + (rand() - 0.5) * 0.16;
      const len = needleLen * taper * (0.68 + rand() * 0.48);

      const isTipGlow = t > 0.72 && rand() > 0.45;
      const val = isTipGlow ? 195 + Math.floor(rand() * 45) : 130 + Math.floor(rand() * 58);
      ctx.strokeStyle = isTipGlow
        ? `rgba(${Math.floor(val * 0.92)}, ${val}, ${Math.floor(val * 0.92)}, 0.95)`
        : `rgba(${Math.floor(val * 0.84)}, ${val}, ${Math.floor(val * 0.86)}, 0.95)`;
      ctx.lineWidth = thickness * (0.72 + rand() * 0.38);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(a) * len, by + Math.sin(a) * len);
      ctx.stroke();
    }
  };

  // Multi-branched realistic Norway Spruce bough spray (stem at bottom center y=492 -> fans upward to y=28)
  const cx = size * 0.5;
  // Wide lower side shoots
  drawPineShoot(cx, 448, 86, 315, 58, 95, 2.3);
  drawPineShoot(cx, 448, size - 86, 315, 58, 95, 2.3);
  // Secondary lower-mid fan shoots
  drawPineShoot(cx, 376, 62, 210, 56, 95, 2.2);
  drawPineShoot(cx, 376, size - 62, 210, 56, 95, 2.2);
  // Mid-upper shoots
  drawPineShoot(cx, 290, 96, 128, 52, 85, 2.1);
  drawPineShoot(cx, 290, size - 96, 128, 52, 85, 2.1);
  // Upper crown fork shoots
  drawPineShoot(cx, 200, 152, 74, 44, 70, 2.0);
  drawPineShoot(cx, 200, size - 152, 74, 44, 70, 2.0);
  // Lush central leader shoot
  drawPineShoot(cx, 490, cx, 32, 62, 165, 2.4);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/**
 * Procedural pine-needle frond texture with soft snow-frosted tips for inner shadow core.
 */
export function createPineNeedleTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Rich base vertical gradient (darker inner branch -> brighter tips -> subtle snow frost at edge)
  const bg = ctx.createLinearGradient(0, 0, 0, size);
  bg.addColorStop(0.0, '#7ea890');
  bg.addColorStop(0.28, '#9ec4ab');
  bg.addColorStop(0.75, '#c2dec8');
  bg.addColorStop(0.92, '#e4f0ec');
  bg.addColorStop(1.0, '#f7fbff');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Fine directional pine needle strokes
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const len = 10 + Math.random() * 18;
    const angle = Math.PI / 2 + (Math.random() - 0.5) * 0.72;
    const bright = Math.random();
    ctx.strokeStyle =
      y > size * 0.82 && bright > 0.45
        ? 'rgba(255, 255, 255, 0.58)'
        : bright > 0.5
          ? 'rgba(235, 255, 240, 0.24)'
          : 'rgba(18, 42, 26, 0.26)';
    ctx.lineWidth = 1.2 + Math.random() * 1.1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.repeat.set(4, 1);
  return texture;
}

/**
 * Red-and-white diagonal striped candy cane texture.
 */
export function createCandyCaneTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#fff9f4';
  ctx.fillRect(0, 0, 128, 128);

  ctx.fillStyle = '#cc1424';
  ctx.beginPath();
  for (let i = -128; i < 256; i += 32) {
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 15, 0);
    ctx.lineTo(i + 15 + 128, 128);
    ctx.lineTo(i + 128, 128);
    ctx.closePath();
  }
  ctx.fill();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 3);
  return texture;
}

/**
 * Crisp 4-point star sparkle texture for twinkling starlight accents.
 */
export function createFourPointStarTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const c = size / 2;

  const glow = ctx.createRadialGradient(c, c, 0, c, c, c * 0.65);
  glow.addColorStop(0, 'rgba(255, 255, 255, 1)');
  glow.addColorStop(0.3, 'rgba(255, 245, 210, 0.55)');
  glow.addColorStop(1, 'rgba(255, 245, 210, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.translate(c, c);
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 2; i++) {
    ctx.beginPath();
    ctx.moveTo(0, -c * 0.94);
    ctx.quadraticCurveTo(c * 0.07, -c * 0.07, c * 0.94, 0);
    ctx.quadraticCurveTo(c * 0.07, c * 0.07, 0, c * 0.94);
    ctx.quadraticCurveTo(-c * 0.07, c * 0.07, -c * 0.94, 0);
    ctx.quadraticCurveTo(-c * 0.07, -c * 0.07, 0, -c * 0.94);
    ctx.closePath();
    ctx.fill();
    ctx.rotate(Math.PI / 4);
    ctx.scale(0.45, 0.45);
    ctx.globalAlpha = 0.6;
  }
  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Creates a glowing circular golden-rimmed Photo Orb ("照片球") sprite texture
 * from any photo image, using upper-biased cover framing so portrait faces are never cut off.
 */
export function createCircularPhotoOrbTexture(img) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const c = size / 2;
  const outerR = size * 0.46;
  const innerR = size * 0.415;

  const halo = ctx.createRadialGradient(c, c, innerR * 0.9, c, c, size * 0.5);
  halo.addColorStop(0, 'rgba(255, 224, 130, 0.85)');
  halo.addColorStop(0.55, 'rgba(245, 198, 86, 0.32)');
  halo.addColorStop(1, 'rgba(245, 198, 86, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.beginPath();
  ctx.arc(c, c, innerR, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();

  const naturalAspect = img.width / Math.max(1, img.height);
  let sx = 0;
  let sy = 0;
  let sw = img.width;
  let sh = img.height;
  if (naturalAspect > 1) {
    sw = img.height;
    sx = (img.width - sw) * 0.5;
  } else if (naturalAspect < 1) {
    sh = img.width;
    sy = (img.height - sh) * 0.24;
  }
  ctx.drawImage(img, sx, sy, sw, sh, c - innerR, c - innerR, innerR * 2, innerR * 2);

  const gloss = ctx.createRadialGradient(
    c - innerR * 0.35,
    c - innerR * 0.4,
    4,
    c - innerR * 0.2,
    c - innerR * 0.2,
    innerR * 1.1
  );
  gloss.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
  gloss.addColorStop(0.35, 'rgba(255, 255, 255, 0.05)');
  gloss.addColorStop(0.8, 'rgba(0, 0, 0, 0)');
  gloss.addColorStop(1, 'rgba(18, 12, 4, 0.22)');
  ctx.fillStyle = gloss;
  ctx.fillRect(0, 0, size, size);
  ctx.restore();

  const rimGrad = ctx.createLinearGradient(c - outerR, c - outerR, c + outerR, c + outerR);
  rimGrad.addColorStop(0, '#fff4cc');
  rimGrad.addColorStop(0.35, '#f0c45a');
  rimGrad.addColorStop(0.7, '#b58424');
  rimGrad.addColorStop(1, '#ffe9a3');

  ctx.strokeStyle = rimGrad;
  ctx.lineWidth = 7.5;
  ctx.beginPath();
  ctx.arc(c, c, innerR + 2.5, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 248, 224, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(c, c, innerR - 1.5, 0, Math.PI * 2);
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Bright pulsing ring texture shown around a hovered / locked Photo Orb.
 */
export function createSelectionRingTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const c = size / 2;

  const halo = ctx.createRadialGradient(c, c, size * 0.34, c, c, size * 0.49);
  halo.addColorStop(0, 'rgba(255, 232, 148, 0)');
  halo.addColorStop(0.42, 'rgba(255, 238, 170, 0.95)');
  halo.addColorStop(0.68, 'rgba(130, 230, 255, 0.55)');
  halo.addColorStop(1, 'rgba(130, 230, 255, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(255, 248, 212, 0.95)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(c, c, size * 0.415, 0, Math.PI * 2);
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
