import React from 'react';
import { Plus } from 'lucide-react';

interface HeaderBarProps {
  onNewVideo: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({ onNewVideo }) => {
  return (
    <header className="border-b border-[#232630] bg-[#0B0C0F]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
        <a
          href="#top"
          className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          ClarityReel
        </a>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-400"
        >
          <a
            href="#create"
            className="hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Create
          </a>
          <a
            href="#storyboard"
            className="hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Storyboard
          </a>
          <a
            href="#templates"
            className="hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Templates
          </a>
          <a
            href="#export-actions"
            className="hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Export
          </a>
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onNewVideo}
            className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 transition-colors hover:bg-amber-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>New Video</span>
          </button>
        </div>
      </div>
    </header>
  );
};
