/** Shared request/result contract for the future Android Media3 and iOS AVFoundation adapters. */
import { Project } from '../types/project';

export type RenderFormat = 'mp4';
export type RenderQuality = '720p' | '1080p' | '4k';
export type RenderRequest = {
  project: Project;
  format: RenderFormat;
  quality: RenderQuality;
  fps: 24 | 25 | 30 | 50 | 60;
  includeAudio: boolean;
};
export type RenderProgress = { phase: 'preparing' | 'compositing' | 'encoding' | 'finalizing'; progress: number };
export type RenderResult = { uri: string; width: number; height: number; duration: number; format: RenderFormat };

export function validateRenderRequest(request: RenderRequest): string[] {
  const errors: string[] = [];
  const visualClips = request.project.clips.filter(clip => clip.kind === 'video' || clip.kind === 'image');
  if (!visualClips.length) errors.push('Ajoute au moins une vidéo ou une image.');
  if (!request.project.clips.length) errors.push('Le projet est vide.');
  if (!['720p', '1080p', '4k'].includes(request.quality)) errors.push('Qualité d’export non prise en charge.');
  if (![24, 25, 30, 50, 60].includes(request.fps)) errors.push('Fréquence d’images non prise en charge.');
  for (const clip of request.project.clips) {
    if (!Number.isFinite(clip.duration) || clip.duration <= 0) errors.push(`Durée invalide pour ${clip.name}.`);
    if (clip.keyframes?.some(frame => !Number.isFinite(frame.time) || frame.time < 0 || frame.time > clip.duration)) errors.push(`Image clé hors limites pour ${clip.name}.`);
    if ((!clip.uri || !clip.uri.trim()) && !clip.text) errors.push(`Fichier source manquant pour ${clip.name}.`);
    if (!Number.isFinite(clip.trimStart) || !Number.isFinite(clip.trimEnd) || clip.trimStart < 0 || clip.trimEnd < clip.trimStart) {
      errors.push(`Découpage source invalide pour ${clip.name}.`);
    }
  }
  return [...new Set(errors)];
}
