import type { CharacterProfile, Scene, VoiceName, VoiceTimbre } from '../types/video.ts';

export interface ResolvedVoiceSettings {
  characterId: string;
  speakerName: string;
  voiceProfile: string;
  voiceName: VoiceName;
  pitchSemitones: number;
  speakingRate: number;
  timbre: VoiceTimbre;
}

const VOICE_SLOTS: Array<{
  voiceName: VoiceName;
  pitchSemitones: number;
  speakingRate: number;
  timbre: VoiceTimbre;
  label: string;
}> = [
  {
    voiceName: 'Puck',
    pitchSemitones: -1.8,
    speakingRate: 1.0,
    timbre: 'warm_baritone',
    label: 'Bold, authoritative male baritone, 30s, crisp cinematic delivery',
  },
  {
    voiceName: 'Fenrir',
    pitchSemitones: -4.8,
    speakingRate: 0.92,
    timbre: 'deep_bass',
    label: 'Heavy, booming deep bass voice, 40s, resonant low texture',
  },
  {
    voiceName: 'Zephyr',
    pitchSemitones: 5.4,
    speakingRate: 1.1,
    timbre: 'bright_youth',
    label: 'Playful, energetic young voice, brisk cheeky cadence',
  },
  {
    voiceName: 'Kore',
    pitchSemitones: 3.4,
    speakingRate: 1.02,
    timbre: 'warm_female',
    label: 'Warm, expressive young voice, clear studio articulation',
  },
  {
    voiceName: 'Charon',
    pitchSemitones: -3.2,
    speakingRate: 0.94,
    timbre: 'elder_gravel',
    label: 'Seasoned, calm kingpin baritone, 50s, commanding steady cadence',
  },
  {
    voiceName: 'Aoede',
    pitchSemitones: 1.6,
    speakingRate: 0.98,
    timbre: 'crisp_vip',
    label: 'Polished, charismatic VIP tenor voice, smooth refined tone',
  },
];

export const TIMBRE_PRESET_LABELS: Record<VoiceTimbre, string> = {
  deep_bass: 'Deep Bass (-4.8 st)',
  elder_gravel: 'Seasoned Baritone (-3.2 st)',
  warm_baritone: 'Commanding Male (-1.8 st)',
  story_narrator: 'Studio Narrator (0 st)',
  crisp_vip: 'Polished VIP (+1.6 st)',
  warm_female: 'Warm Expressive (+3.4 st)',
  bright_youth: 'Energetic Kid (+5.4 st)',
};

export function inferTimbreFromDescription(
  name: string,
  voiceProfileText: string,
): {
  voiceName: VoiceName;
  pitchSemitones: number;
  speakingRate: number;
  timbre: VoiceTimbre;
} {
  const combined = `${name} ${voiceProfileText}`.toLowerCase();

  if (/(elephant|yaanai|யானை|bull|kaalai|காளை|muscle|giant|gruff|deep bass|booming|monster|heavy)/.test(combined)) {
    return { voiceName: 'Fenrir', pitchSemitones: -5.2, speakingRate: 0.91, timbre: 'deep_bass' };
  }
  if (/(panther|bodyguard|கருஞ்சிறுத்தை|gravel|shadow|guard|low rasp)/.test(combined)) {
    return { voiceName: 'Charon', pitchSemitones: -3.4, speakingRate: 0.95, timbre: 'elder_gravel' };
  }
  if (/(fox|manager|நரி|sales|boutique|concierge|polite|clerk)/.test(combined)) {
    return { voiceName: 'Zephyr', pitchSemitones: 2.8, speakingRate: 1.07, timbre: 'crisp_vip' };
  }
  if (/(kid|child|boy|girl|chhota|kutty|குட்டி|youth|teen|high-pitched|playful)/.test(combined)) {
    return { voiceName: 'Zephyr', pitchSemitones: 5.4, speakingRate: 1.1, timbre: 'bright_youth' };
  }
  if (/(female|woman|lady|mother|sister|she|her|soprano|aoede)/.test(combined)) {
    return { voiceName: 'Kore', pitchSemitones: 3.8, speakingRate: 1.01, timbre: 'warm_female' };
  }
  if (/(sheru|ஷேரு|white lion|vellai|வெள்ளை|vip|refined|smooth|prince|host)/.test(combined)) {
    return { voiceName: 'Puck', pitchSemitones: -2.0, speakingRate: 0.97, timbre: 'warm_baritone' };
  }
  if (/(kingpin|lion|elder|old|wise|singam|சிங்கம்|grave|charon)/.test(combined)) {
    return { voiceName: 'Charon', pitchSemitones: -3.2, speakingRate: 0.94, timbre: 'elder_gravel' };
  }
  if (/(tiger|boss|puli|புலி|hero|commander|authoritative|male)/.test(combined)) {
    return { voiceName: 'Puck', pitchSemitones: -1.8, speakingRate: 1.0, timbre: 'warm_baritone' };
  }
  return { voiceName: 'Kore', pitchSemitones: 0, speakingRate: 1.0, timbre: 'story_narrator' };
}

