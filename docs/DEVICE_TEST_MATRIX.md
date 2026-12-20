# Matrice de tests appareils — BLURRR STUDIO 1.5.0

Ces tests n’ont pas été exécutés dans l’environnement de génération. Les cocher uniquement après essai réel.

## iOS (iPhone et iPad)
- [ ] Build de développement avec `npx expo prebuild --platform ios` puis compilation Xcode.
- [ ] Export d’une vidéo unique avec audio intégré.
- [ ] Deux vidéos superposées avec un chevauchement temporel.
- [ ] Image locale au-dessus d’une vidéo, début/fin différents.
- [ ] Titre texte avec couleur et taille personnalisées.
- [ ] Transformation statique vidéo : échelle, rotation, décalage et opacité.
- [ ] Deux pistes audio avec volumes différents et fondus.
- [ ] Vérifier synchronisation, durée, orientation, résolution et lecture du MP4.
- [ ] Vérifier échec propre si fichier source absent ou codec non pris en charge.

## Android (téléphone et tablette)
- [ ] Build Gradle natif avec Media3 1.11.1.
- [ ] Export de deux clips vidéo continus dans une piste.
- [ ] Export d’une piste audio simple.
- [ ] Vérifier que trous, chevauchements, images, textes et effets sont refusés avant encodage.
- [ ] Vérifier durée, dimensions, lecture, audio et nettoyage des fichiers temporaires en cas d’échec.

## Qualité commune
- [ ] Projet portrait 9:16 et paysage 16:9.
- [ ] Fichiers volumineux et stockage presque plein.
- [ ] Annulation/interruption et relance de l’export.
- [ ] Comparaison de la durée et de la synchronisation audio/vidéo avec le projet source.
