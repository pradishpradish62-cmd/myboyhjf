import React from 'react';
import { Loader2, Plus, RefreshCw, Trash2, Volume2 } from 'lucide-react';
import {
  CAMERA_MOTION_LABELS,
  CHARACTER_CAST_LABELS,
  CameraMotion,
  CharacterCast,
  CharacterProfile,
  MOTIF_PALETTES,
  Scene,
  VISUAL_MOTIF_LABELS,
  VisualMotif,
  VoiceTimbre,
} from '../types/video';
import { getSceneStartTime } from '../utils/videoLogic';
import { resolveSceneVoiceSettings, TIMBRE_PRESET_LABELS } from '../utils/voiceEngine';

interface StoryboardEditorProps {
  scenes: Scene[];
  characters?: CharacterProfile[];
  selectedSceneId: string;
  onSelectScene: (sceneId: string, startTimeSec: number) => void;
  onUpdateScene: (sceneId: string, patch: Partial<Scene>) => void;
  onAddScene: () => void;
  onDeleteScene: (sceneId: string) => void;
  onRegenerateVoice: (sceneId: string) => void;
  includeVoiceover: boolean;
  includeCaptions?: boolean;
}

const TIMBRE_PITCH_DEFAULTS: Record<VoiceTimbre, { pitch: number; rate: number }> = {
  deep_bass: { pitch: -4.8, rate: 0.92 },
  elder_gravel: { pitch: -3.2, rate: 0.94 },
  warm_baritone: { pitch: -1.8, rate: 1.0 },
  story_narrator: { pitch: 0.0, rate: 1.0 },
  crisp_vip: { pitch: 1.6, rate: 1.01 },
  warm_female: { pitch: 3.4, rate: 1.02 },
  bright_youth: { pitch: 5.4, rate: 1.1 },
};

