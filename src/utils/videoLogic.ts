import { MOTIF_PALETTES } from '../types/video.ts';
import type {
  ActiveSceneFrame,
  AspectRatio,
  CameraMotion,
  CharacterCast,
  CharacterProfile,
  MouthSyncState,
  ReadingStyle,
  ResolutionPreset,
  Scene,
  TargetDuration,
  VideoLanguage,
  VisualMotif,
} from '../types/video.ts';
import { buildDefaultCharacterRoster, buildShowroomBossRoster } from './voiceEngine.ts';

export function buildCinematicVisualPrompt(appearance: string, action: string): string {
  return [
    `${appearance}; ${action}.`,
    'Unreal Engine 5 render style, 8k resolution, hyper-detailed fur and fabric textures, ray-traced reflections, cinematic volumetric lighting, dramatic rim light, shot on 35mm lens, f/1.8 shallow depth of field, natural physics, smooth camera motion, sharp focus.',
    'Negative safeguards: no distorted faces, no extra fingers or limbs, no plastic skin, no low-poly artifacts, no flickering backgrounds, natural lip-sync posture.',
  ].join(' ');
}

export function getSpeechLanguageCode(language: VideoLanguage): string {
  const langMap: Record<VideoLanguage, string> = {
    English: 'en-US',
    Tamil: 'ta-IN',
    Hinglish: 'en-IN',
    Hindi: 'hi-IN',
    Spanish: 'es-ES',
    French: 'fr-FR',
    Portuguese: 'pt-BR',
    Arabic: 'ar-SA',
  };
  return langMap[language] || 'en-US';
}

export function getTtsLangParam(language: VideoLanguage): string {
  const map: Record<VideoLanguage, string> = {
    English: 'en',
    Tamil: 'ta',
    Hinglish: 'en-IN',
    Hindi: 'hi',
    Spanish: 'es',
    French: 'fr',
    Portuguese: 'pt',
    Arabic: 'ar',
  };
  return map[language] || 'en';
}

export function getCharacterVoiceRate(speaker?: string): number {
  const s = (speaker || '').toLowerCase();
  if (s.includes('kid') || s.includes('chhota') || s.includes('kutty') || s.includes('குட்டி')) {
    return 1.12;
  }
  if (s.includes('bull') || s.includes('kaalai') || s.includes('காளை')) {
    return 0.89;
  }
  if (s.includes('white lion') || s.includes('vellai') || s.includes('வெள்ளை')) {
    return 0.94;
  }
  return 1.0;
}