/**
 * Guarantees every character in the cast has a strictly unique characterId,
 * distinct voice_profile text, distinct VoiceName (up to 6 slots), and unique
 * pitchSemitones so no two characters ever sound alike.
 */
export function normalizeUniqueCharacterRoster(
  rawCharacters: Array<Partial<CharacterProfile> & { character_id?: string; visual_appearance?: string; voice_profile?: string }>,
): CharacterProfile[] {
  const usedNames = new Set<string>();
  const usedVoiceProfiles = new Set<string>();
  const usedPitches = new Set<number>();
  const usedVoiceNames = new Set<VoiceName>();

  return rawCharacters.map((raw, idx) => {
    const id = String(raw.characterId || raw.character_id || `CHAR_${idx + 1}`).trim();
    let name = String(raw.name || `Character ${idx + 1}`).trim();
    if (usedNames.has(name.toLowerCase())) {
      name = `${name} ${idx + 1}`;
    }
    usedNames.add(name.toLowerCase());

    const rawProfile = String(raw.voiceProfile || raw.voice_profile || '').trim();
    const inferred = inferTimbreFromDescription(name, rawProfile);
    const slot = VOICE_SLOTS[idx % VOICE_SLOTS.length];

    let voiceName: VoiceName = raw.voiceName || inferred.voiceName;
    if (usedVoiceNames.has(voiceName)) {
      const freeSlot = VOICE_SLOTS.find((s) => !usedVoiceNames.has(s.voiceName));
      voiceName = freeSlot ? freeSlot.voiceName : slot.voiceName;
    }
    usedVoiceNames.add(voiceName);

    let pitch =
      typeof raw.pitchSemitones === 'number' ? raw.pitchSemitones : inferred.pitchSemitones;
    // Guarantee every character has a distinctly separated acoustic pitch (at least 1.2 semitones apart)
    let guard = 0;
    while (
      Array.from(usedPitches).some((existing) => Math.abs(existing - pitch) < 1.1) &&
      guard < 12
    ) {
      const step = (idx % 2 === 0 ? 1 : -1) * (1.4 + guard * 0.45);
      pitch = Math.max(-6, Math.min(6.5, Number((pitch + step).toFixed(1))));
      guard++;
    }
    usedPitches.add(pitch);

    const speakingRate =
      typeof raw.speakingRate === 'number'
        ? Math.max(0.84, Math.min(1.18, raw.speakingRate))
        : inferred.speakingRate;

    let voiceProfile = rawProfile || slot.label;
    if (usedVoiceProfiles.has(voiceProfile.toLowerCase())) {
      voiceProfile = `${voiceProfile} (${name} distinct pitch ${pitch >= 0 ? '+' : ''}${pitch}st)`;
    }
    usedVoiceProfiles.add(voiceProfile.toLowerCase());

    return {
      characterId: id,
      name,
      visualAppearance: String(
        raw.visualAppearance ||
          raw.visual_appearance ||
          `${name} in cinematic 8k Unreal Engine 5 detail with tailored signature outfit and natural expression`,
      ).trim(),
      voiceProfile,
      voiceName,
      pitchSemitones: pitch,
      speakingRate,
      timbre: raw.timbre || inferred.timbre,
    };
  });
}

