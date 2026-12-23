import type { BgmMood } from '../types/video';

/**
 * Pure beat-energy calculation (0..1) used for subtle bass-hit camera pulse
 * and rhythmic lighting synchronized with the Cinema BGM tempo.
 */
export function computeCinemaBeatPulse(elapsedSec: number, mood: BgmMood = 'mass_boss'): number {
  if (mood === 'none') return 0;
  const bpm =
    mood === 'mass_boss'
      ? 104
      : mood === 'luxury_suspense'
      ? 92
      : mood === 'grand_reveal'
      ? 96
      : 82;
  const beatDuration = 60 / bpm;
  const phase = ((elapsedSec % beatDuration) + beatDuration) % beatDuration;
  const norm = phase / beatDuration;
  // Punchy exponential decay right after every quarter-note bass hit
  return Math.exp(-norm * 6.5);
}

/**
 * Pure sidechain ducking target gain so BGM sits powerfully between lines
 * and ducks cleanly beneath dialogue without fighting clarity.
 */
export function computeBgmDuckingGain(
  mood: BgmMood,
  isSpeaking: boolean,
  baseVolume = 0.34,
): number {
  if (mood === 'none') return 0;
  const moodScale =
    mood === 'mass_boss'
      ? 1.0
      : mood === 'grand_reveal'
      ? 0.92
      : mood === 'luxury_suspense'
      ? 0.84
      : 0.68;
  const duckFactor = isSpeaking ? 0.34 : 1.0;
  return Number((baseVolume * moodScale * duckFactor).toFixed(3));
}

function createNoiseBuffer(audioCtx: BaseAudioContext, durationSec = 1.0): AudioBuffer {
  const length = Math.max(1, Math.floor(audioCtx.sampleRate * durationSec));
  const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

/**
 * Short marble-showroom convolution impulse response for warm cinema voice polish.
 */
function createShowroomReverbImpulse(
  audioCtx: BaseAudioContext,
  durationSec = 0.42,
): AudioBuffer {
  const rate = audioCtx.sampleRate;
  const length = Math.max(1, Math.floor(rate * durationSec));
  const impulse = audioCtx.createBuffer(2, length, rate);

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const decay = Math.pow(1 - t, 3.2);
      // Warm early reflections + soft tail
      const early = i < rate * 0.03 ? 0.45 : 1.0;
      data[i] = (Math.random() * 2 - 1) * decay * early * 0.55;
    }
  }
  return impulse;
}

export interface VoiceMasteringBus {
  input: AudioNode;
  disconnect: () => void;
}

/**
 * Studio Cinema Voice Mastering Chain:
 * - Warm broadcast dynamics compressor (punchy cinema dialogue loudness)
 * - Crisp high-shelf vocal air boost
 * - Subtle marble-hall room ambience (~12% wet) so character voices feel film-mixed
 */
export function createVoiceMasteringBus(
  audioCtx: BaseAudioContext,
  destination: AudioNode,
): VoiceMasteringBus {
  const inputGain = audioCtx.createGain();
  inputGain.gain.value = 1.25;

  const compressor = audioCtx.createDynamicsCompressor();
  compressor.threshold.value = -16;
  compressor.knee.value = 12;
  compressor.ratio.value = 4.5;
  compressor.attack.value = 0.004;
  compressor.release.value = 0.14;

  const airShelf = audioCtx.createBiquadFilter();
  airShelf.type = 'highshelf';
  airShelf.frequency.value = 4200;
  airShelf.gain.value = 2.6;

  const dryGain = audioCtx.createGain();
  dryGain.gain.value = 0.94;

  const wetGain = audioCtx.createGain();
  wetGain.gain.value = 0.11;

  const masterOut = audioCtx.createGain();
  masterOut.gain.value = 1.05;

  inputGain.connect(compressor);
  compressor.connect(airShelf);
  airShelf.connect(dryGain);
  dryGain.connect(masterOut);

  let convolver: ConvolverNode | null = null;
  try {
    convolver = audioCtx.createConvolver();
    convolver.buffer = createShowroomReverbImpulse(audioCtx, 0.36);
    const reverbFilter = audioCtx.createBiquadFilter();
    reverbFilter.type = 'lowpass';
    reverbFilter.frequency.value = 2800;
    airShelf.connect(convolver);
    convolver.connect(reverbFilter);
    reverbFilter.connect(wetGain);
    wetGain.connect(masterOut);
  } catch {
    // If ConvolverNode is unavailable, dry signal still routes cleanly
  }

  masterOut.connect(destination);

  return {
    input: inputGain,
    disconnect: () => {
      try {
        inputGain.disconnect();
        compressor.disconnect();
        airShelf.disconnect();
        dryGain.disconnect();
        wetGain.disconnect();
        convolver?.disconnect();
        masterOut.disconnect();
      } catch {
        // ignore
      }
    },
  };
}

