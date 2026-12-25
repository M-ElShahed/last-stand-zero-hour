# Shared 3D Asset Library

This directory contains runtime-ready GLB assets grouped by game. All newly bundled Kenney assets below are CC0 1.0; the original license notices are kept in `licenses/`.

## Crownfall

New GLBs under `public/assets/3d/crownfall/kenney/`:
- Castle kit: bridges, doors, banners, gates, rocks, siege weapons (ballista, catapult, ram, siege tower, trebuchet), stone stairs, tower pieces, trees, and modular walls.
- Mini Dungeon: human and orc characters, chest, potion, shield, sword.
- Mini Forest: archer character and bow.

## Last Stand: Zero Hour

New GLBs under `public/assets/3d/last-stand/kenney/mini-forest/`:
- Fence, rocks, tent, trees, bridge, and plant props for outdoor/overgrown survival scenes.

The game's existing character assets remain in `public/models/` (including zombie, soldier, Sara, Tarek, Elena, and animation files). They are not duplicated here.

### Additional zombie character pack candidate

Quaternius Zombie Apocalypse Kit is a separate CC0 pack with 60 models, including 4 playable characters, 4 enemy types, 2 dogs, vehicles, environment props, and 20 animations per playable character. Official pack page: https://quaternius.com/packs/zombieapocalypsekit.html . The pack's public download is hosted externally (Google Drive); it is listed as a candidate, not represented as bundled files in this commit. Download/import it only from the creator's official page and preserve its license notice.

## Runtime use

These files are served by Vite from the `public/` directory. Load them by URL, for example:

```ts
const gltf = await new GLTFLoader().loadAsync(
  '/assets/3d/crownfall/kenney/castle-kit/siege-ballista.glb'
);
scene.add(gltf.scene);
```

GLBs are source assets, not all automatically spawned into gameplay. Select and instance them deliberately, reuse loaded scenes/geometries/materials, and dispose cloned resources correctly. Check authored scale/orientation before placement. Avoid loading the full library into a mobile scene at once.

## Sources

- Kenney Castle Kit: https://kenney.nl/assets/castle-kit (CC0 1.0)
- Kenney Mini Dungeon: https://kenney.nl/assets/mini-dungeon (CC0 1.0)
- Kenney Mini Forest: https://kenney.nl/assets/mini-forest (CC0 1.0)
- Asset archive mirror used for the GLB exports: https://github.com/GeorgeQLe/assets-3d-medieval
- Quaternius Zombie Apocalypse Kit: https://quaternius.com/packs/zombieapocalypsekit.html (CC0)

The Kenney license texts are preserved in `public/assets/3d/licenses/`.
