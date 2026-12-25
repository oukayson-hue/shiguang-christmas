import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { FORMATIONS, THEMES } from './themes.js';
import { ChristmasIntro } from './ChristmasIntro.js';
import {
  createCitySkylineTexture,
  createSoftBokehTexture,
  createSnowflakeTexture,
  createRealisticPineBranchTexture,
  createPineNeedleTexture,
  createCandyCaneTexture,
  createFourPointStarTexture,
  createCircularPhotoOrbTexture,
  createSelectionRingTexture,
} from './textures.js';

export { FORMATIONS, THEMES };

const TREE_HEIGHT = 22.8;
const TREE_HALF_H = TREE_HEIGHT * 0.5;
const TREE_MAX_R = 8.8;

const SKY_VERT = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 uTopColor;
  uniform vec3 uMidColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uAuroraA;
  uniform vec3 uAuroraB;
  uniform float uTime;
  varying vec3 vWorldPos;

  void main() {
    vec3 dir = normalize(vWorldPos);
    float h = clamp(dir.y, 0.0, 1.0);

    vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.34, h));
    col = mix(col, uTopColor, smoothstep(0.28, 0.88, h));

    // Soft shimmering winter aurora curtain in upper sky
    float angle = atan(dir.x, dir.z);
    float wave1 = sin(angle * 3.0 + uTime * 0.28) * 0.08 + sin(angle * 7.0 - uTime * 0.18) * 0.04;
    float band = exp(-pow((dir.y - (0.38 + wave1)) * 7.5, 2.0));
    float curtain = 0.55 + 0.45 * sin(angle * 11.0 + uTime * 0.45 + dir.y * 8.0);
    float auroraMask = band * curtain * smoothstep(-0.2, 0.3, -dir.z + 0.55) * 0.24;
    vec3 auroraCol = mix(uAuroraA, uAuroraB, 0.5 + 0.5 * sin(angle * 2.0 + uTime * 0.2));
    col += auroraCol * auroraMask;

    gl_FragColor = vec4(col, 1.0);
  }
`;

const PARTICLE_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vAlpha;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uBrightness;

  void main() {
    vColor = aColor * uBrightness;
    float twinkle = 0.72 + 0.28 * sin(uTime * 2.4 + aPhase);
    vAlpha = twinkle;

    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float dist = max(6.0, -mvPosition.z);
    gl_PointSize = aSize * uPixelRatio * (260.0 / dist) * (0.88 + 0.22 * twinkle);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const PARTICLE_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uOpacity;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec4 tex = texture2D(uMap, gl_PointCoord);
    float a = tex.a * vAlpha * uOpacity;
    if (a < 0.02) discard;
    gl_FragColor = vec4(vColor * tex.rgb, a);
  }
`;

export class ChristmasTreeScene {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    this.isMobile =
      window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 768;

    this.formation = FORMATIONS.TREE;
    this.themeId = 'emerald';
    this.theme = THEMES.emerald;

    this.clock = new THREE.Clock();
    this.elapsed = 0;

    // Rotation & zoom state
    this.targetRotY = 0;
    this.targetRotX = 0.04;
    this.currentRotY = 0;
    this.currentRotX = 0.04;
    this.velRotY = 0;
    this.velRotX = 0;

    this.targetCameraZ = this.computeDefaultCameraZ(
      this.container.clientWidth || window.innerWidth,
      this.container.clientHeight || window.innerHeight
    );

    // Hand steering
    this.handSteering = false;
    this.handTargetRotY = 0;
    this.handTargetRotX = 0.04;

    // Hover & selection
    this.hoveredPhotoId = null;

    // Multi-touch & pointer tracking
    this.activePointers = new Map();
    this.isDragging = false;
    this.lastPinchDist = 0;
    this.pointerDownPos = { x: 0, y: 0 };
    this.lastPointerPos = { x: 0, y: 0 };
    this.lastTapTime = 0;
    this.pointerMovedDist = 0;

    this.photos = [];

    this.dummy = new THREE.Object3D();
    this.tempVec = new THREE.Vector3();
    this.tempColor = new THREE.Color();

    this.initRenderer();
    this.initScene();
    this.initLights();
    this.initPostProcessing();
    this.initCityChristmasPlaza();
    this.initTraditionalPineTree();
    this.initMainParticles();
    this.initSparkleStars();
    this.initTopperStar();
    this.initWreathBow();
    this.initDelicateOrnaments();
    this.initGroundRings();
    this.initFallingSnowflakes();
    this.bindEvents();

    this.applyTheme(this.themeId, true);

    this.intro = new ChristmasIntro(this, {
      onStart: () => this.callbacks.onIntroStart?.(this.theme),
      onProgress: (t, duration) => this.callbacks.onIntroProgress?.(t, duration, this.theme),
      onComplete: () => this.callbacks.onIntroComplete?.(),
    });

