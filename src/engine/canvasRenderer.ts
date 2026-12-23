import {
  ActiveSceneFrame,
  BgmMood,
  CameraMotion,
  CharacterCast,
  MouthSyncState,
  Scene,
  VisualMotif,
} from '../types/video';
import { doesCharacterMatchSpeaker } from '../utils/videoLogic';
import { CinemaPlateSpec, getLoadedCinemaPlate } from './cinemaAssets';
import { computeCinemaBeatPulse } from '../utils/cinemaAudioEngine';

const CLOSED_MOUTH: MouthSyncState = { open: 0, round: 0, isSpeaking: false };

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
}

function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * Math.max(0, Math.min(1, t))) - 1) / 2;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  if (Number.isNaN(num)) return `rgba(245, 158, 11, ${alpha})`;
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.trim().split(/\s+/);
  if (words.length === 0 || (words.length === 1 && words[0] === '')) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function applyCameraTransform(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  motion: CameraMotion,
  progress: number,
  beatPulse = 0,
  elapsed = 0,
) {
  const p = easeInOutSine(progress);
  let scale = 1.03;
  let tx = Math.sin(elapsed * 0.7) * w * 0.004;
  let ty = Math.cos(elapsed * 0.55) * h * 0.003;

  switch (motion) {
    case 'zoom_in':
      scale = 1.01 + 0.095 * p;
      break;
    case 'zoom_out':
      scale = 1.12 - 0.095 * p;
      break;
    case 'pan_right':
      scale = 1.08;
      tx += w * 0.032 * (p - 0.5);
      break;
    case 'pan_left':
      scale = 1.08;
      tx += -w * 0.032 * (p - 0.5);
      break;
    case 'drift_up':
      scale = 1.08;
      ty += -h * 0.028 * (p - 0.5);
      break;
  }

  // Subtle bass-hit cinema push synchronized to mass BGM beat
  scale += beatPulse * 0.018;

  ctx.translate(w / 2 + tx, h / 2 + ty);
  ctx.scale(scale, scale);
  ctx.translate(-w / 2, -h / 2);
}

