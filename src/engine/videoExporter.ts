import { VideoProject } from '../types/video';
import {
  calculateTotalDuration,
  computeMouthSyncState,
  getActiveSceneAtTime,
  getDimensions,
  getSceneStartTime,
} from '../utils/videoLogic';
import { renderFrame } from './canvasRenderer';
import { preloadCinemaPlates } from './cinemaAssets';
import {
  attachCharacterTimbreChain,
  processAudioBufferForCharacter,
  resolveSceneVoiceSettings,
} from '../utils/voiceEngine';
import {
  createVoiceMasteringBus,
  scheduleCinemaScoreForExport,
} from '../utils/cinemaAudioEngine';

export interface ExportResult {
  blob: Blob;
  url: string;
  mimeType: string;
  filename: string;
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function getSupportedMimeType(): string {
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9',
    'video/webm',
  ];
  for (const candidate of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(candidate)) {
      return candidate;
    }
  }
  return 'video/webm';
}

export async function exportProjectToWebM(
  project: VideoProject,
  onProgress: (percent: number) => void,
  signal?: AbortSignal,
): Promise<ExportResult> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Video recording is not supported in this browser.');
  }

  // Ensure all 8K cinema plates are decoded before frame recording begins
  await preloadCinemaPlates();

  const { width, height } = getDimensions(project.aspectRatio, project.resolution);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize video rendering canvas.');
  }

  const totalDuration = Math.max(2, calculateTotalDuration(project.scenes));
  const fps = 30;
  const videoStream = canvas.captureStream(fps);
  const activeBgmMood =
    project.includeBgm !== false && project.bgmMood !== 'none'
      ? project.bgmMood || 'mass_boss'
      : 'none';

  // Mix studio-mastered scene voiceover audio + Cinema BGM + bass-drop SFX into the MediaRecorder stream
  let audioCtx: AudioContext | null = null;
  const scheduledSources: AudioBufferSourceNode[] = [];

  try {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
      const destination = audioCtx.createMediaStreamDestination();
      const voiceMaster = createVoiceMasteringBus(audioCtx, destination);
      const exportAudioStart = audioCtx.currentTime + 0.08;

      if (activeBgmMood !== 'none') {
        const sceneStartTimes = project.scenes.map((_, idx) =>
          getSceneStartTime(project.scenes, idx),
        );
        scheduleCinemaScoreForExport(audioCtx, destination, {
          mood: activeBgmMood,
          totalDurationSec: totalDuration,
          sceneStartTimes,
          startTimeOffsetSec: exportAudioStart,
        });
      }

      if (project.includeVoiceover) {
        for (let i = 0; i < project.scenes.length; i++) {
          const scene = project.scenes[i];
          if (scene.audioBase64) {
            try {
              const buffer = await audioCtx.decodeAudioData(base64ToArrayBuffer(scene.audioBase64));
              const voiceSettings = resolveSceneVoiceSettings(
                scene,
                project.characters,
                project.voiceName,
              );
              const sculpted = processAudioBufferForCharacter(audioCtx, buffer, voiceSettings);
              const source = audioCtx.createBufferSource();
              source.buffer = sculpted;
              attachCharacterTimbreChain(audioCtx, source, voiceSettings.timbre, voiceMaster.input);
              const startOffset = getSceneStartTime(project.scenes, i);
              source.start(exportAudioStart + startOffset);
              scheduledSources.push(source);
            } catch {
              // Skip invalid audio buffer cleanly without aborting video export
            }
          }
        }
      }

      // Add a soft silent/ambient bed so audio track stays continuous
      const silentGain = audioCtx.createGain();
      silentGain.gain.value = 0.0001;
      const osc = audioCtx.createOscillator();
      osc.connect(silentGain);
      silentGain.connect(destination);
      osc.start();
      osc.stop(exportAudioStart + totalDuration + 0.5);

      const audioTracks = destination.stream.getAudioTracks();
      if (audioTracks.length > 0) {
        videoStream.addTrack(audioTracks[0]);
      }
    }
  } catch {
    // Fallback to video-only stream if Web Audio is unavailable
  }

  const mimeType = getSupportedMimeType();
  const chunks: Blob[] = [];
  const recorder = new MediaRecorder(videoStream, {
    mimeType,
    videoBitsPerSecond: project.resolution === '1080p' ? 6_000_000 : 3_500_000,
  });

  const recordingFinished = new Promise<Blob>((resolve, reject) => {
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunks.push(ev.data);
      }
    };
    recorder.onerror = () => {
      reject(new Error('Video recording encountered an unexpected error.'));
    };
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: mimeType }));
    };
  });

  // Render first frame before starting recorder
  const firstFrame = getActiveSceneAtTime(project.scenes, 0);
  if (firstFrame) {
    const firstMouth = computeMouthSyncState({
      text: firstFrame.scene.narration || firstFrame.scene.caption,
      language: project.language,
      elapsedSec: firstFrame.sceneElapsedSec,
      durationSec: firstFrame.scene.durationSec,
      isPlaying: true,
      voiceActive: project.includeVoiceover,
    });
    renderFrame(
      ctx,
      width,
      height,
      firstFrame,
      project.scenes.length,
      project.includeCaptions,
      firstMouth,
      { isPlaying: true, bgmMood: activeBgmMood },
    );
  }

  recorder.start(250);
  const startMs = performance.now();

  await new Promise<void>((resolve, reject) => {
    const step = () => {
      if (signal?.aborted) {
        try {
          recorder.stop();
        } catch {
          // ignore
        }
        reject(new Error('Export cancelled.'));
        return;
      }

      const elapsedSec = (performance.now() - startMs) / 1000;
      const clampedSec = Math.min(elapsedSec, totalDuration);
      const frame = getActiveSceneAtTime(project.scenes, clampedSec);
      if (frame) {
        const frameMouth = computeMouthSyncState({
          text: frame.scene.narration || frame.scene.caption,
          language: project.language,
          elapsedSec: frame.sceneElapsedSec,
          durationSec: frame.scene.durationSec,
          isPlaying: true,
          voiceActive: project.includeVoiceover,
        });
        renderFrame(
          ctx,
          width,
          height,
          frame,
          project.scenes.length,
          project.includeCaptions,
          frameMouth,
          { isPlaying: true, bgmMood: activeBgmMood },
        );
      }

      const pct = Math.min(99, Math.round((clampedSec / totalDuration) * 100));
      onProgress(pct);

      if (elapsedSec >= totalDuration) {
        onProgress(100);
        resolve();
        return;
      }
      requestAnimationFrame(step);
    };

    requestAnimationFrame(step);
  });

  if (recorder.state !== 'inactive') {
    recorder.stop();
  }

  const blob = await recordingFinished;
  scheduledSources.forEach((src) => {
    try {
      src.stop();
    } catch {
      // ignore
    }
  });
  if (audioCtx) {
    await audioCtx.close().catch(() => {});
  }

  const safeSlug = project.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 48);

  return {
    blob,
    url: URL.createObjectURL(blob),
    mimeType,
    filename: `${safeSlug || 'clarityreel-video'}.webm`,
  };
}