export function splitTtsChunks(text: string, maxLen = 180): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxLen) return [cleaned];

  const chunks: string[] = [];
  let remaining = cleaned;
  while (remaining.length > maxLen) {
    const slice = remaining.slice(0, maxLen);
    let breakAt = Math.max(
      slice.lastIndexOf('. '),
      slice.lastIndexOf('! '),
      slice.lastIndexOf('? '),
      slice.lastIndexOf(', '),
      slice.lastIndexOf(' '),
    );
    if (breakAt < Math.floor(maxLen * 0.4)) {
      breakAt = maxLen;
    } else {
      breakAt += 1;
    }
    chunks.push(remaining.slice(0, breakAt).trim());
    remaining = remaining.slice(breakAt).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

export function getLanguageSpeechCharsPerSec(language: VideoLanguage): number {
  switch (language) {
    case 'Tamil':
      return 11.2;
    case 'Hindi':
      return 12.0;
    case 'Arabic':
      return 12.2;
    case 'Hinglish':
      return 13.5;
    case 'Spanish':
    case 'Portuguese':
    case 'French':
      return 14.2;
    case 'English':
    default:
      return 13.8;
  }
}

export function doesCharacterMatchSpeaker(
  characterType: 'tiger_boss' | 'tiger_kid' | 'bull_facepalm' | 'white_lion' | 'lion_king',
  speaker?: string,
): boolean {
  const s = (speaker || '').toLowerCase();
  if (!s) return characterType === 'tiger_boss';
  if (s.includes('kid') || s.includes('chhota') || s.includes('kutty') || s.includes('குட்டி')) {
    return characterType === 'tiger_kid';
  }
  if (s.includes('bull') || s.includes('kaalai') || s.includes('காளை')) {
    return characterType === 'bull_facepalm';
  }
  if (s.includes('white lion') || s.includes('vellai') || s.includes('வெள்ளை')) {
    return characterType === 'white_lion';
  }
  if (s.includes('lion') || s.includes('singam') || s.includes('சிங்கம்')) {
    return characterType === 'lion_king';
  }
  if (s.includes('tiger') || s.includes('puli') || s.includes('புலி') || s.includes('boss')) {
    return characterType === 'tiger_boss';
  }
  return characterType === 'tiger_boss';
}

export interface SpeechRuntimeHint {
  isSpeaking?: boolean;
  ended?: boolean;
  activeWord?: string;
  timeSinceBoundarySec?: number;
}

export function computeMouthSyncState(params: {
  text: string;
  language: VideoLanguage;
  elapsedSec: number;
  durationSec: number;
  isPlaying: boolean;
  voiceActive: boolean;
  speechHint?: SpeechRuntimeHint;
}): MouthSyncState {
  const { text, language, elapsedSec, durationSec, isPlaying, voiceActive, speechHint } = params;
  const trimmed = text.trim();

  if (!isPlaying || !voiceActive || !trimmed) {
    return { open: 0, round: 0, isSpeaking: false };
  }

  // If browser TTS explicitly signaled speech ended for this scene, close mouth cleanly
  if (speechHint?.ended && !speechHint.isSpeaking) {
    return { open: 0, round: 0, isSpeaking: false };
  }

  const charsPerSec = getLanguageSpeechCharsPerSec(language);
  const estimatedSpeechSec = Math.min(
    Math.max(1.4, durationSec - 0.35),
    Math.max(1.6, trimmed.length / charsPerSec),
  );

  // Stop moving once estimated line duration finishes unless live TTS is still actively speaking
  if (elapsedSec < 0.04 || (elapsedSec > estimatedSpeechSec && !speechHint?.isSpeaking)) {
    return { open: 0, round: 0, isSpeaking: false };
  }

  // Pick the active character/syllable near the current voice cursor
  const progress = Math.max(0, Math.min(0.999, elapsedSec / estimatedSpeechSec));
  const charIdx = Math.floor(progress * trimmed.length);
  const currentChar = trimmed[charIdx] || '';
  const wordSource =
    speechHint?.activeWord &&
    speechHint.timeSinceBoundarySec !== undefined &&
    speechHint.timeSinceBoundarySec < 0.55
      ? speechHint.activeWord
      : currentChar;

  // Natural pause on spaces/punctuation between words and sentences
  if (/^[.,!?;:।\-\s]$/.test(currentChar) && !speechHint?.activeWord) {
    const isMajorStop = /[.,!?;:।]/.test(currentChar);
    return {
      open: isMajorStop ? 0.04 : 0.14,
      round: 0.1,
      isSpeaking: !isMajorStop,
    };
  }

  // Language-specific vowel/consonant mouth shapes (Latin, Tamil Unicode, Devanagari, Arabic)
  const lower = wordSource.toLowerCase();
  const isClosedBilabial = /[mbpம்ப்ம்]/.test(lower) && !/[aeiouஆஈஊஏஐஓஔாிீுூெேைொோௌ]/i.test(lower);
  const isWideVowel = /[aஆஅஈாை]|aa|ai/i.test(lower);
  const isRoundVowel = /[ouஉஊஒஓொோௌ]/i.test(lower);

  const syllableRate = language === 'Tamil' ? 14.5 : language === 'Hindi' ? 13.5 : 15.5;
  const wave = 0.5 + 0.5 * Math.sin(elapsedSec * syllableRate + (charIdx % 5) * 0.6);
  const boundaryBoost =
    speechHint?.timeSinceBoundarySec !== undefined && speechHint.timeSinceBoundarySec < 0.28
      ? 0.25 * (1 - speechHint.timeSinceBoundarySec / 0.28)
      : 0;

  let open = 0.28 + 0.52 * wave + boundaryBoost;
  let round = 0.2;

  if (isClosedBilabial) {
    open = 0.08 + 0.12 * wave;
    round = 0.05;
  } else if (isWideVowel) {
    open = Math.min(1, 0.55 + 0.42 * wave + boundaryBoost);
    round = 0.25;
  } else if (isRoundVowel) {
    open = Math.min(0.92, 0.42 + 0.36 * wave + boundaryBoost);
    round = 0.85;
  }

  return {
    open: Math.max(0, Math.min(1, open)),
    round: Math.max(0, Math.min(1, round)),
    isSpeaking: true,
  };
}

export function getDimensions(
  aspectRatio: AspectRatio,
  resolution: ResolutionPreset,
): { width: number; height: number } {
  const is1080 = resolution === '1080p';
  if (aspectRatio === '16:9') {
    return is1080 ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };
  }
  return is1080 ? { width: 1080, height: 1920 } : { width: 720, height: 1280 };
}

