import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Download, FileText, Loader2, X } from 'lucide-react';
import { VideoProject } from '../types/video';
import {
  calculateTotalDuration,
  formatTimecode,
  generateSrtCaptions,
  getDimensions,
} from '../utils/videoLogic';
import { ExportResult, exportProjectToWebM } from '../engine/videoExporter';

interface ExportModalProps {
  open: boolean;
  project: VideoProject;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({ open, project, onClose }) => {
  const [status, setStatus] = useState<'idle' | 'rendering' | 'done' | 'error'>('idle');
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<ExportResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      setStatus('idle');
      setProgress(0);
      setErrorMsg(null);
    }
  }, [open]);

  useEffect(() => {
    return () => {
      if (result?.url) {
        URL.revokeObjectURL(result.url);
      }
    };
  }, [result]);

  if (!open) return null;

  const { width, height } = getDimensions(project.aspectRatio, project.resolution);
  const totalSec = calculateTotalDuration(project.scenes);

  const handleStartExport = async () => {
    if (result?.url) {
      URL.revokeObjectURL(result.url);
      setResult(null);
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setStatus('rendering');
    setProgress(0);
    setErrorMsg(null);

    try {
      const exported = await exportProjectToWebM(
        project,
        (pct) => setProgress(pct),
        controller.signal,
      );
      setResult(exported);
      setStatus('done');
    } catch (err) {
      if (controller.signal.aborted) return;
      setErrorMsg(err instanceof Error ? err.message : 'Export failed.');
      setStatus('error');
    }
  };

  const handleDownloadSrt = () => {
    const srt = generateSrtCaptions(project.scenes);
    const blob = new Blob([srt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'captions'}.srt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-lg rounded-xl border border-[#2A2E39] bg-[#13151B] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="export-modal-title" className="font-display text-lg font-bold text-white">
              Download Your Free HD Video
            </h2>
            <p className="mt-1 text-xs text-zinc-400 font-mono tabular-nums">
              {width} × {height} · {project.aspectRatio} · {formatTimecode(totalSec)} · WebM Video
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close download dialog"
            className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-[#1E212B] hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          {status === 'idle' && (
            <div className="rounded-lg border border-[#232630] bg-[#0B0C0F] p-4 text-sm text-zinc-300">
              Your video is rendered directly in your browser at{' '}
              <span className="font-semibold text-white">
                {project.resolution === '1080p' ? '1080p Full HD' : '720p HD'}
              </span>{' '}
              {project.includeCaptions
                ? 'with captions and voiceover included.'
                : 'with animated scenes and voiceover included.'}{' '}
              Rendering takes about {Math.round(totalSec)} seconds.
            </div>
          )}

          {status === 'rendering' && (
            <div className="space-y-2.5 rounded-lg border border-[#232630] bg-[#0B0C0F] p-4">
              <div className="flex items-center justify-between text-xs font-medium text-zinc-200">
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-amber-400" aria-hidden="true" />
                  Rendering video frames and audio...
                </span>
                <span className="font-mono tabular-nums">{progress}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#232630]">
                <div
                  className="h-full bg-amber-500 transition-all duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {status === 'error' && errorMsg && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/40 p-3.5 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          {status === 'done' && result && (
            <div className="space-y-3 rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-4">
              <div className="flex items-center gap-2 text-sm font-medium text-emerald-300">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>Your video is ready to save.</span>
              </div>
              <video
                src={result.url}
                controls
                className="max-h-52 w-full rounded-md border border-[#232630] bg-black"
              />
              <a
                href={result.url}
                download={result.filename}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Save Video File ({result.filename})</span>
              </a>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
            {project.includeCaptions && (
              <button
                type="button"
                onClick={handleDownloadSrt}
                className="mr-auto inline-flex items-center gap-1.5 rounded-lg border border-[#2A2E39] bg-[#181B23] px-3.5 py-2 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-500 hover:text-white whitespace-nowrap cursor-pointer"
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download Subtitles (.srt)</span>
              </button>
            )}

            {status !== 'rendering' && (
              <button
                type="button"
                onClick={handleStartExport}
                className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-amber-400 whitespace-nowrap cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{status === 'done' ? 'Render Again' : 'Render & Download Video'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
