import React, { useEffect, useRef } from 'react';
import { Play } from 'lucide-react';
import { VideoProject } from '../types/video';
import { calculateTotalDuration, formatTimecode, getActiveSceneAtTime } from '../utils/videoLogic';
import { renderFrame } from '../engine/canvasRenderer';
import { subscribeCinemaPlatesLoaded } from '../engine/cinemaAssets';

interface TemplateThumbnailProps {
  project: VideoProject;
}

const TemplateThumbnail: React.FC<TemplateThumbnailProps> = ({ project }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = 480;
    canvas.height = 270;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const draw = () => {
      const frame = getActiveSceneAtTime(project.scenes, 1.2);
      if (frame) {
        renderFrame(ctx, 480, 270, frame, project.scenes.length, false);
      }
    };

    draw();
    let cancelled = false;
    const unsubPlates = subscribeCinemaPlatesLoaded(() => {
      if (!cancelled) draw();
    });
    if (typeof document !== 'undefined' && 'fonts' in document) {
      Promise.allSettled([
        document.fonts.load('700 24px "Noto Sans Tamil"', 'தமிழ்'),
        document.fonts.load('500 18px "Noto Sans Tamil"', 'தமிழ்'),
        document.fonts.ready,
      ]).then(() => {
        if (!cancelled) draw();
      });
    }
    return () => {
      cancelled = true;
      unsubPlates();
    };
  }, [project]);

  return (
    <canvas
      ref={canvasRef}
      aria-label={`Preview frame for ${project.title}`}
      className="aspect-video w-full rounded-md border border-[#232630] object-cover"
    />
  );
};

interface TemplatesSectionProps {
  templates: VideoProject[];
  activeProjectId: string;
  onSelectTemplate: (project: VideoProject) => void;
}

export const TemplatesSection: React.FC<TemplatesSectionProps> = ({
  templates,
  activeProjectId,
  onSelectTemplate,
}) => {
  return (
    <section id="templates" aria-labelledby="templates-heading" className="space-y-4">
      <div>
        <h2 id="templates-heading" className="font-display text-lg font-semibold text-white">
          Ready-to-Play Easy Video Examples
        </h2>
        <p className="text-sm text-zinc-400">
          Load any example into the studio to preview, customize, or export right away.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {templates.map((tpl) => {
          const isCurrent = tpl.id === activeProjectId;
          const totalSec = calculateTotalDuration(tpl.scenes);
          return (
            <div
              key={tpl.id}
              className={`flex flex-col justify-between rounded-xl border p-3.5 transition-colors ${
                isCurrent
                  ? 'border-amber-500/70 bg-[#171A22]'
                  : 'border-[#232630] bg-[#13151B]'
              }`}
            >
              <div>
                <TemplateThumbnail project={tpl} />
                <h3 className="mt-3 font-display text-sm font-semibold text-white line-clamp-1">
                  {tpl.title}
                </h3>
                <div className="mt-1 flex items-center gap-2 text-xs text-zinc-400 font-mono tabular-nums">
                  <span>{tpl.aspectRatio}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatTimecode(totalSec)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{tpl.scenes.length} Scenes</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onSelectTemplate(tpl)}
                aria-label={`Load ${tpl.title} in Studio`}
                className="mt-3.5 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#2A2E39] bg-[#181B23] px-3 py-2 text-xs font-medium text-zinc-200 transition-colors hover:border-amber-500/60 hover:text-white whitespace-nowrap cursor-pointer"
              >
                <Play className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                <span>Load in Studio</span>
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
};
