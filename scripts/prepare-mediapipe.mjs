import fs from 'node:fs';
import path from 'node:path';

const distMediaDir = path.resolve('dist/mediapipe');
const distWasmDir = path.join(distMediaDir, 'wasm');
const srcWasmDir = path.resolve('node_modules/@mediapipe/tasks-vision/wasm');
const cacheModelPath = path.resolve('.cache/mediapipe/hand_landmarker.task');
const distModelPath = path.join(distMediaDir, 'hand_landmarker.task');
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

fs.mkdirSync(distWasmDir, { recursive: true });

if (fs.existsSync(srcWasmDir)) {
  for (const file of fs.readdirSync(srcWasmDir)) {
    fs.copyFileSync(path.join(srcWasmDir, file), path.join(distWasmDir, file));
  }
}

if (fs.existsSync(cacheModelPath)) {
  fs.copyFileSync(cacheModelPath, distModelPath);
} else {
  const res = await fetch(MODEL_URL);
  if (!res.ok) throw new Error(`Failed to fetch hand_landmarker.task: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(distModelPath, buf);
}

console.log('Prepared dist/mediapipe assets cleanly.');