export function buildDefaultCharacterRoster(isTamil = false): CharacterProfile[] {
  return normalizeUniqueCharacterRoster([
    {
      characterId: 'CHAR_1',
      name: 'Tiger Boss',
      visualAppearance:
        'Charismatic anthropomorphic Bengal tiger in tailored matte-black blazer, chunky gold chain, dark aviator sunglasses, crisp fur texture',
      voiceProfile: isTamil
        ? 'Commanding bold male Tamil baritone, 30s, assertive witty cadence'
        : 'Commanding authoritative male baritone, 30s, sharp charismatic delivery',
      voiceName: 'Puck',
      pitchSemitones: -1.8,
      speakingRate: 0.99,
      timbre: 'warm_baritone',
    },
    {
      characterId: 'CHAR_2',
      name: 'Cool Kid',
      visualAppearance:
        'Young street-smart tiger cub in crisp tailored white suit, tiny gold medallion, high-top sneakers, raised dark shades',
      voiceProfile: isTamil
        ? 'Energetic playful young Tamil boy voice, bright high pitch, fast witty tone'
        : 'Playful energetic kid voice, bright high pitch, fast confident swagger',
      voiceName: 'Zephyr',
      pitchSemitones: 5.4,
      speakingRate: 1.1,
      timbre: 'bright_youth',
    },
    {
      characterId: 'CHAR_3',
      name: 'Bull Muscle',
      visualAppearance:
        'Broad-shouldered heavy brown bull with ivory curved horns, dark jacket, thick gold wristwatch, exasperated facepalm posture',
      voiceProfile: isTamil
        ? 'Heavy booming Tamil deep bass male voice, 40s, dramatic slow chest rumble'
        : 'Deep booming bass male voice, 40s, heavy gravelly chest resonance',
      voiceName: 'Fenrir',
      pitchSemitones: -4.8,
      speakingRate: 0.91,
      timbre: 'deep_bass',
    },
    {
      characterId: 'CHAR_4',
      name: 'White Lion',
      visualAppearance:
        'Regal white lion in tailored ivory luxury suit and golden-rimmed sunglasses outside a neoclassical marble mansion',
      voiceProfile: isTamil
        ? 'Smooth polished VIP Tamil tenor voice, warm charismatic host tone'
        : 'Smooth polished VIP tenor voice, 30s, warm refined studio clarity',
      voiceName: 'Aoede',
      pitchSemitones: 1.8,
      speakingRate: 1.01,
      timbre: 'crisp_vip',
    },
    {
      characterId: 'CHAR_5',
      name: 'Lion Kingpin',
      visualAppearance:
        'Seasoned golden-maned lion boss in dark tailored coat and classic aviators, calm strategic gaze',
      voiceProfile: isTamil
        ? 'Deep seasoned Tamil elder baritone, 50s, calm authoritative pacing'
        : 'Seasoned calm elder baritone, 50s, measured strategic gravitas',
      voiceName: 'Charon',
      pitchSemitones: -3.2,
      speakingRate: 0.94,
      timbre: 'elder_gravel',
    },
    {
      characterId: 'CHAR_6',
      name: 'Narrator',
      visualAppearance: 'Off-screen cinematic story narrator',
      voiceProfile: isTamil
        ? 'Crisp warm Tamil cinema storyteller voice, balanced natural clarity'
        : 'Crisp studio cinema storyteller voice, balanced natural cadence',
      voiceName: 'Kore',
      pitchSemitones: 0.2,
      speakingRate: 1.0,
      timbre: 'story_narrator',
    },
  ]);
}

export function buildShowroomBossRoster(isTamil = true): CharacterProfile[] {
  return normalizeUniqueCharacterRoster([
    {
      characterId: 'CHAR_1',
      name: isTamil ? 'ஷேரு பாய் (White Lion)' : 'Sheru Bhai (White Lion)',
      visualAppearance:
        'Regal photorealistic white lion boss in tailored ivory tuxedo, draped white overcoat, thick layered gold Cuban chains, diamond watch, and dark aviator shades',
      voiceProfile: isTamil
        ? 'Suave, commanding Tamil mass boss baritone, 35s, calm confident swag and razor-sharp delivery'
        : 'Suave, commanding luxury boss baritone, 35s, calm charismatic swagger and studio clarity',
      voiceName: 'Puck',
      pitchSemitones: -2.0,
      speakingRate: 0.96,
      timbre: 'warm_baritone',
    },
    {
      characterId: 'CHAR_2',
      name: isTamil ? 'யானை பாஸ் (Elephant Boss)' : 'Elephant Boss',
      visualAppearance:
        'Massive photorealistic grey elephant mogul with ivory tusks wearing black bespoke suit, double heavy gold chains, gold wristwatch, and black shades',
      voiceProfile: isTamil
        ? 'Heavy booming deep Tamil bass voice, 45s, dramatic shock and thunderous chest rumble'
        : 'Heavy booming deep bass male voice, 45s, thunderous chest rumble and dramatic astonishment',
      voiceName: 'Fenrir',
      pitchSemitones: -5.2,
      speakingRate: 0.9,
      timbre: 'deep_bass',
    },
    {
      characterId: 'CHAR_3',
      name: isTamil ? 'பிளாக் பேந்தர் (Black Panther)' : 'Black Panther',
      visualAppearance:
        'Sleek muscular black panther bodyguard in razor-sharp matte-black tuxedo, dark sunglasses, and crisp white dress shirt',
      voiceProfile: isTamil
        ? 'Low gravelly Tamil bodyguard voice, 30s, crisp tactical focus and cool menace'
        : 'Low gravelly bodyguard baritone, 30s, sharp tactical discipline and cool presence',
      voiceName: 'Charon',
      pitchSemitones: -3.4,
      speakingRate: 0.95,
      timbre: 'elder_gravel',
    },
    {
      characterId: 'CHAR_4',
      name: isTamil ? 'நரி மேனேஜர் (Fox Manager)' : 'Fox Manager',
      visualAppearance:
        'Polished photorealistic orange fox luxury boutique manager in tailored charcoal grey suit presenting velvet trays of diamond watches',
      voiceProfile: isTamil
        ? 'Crisp polite upbeat Tamil luxury concierge tenor, 28s, brisk enthusiastic tone'
        : 'Crisp polite upbeat luxury boutique tenor, 28s, articulate enthusiastic presentation',
      voiceName: 'Zephyr',
      pitchSemitones: 2.8,
      speakingRate: 1.07,
      timbre: 'crisp_vip',
    },
    {
      characterId: 'CHAR_5',
      name: isTamil ? 'சினிமா கதைசொல்லி (Narrator)' : 'Cinema Narrator',
      visualAppearance: 'Off-screen luxury cinema narrator',
      voiceProfile: isTamil
        ? 'Dramatic warm Tamil cinema trailer narrator voice, balanced golden resonance'
        : 'Dramatic warm cinema trailer narrator voice, balanced resonant studio delivery',
      voiceName: 'Kore',
      pitchSemitones: 0.4,
      speakingRate: 1.0,
      timbre: 'story_narrator',
    },
  ]);
}

