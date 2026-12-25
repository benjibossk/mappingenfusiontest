# Normandie 1944 : où on en est et suite (24 décembre 2026)

Zone : Utah Beach, Sainte-Mère-Église, Merderet, juin 1944. Branches : `feat/real-place-fixes`, et `feat/parcel-ground` (partie de la première, à y fusionner une fois les lots vus dans Workbench). Rien n'est fusionné dans `main`.

## Fait
- 115 ensembles (`public/parcels/ww2-normandy-ensembles.json`) et 25 lots (`public/parcels/ww2-normandy.json`). Détail et substituts : `docs/parcelles-normandie-1944.md`.
- Le site pose les routes, fossés, mares et cratères des parcelles.
- Une parcelle s'adapte aux routes déjà tracées sur la carte : elle tourne, se courbe et laisse sa propre route de côté.
- Aperçu 3D d'une parcelle sans Workbench, avec toits à deux pentes.
- Routes envoyées à Workbench : plus de segments invalides (croix rouge).
- Aucun mur, poteau ou objet sur la route une fois ses virages arrondis ; `tests/parcelRoads.test.ts` contrôle toutes les parcelles.
- Jonctions de tranchées fermées (`src/modules/trenchNet.ts`), aussi pour celles que génère le site.
- Coordonnées entières lues comme 0 par Workbench : contourné dans `bridge/server.mjs` pour x et z.

## Suite, dans l'ordre
1. Regarder dans Workbench, par lots, les villages et fermes corrigés, puis les routes, le bocage, les positions et la côte.
2. En cours (25 décembre), parcelles sur un terrain en pente, monde `Worlds/WW2SlopeTest.ent` (hors dépôt). Maisons, murs et rue : bons en 3D. Tranchées : un bord flottait d'environ 1 m, l'inclinaison avant/arrière était envoyée à l'envers. Corrigé dans `slopeAlign.ts`, `water.ts` et le plugin, contrôlé par le calcul seulement. Reste à faire : renvoyer les parcelles, comparer les 26 vues, copier le plugin dans l'addon installé, puis PR vers `feat/real-place-fixes`.
3. Regarder « Village - crossroads 5 » en 3D sur un monde plus grand que 256 m.
4. Types encore absents : îlot de carrefour, berge avec roseaux, alignement d'arbres et de poteaux, broussailles de dune.
5. Reprendre la carte 16 x 16 km. Le relief est envoyé, les objets non. Exporter de nouveau les masques avant tout import.
6. Plus tard : rails, puis fusion dans `main` après accord.

## Règles
- Prefabs vanilla uniquement, prefabs enfants si besoin, jamais OO WW2 Props.
- Données réelles, pas d'érosion, pas de rampe en mer. LCVP et LCM3 doivent pouvoir accoster.
- Ne jamais enregistrer un monde vanilla.
- Les routes déjà tracées ne bougent pas : c'est la parcelle qui s'adapte.

## Commandes
- Régénérer, depuis `scripts/ww2parcels` : `python -E -B gen_json.py` puis `python -E -B gen_belleau.py`
- Vérifier, depuis la racine : `npx tsc --noEmit -p .`, `npx tsx tests/parcelRoads.test.ts`, `npx tsx tests/parcelDig.test.ts`
- Bridge : `MAPGEN_BRIDGE_PORT=5780 MAPGEN_WB_PORT=5777 node bridge/server.mjs`
- Monde de test (hors dépôt) : `Worlds/WW2ParcelTest.ent` de l'addon Mapgenerator
