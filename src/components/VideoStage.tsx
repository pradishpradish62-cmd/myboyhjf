import React, { useEffect, useRef, useState } from 'react';
import {
  Captions,
  ChevronLeft,
  ChevronRight,
  Download,
  Maximize2,
  Music,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { VideoProject } from '../types/video';
import {
  calculateTotalDuration,
  computeMouthSyncState,
  formatTimecode,
  getActiveSceneAtTime,
  getDimensions,
  getSceneStartTime,
  getSpeechLanguageCode,
} from '../utils/videoLogic';
import {
  attachCharacterTimbreChain,
  processAudioBufferForCharacter,
  resolveSceneVoiceSettings,
} from '../utils/voiceEngine';
import {
  CinemaBgmController,
  createVoiceMasteringBus,
  startCinemaBgmLoop,
  triggerSceneTransitionSfx,
  VoiceMasteringBus,
} from '../utils/cinemaAudioEngine';
import { subscribeCinemaPlatesLoaded } from '../engine/cinemaAssets';
import { renderFrame } from '../engine/canvasRenderer';

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function base64ToBlobUrl(base64: string, mime: string): string {
  const bytes = new Uint8Array(base64ToArrayBuffer(base64));
  const blob = new Blob([bytes], { type: mime });
  return URL.createObjectURL(blob);
}

interface VideoStageProps {
  project: VideoProject;
  currentTimeSec: number;
  isPlaying: boolean;
  onTimeChange: (time: number) => void;
  onTogglePlay: () => void;
  onRestart: () => void;
  onToggleCaptions: () => void;
  onToggleBgm: () => void;
  onToggleSound: () => void;
  onOpenExport: () => void;
  onEnsureSceneVoice?: (sceneId: string) => void;
  soundMuted: boolean;
}

export const VideoStage: React.FC<VideoStageProps> = ({
  project,
  currentTimeSec,
  isPlaying,
  onTimeChange,
  onTogglePlay,
  onRestart,
  onToggleCaptions,
  onToggleBgm,
  onToggleSound,
  onOpenExport,
  onEnsureSceneVoice,
  soundMuted,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const voiceMasterRef = useRef<VoiceMasteringBus | null>(null);
  const bgmCtrlRef = useRef<CinemaBgmController | null>(null);
  const lastSfxSceneKeyRef = useRef<string | null>(null);
  const bufferSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const audioBlobUrlRef = useRef<string | null>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const speechTimerRef = useRef<number | null>(null);
  const lastSpokenKeyRef = useRef<string | null>(null);
  const [fontsLoaded, setFontsLoaded] = useState(false);
  const [platesTick, setPlatesTick] = useState(0);
  const [audioBlocked, setAudioBlocked] = useState(false);

  const bgmEnabled = project.includeBgm !== false && project.bgmMood !== 'none';
  const activeBgmMood = bgmEnabled ? project.bgmMood || 'mass_boss' : 'none';

  useEffect(() => {
    const unsub = subscribeCinemaPlatesLoaded(() => {
      setPlatesTick((v) => v + 1);
    });
    return unsub;
  }, []);

  useEffect(() => {
    let active = true;
    if (typeof document !== 'undefined' && 'fonts' in document) {
      Promise.allSettled([
        document.fonts.load('700 32px "Noto Sans Tamil"', 'தமிழ்'),
        document.fonts.load('500 20px "Noto Sans Tamil"', 'தமிழ்'),
        document.fonts.ready,
      ]).then(() => {
        if (active) setFontsLoaded(true);
      });
    }
    return () => {
      active = false;
    };
  }, []);

  const speechStatusRef = useRef<{
    sceneKey: string;
    isSpeaking: boolean;
    ended: boolean;
    activeWord?: string;
    lastBoundaryMs?: number;
  }>({
    sceneKey: '',
    isSpeaking: false,
    ended: false,
  });

  const totalDuration = Math.max(2, calculateTotalDuration(project.scenes));
  const activeFrame = getActiveSceneAtTime(project.scenes, currentTimeSec);
  const activeSceneIndex = activeFrame?.sceneIndex ?? 0;

  const activeSceneKey = activeFrame ? `${project.id}:${activeFrame.scene.id}` : '';
  const liveSpeechHint =
    activeFrame && speechStatusRef.current.sceneKey === activeSceneKey
      ? {
          isSpeaking: speechStatusRef.current.isSpeaking,
          ended: speechStatusRef.current.ended,
          activeWord: speechStatusRef.current.activeWord,
          timeSinceBoundarySec: speechStatusRef.current.lastBoundaryMs
            ? (performance.now() - speechStatusRef.current.lastBoundaryMs) / 1000
            : undefined,
        }
      : undefined;

  const mouthSync = activeFrame
    ? computeMouthSyncState({
        text: activeFrame.scene.narration || activeFrame.scene.caption,
        language: project.language,
        elapsedSec: activeFrame.sceneElapsedSec,
        durationSec: activeFrame.scene.durationSec,
        isPlaying,
        voiceActive: project.includeVoiceover && !soundMuted,
        speechHint: liveSpeechHint,
      })
    : { open: 0, round: 0, isSpeaking: false };

  // Render current frame onto canvas whenever time, project, or captions change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !activeFrame) return;

    const { width, height } = getDimensions(project.aspectRatio, project.resolution);
    // Use crisp preview resolution capped cleanly for 60fps UI responsiveness
    const previewScale = project.resolution === '1080p' ? 0.67 : 0.85;
    const renderW = Math.round(width * previewScale);
    const renderH = Math.round(height * previewScale);

    if (canvas.width !== renderW || canvas.height !== renderH) {
      canvas.width = renderW;
      canvas.height = renderH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    renderFrame(
      ctx,
      renderW,
      renderH,
      activeFrame,
      project.scenes.length,
      project.includeCaptions,
      mouthSync,
      { isPlaying, bgmMood: activeBgmMood },
    );
  }, [project, currentTimeSec, activeFrame, mouthSync, fontsLoaded, platesTick, isPlaying, activeBgmMood]);

  // Cinema BGM score loop + sidechain ducking + scene transition bass-drop SFX
  useEffect(() => {
    if (!isPlaying || soundMuted || !bgmEnabled) {
      if (bgmCtrlRef.current) {
        bgmCtrlRef.current.stop();
        bgmCtrlRef.current = null;
      }
      if (!isPlaying) {
        lastSfxSceneKeyRef.current = null;
      }
      return;
    }

    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;

    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      audioCtxRef.current = new AudioContextClass();
      voiceMasterRef.current = null;
    }
    const audioCtx = audioCtxRef.current;
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume().catch(() => {});
    }

    if (!bgmCtrlRef.current) {
      bgmCtrlRef.current = startCinemaBgmLoop(audioCtx, audioCtx.destination, activeBgmMood);
    } else {
      bgmCtrlRef.current.setMood(activeBgmMood);
    }

    return () => {
      // Stopped when playback pauses or sound mutes
    };
  }, [isPlaying, soundMuted, bgmEnabled, activeBgmMood]);

  // Smoothly duck Cinema BGM beneath active character speech
  useEffect(() => {
    bgmCtrlRef.current?.setDucking(mouthSync.isSpeaking);
  }, [mouthSync.isSpeaking]);

  // Trigger punchy bass-drop transition SFX when moving into a new scene during playback
  useEffect(() => {
    if (!isPlaying || soundMuted || !bgmEnabled || !activeFrame) return;
    const key = `${project.id}:${activeFrame.scene.id}`;
    if (lastSfxSceneKeyRef.current && lastSfxSceneKeyRef.current !== key) {
      const audioCtx = audioCtxRef.current;
      if (audioCtx && audioCtx.state === 'running') {
        triggerSceneTransitionSfx(audioCtx, audioCtx.destination, audioCtx.currentTime, 0.36);
      }
    }
    lastSfxSceneKeyRef.current = key;
  }, [isPlaying, soundMuted, bgmEnabled, project.id, activeFrame?.scene.id]);

  // Sync voiceover audio playback with active scene (Per-character Web Audio pitch+timbre DSP first, SpeechSynthesis fallback)
  useEffect(() => {
    let effectCancelled = false;

    const stopAllAudio = () => {
      if (speechTimerRef.current !== null) {
        window.clearTimeout(speechTimerRef.current);
        speechTimerRef.current = null;
      }
      if (bufferSourceRef.current) {
        try {
          bufferSourceRef.current.onended = null;
          bufferSourceRef.current.stop();
          bufferSourceRef.current.disconnect();
        } catch {
          // ignore
        }
        bufferSourceRef.current = null;
      }
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (audioBlobUrlRef.current) {
        URL.revokeObjectURL(audioBlobUrlRef.current);
        audioBlobUrlRef.current = null;
      }
      utteranceRef.current = null;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }
    };

    if (!isPlaying || soundMuted || !project.includeVoiceover || !activeFrame) {
      stopAllAudio();
      setAudioBlocked(false);
      speechStatusRef.current = { sceneKey: '', isSpeaking: false, ended: false };
      if (!isPlaying) {
        lastSpokenKeyRef.current = null;
      }
      return;
    }

    const scene = activeFrame.scene;
    const voiceSettings = resolveSceneVoiceSettings(scene, project.characters, project.voiceName);
    const sceneKey = `${project.id}:${scene.id}`;
    const hasAudioData = Boolean(scene.audioBase64);
    const voiceSig = `${voiceSettings.characterId}:${voiceSettings.pitchSemitones.toFixed(1)}:${voiceSettings.timbre}`;
    const playbackToken = `${sceneKey}:${voiceSig}:${hasAudioData ? 'audio' : 'tts'}`;

    // If this scene doesn't have synthesized audio yet, request it on-demand immediately
    if (!hasAudioData && scene.audioStatus !== 'loading' && scene.audioStatus !== 'unavailable') {
      onEnsureSceneVoice?.(scene.id);
    }

    if (lastSpokenKeyRef.current === playbackToken) {
      return;
    }

    lastSpokenKeyRef.current = playbackToken;
    stopAllAudio();
    speechStatusRef.current = {
      sceneKey,
      isSpeaking: false,
      ended: false,
    };

    if (scene.audioBase64) {
      const audioBase64 = scene.audioBase64;
      const mime = scene.audioMimeType || 'audio/mpeg';
      const offsetSec = Math.min(activeFrame.sceneElapsedSec, 0.35);

      const playViaHtmlAudioFallback = () => {
        if (effectCancelled) return;
        try {
          const url = base64ToBlobUrl(audioBase64, mime);
          audioBlobUrlRef.current = url;
          const audio = new Audio(url);
          audio.volume = 1;
          // Shift pitch via playbackRate when Web Audio decode isn't used
          const pitchRate = Math.pow(2, voiceSettings.pitchSemitones / 12);
          audio.playbackRate = Math.max(0.76, Math.min(1.38, pitchRate * 0.98));
          if ('preservesPitch' in audio) {
            (audio as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = false;
          }
          audio.currentTime = offsetSec;
          audio.onplay = () => {
            setAudioBlocked(false);
            speechStatusRef.current = { sceneKey, isSpeaking: true, ended: false };
          };
          audio.onended = () => {
            speechStatusRef.current = { sceneKey, isSpeaking: false, ended: true };
          };
          audio.onerror = () => {
            speechStatusRef.current = { sceneKey, isSpeaking: false, ended: false };
          };
          audioRef.current = audio;
          audio.play().catch(() => {
            setAudioBlocked(true);
          });
        } catch {
          // ignore
        }
      };

      const startWebAudio = async () => {
        try {
          const AudioContextClass =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (!AudioContextClass) {
            playViaHtmlAudioFallback();
            return;
          }

          if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
            audioCtxRef.current = new AudioContextClass();
          }
          const audioCtx = audioCtxRef.current;

          if (audioCtx.state === 'suspended') {
            await audioCtx.resume().catch(() => {});
          }
          if (effectCancelled) return;

          if (audioCtx.state === 'suspended') {
            playViaHtmlAudioFallback();
            return;
          }

          const decoded = await audioCtx.decodeAudioData(base64ToArrayBuffer(audioBase64));
          if (effectCancelled) return;

          const sculpted = processAudioBufferForCharacter(audioCtx, decoded, voiceSettings);
          const source = audioCtx.createBufferSource();
          source.buffer = sculpted;
          if (!voiceMasterRef.current) {
            voiceMasterRef.current = createVoiceMasteringBus(audioCtx, audioCtx.destination);
          }
          attachCharacterTimbreChain(
            audioCtx,
            source,
            voiceSettings.timbre,
            voiceMasterRef.current.input,
          );

          source.onended = () => {
            if (speechStatusRef.current.sceneKey === sceneKey) {
              speechStatusRef.current = { sceneKey, isSpeaking: false, ended: true };
            }
          };

          bufferSourceRef.current = source;
          setAudioBlocked(false);
          speechStatusRef.current = { sceneKey, isSpeaking: true, ended: false };
          source.start(0, Math.min(offsetSec, Math.max(0, sculpted.duration - 0.1)));
        } catch {
          playViaHtmlAudioFallback();
        }
      };

      void startWebAudio();
      return () => {
        effectCancelled = true;
      };
    }

    // Only speak via browser SpeechSynthesis if server audio is unavailable (or failed)
    if (
      scene.audioStatus === 'unavailable' &&
      scene.narration &&
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof SpeechSynthesisUtterance !== 'undefined'
    ) {
      speechTimerRef.current = window.setTimeout(() => {
        try {
          const utterance = new SpeechSynthesisUtterance(scene.narration);
          utteranceRef.current = utterance;
          const langCode = getSpeechLanguageCode(project.language);
          const voices = window.speechSynthesis.getVoices?.() || [];
          const langPrefix = langCode.split('-')[0].toLowerCase();
          const matchedVoice =
            voices.find((v) => v.lang.toLowerCase() === langCode.toLowerCase()) ||
            voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix));
          if (matchedVoice) {
            utterance.voice = matchedVoice;
            utterance.lang = matchedVoice.lang;
          } else {
            utterance.lang = langCode;
          }

          const speakerLower = (scene.speaker || '').toLowerCase();
          if (
            speakerLower.includes('kid') ||
            speakerLower.includes('chhota') ||
            speakerLower.includes('kutty') ||
            speakerLower.includes('குட்டி')
          ) {
            utterance.pitch = 1.28;
            utterance.rate = 1.02;
          } else if (
            speakerLower.includes('bull') ||
            speakerLower.includes('kaalai') ||
            speakerLower.includes('காளை')
          ) {
            utterance.pitch = 0.76;
            utterance.rate = 0.9;
          } else if (
            speakerLower.includes('white lion') ||
            speakerLower.includes('vellai') ||
            speakerLower.includes('வெள்ளை')
          ) {
            utterance.pitch = 0.86;
            utterance.rate = 0.94;
          } else {
            utterance.pitch = 0.96;
            utterance.rate = 0.97;
          }

          utterance.onstart = () => {
            if (speechStatusRef.current.sceneKey === sceneKey) {
              speechStatusRef.current.isSpeaking = true;
              speechStatusRef.current.ended = false;
            }
          };
          utterance.onboundary = (ev) => {
            if (speechStatusRef.current.sceneKey === sceneKey) {
              const len = ev.charLength || 6;
              speechStatusRef.current.isSpeaking = true;
              speechStatusRef.current.activeWord = scene.narration.slice(
                ev.charIndex,
                ev.charIndex + len,
              );
              speechStatusRef.current.lastBoundaryMs = performance.now();
            }
          };
          utterance.onend = () => {
            if (speechStatusRef.current.sceneKey === sceneKey) {
              speechStatusRef.current.isSpeaking = false;
              speechStatusRef.current.ended = true;
            }
            utteranceRef.current = null;
          };
          utterance.onerror = () => {
            if (speechStatusRef.current.sceneKey === sceneKey) {
              speechStatusRef.current.isSpeaking = false;
            }
            utteranceRef.current = null;
          };

          window.speechSynthesis.resume();
          window.speechSynthesis.speak(utterance);
        } catch {
          // Ignore speech synthesis errors
        }
      }, 65);
    }
  }, [
    isPlaying,
    soundMuted,
    project.includeVoiceover,
    project.id,
    project.language,
    project.characters,
    project.voiceName,
    activeFrame,
    onEnsureSceneVoice,
  ]);

  useEffect(() => {
    return () => {
      if (speechTimerRef.current !== null) {
        window.clearTimeout(speechTimerRef.current);
      }
      if (bufferSourceRef.current) {
        try {
          bufferSourceRef.current.stop();
          bufferSourceRef.current.disconnect();
        } catch {
          // ignore
        }
      }
      if (bgmCtrlRef.current) {
        bgmCtrlRef.current.stop();
        bgmCtrlRef.current = null;
      }
      if (voiceMasterRef.current) {
        voiceMasterRef.current.disconnect();
        voiceMasterRef.current = null;
      }
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {});
      }
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (audioBlobUrlRef.current) {
        URL.revokeObjectURL(audioBlobUrlRef.current);
        audioBlobUrlRef.current = null;
      }
      utteranceRef.current = null;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const handleFullscreen = () => {
    const el = stageRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      el.requestFullscreen?.().catch(() => {});
    }
  };

  const handleScrub = (e: React.ChangeEvent<HTMLInputElement>) => {
    lastSpokenKeyRef.current = null;
    onTimeChange(Number(e.target.value));
  };

  const handleEnableAudioClick = () => {
    setAudioBlocked(false);
    if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
      void audioCtxRef.current.resume().then(() => {
        lastSpokenKeyRef.current = null;
      });
    }
    if (audioRef.current) {
      audioRef.current
        .play()
        .then(() => {
          setAudioBlocked(false);
        })
        .catch(() => {
          setAudioBlocked(true);
        });
    }
  };

  const activeVoiceSettings = activeFrame
    ? resolveSceneVoiceSettings(activeFrame.scene, project.characters, project.voiceName)
    : null;
  const isVertical = project.aspectRatio === '9:16';

  return (
    <section
      aria-label="Video preview player"
      className="flex h-full flex-col justify-between rounded-xl border border-[#232630] bg-[#13151B] p-4 sm:p-5"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate font-display text-lg font-semibold text-white">
            {project.title}
          </h2>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-zinc-400 font-mono tabular-nums">
            <span>{project.resolution === '1080p' ? '1080p Full HD' : '720p HD'}</span>
            <span aria-hidden="true">·</span>
            <span>{project.aspectRatio}</span>
            <span aria-hidden="true">·</span>
            <span>{formatTimecode(totalDuration)}</span>
            <span aria-hidden="true">·</span>
            <span>{project.scenes.length} Scenes</span>
            <span aria-hidden="true">·</span>
            <span>{project.language}</span>
          </div>
        </div>

        <button
          id="export-actions"
          type="button"
          onClick={onOpenExport}
          className="inline-flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-300 transition-colors hover:bg-amber-500/20 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Download Video</span>
        </button>
      </div>

      {/* Cinema Canvas Viewport */}
        <div
          ref={stageRef}
          data-playing={String(isPlaying)}
          data-scene-index={activeSceneIndex}
          data-mouth-open={mouthSync.open.toFixed(2)}
          data-speaking={String(mouthSync.isSpeaking)}
          data-audio-ready={String(Boolean(activeFrame?.scene.audioBase64))}
          data-audio-blocked={String(audioBlocked)}
          data-captions={String(project.includeCaptions)}
          data-bgm-enabled={String(bgmEnabled)}
          data-bgm-active={String(isPlaying && !soundMuted && bgmEnabled)}
          data-voice-id={activeVoiceSettings?.characterId || ''}
          data-voice-pitch={activeVoiceSettings ? activeVoiceSettings.pitchSemitones.toFixed(1) : '0.0'}
          className="relative flex w-full items-center justify-center overflow-hidden rounded-lg border border-[#232630] bg-[#07080A] p-2 sm:p-3"
        >
        <div
          className={`relative flex items-center justify-center overflow-hidden rounded-md shadow-2xl ${
            isVertical
              ? 'aspect-[9/16] h-[420px] sm:h-[480px] max-w-full'
              : 'aspect-video w-full max-h-[480px]'
          }`}
        >
          <canvas
            ref={canvasRef}
            data-testid="video-canvas"
            className="h-full w-full object-contain"
          />
          {audioBlocked && isPlaying && !soundMuted && (
            <button
              type="button"
              onClick={handleEnableAudioClick}
              className="absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-lg border border-amber-500/60 bg-[#0B0C0F]/90 px-3 py-1.5 text-xs font-semibold text-amber-300 shadow-lg hover:bg-amber-500 hover:text-zinc-950 transition-colors cursor-pointer"
            >
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Tap to Enable Voice</span>
            </button>
          )}
        </div>
      </div>

      {/* Transport & Scrubber */}
      <div className="mt-4 space-y-2.5">
        <div className="relative flex items-center">
          <label htmlFor="timeline-scrubber" className="sr-only">
            Video timeline position
          </label>
          <input
            id="timeline-scrubber"
            type="range"
            min={0}
            max={totalDuration}
            step={0.05}
            value={Math.min(currentTimeSec, totalDuration)}
            onChange={handleScrub}
            className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-[#252936] accent-amber-500"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Pause video' : 'Play video'}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-white px-3.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-zinc-200 whitespace-nowrap cursor-pointer"
            >
              {isPlaying ? (
                <>
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Play</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onRestart}
              aria-label="Restart video"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#2A2E39] bg-[#0E1015] text-zinc-300 transition-colors hover:border-zinc-500 hover:text-white cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            </button>

            <span className="ml-1 font-mono text-xs text-zinc-400 tabular-nums">
              {formatTimecode(currentTimeSec)} / {formatTimecode(totalDuration)}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="hidden sm:flex items-center gap-1 rounded-lg border border-[#2A2E39] bg-[#0E1015] p-0.5">
              <button
                type="button"
                disabled={activeSceneIndex <= 0}
                onClick={() => {
                  const prevIdx = Math.max(0, activeSceneIndex - 1);
                  lastSpokenKeyRef.current = null;
                  onTimeChange(getSceneStartTime(project.scenes, prevIdx));
                }}
                aria-label="Previous scene"
                className="inline-flex h-7 w-7 items-center justify-center rounded text-zinc-300 transition-colors hover:bg-[#181B23] hover:text-white disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              <label htmlFor="transport-scene-jump" className="sr-only">
                Jump to scene
              </label>
              <select
                id="transport-scene-jump"
                aria-label="Jump to scene"
                value={activeSceneIndex}
                onChange={(e) => {
                  const idx = Number(e.target.value);
                  lastSpokenKeyRef.current = null;
                  onTimeChange(getSceneStartTime(project.scenes, idx));
                }}
                className="h-7 rounded bg-transparent px-1.5 font-mono text-xs text-zinc-200 tabular-nums focus:outline-none cursor-pointer"
              >
                {project.scenes.map((scene, idx) => (
                  <option key={scene.id} value={idx} className="bg-[#13151B] text-zinc-100">
                    Scene {String(idx + 1).padStart(2, '0')} / {String(project.scenes.length).padStart(2, '0')}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={activeSceneIndex >= project.scenes.length - 1}
                onClick={() => {
                  const nextIdx = Math.min(project.scenes.length - 1, activeSceneIndex + 1);
                  lastSpokenKeyRef.current = null;
                  onTimeChange(getSceneStartTime(project.scenes, nextIdx));
                }}
                aria-label="Next scene"
                className="inline-flex h-7 w-7 items-center justify-center rounded text-zinc-300 transition-colors hover:bg-[#181B23] hover:text-white disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              onClick={onToggleBgm}
              aria-label={bgmEnabled ? 'Mute cinema BGM' : 'Enable cinema BGM'}
              aria-pressed={bgmEnabled}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer ${
                bgmEnabled
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                  : 'border-[#2A2E39] bg-[#0E1015] text-zinc-400 hover:text-white'
              }`}
            >
              <Music className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">BGM</span>
            </button>

            <button
              type="button"
              onClick={onToggleCaptions}
              aria-label={project.includeCaptions ? 'Hide captions' : 'Show captions'}
              aria-pressed={project.includeCaptions}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer ${
                project.includeCaptions
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                  : 'border-[#2A2E39] bg-[#0E1015] text-zinc-400 hover:text-white'
              }`}
            >
              <Captions className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Captions</span>
            </button>

            <button
              type="button"
              onClick={onToggleSound}
              aria-label={soundMuted ? 'Unmute voiceover' : 'Mute voiceover'}
              aria-pressed={!soundMuted}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                !soundMuted && project.includeVoiceover
                  ? 'border-[#2A2E39] bg-[#0E1015] text-zinc-200 hover:border-zinc-500'
                  : 'border-[#2A2E39] bg-[#0E1015] text-zinc-500 hover:text-zinc-300'
              }`}
            >
              {soundMuted || !project.includeVoiceover ? (
                <VolumeX className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={handleFullscreen}
              aria-label="Toggle fullscreen video"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#2A2E39] bg-[#0E1015] text-zinc-300 transition-colors hover:border-zinc-500 hover:text-white cursor-pointer"
            >
              <Maximize2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
