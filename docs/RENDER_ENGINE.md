# Render engine integration plan

The TypeScript render contract is intentionally platform-neutral. It validates a render request but **does not encode video**.

## Android adapter
- Implement a Kotlin Expo Module around AndroidX Media3 Transformer.
- Convert each source clip to a MediaItem and apply trim/speed/effect operations supported by the installed Media3 version.
- Composite overlays with a GL effect pipeline; synchronize audio composition against the project timebase.
- Emit progress events and write to app cache before exposing a shareable URI.

## iOS adapter
- Implement a Swift Expo Module around AVFoundation (`AVMutableComposition`, `AVMutableVideoComposition`, `AVAssetExportSession`).
- Build video/audio composition tracks from the same project timebase.
- Render text and image overlays through Core Animation; use custom Metal rendering for GPU effects.
- Emit progress events and return a local file URI.

## Shared correctness requirements
- All timeline positions are seconds; keyframe positions are clip-local seconds.
- Frame snapping uses the project's FPS.
- Apply trim, speed, transforms, opacity, color, overlays, then transitions in a deterministic order.
- Validate source availability, codec support, output dimensions, storage and free space before rendering.
- Cancel cleanly and delete partial output on failure.
- Add fixture projects and compare output duration, dimensions, audio sync and representative frames on real devices.

## Current status
## Render-plan preparation (v0.7.0)

`src/engine/render-plan.ts` now converts a validated project into a deterministic, serializable render plan. It includes output dimensions, timeline/source ranges, speed, starting transforms, keyframes, effects, color settings, text metadata, and audio fade/gain metadata. Audio clips are omitted when `includeAudio` is false. The plan reports native-processing warnings for effects, color grading, and text composition.

This is a preparation layer only: it does not decode media, composite pixels, mix audio, or encode an MP4. The next implementation step is the native Expo module and device-level integration tests. Text-only overlay clips are allowed without a source URI; ordinary media clips are not.

## Native renderer bridge (v0.8.0)

A local Expo module now lives at `modules/blurrr-renderer` and is discovered through Expo Autolinking:

- Android adapter: AndroidX Media3 Transformer (H.264/AAC MP4 output).
- iOS adapter: AVFoundation `AVAssetExportSession` (MP4 output).
- JavaScript bridge: `src/engine/native-renderer.ts` exposes capability detection and `exportSingleClip(uri)`.

**Current scope is intentionally limited to a single source clip.** It is a native export pipeline proof, not yet the project renderer: it does not combine multiple clips/tracks, apply BLURRR effects/color grading/text/keyframes, mix multiple audio tracks, or render a complete `RenderPlan`. The editor must not advertise this as full project export until those features are implemented and tested on devices.

The native module requires a development/production build; it cannot run inside Expo Go. Generate native projects and build with EAS after dependencies are installed. Android Media3 modules must use matching versions; this module pins Transformer/Common/Effect to 1.11.1.


## Lecture des métadonnées média (v1.0.0)

Le pont natif `BlurrrRenderer.getMediaInfo(uri)` renvoie la durée en secondes et les dimensions vidéo.
Android utilise `MediaMetadataRetriever`; iOS utilise `AVURLAsset`. L'import audio attend cette lecture
et n'ajoute pas de clip si la durée réelle ne peut pas être déterminée. Cette fonction nécessite une
compilation native incluant le module local.

## Export d’un segment vidéo (v1.0.1)

`exportSingleClip(uri, trimStart, trimEnd)` transmet les bornes du segment au moteur natif.
Android utilise `MediaItem.ClippingConfiguration`; iOS configure `timeRange` sur
`AVAssetExportSession`. Cela reste un export de source unique, sans composition multicouche,
sans application des effets ni remappage de vitesse.

## Cohérence de la timeline et des rampes de vitesse (v1.2.0)

Les fonctions partagées `timelineDurationForClip` et `sourceTimeAtTimelineTime` définissent maintenant
la conversion entre secondes de timeline et secondes du média source. Les clips à vitesse constante
utilisent `duration / speed`; les clips à vitesse variable intègrent la courbe et recherchent la durée
de timeline correspondant à toute la durée source. Le découpage se fait sur la grille FPS et conserve
la vitesse interpolée, les images clés, ainsi que les trims source sur les deux segments.

Cette cohérence s'applique à l'édition et à l'aperçu. Le moteur MP4 natif reste limité à l'export d'un
seul clip sans speed-ramp.

## Première composition multipiste Android (v1.3.0)

Le module Android expose maintenant `exportTimeline(plan)` et utilise l’API Media3 `Composition` avec des séquences vidéo séparées par piste visuelle et des séquences audio séparées. Le diagnostic `analyzeAndroidCompositionSupport(project)` permet à l’éditeur de refuser les projets hors du sous-ensemble supporté avant l’encodage.

Limites strictes de cette première itération : chaque séquence doit commencer à 0 s et être continue (pas de trou ni de chevauchement au sein d’une piste). Seules les sources vidéo et audio simples sont acceptées. Les images fixes, calques texte, keyframes, effets, masques, transformations, modes de fusion, vitesse variable, fondus et réglages de volume sont refusés. Les offsets indépendants, les transitions, le mixage avancé, le contrôle de résolution/FPS de sortie et les pistes audio embarquées dans les vidéos ne sont pas encore garantis. iOS reste limité à l’export d’un clip unique.

Cette fonction est expérimentale : les vérifications TypeScript et les tests de compatibilité ne remplacent pas une compilation Android ni des essais sur appareils réels. Media3 Composition est l’API native utilisée pour assembler plusieurs séquences; voir la documentation Android officielle : https://developer.android.com/media/media3/transformer/composition.


## Composition iOS enrichie (v1.5.0)

Le chemin iOS AVFoundation prend en charge, de façon expérimentale :
- plusieurs pistes vidéo avec recouvrement temporel;
- les clips image locaux rendus comme calques Core Animation;
- les calques texte rendus par `CATextLayer`;
- les transformations statiques (échelle, rotation, position et opacité) des vidéos et overlays;
- les pistes audio séparées avec gain et fondus d’entrée/sortie.

Les clips image et texte sont des overlays Core Animation, pas des pistes vidéo indépendantes. Les URI image doivent être des fichiers locaux lisibles par l’application. Les animations d’images clés, effets, filtres colorimétriques par clip, masques, modes de fusion et speed ramps sont toujours refusés par la prévalidation.

Android conserve le sous-ensemble Media3 v1.3 : vidéos/audio simples, séquences continues commençant à zéro; pas d’overlays image/texte ni de mixage avancé.

## Tests de validation (v1.5.0)

Voir `docs/DEVICE_TEST_MATRIX.md`. Les tests sur appareils et la compilation native sont obligatoires avant de qualifier le moteur de stable.
