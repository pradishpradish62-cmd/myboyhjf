import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFallbackStoryboard,
  calculateTotalDuration,
  computeMouthSyncState,
  doesCharacterMatchSpeaker,
  formatTimecode,
  generateSrtCaptions,
  getActiveSceneAtTime,
  getCharacterVoiceRate,
  getDimensions,
  getSceneStartTime,
  getSpeechLanguageCode,
  getTtsLangParam,
  normalizeScenesToTargetDuration,
  pickMotifForText,
  splitTtsChunks,
} from './videoLogic';
import {
  buildDefaultCharacterRoster,
  buildShowroomBossRoster,
  normalizeUniqueCharacterRoster,
  resolveSceneVoiceSettings,
  shiftPitchSamples,
} from './voiceEngine';
import { computeBgmDuckingGain, computeCinemaBeatPulse } from './cinemaAudioEngine';
import type { Scene } from '../types/video';

const sampleScenes: Scene[] = [
  {
    id: 's1',
    order: 1,
    headline: 'Morning Sun',
    narration: 'Sunlight warms our planet every morning.',
    caption: 'Sunlight warms our planet.',
    visualMotif: 'mountain_dawn',
    cameraMotion: 'zoom_in',
    accentColor: '#F59E0B',
    bgFrom: '#101929',
    bgTo: '#2D1E2F',
    durationSec: 4,
  },
  {
    id: 's2',
    order: 2,
    headline: 'Ocean Clouds',
    narration: 'Warm air lifts water vapor into the sky.',
    caption: 'Warm air lifts water into clouds.',
    visualMotif: 'ocean_depth',
    cameraMotion: 'pan_right',
    accentColor: '#38BDF8',
    bgFrom: '#061A2B',
    bgTo: '#0A334B',
    durationSec: 6,
  },
];

test('getDimensions returns exact HD and 720p dimensions for 16:9 and 9:16', () => {
  assert.deepEqual(getDimensions('16:9', '1080p'), { width: 1920, height: 1080 });
  assert.deepEqual(getDimensions('16:9', '720p'), { width: 1280, height: 720 });
  assert.deepEqual(getDimensions('9:16', '1080p'), { width: 1080, height: 1920 });
  assert.deepEqual(getDimensions('9:16', '720p'), { width: 720, height: 1280 });
});

test('calculateTotalDuration and getSceneStartTime compute accurate totals', () => {
  assert.equal(calculateTotalDuration(sampleScenes), 10);
  assert.equal(getSceneStartTime(sampleScenes, 0), 0);
  assert.equal(getSceneStartTime(sampleScenes, 1), 4);
});

test('getActiveSceneAtTime locates scenes and computes crossfade transitionAlpha', () => {
  const first = getActiveSceneAtTime(sampleScenes, 1.5, 0.5);
  assert.ok(first);
  assert.equal(first.sceneIndex, 0);
  assert.equal(first.transitionAlpha, 0);

  const crossfade = getActiveSceneAtTime(sampleScenes, 3.75, 0.5);
  assert.ok(crossfade);
  assert.equal(crossfade.sceneIndex, 0);
  assert.equal(crossfade.nextScene?.id, 's2');
  assert.equal(crossfade.transitionAlpha, 0.5);

  const second = getActiveSceneAtTime(sampleScenes, 5.0, 0.5);
  assert.ok(second);
  assert.equal(second.sceneIndex, 1);
  assert.equal(second.sceneElapsedSec, 1);
  assert.equal(second.nextScene, null);
});

test('formatTimecode formats mm:ss cleanly', () => {
  assert.equal(formatTimecode(0), '00:00');
  assert.equal(formatTimecode(9), '00:09');
  assert.equal(formatTimecode(65.4), '01:05');
});

test('generateSrtCaptions produces valid numbered SRT blocks', () => {
  const srt = generateSrtCaptions(sampleScenes);
  assert.match(srt, /^1\n00:00:00,000 --> 00:00:04,000\nSunlight warms our planet\./);
  assert.match(srt, /2\n00:00:04,000 --> 00:00:10,000\nWarm air lifts water into clouds\./);
});

test('buildFallbackStoryboard creates 2-minute character reel storyboards accurately', () => {
  const result = buildFallbackStoryboard('Animal crew road trip comedy', {
    style: 'character_reel',
    language: 'Hinglish',
    targetDuration: 120,
  });
  assert.equal(result.scenes.length, 15);
  assert.equal(calculateTotalDuration(result.scenes), 120);
  assert.ok(result.scenes.some((s) => s.character && s.character !== 'none'));
});

