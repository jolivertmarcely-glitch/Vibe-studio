import { requireNativeModule } from 'expo-modules-core';

export type NativeRendererCapabilities = {
  platform: 'android' | 'ios';
  engine: string;
  singleClipExport: boolean;
  timelineComposition: boolean;
};
export type NativeClipExport = { uri: string; width: number; height: number };
export type NativeMediaInfo = { duration: number; width: number; height: number };
export type NativeTimelineExport = NativeClipExport & { durationMs?: number };
type NativeRendererModule = {
  getCapabilities(): Promise<NativeRendererCapabilities> | NativeRendererCapabilities;
  exportClip(uri: string, trimStart?: number, trimEnd?: number): Promise<NativeClipExport>;
  exportTimeline?(plan: Record<string, unknown>): Promise<NativeTimelineExport>;
  getMediaInfo(uri: string): Promise<NativeMediaInfo>;
  saveToGallery?(uri: string): Promise<string>;
};

let nativeModule: NativeRendererModule | null = null;
function getModule(): NativeRendererModule {
  if (nativeModule) return nativeModule;
  const loaded = requireNativeModule<NativeRendererModule>('BlurrrRenderer');
  nativeModule = loaded;
  return loaded;
}

/** Native proof-of-pipeline: exports one source clip, not a full multi-track project. */
export async function getNativeRendererCapabilities(): Promise<NativeRendererCapabilities | null> {
  try { return await getModule().getCapabilities(); } catch { return null; }
}

export async function exportSingleClip(uri: string, trimStart = 0, trimEnd?: number): Promise<NativeClipExport> {
  if (!uri?.trim()) throw new Error('Sélectionne une vidéo avant de lancer cet export.');
  if (!Number.isFinite(trimStart) || trimStart < 0 || (trimEnd !== undefined && (!Number.isFinite(trimEnd) || trimEnd <= trimStart))) throw new Error('La plage de découpage du clip est invalide.');
  try { return await getModule().exportClip(uri, trimStart, trimEnd); }
  catch (error) {
    const message = error instanceof Error ? error.message : 'Erreur inconnue.';
    throw new Error(`Le moteur natif n’est pas disponible ou l’export a échoué : ${message}`);
  }
}


/** Reads the real media duration and dimensions through the platform media framework. */
export async function getNativeMediaInfo(uri: string): Promise<NativeMediaInfo> {
  if (!uri?.trim()) throw new Error('Adresse du média manquante.');
  try {
    const info = await getModule().getMediaInfo(uri);
    if (!Number.isFinite(info.duration) || info.duration <= 0) throw new Error('Durée du média invalide.');
    return info;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erreur inconnue.';
    throw new Error(`Impossible de lire les informations du média : ${message}`);
  }
}


/** Exports the supported subset of a complete render plan through Media3 Composition. */
export async function exportNativeTimeline(plan: Record<string, unknown>): Promise<NativeTimelineExport> {
  if (!plan || !Array.isArray(plan.clips) || plan.clips.length === 0) throw new Error('Le plan de montage est vide.');
  try {
    const module = getModule();
    if (!module.exportTimeline) throw new Error('Le moteur natif de cette plateforme ne prend pas encore en charge les compositions multipistes.');
    return await module.exportTimeline(plan);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erreur inconnue.';
    throw new Error(`Export multipiste impossible : ${message}`);
  }
}

/** Copies a completed native MP4 into the Android shared Movies collection. */
export async function saveNativeVideoToGallery(uri: string): Promise<string> {
  if (!uri?.trim()) throw new Error('Fichier MP4 manquant.');
  try {
    const save = getModule().saveToGallery;
    if (!save) throw new Error('L’enregistrement dans la galerie n’est pas disponible sur cette plateforme.');
    return await save(uri);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erreur inconnue.';
    throw new Error(`Impossible d’enregistrer le MP4 dans la galerie : ${message}`);
  }
}
