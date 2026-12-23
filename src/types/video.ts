export type AspectRatio = '16:9' | '9:16';

export type ResolutionPreset = '720p' | '1080p';

export type TargetDuration = 20 | 60 | 120;

export type ReadingStyle =
  | 'character_reel'
  | 'simple_clear'
  | 'storytelling'
  | 'kids_friendly'
  | 'quick_explainer';

export type VideoLanguage =
  | 'English'
  | 'Tamil'
  | 'Hindi'
  | 'Hinglish'
  | 'Spanish'
  | 'French'
  | 'Portuguese'
  | 'Arabic';

export type VisualMotif =
  | 'luxury_showroom_trio'
  | 'luxury_watch_counter'
  | 'white_lion_boss_closeup'
  | 'elephant_boss_closeup'
  | 'golden_palace_doors'
  | 'mansion_luxury'
  | 'mountain_suv_drift'
  | 'mountain_pass_crew'
  | 'mountain_dawn'
  | 'ocean_depth'
  | 'cosmos_orbit'
  | 'forest_light'
  | 'city_twilight'
  | 'neural_flow'
  | 'warm_editorial'
  | 'desert_horizon';

export type CharacterCast =
  | 'none'
  | 'showroom_crew'
  | 'white_lion'
  | 'black_panther'
  | 'elephant_boss'
  | 'fox_manager'
  | 'crew_trio'
  | 'tiger_boss'
  | 'tiger_kid'
  | 'bull_facepalm'
  | 'lion_king';

export type BgmMood = 'mass_boss' | 'luxury_suspense' | 'grand_reveal' | 'calm_story' | 'none';

export type CameraMotion =
  | 'zoom_in'
  | 'zoom_out'
  | 'pan_right'
  | 'pan_left'
  | 'drift_up';

export type VoiceName = 'Kore' | 'Zephyr' | 'Puck' | 'Fenrir' | 'Charon' | 'Aoede';

export type VoiceTimbre =
  | 'deep_bass'
  | 'warm_baritone'
  | 'bright_youth'
  | 'crisp_vip'
  | 'warm_female'
  | 'elder_gravel'
  | 'story_narrator';

export interface CharacterProfile {
  characterId: string;
  name: string;
  visualAppearance: string;
  voiceProfile: string;
  voiceName: VoiceName;
  pitchSemitones: number;
  speakingRate: number;
  timbre: VoiceTimbre;
}

export interface Scene {
  id: string;
  order: number;
  headline: string;
  narration: string;
  caption: string;
  speaker?: string;
  speakerId?: string;
  emotion?: string;
  visualPrompt?: string;
  voiceOverride?: {
    voiceName?: VoiceName;
    pitchSemitones?: number;
    speakingRate?: number;
    timbre?: VoiceTimbre;
  };
  character?: CharacterCast;
  visualMotif: VisualMotif;
  cameraMotion: CameraMotion;
  accentColor: string;
  bgFrom: string;
  bgTo: string;
  durationSec: number;
  audioBase64?: string;
  audioMimeType?: string;
  audioStatus?: 'idle' | 'loading' | 'ready' | 'unavailable';
}

export interface VideoProject {
  id: string;
  title: string;
  sourceText: string;
  style: ReadingStyle;
  language: VideoLanguage;
  targetDuration: TargetDuration;
  aspectRatio: AspectRatio;
  resolution: ResolutionPreset;
  voiceName: VoiceName;
  includeVoiceover: boolean;
  includeCaptions: boolean;
  includeBgm?: boolean;
  bgmMood?: BgmMood;
  characters?: CharacterProfile[];
  scenes: Scene[];
  createdAt: string;
}

export interface ActiveSceneFrame {
  scene: Scene;
  sceneIndex: number;
  sceneStartSec: number;
  sceneElapsedSec: number;
  sceneProgress: number;
  transitionAlpha: number;
  nextScene: Scene | null;
}

export interface MouthSyncState {
  open: number;
  round: number;
  isSpeaking: boolean;
}