test('normalizeScenesToTargetDuration scales scenes to 60s and 120s accurately', () => {
  const oneMin = normalizeScenesToTargetDuration(sampleScenes, 60);
  assert.equal(calculateTotalDuration(oneMin), 60);

  const twoMin = normalizeScenesToTargetDuration(sampleScenes, 120);
  assert.equal(calculateTotalDuration(twoMin), 120);
});

test('Tamil language mapping and Tamil 2-minute fallback storyboard work cleanly', () => {
  assert.equal(getSpeechLanguageCode('Tamil'), 'ta-IN');
  assert.equal(getSpeechLanguageCode('Hinglish'), 'en-IN');

  const tamilStory = buildFallbackStoryboard('தமிழ் க்ரூ மலைப்பாதை பயணம்', {
    style: 'character_reel',
    language: 'Tamil',
    targetDuration: 120,
  });
  assert.equal(tamilStory.scenes.length, 15);
  assert.equal(calculateTotalDuration(tamilStory.scenes), 120);
  assert.match(tamilStory.scenes[0].narration, /[\u0B80-\u0BFF]/);
});

test('computeMouthSyncState syncs mouth open/close with playback, voice, language, and speaker', () => {
  const paused = computeMouthSyncState({
    text: 'நண்பர்களே, வணக்கம்!',
    language: 'Tamil',
    elapsedSec: 1.2,
    durationSec: 8,
    isPlaying: false,
    voiceActive: true,
  });
  assert.equal(paused.isSpeaking, false);
  assert.equal(paused.open, 0);

  const muted = computeMouthSyncState({
    text: 'Hello friends!',
    language: 'English',
    elapsedSec: 1.2,
    durationSec: 8,
    isPlaying: true,
    voiceActive: false,
  });
  assert.equal(muted.isSpeaking, false);
  assert.equal(muted.open, 0);

  const speakingTamil = computeMouthSyncState({
    text: 'நண்பர்களே, நம்ம பிளாக் எஸ்யூவி மலைப்பாதையில் செம வேகமாக வருகிறது!',
    language: 'Tamil',
    elapsedSec: 1.4,
    durationSec: 8,
    isPlaying: true,
    voiceActive: true,
    speechHint: { isSpeaking: true, activeWord: 'மலைப்பாதையில்', timeSinceBoundarySec: 0.08 },
  });
  assert.equal(speakingTamil.isSpeaking, true);
  assert.ok(speakingTamil.open > 0.25);

  const endedLine = computeMouthSyncState({
    text: 'Short line.',
    language: 'English',
    elapsedSec: 6.5,
    durationSec: 8,
    isPlaying: true,
    voiceActive: true,
    speechHint: { isSpeaking: false, ended: true },
  });
  assert.equal(endedLine.isSpeaking, false);
  assert.equal(endedLine.open, 0);

  assert.equal(doesCharacterMatchSpeaker('tiger_kid', 'Cool Kid'), true);
  assert.equal(doesCharacterMatchSpeaker('tiger_boss', 'Cool Kid'), false);
  assert.equal(doesCharacterMatchSpeaker('bull_facepalm', 'Bull Muscle'), true);
});

test('splitTtsChunks, getTtsLangParam, and getCharacterVoiceRate handle multilingual narration cleanly', () => {
  assert.equal(getTtsLangParam('Tamil'), 'ta');
  assert.equal(getTtsLangParam('Hinglish'), 'en-IN');
  assert.equal(getTtsLangParam('Hindi'), 'hi');

  assert.ok(getCharacterVoiceRate('Cool Kid') > 1.05);
  assert.ok(getCharacterVoiceRate('Bull Muscle') < 0.95);
  assert.equal(getCharacterVoiceRate('Tiger Boss'), 1.0);

  const longLine =
    'நண்பர்களே, நம்ம பிளாக் எஸ்யூவி மலைப்பாதையில் செம வேகமாக ட்ரிஃப்ட் அடித்து வருகிறது. எல்லாரும் சீட் பெல்ட் போட்டுக்கொள்ளுங்கள், நாம் பெரிய மேன்ஷனுக்குச் செல்கிறோம்!';
  const chunks = splitTtsChunks(longLine, 80);
  assert.ok(chunks.length >= 2);
  assert.ok(chunks.every((c) => c.length <= 80));
  assert.equal(chunks.join(' '), longLine);
});

