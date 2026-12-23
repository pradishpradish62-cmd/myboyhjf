import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  buildCinematicVisualPrompt,
  buildFallbackStoryboard,
  getTtsLangParam,
  splitTtsChunks,
} from './src/utils/videoLogic.ts';
import { normalizeUniqueCharacterRoster } from './src/utils/voiceEngine.ts';
import type { VideoLanguage } from './src/types/video.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const VALID_MOTIFS = new Set([
  'luxury_showroom_trio',
  'luxury_watch_counter',
  'white_lion_boss_closeup',
  'elephant_boss_closeup',
  'golden_palace_doors',
  'mansion_luxury',
  'mountain_suv_drift',
  'mountain_pass_crew',
  'mountain_dawn',
  'ocean_depth',
  'cosmos_orbit',
  'forest_light',
  'city_twilight',
  'neural_flow',
  'warm_editorial',
  'desert_horizon',
]);

const VALID_CHARACTERS = new Set([
  'none',
  'showroom_crew',
  'white_lion',
  'black_panther',
  'elephant_boss',
  'fox_manager',
  'crew_trio',
  'tiger_boss',
  'tiger_kid',
  'bull_facepalm',
  'lion_king',
]);

const VALID_MOTIONS = new Set([
  'zoom_in',
  'zoom_out',
  'pan_right',
  'pan_left',
  'drift_up',
]);