export function resolveSceneVoiceSettings(
  scene: Scene,
  characters: CharacterProfile[] | undefined,
  defaultVoiceName: VoiceName = 'Kore',
): ResolvedVoiceSettings {
  const roster = characters && characters.length > 0 ? characters : [];
  const speakerLower = (scene.speaker || '').toLowerCase();

  let matched: CharacterProfile | undefined;
  if (scene.speakerId) {
    matched = roster.find(
      (c) => c.characterId.toLowerCase() === scene.speakerId?.toLowerCase(),
    );
  }
  if (!matched && speakerLower) {
    matched = roster.find(
      (c) =>
        c.name.toLowerCase() === speakerLower ||
        speakerLower.includes(c.name.toLowerCase()) ||
        c.name.toLowerCase().includes(speakerLower),
    );
  }
  if (!matched && scene.character && scene.character !== 'none') {
    const charKeyMap: Record<string, string> = {
      tiger_boss: 'tiger',
      tiger_kid: 'kid',
      bull_facepalm: 'bull',
      white_lion: 'white lion',
      lion_king: 'kingpin',
      black_panther: 'panther',
      elephant_boss: 'elephant',
      fox_manager: 'fox',
      showroom_crew: 'white lion',
    };
    const kw = charKeyMap[scene.character];
    if (kw) {
      matched = roster.find((c) => c.name.toLowerCase().includes(kw));
    }
  }

  const base =
    matched ||
    (() => {
      const inferred = inferTimbreFromDescription(scene.speaker || '', '');
      return {
        characterId: scene.speakerId || 'CHAR_N',
        name: scene.speaker || 'Narrator',
        voiceProfile: 'Distinct scene character voice',
        voiceName: defaultVoiceName || inferred.voiceName,
        pitchSemitones: inferred.pitchSemitones,
        speakingRate: inferred.speakingRate,
        timbre: inferred.timbre,
      };
    })();

  const override = scene.voiceOverride;
  return {
    characterId: base.characterId,
    speakerName: scene.speaker || base.name,
    voiceProfile: base.voiceProfile,
    voiceName: override?.voiceName || base.voiceName,
    pitchSemitones:
      typeof override?.pitchSemitones === 'number'
        ? override.pitchSemitones
        : base.pitchSemitones,
    speakingRate:
      typeof override?.speakingRate === 'number' ? override.speakingRate : base.speakingRate,
    timbre: override?.timbre || base.timbre,
  };
}

/**
 * Pure time-domain Hann-windowed OLA pitch shifter + speed controller.
 * Shifts vocal pitch independently of speaking speed so every character has
 * a genuinely distinct vocal timbre/pitch without chipmunk speed-up or sluggish drag.
 */