test('normalizeUniqueCharacterRoster and resolveSceneVoiceSettings guarantee distinct voices per character', () => {
  const roster = normalizeUniqueCharacterRoster([
    { character_id: 'CHAR_1', name: 'Hero', voice_profile: 'Deep male voice' },
    { character_id: 'CHAR_2', name: 'Sidekick', voice_profile: 'Deep male voice' },
    { character_id: 'CHAR_3', name: 'Kid', voice_profile: 'Energetic kid voice' },
    { character_id: 'CHAR_4', name: 'Queen', voice_profile: 'Warm young female voice' },
  ]);
  assert.equal(roster.length, 4);
  const voiceNames = new Set(roster.map((c) => c.voiceName));
  const pitches = new Set(roster.map((c) => c.pitchSemitones));
  const profiles = new Set(roster.map((c) => c.voiceProfile));
  assert.equal(voiceNames.size, 4);
  assert.equal(pitches.size, 4);
  assert.equal(profiles.size, 4);

  const defaultRoster = buildDefaultCharacterRoster(true);
  const story = buildFallbackStoryboard('Tamil tiger crew comedy', {
    style: 'character_reel',
    language: 'Tamil',
    targetDuration: 120,
  });
  assert.ok(story.characters.length >= 5);
  assert.ok(story.scenes[1].visualPrompt?.includes('Unreal Engine 5'));
  assert.ok(story.scenes[1].visualPrompt?.includes('no distorted faces'));

  const tigerVoice = resolveSceneVoiceSettings(story.scenes[1], defaultRoster);
  const kidVoice = resolveSceneVoiceSettings(story.scenes[2], defaultRoster);
  const bullVoice = resolveSceneVoiceSettings(story.scenes[3], defaultRoster);
  assert.notEqual(tigerVoice.pitchSemitones, kidVoice.pitchSemitones);
  assert.notEqual(kidVoice.pitchSemitones, bullVoice.pitchSemitones);
  assert.notEqual(tigerVoice.timbre, bullVoice.timbre);
  assert.ok(bullVoice.pitchSemitones < -3);
  assert.ok(kidVoice.pitchSemitones > 4);
});

test('buildShowroomBossRoster, luxury motif picker, and Cinema BGM beat/ducking work accurately', () => {
  const showroomRoster = buildShowroomBossRoster(true);
  assert.equal(showroomRoster.length, 5);
  assert.equal(new Set(showroomRoster.map((c) => c.characterId)).size, 5);
  assert.equal(new Set(showroomRoster.map((c) => c.pitchSemitones)).size, 5);
  assert.equal(new Set(showroomRoster.map((c) => c.voiceName)).size, 5);

  const sheruStory = buildFallbackStoryboard('ஷேரு பாய் லக்சரி வாட்ச் ஷோரூம் கதை', {
    style: 'character_reel',
    language: 'Tamil',
    targetDuration: 120,
  });
  assert.equal(sheruStory.scenes.length, 15);
  assert.equal(sheruStory.scenes[0].visualMotif, 'luxury_showroom_trio');
  assert.equal(sheruStory.scenes[1].visualMotif, 'luxury_watch_counter');
  assert.equal(sheruStory.scenes[2].visualMotif, 'white_lion_boss_closeup');
  assert.equal(sheruStory.scenes[3].visualMotif, 'elephant_boss_closeup');

  const foxVoice = resolveSceneVoiceSettings(sheruStory.scenes[1], sheruStory.characters);
  const elephantVoice = resolveSceneVoiceSettings(sheruStory.scenes[3], sheruStory.characters);
  assert.ok(elephantVoice.pitchSemitones < -4.5);
  assert.ok(foxVoice.pitchSemitones > 2.0);
  assert.notEqual(foxVoice.voiceName, elephantVoice.voiceName);

  assert.equal(pickMotifForText('Diamond watch boutique showroom', 0), 'luxury_watch_counter');
  assert.equal(pickMotifForText('Golden palace doors open wide', 1), 'golden_palace_doors');

  assert.equal(computeCinemaBeatPulse(0, 'mass_boss'), 1);
  assert.ok(computeCinemaBeatPulse(0.25, 'mass_boss') < 0.3);
  assert.equal(computeCinemaBeatPulse(0, 'none'), 0);

  const loudBgm = computeBgmDuckingGain('mass_boss', false);
  const duckedBgm = computeBgmDuckingGain('mass_boss', true);
  assert.ok(loudBgm > duckedBgm * 2);
  assert.equal(computeBgmDuckingGain('none', false), 0);
});

test('shiftPitchSamples shifts vocal pitch independently of speaking tempo length', () => {
  const sampleRate = 24000;
  const input = new Float32Array(sampleRate);
  for (let i = 0; i < input.length; i++) {
    input[i] = Math.sin((2 * Math.PI * 220 * i) / sampleRate) * 0.5;
  }

  const deepOut = shiftPitchSamples(input, -4.5, 1.0, sampleRate);
  assert.equal(deepOut.length, input.length);
  const fastKidOut = shiftPitchSamples(input, 5.0, 1.1, sampleRate);
  assert.equal(fastKidOut.length, Math.round(input.length / 1.1));
  assert.ok(deepOut.some((v) => Math.abs(v) > 0.1));
});
