import * as THREE from 'three';

const TREE_HEIGHT = 22.8;
const TREE_HALF_H = TREE_HEIGHT * 0.5;
const TREE_MAX_R = 8.8;

const INTRO_DURATION = 8.0;

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t) {
  const x = 1 - clamp01(t);
  return 1 - x * x * x;
}

function easeInOutCubic(t) {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeOutBack(t) {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

const BEAM_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BEAM_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uTime;
  varying vec2 vUv;

  void main() {
    float verticalFade = smoothstep(0.0, 0.14, vUv.y) * pow(1.0 - vUv.y, 1.45);
    float shimmer = 0.78 + 0.22 * sin(vUv.x * 24.0 + uTime * 4.0) * sin(vUv.y * 8.0 - uTime * 3.0);
    float alpha = verticalFade * shimmer * uOpacity;
    if (alpha < 0.005) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

const METEOR_VERT = /* glsl */ `
  attribute float aAlpha;
  attribute float aSize;
  attribute vec3 aColor;
  varying float vAlpha;
  varying vec3 vColor;
  uniform float uPixelRatio;

  void main() {
    vAlpha = aAlpha;
    vColor = aColor;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    float dist = max(6.0, -mvPos.z);
    gl_PointSize = aSize * uPixelRatio * (270.0 / dist);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const METEOR_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    if (vAlpha <= 0.01) discard;
    vec4 tex = texture2D(uMap, gl_PointCoord);
    float a = tex.a * vAlpha;
    if (a < 0.015) discard;
    gl_FragColor = vec4(vColor * tex.rgb, a);
  }
`;

function createVerticalStreakTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');

  // Elongated vertical comet/teardrop streak (bright head at bottom, soft fading tail upward)
  const grad = ctx.createLinearGradient(32, 0, 32, 192);
  grad.addColorStop(0.0, 'rgba(255, 240, 190, 0.0)');
  grad.addColorStop(0.45, 'rgba(255, 224, 150, 0.35)');
  grad.addColorStop(0.8, 'rgba(255, 242, 200, 0.88)');
  grad.addColorStop(0.92, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(1.0, 'rgba(255, 245, 210, 0.0)');

  ctx.save();
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(32, 112, 8.5, 80, 0, 0, Math.PI * 2);
  ctx.fill();

  const head = ctx.createRadialGradient(32, 168, 1, 32, 168, 22);
  head.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  head.addColorStop(0.35, 'rgba(255, 234, 172, 0.85)');
  head.addColorStop(1.0, 'rgba(255, 210, 110, 0.0)');
  ctx.fillStyle = head;
  ctx.beginPath();
  ctx.arc(32, 168, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Theatrical warm-gold courtyard opening choreography for 拾光圣诞:
 * 0.0–2.2s : Greeting typography + floating velvet-gold 3D gift box with dual stardust orbits
 * 2.2–3.5s : Hinged lid opens (`gift.open()`), releasing golden light beam & rising sparks
 * 3.5–5.4s : Golden starlight comet spirals upward in a 3D tree-shaped helix (`light.spiral()`)
 * 5.4–6.8s : Apex starburst erupts into cascading golden stardust meteor rain (`light.scatter()`)
 * 6.8–8.6s : Base shockwave halo expands; realistic pine tree, warm courtyard, crown star & photo orbs blossom
 */
export class ChristmasIntro {
  constructor(treeScene, callbacks = {}) {
    this.treeScene = treeScene;
    this.callbacks = callbacks;

    this.active = false;
    this.t = 0;
    this.duration = INTRO_DURATION;
    this.pixelRatio = Math.min(window.devicePixelRatio, treeScene.isMobile ? 1.75 : 2);

    this.root = new THREE.Group();
    this.root.visible = false;
    this.treeScene.scene.add(this.root);

    this.streakTex = createVerticalStreakTexture();

    this.buildGiftBox();
    this.buildOpenBeamAndSparks();
    this.buildAscendingSpiral();
    this.buildApexFlashAndMeteorRain();
    this.buildBaseShockwave();
    this.buildShootingStars();

    this.applyTheme(treeScene.theme);
  }

  buildGiftBox() {
    this.giftGroup = new THREE.Group();
    this.giftGroup.position.set(0, -2.1, 0);
    this.root.add(this.giftGroup);

    // Velvet box body + metallic champagne gold cross ribbon
    this.boxBodyMat = new THREE.MeshPhysicalMaterial({
      color: 0x991220,
      roughness: 0.28,
      metalness: 0.16,
      clearcoat: 0.72,
      clearcoatRoughness: 0.18,
      emissive: 0x2b040a,
      emissiveIntensity: 0.35,
    });
    this.boxRibbonMat = new THREE.MeshStandardMaterial({
      color: 0xf4d282,
      emissive: 0xffe09a,
      emissiveIntensity: 0.42,
      metalness: 0.84,
      roughness: 0.2,
    });

    const bw = 3.2;
    const bh = 2.65;
    const bd = 3.2;

    const body = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), this.boxBodyMat);
    const ribA = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.08, bh + 0.02, 0.46), this.boxRibbonMat);
    const ribB = new THREE.Mesh(new THREE.BoxGeometry(0.46, bh + 0.02, bd + 0.08), this.boxRibbonMat);
    this.giftGroup.add(body, ribA, ribB);

    // Warm inner glow core revealed as lid hinges open
    this.boxInnerGlowMat = new THREE.MeshBasicMaterial({
      color: 0xfff2c6,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
    });
    const innerCore = new THREE.Mesh(new THREE.PlaneGeometry(bw * 0.88, bd * 0.88), this.boxInnerGlowMat);
    innerCore.rotation.x = -Math.PI / 2;
    innerCore.position.y = bh * 0.5 + 0.01;
    this.giftGroup.add(innerCore);

    this.boxLight = new THREE.PointLight(0xffd27a, 0, 26, 1.35);
    this.boxLight.position.set(0, bh * 0.5 + 0.6, 0);
    this.giftGroup.add(this.boxLight);

    // Hinged Lid Pivot at back top edge so it flips cleanly open!
    this.lidPivot = new THREE.Group();
    this.lidPivot.position.set(0, bh * 0.5, -bd * 0.5);
    this.giftGroup.add(this.lidPivot);

    const lidHolder = new THREE.Group();
    lidHolder.position.set(0, 0.24, bd * 0.5);
    this.lidPivot.add(lidHolder);

    const lidMesh = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.24, 0.52, bd + 0.24), this.boxBodyMat);
    const lidRibA = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.3, 0.56, 0.48), this.boxRibbonMat);
    const lidRibB = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.56, bd + 0.3), this.boxRibbonMat);
    lidHolder.add(lidMesh, lidRibA, lidRibB);

    // Sculpted 3D Champagne-Gold Satin Bow on top of the lid
    const bowGroup = new THREE.Group();
    bowGroup.position.set(0, 0.42, 0);
    const loopGeo = new THREE.TorusGeometry(0.55, 0.14, 12, 24);
    for (let i = 0; i < 4; i++) {
      const loop = new THREE.Mesh(loopGeo, this.boxRibbonMat);
      const ang = (i * Math.PI) / 2 + Math.PI / 4;
      loop.position.set(Math.cos(ang) * 0.46, 0.18, Math.sin(ang) * 0.46);
      loop.rotation.y = -ang;
      loop.rotation.z = 0.55;
      loop.scale.set(1.15, 0.72, 0.55);
      bowGroup.add(loop);
    }
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 14), this.boxRibbonMat);
    knot.position.y = 0.16;
    bowGroup.add(knot);
    lidHolder.add(bowGroup);

    // Two tilted elliptical stardust orbit rings circling the gift box
    this.orbitGroup = new THREE.Group();
    this.giftGroup.add(this.orbitGroup);

    const makeOrbit = (rx, rz, count, tiltX, tiltZ) => {
      const positions = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      const sizes = new Float32Array(count);
      const alphas = new Float32Array(count);

      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        const jitter = (Math.random() - 0.5) * 0.16;
        positions[i * 3] = Math.cos(a) * (rx + jitter);
        positions[i * 3 + 1] = (Math.random() - 0.5) * 0.14;
        positions[i * 3 + 2] = Math.sin(a) * (rz + jitter);

        colors[i * 3] = 1.0;
        colors[i * 3 + 1] = 0.88 + Math.random() * 0.12;
        colors[i * 3 + 2] = 0.58 + Math.random() * 0.35;

        sizes[i] = i % 14 === 0 ? 0.55 : 0.14 + Math.random() * 0.16;
        alphas[i] = 0.72 + Math.random() * 0.28;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
      geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));

      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uMap: { value: this.treeScene.bokehTex },
          uPixelRatio: { value: this.pixelRatio },
        },
        vertexShader: METEOR_VERT,
        fragmentShader: METEOR_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });

      const pts = new THREE.Points(geo, mat);
      pts.rotation.set(tiltX, 0, tiltZ);
      return { pts, geo, mat, baseAlphas: Float32Array.from(alphas) };
    };

    this.orbit1 = makeOrbit(3.55, 2.75, 130, 0.38, 0.26);
    this.orbit2 = makeOrbit(4.05, 3.1, 130, -0.32, -0.34);
    this.orbitGroup.add(this.orbit1.pts, this.orbit2.pts);
  }

  buildOpenBeamAndSparks() {
    // Volumetric upward golden light cone bursting out of opened gift box
    const beamGeo = new THREE.CylinderGeometry(4.6, 1.25, 15.5, 28, 1, true);
    beamGeo.translate(0, 7.75, 0);
    this.beamMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0xffe29c) },
        uOpacity: { value: 0 },
        uTime: { value: 0 },
      },
      vertexShader: BEAM_VERT,
      fragmentShader: BEAM_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.beamMesh = new THREE.Mesh(beamGeo, this.beamMat);
    this.beamMesh.position.set(0, -1.0, 0);
    this.root.add(this.beamMesh);

    // Rising golden fountain sparks
    const count = this.treeScene.isMobile ? 120 : 180;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const sz = new Float32Array(count);
    const alpha = new Float32Array(count);
    const meta = [];

    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = Math.random() * 1.1;
      meta.push({
        x0: Math.cos(ang) * rad,
        z0: Math.sin(ang) * rad,
        vx: Math.cos(ang) * (0.8 + Math.random() * 2.2),
        vy: 5.5 + Math.random() * 8.5,
        vz: Math.sin(ang) * (0.8 + Math.random() * 2.2),
        delay: Math.random() * 0.45,
      });
      col[i * 3] = 1.0;
      col[i * 3 + 1] = 0.86 + Math.random() * 0.14;
      col[i * 3 + 2] = 0.52 + Math.random() * 0.35;
      sz[i] = 0.22 + Math.random() * 0.32;
      alpha[i] = 0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: this.treeScene.bokehTex },
        uPixelRatio: { value: this.pixelRatio },
      },
      vertexShader: METEOR_VERT,
      fragmentShader: METEOR_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.burstPoints = new THREE.Points(geo, mat);
    this.root.add(this.burstPoints);
    this.burstData = { count, pos, col, alpha, meta, geo };
  }

  sampleHelixPoint(u) {
    const cu = clamp01(u);
    const groupY = this.treeScene.mainGroup.position.y;
    const y = groupY - TREE_HALF_H + 0.6 + cu * (TREE_HEIGHT + 0.1);
    const r = Math.max(0.06, (TREE_MAX_R + 0.55) * Math.pow(1 - cu, 0.92));
    const turns = 4.6;
    const angle = cu * Math.PI * 2 * turns - Math.PI * 0.35;
    return [Math.cos(angle) * r, y, Math.sin(angle) * r];
  }

  buildAscendingSpiral() {
    const count = this.treeScene.isMobile ? 380 : 560;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const sz = new Float32Array(count);
    const alpha = new Float32Array(count);
    const uList = new Float32Array(count);
    const jitter = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      const u = i / Math.max(1, count - 1);
      uList[i] = u;
      jitter[i * 3] = (Math.random() - 0.5) * 0.42;
      jitter[i * 3 + 1] = (Math.random() - 0.5) * 0.32;
      jitter[i * 3 + 2] = (Math.random() - 0.5) * 0.42;

      col[i * 3] = 1.0;
      col[i * 3 + 1] = 0.88 + Math.random() * 0.12;
      col[i * 3 + 2] = 0.56 + Math.random() * 0.34;
      sz[i] = i % 7 === 0 ? 0.54 : 0.22 + Math.random() * 0.24;
      alpha[i] = 0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: this.treeScene.bokehTex },
        uPixelRatio: { value: this.pixelRatio },
      },
      vertexShader: METEOR_VERT,
      fragmentShader: METEOR_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.spiralPoints = new THREE.Points(geo, mat);
    this.root.add(this.spiralPoints);
    this.spiralData = { count, pos, col, alpha, uList, jitter, geo };

    // Luminous comet head sprite + star glint + point light
    this.cometHead = new THREE.Group();
    const coreMat = new THREE.SpriteMaterial({
      map: this.treeScene.bokehTex,
      color: 0xfff6dc,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.cometHalo = new THREE.Sprite(coreMat);
    this.cometHalo.scale.setScalar(3.6);

    const starMat = new THREE.SpriteMaterial({
      map: this.treeScene.star4Tex,
      color: 0xffe49c,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.cometStar = new THREE.Sprite(starMat);
    this.cometStar.scale.setScalar(2.6);

    this.cometLight = new THREE.PointLight(0xffdd8e, 0, 24, 1.3);
    this.cometHead.add(this.cometHalo, this.cometStar, this.cometLight);
    this.root.add(this.cometHead);
  }

  buildApexFlashAndMeteorRain() {
    // Golden starburst flash when spiral hits apex
    this.apexFlash = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.treeScene.star4Tex,
        color: 0xfff4d4,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    this.root.add(this.apexFlash);

    // Cascading golden meteor rain streaks (`light.scatter()`)
    const count = this.treeScene.isMobile ? 220 : 340;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const sz = new Float32Array(count);
    const alpha = new Float32Array(count);
    const meta = [];

    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spreadFrac = Math.pow(Math.random(), 0.62);
      const maxR = 1.2 + spreadFrac * (TREE_MAX_R + 4.8);
      const startDelay = Math.random() * 0.32;
      const fallDist = 11.0 + Math.random() * 14.5;
      meta.push({
        ang,
        maxR,
        startDelay,
        fallDist,
        swirl: (Math.random() - 0.5) * 0.9,
      });

      col[i * 3] = 1.0;
      col[i * 3 + 1] = 0.86 + Math.random() * 0.14;
      col[i * 3 + 2] = 0.58 + Math.random() * 0.36;
      sz[i] = 0.72 + Math.random() * 0.78;
      alpha[i] = 0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: this.streakTex },
        uPixelRatio: { value: this.pixelRatio },
      },
      vertexShader: METEOR_VERT,
      fragmentShader: METEOR_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.rainPoints = new THREE.Points(geo, mat);
    this.root.add(this.rainPoints);
    this.rainData = { count, pos, col, alpha, meta, geo };
  }

  buildBaseShockwave() {
    // Expanding golden particle ring + thin glowing halo around tree base (`tree.form_from(dust)`)
    const count = this.treeScene.isMobile ? 180 : 260;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const sz = new Float32Array(count);
    const alpha = new Float32Array(count);
    const angles = new Float32Array(count);
    const radialOff = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      angles[i] = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.08;
      radialOff[i] = (Math.random() - 0.5) * 1.1;
      col[i * 3] = 1.0;
      col[i * 3 + 1] = 0.89 + Math.random() * 0.11;
      col[i * 3 + 2] = 0.56 + Math.random() * 0.35;
      sz[i] = 0.24 + Math.random() * 0.28;
      alpha[i] = 0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: this.treeScene.bokehTex },
        uPixelRatio: { value: this.pixelRatio },
      },
      vertexShader: METEOR_VERT,
      fragmentShader: METEOR_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.shockPoints = new THREE.Points(geo, mat);
    this.root.add(this.shockPoints);
    this.shockData = { count, pos, col, alpha, angles, radialOff, geo };

    // Crisp luminous ring mesh accompanying the particle shockwave
    const ringGeo = new THREE.RingGeometry(0.92, 1.0, 72);
    ringGeo.rotateX(-Math.PI / 2);
    this.shockRingMat = new THREE.MeshBasicMaterial({
      color: 0xffe4a0,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.shockRingMesh = new THREE.Mesh(ringGeo, this.shockRingMat);
    this.root.add(this.shockRingMesh);
  }

  buildShootingStars() {
    // 3 warm-gold shooting stars triggered at key cinematic beats (2.4s, 6.85s, 7.25s)
    const specs = [
      { startTime: 2.35, duration: 0.95, from: [-16, 15, -14], to: [12, 7.5, -14] },
      { startTime: 6.85, duration: 0.9, from: [-18, 16.5, -15], to: [14, 9.2, -15] },
      { startTime: 7.25, duration: 0.85, from: [17, 14.5, -14], to: [-11, 8.0, -14] },
    ];

    this.shootingStars = specs.map((s) => {
      const segs = 18;
      const pos = new Float32Array(segs * 3);
      const col = new Float32Array(segs * 3);
      const sz = new Float32Array(segs);
      const alpha = new Float32Array(segs);

      for (let i = 0; i < segs; i++) {
        const f = 1 - i / (segs - 1); // 1 at head, 0 at tail
        col[i * 3] = 1.0;
        col[i * 3 + 1] = 0.93;
        col[i * 3 + 2] = 0.72 + 0.25 * f;
        sz[i] = 0.12 + f * 0.42;
        alpha[i] = 0;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
      geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));

      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uMap: { value: this.treeScene.bokehTex },
          uPixelRatio: { value: this.pixelRatio },
        },
        vertexShader: METEOR_VERT,
        fragmentShader: METEOR_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });

      const pts = new THREE.Points(geo, mat);
      this.root.add(pts);
      return {
        ...s,
        fromVec: new THREE.Vector3(...s.from),
        toVec: new THREE.Vector3(...s.to),
        segs,
        pos,
        alpha,
        geo,
      };
    });
  }

  applyTheme(theme) {
    if (!theme) return;
    const primary = new THREE.Color(theme.baublePrimary || 0xa81322);
    const ribbon = new THREE.Color(theme.ribbonColor || 0xffe8b5);
    const starGlow = new THREE.Color(theme.starEmissive || 0xffd98a);

    this.boxBodyMat.color.copy(primary);
    this.boxRibbonMat.color.copy(ribbon);
    this.boxRibbonMat.emissive.copy(starGlow);
    this.beamMat.uniforms.uColor.value.copy(ribbon);
    this.cometStar.material.color.copy(starGlow);
    this.cometLight.color.copy(starGlow);
    this.shockRingMat.color.copy(ribbon);
  }

  onResize(pixelRatio) {
    this.pixelRatio = pixelRatio;
    this.orbit1.mat.uniforms.uPixelRatio.value = pixelRatio;
    this.orbit2.mat.uniforms.uPixelRatio.value = pixelRatio;
    this.burstPoints.material.uniforms.uPixelRatio.value = pixelRatio;
    this.spiralPoints.material.uniforms.uPixelRatio.value = pixelRatio;
    this.rainPoints.material.uniforms.uPixelRatio.value = pixelRatio;
    this.shockPoints.material.uniforms.uPixelRatio.value = pixelRatio;
    for (const s of this.shootingStars) {
      s.geo && (s.geo.attributes.aAlpha.needsUpdate = true);
    }
  }

  start() {
    this.active = true;
    this.t = 0;
    this.root.visible = true;
    this.giftGroup.visible = true;
    this.giftGroup.scale.setScalar(1);
    this.lidPivot.rotation.x = 0;
    this.applyTheme(this.treeScene.theme);
    this.callbacks.onStart?.();
  }

  skip() {
    if (!this.active) return;
    this.finish();
  }

  finish() {
    this.active = false;
    this.t = this.duration;
    this.root.visible = false;
    this.boxLight.intensity = 0;
    this.cometLight.intensity = 0;
    this.treeScene.scene.backgroundIntensity = 1.0;
    this.callbacks.onComplete?.();
  }

  /**
   * Advances intro animation and returns reveal weights (`0..1`) that `ChristmasTreeScene.update()`
   * uses to smoothly choreograph the pine tree, topper star, stardust, ornaments, photo orbs,
   * and warm courtyard backdrop.
   */
  update(dt) {
    if (!this.active) {
      return {
        active: false,
        bgIntensity: 1.0,
        treeReveal: 1.0,
        dustReveal: 1.0,
        starReveal: 1.0,
        photoReveal: 1.0,
        cameraZMult: 1.0,
      };
    }

    this.t += dt;
    const t = this.t;
    const groupY = this.treeScene.mainGroup.position.y;
    const baseY = groupY - TREE_HALF_H - 0.1;
    const apexY = groupY + TREE_HALF_H + 0.55;

    this.callbacks.onProgress?.(t, this.duration);

    if (t >= this.duration) {
      this.finish();
      return {
        active: false,
        bgIntensity: 1.0,
        treeReveal: 1.0,
        dustReveal: 1.0,
        starReveal: 1.0,
        photoReveal: 1.0,
        cameraZMult: 1.0,
      };
    }

    // 1. Gift Box + Orbit Rings (0.0s – 3.95s)
    const boxIn = easeOutBack(t / 0.9);
    const boxOut = 1 - easeInOutCubic((t - 3.35) / 0.6);
    const boxScale = boxIn * boxOut;
    this.giftGroup.visible = boxScale > 0.01;
    if (this.giftGroup.visible) {
      this.giftGroup.scale.setScalar(Math.max(0.001, boxScale));
      this.giftGroup.position.y = groupY - 2.4 + Math.sin(t * 2.1) * 0.22;
      this.giftGroup.rotation.y = 0.45 + t * 0.52;

      // Hinged lid opening (2.25s – 3.05s)
      const openFrac = easeOutCubic((t - 2.25) / 0.78);
      this.lidPivot.rotation.x = -2.08 * openFrac;
      this.boxInnerGlowMat.opacity = openFrac * boxOut * 0.95;
      this.boxLight.intensity = (3.5 + 34 * openFrac) * boxOut;

      // Spin elliptical orbit rings smoothly
      this.orbit1.pts.rotation.y = t * 0.95;
      this.orbit2.pts.rotation.y = -t * 0.75;
      for (const orb of [this.orbit1, this.orbit2]) {
        const aAttr = orb.geo.attributes.aAlpha;
        for (let i = 0; i < aAttr.count; i++) {
          const twinkle = 0.7 + 0.3 * Math.sin(t * 4.0 + i * 0.7);
          aAttr.array[i] = orb.baseAlphas[i] * twinkle * boxOut * clamp01(t / 0.7);
        }
        aAttr.needsUpdate = true;
      }
    } else {
      this.boxLight.intensity = 0;
    }

    // 2. Opening Volumetric Light Beam & Rising Sparks (2.3s – 4.1s)
    this.beamMesh.position.set(0, groupY - 1.3, 0);
    const beamIn = easeOutCubic((t - 2.32) / 0.48);
    const beamOut = 1 - easeInOutCubic((t - 3.2) / 0.7);
    this.beamMat.uniforms.uOpacity.value = beamIn * beamOut * 0.68;
    this.beamMat.uniforms.uTime.value = t;
    this.beamMesh.visible = this.beamMat.uniforms.uOpacity.value > 0.005;

    const bd = this.burstData;
    const burstActive = t >= 2.3 && t <= 4.35;
    this.burstPoints.visible = burstActive;
    if (burstActive) {
      for (let i = 0; i < bd.count; i++) {
        const m = bd.meta[i];
        const lt = t - 2.32 - m.delay;
        if (lt <= 0) {
          bd.alpha[i] = 0;
          continue;
        }
        const life = clamp01(lt / 1.45);
        bd.pos[i * 3] = m.x0 + m.vx * lt;
        bd.pos[i * 3 + 1] = groupY - 1.1 + m.vy * lt - 1.6 * lt * lt;
        bd.pos[i * 3 + 2] = m.z0 + m.vz * lt;
        bd.alpha[i] = Math.sin(life * Math.PI) * 0.95;
      }
      bd.geo.attributes.position.needsUpdate = true;
      bd.geo.attributes.aAlpha.needsUpdate = true;
    }

    // 3. Ascending Conical Helix Spiral (3.35s – 5.45s)
    const sd = this.spiralData;
    const spiralProg = easeInOutCubic((t - 3.35) / 2.05);
    const spiralFadeOut = 1 - easeInOutCubic((t - 5.45) / 1.05);
    const spiralVisible = t >= 3.3 && t <= 6.55;
    this.spiralPoints.visible = spiralVisible;

    if (spiralVisible) {
      for (let i = 0; i < sd.count; i++) {
        const u = sd.uList[i];
        if (u > spiralProg) {
          sd.alpha[i] = 0;
          continue;
        }
        const [hx, hy, hz] = this.sampleHelixPoint(u);
        const age = spiralProg - u;
        const spread = 1 + age * 0.55;
        sd.pos[i * 3] = hx + sd.jitter[i * 3] * spread;
        sd.pos[i * 3 + 1] = hy + sd.jitter[i * 3 + 1] * spread;
        sd.pos[i * 3 + 2] = hz + sd.jitter[i * 3 + 2] * spread;
        // Brightest near the comet head, softly trailing behind
        const tailGlow = Math.max(0.28, 1 - age * 1.15);
        sd.alpha[i] = tailGlow * spiralFadeOut;
      }
      sd.geo.attributes.position.needsUpdate = true;
      sd.geo.attributes.aAlpha.needsUpdate = true;
    }

    // Comet Head leading the spiral
    const headVis = t >= 3.35 && t <= 5.65;
    this.cometHead.visible = headVis;
    if (headVis) {
      const [cx, cy, cz] = this.sampleHelixPoint(spiralProg);
      this.cometHead.position.set(cx, cy, cz);
      const headAlpha = clamp01((t - 3.35) / 0.25) * (1 - clamp01((t - 5.4) / 0.25));
      this.cometHalo.material.opacity = headAlpha * 0.95;
      this.cometStar.material.opacity = headAlpha;
      this.cometStar.material.rotation = t * 3.5;
      this.cometLight.intensity = headAlpha * 28;
    } else {
      this.cometLight.intensity = 0;
    }

    // 4. Apex Starburst Flash & Cascading Golden Meteor Rain (5.38s – 7.25s)
    const flashProg = clamp01((t - 5.36) / 0.65);
    const flashAlpha = t >= 5.36 && t <= 6.05 ? Math.sin(flashProg * Math.PI) : 0;
    this.apexFlash.visible = flashAlpha > 0.01;
    if (this.apexFlash.visible) {
      this.apexFlash.position.set(0, apexY, 0);
      this.apexFlash.scale.setScalar(2.0 + flashProg * 11.5);
      this.apexFlash.material.opacity = flashAlpha * 0.95;
      this.apexFlash.material.rotation = t * 2.2;
    }

    const rd = this.rainData;
    const rainActive = t >= 5.4 && t <= 7.35;
    this.rainPoints.visible = rainActive;
    if (rainActive) {
      for (let i = 0; i < rd.count; i++) {
        const m = rd.meta[i];
        const lt = t - 5.4 - m.startDelay;
        if (lt <= 0) {
          rd.alpha[i] = 0;
          continue;
        }
        const frac = clamp01(lt / 1.48);
        const easedFall = easeOutCubic(frac);
        const curR = m.maxR * Math.pow(easedFall, 0.72);
        const curAng = m.ang + m.swirl * easedFall * 0.45;
        rd.pos[i * 3] = Math.cos(curAng) * curR;
        rd.pos[i * 3 + 1] = apexY - easedFall * m.fallDist;
        rd.pos[i * 3 + 2] = Math.sin(curAng) * curR;
        rd.alpha[i] = clamp01(frac / 0.14) * (1 - easeInOutCubic((frac - 0.55) / 0.45)) * 0.95;
      }
      rd.geo.attributes.position.needsUpdate = true;
      rd.geo.attributes.aAlpha.needsUpdate = true;
    }

    // 5. Base Circular Shockwave Halo (6.72s – 8.25s)
    const sw = this.shockData;
    const swProg = clamp01((t - 6.72) / 1.45);
    const swActive = t >= 6.72 && t <= 8.25;
    this.shockPoints.visible = swActive;
    this.shockRingMesh.visible = swActive;
    if (swActive) {
      const radius = 1.4 + easeOutCubic(swProg) * 14.5;
      const swAlpha = clamp01(swProg / 0.15) * (1 - easeInOutCubic((swProg - 0.35) / 0.65));

      for (let i = 0; i < sw.count; i++) {
        const r = Math.max(0.4, radius + sw.radialOff[i]);
        const a = sw.angles[i] + swProg * 0.4;
        sw.pos[i * 3] = Math.cos(a) * r;
        sw.pos[i * 3 + 1] = baseY + Math.sin(a * 4 + t * 3) * 0.14;
        sw.pos[i * 3 + 2] = Math.sin(a) * r;
        sw.alpha[i] = swAlpha * 0.95;
      }
      sw.geo.attributes.position.needsUpdate = true;
      sw.geo.attributes.aAlpha.needsUpdate = true;

      this.shockRingMesh.position.set(0, baseY, 0);
      this.shockRingMesh.scale.setScalar(radius);
      this.shockRingMat.opacity = swAlpha * 0.58;
    }

    // 6. Shooting Stars across upper sky
    for (const s of this.shootingStars) {
      const localT = t - s.startTime;
      const p = localT / s.duration;
      const vis = p >= 0 && p <= 1;
      if (!vis) {
        if (s.alpha[0] !== 0) {
          s.alpha.fill(0);
          s.geo.attributes.aAlpha.needsUpdate = true;
        }
        continue;
      }
      const env = Math.sin(p * Math.PI);
      for (let i = 0; i < s.segs; i++) {
        const lag = clamp01(p - i * 0.014);
        const f = 1 - i / (s.segs - 1);
        s.pos[i * 3] = THREE.MathUtils.lerp(s.fromVec.x, s.toVec.x, lag);
        s.pos[i * 3 + 1] = THREE.MathUtils.lerp(s.fromVec.y, s.toVec.y, lag);
        s.pos[i * 3 + 2] = THREE.MathUtils.lerp(s.fromVec.z, s.toVec.z, lag);
        s.alpha[i] = env * f * 0.95;
      }
      s.geo.attributes.position.needsUpdate = true;
      s.geo.attributes.aAlpha.needsUpdate = true;
    }

    // 7. Compute smooth reveal weights for the main Christmas Tree, Courtyard Backdrop, Star & Photo Orbs
    const bgIntensity = 0.07 + 0.05 * easeInOutCubic((t - 2.0) / 3.0) + 0.88 * easeOutCubic((t - 6.45) / 1.35);
    const dustReveal = easeInOutCubic((t - 5.8) / 1.2);
    const treeReveal = easeOutCubic((t - 6.5) / 1.25);
    const starReveal = easeOutBack((t - 7.05) / 0.78);
    const photoReveal = easeOutCubic((t - 7.15) / 0.82);
    const cameraZMult = THREE.MathUtils.lerp(0.92, 1.0, easeInOutCubic((t - 6.4) / 1.55));

    return {
      active: true,
      bgIntensity,
      treeReveal,
      dustReveal,
      starReveal,
      photoReveal,
      cameraZMult,
    };
  }
}