export const VISUAL_MOTIF_LABELS: Record<VisualMotif, string> = {
  luxury_showroom_trio: 'Luxury Watch Showroom (Trio)',
  luxury_watch_counter: 'Diamond Watch Presentation',
  white_lion_boss_closeup: 'White Lion Boss Close-Up',
  elephant_boss_closeup: 'Elephant Boss Reaction',
  golden_palace_doors: 'Golden Palace Grand Doors',
  mansion_luxury: 'Marble Mansion & VIP Fleet',
  mountain_suv_drift: 'Mountain SUV Drift Action',
  mountain_pass_crew: 'Alpine Road Scene',
  mountain_dawn: 'Mountain Dawn',
  ocean_depth: 'Ocean Light',
  cosmos_orbit: 'Space & Orbit',
  forest_light: 'Forest Glow',
  city_twilight: 'City Skyline',
  neural_flow: 'Energy Waves',
  warm_editorial: 'Minimal Studio',
  desert_horizon: 'Golden Dunes',
};

export const CHARACTER_CAST_LABELS: Record<CharacterCast, string> = {
  none: 'Photorealistic Scene Focus',
  showroom_crew: 'Sheru Bhai + Panther + Elephant',
  white_lion: 'Sheru Bhai (White Lion Boss)',
  black_panther: 'Black Panther Bodyguard',
  elephant_boss: 'Elephant Boss (Gold Chains)',
  fox_manager: 'Fox Luxury Watch Manager',
  crew_trio: 'Highway Animal Crew + Kid',
  tiger_boss: 'Tiger Boss (Sunglasses)',
  tiger_kid: 'Cool Kid Tiger (White Suit)',
  bull_facepalm: 'Bull Muscle (Gold Chain)',
  lion_king: 'Lion Kingpin (Aviators)',
};

export const BGM_MOOD_LABELS: Record<BgmMood, string> = {
  mass_boss: 'Mass Cinema Bass Beat',
  luxury_suspense: 'Luxury Showroom Groove',
  grand_reveal: 'Grand Royal Fanfare',
  calm_story: 'Warm Story Underscore',
  none: 'No Background Music',
};

export const CAMERA_MOTION_LABELS: Record<CameraMotion, string> = {
  zoom_in: 'Slow Zoom In',
  zoom_out: 'Wide Pull Back',
  pan_right: 'Pan Right',
  pan_left: 'Pan Left',
  drift_up: 'Gentle Rise',
};

export const READING_STYLE_LABELS: Record<ReadingStyle, string> = {
  character_reel: '8K Cinema Animal Boss Reel',
  simple_clear: 'Simple & Clear',
  storytelling: 'Warm Story',
  kids_friendly: 'Easy for Kids',
  quick_explainer: 'Quick Explainer',
};

export const MOTIF_PALETTES: Record<
  VisualMotif,
  { bgFrom: string; bgTo: string; accentColor: string }
> = {
  luxury_showroom_trio: { bgFrom: '#1C140C', bgTo: '#2E2012', accentColor: '#F59E0B' },
  luxury_watch_counter: { bgFrom: '#1A130D', bgTo: '#2A1E14', accentColor: '#FBBF24' },
  white_lion_boss_closeup: { bgFrom: '#1D150D', bgTo: '#302213', accentColor: '#FDE047' },
  elephant_boss_closeup: { bgFrom: '#18130F', bgTo: '#2B1F16', accentColor: '#F59E0B' },
  golden_palace_doors: { bgFrom: '#1E150B', bgTo: '#362410', accentColor: '#FBBF24' },
  mansion_luxury: { bgFrom: '#211E1B', bgTo: '#383028', accentColor: '#FBBF24' },
  mountain_suv_drift: { bgFrom: '#1B2838', bgTo: '#2E251F', accentColor: '#F59E0B' },
  mountain_pass_crew: { bgFrom: '#162536', bgTo: '#222A35', accentColor: '#F59E0B' },
  mountain_dawn: { bgFrom: '#101929', bgTo: '#2D1E2F', accentColor: '#F59E0B' },
  ocean_depth: { bgFrom: '#061A2B', bgTo: '#0A334B', accentColor: '#38BDF8' },
  cosmos_orbit: { bgFrom: '#080B18', bgTo: '#171C3A', accentColor: '#A78BFA' },
  forest_light: { bgFrom: '#081C15', bgTo: '#163829', accentColor: '#34D399' },
  city_twilight: { bgFrom: '#0E121B', bgTo: '#1E2638', accentColor: '#FB923C' },
  neural_flow: { bgFrom: '#0B1120', bgTo: '#162447', accentColor: '#22D3EE' },
  warm_editorial: { bgFrom: '#181412', bgTo: '#2A211B', accentColor: '#FBBF24' },
  desert_horizon: { bgFrom: '#1F1310', bgTo: '#3D2218', accentColor: '#F97316' },
};
