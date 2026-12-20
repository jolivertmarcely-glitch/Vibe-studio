# BLURRR STUDIO — Android + iOS

Éditeur vidéo mobile en Expo / React Native / TypeScript. Cette version 1.2.0 étend le modèle de projet et les outils d’animation, de colorimétrie et de préparation du rendu. Elle reste un prototype évolutif : elle ne doit pas être présentée comme un équivalent complet de Blurrr, CapCut ou After Effects.

## Fonctions de l’application

- Projets locaux avec sauvegarde automatique.
- Import de vidéos et images, ajout de pistes audio.
- Timeline avec pistes vidéo, audio et superposition.
- Sélection, division, duplication et suppression ripple d’un clip.
- Aperçu natif vidéo/image et aperçu de texte.
- Transformations : échelle, rotation, opacité et position.
- Images clés avec interpolation Linear, Hold, Ease In, Ease Out et Ease In/Out.
- Réglages de luminosité, contraste, saturation, température, exposition, hautes lumières, ombres, teinte, netteté et vignette (paramètres de projet).
- Réglage de vitesse simple, volume et fondus audio par clip.
- Presets VFX paramétrables et plan de rendu sérialisable.
- Export/partage du projet JSON et export MP4 natif d’un clip vidéo découpé.

## Fondations ajoutées en 1.1.0 et 1.2.0

Le modèle de projet supporte désormais les points d’ancrage, l’ordre des calques, les modes de fusion, les masques, les courbes de vitesse, les paramètres d’effets et les courbes Bézier. Le plan de rendu transmet ces informations et les valide. `src/engine/effect-presets.ts` fournit les valeurs de départ des effets et une fonction de référence de correction colorimétrique RGBA côté TypeScript.

**Important :** ces fondations de données et fonctions ne constituent pas un compositeur vidéo. Les effets, masques, blend modes, courbes de vitesse, particules, textes, colorimétrie et mixage multipiste ne sont pas encore intégralement rendus dans le MP4 final.

## État de l’export

- Android : Media3 Transformer exporte un seul clip vidéo source avec découpage.
- iOS : AVFoundation exporte un seul clip vidéo source avec découpage.
- L’export de la timeline complète multicouche n’est pas implémenté.
- Le module natif personnalisé exige un development build / une compilation native ; Expo Go seul ne le contient pas.

## Installer et lancer

Prérequis : Node.js 20.19+ recommandé, npm et Android Studio pour Android. Xcode sur Mac est nécessaire pour compiler iOS localement.

```bash
npm install
npx expo install --check
npx expo start
```

Pour compiler un APK Android :

```bash
npx eas-cli login
npx eas-cli build --platform android --profile preview
```

Pour iOS, utiliser un Mac avec Xcode ou EAS Build et les certificats Apple requis.

## Architecture

- `app/` : écrans Expo Router.
- `src/types/project.ts` : schéma des projets et clips.
- `src/lib/timeline.ts` : opérations de timeline, images clés, easing, courbe de vitesse et enveloppe audio.
- `src/engine/render-contract.ts` : validation de requêtes de rendu.
- `src/engine/render-plan.ts` : plan de rendu JSON déterministe.
- `src/engine/effect-presets.ts` : préréglages d’effets et correction RGBA de référence.
- `modules/blurrr-renderer/` : pont natif Media3 / AVFoundation, actuellement export mono-clip.

## Prochain grand chantier

Le chantier nécessaire pour obtenir un vrai éditeur multicouche est le compositeur natif : assemblage temporel de toutes les pistes, transformations et images clés par image, composition des titres et masques, traitement GPU des effets/couleurs, mixage audio multipiste, puis encodage MP4 avec progression et annulation. Ensuite : tests automatisés, tests sur appareils réels, stabilité mémoire et validation d’exports longs.


### Nouveautés 1.2.0

Le découpage, l’aperçu animé, les images clés et la largeur des clips dans la timeline tiennent maintenant compte des rampes de vitesse. Le découpage conserve les trims source et la continuité des images clés. Les rampes restent toutefois des données de montage : l’export MP4 natif ne les applique pas encore.

### Export multipiste Android (expérimental, v1.3.0)

Le module natif Android expose maintenant `exportTimeline(plan)` et construit une `androidx.media3.transformer.Composition` à partir de séquences vidéo (une par piste visuelle) et audio. Le diagnostic TypeScript `analyzeAndroidCompositionSupport(project)` indique avant export si le projet entre dans le sous-ensemble actuellement pris en charge.

Limites actuelles de cette première étape : chaque séquence doit commencer à 0 s et être continue, sans trou ni chevauchement dans une même piste. Les images fixes, calques texte, effets, masques, transformations, vitesse variable, fondus et réglages de volume ne sont pas appliqués; le moteur refuse donc ces projets au lieu de produire un MP4 trompeur. iOS reste en export d’un clip unique. L’export Android multipiste nécessite une compilation et des essais sur appareils Android avant d’être considéré comme validé.

### Export multipiste 1.4.0

L’export multipiste est maintenant câblé sur Android (Media3) et iOS (AVFoundation). Sur iOS, les clips vidéo sont insérés sur des pistes de composition distinctes et composités selon leur position temporelle; les clips audio simples sont insérés dans le mix avec gain et fondus d’entrée/sortie. Sur les deux plateformes, les fonctions qui ne sont pas encore réellement rendues sont refusées avec un message plutôt que d’être ignorées silencieusement. Un build natif et des essais sur appareil restent indispensables avant diffusion.


## État du rendu natif — v1.5.0

Sur iOS, l’export expérimental compose plusieurs vidéos, des images locales et des titres en overlays, applique des transformations statiques et mélange plusieurs pistes audio avec volume/fondus. Sur Android, l’export reste limité aux séquences simples de vidéos et audios sans trous ni chevauchements dans une même piste.

Les effets GPU, filtres colorimétriques par clip, masques, keyframes animées, vitesse variable et modes de fusion ne sont pas encore rendus. La compilation Xcode/Gradle et les essais sur appareils réels restent à faire; consulter `docs/DEVICE_TEST_MATRIX.md`.
