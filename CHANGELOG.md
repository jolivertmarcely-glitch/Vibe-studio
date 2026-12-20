# BLURRR STUDIO — journal des versions

## 1.1.0 — fondations d’édition avancée

- Images clés : interpolation Linear, Hold, Ease In, Ease Out et Ease In/Out dans l’aperçu de l’éditeur.
- Colorimétrie : paramètres enregistrés pour exposition, hautes lumières, ombres, teinte, netteté et vignette, en plus des quatre paramètres initiaux.
- Modèle de projet étendu, rétrocompatible avec les projets existants : points d’ancrage, ordre des calques, modes de fusion, masques, courbes de vitesse et paramètres détaillés d’effets.
- Plan de rendu sérialisable enrichi avec ces propriétés, tri par ordre de calque et validation supplémentaire.
- Bibliothèque de presets VFX paramétrables et fonction de référence CPU pour la correction RGBA de base.
- Correction de l’indication activé/désactivé des effets dans l’interface.

### Limites de cette version

Cette livraison n’ajoute pas encore le compositeur natif multicouche. Les paramètres avancés sont stockés et décrits dans le plan de rendu, mais les effets, masques, modes de fusion, courbes de vitesse, particules, texte et colorimétrie avancée ne sont pas tous appliqués aux pixels du MP4. L’export natif demeure limité à un seul clip source. Aucune compilation Android/iOS ni validation sur appareil n’a été réalisée dans cette session.

## 1.2.0 — découpage précis et vitesse variable

- La durée affichée sur la timeline tient maintenant compte des courbes de vitesse.
- Le calcul du temps source intègre la rampe de vitesse et le découpage conserve le point exact de séparation.
- Le découpage répartit les images clés et les points de vitesse entre les deux segments, avec une image clé de continuité à la coupe.
- L’aperçu des transformations et la création/suppression d’images clés convertissent le temps de timeline en temps source.
- Le déplacement automatique après suppression et le placement des médias tiennent compte de la durée réelle sur la timeline.

Limite inchangée : ces courbes sont prises en charge dans le modèle et les opérations de montage, mais ne sont pas encore appliquées au fichier MP4 natif exporté.

## 1.3.0
- Ajout d’un premier export natif Android de composition Media3 avec plusieurs séquences vidéo superposées et des séquences audio simultanées.
- Ajout d’un pont TypeScript `exportNativeTimeline` et d’un diagnostic préalable de compatibilité Android.
- Refus explicite des montages qui nécessitent encore des fonctions non rendues (images fixes, textes, effets, masques, transformations, vitesse variable, fondus/volume audio, décalages ou trous dans une piste).
- iOS conserve l’export d’un seul clip : l’export multipiste AVFoundation n’est pas encore implémenté.
- L’export multipiste Android doit encore être validé sur appareils réels; le build natif complet n’a pas été exécuté dans cet environnement.

## 1.4.0 — Export multipiste iOS

- Ajout d’un export de composition AVFoundation sur iOS, accessible depuis le même bouton d’export multipiste.
- Assemblage de plusieurs pistes vidéo avec superposition simple, positionnement temporel, cadrage automatique et pistes audio simples.
- Validation côté TypeScript et côté natif : les images fixes, textes, effets, masques, colorimétrie, images clés, vitesse variable, transformations et fondus non encore rendus sont refusés explicitement.
- L’interface n’affiche plus un bouton multipiste Android seulement.

Limites : cette version reste expérimentale. Aucun build Xcode/Gradle ni essai sur appareil n’a été exécuté dans cet environnement. Le mixage audio avec automation, titres, images fixes et effets GPU restent à développer.
- iOS : prise en charge du gain audio (0–200 %) et des fondus d’entrée/sortie sur les clips audio simples.


## v1.5.0 — Composition iOS enrichie

- iOS : composition AVFoundation accepte désormais les calques image locaux et les titres Core Animation en superposition.
- iOS : transformations statiques (échelle, rotation, position, opacité) appliquées aux pistes vidéo et aux overlays.
- iOS : mixage audio multipiste avec volume et fondus d’entrée/sortie conservés.
- Prévalidation iOS mise à jour pour n’accepter que les fonctions réellement prises en charge.
- Android reste limité aux séquences vidéo/audio simples et continues.
- Les effets GPU, la correction colorimétrique par clip, les masques, les modes de fusion, les keyframes rendues et les speed ramps ne sont pas terminés.
- Ajout d’une matrice de tests manuels pour les appareils réels.

**Validation :** tests statiques TypeScript et vérification syntaxique TS/TSX possibles dans l’environnement. Aucun build Xcode/Gradle ni test appareil n’a été exécuté ici.
