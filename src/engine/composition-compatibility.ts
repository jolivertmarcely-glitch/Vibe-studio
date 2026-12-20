import { Clip, Project } from '../types/project';

export type CompositionCompatibility = { supported: boolean; errors: string[]; warnings: string[] };

/** Describes the deliberately limited Android Media3 Composition v1 implementation. */
export function analyzeAndroidCompositionSupport(project: Project): CompositionCompatibility {
  const errors: string[] = [];
  const warnings: string[] = [];
  const visual = project.clips.filter(clip => clip.kind === 'video' || clip.kind === 'image');
  if (!visual.length) errors.push('Ajoute au moins une vidéo.');
  for (const clip of project.clips) {
    const label = clip.name || clip.id;
    if (clip.kind === 'image') errors.push(`Image fixe non prise en charge : ${label}.`);
    if (clip.text) errors.push(`Calque texte non pris en charge : ${label}.`);
    if (clip.effects.length || clip.effectConfigs?.length) errors.push(`Effets non pris en charge : ${label}.`);
    if (clip.mask) errors.push(`Masque non pris en charge : ${label}.`);
    if (clip.color) errors.push(`Colorimétrie non prise en charge : ${label}.`);
    if (Math.abs((clip.speed ?? 1) - 1) > 0.001 || clip.speedCurve?.length) errors.push(`Vitesse variable non prise en charge : ${label}.`);
    if (clip.keyframes?.length) errors.push(`Images clés non prises en charge : ${label}.`);
    if (clip.blendMode && clip.blendMode !== 'normal') errors.push(`Mode de fusion non pris en charge : ${label}.`);
    if (Math.abs(clip.scale - 100) > 0.01 || Math.abs(clip.rotation) > 0.01 || Math.abs(clip.opacity - 100) > 0.01 || Math.abs(clip.x ?? 0) > 0.01 || Math.abs(clip.y ?? 0) > 0.01) {
      errors.push(`Transformations non prises en charge : ${label}.`);
    }
    if (clip.kind === 'audio' && ((clip.volume ?? 100) !== 100 || (clip.fadeIn ?? 0) > 0 || (clip.fadeOut ?? 0) > 0)) {
      errors.push(`Volume ou fondus audio non pris en charge : ${label}.`);
    }
  }
  const layers = new Map<string, Clip[]>();
  for (const clip of project.clips.filter(item => item.kind !== 'audio')) {
    const key = `${clip.track}:${clip.layerOrder ?? 0}`;
    layers.set(key, [...(layers.get(key) ?? []), clip]);
  }
  for (const clip of project.clips.filter(item => item.kind === 'audio')) {
    const key = `audio:${clip.layerOrder ?? 0}`;
    layers.set(key, [...(layers.get(key) ?? []), clip]);
  }
  for (const [key, items] of layers) {
    const ordered = [...items].sort((a, b) => a.start - b.start);
    if (Math.abs(ordered[0].start) > 0.04) errors.push(`La piste ${key} doit commencer à 0 s.`);
    for (let i = 1; i < ordered.length; i++) {
      const previousEnd = ordered[i - 1].start + (ordered[i - 1].duration / Math.max(0.05, ordered[i - 1].speed ?? 1));
      if (Math.abs(previousEnd - ordered[i].start) > 0.04) errors.push(`Trou ou chevauchement dans la piste ${key} entre ${ordered[i - 1].name} et ${ordered[i].name}.`);
    }
  }
  warnings.push('Cette version Android compose les pistes vidéo et audio simples, sans effets, texte, masques, transformations, vitesse variable ni fondus.');
  return { supported: errors.length === 0, errors: [...new Set(errors)], warnings };
}

/** iOS AVFoundation supports video layers, local image/text overlays, static transforms and basic audio mixing. */
export function analyzeIosCompositionSupport(project: Project): CompositionCompatibility {
  const errors: string[] = [];
  const visual = project.clips.filter(clip => clip.kind === 'video' || clip.kind === 'image' || Boolean(clip.text));
  if (!visual.length) errors.push('Ajoute au moins une vidéo, image ou titre.');
  if (!project.clips.some(clip => clip.kind === 'video')) errors.push('Ajoute une vidéo comme arrière-plan du montage.');
  for (const clip of project.clips) {
    const label = clip.name || clip.id;
    if (clip.effects.length || clip.effectConfigs?.length) errors.push(`Effets avancés non pris en charge à l’export iOS : ${label}.`);
    if (clip.mask) errors.push(`Masque non pris en charge à l’export iOS : ${label}.`);
    if (clip.color) errors.push(`Correction colorimétrique non prise en charge à l’export iOS : ${label}.`);
    if (Math.abs((clip.speed ?? 1) - 1) > 0.001 || clip.speedCurve?.length) errors.push(`Vitesse variable non prise en charge à l’export iOS : ${label}.`);
    if (clip.keyframes?.length) errors.push(`Images clés animées non prises en charge à l’export iOS : ${label}.`);
    if (clip.blendMode && clip.blendMode !== 'normal') errors.push(`Mode de fusion non pris en charge à l’export iOS : ${label}.`);
    if (clip.kind === 'image' && !clip.text && !clip.uri?.trim()) errors.push(`Fichier image manquant : ${label}.`);
    if (clip.kind === 'video' && !clip.uri?.trim()) errors.push(`Fichier vidéo manquant : ${label}.`);
    if (clip.kind === 'audio' && !clip.uri?.trim()) errors.push(`Fichier audio manquant : ${label}.`);
  }
  return { supported: errors.length === 0, errors: [...new Set(errors)], warnings: ['Export iOS expérimental : vidéo multicouche, images locales, titres, transformations statiques et mixage audio simple. Effets avancés, masques, keyframes et speed-ramp exclus.'] };
}
