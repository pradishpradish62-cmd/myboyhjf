import React from 'react';
import { Loader2, Sparkles, Volume2 } from 'lucide-react';
import {
  AspectRatio,
  READING_STYLE_LABELS,
  ReadingStyle,
  ResolutionPreset,
  TargetDuration,
  VideoLanguage,
  VoiceName,
} from '../types/video';

interface CreationPanelProps {
  sourceText: string;
  onSourceTextChange: (val: string) => void;
  style: ReadingStyle;
  onStyleChange: (val: ReadingStyle) => void;
  language: VideoLanguage;
  onLanguageChange: (val: VideoLanguage) => void;
  targetDuration: TargetDuration;
  onTargetDurationChange: (val: TargetDuration) => void;
  aspectRatio: AspectRatio;
  onAspectRatioChange: (val: AspectRatio) => void;
  resolution: ResolutionPreset;
  onResolutionChange: (val: ResolutionPreset) => void;
  includeVoiceover: boolean;
  onIncludeVoiceoverChange: (val: boolean) => void;
  voiceName: VoiceName;
  onVoiceNameChange: (val: VoiceName) => void;
  isGenerating: boolean;
  generationStep: string;
  errorMsg: string | null;
  onGenerate: (e: React.FormEvent) => void;
  onOfflineBuild: () => void;
}

const EXAMPLE_PROMPTS: Array<{ label: string; text: string; style: ReadingStyle; lang: VideoLanguage }> = [
  {
    label: 'Sheru Bhai Showroom',
    text: 'வெள்ளை சிங்கம் ஷேரு பாய், பிளாக் பேந்தர், யானை பாஸ் மற்றும் நரி மேனேஜர் இணைந்து தங்க லக்சரி வாட்ச் ஷோரூமில் வைர வாட்ச் வாங்கி தங்க அரண்மனைக்கு செல்லும் மாஸ் தமிழ் சினிமா கதை.',
    style: 'character_reel',
    lang: 'Tamil',
  },
  {
    label: 'Luxury Boss Reel',
    text: 'White Lion Boss Sheru Bhai, Black Panther bodyguard, and Elephant Boss visit a golden marble diamond watch showroom before arriving at a grand palace.',
    style: 'character_reel',
    lang: 'English',
  },
  {
    label: 'Animal Crew SUV',
    text: 'Tiger Boss, Lion, Bull, and Cool Kid Tiger drift a black SUV on a mountain road and arrive at White Lion grand mansion in funny Hinglish.',
    style: 'character_reel',
    lang: 'Hinglish',
  },
  {
    label: 'Rainbows',
    text: 'Explain how rainbows appear in the sky after rain using simple everyday words.',
    style: 'simple_clear',
    lang: 'English',
  },
];

const LANGUAGES: VideoLanguage[] = [
  'Tamil',
  'Hinglish',
  'Hindi',
  'English',
  'Spanish',
  'French',
  'Portuguese',
  'Arabic',
];

const VOICES: { id: VoiceName; label: string }[] = [
  { id: 'Puck', label: 'Puck — Lively Narrator' },
  { id: 'Kore', label: 'Kore — Clear & Warm' },
  { id: 'Zephyr', label: 'Zephyr — Bright & Friendly' },
  { id: 'Fenrir', label: 'Fenrir — Deep & Calm' },
];