/**
 * Schedules a single punchy cinema bass-drop + filtered air whoosh on scene transitions.
 */
export function triggerSceneTransitionSfx(
  audioCtx: BaseAudioContext,
  destination: AudioNode,
  whenSec: number,
  intensity = 0.42,
): void {
  const t = Math.max(audioCtx.currentTime, whenSec);

  // Sub-bass boom drop (125Hz -> 36Hz)
  const subOsc = audioCtx.createOscillator();
  const subGain = audioCtx.createGain();
  subOsc.type = 'sine';
  subOsc.frequency.setValueAtTime(128, t);
  subOsc.frequency.exponentialRampToValueAtTime(36, t + 0.34);

  subGain.gain.setValueAtTime(0.0001, t);
  subGain.gain.linearRampToValueAtTime(intensity * 0.72, t + 0.015);
  subGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.44);

  subOsc.connect(subGain);
  subGain.connect(destination);
  subOsc.start(t);
  subOsc.stop(t + 0.48);

  // Crisp cinematic air whoosh
  const noise = audioCtx.createBufferSource();
  noise.buffer = createNoiseBuffer(audioCtx, 0.38);
  const band = audioCtx.createBiquadFilter();
  band.type = 'bandpass';
  band.Q.value = 1.6;
  band.frequency.setValueAtTime(360, t);
  band.frequency.exponentialRampToValueAtTime(1900, t + 0.14);
  band.frequency.exponentialRampToValueAtTime(420, t + 0.34);

  const noiseGain = audioCtx.createGain();
  noiseGain.gain.setValueAtTime(0.0001, t);
  noiseGain.gain.linearRampToValueAtTime(intensity * 0.24, t + 0.09);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);

  noise.connect(band);
  band.connect(noiseGain);
  noiseGain.connect(destination);
  noise.start(t);
  noise.stop(t + 0.38);
}

/**
 * Schedules one 16th-note step of the Tamil Mass Cinema / Luxury Showroom BGM groove.
 */