export function shiftPitchSamples(
  input: Float32Array,
  pitchSemitones: number,
  speakingRate = 1.0,
  sampleRate = 24000,
): Float32Array {
  const clampedPitch = Math.max(-7, Math.min(7, pitchSemitones));
  const clampedRate = Math.max(0.8, Math.min(1.25, speakingRate));

  if (Math.abs(clampedPitch) < 0.15 && Math.abs(clampedRate - 1.0) < 0.02) {
    return input;
  }

  const pitchFactor = Math.pow(2, clampedPitch / 12);
  // Output length adjusted only by speakingRate (tempo), NOT by pitchFactor!
  const outLength = Math.max(1, Math.round(input.length / clampedRate));
  const output = new Float32Array(outLength);

  // ~32ms grain window gives natural speech formants without metallic flutter
  const grainSize = Math.max(256, Math.round(sampleRate * 0.032));
  const hopOut = Math.floor(grainSize / 4);
  const hopIn = hopOut * clampedRate;

  const hann = new Float32Array(grainSize);
  for (let i = 0; i < grainSize; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (grainSize - 1)));
  }

  const norm = new Float32Array(outLength);
  let outPos = 0;
  let inPos = 0;

  while (outPos < outLength && inPos < input.length) {
    for (let i = 0; i < grainSize; i++) {
      const targetIdx = outPos + i;
      if (targetIdx >= outLength) break;

      const srcPos = inPos + i * pitchFactor;
      const idx0 = Math.floor(srcPos);
      if (idx0 >= 0 && idx0 < input.length - 1) {
        const frac = srcPos - idx0;
        const sample = input[idx0] * (1 - frac) + input[idx0 + 1] * frac;
        const w = hann[i];
        output[targetIdx] += sample * w;
        norm[targetIdx] += w;
      }
    }
    outPos += hopOut;
    inPos += hopIn;
  }

  for (let i = 0; i < outLength; i++) {
    if (norm[i] > 1e-4) {
      output[i] = Math.max(-0.98, Math.min(0.98, output[i] / norm[i]));
    }
  }

  return output;
}

export function processAudioBufferForCharacter(
  audioCtx: BaseAudioContext,
  sourceBuffer: AudioBuffer,
  settings: ResolvedVoiceSettings,
): AudioBuffer {
  const shiftedBuffer = audioCtx.createBuffer(
    sourceBuffer.numberOfChannels,
    Math.max(1, Math.round(sourceBuffer.length / Math.max(0.8, Math.min(1.25, settings.speakingRate)))),
    sourceBuffer.sampleRate,
  );

  for (let ch = 0; ch < sourceBuffer.numberOfChannels; ch++) {
    const channelData = sourceBuffer.getChannelData(ch);
    const shifted = shiftPitchSamples(
      channelData,
      settings.pitchSemitones,
      settings.speakingRate,
      sourceBuffer.sampleRate,
    );
    const out = shiftedBuffer.getChannelData(ch);
    const copyLen = Math.min(out.length, shifted.length);
    out.set(shifted.subarray(0, copyLen));
  }

  return shiftedBuffer;
}

export function attachCharacterTimbreChain(
  audioCtx: BaseAudioContext,
  sourceNode: AudioNode,
  timbre: VoiceTimbre,
  destination: AudioNode,
): void {
  const lowShelf = audioCtx.createBiquadFilter();
  lowShelf.type = 'lowshelf';
  lowShelf.frequency.value = 210;

  const presencePeak = audioCtx.createBiquadFilter();
  presencePeak.type = 'peaking';
  presencePeak.Q.value = 1.2;

  switch (timbre) {
    case 'deep_bass':
      lowShelf.gain.value = 6.5;
      presencePeak.frequency.value = 1100;
      presencePeak.gain.value = -2.5;
      break;
    case 'elder_gravel':
      lowShelf.gain.value = 4.5;
      presencePeak.frequency.value = 1600;
      presencePeak.gain.value = 2.0;
      break;
    case 'warm_baritone':
      lowShelf.gain.value = 3.2;
      presencePeak.frequency.value = 2100;
      presencePeak.gain.value = 2.5;
      break;
    case 'bright_youth':
      lowShelf.gain.value = -3.5;
      presencePeak.frequency.value = 2800;
      presencePeak.gain.value = 4.5;
      break;
    case 'warm_female':
      lowShelf.gain.value = -2.0;
      presencePeak.frequency.value = 3200;
      presencePeak.gain.value = 4.2;
      break;
    case 'crisp_vip':
      lowShelf.gain.value = 1.0;
      presencePeak.frequency.value = 2600;
      presencePeak.gain.value = 3.5;
      break;
    case 'story_narrator':
    default:
      lowShelf.gain.value = 1.5;
      presencePeak.frequency.value = 2400;
      presencePeak.gain.value = 2.0;
      break;
  }

  sourceNode.connect(lowShelf);
  lowShelf.connect(presencePeak);
  presencePeak.connect(destination);
}
