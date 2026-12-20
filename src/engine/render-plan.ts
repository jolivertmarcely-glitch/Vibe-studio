import { Clip, Project } from '../types/project';
import { audioGainAt, clipEnd, timelineDuration, valueAt } from '../lib/timeline';
import { RenderRequest, validateRenderRequest } from './render-contract';

export type RenderPlanClip = {
  id: string;
  kind: Clip['kind'];
  track: Clip['track'];
  uri: string;
  timelineStart: number;
  timelineEnd: number;
  sourceStart: number;
  sourceEnd: number;
  speed: number;
  transform: { scale: number; rotation: number; opacity: number; x: number; y: number };
  anchor: { x: number; y: number };
  blendMode: NonNullable<Clip['blendMode']>;
  layerOrder: number;
  speedCurve: NonNullable<Clip['speedCurve']>;
  effectConfigs: NonNullable<Clip['effectConfigs']>;
  mask?: Clip['mask'];
  keyframes: NonNullable<Clip['keyframes']>;
  effects: string[];
  color?: Clip['color'];
  audio?: { volume: number; fadeIn: number; fadeOut: number; gainAtStart: number; gainAtEnd: number };
  text?: { value: string; color: string; size: number };
};

export type RenderPlan = {
  schemaVersion: 1;
  projectId: string;
  projectName: string;
  output: { format: 'mp4'; width: number; height: number; fps: number; includeAudio: boolean };
  duration: number;
  clips: RenderPlanClip[];
  warnings: string[];
};

export type RenderPlanResult = { plan: RenderPlan | null; errors: string[]; warnings: string[] };

function outputSize(project: Project, quality: RenderRequest['quality']) {
  const longEdge = quality === '720p' ? 1280 : quality === '1080p' ? 1920 : 3840;
  const sourceWidth = Math.max(1, project.width || 1080);
  const sourceHeight = Math.max(1, project.height || 1920);
  const scale = longEdge / Math.max(sourceWidth, sourceHeight);
  // H.264 encoders commonly require even dimensions.
  return {
    width: Math.max(2, Math.round(sourceWidth * scale / 2) * 2),
    height: Math.max(2, Math.round(sourceHeight * scale / 2) * 2),
  };
}

function toPlanClip(clip: Clip): RenderPlanClip {
  const speed = Math.min(20, Math.max(0.05, clip.speed ?? 1));
  const start = Math.max(0, clip.start);
  const end = clipEnd({ ...clip, speed });
  const sourceStart = Math.max(0, clip.trimStart || 0);
  const sourceEnd = Math.max(sourceStart, clip.trimEnd || sourceStart + clip.duration);
  const audio = clip.kind === 'audio' ? {
    volume: Math.min(200, Math.max(0, clip.volume ?? 100)),
    fadeIn: Math.min(clip.duration, Math.max(0, clip.fadeIn ?? 0)),
    fadeOut: Math.min(clip.duration, Math.max(0, clip.fadeOut ?? 0)),
    gainAtStart: audioGainAt(clip, 0),
    gainAtEnd: audioGainAt(clip, clip.duration),
  } : undefined;
  return {
    id: clip.id,
    kind: clip.kind,
    track: clip.track,
    uri: clip.uri,
    timelineStart: start,
    timelineEnd: end,
    sourceStart,
    sourceEnd,
    speed,
    transform: valueAt(clip, 0),
    anchor: { x: clip.anchorX ?? 0.5, y: clip.anchorY ?? 0.5 },
    blendMode: clip.blendMode ?? 'normal',
    layerOrder: clip.layerOrder ?? 0,
    speedCurve: [...(clip.speedCurve ?? [])].sort((a, b) => a.time - b.time),
    effectConfigs: (clip.effectConfigs ?? []).map(effect => ({ ...effect, parameters: { ...effect.parameters } })),
    ...(clip.mask ? { mask: { ...clip.mask, ...(clip.mask.points ? { points: clip.mask.points.map(point => ({ ...point })) } : {}) } } : {}),
    keyframes: [...(clip.keyframes ?? [])].sort((a, b) => a.time - b.time),
    effects: [...(clip.effects ?? [])],
    ...(clip.color ? { color: { ...clip.color } } : {}),
    ...(audio ? { audio } : {}),
    ...(clip.text ? { text: { value: clip.text, color: clip.textColor ?? '#FFFFFF', size: clip.textSize ?? 32 } } : {}),
  };
}

/** Build a deterministic, serializable instruction set for a future native MP4 renderer. */
export function createRenderPlan(request: RenderRequest): RenderPlanResult {
  const errors = validateRenderRequest(request);
  const warnings: string[] = [];
  const { project } = request;
  if (!Number.isFinite(project.width) || !Number.isFinite(project.height) || project.width <= 0 || project.height <= 0) {
    errors.push('Les dimensions du projet sont invalides.');
  }
  if (!Number.isFinite(request.fps) || request.fps <= 0) errors.push('La fréquence d’images est invalide.');
  for (const clip of project.clips) {
    if (!Number.isFinite(clip.start) || clip.start < 0) errors.push(`Position invalide pour ${clip.name}.`);
    if (clip.speedCurve?.some(point => !Number.isFinite(point.time) || point.time < 0 || !Number.isFinite(point.speed) || point.speed <= 0 || point.speed > 20)) errors.push(`Courbe de vitesse invalide pour ${clip.name}.`);
    if (clip.mask && (!Number.isFinite(clip.mask.feather) || clip.mask.feather < 0 || clip.mask.feather > 100)) errors.push(`Masque invalide pour ${clip.name}.`);
    if (!Number.isFinite(clip.speed ?? 1) || (clip.speed ?? 1) <= 0) errors.push(`Vitesse invalide pour ${clip.name}.`);
    if (clip.kind === 'audio' && !request.includeAudio) warnings.push(`La piste audio « ${clip.name} » sera ignorée.`);
    if (clip.color) warnings.push(`La colorimétrie de « ${clip.name} » est décrite dans le plan mais pas encore appliquée au MP4.`);
    if (clip.effectConfigs?.length || clip.effects?.length) warnings.push(`Les effets de « ${clip.name} » sont décrits dans le plan mais pas encore composités au MP4.`);
    if (clip.mask) warnings.push(`Le masque de « ${clip.name} » est décrit dans le plan mais pas encore rendu au MP4.`);
    if (clip.text) warnings.push(`Le texte de « ${clip.name} » doit être composé par le moteur natif.`);
  }
  if (errors.length) return { plan: null, errors: [...new Set(errors)], warnings: [...new Set(warnings)] };
  const size = outputSize(project, request.quality);
  const clips = project.clips
    .filter(clip => request.includeAudio || clip.kind !== 'audio')
    .map(toPlanClip)
    .sort((a, b) => a.timelineStart - b.timelineStart || a.layerOrder - b.layerOrder || a.track.localeCompare(b.track));
  const plan: RenderPlan = {
    schemaVersion: 1,
    projectId: project.id,
    projectName: project.name,
    output: { format: 'mp4', ...size, fps: request.fps, includeAudio: request.includeAudio },
    duration: timelineDuration(project.clips.filter(clip => request.includeAudio || clip.kind !== 'audio')),
    clips,
    warnings: [...new Set(warnings)],
  };
  return { plan, errors: [], warnings: plan.warnings };
}