export const StoryboardEditor: React.FC<StoryboardEditorProps> = ({
  scenes,
  characters,
  selectedSceneId,
  onSelectScene,
  onUpdateScene,
  onAddScene,
  onDeleteScene,
  onRegenerateVoice,
  includeVoiceover,
  includeCaptions = false,
}) => {
  const activeScene = scenes.find((s) => s.id === selectedSceneId) || scenes[0];

  if (!activeScene) return null;

  const activeVoice = resolveSceneVoiceSettings(activeScene, characters);

  const handleMotifChange = (motif: VisualMotif) => {
    const palette = MOTIF_PALETTES[motif];
    onUpdateScene(activeScene.id, {
      visualMotif: motif,
      bgFrom: palette.bgFrom,
      bgTo: palette.bgTo,
      accentColor: palette.accentColor,
    });
  };

  return (
    <section
      id="storyboard"
      aria-labelledby="storyboard-heading"
      className="rounded-xl border border-[#232630] bg-[#13151B] p-5 sm:p-6"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="storyboard-heading" className="font-display text-lg font-semibold text-white">
            Scene-by-Scene Storyboard ({scenes.length} Scenes)
          </h2>
          <p className="text-sm text-zinc-400">
            Click any scene to jump there and customize its character, dialogue, background, or timing.
          </p>
        </div>
        <button
          type="button"
          onClick={onAddScene}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#2A2E39] bg-[#181B23] px-3.5 py-2 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-500 hover:text-white whitespace-nowrap cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Add Scene</span>
        </button>
      </div>

      {characters && characters.length > 0 && (
        <div
          aria-label="Character voice cast"
          className="mb-4 grid grid-cols-1 gap-2 rounded-lg border border-[#232630] bg-[#0B0C0F] p-3 sm:grid-cols-2 lg:grid-cols-3"
        >
          {characters.map((char) => (
            <div
              key={char.characterId}
              className="flex items-start justify-between gap-2 rounded-md border border-[#1E222D] bg-[#12151C] px-3 py-2"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                  <span className="font-mono text-[10px] text-amber-400">
                    {char.characterId}
                  </span>
                  <span className="truncate">{char.name}</span>
                </div>
                <p className="mt-0.5 line-clamp-1 text-[11px] text-zinc-400">
                  {char.voiceProfile}
                </p>
              </div>
              <span className="shrink-0 font-mono text-[10px] text-zinc-400 tabular-nums">
                {char.pitchSemitones >= 0 ? `+${char.pitchSemitones}` : char.pitchSemitones}st
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Horizontal / Grid Scene Strip */}
      <div className="grid max-h-[340px] grid-cols-1 gap-3 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-4">
        {scenes.map((scene, idx) => {
          const isSelected = scene.id === activeScene.id;
          const startSec = getSceneStartTime(scenes, idx);
          const sceneVoice = resolveSceneVoiceSettings(scene, characters);
          return (
            <button
              key={scene.id}
              type="button"
              onClick={() => onSelectScene(scene.id, startSec)}
              className={`group flex flex-col items-start rounded-lg border p-3.5 text-left transition-colors cursor-pointer ${
                isSelected
                  ? 'border-amber-500 bg-[#1A1D26]'
                  : 'border-[#232630] bg-[#0E1015] hover:border-zinc-600'
              }`}
            >
              <div
                className="mb-2.5 h-2 w-full rounded-sm"
                style={{
                  background: `linear-gradient(90deg, ${scene.bgFrom}, ${scene.accentColor})`,
                }}
              />
              <div className="flex w-full items-center justify-between gap-2 text-xs text-zinc-400 font-mono tabular-nums">
                <span>Scene {String(idx + 1).padStart(2, '0')}</span>
                <span>{scene.durationSec}s</span>
              </div>
              <p className="mt-1 line-clamp-1 font-display text-sm font-semibold text-white">
                {scene.headline}
              </p>
              <p className="mt-1 line-clamp-2 text-xs text-zinc-400">
                {scene.speaker ? `${scene.speaker}: ` : ''}
                {scene.narration || scene.caption}
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500">
                <span>{VISUAL_MOTIF_LABELS[scene.visualMotif]}</span>
                {includeVoiceover && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[10px] text-amber-300/90">
                      {sceneVoice.characterId} ({sceneVoice.pitchSemitones >= 0 ? '+' : ''}
                      {sceneVoice.pitchSemitones.toFixed(1)}st)
                    </span>
                  </>
                )}
                {scene.audioBase64 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-emerald-400">
                      <Volume2 className="h-3 w-3" aria-hidden="true" />
                      Voice ready
                    </span>
                  </>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected Scene Detail Form */}
      <div className="mt-5 border-t border-[#232630] pt-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-sm font-semibold text-zinc-200">
            Editing Scene {scenes.findIndex((s) => s.id === activeScene.id) + 1}: {activeScene.headline}
          </h3>
          <div className="flex items-center gap-2">
            {includeVoiceover && (
              <button
                type="button"
                onClick={() => onRegenerateVoice(activeScene.id)}
                disabled={activeScene.audioStatus === 'loading'}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#2A2E39] bg-[#181B23] px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-500 disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                {activeScene.audioStatus === 'loading' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Refresh Voiceover</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onDeleteScene(activeScene.id)}
              disabled={scenes.length <= 1}
              aria-label={`Delete Scene ${scenes.findIndex((s) => s.id === activeScene.id) + 1}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2A2E39] bg-[#181B23] px-3 py-1.5 text-xs font-medium text-rose-300 transition-colors hover:border-rose-500/50 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Remove</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div>
            <label htmlFor="scene-headline-input" className="mb-1.5 block text-xs font-medium text-zinc-300">
              On-screen headline
            </label>
            <input
              id="scene-headline-input"
              type="text"
              value={activeScene.headline}
              onChange={(e) => onUpdateScene(activeScene.id, { headline: e.target.value })}
              className="w-full rounded-lg border border-[#2A2E39] bg-[#0B0C0F] px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="scene-character-select" className="mb-1.5 block text-xs font-medium text-zinc-300">
              Animated character on stage
            </label>
            <select
              id="scene-character-select"
              value={activeScene.character || 'none'}
              onChange={(e) =>
                onUpdateScene(activeScene.id, { character: e.target.value as CharacterCast })
              }
              className="w-full rounded-lg border border-[#2A2E39] bg-[#0B0C0F] px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
            >
              {(Object.keys(CHARACTER_CAST_LABELS) as CharacterCast[]).map((cast) => (
                <option key={cast} value={cast}>
                  {CHARACTER_CAST_LABELS[cast]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="scene-motif-select" className="mb-1.5 block text-xs font-medium text-zinc-300">
              Visual background scene
            </label>
            <select
              id="scene-motif-select"
              value={activeScene.visualMotif}
              onChange={(e) => handleMotifChange(e.target.value as VisualMotif)}
              className="w-full rounded-lg border border-[#2A2E39] bg-[#0B0C0F] px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
            >
              {(Object.keys(VISUAL_MOTIF_LABELS) as VisualMotif[]).map((motif) => (
                <option key={motif} value={motif}>
                  {VISUAL_MOTIF_LABELS[motif]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="scene-speaker-input" className="mb-1.5 block text-xs font-medium text-zinc-300">
              Speaking character
            </label>
            <input
              id="scene-speaker-input"
              type="text"
              value={activeScene.speaker || ''}
              onChange={(e) => onUpdateScene(activeScene.id, { speaker: e.target.value })}
              placeholder="e.g. Tiger Boss, Cool Kid, White Lion"
              className="w-full rounded-lg border border-[#2A2E39] bg-[#0B0C0F] px-3 py-2 text-sm text-white placeholder-zinc-600 focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:col-span-2">
            <div>
              <label htmlFor="scene-voice-timbre-select" className="mb-1.5 block text-xs font-medium text-zinc-300">
                Character voice tone
              </label>
              <select
                id="scene-voice-timbre-select"
                value={activeVoice.timbre}
                onChange={(e) => {
                  const nextTimbre = e.target.value as VoiceTimbre;
                  const preset = TIMBRE_PITCH_DEFAULTS[nextTimbre];
                  onUpdateScene(activeScene.id, {
                    voiceOverride: {
                      ...activeScene.voiceOverride,
                      timbre: nextTimbre,
                      pitchSemitones: preset.pitch,
                      speakingRate: preset.rate,
                    },
                  });
                }}
                className="w-full rounded-lg border border-[#2A2E39] bg-[#0B0C0F] px-2.5 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
              >
                {(Object.keys(TIMBRE_PRESET_LABELS) as VoiceTimbre[]).map((timbre) => (
                  <option key={timbre} value={timbre}>
                    {TIMBRE_PRESET_LABELS[timbre]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="scene-motion-select" className="mb-1.5 block text-xs font-medium text-zinc-300">
                Camera motion
              </label>
              <select
                id="scene-motion-select"
                value={activeScene.cameraMotion}
                onChange={(e) =>
                  onUpdateScene(activeScene.id, {
                    cameraMotion: e.target.value as CameraMotion,
                  })
                }
                className="w-full rounded-lg border border-[#2A2E39] bg-[#0B0C0F] px-2.5 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
              >
                {(Object.keys(CAMERA_MOTION_LABELS) as CameraMotion[]).map((motion) => (
                  <option key={motion} value={motion}>
                    {CAMERA_MOTION_LABELS[motion]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="scene-duration-input" className="mb-1.5 block text-xs font-medium text-zinc-300">
                Duration ({activeScene.durationSec}s)
              </label>
              <input
                id="scene-duration-input"
                type="range"
                min={3}
                max={12}
                step={1}
                value={activeScene.durationSec}
                onChange={(e) =>
                  onUpdateScene(activeScene.id, { durationSec: Number(e.target.value) })
                }
                className="mt-2.5 h-1.5 w-full cursor-pointer accent-amber-500"
              />
            </div>
          </div>

          <div className={includeCaptions ? 'lg:col-span-2' : 'lg:col-span-3'}>
            <label htmlFor="scene-narration-input" className="mb-1.5 block text-xs font-medium text-zinc-300">
              Spoken narration / dialogue
            </label>
            <textarea
              id="scene-narration-input"
              rows={2}
              value={activeScene.narration}
              onChange={(e) =>
                onUpdateScene(activeScene.id, {
                  narration: e.target.value,
                  audioBase64: undefined,
                  audioStatus: 'idle',
                })
              }
              className="w-full rounded-lg border border-[#2A2E39] bg-[#0B0C0F] px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
            />
          </div>

          {includeCaptions && (
            <div>
              <label htmlFor="scene-caption-input" className="mb-1.5 block text-xs font-medium text-zinc-300">
                On-screen subtitle caption
              </label>
              <textarea
                id="scene-caption-input"
                rows={2}
                value={activeScene.caption}
                onChange={(e) => onUpdateScene(activeScene.id, { caption: e.target.value })}
                className="w-full rounded-lg border border-[#2A2E39] bg-[#0B0C0F] px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
              />
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
