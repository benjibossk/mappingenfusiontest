# Normandie 1944 : où on en est et suite (21 décembre 2026)

Zone : Utah Beach, Sainte-Mère-Église, Merderet, juin 1944. Branche : `feat/real-place-fixes`, non fusionnée dans `main`.

## Fait
- 99 ensembles (`public/parcels/ww2-normandy-ensembles.json`) et 25 lots (`public/parcels/ww2-normandy.json`). Détail et substituts : `docs/parcelles-normandie-1944.md`.
- 98 ensembles regardés en 3D dans Workbench, sur un monde de test plat de 256 m. Pas encore vu : « Village - crossroads 5 », trop large pour ce monde.
- Jonctions de tranchées fermées (`src/modules/trenchNet.ts`), aussi pour celles que génère le site.
- Coordonnées entières lues comme 0 par Workbench : contourné dans `bridge/server.mjs` pour x et z.

## Suite, dans l'ordre
1. Faire poser par le site les champs `roads`, `cuts` et `craters` des parcelles (routes, fossés, mares, cratères), ignorés pour l'instant.
2. Regarder « Village - crossroads 5 » en 3D sur un monde plus grand.
3. Ajouter des variantes là où le tableau des besoins n'est pas rempli.
4. Reprendre la génération de la carte 16 x 16 km (en pause) : relief, puis masques de surface, puis objets. Au dernier essai, certains masques manquaient à l'import.
5. Plus tard : rails, puis fusion dans `main` après accord.

## Problème connu
- `tests/ww2Coast.test.ts` échoue sur « hedgehogs on the foreshore ». Les tests n'ont pas été relancés sur ce lot ; seule la vérification TypeScript est passée.

## Règles
- Prefabs vanilla uniquement, prefabs enfants si besoin, jamais OO WW2 Props.
- Données réelles, pas d'érosion, pas de rampe en mer. LCVP et LCM3 doivent pouvoir accoster.
- Ne jamais enregistrer un monde vanilla.

## Commandes
- Régénérer, depuis `scripts/ww2parcels` : `python -E -B gen_json.py` puis `python -E -B gen_belleau.py`
- Vérifier, depuis la racine : `npx tsc --noEmit -p .`
- Bridge : `MAPGEN_BRIDGE_PORT=5780 MAPGEN_WB_PORT=5777 node bridge/server.mjs`
- Monde de test (hors dépôt) : `Worlds/WW2ParcelTest.ent` de l'addon Mapgenerator