function scheduleBgmStep(
  audioCtx: BaseAudioContext,
  bus: AudioNode,
  noiseBuffer: AudioBuffer,
  stepIndex: number,
  time: number,
  mood: BgmMood,
) {
  const step = stepIndex % 16;
  const bar = Math.floor(stepIndex / 16) % 4;

  // Phrygian / Tamil Mass Boss minor bass progression: A1, Bb1, A1, G1/E1
  const bassNotesMass = [55.0, 58.27, 55.0, 49.0];
  const bassNotesLuxury = [55.0, 65.41, 61.74, 58.27];
  const bassNotesReveal = [65.41, 73.42, 82.41, 65.41];
  const rootHz =
    mood === 'grand_reveal'
      ? bassNotesReveal[bar]
      : mood === 'luxury_suspense'
      ? bassNotesLuxury[bar]
      : bassNotesMass[bar];

  // 1. Punchy 808 Cinema Kick on steps 0, 6, 8, 10 (mass groove) or 0, 8 (calm)
  const kickSteps =
    mood === 'calm_story' ? [0, 8] : mood === 'luxury_suspense' ? [0, 6, 10] : [0, 6, 8, 10];
  if (kickSteps.includes(step)) {
    const kickOsc = audioCtx.createOscillator();
    const kickGain = audioCtx.createGain();
    kickOsc.type = 'sine';
    kickOsc.frequency.setValueAtTime(145, time);
    kickOsc.frequency.exponentialRampToValueAtTime(42, time + 0.13);
    kickGain.gain.setValueAtTime(0.0001, time);
    kickGain.gain.linearRampToValueAtTime(0.58, time + 0.006);
    kickGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.24);
    kickOsc.connect(kickGain);
    kickGain.connect(bus);
    kickOsc.start(time);
    kickOsc.stop(time + 0.26);
  }

  // 2. Deep 808 Sub-Bass / Brass Pluck on groove beats
  const bassSteps = mood === 'calm_story' ? [0, 8] : [0, 3, 6, 8, 12, 14];
  if (bassSteps.includes(step)) {
    const osc = audioCtx.createOscillator();
    const filter = audioCtx.createBiquadFilter();
    const gain = audioCtx.createGain();
    osc.type = mood === 'calm_story' ? 'triangle' : 'sawtooth';
    const noteHz = step === 14 ? rootHz * 1.122 : step === 6 ? rootHz * 1.059 : rootHz;
    osc.frequency.setValueAtTime(noteHz, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(mood === 'mass_boss' ? 420 : 280, time);
    filter.frequency.exponentialRampToValueAtTime(135, time + 0.22);
    filter.Q.value = 2.4;

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.32, time + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.28);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(bus);
    osc.start(time);
    osc.stop(time + 0.3);
  }

  // 3. Crisp Percussive Snap / Dholak-Clap on backbeats 4 and 12
  if ((step === 4 || step === 12) && mood !== 'calm_story') {
    const snap = audioCtx.createBufferSource();
    snap.buffer = noiseBuffer;
    const hp = audioCtx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = 1850;
    hp.Q.value = 1.4;
    const snapGain = audioCtx.createGain();
    snapGain.gain.setValueAtTime(0.0001, time);
    snapGain.gain.linearRampToValueAtTime(0.22, time + 0.004);
    snapGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.11);
    snap.connect(hp);
    hp.connect(snapGain);
    snapGain.connect(bus);
    snap.start(time);
    snap.stop(time + 0.12);
  }

  // 4. Shimmering Hi-Hat ticks on offbeats
  if (step % 2 === 1 && mood !== 'calm_story') {
    const hat = audioCtx.createBufferSource();
    hat.buffer = noiseBuffer;
    const hp = audioCtx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 6800;
    const hatGain = audioCtx.createGain();
    hatGain.gain.setValueAtTime(0.0001, time);
    hatGain.gain.linearRampToValueAtTime(0.07, time + 0.002);
    hatGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);
    hat.connect(hp);
    hp.connect(hatGain);
    hatGain.connect(bus);
    hat.start(time);
    hat.stop(time + 0.05);
  }

  // 5. Luxury Warm Brass / Gold Pad Swell at bar starts (step 0)
  if (step === 0) {
    const chordRatios = mood === 'grand_reveal' ? [2, 2.5, 3] : [2, 2.378, 3];
    chordRatios.forEach((ratio) => {
      const padOsc = audioCtx.createOscillator();
      const padFilter = audioCtx.createBiquadFilter();
      const padGain = audioCtx.createGain();
      padOsc.type = 'triangle';
      padOsc.frequency.setValueAtTime(rootHz * ratio * 2, time);
      padFilter.type = 'lowpass';
      padFilter.frequency.value = 920;

      padGain.gain.setValueAtTime(0.0001, time);
      padGain.gain.linearRampToValueAtTime(0.055, time + 0.25);
      padGain.gain.exponentialRampToValueAtTime(0.0001, time + 1.85);

      padOsc.connect(padFilter);
      padFilter.connect(padGain);
      padGain.connect(bus);
      padOsc.start(time);
      padOsc.stop(time + 1.9);
    });
  }
}

export interface CinemaBgmController {
  setDucking: (isSpeaking: boolean) => void;
  setMood: (mood: BgmMood) => void;
  stop: () => void;
}

/**
 * Live lookahead Web Audio BGM synthesizer for VideoStage preview playback.
 */
