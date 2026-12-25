/**
 * Dual Christmas audio engine:
 * 1) Plays user-uploaded MP3/WAV/OGG background music.
 * 2) Includes a built-in warm Web Audio API Christmas Music Box playing
 *    "We Wish You a Merry Christmas" & "Silent Night" so music works out-of-the-box.
 */

const NOTE_FREQ = {
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0,
};

// Gentle celesta / music-box sequence: "We Wish You a Merry Christmas" + "Silent Night" motif
const MELODY = [
  // We Wish You a Merry Christmas
  ['D4', 0.42], ['G4', 0.42], ['G4', 0.21], ['A4', 0.21], ['G4', 0.21], ['F4', 0.21],
  ['E4', 0.42], ['E4', 0.42], ['E4', 0.42],
  ['A4', 0.42], ['A4', 0.21], ['B4', 0.21], ['A4', 0.21], ['G4', 0.21],
  ['F4', 0.42], ['D4', 0.42], ['D4', 0.42],
  ['B4', 0.42], ['B4', 0.21], ['C5', 0.21], ['B4', 0.21], ['A4', 0.21],
  ['G4', 0.42], ['E4', 0.42], ['D4', 0.21], ['D4', 0.21],
  ['E4', 0.42], ['A4', 0.42], ['F4', 0.42], ['G4', 0.95],
  [null, 0.45],
  // Silent Night opening phrases
  ['G4', 0.6], ['A4', 0.2], ['G4', 0.4], ['E4', 1.0],
  ['G4', 0.6], ['A4', 0.2], ['G4', 0.4], ['E4', 1.0],
  ['D5', 0.8], ['D5', 0.4], ['B4', 1.0],
  ['C5', 0.8], ['C5', 0.4], ['G4', 1.1],
  [null, 0.7],
];

export class ChristmasMusic {
  constructor(onStateChange) {
    this.onStateChange = onStateChange;

    this.mode = 'none'; // 'none' | 'builtin' | 'custom'
    this.isPlaying = false;
    this.trackName = '';

    // Custom HTMLAudioElement
    this.audioEl = new Audio();
    this.audioEl.loop = true;
    this.audioEl.volume = 0.72;
    this.objectUrl = null;

    // Built-in Web Audio Music Box
    this.audioCtx = null;
    this.stepIndex = 0;
    this.timerId = null;
  }

  loadCustomFile(file) {
    this.stopAll();
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);

    this.objectUrl = URL.createObjectURL(file);
    this.audioEl.src = this.objectUrl;
    this.mode = 'custom';
    this.trackName = file.name.replace(/\.[^.]+$/, '');
    return this.play();
  }

  startBuiltin() {
    if (this.mode === 'builtin' && this.isPlaying) {
      this.pause();
      return;
    }
    this.stopAll();
    this.mode = 'builtin';
    this.trackName = '内置圣诞八音盒';
    this.play();
  }

  async play() {
    if (this.mode === 'custom') {
      try {
        await this.audioEl.play();
        this.isPlaying = true;
      } catch {
        this.isPlaying = false;
      }
      this.emit();
      return;
    }

    if (this.mode === 'builtin') {
      if (!this.audioCtx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        this.audioCtx = new AudioCtx();
      }
      if (this.audioCtx.state === 'suspended') {
        await this.audioCtx.resume();
      }
      this.isPlaying = true;
      this.scheduleNextNote();
      this.emit();
    }
  }

  pause() {
    if (this.mode === 'custom') {
      this.audioEl.pause();
    }
    if (this.timerId) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
    this.isPlaying = false;
    this.emit();
  }

  toggle() {
    if (this.mode === 'none') {
      this.startBuiltin();
      return;
    }
    if (this.isPlaying) {
      this.pause();
    } else {
      this.play();
    }
  }

  stopAll() {
    this.audioEl.pause();
    if (this.timerId) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
    this.isPlaying = false;
  }

  scheduleNextNote() {
    if (!this.isPlaying || this.mode !== 'builtin') return;

    const [note, dur] = MELODY[this.stepIndex % MELODY.length];
    this.stepIndex = (this.stepIndex + 1) % MELODY.length;

    if (note && NOTE_FREQ[note]) {
      this.playChime(NOTE_FREQ[note], dur);
    }

    this.timerId = setTimeout(() => this.scheduleNextNote(), dur * 1000);
  }

  playChime(freq, duration) {
    if (!this.audioCtx) return;
    const now = this.audioCtx.currentTime;

    const master = this.audioCtx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(0.14, now + 0.018);
    master.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(1.2, duration * 2.4));
    master.connect(this.audioCtx.destination);

    // Pure warm fundamental + soft crystalline overtone (music box timbre)
    const osc1 = this.audioCtx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, now);
    osc1.connect(master);

    const overtoneGain = this.audioCtx.createGain();
    overtoneGain.gain.setValueAtTime(0.28, now);
    overtoneGain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    overtoneGain.connect(master);

    const osc2 = this.audioCtx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2, now);
    osc2.connect(overtoneGain);

    const stopAt = now + Math.max(1.3, duration * 2.5);
    osc1.start(now);
    osc2.start(now);
    osc1.stop(stopAt);
    osc2.stop(stopAt);
  }

  emit() {
    this.onStateChange?.({
      mode: this.mode,
      isPlaying: this.isPlaying,
      trackName: this.trackName,
    });
  }
}