    this.rafId = null;
    this.start();
  }

  playIntro() {
    this.formation = FORMATIONS.TREE;
    this.callbacks.onFormationChange?.(FORMATIONS.TREE);
    this.targetRotY = 0;
    this.currentRotY = 0;
    this.targetRotX = 0.04;
    this.currentRotX = 0.04;
    this.traditionalTreeGroup.scale.setScalar(0.001);
    this.traditionalTreeGroup.visible = false;
    this.topperGroup.scale.setScalar(0.001);
    this.groundGroup.scale.setScalar(0.001);
    this.intro.start();
  }

  skipIntro() {
    this.intro.skip();
  }

  computeDefaultCameraZ(width, height) {
    const aspect = width / Math.max(1, height);
    if (aspect < 0.65) return 65;
    if (aspect < 0.9) return 56;
    if (aspect < 1.2) return 49;
    return 46;
  }

  computeResponsiveGroupY(width, height) {
    const aspect = width / Math.max(1, height);
    if (aspect < 0.72) return 0.55;
    if (aspect < 1.0) return 0.45;
    return 0.55;
  }

  initRenderer() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isMobile,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.isMobile ? 1.75 : 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 600);
    this.camera.position.set(0, 1.4, this.targetCameraZ);
    this.camera.lookAt(0, 0.4, 0);
  }

  initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(this.theme.skyTop);
    this.scene.fog = new THREE.FogExp2(this.theme.fogColor, 0.0058);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    roomEnv.dispose();
    pmrem.dispose();

    this.mainGroup = new THREE.Group();
    this.mainGroup.position.y = this.computeResponsiveGroupY(
      this.container.clientWidth || window.innerWidth,
      this.container.clientHeight || window.innerHeight
    );
    this.scene.add(this.mainGroup);

    this.photoGroup = new THREE.Group();
    this.mainGroup.add(this.photoGroup);

    this.bokehTex = createSoftBokehTexture();
    this.snowTex = createSnowflakeTexture();
    this.pineBranchTex = createRealisticPineBranchTexture();
    this.pineTex = createPineNeedleTexture();
    this.candyTex = createCandyCaneTexture();
    this.star4Tex = createFourPointStarTexture();
    this.selectRingTex = createSelectionRingTexture();
  }

  initLights() {
    // Cool moonlit winter hemisphere light + warm holiday lights around the tree
    this.hemiLight = new THREE.HemisphereLight(0x9dc6f5, 0x263850, 0.92);
    this.scene.add(this.hemiLight);

    const moonDir = new THREE.DirectionalLight(0xcbe2ff, 1.15);
    moonDir.position.set(-28, 38, 22);
    this.scene.add(moonDir);

    const warmFrontSpot = new THREE.SpotLight(0xffe0a3, 380, 130, Math.PI / 3, 0.72, 1.4);
    warmFrontSpot.position.set(18, 26, 36);
    this.scene.add(warmFrontSpot);

    // Warm golden glow radiating from inside/around the tree onto the snow
    this.coreLight = new THREE.PointLight(0xffcf6b, 28, 34, 1.35);
    this.coreLight.position.set(0, 1.5, 4.0);
    this.mainGroup.add(this.coreLight);

    this.baseWarmLight = new THREE.PointLight(0xffbe55, 22, 26, 1.4);
    this.baseWarmLight.position.set(0, -TREE_HALF_H + 1.5, 4.5);
    this.mainGroup.add(this.baseWarmLight);
  }

  initPostProcessing() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      this.isMobile ? 0.38 : 0.48,
      0.46,
      0.66
    );
    this.composer.addPass(this.bloomPass);
  }

  /**
   * Loads crisp, photorealistic City Christmas Night Plaza photography as the scene backdrop
   * with automatic cover-fit aspect scaling (zero stretching, zero abstract low-poly blur!).
   */
  initCityChristmasPlaza() {
    this.bgLoader = new THREE.TextureLoader();
    this.bgTextures = {};
    this.activeBgTexture = null;

    // Load active default backdrop FIRST at top bandwidth priority for instant mobile display
    this.loadThemeBackground(this.themeId, () => {
      // Gently warm-cache remaining 3 backdrops afterwards
      for (const id of Object.keys(THEMES)) {
        if (id !== this.themeId) this.loadThemeBackground(id);
      }
    });
  }

  loadThemeBackground(id, onLoaded) {
    const theme = THEMES[id];
    if (!theme?.bgImage || this.bgTextures[id]) {
      onLoaded?.();
      return;
    }
    this.bgLoader.load(theme.bgImage, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      this.bgTextures[id] = tex;
      if (this.themeId === id) {
        this.setSceneBackgroundTexture(tex);
      }
      onLoaded?.();
    });
  }

  setSceneBackgroundTexture(tex) {
    if (!tex || !tex.image) return;
    this.activeBgTexture = tex;
    this.updateBackgroundCoverFit();
    this.scene.background = tex;
  }

  /**
   * Applies CSS `background-size: cover` math to `scene.background` texture so the photorealistic
   * city plaza never distorts on either widescreen desktop or tall mobile portrait screens.
   */
  updateBackgroundCoverFit() {
    const tex = this.activeBgTexture;
    if (!tex || !tex.image) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    const screenAspect = width / Math.max(1, height);
    const imgAspect = tex.image.width / Math.max(1, tex.image.height);

    if (screenAspect > imgAspect) {
      const scaleY = imgAspect / screenAspect;
      tex.repeat.set(1, scaleY);
      tex.offset.set(0, (1 - scaleY) * 0.5);
    } else {
      const scaleX = screenAspect / imgAspect;
      tex.repeat.set(scaleX, 1);
      tex.offset.set((1 - scaleX) * 0.5, 0);
    }
    tex.needsUpdate = true;
  }

  /**
   * Builds the lush, traditional sculpted 3D Christmas Tree body & classic hanging ornaments:
   * - Tapered cedar trunk
   * - 7 overlapping scalloped pine-bough tiers with snow-frosted pine needle texture
   * - 380 instanced 3D pine-leaf frond sprigs radiating from the boughs
   * - Traditional hanging ornaments: curved candy canes, golden bells, red velvet bows, base gift boxes
   */
  initTraditionalPineTree() {
    this.traditionalTreeGroup = new THREE.Group();
    this.mainGroup.add(this.traditionalTreeGroup);

    // 1. Deep Velvet Burgundy Ruffled Tree Skirt at the base (matches the luxury hotel reference photos!)
    this.skirtMat = new THREE.MeshStandardMaterial({
      color: this.theme.skirtColor || 0x5c0a14,
      roughness: 0.84,
      metalness: 0.08,
    });
    const skirtGeo = new THREE.CylinderGeometry(3.2, 6.2, 2.35, 48, 4, true);
    const sPos = skirtGeo.attributes.position;
    for (let i = 0; i < sPos.count; i++) {
      const x = sPos.getX(i);
      const y = sPos.getY(i);
      const z = sPos.getZ(i);
      const a = Math.atan2(z, x);
      const bottomFrac = (1.175 - y) / 2.35;
      const ruffle = 1.0 + 0.11 * bottomFrac * Math.sin(a * 14);
      sPos.setXYZ(i, x * ruffle, y, z * ruffle);
    }
    skirtGeo.computeVertexNormals();
    const skirtMesh = new THREE.Mesh(skirtGeo, this.skirtMat);
    skirtMesh.position.y = -TREE_HALF_H + 0.4;
    this.traditionalTreeGroup.add(skirtMesh);

    // 2. Deep Shadow Inner Core Cone (hidden inside the dense branches so no light leaks through trunk!)
    this.pineTierMatDark = new THREE.MeshStandardMaterial({
      color: this.theme.foliageBase,
      map: this.pineTex,
      roughness: 0.94,
      metalness: 0.02,
    });
    const innerCoreGeo = new THREE.ConeGeometry(TREE_MAX_R * 0.62, TREE_HEIGHT * 0.9, 18, 1);
    const innerCore = new THREE.Mesh(innerCoreGeo, this.pineTierMatDark);
    innerCore.position.y = 0.2;
    this.traditionalTreeGroup.add(innerCore);

    // 3. Ultra-Realistic 3D Volumetric Feathery Pine Branch Boughs (NO smooth polygonal cones!)
    // Build an arched, slightly folded 3D pine bough geometry (two gently bent crossed cards per bough)
    // so every branch has lush 3D pine-needle feathers from every angle!
    const buildArchedBranchCard = (tiltRoll = 0) => {
      const geo = new THREE.PlaneGeometry(2.6, 3.1, 4, 5);
      // Shift pivot to stem base (y = 0 -> extends outward along +Z with natural downward spruce arch)
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const px = p.getX(i);
        const py = p.getY(i); // -1.55 (stem) to +1.55 (tip)
        const along = (py + 1.55) / 3.1; // 0 at trunk -> 1 at outer needle tip
        // Natural V-trough cross-section + graceful downward gravity droop near tips
        const vFold = Math.abs(px) * 0.16;
        const droopY = -along * along * 0.72 + vFold;
        const outZ = along * 3.1;
        p.setXYZ(i, px, droopY, outZ);
      }
      if (tiltRoll !== 0) {
        geo.rotateZ(tiltRoll);
      }
      geo.computeVertexNormals();
      return geo;
    };

    const cardA = buildArchedBranchCard(0.18);
    const cardB = buildArchedBranchCard(-0.22);
    // Merge the two slightly crossed arched cards into one lush 3D bough mesh
    const mergedBoughGeo = new THREE.BufferGeometry();
    const posA = cardA.attributes.position.array;
    const posB = cardB.attributes.position.array;
    const uvA = cardA.attributes.uv.array;
    const uvB = cardB.attributes.uv.array;
    const normA = cardA.attributes.normal.array;
    const normB = cardB.attributes.normal.array;
    const idxA = cardA.index.array;
    const idxB = cardB.index.array;

    const mergedPos = new Float32Array(posA.length + posB.length);
    mergedPos.set(posA, 0);
    mergedPos.set(posB, posA.length);
    const mergedUv = new Float32Array(uvA.length + uvB.length);
    mergedUv.set(uvA, 0);
    mergedUv.set(uvB, uvA.length);
    const mergedNorm = new Float32Array(normA.length + normB.length);
    mergedNorm.set(normA, 0);
    mergedNorm.set(normB, normA.length);
    const vertOffset = posA.length / 3;
    const mergedIdx = new Uint16Array(idxA.length + idxB.length);
    mergedIdx.set(idxA, 0);
    for (let i = 0; i < idxB.length; i++) {
      mergedIdx[idxA.length + i] = idxB[i] + vertOffset;
    }

    mergedBoughGeo.setAttribute('position', new THREE.BufferAttribute(mergedPos, 3));
    mergedBoughGeo.setAttribute('uv', new THREE.BufferAttribute(mergedUv, 2));
    mergedBoughGeo.setAttribute('normal', new THREE.BufferAttribute(mergedNorm, 3));
    mergedBoughGeo.setIndex(new THREE.BufferAttribute(mergedIdx, 1));
    cardA.dispose();
    cardB.dispose();

    this.pineTierMatMid = new THREE.MeshStandardMaterial({
      color: this.theme.foliageMid,
      map: this.pineBranchTex,
      alphaTest: 0.34,
      roughness: 0.84,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    this.sprigMat = new THREE.MeshStandardMaterial({
      color: this.theme.foliageTip,
      map: this.pineBranchTex,
      alphaTest: 0.34,
      roughness: 0.78,
      metalness: 0.06,
      side: THREE.DoubleSide,
    });

    // Place 1,280 (desktop) / 760 (mobile) overlapping feathery spruce boughs in botanical whorls
    const totalBoughs = this.isMobile ? 760 : 1280;
    const darkCount = Math.floor(totalBoughs * 0.55);
    const lightCount = totalBoughs - darkCount;

    const boughMeshDark = new THREE.InstancedMesh(mergedBoughGeo, this.pineTierMatMid, darkCount);
    const boughMeshLight = new THREE.InstancedMesh(mergedBoughGeo, this.sprigMat, lightCount);

    let dIdx = 0;
    let lIdx = 0;

    for (let i = 0; i < totalBoughs; i++) {
      const isOuterTip = i % 9 >= 5;
      // Richer density near fuller lower/middle skirt, graceful slender spire at top
      const u = Math.pow(i / totalBoughs, 0.78);
      const y = -TREE_HALF_H + 1.05 + u * (TREE_HEIGHT - 1.35) + (Math.random() - 0.5) * 0.45;
      // Overall tree radius envelope with gentle natural tier undulation
      const tierWave = 1.0 + 0.07 * Math.sin(u * Math.PI * 16);
      const maxR = Math.max(0.18, TREE_MAX_R * Math.pow(1 - u, 0.94) * tierWave);

      // Anchor each bough slightly inside the envelope so its 3.1-unit feathery tip fans outward
      const anchorR = maxR * (isOuterTip ? 0.56 + Math.random() * 0.16 : 0.34 + Math.random() * 0.24);
      const angle = i * 2.3999632297 + (Math.random() - 0.5) * 0.22;

      this.dummy.position.set(Math.cos(angle) * anchorR, y, Math.sin(angle) * anchorR);

      // Natural Norway Spruce botanical pitch: lower boughs droop gently down, upper crown angles slightly up
      const pitch = THREE.MathUtils.lerp(0.28, -0.32, u) + (Math.random() - 0.5) * 0.18;
      const roll = (Math.random() - 0.5) * 0.42;
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.rotateY(Math.atan2(Math.cos(angle), Math.sin(angle)));
      this.dummy.rotateX(pitch);
      this.dummy.rotateZ(roll);

      // Scale branch length smoothly from wide bottom boughs (~1.6x) to delicate crown shoots (~0.36x)
      const lenScale = THREE.MathUtils.lerp(1.62, 0.34, Math.pow(u, 0.85)) * (0.86 + Math.random() * 0.32);
      const widthScale = lenScale * (0.92 + Math.random() * 0.22);
      this.dummy.scale.set(widthScale, lenScale * 0.95, lenScale);
      this.dummy.updateMatrix();

      if (isOuterTip && lIdx < lightCount) {
        boughMeshLight.setMatrixAt(lIdx++, this.dummy.matrix);
      } else if (dIdx < darkCount) {
        boughMeshDark.setMatrixAt(dIdx++, this.dummy.matrix);
      } else if (lIdx < lightCount) {
        boughMeshLight.setMatrixAt(lIdx++, this.dummy.matrix);
      }
    }

    boughMeshDark.count = dIdx;
    boughMeshLight.count = lIdx;
    boughMeshDark.instanceMatrix.needsUpdate = true;
    boughMeshLight.instanceMatrix.needsUpdate = true;
    this.traditionalTreeGroup.add(boughMeshDark, boughMeshLight);

    // 3b. Natural Pine Cones tucked among the spruce boughs (28 realistic warm brown pinecones)
    const pineConeMat = new THREE.MeshStandardMaterial({
      color: 0x6b4426,
      roughness: 0.88,
      metalness: 0.08,
    });
    const pineConeGeo = new THREE.DodecahedronGeometry(0.24, 0);
    pineConeGeo.scale(0.85, 1.45, 0.85);
    const pineConeMesh = new THREE.InstancedMesh(pineConeGeo, pineConeMat, 28);
    for (let i = 0; i < 28; i++) {
      const u = 0.08 + (i / 28) * 0.74;
      const y = -TREE_HALF_H + 1.3 + u * (TREE_HEIGHT - 2.0);
      const r = TREE_MAX_R * Math.pow(1 - u, 0.94) * 0.92;
      const a = i * 2.3999632 + 0.85;
      this.dummy.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      this.dummy.rotation.set(0.25, -a, (i % 2 === 0 ? 1 : -1) * 0.22);
      this.dummy.scale.setScalar(0.95 + Math.random() * 0.35);
      this.dummy.updateMatrix();
      pineConeMesh.setMatrixAt(i, this.dummy.matrix);
    }
    pineConeMesh.instanceMatrix.needsUpdate = true;
    this.traditionalTreeGroup.add(pineConeMesh);

    // 4. Traditional Hanging Ornaments on the Pine Boughs!
    // 4a) Red-and-White Striped Candy Canes (24)
    const caneCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.58, 0),
      new THREE.Vector3(0, 0.25, 0),
      new THREE.Vector3(0.12, 0.48, 0),
      new THREE.Vector3(0.32, 0.46, 0),
      new THREE.Vector3(0.38, 0.24, 0),
    ]);
    const caneGeo = new THREE.TubeGeometry(caneCurve, 16, 0.085, 8, false);
    const caneMat = new THREE.MeshStandardMaterial({
      map: this.candyTex,
      roughness: 0.26,
      metalness: 0.1,
    });
    const caneMesh = new THREE.InstancedMesh(caneGeo, caneMat, 24);
    for (let i = 0; i < 24; i++) {
      const u = 0.1 + (i / 24) * 0.72;
      const y = -TREE_HALF_H + 1.1 + u * (TREE_HEIGHT - 1.8);
      const r = TREE_MAX_R * Math.pow(1 - u, 0.94) + 0.18;
      const a = i * 2.3999632 + 1.1;
      this.dummy.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      this.dummy.rotation.set(0.15, -a + Math.PI / 2, (i % 2 === 0 ? 1 : -1) * 0.24);
      this.dummy.scale.setScalar(0.95);
      this.dummy.updateMatrix();
      caneMesh.setMatrixAt(i, this.dummy.matrix);
    }
    caneMesh.instanceMatrix.needsUpdate = true;
    this.traditionalTreeGroup.add(caneMesh);

    // 4b) Miniature Metallic Golden Christmas Bells (22)
    this.bellMat = new THREE.MeshStandardMaterial({
      color: 0xf6cf65,
      metalness: 0.92,
      roughness: 0.16,
      emissive: 0x4f3607,
      emissiveIntensity: 0.26,
    });
    const bellGeo = new THREE.ConeGeometry(0.34, 0.56, 12, 1, false);
    const bellMesh = new THREE.InstancedMesh(bellGeo, this.bellMat, 22);
    for (let i = 0; i < 22; i++) {
      const u = 0.14 + (i / 22) * 0.72;
      const y = -TREE_HALF_H + 1.2 + u * (TREE_HEIGHT - 1.9);
      const r = TREE_MAX_R * Math.pow(1 - u, 0.94) + 0.22;
      const a = i * 2.3999632 + 2.35;
      this.dummy.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      this.dummy.rotation.set(0.22, -a, (i % 2 === 0 ? 1 : -1) * 0.18);
      this.dummy.scale.setScalar(0.95);
      this.dummy.updateMatrix();
      bellMesh.setMatrixAt(i, this.dummy.matrix);
    }
    bellMesh.instanceMatrix.needsUpdate = true;
    this.traditionalTreeGroup.add(bellMesh);

    // 4c) Miniature Festive Ribbon Bows pinned to branches (18)
    this.miniBowMat = new THREE.MeshPhysicalMaterial({
      color: this.theme.bowColor,
      roughness: 0.3,
      metalness: 0.15,
      clearcoat: 0.6,
      emissive: 0x3b040c,
      emissiveIntensity: 0.3,
    });
    const miniBowLoopGeo = new THREE.TorusGeometry(0.24, 0.075, 8, 16);
    for (let i = 0; i < 18; i++) {
      const u = 0.12 + (i / 18) * 0.72;
      const y = -TREE_HALF_H + 1.2 + u * (TREE_HEIGHT - 1.8);
      const r = TREE_MAX_R * Math.pow(1 - u, 0.94) + 0.25;
      const a = i * 2.3999632 + 3.6;

      const bow = new THREE.Group();
      const l = new THREE.Mesh(miniBowLoopGeo, this.miniBowMat);
      l.position.x = -0.22;
      l.scale.set(1.1, 0.75, 0.6);
      const rLoop = new THREE.Mesh(miniBowLoopGeo, this.miniBowMat);
      rLoop.position.x = 0.22;
      rLoop.scale.set(1.1, 0.75, 0.6);
      bow.add(l, rLoop);
      bow.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      bow.lookAt(Math.cos(a) * (r + 6), y, Math.sin(a) * (r + 6));
      this.traditionalTreeGroup.add(bow);
    }

    // 4d) Spiral Golden Tinsel Garland Tube hugging the pine tiers
    const garlandPts = [];
    const garlandSegs = 140;
    for (let i = 0; i <= garlandSegs; i++) {
      const u = i / garlandSegs;
      const y = -TREE_HALF_H + 1.2 + u * (TREE_HEIGHT - 2.0);
      const r = Math.max(0.4, TREE_MAX_R * Math.pow(1 - u, 0.94)) + 0.34;
      const a = u * Math.PI * 10.5;
      const drape = -0.26 * Math.abs(Math.sin(a * 3.0));
      garlandPts.push(new THREE.Vector3(Math.cos(a) * r, y + drape, Math.sin(a) * r));
    }
    const garlandCurve = new THREE.CatmullRomCurve3(garlandPts);
    const garlandGeo = new THREE.TubeGeometry(garlandCurve, 180, 0.08, 6, false);
    this.garlandMat = new THREE.MeshStandardMaterial({
      color: this.theme.ribbonColor,
      emissive: this.theme.ribbonColor,
      emissiveIntensity: 0.85,
      metalness: 0.85,
      roughness: 0.2,
    });
    this.traditionalTreeGroup.add(new THREE.Mesh(garlandGeo, this.garlandMat));

    // 4e) Wrapped Gift Boxes resting in the snow under the pine boughs
    this.giftPrimaryMat = new THREE.MeshPhysicalMaterial({
      color: this.theme.baublePrimary,
      roughness: 0.26,
      metalness: 0.22,
      clearcoat: 0.6,
    });
    this.giftSecondaryMat = new THREE.MeshStandardMaterial({
      color: this.theme.baubleSecondary,
      roughness: 0.2,
      metalness: 0.82,
    });

    const giftSpecs = [
      { x: 3.6, z: 3.4, w: 1.55, h: 1.25, d: 1.55, rot: 0.35, primary: true },
      { x: -3.8, z: 2.9, w: 1.35, h: 1.55, d: 1.35, rot: -0.42, primary: false },
      { x: 1.7, z: 4.8, w: 1.15, h: 0.95, d: 1.15, rot: 0.85, primary: false },
      { x: -1.8, z: 4.5, w: 1.3, h: 1.05, d: 1.3, rot: -0.2, primary: true },
      { x: 4.7, z: -1.8, w: 1.4, h: 1.2, d: 1.4, rot: 0.6, primary: false },
      { x: -4.5, z: -2.1, w: 1.45, h: 1.15, d: 1.45, rot: -0.75, primary: true },
      { x: 0.2, z: -4.6, w: 1.35, h: 1.35, d: 1.35, rot: 0.15, primary: false },
    ];

    for (const g of giftSpecs) {
      const boxWrap = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(g.w, g.h, g.d),
        g.primary ? this.giftPrimaryMat : this.giftSecondaryMat
      );
      const ribMat = g.primary ? this.giftSecondaryMat : this.giftPrimaryMat;
      const rib1 = new THREE.Mesh(new THREE.BoxGeometry(g.w + 0.06, g.h + 0.05, 0.18), ribMat);
      const rib2 = new THREE.Mesh(new THREE.BoxGeometry(0.18, g.h + 0.05, g.d + 0.06), ribMat);
      boxWrap.add(body, rib1, rib2);
      boxWrap.position.set(g.x, -TREE_HALF_H - 0.8 + g.h * 0.5, g.z);
      boxWrap.rotation.y = g.rot;
      this.traditionalTreeGroup.add(boxWrap);
    }
  }

  sampleTreeParticle(index, count, role) {
    if (role === 'ribbon') {
      const strand = index % 2;
      const u = ((index / count) + Math.random() * 0.004) % 1;
      const yBase = -TREE_HALF_H + 1.1 + u * (TREE_HEIGHT - 1.8);
      const envelopeR = Math.max(0.35, TREE_MAX_R * Math.pow(1 - u, 0.94));
      const angle = u * Math.PI * 10.5 + strand * Math.PI;
      const drape = -0.28 * Math.abs(Math.sin(angle * 3.0));
      const r = envelopeR + 0.45 + (Math.random() - 0.5) * 0.24;
      return [Math.cos(angle) * r, yBase + drape + (Math.random() - 0.5) * 0.28, Math.sin(angle) * r];
    }

    const u = Math.pow(Math.random(), 0.76);
    const y = -TREE_HALF_H + 1.0 + u * (TREE_HEIGHT - 1.4);
    const maxR = Math.max(0.28, TREE_MAX_R * Math.pow(1 - u, 0.94));
    const a = Math.random() * Math.PI * 2;
    const r = maxR * (0.76 + Math.random() * 0.34);
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  }

  generateFormationCoords(index, count, role) {
    const [tx, ty, tz] = this.sampleTreeParticle(index, count, role);

    // CLOUD (Sprawling winter starlight galaxy)
    const arm = index % 3;
    const armDist = 5.5 + Math.pow(Math.random(), 0.65) * 23.0;
    const armAngle = armDist * 0.25 + arm * ((Math.PI * 2) / 3) + (Math.random() - 0.5) * 1.5;
    const spreadY = (Math.random() - 0.5) * (17.5 * (1 - armDist / 36) + 6.0);
    const cx = Math.cos(armAngle) * armDist;
    const cy = spreadY;
    const cz = Math.sin(armAngle) * armDist * 0.85;

    // WREATH
    const wTheta = Math.random() * Math.PI * 2;
    const wPhi = Math.random() * Math.PI * 2;
    const majorR = 8.4 + Math.sin(wTheta * 8) * 0.35;
    const minorR = role === 'ribbon' ? 2.35 : Math.pow(Math.random(), 0.55) * 2.25;
    const wx = (majorR + Math.cos(wPhi) * minorR) * Math.cos(wTheta);
    const wy = (majorR + Math.cos(wPhi) * minorR) * Math.sin(wTheta) + 1.2;
    const wz = Math.sin(wPhi) * minorR * 0.9;

    // HEART
    const ht = Math.random() * Math.PI * 2;
    const hxRaw = 16 * Math.pow(Math.sin(ht), 3);
    const hyRaw =
      13 * Math.cos(ht) - 5 * Math.cos(2 * ht) - 2 * Math.cos(3 * ht) - Math.cos(4 * ht);
    const shellBias = role === 'ribbon' ? 0.96 + Math.random() * 0.08 : 0.42 + Math.pow(Math.random(), 0.35) * 0.62;
    const heartScale = 0.66 * shellBias;
    const hx = hxRaw * heartScale + (Math.random() - 0.5) * 0.45;
    const hy = hyRaw * heartScale + 1.9 + (Math.random() - 0.5) * 0.45;
    const hz = (Math.random() - 0.5) * (3.6 * (1 - Math.abs(shellBias - 0.72)));

    return {
      TREE: [tx, ty, tz],
      CLOUD: [cx, cy, cz],
      WREATH: [wx, wy, wz],
      HEART: [hx, hy, hz],
    };
  }

  initMainParticles() {
    const count = this.isMobile ? 4200 : 6400;
    const geo = new THREE.BufferGeometry();

    const curPos = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const roles = new Array(count);

    const targets = {
      [FORMATIONS.TREE]: new Float32Array(count * 3),
      [FORMATIONS.CLOUD]: new Float32Array(count * 3),
      [FORMATIONS.WREATH]: new Float32Array(count * 3),
      [FORMATIONS.HEART]: new Float32Array(count * 3),
    };

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const r = Math.random();
      const role = r < 0.52 ? 'foliage' : r < 0.76 ? 'ribbon' : r < 0.9 ? 'gold' : 'highlight';
      roles[i] = role;

      const coords = this.generateFormationCoords(i, count, role);
      for (const f of Object.keys(targets)) {
        targets[f][i3] = coords[f][0];
        targets[f][i3 + 1] = coords[f][1];
        targets[f][i3 + 2] = coords[f][2];
      }

      curPos[i3] = coords.TREE[0];
      curPos[i3 + 1] = coords.TREE[1];
      curPos[i3 + 2] = coords.TREE[2];

      sizes[i] =
        role === 'ribbon'
          ? 0.2 + Math.random() * 0.18
          : role === 'highlight'
            ? 0.24 + Math.random() * 0.2
            : 0.16 + Math.random() * 0.18;
      phases[i] = Math.random() * Math.PI * 2;
    }

    geo.setAttribute('position', new THREE.BufferAttribute(curPos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: this.bokehTex },
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
        uBrightness: { value: 1.15 },
        uOpacity: { value: 0.88 },
      },
      vertexShader: PARTICLE_VERT,
      fragmentShader: PARTICLE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.mainPoints = new THREE.Points(geo, mat);
    this.mainGroup.add(this.mainPoints);

    this.mainParticles = {
      count,
      geo,
      mat,
      curPos,
      colors,
      targetColors: new Float32Array(count * 3),
      roles,
      targets,
      phases,
    };
  }

  initSparkleStars() {
    const count = this.isMobile ? 550 : 880;
    const geo = new THREE.BufferGeometry();

    const curPos = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);

    const targets = {
      [FORMATIONS.TREE]: new Float32Array(count * 3),
      [FORMATIONS.CLOUD]: new Float32Array(count * 3),
      [FORMATIONS.WREATH]: new Float32Array(count * 3),
      [FORMATIONS.HEART]: new Float32Array(count * 3),
    };

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const coords = this.generateFormationCoords(i, count, i % 2 === 0 ? 'ribbon' : 'highlight');
      for (const f of Object.keys(targets)) {
        targets[f][i3] = coords[f][0] * 1.03;
        targets[f][i3 + 1] = coords[f][1];
        targets[f][i3 + 2] = coords[f][2] * 1.03;
      }

      curPos[i3] = targets.TREE[i3];
      curPos[i3 + 1] = targets.TREE[i3 + 1];
      curPos[i3 + 2] = targets.TREE[i3 + 2];

      sizes[i] = 0.34 + Math.random() * 0.4;
      phases[i] = Math.random() * Math.PI * 2;
    }

    geo.setAttribute('position', new THREE.BufferAttribute(curPos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: this.star4Tex },
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
        uBrightness: { value: 1.3 },
        uOpacity: { value: 0.9 },
      },
      vertexShader: PARTICLE_VERT,
      fragmentShader: PARTICLE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.sparklePoints = new THREE.Points(geo, mat);
    this.mainGroup.add(this.sparklePoints);

    this.sparkleData = {
      count,
      geo,
      mat,
      curPos,
      colors,
      targetColors: new Float32Array(count * 3),
      targets,
      phases,
    };
  }

  initTopperStar() {
    // Full 3D Multi-Axis Golden Bethlehem Starburst Crown (sculpted in all 3 dimensions so it
    // looks rich and crystalline from every 360-degree angle, never thin/edge-on!)
    this.topperGroup = new THREE.Group();
    this.topperGroup.position.set(0, TREE_HALF_H + 0.55, 0);

    this.topperMat = new THREE.MeshStandardMaterial({
      color: this.theme.starColor,
      emissive: this.theme.starEmissive,
      emissiveIntensity: 1.15,
      metalness: 0.9,
      roughness: 0.14,
    });

    this.topperCrown = new THREE.Group();

    const buildSnowflakePlane = (rotY) => {
      const planeGrp = new THREE.Group();
      planeGrp.rotation.y = rotY;
      const rayGeo = new THREE.OctahedronGeometry(0.22, 0);
      const tipPearlGeo = new THREE.SphereGeometry(0.1, 10, 10);

      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const arm = new THREE.Group();
        arm.rotation.z = a;

        const petal = new THREE.Mesh(rayGeo, this.topperMat);
        petal.scale.set(0.42, 2.35, 0.42);
        petal.position.y = 0.58;

        const tip = new THREE.Mesh(tipPearlGeo, this.topperMat);
        tip.position.y = 1.15;

        arm.add(petal, tip);
        planeGrp.add(arm);
      }
      return planeGrp;
    };

    // Three intersecting crystalline star planes (0°, 60°, 120°) = full 3D jeweled star ornament!
    this.topperCrown.add(buildSnowflakePlane(0));
    this.topperCrown.add(buildSnowflakePlane(Math.PI / 3));
    this.topperCrown.add(buildSnowflakePlane((Math.PI * 2) / 3));

    const centerGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 1), this.topperMat);
    this.topperCrown.add(centerGem);

    // Two delicate crossed golden filigree halo rings
    const ringGeo = new THREE.TorusGeometry(1.36, 0.04, 10, 48);
    const ring1 = new THREE.Mesh(ringGeo, this.topperMat);
    const ring2 = new THREE.Mesh(ringGeo, this.topperMat);
    ring2.rotation.y = Math.PI / 2;
    this.topperCrown.add(ring1, ring2);

    this.topperMesh = this.topperCrown;
    this.topperGroup.add(this.topperCrown);

    // Subtle soft circular glow behind the 3D crystal crown
    const softAuraMat = new THREE.SpriteMaterial({
      map: this.bokehTex,
      color: this.theme.starEmissive,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.topperHalo = new THREE.Sprite(softAuraMat);
    this.topperHalo.scale.set(3.8, 3.8, 1);
    this.topperGroup.add(this.topperHalo);
    this.topperSoftAura = this.topperHalo;

    this.topperLight = new THREE.PointLight(this.theme.starEmissive, 18, 18, 1.5);
    this.topperGroup.add(this.topperLight);

    this.mainGroup.add(this.topperGroup);
  }

  initWreathBow() {
    this.wreathBowGroup = new THREE.Group();
    this.wreathBowGroup.position.set(0, 9.8, 1.35);
    this.wreathBowGroup.scale.setScalar(0.001);

    this.bowMat = new THREE.MeshPhysicalMaterial({
      color: this.theme.bowColor,
      roughness: 0.28,
      metalness: 0.18,
      clearcoat: 0.65,
      emissive: 0x3b040c,
      emissiveIntensity: 0.35,
    });

    const loopGeo = new THREE.TorusGeometry(1.1, 0.34, 14, 28);
    const leftLoop = new THREE.Mesh(loopGeo, this.bowMat);
    leftLoop.position.set(-1.15, 0.25, 0);
    leftLoop.scale.set(1.15, 0.75, 0.65);
    leftLoop.rotation.z = 0.28;

    const rightLoop = new THREE.Mesh(loopGeo, this.bowMat);
    rightLoop.position.set(1.15, 0.25, 0);
    rightLoop.scale.set(1.15, 0.75, 0.65);
    rightLoop.rotation.z = -0.28;

    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.54, 16, 16), this.bowMat);
    knot.scale.set(1.1, 0.9, 0.8);

    const tailGeo = new THREE.BoxGeometry(0.52, 2.3, 0.12);
    const leftTail = new THREE.Mesh(tailGeo, this.bowMat);
    leftTail.position.set(-0.68, -1.25, -0.08);
    leftTail.rotation.z = -0.24;

    const rightTail = new THREE.Mesh(tailGeo, this.bowMat);
    rightTail.position.set(0.68, -1.25, -0.08);
    rightTail.rotation.z = 0.24;

    this.wreathBowGroup.add(leftLoop, rightLoop, knot, leftTail, rightTail);
    this.mainGroup.add(this.wreathBowGroup);
  }

  initDelicateOrnaments() {
    // Dense warm champagne-white micro fairy lights nestled across every pine branch (iconic hotel tree look!)
    const bulbGeo = new THREE.SphereGeometry(0.11, 8, 8);
    const sphereGeo = new THREE.SphereGeometry(0.36, 16, 16);

    this.baublePrimaryMat = new THREE.MeshPhysicalMaterial({
      color: this.theme.baublePrimary,
      metalness: 0.42,
      roughness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      emissive: 0x3b040c,
      emissiveIntensity: 0.28,
    });
    this.baubleSecondaryMat = new THREE.MeshStandardMaterial({
      color: this.theme.baubleSecondary,
      metalness: 0.92,
      roughness: 0.16,
      emissive: 0x443008,
      emissiveIntensity: 0.24,
    });
    this.baubleSilverMat = new THREE.MeshStandardMaterial({
      color: this.theme.baubleSilver || 0xdfd8cc,
      metalness: 0.88,
      roughness: 0.2,
      emissive: 0x26221c,
      emissiveIntensity: 0.18,
    });
    this.fairyBulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff8e6,
      emissive: 0xffe4a8,
      emissiveIntensity: 2.6,
      roughness: 0.08,
      metalness: 0.05,
    });

    this.ornamentGroups = [];
    const specs = [
      { geo: sphereGeo, mat: this.baublePrimaryMat, count: 78, minS: 0.68, maxS: 1.32, twinkle: false },
      { geo: sphereGeo, mat: this.baubleSecondaryMat, count: 68, minS: 0.62, maxS: 1.24, twinkle: false },
      { geo: sphereGeo, mat: this.baubleSilverMat, count: 52, minS: 0.56, maxS: 1.15, twinkle: false },
      { geo: bulbGeo, mat: this.fairyBulbMat, count: 420, minS: 0.65, maxS: 1.3, twinkle: true },
    ];

    for (const spec of specs) {
      const mesh = new THREE.InstancedMesh(spec.geo, spec.mat, spec.count);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

      const items = [];
      for (let i = 0; i < spec.count; i++) {
        // Place tree ornaments neatly on the exterior of the traditional pine tiers
        const u = 0.08 + (i / spec.count) * 0.8;
        const y = -TREE_HALF_H + 1.1 + u * (TREE_HEIGHT - 1.9);
        const r = Math.max(0.45, TREE_MAX_R * Math.pow(1 - u, 0.94)) + 0.16;
        const a = i * 2.3999632 + spec.count * 0.23;

        const coords = this.generateFormationCoords(i, spec.count, 'highlight');
        const treePos = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
        items.push({
          targets: {
            [FORMATIONS.TREE]: treePos,
            [FORMATIONS.CLOUD]: new THREE.Vector3(...coords.CLOUD),
            [FORMATIONS.WREATH]: new THREE.Vector3(...coords.WREATH),
            [FORMATIONS.HEART]: new THREE.Vector3(...coords.HEART),
          },
          curPos: treePos.clone(),
          scale: spec.minS + Math.random() * (spec.maxS - spec.minS),
          phase: Math.random() * Math.PI * 2,
          twinkle: spec.twinkle,
        });
      }

      this.mainGroup.add(mesh);
      this.ornamentGroups.push({ mesh, items });
    }
  }

  initGroundRings() {
    this.groundGroup = new THREE.Group();
    this.groundGroup.position.y = -TREE_HALF_H - 0.72;

    const createRing = (radius, opacity) => {
      const segs = 128;
      const pts = [];
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({
        color: this.theme.groundRingColor,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
      });
      return new THREE.LineLoop(geo, mat);
    };

    this.ringInner = createRing(9.8, 0.42);
    this.ringOuter = createRing(12.6, 0.2);
    this.groundGroup.add(this.ringInner, this.ringOuter);

    const reflGeo = new THREE.PlaneGeometry(26, 26);
    this.reflMat = new THREE.MeshBasicMaterial({
      map: this.bokehTex,
      color: this.theme.groundRingColor,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const reflMesh = new THREE.Mesh(reflGeo, this.reflMat);
    reflMesh.rotation.x = -Math.PI / 2;
    reflMesh.position.y = 0.02;
    this.groundGroup.add(reflMesh);

    this.mainGroup.add(this.groundGroup);
  }

  initFallingSnowflakes() {
    const count = this.isMobile ? 550 : 920;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    this.snowSpeeds = new Float32Array(count);
    this.snowPhases = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      pos[i3] = (Math.random() - 0.5) * 105;
      pos[i3 + 1] = (Math.random() - 0.5) * 76;
      pos[i3 + 2] = (Math.random() - 0.5) * 90 - 6;

      this.snowSpeeds[i] = 0.75 + Math.random() * 1.45;
      this.snowPhases[i] = Math.random() * Math.PI * 2;

      const b = 0.72 + Math.random() * 0.28;
      col[i3] = b;
      col[i3 + 1] = b * 0.98;
      col[i3 + 2] = 1.0;
    }

    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));

    const mat = new THREE.PointsMaterial({
      size: 0.65,
      map: this.snowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.snowPoints = new THREE.Points(geo, mat);
    this.scene.add(this.snowPoints);
  }

  applyTheme(themeId, immediate = false) {
    const theme = THEMES[themeId];
    if (!theme) return;
    this.themeId = themeId;
    this.theme = theme;

    if (this.bgTextures[themeId]) {
      this.setSceneBackgroundTexture(this.bgTextures[themeId]);
    } else {
      this.scene.background = new THREE.Color(theme.skyTop);
      this.loadThemeBackground(themeId);
    }
    this.scene.fog.color.setHex(theme.fogColor);

    this.pineTierMatDark.color.setHex(theme.foliageBase);
    this.pineTierMatMid.color.setHex(theme.foliageMid);
    this.sprigMat.color.setHex(theme.foliageTip);
    this.skirtMat.color.setHex(theme.skirtColor || theme.bowColor);
    this.garlandMat.color.setHex(theme.ribbonColor);
    this.garlandMat.emissive.setHex(theme.ribbonColor);
    this.miniBowMat.color.setHex(theme.bowColor);
    this.giftPrimaryMat.color.setHex(theme.baublePrimary);
    this.giftSecondaryMat.color.setHex(theme.baubleSecondary);

    this.topperMat.color.setHex(theme.starColor);
    this.topperMat.emissive.setHex(theme.starEmissive);
    this.topperHalo.material.color.setHex(theme.starColor);
    this.topperSoftAura.material.color.setHex(theme.starEmissive);
    this.topperLight.color.setHex(theme.starEmissive);
    this.coreLight.color.setHex(theme.starEmissive);

    this.baublePrimaryMat.color.setHex(theme.baublePrimary);
    this.baubleSecondaryMat.color.setHex(theme.baubleSecondary);
    this.fairyBulbMat.emissive.setHex(theme.ribbonColor);
    this.bowMat.color.setHex(theme.bowColor);
    this.ringInner.material.color.setHex(theme.groundRingColor);
    this.ringOuter.material.color.setHex(theme.groundRingColor);
    this.reflMat.color.setHex(theme.groundRingColor);
    this.intro?.applyTheme(theme);

    const { count, roles, targetColors, colors, geo } = this.mainParticles;
    const isHeart = this.formation === FORMATIONS.HEART;

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      let hex;
      if (isHeart) {
        hex = theme.heartColors[i % theme.heartColors.length];
      } else {
        const role = roles[i];
        if (role === 'foliage') {
          hex = theme.primaryFoliage[i % theme.primaryFoliage.length];
        } else if (role === 'ribbon') {
          hex = theme.ribbonColor;
        } else if (role === 'gold') {
          hex = theme.accentGold[i % theme.accentGold.length];
        } else {
          hex = theme.accentHighlight[i % theme.accentHighlight.length];
        }
      }
      this.tempColor.setHex(hex);
      targetColors[i3] = this.tempColor.r;
      targetColors[i3 + 1] = this.tempColor.g;
      targetColors[i3 + 2] = this.tempColor.b;

      if (immediate) {
        colors[i3] = this.tempColor.r;
        colors[i3 + 1] = this.tempColor.g;
        colors[i3 + 2] = this.tempColor.b;
      }
    }
    if (immediate) geo.attributes.aColor.needsUpdate = true;

    const sd = this.sparkleData;
    for (let i = 0; i < sd.count; i++) {
      const i3 = i * 3;
      const palette = isHeart ? theme.heartColors : theme.accentGold;
      const hex = i % 4 === 0 ? theme.accentHighlight[i % theme.accentHighlight.length] : palette[i % palette.length];
      this.tempColor.setHex(hex);
      sd.targetColors[i3] = this.tempColor.r;
      sd.targetColors[i3 + 1] = this.tempColor.g;
      sd.targetColors[i3 + 2] = this.tempColor.b;
      if (immediate) {
        sd.colors[i3] = this.tempColor.r;
        sd.colors[i3 + 1] = this.tempColor.g;
        sd.colors[i3 + 2] = this.tempColor.b;
      }
    }
    if (immediate) sd.geo.attributes.aColor.needsUpdate = true;
  }

  setFormation(newFormation) {
    if (!FORMATIONS[newFormation]) return;
    if (this.formation === newFormation) return;

    this.formation = newFormation;
    this.applyTheme(this.themeId, false);

    if (newFormation === FORMATIONS.WREATH || newFormation === FORMATIONS.HEART) {
      const nearestFullTurn = Math.round(this.targetRotY / (Math.PI * 2)) * Math.PI * 2;
      this.targetRotY = nearestFullTurn;
      this.targetRotX = 0.03;
    }

    this.callbacks.onFormationChange?.(this.formation);
  }

  addPhoto({ id, title, dataUrl, isDefault = false }) {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const orbTexture = createCircularPhotoOrbTexture(img);

        const spriteMat = new THREE.SpriteMaterial({
          map: orbTexture,
          color: 0xf4f0e8,
          transparent: true,
          depthTest: true,
          depthWrite: false,
        });
        const sprite = new THREE.Sprite(spriteMat);
        sprite.userData.photoId = id;

        const ringMat = new THREE.SpriteMaterial({
          map: this.selectRingTex,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const ringSprite = new THREE.Sprite(ringMat);
        ringSprite.position.set(0, 0, -0.05);
        sprite.add(ringSprite);

        const item = {
          id,
          title,
          dataUrl,
          isDefault,
          sprite,
          ringSprite,
          texture: orbTexture,
          targets: {
            [FORMATIONS.TREE]: new THREE.Vector3(),
            [FORMATIONS.CLOUD]: new THREE.Vector3(),
            [FORMATIONS.WREATH]: new THREE.Vector3(),
            [FORMATIONS.HEART]: new THREE.Vector3(),
          },
          curPos: new THREE.Vector3(0, 0, 0),
          curScale: 0.1,
          phase: Math.random() * Math.PI * 2,
        };

        this.photos.push(item);
        this.photoGroup.add(sprite);
        this.relayoutPhotos();

        item.curPos.copy(item.targets[this.formation]);
        sprite.position.copy(item.curPos);

        resolve(item);
      };
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
  }

  /**
   * Wide, airy, uncrowded distribution for all 38 Photo Orbs across all 4 formations!
   */
  relayoutPhotos() {
    const count = this.photos.length;
    if (count === 0) return;

    const goldenAngle = 2.399963229728653;

    for (let i = 0; i < count; i++) {
      const p = this.photos[i];
      const frac = count === 1 ? 0.5 : i / (count - 1);

      // 1) TREE: Spread widely & airily along outer bough tips with alternating depth clearance
      const t = count === 1 ? 0.5 : 0.06 + Math.pow(frac, 0.72) * 0.8;
      const baseR = TREE_MAX_R * Math.pow(1 - t, 0.92);
      const radialOffset = i % 2 === 0 ? 1.05 : 1.75; // wider staggered halo keeps orbs cleanly separated!
      const coneR = baseR + radialOffset;
      const ty = -TREE_HALF_H + 1.0 + t * (TREE_HEIGHT - 1.5);
      const tAngle = i * goldenAngle + 0.35;
      p.targets[FORMATIONS.TREE].set(Math.cos(tAngle) * coneR, ty, Math.sin(tAngle) * coneR);

      // 2) CLOUD: Wide, open 3D Fibonacci constellation (effortless aiming & tapping!)
      const yNorm = 1 - ((i + 0.5) / count) * 2;
      const ringR = Math.sqrt(Math.max(0, 1 - yNorm * yNorm));
      const cTheta = i * goldenAngle;
      const cloudRadius = 13.4 + (i % 3) * 4.0;
      p.targets[FORMATIONS.CLOUD].set(
        Math.cos(cTheta) * ringR * cloudRadius * 1.32,
        yNorm * cloudRadius * 0.9,
        Math.sin(cTheta) * ringR * cloudRadius * 0.95
      );

      // 3) WREATH: Wide double-ring spacing around the wreath with clean gap for top crimson bow
      const bowGap = 0.85;
      const arcSpan = Math.PI * 2 - bowGap;
      const wAngle = Math.PI / 2 + bowGap * 0.5 + (i / Math.max(1, count - 1)) * arcSpan;
      const wRad = i % 2 === 0 ? 10.1 : 7.2;
      const wZ = i % 2 === 0 ? 1.55 : -0.75;
      p.targets[FORMATIONS.WREATH].set(
        Math.cos(wAngle) * wRad,
        Math.sin(wAngle) * wRad + 1.2,
        wZ
      );

      // 4) HEART: Spread cleanly along an inner + outer double heart aura
      const hAngle = (i / count) * Math.PI * 2;
      const hxRaw = 16 * Math.pow(Math.sin(hAngle), 3);
      const hyRaw =
        13 * Math.cos(hAngle) -
        5 * Math.cos(2 * hAngle) -
        2 * Math.cos(3 * hAngle) -
        Math.cos(4 * hAngle);
      const hScale = i % 2 === 0 ? 0.78 : 0.6;
      p.targets[FORMATIONS.HEART].set(
        hxRaw * hScale,
        hyRaw * hScale + 1.9,
        i % 2 === 0 ? 1.2 : -1.0
      );
    }
  }

  removePhoto(id) {
    const idx = this.photos.findIndex((p) => p.id === id);
    if (idx === -1) return;
    const item = this.photos[idx];
    this.photoGroup.remove(item.sprite);
    item.sprite.material.dispose();
    item.ringSprite.material.dispose();
    item.texture.dispose();
    this.photos.splice(idx, 1);
    if (this.hoveredPhotoId === id) this.hoveredPhotoId = null;
    this.relayoutPhotos();
  }

  getPhotos() {
    return this.photos.map(({ id, title, dataUrl, isDefault }) => ({
      id,
      title,
      dataUrl,
      isDefault,
    }));
  }

  pickPhotoAtScreenPoint(clientX, clientY, magnetPx = 64) {
    if (this.photos.length === 0) return null;

    const rect = this.renderer.domElement.getBoundingClientRect();
    let best = null;
    let bestScore = Infinity;

    for (const p of this.photos) {
      p.sprite.getWorldPosition(this.tempVec);
      const distToCam = this.tempVec.distanceTo(this.camera.position);
      const projected = this.tempVec.clone().project(this.camera);

      if (projected.z < -1 || projected.z > 1) continue;

      const sx = rect.left + ((projected.x + 1) * 0.5) * rect.width;
      const sy = rect.top + ((1 - projected.y) * 0.5) * rect.height;
      const pixelDist = Math.hypot(sx - clientX, sy - clientY);

      if (pixelDist <= magnetPx) {
        const score = pixelDist + distToCam * 0.35;
        if (score < bestScore) {
          bestScore = score;
          best = {
            id: p.id,
            title: p.title,
            dataUrl: p.dataUrl,
            screenX: sx,
            screenY: sy,
            pixelDist,
          };
        }
      }
    }

    return best;
  }

  setHoveredPhoto(photoId) {
    this.hoveredPhotoId = photoId || null;
  }

  setHandSteering(normX, normY, active) {
    this.handSteering = active;
    if (active) {
      this.handTargetRotY = (normX - 0.5) * Math.PI * 2.1;
      this.handTargetRotX = (normY - 0.5) * 0.85;
    }
  }

  setTwoHandZoom(spreadRatio) {
    const clamped = THREE.MathUtils.clamp(spreadRatio, 0.14, 0.75);
    const t = (clamped - 0.14) / (0.75 - 0.14);
    this.targetCameraZ = THREE.MathUtils.lerp(52, 22, t);
  }

  bindEvents() {
    const dom = this.renderer.domElement;
    dom.style.touchAction = 'none';

    this.onResize = () => {
      const width = this.container.clientWidth || window.innerWidth;
      const height = this.container.clientHeight || window.innerHeight;
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(width, height);
      this.composer.setSize(width, height);
      this.mainGroup.position.y = this.computeResponsiveGroupY(width, height);
      this.updateBackgroundCoverFit();
      const pr = Math.min(window.devicePixelRatio, this.isMobile ? 1.75 : 2);
      this.mainParticles.mat.uniforms.uPixelRatio.value = pr;
      this.sparkleData.mat.uniforms.uPixelRatio.value = pr;
      this.intro?.onResize(pr);
    };
    window.addEventListener('resize', this.onResize);

    this.onPointerDown = (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      dom.setPointerCapture?.(e.pointerId);
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.activePointers.size === 1) {
        this.isDragging = true;
        this.pointerMovedDist = 0;
        this.pointerDownPos = { x: e.clientX, y: e.clientY };
        this.lastPointerPos = { x: e.clientX, y: e.clientY };
      } else if (this.activePointers.size === 2) {
        this.isDragging = false;
        const pts = Array.from(this.activePointers.values());
        this.lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      }
    };

    this.onPointerMove = (e) => {
      if (this.activePointers.has(e.pointerId)) {
        this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      if (this.activePointers.size === 2) {
        const pts = Array.from(this.activePointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (this.lastPinchDist > 0) {
          const delta = this.lastPinchDist - dist;
          this.targetCameraZ = THREE.MathUtils.clamp(
            this.targetCameraZ + delta * 0.085,
            20,
            70
          );
        }
        this.lastPinchDist = dist;
        return;
      }

      if (this.isDragging && this.activePointers.size === 1) {
        const dx = e.clientX - this.lastPointerPos.x;
        const dy = e.clientY - this.lastPointerPos.y;
        this.lastPointerPos = { x: e.clientX, y: e.clientY };
        this.pointerMovedDist += Math.hypot(dx, dy);

        this.velRotY = dx * 0.0072;
        this.velRotX = dy * 0.0046;
        this.targetRotY += this.velRotY;
        this.targetRotX = THREE.MathUtils.clamp(this.targetRotX + this.velRotX, -0.45, 0.55);
      } else if (e.pointerType === 'mouse') {
        const hit = this.pickPhotoAtScreenPoint(e.clientX, e.clientY, 42);
        this.setHoveredPhoto(hit ? hit.id : null);
        dom.style.cursor = hit ? 'pointer' : 'grab';
        this.callbacks.onPhotoHover?.(hit);
      }
    };

    this.onPointerUp = (e) => {
      const wasSingle = this.activePointers.size === 1;
      this.activePointers.delete(e.pointerId);

      if (this.activePointers.size < 2) this.lastPinchDist = 0;

      if (wasSingle && this.isDragging) {
        this.isDragging = false;
        const tapThreshold = e.pointerType === 'touch' ? 14 : 7;
        if (this.pointerMovedDist < tapThreshold) {
          const magnet = e.pointerType === 'touch' ? 54 : 44;
          const hit = this.pickPhotoAtScreenPoint(e.clientX, e.clientY, magnet);
          if (hit) {
            this.callbacks.onPhotoSelect?.(hit.id);
          } else {
            const now = performance.now();
            if (now - this.lastTapTime < 340) {
              this.setFormation(
                this.formation === FORMATIONS.TREE ? FORMATIONS.CLOUD : FORMATIONS.TREE
              );
              this.lastTapTime = 0;
            } else {
              this.lastTapTime = now;
            }
          }
        }
      }
    };

    this.onWheel = (e) => {
      e.preventDefault();
      this.targetCameraZ = THREE.MathUtils.clamp(
        this.targetCameraZ + e.deltaY * 0.025,
        20,
        70
      );
    };

    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
  }

  start() {
    const animate = () => {
      this.rafId = requestAnimationFrame(animate);
      this.update();
    };
    animate();
  }

  update() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.elapsed += dt;
    const t = this.elapsed;

    // 0. Advance Opening Ceremony Choreography (if active)
    const introState = this.intro.update(dt);
    this.scene.backgroundIntensity = introState.bgIntensity;

    // 1. Rotation & Zoom
    if (this.handSteering) {
      const hDamp = 1 - Math.exp(-4.2 * dt);
      this.targetRotY = THREE.MathUtils.lerp(this.targetRotY, this.handTargetRotY, hDamp);
      this.targetRotX = THREE.MathUtils.lerp(this.targetRotX, this.handTargetRotX, hDamp);
    } else if (!this.isDragging) {
      const spinSpeed =
        this.formation === FORMATIONS.TREE
          ? 0.22
          : this.formation === FORMATIONS.CLOUD
            ? 0.08
            : 0.055;
      this.targetRotY += spinSpeed * dt + this.velRotY;
      this.targetRotX = THREE.MathUtils.clamp(this.targetRotX + this.velRotX, -0.45, 0.55);
      this.velRotY *= Math.pow(0.06, dt);
      this.velRotX *= Math.pow(0.06, dt);

      if (this.formation !== FORMATIONS.CLOUD) {
        this.targetRotX = THREE.MathUtils.lerp(this.targetRotX, 0.04, 1 - Math.exp(-1.5 * dt));
      }
    }

    const rDamp = 1 - Math.exp(-6.0 * dt);
    this.currentRotY = THREE.MathUtils.lerp(this.currentRotY, this.targetRotY, rDamp);
    this.currentRotX = THREE.MathUtils.lerp(this.currentRotX, this.targetRotX, rDamp);
    this.mainGroup.rotation.y = this.currentRotY;
    this.mainGroup.rotation.x = this.currentRotX;

    this.camera.position.z = THREE.MathUtils.lerp(
      this.camera.position.z,
      this.targetCameraZ * introState.cameraZMult,
      1 - Math.exp(-5.5 * dt)
    );

    const morphDamp = 1 - Math.exp(-3.8 * dt);
    const colorDamp = 1 - Math.exp(-4.2 * dt);

    // 2. Smoothly reveal/hide Traditional 3D Pine Tree body & ornaments in TREE mode
    const treeBodyTarget =
      this.formation === FORMATIONS.TREE ? Math.max(0.001, introState.treeReveal) : 0.001;
    const nextTreeS =
      introState.active && introState.treeReveal <= 0.01
        ? 0.001
        : THREE.MathUtils.lerp(
            this.traditionalTreeGroup.scale.x,
            treeBodyTarget,
            1 - Math.exp(-(introState.active ? 9.5 : 5.2) * dt)
          );
    this.traditionalTreeGroup.scale.setScalar(Math.max(0.001, nextTreeS));
    this.traditionalTreeGroup.visible = nextTreeS > 0.015;

    // 3. Morph Magical Stardust Particles + Smooth Theme Color Blend
    const mp = this.mainParticles;
    const mpTarget = mp.targets[this.formation];
    const isCloud = this.formation === FORMATIONS.CLOUD;
    for (let i = 0; i < mp.count; i++) {
      const i3 = i * 3;
      const drift = isCloud ? Math.sin(t * 0.7 + mp.phases[i]) * 0.35 : Math.sin(t * 1.1 + mp.phases[i]) * 0.06;

      mp.curPos[i3] += (mpTarget[i3] + drift - mp.curPos[i3]) * morphDamp;
      mp.curPos[i3 + 1] +=
        (mpTarget[i3 + 1] + Math.cos(t * 0.9 + mp.phases[i]) * 0.08 - mp.curPos[i3 + 1]) * morphDamp;
      mp.curPos[i3 + 2] += (mpTarget[i3 + 2] - mp.curPos[i3 + 2]) * morphDamp;

      mp.colors[i3] += (mp.targetColors[i3] - mp.colors[i3]) * colorDamp;
      mp.colors[i3 + 1] += (mp.targetColors[i3 + 1] - mp.colors[i3 + 1]) * colorDamp;
      mp.colors[i3 + 2] += (mp.targetColors[i3 + 2] - mp.colors[i3 + 2]) * colorDamp;
    }
    mp.geo.attributes.position.needsUpdate = true;
    mp.geo.attributes.aColor.needsUpdate = true;
    mp.mat.uniforms.uTime.value = t;
    // Slightly softer stardust opacity in TREE mode so the lush traditional pine foliage shines clearly!
    const targetDustOpacity = (this.formation === FORMATIONS.TREE ? 0.56 : 0.94) * introState.dustReveal;
    mp.mat.uniforms.uOpacity.value = THREE.MathUtils.lerp(
      mp.mat.uniforms.uOpacity.value,
      targetDustOpacity,
      1 - Math.exp(-(introState.active ? 10 : 4) * dt)
    );

    // 4. Morph Twinkling 4-Point Star Sparkles
    const sd = this.sparkleData;
    const sdTarget = sd.targets[this.formation];
    for (let i = 0; i < sd.count; i++) {
      const i3 = i * 3;
      sd.curPos[i3] += (sdTarget[i3] - sd.curPos[i3]) * morphDamp;
      sd.curPos[i3 + 1] += (sdTarget[i3 + 1] - sd.curPos[i3 + 1]) * morphDamp;
      sd.curPos[i3 + 2] += (sdTarget[i3 + 2] - sd.curPos[i3 + 2]) * morphDamp;

      sd.colors[i3] += (sd.targetColors[i3] - sd.colors[i3]) * colorDamp;
      sd.colors[i3 + 1] += (sd.targetColors[i3 + 1] - sd.colors[i3 + 1]) * colorDamp;
      sd.colors[i3 + 2] += (sd.targetColors[i3 + 2] - sd.colors[i3 + 2]) * colorDamp;
    }
    sd.geo.attributes.position.needsUpdate = true;
    sd.geo.attributes.aColor.needsUpdate = true;
    sd.mat.uniforms.uTime.value = t * 1.15;
    sd.mat.uniforms.uOpacity.value = 0.9 * introState.dustReveal;

    // 5. Animate Topper Star, Wreath Bow & Ground Rings
    const starScaleTarget =
      this.formation === FORMATIONS.TREE ? Math.max(0.001, introState.starReveal) : 0.001;
    const nextStarS =
      introState.active && introState.starReveal <= 0.01
        ? 0.001
        : THREE.MathUtils.lerp(
            this.topperGroup.scale.x,
            starScaleTarget,
            1 - Math.exp(-(introState.active ? 10 : 5) * dt)
          );
    this.topperGroup.scale.setScalar(Math.max(0.001, nextStarS));
    this.topperGroup.visible = nextStarS > 0.015;
    this.topperMesh.rotation.y = t * 0.85;
    this.topperHalo.material.opacity = (0.65 + Math.sin(t * 2.8) * 0.2) * Math.min(1, introState.starReveal);

    const bowScaleTarget = this.formation === FORMATIONS.WREATH ? 1.0 : 0.001;
    const nextBowS = THREE.MathUtils.lerp(this.wreathBowGroup.scale.x, bowScaleTarget, 1 - Math.exp(-5 * dt));
    this.wreathBowGroup.scale.setScalar(Math.max(0.001, nextBowS));

    const groundTarget =
      (this.formation === FORMATIONS.TREE || this.formation === FORMATIONS.HEART)
        ? Math.max(0.001, introState.treeReveal)
        : 0.001;
    const nextGroundS = THREE.MathUtils.lerp(this.groundGroup.scale.x, groundTarget, 1 - Math.exp(-4 * dt));
    this.groundGroup.scale.setScalar(Math.max(0.001, nextGroundS));
    this.groundGroup.visible = nextGroundS > 0.015;
    this.ringInner.rotation.y = t * 0.14;
    this.ringOuter.rotation.y = -t * 0.09;

    // 6. Animate Glossy Baubles & Twinkling Fairy Bulbs
    for (const grp of this.ornamentGroups) {
      for (let i = 0; i < grp.items.length; i++) {
        const it = grp.items[i];
        it.curPos.lerp(it.targets[this.formation], morphDamp);
        this.dummy.position.copy(it.curPos);
        this.dummy.position.y += Math.sin(t * 1.2 + it.phase) * 0.06;
        let s = it.scale * (this.formation === FORMATIONS.CLOUD ? 0.72 : 1.0) * introState.treeReveal;
        if (it.twinkle) {
          s *= 0.72 + 0.4 * Math.sin(t * 3.1 + it.phase);
        }
        this.dummy.scale.setScalar(s);
        this.dummy.updateMatrix();
        grp.mesh.setMatrixAt(i, this.dummy.matrix);
      }
      grp.mesh.instanceMatrix.needsUpdate = true;
    }

    // 7. Animate Gentle Falling Snowflakes
    const snowArr = this.snowPoints.geometry.attributes.position.array;
    for (let i = 0; i < this.snowSpeeds.length; i++) {
      const i3 = i * 3;
      snowArr[i3 + 1] -= this.snowSpeeds[i] * dt;
      snowArr[i3] += Math.sin(t * 0.65 + this.snowPhases[i]) * 0.35 * dt;
      if (snowArr[i3 + 1] < -36) snowArr[i3 + 1] = 38;
    }
    this.snowPoints.geometry.attributes.position.needsUpdate = true;

    // 8. Animate Spread-Out Circular Photo Orbs (scales gracefully even for 88–120+ photos!)
    const orbBaseScale =
      (this.formation === FORMATIONS.CLOUD
        ? this.photos.length > 60
          ? 1.85
          : 2.15
        : this.formation === FORMATIONS.TREE
          ? this.photos.length > 60
            ? 0.94
            : this.photos.length > 28
              ? 1.18
              : 1.45
          : this.photos.length > 60
            ? 1.18
            : 1.48) * introState.photoReveal;

    const orbDamp = 1 - Math.exp(-5.0 * dt);
    for (const p of this.photos) {
      const targetPos = p.targets[this.formation];
      p.curPos.lerp(targetPos, orbDamp);
      const bob = Math.sin(t * 1.1 + p.phase) * 0.14;

      const isHovered = !introState.active && p.id === this.hoveredPhotoId;
      const desiredScale = isHovered ? orbBaseScale * 1.56 : orbBaseScale;
      p.curScale =
        introState.active && introState.photoReveal <= 0.01
          ? 0.001
          : THREE.MathUtils.lerp(p.curScale, desiredScale, 1 - Math.exp(-10 * dt));

      p.sprite.visible = p.curScale > 0.025;
      p.sprite.position.set(p.curPos.x, p.curPos.y + bob, p.curPos.z);
      p.sprite.scale.setScalar(Math.max(0.001, p.curScale));

      const ringOpacityTarget = isHovered ? 0.96 : 0.0;
      p.ringSprite.material.opacity = THREE.MathUtils.lerp(
        p.ringSprite.material.opacity,
        ringOpacityTarget,
        1 - Math.exp(-12 * dt)
      );
      const pulse = 1.24 + Math.sin(t * 5.2) * 0.08;
      p.ringSprite.scale.setScalar(pulse);
    }

    this.composer.render();
  }

  dispose() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.removeEventListener('wheel', this.onWheel);
    this.renderer.dispose();
  }
}