export function calculateTotalDuration(scenes: Scene[]): number {
  return scenes.reduce((sum, s) => sum + Math.max(2, s.durationSec), 0);
}

export function getSceneStartTime(scenes: Scene[], targetIndex: number): number {
  let elapsed = 0;
  for (let i = 0; i < targetIndex && i < scenes.length; i++) {
    elapsed += Math.max(2, scenes[i].durationSec);
  }
  return elapsed;
}

export function getActiveSceneAtTime(
  scenes: Scene[],
  currentTimeSec: number,
  transitionSec = 0.35,
): ActiveSceneFrame | null {
  if (scenes.length === 0) return null;

  const total = calculateTotalDuration(scenes);
  const clampedTime = Math.max(0, Math.min(currentTimeSec, Math.max(0, total - 0.001)));

  let cursor = 0;
  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];
    const dur = Math.max(2, scene.durationSec);
    const end = cursor + dur;

    if (clampedTime < end || i === scenes.length - 1) {
      const sceneElapsedSec = Math.max(0, Math.min(dur, clampedTime - cursor));
      const sceneProgress = Math.max(0, Math.min(1, sceneElapsedSec / dur));
      const remaining = dur - sceneElapsedSec;
      const nextScene = i < scenes.length - 1 ? scenes[i + 1] : null;
      const transitionAlpha =
        nextScene && remaining < transitionSec
          ? Math.max(0, Math.min(1, (transitionSec - remaining) / transitionSec))
          : 0;

      return {
        scene,
        sceneIndex: i,
        sceneStartSec: cursor,
        sceneElapsedSec,
        sceneProgress,
        transitionAlpha,
        nextScene,
      };
    }

    cursor = end;
  }

  return null;
}