export function startCinemaBgmLoop(
  audioCtx: AudioContext,
  destination: AudioNode,
  initialMood: BgmMood = 'mass_boss',
): CinemaBgmController {
  let currentMood = initialMood;
  let currentSpeaking = false;
  let stopped = false;

  const masterGain = audioCtx.createGain();
  masterGain.gain.value = computeBgmDuckingGain(currentMood, currentSpeaking);
  masterGain.connect(destination);

  const noiseBuffer = createNoiseBuffer(audioCtx, 0.4);
  let stepIndex = 0;
  let nextStepTime = audioCtx.currentTime + 0.05;

  const getStepDuration = () => {
    const bpm =
      currentMood === 'mass_boss'
        ? 104
        : currentMood === 'luxury_suspense'
        ? 92
        : currentMood === 'grand_reveal'
        ? 96
        : 82;
    return 60 / bpm / 4;
  };

  const timerId = window.setInterval(() => {
    if (stopped || currentMood === 'none' || audioCtx.state !== 'running') return;
    const lookahead = 0.16;
    while (nextStepTime < audioCtx.currentTime + lookahead) {
      scheduleBgmStep(audioCtx, masterGain, noiseBuffer, stepIndex, nextStepTime, currentMood);
      nextStepTime += getStepDuration();
      stepIndex++;
    }
  }, 45);

  return {
    setDucking: (isSpeaking: boolean) => {
      if (stopped || currentSpeaking === isSpeaking) return;
      currentSpeaking = isSpeaking;
      const target = computeBgmDuckingGain(currentMood, currentSpeaking);
      const now = audioCtx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(target, now, isSpeaking ? 0.08 : 0.24);
    },
    setMood: (mood: BgmMood) => {
      currentMood = mood;
      const target = computeBgmDuckingGain(currentMood, currentSpeaking);
      const now = audioCtx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(target, now, 0.12);
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      window.clearInterval(timerId);
      try {
        const now = audioCtx.currentTime;
        masterGain.gain.cancelScheduledValues(now);
        masterGain.gain.setTargetAtTime(0.0001, now, 0.05);
        window.setTimeout(() => {
          try {
            masterGain.disconnect();
          } catch {
            // ignore
          }
        }, 160);
      } catch {
        // ignore
      }
    },
  };
}

/**
 * Schedules the complete Cinema BGM + scene transition bass-drop SFX timeline
 * into a Web Audio context for full-quality WebM video export.
 */
export function scheduleCinemaScoreForExport(
  audioCtx: BaseAudioContext,
  destination: AudioNode,
  options: {
    mood: BgmMood;
    totalDurationSec: number;
    sceneStartTimes: number[];
    startTimeOffsetSec: number;
  },
): void {
  const { mood, totalDurationSec, sceneStartTimes, startTimeOffsetSec } = options;
  if (mood === 'none') return;

  const bgmGain = audioCtx.createGain();
  // Balanced export ducking so voices stay crystal clear above mass BGM
  bgmGain.gain.value = computeBgmDuckingGain(mood, true, 0.42);
  bgmGain.connect(destination);

  const noiseBuffer = createNoiseBuffer(audioCtx, 0.4);
  const bpm =
    mood === 'mass_boss'
      ? 104
      : mood === 'luxury_suspense'
      ? 92
      : mood === 'grand_reveal'
      ? 96
      : 82;
  const stepDur = 60 / bpm / 4;
  const totalSteps = Math.ceil(totalDurationSec / stepDur);

  for (let s = 0; s < totalSteps; s++) {
    const t = startTimeOffsetSec + s * stepDur;
    if (t > startTimeOffsetSec + totalDurationSec) break;
    scheduleBgmStep(audioCtx, bgmGain, noiseBuffer, s, t, mood);
  }

  // Add subtle cinema bass-drop transition impacts on every scene cut
  sceneStartTimes.forEach((sceneStart, idx) => {
    if (idx === 0) return;
    triggerSceneTransitionSfx(audioCtx, destination, startTimeOffsetSec + sceneStart, 0.34);
  });
}
