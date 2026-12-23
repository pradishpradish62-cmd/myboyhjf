import showroomTrioUrl from '../assets/images/cinema_showroom_trio_1795262096094.jpg';
import watchCounterUrl from '../assets/images/cinema_watch_presentation_1795262108971.jpg';
import whiteLionBossUrl from '../assets/images/cinema_white_lion_boss_1795262095762.jpg';
import elephantBossUrl from '../assets/images/cinema_elephant_boss_shock_1795262103238.jpg';
import mansionArrivalUrl from '../assets/images/cinema_mansion_vip_arrival_1795262109421.jpg';
import goldenPalaceUrl from '../assets/images/cinema_golden_palace_doors_1795262095716.jpg';
import mountainSuvUrl from '../assets/images/cinema_mountain_suv_drift_1795262097373.jpg';
import type { Scene, VisualMotif } from '../types/video';

export type CinemaPlateKey =
  | 'luxury_showroom_trio'
  | 'luxury_watch_counter'
  | 'white_lion_boss_closeup'
  | 'elephant_boss_closeup'
  | 'golden_palace_doors'
  | 'mansion_luxury'
  | 'mountain_suv_drift';

export interface CinemaPlateSpec {
  key: CinemaPlateKey;
  url: string;
  /** Normalized focal point (0..1) so portrait & landscape crops never slice heads */
  focusX: number;
  focusY: number;
  /** Speaker jaw/spotlight focus point (0..1) for subtle lip-sync rim-glow */
  speakerAnchorX: number;
  speakerAnchorY: number;
  /** Warm cinema tint accent for volumetric rim light */
  rimHex: string;
  /** Whether this plate already depicts complete photorealistic characters (skip 2D vector puppet overlay) */
  hasPhotorealisticCast: boolean;
}

export const CINEMA_PLATES: Record<CinemaPlateKey, CinemaPlateSpec> = {
  luxury_showroom_trio: {
    key: 'luxury_showroom_trio',
    url: showroomTrioUrl,
    focusX: 0.5,
    focusY: 0.34,
    speakerAnchorX: 0.5,
    speakerAnchorY: 0.42,
    rimHex: '#FBBF24',
    hasPhotorealisticCast: true,
  },
  luxury_watch_counter: {
    key: 'luxury_watch_counter',
    url: watchCounterUrl,
    focusX: 0.5,
    focusY: 0.38,
    speakerAnchorX: 0.72,
    speakerAnchorY: 0.46,
    rimHex: '#F59E0B',
    hasPhotorealisticCast: true,
  },
  white_lion_boss_closeup: {
    key: 'white_lion_boss_closeup',
    url: whiteLionBossUrl,
    focusX: 0.5,
    focusY: 0.35,
    speakerAnchorX: 0.5,
    speakerAnchorY: 0.46,
    rimHex: '#FDE047',
    hasPhotorealisticCast: true,
  },
  elephant_boss_closeup: {
    key: 'elephant_boss_closeup',
    url: elephantBossUrl,
    focusX: 0.52,
    focusY: 0.36,
    speakerAnchorX: 0.52,
    speakerAnchorY: 0.48,
    rimHex: '#F59E0B',
    hasPhotorealisticCast: true,
  },
  golden_palace_doors: {
    key: 'golden_palace_doors',
    url: goldenPalaceUrl,
    focusX: 0.5,
    focusY: 0.48,
    speakerAnchorX: 0.5,
    speakerAnchorY: 0.58,
    rimHex: '#FBBF24',
    hasPhotorealisticCast: true,
  },
  mansion_luxury: {
    key: 'mansion_luxury',
    url: mansionArrivalUrl,
    focusX: 0.5,
    focusY: 0.42,
    speakerAnchorX: 0.5,
    speakerAnchorY: 0.52,
    rimHex: '#FCD34D',
    hasPhotorealisticCast: true,
  },
  mountain_suv_drift: {
    key: 'mountain_suv_drift',
    url: mountainSuvUrl,
    focusX: 0.52,
    focusY: 0.55,
    speakerAnchorX: 0.52,
    speakerAnchorY: 0.55,
    rimHex: '#F59E0B',
    hasPhotorealisticCast: false,
  },
};

export function resolveCinemaPlateKey(
  motif: VisualMotif,
  character?: Scene['character'],
): CinemaPlateKey | null {
  if (motif in CINEMA_PLATES) {
    return motif as CinemaPlateKey;
  }
  if (motif === 'mountain_pass_crew') {
    if (character === 'white_lion') return 'white_lion_boss_closeup';
    if (character === 'elephant_boss') return 'elephant_boss_closeup';
    if (character === 'fox_manager') return 'luxury_watch_counter';
    if (character === 'showroom_crew' || character === 'black_panther') {
      return 'luxury_showroom_trio';
    }
    return 'mountain_suv_drift';
  }
  return null;
}

const imageCache = new Map<CinemaPlateKey, HTMLImageElement>();
const loadListeners = new Set<() => void>();
let preloadStarted = false;

function notifyLoaded() {
  loadListeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // ignore listener errors
    }
  });
}

export function preloadCinemaPlates(): Promise<void> {
  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve();
  }

  const keys = Object.keys(CINEMA_PLATES) as CinemaPlateKey[];
  const promises = keys.map((key) => {
    const existing = imageCache.get(key);
    if (existing && existing.complete && existing.naturalWidth > 0) {
      return Promise.resolve();
    }

    return new Promise<void>((resolve) => {
      const img = existing || new Image();
      img.decoding = 'async';
      img.onload = () => {
        notifyLoaded();
        resolve();
      };
      img.onerror = () => {
        resolve();
      };
      if (!existing) {
        imageCache.set(key, img);
        img.src = CINEMA_PLATES[key].url;
      } else if (existing.complete) {
        resolve();
      }
    });
  });

  preloadStarted = true;
  return Promise.all(promises).then(() => undefined);
}

export function subscribeCinemaPlatesLoaded(callback: () => void): () => void {
  loadListeners.add(callback);
  if (!preloadStarted) {
    void preloadCinemaPlates();
  }
  return () => {
    loadListeners.delete(callback);
  };
}

export function getLoadedCinemaPlate(
  scene: Scene,
): { spec: CinemaPlateSpec; image: HTMLImageElement } | null {
  const key = resolveCinemaPlateKey(scene.visualMotif, scene.character);
  if (!key) return null;

  if (!preloadStarted && typeof window !== 'undefined') {
    void preloadCinemaPlates();
  }

  const img = imageCache.get(key);
  if (!img || !img.complete || img.naturalWidth <= 0) {
    return null;
  }

  return {
    spec: CINEMA_PLATES[key],
    image: img,
  };
}