function drawPhotorealisticCinemaPlate(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  image: HTMLImageElement,
  spec: CinemaPlateSpec,
  elapsed: number,
  mouthSync: MouthSyncState,
  beatPulse: number,
) {
  const imgW = image.naturalWidth || 1080;
  const imgH = image.naturalHeight || 1920;
  const canvasRatio = w / h;
  const imgRatio = imgW / imgH;

  let sx = 0;
  let sy = 0;
  let sw = imgW;
  let sh = imgH;

  if (canvasRatio > imgRatio) {
    // Canvas is wider than source plate -> crop height around focal point so heads stay framed
    sh = imgW / canvasRatio;
    sy = Math.max(0, Math.min(imgH - sh, imgH * spec.focusY - sh * 0.44));
  } else {
    // Canvas is taller than source plate -> crop width around focal point
    sw = imgH * canvasRatio;
    sx = Math.max(0, Math.min(imgW - sw, imgW * spec.focusX - sw * 0.5));
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, sx, sy, sw, sh, 0, 0, w, h);

  // Warm 35mm cinema color-grade & subtle golden chandelier shimmer
  ctx.save();
  const rimGrad = ctx.createRadialGradient(
    w * spec.speakerAnchorX,
    h * spec.speakerAnchorY,
    Math.min(w, h) * 0.05,
    w * spec.speakerAnchorX,
    h * spec.speakerAnchorY,
    Math.max(w, h) * 0.65,
  );
  const speakBoost = mouthSync.isSpeaking ? 0.07 + mouthSync.open * 0.08 : 0.03;
  rimGrad.addColorStop(0, hexToRgba(spec.rimHex, speakBoost + beatPulse * 0.04));
  rimGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0)');
  rimGrad.addColorStop(1, 'rgba(6, 5, 4, 0.42)');
  ctx.fillStyle = rimGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle floating luxury golden dust motes & warm lens flare sweep
  for (let i = 0; i < 14; i++) {
    const px =
      w * (((i * 73 + 17) % 100) * 0.01) +
      Math.sin(elapsed * (0.45 + (i % 4) * 0.12) + i) * w * 0.02;
    const py =
      h * (((i * 41 + 23) % 85) * 0.01) -
      ((elapsed * (10 + (i % 5) * 4)) % (h * 0.22));
    const wrappedY = py < 0 ? py + h * 0.85 : py;
    const pr = Math.min(w, h) * (0.0022 + (i % 3) * 0.0014);
    const alpha = 0.22 + 0.38 * Math.abs(Math.sin(elapsed * 1.6 + i * 1.1));
    ctx.fillStyle = hexToRgba('#FDE68A', alpha);
    ctx.beginPath();
    ctx.arc(px, wrappedY, pr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle horizontal anamorphic gold flare streak synced to beat/speech
  const flareY = h * (0.18 + 0.03 * Math.sin(elapsed * 0.6));
  const flareAlpha = 0.06 + beatPulse * 0.07 + (mouthSync.isSpeaking ? mouthSync.open * 0.05 : 0);
  const flare = ctx.createLinearGradient(0, flareY, w, flareY);
  flare.addColorStop(0, 'rgba(253, 224, 71, 0)');
  flare.addColorStop(0.35, hexToRgba('#FEF08A', flareAlpha));
  flare.addColorStop(0.65, hexToRgba(spec.rimHex, flareAlpha * 0.8));
  flare.addColorStop(1, 'rgba(253, 224, 71, 0)');
  ctx.fillStyle = flare;
  ctx.fillRect(0, flareY - h * 0.004, w, h * 0.008);
  ctx.restore();
}

function drawBlackSUV(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  driftAngle = 0,
  withSmoke = false,
  elapsed = 0,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(driftAngle);
  ctx.scale(scale, scale);

  // Tire drift smoke clouds
  if (withSmoke) {
    for (let i = 0; i < 12; i++) {
      const phase = ((elapsed * 1.4 + i * 0.17) % 1);
      const sx = -190 - phase * 180 + Math.sin(i * 2.1) * 18;
      const sy = 52 - phase * 36 + Math.cos(i * 1.7) * 10;
      const sr = 22 + phase * 42;
      ctx.fillStyle = `rgba(226, 232, 240, ${(1 - phase) * 0.38})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
  ctx.beginPath();
  ctx.ellipse(0, 68, 175, 22, 0, 0, Math.PI * 2);
  ctx.fill();

  // SUV boxy body with crisp metallic trim
  const bodyGrad = ctx.createLinearGradient(-150, -80, 150, 50);
  bodyGrad.addColorStop(0, '#334155');
  bodyGrad.addColorStop(0.45, '#181B22');
  bodyGrad.addColorStop(1, '#0B0D12');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.roundRect(-155, -26, 310, 74, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Roof rack + Cabin / Roof
  ctx.fillStyle = '#475569';
  ctx.fillRect(-102, -95, 162, 7);
  ctx.fillStyle = '#1E293B';
  ctx.beginPath();
  ctx.moveTo(-125, -24);
  ctx.lineTo(-105, -88);
  ctx.lineTo(68, -88);
  ctx.lineTo(106, -24);
  ctx.closePath();
  ctx.fill();

  // Windshield & side windows with sky reflection
  ctx.fillStyle = '#64748B';
  ctx.beginPath();
  ctx.moveTo(64, -78);
  ctx.lineTo(96, -28);
  ctx.lineTo(54, -28);
  ctx.lineTo(48, -78);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.roundRect(-94, -76, 130, 46, 6);
  ctx.fill();

  // Chrome side step & bumper
  ctx.fillStyle = '#94A3B8';
  ctx.fillRect(-62, 42, 124, 6);

  // Front grille & glowing round LED headlights
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(140, -18, 16, 40);
  ctx.fillStyle = '#FEF08A';
  ctx.beginPath();
  ctx.arc(152, -4, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(254, 240, 138, 0.25)';
  ctx.beginPath();
  ctx.arc(166, -4, 24, 0, Math.PI * 2);
  ctx.fill();

  // Wheels + spinning spokes
  const wheelPositions = [-95, 95];
  for (const wx of wheelPositions) {
    ctx.fillStyle = '#0B0C0E';
    ctx.beginPath();
    ctx.arc(wx, 48, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(wx, 48, 20, 0, Math.PI * 2);
    ctx.stroke();

    ctx.save();
    ctx.translate(wx, 48);
    ctx.rotate(elapsed * 8);
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 2.5;
    for (let s = 0; s < 5; s++) {
      const a = (s / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * 18, Math.sin(a) * 18);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.restore();
}

function drawWhiteSedan(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(0, 56, 200, 20, 0, 0, Math.PI * 2);
  ctx.fill();

  // Sleek white luxury body
  const carGrad = ctx.createLinearGradient(0, -55, 0, 48);
  carGrad.addColorStop(0, '#F8FAFC');
  carGrad.addColorStop(0.55, '#E2E8F0');
  carGrad.addColorStop(1, '#94A3B8');
  ctx.fillStyle = carGrad;
  ctx.beginPath();
  ctx.roundRect(-185, -18, 370, 62, 16);
  ctx.fill();

  // Roofline
  ctx.beginPath();
  ctx.moveTo(-115, -16);
  ctx.quadraticCurveTo(-50, -72, 65, -68);
  ctx.lineTo(118, -16);
  ctx.closePath();
  ctx.fill();

  // Tinted glass
  ctx.fillStyle = '#1E293B';
  ctx.beginPath();
  ctx.moveTo(-98, -18);
  ctx.quadraticCurveTo(-45, -58, 56, -56);
  ctx.lineTo(96, -18);
  ctx.closePath();
  ctx.fill();

  // Chrome grille
  ctx.fillStyle = '#CBD5E1';
  ctx.fillRect(-184, -8, 12, 34);

  // Wheels
  for (const wx of [-112, 112]) {
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(wx, 44, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(wx, 44, 16, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

function drawStyledAnimalFigure(
  ctx: CanvasRenderingContext2D,
  type: 'tiger_boss' | 'tiger_kid' | 'bull_facepalm' | 'white_lion' | 'lion_king',
  cx: number,
  bottomY: number,
  scale: number,
  elapsed: number,
  mouthSync: MouthSyncState,
) {
  ctx.save();
  ctx.translate(cx, bottomY);
  ctx.scale(scale, scale);

  const talkOpen = mouthSync.isSpeaking ? mouthSync.open : 0;
  const talkRound = mouthSync.isSpeaking ? mouthSync.round : 0;
  const breathY = Math.sin(elapsed * 2.4) * 3;

  // Ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(0, 0, 72, 14, 0, 0, Math.PI * 2);
  ctx.fill();

  const isKid = type === 'tiger_kid';
  const bodyH = isKid ? 195 : 265;
  const shoulderW = isKid ? 58 : 88;

  // Trousers / Legs
  const pantColor =
    type === 'tiger_kid' || type === 'white_lion' ? '#F1F5F9' : '#18181B';
  ctx.fillStyle = pantColor;
  ctx.beginPath();
  ctx.roundRect(-shoulderW * 0.56, -bodyH * 0.48, shoulderW * 0.48, bodyH * 0.45, 10);
  ctx.roundRect(shoulderW * 0.08, -bodyH * 0.48, shoulderW * 0.48, bodyH * 0.45, 10);
  ctx.fill();

  // Shoes / Sneakers
  ctx.fillStyle = type === 'tiger_kid' ? '#0F172A' : type === 'white_lion' ? '#CBD5E1' : '#09090B';
  ctx.beginPath();
  ctx.roundRect(-shoulderW * 0.62, -18, shoulderW * 0.52, 18, 8);
  ctx.roundRect(shoulderW * 0.08, -18, shoulderW * 0.52, 18, 8);
  ctx.fill();
  if (type === 'tiger_kid') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(-shoulderW * 0.6, -7, shoulderW * 0.48, 5);
    ctx.fillRect(shoulderW * 0.1, -7, shoulderW * 0.48, 5);
  }

  // Torso / Jacket / Shirt
  const shirtColor =
    type === 'tiger_kid'
      ? '#FFFFFF'
      : type === 'white_lion'
      ? '#F8FAFC'
      : '#111318';
  ctx.save();
  ctx.translate(0, breathY);

  const torsoGrad = ctx.createLinearGradient(-shoulderW, -bodyH, shoulderW, -bodyH * 0.4);
  torsoGrad.addColorStop(0, shirtColor);
  torsoGrad.addColorStop(1, type === 'tiger_kid' || type === 'white_lion' ? '#CBD5E1' : '#27272A');
  ctx.fillStyle = torsoGrad;
  ctx.beginPath();
  ctx.roundRect(-shoulderW, -bodyH * 0.96, shoulderW * 2, bodyH * 0.54, 24);
  ctx.fill();

  // Open collar V-neck & fur chest
  const furBase =
    type === 'tiger_boss' || type === 'tiger_kid'
      ? '#F97316'
      : type === 'bull_facepalm'
      ? '#45271A'
      : type === 'white_lion'
      ? '#F1F5F9'
      : '#D97706';

  ctx.fillStyle = furBase;
  ctx.beginPath();
  ctx.moveTo(-22, -bodyH * 0.96);
  ctx.lineTo(0, -bodyH * 0.78);
  ctx.lineTo(22, -bodyH * 0.96);
  ctx.closePath();
  ctx.fill();

  // Gold Chain
  ctx.strokeStyle = '#FBBF24';
  ctx.lineWidth = isKid ? 4 : 6;
  ctx.beginPath();
  ctx.arc(0, -bodyH * 0.92, 24, 0.25, Math.PI - 0.25);
  ctx.stroke();

  if (type === 'tiger_kid') {
    ctx.fillStyle = '#FBBF24';
    ctx.beginPath();
    ctx.arc(0, -bodyH * 0.92 + 25, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Left & Right Arms + Gesture
  ctx.fillStyle = shirtColor;
  // Left arm
  ctx.beginPath();
  ctx.roundRect(-shoulderW - 22, -bodyH * 0.93, 30, bodyH * 0.42, 14);
  ctx.fill();

  // Right arm (animated gesture for boss, kid, bull)
  if (type === 'tiger_boss') {
    ctx.save();
    ctx.translate(shoulderW - 4, -bodyH * 0.88);
    ctx.rotate(-0.55 + Math.sin(elapsed * 4) * 0.08);
    ctx.fillStyle = shirtColor;
    ctx.beginPath();
    ctx.roundRect(0, -14, 96, 26, 12);
    ctx.fill();
    ctx.fillStyle = furBase;
    ctx.beginPath();
    ctx.arc(102, -1, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (type === 'tiger_kid') {
    // Hand raised adjusting shades!
    ctx.save();
    ctx.translate(shoulderW - 8, -bodyH * 0.88);
    ctx.rotate(-1.85 + Math.sin(elapsed * 3) * 0.05);
    ctx.fillStyle = shirtColor;
    ctx.beginPath();
    ctx.roundRect(0, -10, 74, 20, 10);
    ctx.fill();
    ctx.fillStyle = '#FFF7ED';
    ctx.beginPath();
    ctx.arc(78, 0, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (type === 'bull_facepalm') {
    // Arm bent inward with palm resting over brow
    ctx.save();
    ctx.translate(-shoulderW + 6, -bodyH * 0.88);
    ctx.rotate(-1.05);
    ctx.fillStyle = furBase;
    ctx.beginPath();
    ctx.roundRect(0, -14, 78, 26, 12);
    ctx.fill();
    // Forearm bent across to forehead
    ctx.translate(72, 0);
    ctx.rotate(1.38);
    ctx.beginPath();
    ctx.roundRect(0, -13, 74, 24, 11);
    ctx.fill();
    // Gold watch + palm
    ctx.fillStyle = '#FBBF24';
    ctx.fillRect(42, -14, 9, 26);
    ctx.fillStyle = furBase;
    ctx.beginPath();
    ctx.arc(76, -1, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else {
    ctx.fillStyle = shirtColor;
    ctx.beginPath();
    ctx.roundRect(shoulderW - 8, -bodyH * 0.93, 30, bodyH * 0.42, 14);
    ctx.fill();
  }

  // Head
  const headY = -bodyH - 42;
  const headR = isKid ? 48 : 56;

  // Lion mane behind head
  if (type === 'white_lion' || type === 'lion_king') {
    ctx.fillStyle = type === 'white_lion' ? '#E2E8F0' : '#92400E';
    for (let m = 0; m < 12; m++) {
      const angle = (m / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(
        Math.cos(angle) * headR * 0.72,
        headY + Math.sin(angle) * headR * 0.78,
        headR * 0.56,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  }

  // Bull horns
  if (type === 'bull_facepalm') {
    ctx.strokeStyle = '#E7E5E4';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-headR * 0.7, headY - headR * 0.5);
    ctx.quadraticCurveTo(-headR * 1.35, headY - headR * 0.9, -headR * 1.1, headY - headR * 1.45);
    ctx.moveTo(headR * 0.7, headY - headR * 0.5);
    ctx.quadraticCurveTo(headR * 1.35, headY - headR * 0.9, headR * 1.1, headY - headR * 1.45);
    ctx.stroke();
  } else {
    // Rounded ears
    ctx.fillStyle = furBase;
    ctx.beginPath();
    ctx.arc(-headR * 0.75, headY - headR * 0.65, headR * 0.3, 0, Math.PI * 2);
    ctx.arc(headR * 0.75, headY - headR * 0.65, headR * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Main head shape with 3D spherical shading & dramatic cinematic rim highlight
  ctx.save();
  ctx.shadowColor = 'rgba(251, 191, 36, 0.32)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetX = -3;
  ctx.shadowOffsetY = -2;
  const headGrad = ctx.createRadialGradient(-16, headY - 18, 10, 0, headY, headR * 1.1);
  headGrad.addColorStop(0, type === 'white_lion' ? '#FFFFFF' : type === 'bull_facepalm' ? '#8C583C' : '#FDBA74');
  headGrad.addColorStop(0.6, furBase);
  headGrad.addColorStop(1, '#1C1917');
  ctx.fillStyle = headGrad;
  ctx.beginPath();
  ctx.arc(0, headY, headR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Subtle volumetric rim-light arc on upper-left edge of head
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.38)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(0, headY, headR - 1.5, Math.PI * 0.95, Math.PI * 1.58);
  ctx.stroke();

  // Tiger stripes
  if (type === 'tiger_boss' || type === 'tiger_kid') {
    ctx.strokeStyle = '#18181B';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * headR * 0.85, headY - 8);
      ctx.lineTo(dir * headR * 0.45, headY - 4);
      ctx.moveTo(dir * headR * 0.8, headY + 10);
      ctx.lineTo(dir * headR * 0.48, headY + 12);
      ctx.stroke();
    }
  }

  // Muzzle
  ctx.fillStyle =
    type === 'bull_facepalm'
      ? '#5C3A28'
      : type === 'white_lion'
      ? '#F8FAFC'
      : '#FFF7ED';
  ctx.beginPath();
  ctx.ellipse(0, headY + headR * 0.34, headR * 0.56, headR * 0.38, 0, 0, Math.PI * 2);
  ctx.fill();

  // Nose
  ctx.fillStyle = '#18181B';
  ctx.beginPath();
  ctx.ellipse(0, headY + headR * 0.14, headR * 0.2, headR * 0.13, 0, 0, Math.PI * 2);
  ctx.fill();

  // Voice-synced mouth shape (closed line when silent/paused, oval/rounded when speaking)
  const mouthY = headY + headR * 0.48;
  if (!mouthSync.isSpeaking || talkOpen < 0.08) {
    ctx.strokeStyle = '#271412';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-headR * 0.22, mouthY);
    ctx.quadraticCurveTo(0, mouthY + 5, headR * 0.22, mouthY);
    ctx.stroke();
  } else {
    const mouthW = headR * (0.31 - talkRound * 0.11);
    const mouthH = Math.max(3.5, headR * (0.04 + 0.18 * talkOpen));

    ctx.fillStyle = '#450A0A';
    ctx.beginPath();
    ctx.ellipse(0, mouthY + talkOpen * 2, mouthW, mouthH, 0, 0, Math.PI * 2);
    ctx.fill();

    // Inner tongue hint when mouth opens wider
    if (talkOpen > 0.45) {
      ctx.fillStyle = '#FB7185';
      ctx.beginPath();
      ctx.ellipse(0, mouthY + mouthH * 0.55, mouthW * 0.55, mouthH * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Upper teeth when open
    if (talkOpen > 0.28) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(-mouthW * 0.68, mouthY - mouthH * 0.55, mouthW * 1.36, Math.min(5, mouthH * 0.45));
    }
  }

  // Eyes / Sunglasses
  if (type === 'bull_facepalm') {
    // Closed furrowed eyes under hand
    ctx.strokeStyle = '#1C1917';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-24, headY - 10);
    ctx.lineTo(-8, headY - 6);
    ctx.moveTo(8, headY - 6);
    ctx.lineTo(24, headY - 10);
    ctx.stroke();
  } else {
    // Expressive eyes behind stylish sunglasses
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(-20, headY - 10, 11, 9, 0, 0, Math.PI * 2);
    ctx.ellipse(20, headY - 10, 11, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(-19, headY - 10, 5, 0, Math.PI * 2);
    ctx.arc(19, headY - 10, 5, 0, Math.PI * 2);
    ctx.fill();

    // Designer sunglasses
    const shadeDrop = type === 'tiger_kid' ? 5 + Math.sin(elapsed * 3) * 3 : 0;
    ctx.fillStyle = 'rgba(9, 11, 16, 0.88)';
    ctx.strokeStyle = type === 'white_lion' || type === 'tiger_kid' ? '#FBBF24' : '#334155';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-38, headY - 22 + shadeDrop, 34, 23, 8);
    ctx.roundRect(4, headY - 22 + shadeDrop, 34, 23, 8);
    ctx.fill();
    ctx.stroke();
    // Bridge
    ctx.beginPath();
    ctx.moveTo(-4, headY - 14 + shadeDrop);
    ctx.lineTo(4, headY - 14 + shadeDrop);
    ctx.stroke();
  }

  ctx.restore();
  ctx.restore();
}

function drawCharacterCast(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cast: CharacterCast | undefined,
  speaker: string | undefined,
  elapsed: number,
  mouthSync: MouthSyncState,
) {
  if (!cast || cast === 'none') return;

  const isPortrait = h > w;
  const baseScale = isPortrait ? w / 720 : h / 720;
  const floorY = h * (isPortrait ? 0.78 : 0.84);

  if (cast === 'crew_trio') {
    drawStyledAnimalFigure(
      ctx,
      'lion_king',
      w * 0.19,
      floorY - 14 * baseScale,
      baseScale * 0.84,
      elapsed,
      doesCharacterMatchSpeaker('lion_king', speaker) ? mouthSync : CLOSED_MOUTH,
    );
    drawStyledAnimalFigure(
      ctx,
      'bull_facepalm',
      w * 0.81,
      floorY - 10 * baseScale,
      baseScale * 0.88,
      elapsed,
      doesCharacterMatchSpeaker('bull_facepalm', speaker) ? mouthSync : CLOSED_MOUTH,
    );
    drawStyledAnimalFigure(
      ctx,
      'tiger_boss',
      w * 0.41,
      floorY,
      baseScale * 0.96,
      elapsed,
      doesCharacterMatchSpeaker('tiger_boss', speaker) ? mouthSync : CLOSED_MOUTH,
    );
    drawStyledAnimalFigure(
      ctx,
      'tiger_kid',
      w * 0.61,
      floorY + 14 * baseScale,
      baseScale * 0.78,
      elapsed,
      doesCharacterMatchSpeaker('tiger_kid', speaker) ? mouthSync : CLOSED_MOUTH,
    );
  } else {
    const mappedVectorCast:
      | 'tiger_boss'
      | 'tiger_kid'
      | 'bull_facepalm'
      | 'white_lion'
      | 'lion_king' =
      cast === 'showroom_crew' || cast === 'black_panther'
        ? 'lion_king'
        : cast === 'elephant_boss'
        ? 'bull_facepalm'
        : cast === 'fox_manager'
        ? 'tiger_kid'
        : cast;
    const xPos = isPortrait ? w * 0.5 : w * 0.66;
    drawStyledAnimalFigure(
      ctx,
      mappedVectorCast,
      xPos,
      floorY,
      baseScale * (isPortrait ? 1.15 : 1.05),
      elapsed,
      mouthSync,
    );
  }
}

function drawMotifBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  motif: VisualMotif,
  scene: Scene,
  progress: number,
  elapsed: number,
) {
  const grad = ctx.createLinearGradient(0, 0, w * 0.25, h);
  grad.addColorStop(0, scene.bgFrom);
  grad.addColorStop(1, scene.bgTo);
  ctx.fillStyle = grad;
  ctx.fillRect(-w * 0.15, -h * 0.15, w * 1.3, h * 1.3);

  const glowX = w * (0.5 + 0.14 * Math.sin(elapsed * 0.45));
  const glowY = h * (0.38 + 0.06 * Math.cos(elapsed * 0.35));
  const glow = ctx.createRadialGradient(glowX, glowY, 0, glowX, glowY, Math.max(w, h) * 0.65);
  glow.addColorStop(0, hexToRgba(scene.accentColor, 0.26));
  glow.addColorStop(0.5, hexToRgba(scene.accentColor, 0.08));
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  switch (motif) {
    case 'mountain_suv_drift':
    case 'mountain_pass_crew': {
      // Bright daytime alpine sky + valley hills
      const skyGrad = ctx.createLinearGradient(0, 0, 0, h * 0.65);
      skyGrad.addColorStop(0, '#38BDF8');
      skyGrad.addColorStop(0.6, '#BAE6FD');
      skyGrad.addColorStop(1, '#E2E8F0');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(-w * 0.1, -h * 0.1, w * 1.2, h * 0.78);

      // Sunlit distant peaks
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.moveTo(-w * 0.1, h * 0.65);
      ctx.lineTo(w * 0.18, h * 0.3);
      ctx.lineTo(w * 0.46, h * 0.54);
      ctx.lineTo(w * 0.74, h * 0.26);
      ctx.lineTo(w * 1.1, h * 0.65);
      ctx.closePath();
      ctx.fill();

      // Closer warm green/brown hillside
      ctx.fillStyle = '#3F4E3A';
      ctx.beginPath();
      ctx.moveTo(-w * 0.1, h * 0.68);
      ctx.quadraticCurveTo(w * 0.45, h * 0.46, w * 1.1, h * 0.62);
      ctx.lineTo(w * 1.1, h * 0.74);
      ctx.lineTo(-w * 0.1, h * 0.74);
      ctx.closePath();
      ctx.fill();

      // Asphalt mountain highway with sunlit shoulder highlight
      ctx.fillStyle = '#334155';
      ctx.fillRect(-w * 0.1, h * 0.66, w * 1.2, h * 0.44);
      ctx.fillStyle = '#94A3B8';
      ctx.fillRect(-w * 0.1, h * 0.65, w * 1.2, h * 0.018);

      // Dashed highway stripes
      ctx.fillStyle = 'rgba(248, 250, 252, 0.75)';
      const stripeCount = 9;
      for (let s = 0; s < stripeCount; s++) {
        const sx = ((s / stripeCount) * w * 1.2 - (progress * w * 0.35)) % (w * 1.2);
        ctx.fillRect(sx, h * 0.82, w * 0.06, Math.max(4, h * 0.008));
      }

      // Specular asphalt sheen reflection band
      const roadRefl = ctx.createLinearGradient(0, h * 0.66, 0, h * 0.98);
      roadRefl.addColorStop(0, 'rgba(186, 230, 253, 0.16)');
      roadRefl.addColorStop(0.45, 'rgba(251, 191, 36, 0.08)');
      roadRefl.addColorStop(1, 'rgba(15, 23, 42, 0.25)');
      ctx.fillStyle = roadRefl;
      ctx.fillRect(-w * 0.1, h * 0.66, w * 1.2, h * 0.44);

      const suvScale = (Math.min(w, h) / 720) * (motif === 'mountain_suv_drift' ? 1.15 : 0.85);
      if (motif === 'mountain_suv_drift') {
        const suvX = w * (0.42 + progress * 0.14);
        drawBlackSUV(ctx, suvX, h * 0.7, suvScale, -0.05, true, elapsed);
      } else {
        drawBlackSUV(ctx, w * 0.26, h * 0.66, suvScale, 0, false, elapsed * 0.2);
      }
      break;
    }

    case 'mansion_luxury': {
      // Warm evening architectural sky
      const skyGrad = ctx.createLinearGradient(0, 0, 0, h * 0.75);
      skyGrad.addColorStop(0, '#1E293B');
      skyGrad.addColorStop(0.55, '#475569');
      skyGrad.addColorStop(1, '#94A3B8');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(-w * 0.1, -h * 0.1, w * 1.2, h * 0.85);

      // Neoclassical mansion facade & columns
      const mW = w * 0.82;
      const mX = (w - mW) / 2;
      const mY = h * 0.16;
      const mH = h * 0.56;
      ctx.fillStyle = '#E7E5E4';
      ctx.fillRect(mX, mY, mW, mH);

      // Pediment roof triangle
      ctx.fillStyle = '#D6D3D1';
      ctx.beginPath();
      ctx.moveTo(mX - w * 0.03, mY);
      ctx.lineTo(w / 2, mY - h * 0.1);
      ctx.lineTo(mX + mW + w * 0.03, mY);
      ctx.closePath();
      ctx.fill();

      // Tall white marble columns + warm interior lit doorway
      const cols = 6;
      for (let c = 0; c < cols; c++) {
        const colX = mX + mW * (0.08 + (c / (cols - 1)) * 0.84) - w * 0.02;
        ctx.fillStyle = '#F5F5F4';
        ctx.fillRect(colX, mY + h * 0.02, w * 0.04, mH - h * 0.02);
        ctx.fillStyle = 'rgba(0,0,0,0.12)';
        ctx.fillRect(colX + w * 0.03, mY + h * 0.02, w * 0.01, mH - h * 0.02);
      }

      // Grand dark-bronze framed entryway with warm interior volumetric doorway glow
      ctx.fillStyle = '#292524';
      ctx.beginPath();
      ctx.roundRect(w / 2 - w * 0.08, mY + mH * 0.34, w * 0.16, mH * 0.66, [48, 48, 0, 0]);
      ctx.fill();
      const doorGlow = ctx.createRadialGradient(
        w / 2,
        mY + mH * 0.68,
        w * 0.01,
        w / 2,
        mY + mH * 0.68,
        w * 0.16,
      );
      doorGlow.addColorStop(0, '#FDE68A');
      doorGlow.addColorStop(0.55, '#B45309');
      doorGlow.addColorStop(1, '#451A03');
      ctx.fillStyle = doorGlow;
      ctx.beginPath();
      ctx.roundRect(w / 2 - w * 0.055, mY + mH * 0.4, w * 0.11, mH * 0.58, [34, 34, 0, 0]);
      ctx.fill();

      // Marble driveway courtyard with ray-traced reflection sheen
      ctx.fillStyle = '#57534E';
      ctx.fillRect(-w * 0.1, h * 0.71, w * 1.2, h * 0.39);
      const marbleRefl = ctx.createLinearGradient(0, h * 0.71, 0, h * 0.98);
      marbleRefl.addColorStop(0, 'rgba(254, 243, 199, 0.16)');
      marbleRefl.addColorStop(0.5, 'rgba(248, 250, 252, 0.07)');
      marbleRefl.addColorStop(1, 'rgba(0, 0, 0, 0.28)');
      ctx.fillStyle = marbleRefl;
      ctx.fillRect(-w * 0.1, h * 0.71, w * 1.2, h * 0.39);

      const carScale = (Math.min(w, h) / 720) * 0.95;
      drawWhiteSedan(ctx, w * 0.38, h * 0.72, carScale);
      break;
    }

    case 'mountain_dawn': {
      const sunX = w * 0.62;
      const sunY = h * (0.58 - progress * 0.14);
      const sunR = Math.min(w, h) * 0.14;
      const sunGrad = ctx.createRadialGradient(sunX, sunY, sunR * 0.1, sunX, sunY, sunR * 2.4);
      sunGrad.addColorStop(0, hexToRgba('#FEF3C7', 0.92));
      sunGrad.addColorStop(0.28, hexToRgba(scene.accentColor, 0.6));
      sunGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sunGrad;
      ctx.beginPath();
      ctx.arc(sunX, sunY, sunR * 2.4, 0, Math.PI * 2);
      ctx.fill();

      const ridges = [
        { base: 0.62, amp: 0.14, speed: 0.015, color: 'rgba(15, 23, 42, 0.55)', seed: 1.1 },
        { base: 0.72, amp: 0.12, speed: 0.025, color: 'rgba(11, 15, 25, 0.76)', seed: 2.3 },
        { base: 0.83, amp: 0.09, speed: 0.04, color: 'rgba(7, 9, 14, 0.94)', seed: 3.7 },
      ];
      for (const ridge of ridges) {
        ctx.fillStyle = ridge.color;
        ctx.beginPath();
        ctx.moveTo(-w * 0.1, h * 1.15);
        for (let i = -2; i <= 24; i++) {
          const nx = i / 20;
          const x = nx * w + progress * w * ridge.speed;
          const peak =
            Math.sin(nx * 5.2 + ridge.seed) * h * ridge.amp * 0.6 +
            Math.cos(nx * 11.4 + ridge.seed) * h * ridge.amp * 0.35;
          const y = h * ridge.base - Math.abs(peak);
          ctx.lineTo(x, y);
        }
        ctx.lineTo(w * 1.15, h * 1.15);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }

    case 'ocean_depth': {
      ctx.save();
      for (let i = 0; i < 6; i++) {
        const rayX = w * (0.15 + i * 0.15) + Math.sin(elapsed * 0.6 + i) * w * 0.02;
        const rayGrad = ctx.createLinearGradient(rayX, 0, rayX + w * 0.08, h * 0.85);
        rayGrad.addColorStop(0, hexToRgba('#BAE6FD', 0.18));
        rayGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = rayGrad;
        ctx.beginPath();
        ctx.moveTo(rayX - w * 0.03, -h * 0.1);
        ctx.lineTo(rayX + w * 0.04, -h * 0.1);
        ctx.lineTo(rayX + w * 0.16, h * 1.05);
        ctx.lineTo(rayX - w * 0.06, h * 1.05);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      for (let layer = 0; layer < 4; layer++) {
        const yBase = h * (0.58 + layer * 0.11);
        ctx.fillStyle = hexToRgba(scene.accentColor, 0.07 + layer * 0.04);
        ctx.beginPath();
        ctx.moveTo(-w * 0.1, h * 1.15);
        for (let i = 0; i <= 40; i++) {
          const x = (i / 40) * w * 1.2 - w * 0.1;
          const y =
            yBase +
            Math.sin(i * 0.32 + elapsed * (1.1 + layer * 0.25) + layer) * h * 0.028 +
            Math.cos(i * 0.17 - elapsed * 0.7) * h * 0.014;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(w * 1.15, h * 1.15);
        ctx.closePath();
        ctx.fill();
      }

      for (let b = 0; b < 22; b++) {
        const bx = ((b * 97 + 43) % 100) * 0.01 * w + Math.sin(elapsed * 1.2 + b) * w * 0.01;
        const cycle = (b * 0.19 + elapsed * 0.12) % 1;
        const by = h * (1.05 - cycle * 1.1);
        const br = ((b % 4) + 1.5) * (Math.min(w, h) * 0.0025);
        ctx.strokeStyle = hexToRgba('#E0F2FE', 0.35);
        ctx.lineWidth = Math.max(1, w * 0.001);
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }

    case 'cosmos_orbit': {
      for (let s = 0; s < 75; s++) {
        const sx = ((s * 173 + 29) % 1000) * 0.001 * w;
        const sy = ((s * 257 + 71) % 1000) * 0.001 * h;
        const twinkle = 0.3 + 0.7 * Math.abs(Math.sin(elapsed * 1.5 + s * 0.7));
        const sr = ((s % 3) + 0.8) * (Math.min(w, h) * 0.0013);
        ctx.fillStyle = `rgba(248, 250, 252, ${twinkle * 0.75})`;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }

      const cx = w * 0.68;
      const cy = h * 0.44;
      const baseR = Math.min(w, h) * 0.22;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.28 + progress * 0.08);
      for (let r = 0; r < 3; r++) {
        ctx.strokeStyle = hexToRgba(scene.accentColor, 0.22 - r * 0.05);
        ctx.lineWidth = Math.max(1.2, w * 0.0015);
        ctx.beginPath();
        ctx.ellipse(0, 0, baseR * (1.45 + r * 0.28), baseR * (0.38 + r * 0.09), 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      const pGrad = ctx.createRadialGradient(
        cx - baseR * 0.35,
        cy - baseR * 0.35,
        baseR * 0.1,
        cx,
        cy,
        baseR,
      );
      pGrad.addColorStop(0, hexToRgba(scene.accentColor, 0.9));
      pGrad.addColorStop(0.55, '#312E81');
      pGrad.addColorStop(1, '#090D1F');
      ctx.fillStyle = pGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'forest_light': {
      for (let i = 0; i < 5; i++) {
        const x = w * (0.1 + i * 0.2);
        const beamGrad = ctx.createLinearGradient(x, 0, x + w * 0.15, h);
        beamGrad.addColorStop(0, hexToRgba('#A7F3D0', 0.14));
        beamGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(x, -h * 0.1);
        ctx.lineTo(x + w * 0.09, -h * 0.1);
        ctx.lineTo(x + w * 0.26, h * 1.1);
        ctx.lineTo(x + w * 0.08, h * 1.1);
        ctx.closePath();
        ctx.fill();
      }

      for (let t = 0; t < 11; t++) {
        const tx = (t / 10) * w * 1.1 - w * 0.05;
        const treeH = h * (0.32 + ((t * 37) % 18) * 0.015);
        const treeW = w * 0.11;
        ctx.fillStyle = t % 2 === 0 ? 'rgba(6, 28, 20, 0.72)' : 'rgba(4, 19, 13, 0.88)';
        ctx.beginPath();
        ctx.moveTo(tx, h - treeH);
        ctx.lineTo(tx - treeW, h * 1.1);
        ctx.lineTo(tx + treeW, h * 1.1);
        ctx.closePath();
        ctx.fill();
      }

      for (let m = 0; m < 26; m++) {
        const mx = ((m * 131 + 19) % 100) * 0.01 * w + Math.sin(elapsed * 0.9 + m) * w * 0.025;
        const my = ((m * 89 + 37) % 100) * 0.01 * h + Math.cos(elapsed * 0.7 + m * 1.3) * h * 0.025;
        const alpha = 0.25 + 0.55 * Math.abs(Math.sin(elapsed * 1.8 + m));
        const mr = Math.min(w, h) * 0.004;
        ctx.fillStyle = hexToRgba(scene.accentColor, alpha);
        ctx.beginPath();
        ctx.arc(mx, my, mr, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'city_twilight': {
      const hGrad = ctx.createLinearGradient(0, h * 0.45, 0, h * 0.88);
      hGrad.addColorStop(0, 'rgba(0,0,0,0)');
      hGrad.addColorStop(0.7, hexToRgba(scene.accentColor, 0.24));
      hGrad.addColorStop(1, 'rgba(10, 14, 24, 0.95)');
      ctx.fillStyle = hGrad;
      ctx.fillRect(0, h * 0.45, w, h * 0.55);

      const buildings = 18;
      const bw = (w * 1.1) / buildings;
      for (let i = 0; i < buildings; i++) {
        const bx = i * bw - w * 0.05;
        const bh = h * (0.2 + ((i * 53 + 17) % 34) * 0.01);
        const by = h * 0.82 - bh;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(15, 23, 42, 0.92)' : 'rgba(17, 24, 39, 0.82)';
        ctx.fillRect(bx, by, bw * 0.88, bh + h * 0.25);

        const cols = 3;
        const rows = Math.floor(bh / (h * 0.035));
        for (let r = 1; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            if ((i + r * 3 + c * 7) % 5 === 0) {
              ctx.fillStyle = hexToRgba('#FDE68A', 0.35);
              ctx.fillRect(
                bx + bw * (0.16 + c * 0.24),
                by + r * h * 0.032,
                bw * 0.12,
                h * 0.014,
              );
            }
          }
        }
      }
      break;
    }

    case 'neural_flow': {
      for (let wIdx = 0; wIdx < 6; wIdx++) {
        ctx.strokeStyle = hexToRgba(scene.accentColor, 0.15 + wIdx * 0.06);
        ctx.lineWidth = Math.max(1.5, Math.min(w, h) * 0.0025);
        ctx.beginPath();
        for (let i = 0; i <= 60; i++) {
          const x = (i / 60) * w;
          const y =
            h * 0.52 +
            Math.sin((i / 60) * Math.PI * 3 + elapsed * 0.9 + wIdx * 0.55) * h * 0.14 +
            Math.cos((i / 60) * Math.PI * 2 - elapsed * 0.5 + wIdx) * h * 0.05;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      for (let n = 0; n < 12; n++) {
        const nx = ((n + 0.5) / 12) * w;
        const ny =
          h * 0.52 +
          Math.sin(((n + 0.5) / 12) * Math.PI * 3 + elapsed * 0.9) * h * 0.14;
        const nr = Math.min(w, h) * (0.006 + 0.003 * Math.sin(elapsed * 2 + n));
        ctx.fillStyle = hexToRgba(scene.accentColor, 0.75);
        ctx.beginPath();
        ctx.arc(nx, ny, Math.max(2, nr), 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'desert_horizon': {
      const sunX = w * 0.35;
      const sunY = h * (0.46 + progress * 0.06);
      const sunR = Math.min(w, h) * 0.16;
      const sGrad = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, sunR * 1.9);
      sGrad.addColorStop(0, hexToRgba('#FDE68A', 0.85));
      sGrad.addColorStop(0.45, hexToRgba(scene.accentColor, 0.4));
      sGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sGrad;
      ctx.beginPath();
      ctx.arc(sunX, sunY, sunR * 1.9, 0, Math.PI * 2);
      ctx.fill();

      const dunes = [
        { y: 0.64, amp: 0.08, color: 'rgba(120, 53, 15, 0.35)', phase: 0.4 },
        { y: 0.75, amp: 0.07, color: 'rgba(69, 26, 3, 0.62)', phase: 1.9 },
        { y: 0.86, amp: 0.05, color: 'rgba(28, 13, 6, 0.92)', phase: 3.2 },
      ];
      for (const d of dunes) {
        ctx.fillStyle = d.color;
        ctx.beginPath();
        ctx.moveTo(-w * 0.1, h * 1.15);
        for (let i = 0; i <= 30; i++) {
          const x = (i / 30) * w * 1.2 - w * 0.1;
          const y = h * d.y + Math.sin((i / 30) * Math.PI * 2.4 + d.phase) * h * d.amp;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(w * 1.15, h * 1.15);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }

    case 'warm_editorial':
    default: {
      const cx = w * 0.72;
      const cy = h * 0.42;
      const rBase = Math.min(w, h) * 0.28;
      for (let i = 0; i < 3; i++) {
        ctx.strokeStyle = hexToRgba(scene.accentColor, 0.18 - i * 0.04);
        ctx.lineWidth = Math.max(1.5, Math.min(w, h) * 0.002);
        ctx.beginPath();
        ctx.arc(cx, cy, rBase * (0.65 + i * 0.25 + progress * 0.05), 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }
  }
}

function drawSceneTypography(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: Scene,
  sceneIndex: number,
  totalScenes: number,
  elapsed: number,
  includeCaptions: boolean,
  opacity: number,
  hasCinemaPlate = false,
  mouthSync: MouthSyncState = CLOSED_MOUTH,
) {
  if (opacity <= 0.01) return;

  const hasCharacter = (scene.character && scene.character !== 'none') || hasCinemaPlate;
  ctx.save();
  ctx.globalAlpha = opacity;

  // Readability scrim — lighter & top-focused on photorealistic cinema plates so characters stay crystal sharp
  const scrim = ctx.createLinearGradient(0, 0, 0, h);
  if (hasCinemaPlate) {
    scrim.addColorStop(0, 'rgba(6, 5, 4, 0.62)');
    scrim.addColorStop(0.24, 'rgba(6, 5, 4, 0.14)');
    scrim.addColorStop(0.75, 'rgba(6, 5, 4, 0.05)');
    scrim.addColorStop(1, includeCaptions ? 'rgba(6, 5, 4, 0.72)' : 'rgba(6, 5, 4, 0.34)');
  } else {
    scrim.addColorStop(0, hasCharacter ? 'rgba(6, 8, 12, 0.58)' : 'rgba(6, 8, 12, 0.15)');
    scrim.addColorStop(0.45, hasCharacter ? 'rgba(6, 8, 12, 0.08)' : 'rgba(6, 8, 12, 0.35)');
    scrim.addColorStop(1, 'rgba(6, 8, 12, 0.84)');
  }
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, w, h);

  const isPortrait = h > w;
  const padX = isPortrait ? w * 0.075 : w * 0.07;
  const contentWidth = w - padX * 2;

  const enterT = easeOutCubic(Math.min(1, elapsed / 0.45));
  const slideY = (1 - enterT) * (h * 0.014);

  ctx.save();
  ctx.globalAlpha = opacity * (0.9 + 0.1 * enterT);

  // Top scene indicator line
  const topY = isPortrait ? (hasCinemaPlate ? h * 0.055 : h * 0.08) : h * 0.095;
  const indicatorSize = Math.round(Math.min(w, h) * (isPortrait ? 0.024 : 0.02));
  ctx.font = `600 ${indicatorSize}px "JetBrains Mono", "Noto Sans Tamil", monospace`;
  ctx.fillStyle = scene.accentColor;
  ctx.textBaseline = 'middle';
  const sceneTag =
    hasCinemaPlate && scene.speaker
      ? `SCENE ${String(sceneIndex + 1).padStart(2, '0')} · ${scene.speaker.toUpperCase()}`
      : `SCENE ${String(sceneIndex + 1).padStart(2, '0')} / ${String(totalScenes).padStart(2, '0')}`;
  ctx.fillText(sceneTag, padX, topY);

  // Voice-reactive speaking equalizer bars on right side of top header when speaking on a cinema plate
  if (hasCinemaPlate && mouthSync.isSpeaking) {
    const eqBars = 4;
    const barGap = Math.max(3, Math.round(w * 0.008));
    const eqW = Math.max(3, Math.round(w * 0.008));
    const maxEqH = indicatorSize * 1.15;
    const startX = w - padX - eqBars * (eqW + barGap);
    ctx.fillStyle = '#FDE047';
    for (let b = 0; b < eqBars; b++) {
      const wave = 0.3 + 0.7 * Math.abs(Math.sin(elapsed * 14 + b * 1.4));
      const bh = Math.max(4, maxEqH * (0.28 + mouthSync.open * 0.72) * wave);
      ctx.fillRect(startX + b * (eqW + barGap), topY - bh / 2, eqW, bh);
    }
  }

  const barW = Math.min(w * 0.12, 110);
  const barH = Math.max(2.5, Math.round(Math.min(w, h) * 0.004));
  ctx.fillStyle = scene.accentColor;
  ctx.fillRect(padX, topY + indicatorSize * 1.05, barW * enterT, barH);

  // Bold Headline (kept sleek in top headroom on photorealistic cinema plates so faces stay unobstructed)
  const headlineSize = Math.round(
    Math.min(w, h) *
      (hasCinemaPlate
        ? isPortrait
          ? 0.045
          : 0.044
        : hasCharacter
        ? isPortrait
          ? 0.054
          : 0.052
        : 0.066),
  );
  ctx.font = `700 ${headlineSize}px "Plus Jakarta Sans", "Noto Sans Tamil", system-ui, sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textBaseline = 'top';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 3;

  const headlineMaxW =
    hasCharacter && !isPortrait ? contentWidth * 0.56 : contentWidth * (isPortrait ? 1 : 0.78);
  const headlineLines = wrapTextLines(ctx, scene.headline, headlineMaxW);
  const lineHeight = headlineSize * 1.18;
  const baseHeadlineY = hasCinemaPlate
    ? isPortrait
      ? h * 0.095
      : h * 0.16
    : hasCharacter
    ? isPortrait
      ? h * 0.14
      : h * 0.25
    : h * 0.34;
  const headlineStartY =
    baseHeadlineY - (hasCharacter ? 0 : ((headlineLines.length - 1) * lineHeight) / 2) + slideY;

  headlineLines.forEach((line, idx) => {
    ctx.fillText(line, padX, headlineStartY + idx * lineHeight);
  });

  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;

  // Subtitle / Dialogue Caption bar
  if (includeCaptions) {
    const rawCaption = scene.caption.trim() || scene.narration.trim();
    const captionText = scene.speaker ? `${scene.speaker}: ${rawCaption}` : rawCaption;
    if (captionText) {
      const capSize = Math.round(Math.min(w, h) * (isPortrait ? 0.031 : 0.028));
      ctx.font = `500 ${capSize}px "DM Sans", "Noto Sans Tamil", system-ui, sans-serif`;
      const maxCapWidth = contentWidth * (isPortrait ? 0.94 : 0.84);
      const capLines = wrapTextLines(ctx, captionText, maxCapWidth);
      const capLineH = capSize * 1.38;

      const longestLineW = capLines.reduce(
        (max, l) => Math.max(max, ctx.measureText(l).width),
        0,
      );
      const boxPadX = capSize * 1.1;
      const boxPadY = capSize * 0.62;
      const boxW = Math.min(w - padX * 1.4, longestLineW + boxPadX * 2);
      const boxH = capLines.length * capLineH + boxPadY * 2;
      const boxX = (w - boxW) / 2;
      const boxY = h - (isPortrait ? h * 0.09 : h * 0.1) - boxH;
      const radius = Math.min(18, boxH * 0.22);

      ctx.fillStyle = 'rgba(10, 12, 16, 0.86)';
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, boxH, radius);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = Math.max(1, Math.min(w, h) * 0.0015);
      ctx.stroke();

      ctx.fillStyle = '#F8FAFC';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      capLines.forEach((line, idx) => {
        ctx.fillText(line, w / 2, boxY + boxPadY + idx * capLineH);
      });
      ctx.textAlign = 'left';
    }
  }

  ctx.restore();
  ctx.restore();
}

function drawVolumetricCinematicLighting(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  accentColor: string,
  elapsed: number,
) {
  ctx.save();
  // Diagonal volumetric key light beam (35mm cinema atmosphere)
  const rayGrad = ctx.createLinearGradient(w * 0.12, 0, w * 0.72, h * 0.82);
  rayGrad.addColorStop(0, hexToRgba('#FEF3C7', 0.11));
  rayGrad.addColorStop(0.5, hexToRgba(accentColor, 0.05));
  rayGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = rayGrad;
  ctx.beginPath();
  ctx.moveTo(-w * 0.05, 0);
  ctx.lineTo(w * 0.34, 0);
  ctx.lineTo(w * 0.95, h * 0.92);
  ctx.lineTo(w * 0.25, h * 0.92);
  ctx.closePath();
  ctx.fill();

  // Subtle 35mm f/1.8 shallow depth-of-field background bokeh orbs
  for (let i = 0; i < 6; i++) {
    const bx = w * (0.12 + ((i * 23) % 78) / 100) + Math.sin(elapsed * 0.4 + i) * w * 0.015;
    const by = h * (0.14 + ((i * 19) % 45) / 100) + Math.cos(elapsed * 0.35 + i) * h * 0.01;
    const br = Math.min(w, h) * (0.025 + (i % 3) * 0.014);
    const orb = ctx.createRadialGradient(bx, by, 0, bx, by, br);
    orb.addColorStop(0, hexToRgba(accentColor, 0.12));
    orb.addColorStop(0.7, hexToRgba('#FDE68A', 0.05));
    orb.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = orb;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawSingleSceneLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scene: Scene,
  progress: number,
  elapsed: number,
  mouthSync: MouthSyncState,
  beatPulse: number,
): boolean {
  const plate = getLoadedCinemaPlate(scene);

  ctx.save();
  applyCameraTransform(ctx, width, height, scene.cameraMotion, progress, beatPulse, elapsed);

  if (plate) {
    drawPhotorealisticCinemaPlate(
      ctx,
      width,
      height,
      plate.image,
      plate.spec,
      elapsed,
      mouthSync,
      beatPulse,
    );
    // Only overlay procedural character if this plate is a scenic vehicle shot without characters in the image
    if (!plate.spec.hasPhotorealisticCast && scene.character && scene.character !== 'none') {
      drawCharacterCast(ctx, width, height, scene.character, scene.speaker, elapsed, mouthSync);
    }
  } else {
    drawMotifBackdrop(ctx, width, height, scene.visualMotif, scene, progress, elapsed);
    drawVolumetricCinematicLighting(ctx, width, height, scene.accentColor, elapsed);
    drawCharacterCast(ctx, width, height, scene.character, scene.speaker, elapsed, mouthSync);
  }

  ctx.restore();
  return Boolean(plate);
}

export function renderFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  frame: ActiveSceneFrame,
  totalScenes: number,
  includeCaptions: boolean,
  mouthSync: MouthSyncState = CLOSED_MOUTH,
  options?: { isPlaying?: boolean; bgmMood?: BgmMood },
) {
  ctx.save();
  ctx.clearRect(0, 0, width, height);

  const beatPulse = options?.isPlaying
    ? computeCinemaBeatPulse(frame.sceneStartSec + frame.sceneElapsedSec, options.bgmMood || 'mass_boss')
    : 0;

  const hasCinemaPlate = drawSingleSceneLayer(
    ctx,
    width,
    height,
    frame.scene,
    frame.sceneProgress,
    frame.sceneElapsedSec,
    mouthSync,
    beatPulse,
  );

  drawSceneTypography(
    ctx,
    width,
    height,
    frame.scene,
    frame.sceneIndex,
    totalScenes,
    frame.sceneElapsedSec,
    includeCaptions,
    1 - frame.transitionAlpha * 0.45,
    hasCinemaPlate,
    mouthSync,
  );

  if (frame.nextScene && frame.transitionAlpha > 0.01) {
    const t = easeInOutSine(frame.transitionAlpha);
    ctx.save();
    ctx.globalAlpha = t;
    const nextHasPlate = drawSingleSceneLayer(
      ctx,
      width,
      height,
      frame.nextScene,
      0,
      0.04,
      CLOSED_MOUTH,
      beatPulse,
    );
    drawSceneTypography(
      ctx,
      width,
      height,
      frame.nextScene,
      frame.sceneIndex + 1,
      totalScenes,
      0.05,
      includeCaptions,
      t,
      nextHasPlate,
      CLOSED_MOUTH,
    );
    ctx.restore();

    // Subtle cinema golden-flash wipe peak mid-transition (like mass movie cuts)
    const flashIntensity = Math.sin(t * Math.PI) * 0.22;
    if (flashIntensity > 0.01) {
      ctx.fillStyle = `rgba(254, 243, 199, ${flashIntensity})`;
      ctx.fillRect(0, 0, width, height);
    }
  }

  ctx.restore();
}