const STYLE_INSTRUCTIONS: Record<string, string> = {
  character_reel:
    'Write a blockbuster 8K cinema animal boss story (like Sheru Bhai White Lion, Elephant Boss, Black Panther, Fox Watch Manager, or Tiger Boss Crew) set inside gold-lit luxury watch showrooms, grand neoclassical marble mansions, carved golden palace doors, and drifting black SUV mountain roads. Each scene has one distinct speaking character with punchy, dramatic, easy-to-understand dialogue.',
  simple_clear:
    'Use very simple, clear, everyday words that anyone can understand immediately. Short sentences, friendly tone, zero jargon.',
  storytelling:
    'Write like a warm, vivid narrator telling an easy-to-follow story with clear imagery.',
  kids_friendly:
    'Explain gently and playfully so even an 8-year-old understands right away, with short upbeat sentences.',
  quick_explainer:
    'Use crisp, direct, punchy statements that explain the key idea step-by-step without filler.',
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, hasKey: Boolean(getAiClient()) });
  });

  app.post('/api/storyboard', async (req, res) => {
    try {
      const sourceText = String(req.body?.sourceText || '').trim();
      const style = String(req.body?.style || 'character_reel');
      const language = String(req.body?.language || 'English');
      const rawTarget = Number(req.body?.targetDuration || 120);
      const targetDuration = rawTarget >= 100 ? 120 : rawTarget >= 50 ? 60 : 20;
      const desiredSceneCount = targetDuration === 120 ? 15 : targetDuration === 60 ? 9 : 4;
      const perSceneDuration = Math.round(targetDuration / desiredSceneCount);

      if (!sourceText) {
        return res.status(400).json({ error: 'Please enter some text or an idea first.' });
      }

      const ai = getAiClient();
      if (!ai) {
        return res.status(503).json({
          error: 'Gemini API key is not configured on the server.',
          code: 'NO_API_KEY',
        });
      }

      const styleGuide = STYLE_INSTRUCTIONS[style] || STYLE_INSTRUCTIONS.simple_clear;
      const isCharacterReel = style === 'character_reel';

      const systemMasterPrompt = `You are an expert cinematic director, 3D graphics supervisor, and voice-casting producer. When given a user's video idea, expand it into a production-ready JSON storyboard with ultra-high-definition visual prompts and distinct multi-character voice assignments.

STRICT VISUAL & GRAPHICS RULES:
1. Every visual_prompt MUST enforce photorealistic, high-budget cinema quality: Unreal Engine 5 render style, 8k resolution, hyper-detailed skin/fur and fabric textures, ray-traced reflections, cinematic volumetric lighting, dramatic rim light, shot on 35mm lens, f/1.8 shallow depth of field, natural physics, smooth camera motion, sharp focus.
2. Explicitly include negative quality safeguards in every visual_prompt: no distorted faces, no extra fingers or limbs, no plastic skin, no low-poly artifacts, no flickering backgrounds, natural lip-sync posture.
3. Maintain strict visual consistency for each character's clothing, face, and environment across every scene.

STRICT MULTI-CHARACTER VOICE RULES:
1. Assign every speaking character a unique character_id (CHAR_1, CHAR_2, etc.) and a distinct voice_profile (specifying gender, age, pitch, accent, and vocal texture) plus a distinct pitchSemitones (-5.5 to +6.0) and speakingRate (0.88 to 1.14). Never assign the same voice profile to two different characters.
2. Break the video into sequential scenes where only one character speaks per scene so the audio engine can switch voices cleanly.`;

      const prompt = [
        systemMasterPrompt,
        `Expand the user's video idea into ${desiredSceneCount} sequential scenes (~${targetDuration} seconds total) in ${language}.`,
        `Language & tone rule: ${styleGuide}`,
        language === 'Hinglish'
          ? 'Write natural Hinglish (Hindi words written cleanly in Roman/English letters like "Dosto, aaj hum...", "Chachu style hona chahiye!").'
          : language === 'Tamil'
          ? 'Write natural, spoken everyday Tamil in clean Tamil script (தமிழ் எழுத்துகளில் — e.g. "நண்பர்களே, இன்னைக்கு நம்ம க்ரூ...", "சித்தப்பா, ஸ்டைல் எப்பவும் டாப்!") for headline and dialogue so Tamil voice synthesis reads it naturally.'
          : '',
        `Return characters (unique character_id CHAR_1..CHAR_N, name, visual_appearance, voice_profile, pitchSemitones, speakingRate) AND scenes where each scene has:`,
        `- scene_number, duration_seconds (integer around ${perSceneDuration} between 5 and 10), speaker_id (must match a character_id), headline (3-6 punchy words in ${language}), dialogue (1-2 easy spoken sentences in ${language}), emotion (e.g. confident, excited, shocked, warm, calm), visual_prompt (8k UE5 prompt + speaker visual_appearance + negative safeguards),`,
        `- character stage sprite match from [${isCharacterReel ? 'showroom_crew, white_lion, black_panther, elephant_boss, fox_manager, crew_trio, tiger_boss, tiger_kid, bull_facepalm, lion_king, none' : 'none'}],`,
        `- visualMotif from [luxury_showroom_trio, luxury_watch_counter, white_lion_boss_closeup, elephant_boss_closeup, golden_palace_doors, mansion_luxury, mountain_suv_drift, mountain_pass_crew, mountain_dawn, ocean_depth, cosmos_orbit, forest_light, city_twilight, neural_flow, warm_editorial, desert_horizon],`,
        `- cameraMotion from [zoom_in, zoom_out, pan_right, pan_left, drift_up].`,
        `User input:\n"""\n${sourceText.slice(0, 2500)}\n"""`,
      ]
        .filter(Boolean)
        .join('\n');

      type RawCharacter = {
        character_id?: string;
        name?: string;
        visual_appearance?: string;
        voice_profile?: string;
        pitchSemitones?: number;
        speakingRate?: number;
      };

      type RawScene = {
        scene_number?: number;
        duration_seconds?: number;
        speaker_id?: string;
        headline?: string;
        dialogue?: string;
        emotion?: string;
        visual_prompt?: string;
        character?: string;
        visualMotif?: string;
        cameraMotion?: string;
      };

      type RawStoryboardPayload = {
        title?: string;
        characters?: RawCharacter[];
        scenes?: RawScene[];
      };

      const callGeminiStoryboard = async (): Promise<RawStoryboardPayload> => {
        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              required: ['title', 'characters', 'scenes'],
              properties: {
                title: {
                  type: Type.STRING,
                  description: 'Short clear title for the video.',
                },
                characters: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    required: ['character_id', 'name', 'visual_appearance', 'voice_profile'],
                    properties: {
                      character_id: { type: Type.STRING },
                      name: { type: Type.STRING },
                      visual_appearance: { type: Type.STRING },
                      voice_profile: { type: Type.STRING },
                      pitchSemitones: { type: Type.NUMBER },
                      speakingRate: { type: Type.NUMBER },
                    },
                  },
                },
                scenes: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    required: [
                      'scene_number',
                      'duration_seconds',
                      'speaker_id',
                      'headline',
                      'dialogue',
                      'emotion',
                      'visual_prompt',
                      'character',
                      'visualMotif',
                      'cameraMotion',
                    ],
                    properties: {
                      scene_number: { type: Type.INTEGER },
                      duration_seconds: { type: Type.INTEGER },
                      speaker_id: { type: Type.STRING },
                      headline: { type: Type.STRING },
                      dialogue: { type: Type.STRING },
                      emotion: { type: Type.STRING },
                      visual_prompt: { type: Type.STRING },
                      character: { type: Type.STRING },
                      visualMotif: { type: Type.STRING },
                      cameraMotion: { type: Type.STRING },
                    },
                  },
                },
              },
            },
          },
        });

        const cleaned = (response.text || '{}')
          .trim()
          .replace(/^```json\s*/i, '')
          .replace(/^```\s*/i, '')
          .replace(/```$/i, '')
          .trim();

        const firstBrace = cleaned.indexOf('{');
        const lastBrace = cleaned.lastIndexOf('}');
        const jsonText =
          firstBrace >= 0 && lastBrace > firstBrace
            ? cleaned.slice(firstBrace, lastBrace + 1)
            : cleaned;

        return JSON.parse(jsonText) as RawStoryboardPayload;
      };

      let parsed: RawStoryboardPayload | null = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const candidate = await callGeminiStoryboard();
          if (Array.isArray(candidate.scenes) && candidate.scenes.length > 0) {
            parsed = candidate;
            break;
          }
        } catch (attemptErr) {
          console.warn(
            `[storyboard attempt ${attempt + 1}]`,
            attemptErr instanceof Error ? attemptErr.message : attemptErr,
          );
        }
      }

      if (!parsed || !Array.isArray(parsed.scenes) || parsed.scenes.length === 0) {
        const fallback = buildFallbackStoryboard(sourceText, {
          style: style as
            | 'character_reel'
            | 'simple_clear'
            | 'storytelling'
            | 'kids_friendly'
            | 'quick_explainer',
          language: language as VideoLanguage,
          targetDuration: targetDuration as 20 | 60 | 120,
        });
        return res.json({
          title: fallback.title,
          characters: fallback.characters,
          scenes: fallback.scenes.map((s) => ({
            headline: s.headline,
            narration: s.narration,
            caption: s.caption,
            speaker: s.speaker,
            speakerId: s.speakerId,
            emotion: s.emotion,
            visualPrompt: s.visualPrompt,
            character: s.character || 'none',
            visualMotif: s.visualMotif,
            cameraMotion: s.cameraMotion,
            durationSec: s.durationSec,
          })),
          fallback: true,
        });
      }

      const normalizedCharacters = normalizeUniqueCharacterRoster(
        Array.isArray(parsed.characters) && parsed.characters.length > 0
          ? parsed.characters
          : [{ character_id: 'CHAR_1', name: 'Narrator', voice_profile: 'Studio narrator voice' }],
      );
      const charById = new Map(
        normalizedCharacters.map((c) => [c.characterId.toLowerCase(), c]),
      );

      const sanitizedScenes = parsed.scenes.slice(0, 18).map((s, idx) => {
        const speakerIdRaw = String(s.speaker_id || '').trim();
        const matchedChar =
          charById.get(speakerIdRaw.toLowerCase()) ||
          normalizedCharacters[idx % normalizedCharacters.length];
        const dialogue = String(s.dialogue || s.headline || '').trim();
        const headline = String(s.headline || `Scene ${idx + 1}`).trim();
        const visualPrompt =
          String(s.visual_prompt || '').trim() ||
          buildCinematicVisualPrompt(matchedChar.visualAppearance, headline);

        return {
          headline,
          narration: dialogue,
          caption: dialogue,
          speaker: matchedChar.name,
          speakerId: matchedChar.characterId,
          emotion: String(s.emotion || 'confident').trim(),
          visualPrompt,
          character: VALID_CHARACTERS.has(String(s.character))
            ? String(s.character)
            : isCharacterReel
            ? 'showroom_crew'
            : 'none',
          visualMotif: VALID_MOTIFS.has(String(s.visualMotif))
            ? String(s.visualMotif)
            : isCharacterReel
            ? 'luxury_showroom_trio'
            : 'mountain_dawn',
          cameraMotion: VALID_MOTIONS.has(String(s.cameraMotion))
            ? String(s.cameraMotion)
            : 'zoom_in',
          durationSec: Math.max(4, Math.min(12, Number(s.duration_seconds) || perSceneDuration)),
        };
      });

      return res.json({
        title: String(parsed.title || 'Easy Video Story').trim(),
        characters: normalizedCharacters,
        scenes: sanitizedScenes,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to build storyboard.';
      console.error('[storyboard error]', message);
      return res.status(500).json({ error: message });
    }
  });

  app.post('/api/voiceover', async (req, res) => {
    try {
      const text = String(req.body?.text || '').trim();
      const rawVoiceName = String(req.body?.voiceName || 'Kore');
      const voiceProfile = String(req.body?.voiceProfile || '').trim();
      const speaker = String(req.body?.speaker || '').trim();
      const emotion = String(req.body?.emotion || '').trim();
      const language = String(req.body?.language || 'English') as VideoLanguage;

      // Map strictly to documented Gemini 3.8 TTS prebuilt voices to avoid 400 validation errors
      const geminiVoiceMap: Record<string, string> = {
        Kore: 'Kore',
        Zephyr: 'Zephyr',
        Puck: 'Puck',
        Fenrir: 'Fenrir',
        Charon: 'Charon',
        Aoede: 'Kore',
      };
      const safeVoice = geminiVoiceMap[rawVoiceName] || 'Kore';

      if (!text) {
        return res.status(400).json({ error: 'Narration text is required.' });
      }

      const ai = getAiClient();
      if (ai) {
        const styleDirective = [
          voiceProfile || `Expressive cinema voice acting in ${language}`,
          emotion ? `Emotion: ${emotion}` : '',
          language ? `Speak naturally in ${language} with crisp studio articulation.` : '',
        ]
          .filter(Boolean)
          .join('. ');

        const ttsAttempts: Array<{ model: string; useVoiceDesign: boolean }> = [
          { model: 'gemini-3.8-flash-tts', useVoiceDesign: Boolean(voiceProfile || emotion) },
          { model: 'gemini-3.8-flash-lite-tts', useVoiceDesign: false },
        ];

        for (const attempt of ttsAttempts) {
          try {
            const configPayload: Record<string, unknown> = {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: safeVoice },
                },
              },
            };
            if (attempt.useVoiceDesign) {
              configPayload.speechMetadata = {
                speaker: speaker || safeVoice,
                style: styleDirective.slice(0, 220),
              };
            }

            const ttsRes = await ai.models.generateContent({
              model: attempt.model,
              contents: [
                {
                  role: 'user',
                  parts: [{ text: text.slice(0, 600) }],
                },
              ],
              config: configPayload,
            });
            const inlineAudio = ttsRes.candidates?.[0]?.content?.parts?.[0]?.inlineData;
            if (inlineAudio?.data) {
              return res.json({
                audioBase64: inlineAudio.data,
                mimeType: inlineAudio.mimeType || 'audio/wav',
                engine: attempt.model,
              });
            }
          } catch (ttsErr) {
            console.warn(
              `[voiceover ${attempt.model} fallback]`,
              ttsErr instanceof Error ? ttsErr.message : ttsErr,
            );
          }
        }
      }

      const tl = getTtsLangParam(language);
      const chunks = splitTtsChunks(text.slice(0, 900), 180);
      const mp3Buffers: Buffer[] = [];

      for (const chunk of chunks) {
        const ttsUrl = `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=${encodeURIComponent(
          tl,
        )}&q=${encodeURIComponent(chunk)}`;
        const ttsResp = await fetch(ttsUrl, {
          headers: {
            'User-Agent': 'Mozilla/5.0',
          },
        });
        if (ttsResp.ok) {
          const arrayBuf = await ttsResp.arrayBuffer();
          if (arrayBuf.byteLength > 0) {
            mp3Buffers.push(Buffer.from(arrayBuf));
          }
        }
      }

      if (mp3Buffers.length > 0) {
        const combined = Buffer.concat(mp3Buffers);
        return res.json({
          audioBase64: combined.toString('base64'),
          mimeType: 'audio/mpeg',
          engine: 'multilingual_mp3',
        });
      }

      return res.json({ audioBase64: null, fallback: 'browser_speech' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Voiceover synthesis failed.';
      console.warn('[voiceover fallback]', message);
      return res.json({ audioBase64: null, fallback: 'browser_speech' });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ClarityReel server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