export const CreationPanel: React.FC<CreationPanelProps> = ({
  sourceText,
  onSourceTextChange,
  style,
  onStyleChange,
  language,
  onLanguageChange,
  targetDuration,
  onTargetDurationChange,
  aspectRatio,
  onAspectRatioChange,
  resolution,
  onResolutionChange,
  includeVoiceover,
  onIncludeVoiceoverChange,
  voiceName,
  onVoiceNameChange,
  isGenerating,
  generationStep,
  errorMsg,
  onGenerate,
  onOfflineBuild,
}) => {
  return (
    <section
      id="create"
      aria-labelledby="create-heading"
      className="rounded-xl border border-[#232630] bg-[#13151B] p-3.5 sm:p-5"
    >
      <div className="mb-2.5 sm:mb-3">
        <h1
          id="create-heading"
          className="font-display text-base sm:text-xl font-bold tracking-tight text-white text-balance"
        >
          Turn Any Text Into a 2-Min Character or Story Video
        </h1>
        <p className="mt-0.5 sm:mt-1 text-xs sm:text-sm text-zinc-400">
          Write your story or topic. Choose 20s, 1 Min, or 2 Min length with animated characters and voiceover.
        </p>
      </div>

      <form onSubmit={onGenerate} className="space-y-2.5 sm:space-y-3">
        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <label htmlFor="video-prompt-input" className="text-xs sm:text-sm font-medium text-zinc-200">
              Your story or topic
            </label>
            <span className="font-mono text-xs text-zinc-500 tabular-nums">
              {sourceText.trim().length} chars
            </span>
          </div>
          <textarea
            id="video-prompt-input"
            rows={2}
            value={sourceText}
            onChange={(e) => onSourceTextChange(e.target.value)}
            placeholder="Example: Make a 2-minute funny road trip story with Tiger Boss, Cool Kid, Bull, and White Lion..."
            className="w-full min-h-[58px] sm:min-h-[80px] rounded-lg border border-[#2A2E39] bg-[#0B0C0F] px-3 py-2 sm:px-3.5 text-sm leading-snug sm:leading-relaxed text-zinc-100 placeholder-zinc-500 focus:border-amber-500 focus:outline-none"
          />
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-zinc-500">Quick ideas:</span>
            {EXAMPLE_PROMPTS.map((sample) => (
              <button
                key={sample.label}
                type="button"
                onClick={() => {
                  onSourceTextChange(sample.text);
                  onStyleChange(sample.style);
                  onLanguageChange(sample.lang);
                }}
                className="rounded-md border border-[#272B36] bg-[#181B23] px-2.5 py-1 text-xs text-zinc-300 transition-colors hover:border-zinc-500 hover:text-white whitespace-nowrap cursor-pointer"
              >
                {sample.label}
              </button>
            ))}
          </div>
        </div>

        {/* Target Video Duration (20s / 1 Min / 2 Min) */}
        <div>
          <span className="mb-1 block text-xs font-medium text-zinc-300">
            Video duration
          </span>
          <div
            role="group"
            aria-label="Video duration"
            className="grid grid-cols-3 gap-1 rounded-lg bg-[#0B0C0F] p-1 border border-[#232630]"
          >
            {[
              { val: 20 as TargetDuration, label: '20s Quick' },
              { val: 60 as TargetDuration, label: '1 Min' },
              { val: 120 as TargetDuration, label: '2 Min (120s)' },
            ].map((opt) => (
              <button
                key={opt.val}
                type="button"
                onClick={() => onTargetDurationChange(opt.val)}
                className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  targetDuration === opt.val
                    ? 'bg-amber-500 text-zinc-950 font-semibold'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
          <div>
            <label htmlFor="reading-style-select" className="mb-1 block text-xs font-medium text-zinc-300">
              Video style & clarity
            </label>
            <select
              id="reading-style-select"
              value={style}
              onChange={(e) => onStyleChange(e.target.value as ReadingStyle)}
              className="w-full rounded-lg border border-[#2A2E39] bg-[#0B0C0F] px-2.5 py-1.5 sm:px-3 sm:py-2 text-xs sm:text-sm text-zinc-100 focus:border-amber-500 focus:outline-none"
            >
              {(Object.keys(READING_STYLE_LABELS) as ReadingStyle[]).map((key) => (
                <option key={key} value={key}>
                  {READING_STYLE_LABELS[key]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="language-select" className="mb-1 block text-xs font-medium text-zinc-300">
              Output language
            </label>
            <select
              id="language-select"
              value={language}
              onChange={(e) => onLanguageChange(e.target.value as VideoLanguage)}
              className="w-full rounded-lg border border-[#2A2E39] bg-[#0B0C0F] px-2.5 py-1.5 sm:px-3 sm:py-2 text-xs sm:text-sm text-zinc-100 focus:border-amber-500 focus:outline-none"
            >
              {LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
          <div>
            <span className="mb-1 block text-xs font-medium text-zinc-300">
              Screen shape
            </span>
            <div
              role="group"
              aria-label="Screen shape"
              className="grid grid-cols-2 gap-1 rounded-lg bg-[#0B0C0F] p-1 border border-[#232630]"
            >
              <button
                type="button"
                onClick={() => onAspectRatioChange('16:9')}
                className={`rounded-md px-1.5 sm:px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  aspectRatio === '16:9'
                    ? 'bg-[#232734] text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                16:9<span className="hidden sm:inline"> Wide</span>
              </button>
              <button
                type="button"
                onClick={() => onAspectRatioChange('9:16')}
                className={`rounded-md px-1.5 sm:px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  aspectRatio === '9:16'
                    ? 'bg-[#232734] text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                9:16<span className="hidden sm:inline"> Vertical</span>
              </button>
            </div>
          </div>

          <div>
            <span className="mb-1 block text-xs font-medium text-zinc-300">
              Export quality
            </span>
            <div
              role="group"
              aria-label="Export quality"
              className="grid grid-cols-2 gap-1 rounded-lg bg-[#0B0C0F] p-1 border border-[#232630]"
            >
              <button
                type="button"
                onClick={() => onResolutionChange('720p')}
                className={`rounded-md px-1.5 sm:px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  resolution === '720p'
                    ? 'bg-[#232734] text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                720p<span className="hidden sm:inline"> HD</span>
              </button>
              <button
                type="button"
                onClick={() => onResolutionChange('1080p')}
                className={`rounded-md px-1.5 sm:px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  resolution === '1080p'
                    ? 'bg-[#232734] text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                1080p<span className="hidden sm:inline"> Full HD</span>
              </button>
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-[#232630] bg-[#0E1015] p-2.5">
          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor="voiceover-toggle"
              className="flex items-center gap-2 text-xs sm:text-sm font-medium text-zinc-200 cursor-pointer"
            >
              <Volume2 className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <span>Character Voiceover Narration</span>
            </label>
            <input
              id="voiceover-toggle"
              type="checkbox"
              checked={includeVoiceover}
              onChange={(e) => onIncludeVoiceoverChange(e.target.checked)}
              className="h-4 w-4 accent-amber-500 cursor-pointer"
            />
          </div>

          {includeVoiceover && (
            <div className="mt-2">
              <label htmlFor="voice-select" className="sr-only">
                Narrator voice
              </label>
              <select
                id="voice-select"
                value={voiceName}
                onChange={(e) => onVoiceNameChange(e.target.value as VoiceName)}
                className="w-full rounded-md border border-[#2A2E39] bg-[#0B0C0F] px-2.5 py-1.5 text-xs text-zinc-200 focus:border-amber-500 focus:outline-none"
              >
                {VOICES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-200"
          >
            <p className="font-medium">{errorMsg}</p>
            <button
              type="button"
              onClick={onOfflineBuild}
              className="mt-1.5 text-xs font-semibold text-amber-400 underline hover:text-amber-300 cursor-pointer"
            >
              Build instant scenes locally instead
            </button>
          </div>
        )}

        <button
          type="submit"
          disabled={isGenerating}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 cursor-pointer"
        >
          {isGenerating ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>{generationStep || 'Creating your video...'}</span>
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>Generate Free {targetDuration === 120 ? '2-Min ' : targetDuration === 60 ? '1-Min ' : ''}Video</span>
            </>
          )}
        </button>
      </form>
    </section>
  );
};