export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatSrtTimestamp(seconds: number): string {
  const safe = Math.max(0, seconds);
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function generateSrtCaptions(scenes: Scene[]): string {
  let cursor = 0;
  return scenes
    .map((scene, idx) => {
      const dur = Math.max(2, scene.durationSec);
      const start = formatSrtTimestamp(cursor);
      const end = formatSrtTimestamp(cursor + dur);
      cursor += dur;
      const text = scene.caption.trim() || scene.narration.trim() || scene.headline.trim();
      return `${idx + 1}\n${start} --> ${end}\n${text}\n`;
    })
    .join('\n');
}

export function normalizeScenesToTargetDuration(
  scenes: Scene[],
  targetDurationSec: TargetDuration,
): Scene[] {
  if (scenes.length === 0) return scenes;

  const desiredCount =
    targetDurationSec >= 120 ? 15 : targetDurationSec >= 60 ? 9 : 4;

  // Expand or preserve scenes cleanly when targeting 1-min or 2-min videos
  const expanded: Scene[] = [...scenes];
  let i = 0;
  while (expanded.length < desiredCount && scenes.length > 0) {
    const template = scenes[i % scenes.length];
    const order = expanded.length + 1;
    expanded.push({
      ...template,
      id: `${template.id}-ext-${order}`,
      order,
    });
    i++;
  }

  const currentTotal = calculateTotalDuration(expanded);
  if (Math.abs(currentTotal - targetDurationSec) <= 3) {
    return expanded;
  }

  // Distribute target duration evenly across scenes (between 4s and 12s per scene)
  const baseDur = Math.max(4, Math.min(12, Math.floor(targetDurationSec / expanded.length)));
  let remainder = targetDurationSec - baseDur * expanded.length;

  return expanded.map((scene, idx) => {
    const extra = remainder > 0 ? 1 : 0;
    if (remainder > 0) remainder--;
    const adjusted = Math.max(4, Math.min(14, baseDur + extra));
    return {
      ...scene,
      order: idx + 1,
      durationSec: adjusted,
    };
  });
}

export function pickMotifForText(text: string, index: number): VisualMotif {
  const lower = text.toLowerCase();
  if (/(watch|showroom|boutique|diamond|rolex|fox|manager|counter|வாட்ச்|ஷோரூம்)/.test(lower)) {
    return 'luxury_watch_counter';
  }
  if (/(palace|golden door|gate|throne|அரண்மனை|கதவு)/.test(lower)) {
    return 'golden_palace_doors';
  }
  if (/(elephant|shock|yaanai|யானை)/.test(lower)) {
    return 'elephant_boss_closeup';
  }
  if (/(sheru|white lion|ஷேரு|வெள்ளை சிங்கம்|panther|பேந்தர்)/.test(lower)) {
    return 'white_lion_boss_closeup';
  }
  if (/(suv|thar|jeep|drift|highway|road|car|drive)/.test(lower)) return 'mountain_suv_drift';
  if (/(mansion|rolls|white suit|luxury|house|villa|மேன்ஷன்)/.test(lower)) return 'mansion_luxury';
  if (/(tiger|lion|bull|crew|gang|chachu|dost|boss|swag|style)/.test(lower)) return 'luxury_showroom_trio';
  if (/(sun|mountain|rise|morning|sky|peak|earth|day)/.test(lower)) return 'mountain_dawn';
  if (/(ocean|water|sea|rain|wave|river|fish|salt)/.test(lower)) return 'ocean_depth';
  if (/(space|star|planet|moon|galaxy|orbit|universe|solar)/.test(lower)) return 'cosmos_orbit';
  if (/(tree|plant|forest|leaf|nature|grow|seed|green)/.test(lower)) return 'forest_light';
  if (/(city|night|light|street|work|modern|tech|build)/.test(lower)) return 'city_twilight';
  if (/(brain|ai|mind|energy|flow|data|network|wave)/.test(lower)) return 'neural_flow';
  if (/(desert|sand|heat|warm|sunset|gold|dune)/.test(lower)) return 'desert_horizon';

  const fallbackOrder: VisualMotif[] = [
    'mountain_dawn',
    'ocean_depth',
    'cosmos_orbit',
    'forest_light',
    'warm_editorial',
    'neural_flow',
  ];
  return fallbackOrder[index % fallbackOrder.length];
}

export function buildFallbackStoryboard(
  sourceText: string,
  options: {
    style: ReadingStyle;
    language: VideoLanguage;
    targetDuration?: TargetDuration;
  },
): { title: string; characters: CharacterProfile[]; scenes: Scene[] } {
  const cleaned = sourceText.trim();
  const targetDuration = options.targetDuration ?? 20;
  const desiredCount =
    targetDuration >= 120 ? 15 : targetDuration >= 60 ? 9 : 4;

  const rawTitle = (cleaned.split(/[.!?\n]/)[0] || 'Easy Video Story')
    .trim()
    .split(/\s+/)
    .slice(0, 7)
    .join(' ');

  if (options.style === 'character_reel') {
    const isTamil = options.language === 'Tamil';
    const isHighwayCrew = /(tiger|bull|cool kid|chhota|vaishno|டைகர்|புல்|கூல் கிட்)/i.test(cleaned);
    const roster = isHighwayCrew
      ? buildDefaultCharacterRoster(isTamil)
      : buildShowroomBossRoster(isTamil);
    const speakerIdByName = new Map(roster.map((c) => [c.name, c.characterId]));
    const appearanceByName = new Map(roster.map((c) => [c.name, c.visualAppearance]));

    const beats: Array<{
      headline: string;
      narration: string;
      caption: string;
      speaker: string;
      emotion: string;
      character: CharacterCast;
      visualMotif: VisualMotif;
      cameraMotion: CameraMotion;
    }> = !isHighwayCrew
      ? isTamil
        ? [
            {
              headline: 'ராயல் வாட்ச் ஷோரூம் என்ட்ரி',
              narration:
                'தங்க வெளிச்சம் மின்னும் உலகின் மிகப்பெரிய லக்சரி வாட்ச் ஷோரூமில் ஷேரு பாய் தன் படையுடன் கெத்தாக நுழைகிறார்!',
              caption: 'ஷேரு பாய் லக்சரி ஷோரூமில் ராயல் என்ட்ரி!',
              speaker: roster[0].name,
              emotion: 'confident',
              character: 'showroom_crew',
              visualMotif: 'luxury_showroom_trio',
              cameraMotion: 'zoom_in',
            },
            {
              headline: 'நரி மேனேஜர் வைர வாட்ச்',
              narration:
                'வணக்கம் ஷேரு பாய்! உங்களுக்காகவே சிறப்பு எடிஷன் வைர வாட்ச்களை வெல்வெட் ட்ரேயில் தயாராக வைத்திருக்கிறேன்!',
              caption: 'நரி மேனேஜர் சிறப்பு வைர வாட்ச்களை காட்டுகிறார்!',
              speaker: roster[3].name,
              emotion: 'excited',
              character: 'fox_manager',
              visualMotif: 'luxury_watch_counter',
              cameraMotion: 'pan_right',
            },
            {
              headline: 'ஷேரு பாய் மாஸ் டயலாக்',
              narration:
                'நேரத்தைப் பார்க்க மட்டும் வாட்ச் அணியலடா, நேரமே நமக்காகக் காத்திருக்கணும் — அதுதான் ஷேரு பாய் ஸ்டைல்!',
              caption: 'ஷேரு பாய்: நேரமே நமக்காக காத்திருக்கணும்!',
              speaker: roster[0].name,
              emotion: 'charismatic',
              character: 'white_lion',
              visualMotif: 'white_lion_boss_closeup',
              cameraMotion: 'zoom_in',
            },
            {
              headline: 'யானை பாஸ் அதிர்ச்சி',
              narration:
                'அடேங்கப்பா! இந்த ஒரே வாட்ச் விலை பல கோடி ரூபாயா? என் இரண்டு தங்கச் செயினையும் சேர்த்தாலும் பத்தாதே!',
              caption: 'யானை பாஸ்: இந்த வாட்ச் விலை பல கோடியா?!',
              speaker: roster[1].name,
              emotion: 'shocked',
              character: 'elephant_boss',
              visualMotif: 'elephant_boss_closeup',
              cameraMotion: 'zoom_out',
            },
            {
              headline: 'பிளாக் பேந்தர் பாதுகாப்பு',
              narration:
                'பாஸ் ஒரு வார்த்தை சொன்னால் போதும், முழு ஷோரூமையும் நிமிடத்தில் பூட்டி ராயல் டீலை முடித்து விடுவோம்!',
              caption: 'பிளாக் பேந்தர்: முழு ஷோரூமும் நம் கட்டுப்பாட்டில்!',
              speaker: roster[2].name,
              emotion: 'intense',
              character: 'black_panther',
              visualMotif: 'luxury_showroom_trio',
              cameraMotion: 'pan_left',
            },
            {
              headline: 'மார்பிள் மேன்ஷன் ராயல் வருகை',
              narration:
                'வைர வாட்சுடன் வெள்ளை மேன்ஷன் முன் வந்திறங்கும் ஷேரு பாய்க்கு வெள்ளை ரோல்ஸ் கார் மற்றும் பிளாக் எஸ்யூவி அணிவகுப்பு!',
              caption: 'கிராண்ட் மார்பிள் மேன்ஷனில் ராயல் அணிவகுப்பு!',
              speaker: roster[4].name,
              emotion: 'grand',
              character: 'white_lion',
              visualMotif: 'mansion_luxury',
              cameraMotion: 'zoom_in',
            },
            {
              headline: 'தங்க அரண்மனை கதவு திறப்பு',
              narration:
                'பிரம்மாண்ட தங்க அரண்மனை கதவுகள் திறக்க, ஷேரு பாய் தன் புதிய சாம்ராஜ்யத்திற்குள் பெருமிதமாக நடந்து செல்கிறார்!',
              caption: 'தங்க அரண்மனை கதவுகள் ராயலாக திறக்கின்றன!',
              speaker: roster[0].name,
              emotion: 'triumphant',
              character: 'showroom_crew',
              visualMotif: 'golden_palace_doors',
              cameraMotion: 'drift_up',
            },
          ]
        : [
            {
              headline: 'Royal Watch Showroom Entry',
              narration:
                'Under golden crystal chandeliers, Sheru Bhai steps into the marble luxury watch showroom flanked by Black Panther and Elephant Boss.',
              caption: 'Sheru Bhai enters the luxury watch showroom!',
              speaker: roster[0].name,
              emotion: 'confident',
              character: 'showroom_crew',
              visualMotif: 'luxury_showroom_trio',
              cameraMotion: 'zoom_in',
            },
            {
              headline: 'Fox Manager Unveils Diamonds',
              narration:
                'Welcome, Boss! I have opened our rarest velvet trays of diamond timepieces reserved exclusively for your arrival.',
              caption: 'Fox Manager presents the rarest diamond watches!',
              speaker: roster[3].name,
              emotion: 'excited',
              character: 'fox_manager',
              visualMotif: 'luxury_watch_counter',
              cameraMotion: 'pan_right',
            },
            {
              headline: 'Sheru Bhai Drops the Line',
              narration:
                'We do not wear gold just to check the hour. When we walk in, time itself stops and waits for us.',
              caption: 'Sheru Bhai: Time itself waits for us.',
              speaker: roster[0].name,
              emotion: 'charismatic',
              character: 'white_lion',
              visualMotif: 'white_lion_boss_closeup',
              cameraMotion: 'zoom_in',
            },
            {
              headline: 'Elephant Boss Is Stunned',
              narration:
                'Wait a second! That single diamond timepiece costs more than an entire fleet of luxury cars? Unbelievable!',
              caption: 'Elephant Boss is stunned by the price tag!',
              speaker: roster[1].name,
              emotion: 'shocked',
              character: 'elephant_boss',
              visualMotif: 'elephant_boss_closeup',
              cameraMotion: 'zoom_out',
            },
            {
              headline: 'Black Panther Locks Perimeter',
              narration:
                'Say the word, Boss. The showroom doors are secured and the convoy is idling right outside.',
              caption: 'Black Panther secures the VIP perimeter.',
              speaker: roster[2].name,
              emotion: 'intense',
              character: 'black_panther',
              visualMotif: 'luxury_showroom_trio',
              cameraMotion: 'pan_left',
            },
            {
              headline: 'Grand Marble Mansion Arrival',
              narration:
                'Back at the neoclassical white mansion, the luxury sedan and black SUV wait in golden hour light.',
              caption: 'VIP arrival at the grand marble mansion!',
              speaker: roster[4].name,
              emotion: 'grand',
              character: 'white_lion',
              visualMotif: 'mansion_luxury',
              cameraMotion: 'zoom_in',
            },
            {
              headline: 'Towering Golden Palace Doors',
              narration:
                'As the massive carved golden doors swing open, the empire welcomes its king in unforgettable cinema style.',
              caption: 'Towering golden palace doors swing wide open!',
              speaker: roster[0].name,
              emotion: 'triumphant',
              character: 'showroom_crew',
              visualMotif: 'golden_palace_doors',
              cameraMotion: 'drift_up',
            },
          ]
      : isTamil
      ? [
          {
            headline: 'மலைப்பாதையில் பிளாக் எஸ்யூவி',
            narration: 'நண்பர்களே, நம்ம பிளாக் எஸ்யூவி மலைப்பாதையில் செம வேகமாக ட்ரிஃப்ட் அடித்து வருகிறது!',
            caption: 'பிளாக் எஸ்யூவி மலைப்பாதையில் ட்ரிஃப்ட் அடிக்கிறது!',
            speaker: 'Narrator',
            emotion: 'excited',
            character: 'none',
            visualMotif: 'mountain_suv_drift',
            cameraMotion: 'zoom_in',
          },
          {
            headline: 'டைகர் பாஸ் கேள்வி',
            narration: 'ஏய்! நாம மலைக்குப் போறோமா இல்லை நாசாவுக்கு ராக்கெட் விடுறோமா? எல்லாரும் இப்படி ஸ்டைலா இருக்கீங்க?',
            caption: 'டைகர் பாஸ்: மலைக்குப் போறோமா இல்லை நாசாவுக்கா?',
            speaker: 'Tiger Boss',
            emotion: 'confident',
            character: 'crew_trio',
            visualMotif: 'mountain_pass_crew',
            cameraMotion: 'zoom_in',
          },
          {
            headline: 'கூல் கிட் ஸ்டைல்',
            narration: 'சித்தப்பா! எங்கே போனாலும் நம்ம கூலிங் கிளாஸ் ஸ்டைலும் கெத்தும் எப்பவுமே நம்பர் ஒன் தான்!',
            caption: 'கூல் கிட்: ஸ்டைலும் கெத்தும் எப்பவுமே நம்பர் ஒன்!',
            speaker: 'Cool Kid',
            emotion: 'playful',
            character: 'tiger_kid',
            visualMotif: 'mountain_pass_crew',
            cameraMotion: 'zoom_out',
          },
          {
            headline: 'புல் காளை அதிர்ச்சி',
            narration: 'அடக் கடவுளே, இந்த குட்டிப் பையனை ஏன் கூட்டிட்டு வந்தோம்? ரோடு முழுக்க இவன் அலப்பறை தாங்கல!',
            caption: 'புல்: இந்த குட்டிப் பையன் அலப்பறை தாங்கல!',
            speaker: 'Bull Muscle',
            emotion: 'shocked',
            character: 'bull_facepalm',
            visualMotif: 'mountain_pass_crew',
            cameraMotion: 'pan_left',
          },
          {
            headline: 'மேன்ஷனில் ஒயிட் லயன்',
            narration: 'நண்பர்களே, இந்த கதை பிடிச்சிருந்தா மிஸ் பண்ணாம பாருங்க, பெரிய ட்விஸ்ட் இப்போ ஆரம்பமாகுது!',
            caption: 'ஒயிட் லயன்: பெரிய ட்விஸ்ட் இப்போ ஆரம்பமாகுது!',
            speaker: 'White Lion',
            emotion: 'charismatic',
            character: 'white_lion',
            visualMotif: 'mansion_luxury',
            cameraMotion: 'zoom_in',
          },
          {
            headline: 'லயன் கிங் திட்டம்',
            narration: 'எல்லாரும் சந்தோஷமா இருங்க, நம்ம க்ரூ சேர்ந்து இந்த பயணத்தை சூப்பர் படமா மாத்தப் போறோம்!',
            caption: 'லயன் கிங்: இந்த பயணம் சூப்பர் படமா மாறும்!',
            speaker: 'Lion Kingpin',
            emotion: 'calm',
            character: 'lion_king',
            visualMotif: 'golden_palace_doors',
            cameraMotion: 'pan_right',
          },
        ]
      : [
          {
            headline: 'Full Speed Entry',
            narration: `Here comes the crew roaring up the mountain highway in full style for ${rawTitle}.`,
            caption: 'Roaring up the mountain highway in style!',
            speaker: 'Narrator',
            emotion: 'excited',
            character: 'none',
            visualMotif: 'mountain_suv_drift',
            cameraMotion: 'zoom_in',
          },
          {
            headline: 'Tiger Boss Asks the Crew',
            narration: 'Are we heading to the hills or launching a rocket today? Why is everyone dressed like stars?',
            caption: 'Tiger Boss: Are we going to the hills or space today?',
            speaker: 'Tiger Boss',
            emotion: 'confident',
            character: 'crew_trio',
            visualMotif: 'mountain_pass_crew',
            cameraMotion: 'zoom_in',
          },
          {
            headline: 'Cool Kid Drops Shades',
            narration: 'Uncle, wherever we go, the style and confidence have to stay top class!',
            caption: 'Cool Kid: Style and confidence always come first!',
            speaker: 'Cool Kid',
            emotion: 'playful',
            character: 'tiger_kid',
            visualMotif: 'mountain_pass_crew',
            cameraMotion: 'zoom_out',
          },
          {
            headline: 'Bull Can Only Facepalm',
            narration: 'Oh no, we brought this kid along and now he is running the whole show!',
            caption: 'Bull: Oh no, this kid is running the whole show!',
            speaker: 'Bull Muscle',
            emotion: 'shocked',
            character: 'bull_facepalm',
            visualMotif: 'mountain_pass_crew',
            cameraMotion: 'pan_left',
          },
          {
            headline: 'White Lion at the Mansion',
            narration: 'Friends, if you enjoy our journey, stay tuned because the big twist starts right now!',
            caption: 'White Lion: Welcome to our grand mansion!',
            speaker: 'White Lion',
            emotion: 'charismatic',
            character: 'white_lion',
            visualMotif: 'mansion_luxury',
            cameraMotion: 'zoom_in',
          },
          {
            headline: 'Lion Kingpin Checks the Plan',
            narration: 'Let us keep the story simple and fun so everyone watching smiles from start to finish.',
            caption: 'Lion Kingpin: Let us keep the story simple and fun!',
            speaker: 'Lion Kingpin',
            emotion: 'calm',
            character: 'lion_king',
            visualMotif: 'golden_palace_doors',
            cameraMotion: 'pan_right',
          },
        ];

    const perSceneSec = Math.max(5, Math.round(targetDuration / desiredCount));
    const scenes: Scene[] = Array.from({ length: desiredCount }, (_, idx) => {
      const beat = beats[idx % beats.length];
      const palette = MOTIF_PALETTES[beat.visualMotif];
      const appearance = appearanceByName.get(beat.speaker) || 'Cinematic scene subject';
      return {
        id: `scene-${Date.now()}-${idx + 1}`,
        order: idx + 1,
        headline: idx < beats.length ? beat.headline : `${beat.headline} · ${idx + 1}`,
        narration: beat.narration,
        caption: beat.caption,
        speaker: beat.speaker,
        speakerId: speakerIdByName.get(beat.speaker) || roster[0]?.characterId || 'CHAR_1',
        emotion: beat.emotion,
        visualPrompt: buildCinematicVisualPrompt(appearance, beat.headline),
        character: beat.character,
        visualMotif: beat.visualMotif,
        cameraMotion: beat.cameraMotion,
        ...palette,
        durationSec: perSceneSec,
        audioStatus: 'idle',
      };
    });

    return {
      title: rawTitle || (isTamil ? 'ஷேரு பாய் லக்சரி சினிமா கதை' : 'Sheru Bhai Luxury Cinema Story'),
      characters: roster,
      scenes: normalizeScenesToTargetDuration(scenes, targetDuration),
    };
  }

  const narratorRoster: CharacterProfile[] = [
    {
      characterId: 'CHAR_1',
      name: 'Narrator',
      visualAppearance: 'Warm cinematic visual storyteller',
      voiceProfile: 'Warm, expressive studio storyteller voice, balanced natural cadence',
      voiceName: 'Kore',
      pitchSemitones: 0,
      speakingRate: 1.0,
      timbre: 'story_narrator',
    },
  ];

  const sentences = cleaned
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const chunks: string[] = [];
  if (sentences.length >= desiredCount) {
    for (let i = 0; i < desiredCount; i++) {
      chunks.push(sentences[i]);
    }
  } else {
    const baseTopic = cleaned.replace(/[.!?]+$/, '') || 'Your Idea';
    const baseBeats =
      options.style === 'kids_friendly'
        ? [
            `Let us explore ${baseTopic} in a fun and easy way.`,
            `First, here is the simple big picture of ${baseTopic}.`,
            `Next, see how every small part works together step by step.`,
            `And that is why ${baseTopic} matters every single day.`,
          ]
        : [
            `Here is a clear look at ${baseTopic}.`,
            `Let us break down how it works in everyday words.`,
            `Each step connects simply to create the full picture.`,
            `Now you can understand and share ${baseTopic} with ease.`,
          ];
    for (let i = 0; i < desiredCount; i++) {
      chunks.push(sentences[i] || baseBeats[i % baseBeats.length]);
    }
  }

  const motions: CameraMotion[] = ['zoom_in', 'pan_right', 'drift_up', 'zoom_out', 'pan_left'];
  const scenes: Scene[] = chunks.map((chunk, idx) => {
    const words = chunk.replace(/[.!?]+$/, '').split(/\s+/);
    const headline = words.slice(0, Math.min(6, words.length)).join(' ');
    const motif = pickMotifForText(chunk, idx);
    const palette = MOTIF_PALETTES[motif];
    const durationSec = Math.max(4, Math.round(targetDuration / desiredCount));

    return {
      id: `scene-${Date.now()}-${idx + 1}`,
      order: idx + 1,
      headline: headline || `Part ${idx + 1}`,
      narration: chunk,
      caption: chunk,
      speaker: 'Narrator',
      speakerId: 'CHAR_1',
      emotion: 'warm',
      visualPrompt: buildCinematicVisualPrompt('Cinematic environmental vista', chunk),
      character: 'none',
      visualMotif: motif,
      cameraMotion: motions[idx % motions.length],
      accentColor: palette.accentColor,
      bgFrom: palette.bgFrom,
      bgTo: palette.bgTo,
      durationSec,
      audioStatus: 'idle',
    };
  });

  return {
    title: rawTitle || 'ClarityReel Video',
    characters: narratorRoster,
    scenes: normalizeScenesToTargetDuration(scenes, targetDuration),
  };
}
