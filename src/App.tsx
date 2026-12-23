import React, { useCallback, useEffect, useRef, useState } from 'react';
import { HeaderBar } from './components/HeaderBar';
import { CreationPanel } from './components/CreationPanel';
import { VideoStage } from './components/VideoStage';
import { StoryboardEditor } from './components/StoryboardEditor';
import { TemplatesSection } from './components/TemplatesSection';
import { ExportModal } from './components/ExportModal';
import { PRESET_PROJECTS } from './data/presets';
import {
  AspectRatio,
  CharacterCast,
  MOTIF_PALETTES,
  ReadingStyle,
  ResolutionPreset,
  Scene,
  TargetDuration,
  VideoLanguage,
  VideoProject,
  VisualMotif,
  VoiceName,
} from './types/video';
import {
  buildFallbackStoryboard,
  calculateTotalDuration,
  getActiveSceneAtTime,
  normalizeScenesToTargetDuration,
} from './utils/videoLogic';
import { resolveSceneVoiceSettings } from './utils/voiceEngine';

const STORAGE_KEY = 'clarityreel_active_project_v5';

function loadInitialProject(): VideoProject {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as VideoProject;
      if (parsed && Array.isArray(parsed.scenes) && parsed.scenes.length > 0) {
        return {
          ...parsed,
          targetDuration: parsed.targetDuration || 120,
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return PRESET_PROJECTS[0];
}

export default function App() {
  const [project, setProject] = useState<VideoProject>(loadInitialProject);
  const [sourceText, setSourceText] = useState<string>(() => loadInitialProject().sourceText);
  const [style, setStyle] = useState<ReadingStyle>(() => loadInitialProject().style);
  const [language, setLanguage] = useState<VideoLanguage>(() => loadInitialProject().language);
  const [targetDuration, setTargetDuration] = useState<TargetDuration>(
    () => loadInitialProject().targetDuration || 120,
  );
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(() => loadInitialProject().aspectRatio);
  const [resolution, setResolution] = useState<ResolutionPreset>(
    () => loadInitialProject().resolution,
  );
  const [includeVoiceover, setIncludeVoiceover] = useState<boolean>(
    () => loadInitialProject().includeVoiceover,
  );
  const [voiceName, setVoiceName] = useState<VoiceName>(() => loadInitialProject().voiceName);

  const [selectedSceneId, setSelectedSceneId] = useState<string>(
    () => loadInitialProject().scenes[0]?.id || '',
  );
  const [currentTimeSec, setCurrentTimeSec] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [soundMuted, setSoundMuted] = useState<boolean>(false);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [generationStep, setGenerationStep] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState<boolean>(false);

  const totalDuration = Math.max(2, calculateTotalDuration(project.scenes));
  const rafRef = useRef<number | null>(null);
  const lastFrameMsRef = useRef<number>(0);

  useEffect(() => {
    try {
      const lightweight: VideoProject = {
        ...project,
        scenes: project.scenes.map(({ audioBase64: _a, audioMimeType: _m, ...rest }) => ({
          ...rest,
          audioStatus: 'idle',
        })),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(lightweight));
    } catch {
      // ignore storage quota errors
    }
  }, [project]);

  useEffect(() => {
    if (!project.scenes.some((s) => s.id === selectedSceneId)) {
      setSelectedSceneId(project.scenes[0]?.id || '');
    }
  }, [project.scenes, selectedSceneId]);

  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      return;
    }

    lastFrameMsRef.current = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastFrameMsRef.current) / 1000);
      lastFrameMsRef.current = now;

      setCurrentTimeSec((prev) => {
        const next = prev + dt;
        if (next >= totalDuration) {
          setIsPlaying(false);
          return totalDuration;
        }
        return next;
      });

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, totalDuration]);

  useEffect(() => {
    if (!isPlaying) return;
    const frame = getActiveSceneAtTime(project.scenes, currentTimeSec);
    if (frame && frame.scene.id !== selectedSceneId) {
      setSelectedSceneId(frame.scene.id);
    }
  }, [isPlaying, currentTimeSec, project.scenes, selectedSceneId]);

  const fetchingVoiceRef = useRef<Set<string>>(new Set());
  const synthesizingProjectIdRef = useRef<string | null>(null);

  const fetchSceneVoiceover = useCallback(
    async (
      text: string,
      voice: VoiceName,
      lang: VideoLanguage,
      meta?: { voiceProfile?: string; speaker?: string; emotion?: string },
    ) => {
      try {
        const res = await fetch('/api/voiceover', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text,
            voiceName: voice,
            language: lang,
            voiceProfile: meta?.voiceProfile,
            speaker: meta?.speaker,
            emotion: meta?.emotion,
          }),
        });
        if (!res.ok) return null;
        const data = (await res.json()) as { audioBase64?: string | null; mimeType?: string };
        if (!data.audioBase64) return null;
        return {
          audioBase64: data.audioBase64,
          audioMimeType: data.mimeType || 'audio/mpeg',
        };
      } catch {
        return null;
      }
    },
    [],
  );

  const synthesizeProjectVoices = useCallback(
    async (targetProject: VideoProject) => {
      if (synthesizingProjectIdRef.current === targetProject.id) return;
      synthesizingProjectIdRef.current = targetProject.id;

      const firstScene = targetProject.scenes[0];
      if (!firstScene) return;

      if (!firstScene.audioBase64) {
        fetchingVoiceRef.current.add(firstScene.id);
        const firstVoice = resolveSceneVoiceSettings(
          firstScene,
          targetProject.characters,
          targetProject.voiceName,
        );
        const firstAudio = await fetchSceneVoiceover(
          firstScene.narration,
          firstVoice.voiceName,
          targetProject.language,
          {
            voiceProfile: firstVoice.voiceProfile,
            speaker: firstVoice.speakerName,
            emotion: firstScene.emotion,
          },
        );
        fetchingVoiceRef.current.delete(firstScene.id);
        if (!firstAudio) {
          setProject((curr) =>
            curr.id !== targetProject.id
              ? curr
              : {
                  ...curr,
                  scenes: curr.scenes.map((s) =>
                    s.audioBase64 ? s : { ...s, audioStatus: 'unavailable' },
                  ),
                },
          );
          return;
        }

        setProject((curr) =>
          curr.id !== targetProject.id
            ? curr
            : {
                ...curr,
                scenes: curr.scenes.map((s, idx) =>
                  idx === 0
                    ? {
                        ...s,
                        audioBase64: firstAudio.audioBase64,
                        audioMimeType: firstAudio.audioMimeType,
                        audioStatus: 'ready',
                      }
                    : s.audioBase64
                    ? s
                    : { ...s, audioStatus: 'loading' },
                ),
              },
        );
      }

      const rest = targetProject.scenes.slice(1).filter((s) => !s.audioBase64);
      const batchSize = 3;
      for (let i = 0; i < rest.length; i += batchSize) {
        if (synthesizingProjectIdRef.current !== targetProject.id) break;
        const batch = rest.slice(i, i + batchSize);
        await Promise.all(
          batch.map(async (scene) => {
            if (fetchingVoiceRef.current.has(scene.id)) return;
            fetchingVoiceRef.current.add(scene.id);
            const sceneVoice = resolveSceneVoiceSettings(
              scene,
              targetProject.characters,
              targetProject.voiceName,
            );
            const audio = await fetchSceneVoiceover(
              scene.narration,
              sceneVoice.voiceName,
              targetProject.language,
              {
                voiceProfile: sceneVoice.voiceProfile,
                speaker: sceneVoice.speakerName,
                emotion: scene.emotion,
              },
            );
            fetchingVoiceRef.current.delete(scene.id);
            setProject((curr) => {
              if (curr.id !== targetProject.id) return curr;
              return {
                ...curr,
                scenes: curr.scenes.map((s) =>
                  s.id === scene.id
                    ? audio
                      ? {
                          ...s,
                          audioBase64: audio.audioBase64,
                          audioMimeType: audio.audioMimeType,
                          audioStatus: 'ready',
                        }
                      : { ...s, audioStatus: 'unavailable' }
                    : s,
                ),
              };
            });
          }),
        );
      }
    },
    [fetchSceneVoiceover],
  );

  const applyNewProject = useCallback(
    async (nextProject: VideoProject, synthesizeVoice: boolean) => {
      setProject(nextProject);
      setSelectedSceneId(nextProject.scenes[0]?.id || '');
      setCurrentTimeSec(0);
      setIsPlaying(true);

      if (!synthesizeVoice) return;
      void synthesizeProjectVoices(nextProject);
    },
    [synthesizeProjectVoices],
  );

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = sourceText.trim();
    if (!trimmed) {
      setErrorMsg('Please write or paste a story or topic first so we can build your video.');
      return;
    }

    setErrorMsg(null);
    setIsGenerating(true);
    setGenerationStep(
      targetDuration === 120
        ? 'Writing 2-minute story scenes...'
        : 'Writing easy-to-understand scenes...',
    );

    try {
      const res = await fetch('/api/storyboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceText: trimmed,
          style,
          language,
          targetDuration,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not generate storyboard from server.');
      }

      const rawScenes = Array.isArray(data.scenes) ? data.scenes : [];
      const builtScenes: Scene[] = rawScenes.map(
        (
          item: {
            headline: string;
            narration: string;
            caption: string;
            speaker?: string;
            speakerId?: string;
            emotion?: string;
            visualPrompt?: string;
            character?: CharacterCast;
            visualMotif: VisualMotif;
            cameraMotion: Scene['cameraMotion'];
            durationSec: number;
          },
          idx: number,
        ) => {
          const palette = MOTIF_PALETTES[item.visualMotif] || MOTIF_PALETTES.mountain_dawn;
          return {
            id: `scene-${Date.now()}-${idx + 1}`,
            order: idx + 1,
            headline: item.headline,
            narration: item.narration,
            caption: item.caption,
            speaker: item.speaker,
            speakerId: item.speakerId,
            emotion: item.emotion,
            visualPrompt: item.visualPrompt,
            character: item.character || (style === 'character_reel' ? 'crew_trio' : 'none'),
            visualMotif: item.visualMotif,
            cameraMotion: item.cameraMotion,
            ...palette,
            durationSec: item.durationSec || 8,
            audioStatus: 'idle',
          };
        },
      );

      const normalizedScenes = normalizeScenesToTargetDuration(builtScenes, targetDuration);

      const nextProject: VideoProject = {
        id: `proj-${Date.now()}`,
        title: data.title || 'Easy Video Story',
        sourceText: trimmed,
        style,
        language,
        targetDuration,
        aspectRatio,
        resolution,
        voiceName,
        includeVoiceover,
        includeCaptions: false,
        includeBgm: true,
        bgmMood: style === 'character_reel' ? 'mass_boss' : 'calm_story',
        characters: Array.isArray(data.characters) ? data.characters : undefined,
        scenes: normalizedScenes,
        createdAt: new Date().toISOString(),
      };

      setGenerationStep('Loading animated stage...');
      await applyNewProject(nextProject, includeVoiceover);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not reach the AI story builder right now.';
      setErrorMsg(msg);
    } finally {
      setIsGenerating(false);
      setGenerationStep('');
    }
  };

  const handleOfflineBuild = () => {
    const trimmed = sourceText.trim();
    if (!trimmed) {
      setErrorMsg('Please write or paste some text first.');
      return;
    }
    setErrorMsg(null);
    const fallback = buildFallbackStoryboard(trimmed, {
      style,
      language,
      targetDuration,
    });
    const nextProject: VideoProject = {
      id: `proj-${Date.now()}`,
      title: fallback.title,
      sourceText: trimmed,
      style,
      language,
      targetDuration,
      aspectRatio,
      resolution,
      voiceName,
      includeVoiceover,
      includeCaptions: false,
      includeBgm: true,
      bgmMood: style === 'character_reel' ? 'mass_boss' : 'calm_story',
      characters: fallback.characters,
      scenes: fallback.scenes,
      createdAt: new Date().toISOString(),
    };
    void applyNewProject(nextProject, includeVoiceover);
  };

  const handleSelectTemplate = (tpl: VideoProject) => {
    setErrorMsg(null);
    setSourceText(tpl.sourceText);
    setStyle(tpl.style);
    setLanguage(tpl.language);
    setTargetDuration(tpl.targetDuration);
    setAspectRatio(tpl.aspectRatio);
    setResolution(tpl.resolution);
    setIncludeVoiceover(tpl.includeVoiceover);
    setVoiceName(tpl.voiceName);
    void applyNewProject(tpl, tpl.includeVoiceover);
  };

  const handleNewVideo = () => {
    setIsPlaying(false);
    setSourceText('');
    setErrorMsg(null);
    const input = document.getElementById('video-prompt-input');
    input?.focus();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleUpdateScene = (sceneId: string, patch: Partial<Scene>) => {
    setProject((curr) => ({
      ...curr,
      scenes: curr.scenes.map((s) => (s.id === sceneId ? { ...s, ...patch } : s)),
    }));
  };

  const handleAddScene = () => {
    const idx = project.scenes.length + 1;
    const newScene: Scene = {
      id: `scene-${Date.now()}-${idx}`,
      order: idx,
      headline: 'Next Scene',
      narration: 'Here is the next part of the story in simple words.',
      caption: 'Next part of the story!',
      speaker: project.style === 'character_reel' ? 'Tiger Boss' : 'Narrator',
      character: project.style === 'character_reel' ? 'tiger_boss' : 'none',
      visualMotif:
        project.style === 'character_reel' ? 'mountain_pass_crew' : 'warm_editorial',
      cameraMotion: 'zoom_in',
      ...(project.style === 'character_reel'
        ? MOTIF_PALETTES.mountain_pass_crew
        : MOTIF_PALETTES.warm_editorial),
      durationSec: 8,
      audioStatus: 'idle',
    };
    setProject((curr) => ({
      ...curr,
      scenes: [...curr.scenes, newScene],
    }));
    setSelectedSceneId(newScene.id);
  };

  const handleDeleteScene = (sceneId: string) => {
    if (project.scenes.length <= 1) return;
    setProject((curr) => {
      const remaining = curr.scenes.filter((s) => s.id !== sceneId);
      return {
        ...curr,
        scenes: remaining.map((s, idx) => ({ ...s, order: idx + 1 })),
      };
    });
    setCurrentTimeSec(0);
    setIsPlaying(false);
  };

  const handleRegenerateVoice = useCallback(
    async (sceneId: string) => {
      const target = project.scenes.find((s) => s.id === sceneId);
      if (!target || fetchingVoiceRef.current.has(sceneId)) return;

      fetchingVoiceRef.current.add(sceneId);
      handleUpdateScene(sceneId, { audioStatus: 'loading' });
      const resolved = resolveSceneVoiceSettings(target, project.characters, project.voiceName);
      const audio = await fetchSceneVoiceover(
        target.narration,
        resolved.voiceName,
        project.language,
        {
          voiceProfile: resolved.voiceProfile,
          speaker: resolved.speakerName,
          emotion: target.emotion,
        },
      );
      fetchingVoiceRef.current.delete(sceneId);
      if (audio) {
        handleUpdateScene(sceneId, {
          audioBase64: audio.audioBase64,
          audioMimeType: audio.audioMimeType,
          audioStatus: 'ready',
        });
      } else {
        handleUpdateScene(sceneId, { audioStatus: 'unavailable' });
      }
    },
    [project.scenes, project.characters, project.voiceName, project.language, fetchSceneVoiceover],
  );

  // Pre-warm initial preset voiceover audio on load when voiceover is enabled
  useEffect(() => {
    if (!project.includeVoiceover) return;
    const missingAny = project.scenes.some((s) => !s.audioBase64 && s.audioStatus === 'idle');
    if (missingAny) {
      void synthesizeProjectVoices(project);
    }
    // Only pre-warm when project id changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  const handleAspectRatioChange = (nextRatio: AspectRatio) => {
    setAspectRatio(nextRatio);
    setProject((curr) => ({ ...curr, aspectRatio: nextRatio }));
  };

  const handleResolutionChange = (nextRes: ResolutionPreset) => {
    setResolution(nextRes);
    setProject((curr) => ({ ...curr, resolution: nextRes }));
  };

  const handleTogglePlay = () => {
    if (!isPlaying && currentTimeSec >= totalDuration - 0.05) {
      setCurrentTimeSec(0);
    }
    setIsPlaying((prev) => !prev);
  };

  return (
    <div id="top" className="min-h-screen bg-[#0B0C0F] text-[#F4F4F6]">
      <HeaderBar onNewVideo={handleNewVideo} />

      <main className="mx-auto max-w-[1400px] space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5 flex flex-col">
            <CreationPanel
              sourceText={sourceText}
              onSourceTextChange={setSourceText}
              style={style}
              onStyleChange={setStyle}
              language={language}
              onLanguageChange={setLanguage}
              targetDuration={targetDuration}
              onTargetDurationChange={setTargetDuration}
              aspectRatio={aspectRatio}
              onAspectRatioChange={handleAspectRatioChange}
              resolution={resolution}
              onResolutionChange={handleResolutionChange}
              includeVoiceover={includeVoiceover}
              onIncludeVoiceoverChange={(val) => {
                setIncludeVoiceover(val);
                setProject((curr) => ({ ...curr, includeVoiceover: val }));
              }}
              voiceName={voiceName}
              onVoiceNameChange={(val) => {
                setVoiceName(val);
                setProject((curr) => ({ ...curr, voiceName: val }));
              }}
              isGenerating={isGenerating}
              generationStep={generationStep}
              errorMsg={errorMsg}
              onGenerate={handleGenerate}
              onOfflineBuild={handleOfflineBuild}
            />
          </div>

          <div className="lg:col-span-7">
            <VideoStage
              project={project}
              currentTimeSec={currentTimeSec}
              isPlaying={isPlaying}
              onTimeChange={(time) => {
                setCurrentTimeSec(time);
                const frame = getActiveSceneAtTime(project.scenes, time);
                if (frame) setSelectedSceneId(frame.scene.id);
              }}
              onTogglePlay={handleTogglePlay}
              onRestart={() => {
                setCurrentTimeSec(0);
                setIsPlaying(true);
              }}
              onToggleCaptions={() =>
                setProject((curr) => ({ ...curr, includeCaptions: !curr.includeCaptions }))
              }
              onToggleBgm={() =>
                setProject((curr) => ({
                  ...curr,
                  includeBgm: curr.includeBgm === false ? true : false,
                }))
              }
              onToggleSound={() => setSoundMuted((prev) => !prev)}
              onOpenExport={() => {
                setIsPlaying(false);
                setExportOpen(true);
              }}
              onEnsureSceneVoice={(sceneId) => {
                void handleRegenerateVoice(sceneId);
              }}
              soundMuted={soundMuted}
            />
          </div>
        </div>

        <StoryboardEditor
          scenes={project.scenes}
          characters={project.characters}
          selectedSceneId={selectedSceneId}
          onSelectScene={(sceneId, startSec) => {
            setSelectedSceneId(sceneId);
            setCurrentTimeSec(startSec);
          }}
          onUpdateScene={handleUpdateScene}
          onAddScene={handleAddScene}
          onDeleteScene={handleDeleteScene}
          onRegenerateVoice={handleRegenerateVoice}
          includeVoiceover={project.includeVoiceover}
          includeCaptions={project.includeCaptions}
        />

        <TemplatesSection
          templates={PRESET_PROJECTS}
          activeProjectId={project.id}
          onSelectTemplate={handleSelectTemplate}
        />
      </main>

      <footer className="border-t border-[#232630] bg-[#0B0C0F] py-6">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-4 px-4 text-xs text-zinc-500 sm:px-6">
          <span>ClarityReel — Free Text-to-Video Studio</span>
          <div className="flex items-center gap-5">
            <a href="#create" className="hover:text-zinc-300 transition-colors">
              Create Video
            </a>
            <a href="#storyboard" className="hover:text-zinc-300 transition-colors">
              Edit Scenes
            </a>
            <a href="#templates" className="hover:text-zinc-300 transition-colors">
              Examples
            </a>
          </div>
        </div>
      </footer>

      <ExportModal
        open={exportOpen}
        project={project}
        onClose={() => setExportOpen(false)}
      />
    </div>
  );
}
