# Shared 3D Asset Library

This directory contains reusable 3D assets grouped by game. Newly bundled Kenney and Quaternius assets are CC0 1.0; license/source notes are preserved in `licenses/`.

## Crownfall
New GLBs under `public/assets/3d/crownfall/kenney/`:
- Castle Kit: bridges, doors, banners, gates, rocks, siege weapons, stairs, tower pieces, trees, and modular walls.
- Mini Dungeon: human/orc characters, chest, potion, shield, sword.
- Mini Forest: archer character and bow.

## Last Stand: Zero Hour
- Kenney Mini Forest: 8 GLB outdoor props under `last-stand/kenney/mini-forest/`.
- Quaternius Zombie Apocalypse Kit: 60 optimized binary GLB model files under `last-stand/quaternius-zombie-apocalypse/` (the creator advertises a 60-model pack; this mirror includes alternate/single-weapon exports as separate files).
  - Characters: four survivor variants, zombie types, and two dogs.
  - Environment: street tiles, barriers, traffic props, containers, debris, blood effects, loot props, and more.
  - Vehicles: pickup, sports car, and truck, each with armored variants.
  - Weapons/props: axe, knife, pistol, rifle, SMG, shotgun, spear, bats, and guitar.
- Existing game-specific models remain in `public/models/` and are not duplicated.

## Runtime use
All Kenney and Quaternius assets are packed as binary GLB 2.0 files (converted from embedded glTF, ~40% smaller and faster to parse). Load them using Three.js `GLTFLoader`, for example:

```ts
const gltf = await new GLTFLoader().loadAsync(
  '/assets/3d/last-stand/quaternius-zombie-apocalypse/characters/Zombie_Basic.glb'
);
scene.add(gltf.scene);
```

These files are a source library, not automatically spawned into gameplay. Select assets deliberately, validate scale/orientation and animation clips in the target scene, reuse loaded geometries/materials, and avoid loading the entire pack into a mobile scene at once.

## Sources and licenses
- Quaternius Zombie Apocalypse Kit: https://quaternius.com/packs/zombieapocalypsekit.html (creator page states CC0 and includes the official download).
- Public glTF archive mirror used for import: https://github.com/agentkaerf/FreeModels/tree/main/Zombie%20Apocalypse%20Kit%20-%20March%202024
- Kenney Castle Kit: https://kenney.nl/assets/castle-kit (CC0 1.0).
- Kenney Mini Dungeon: https://kenney.nl/assets/mini-dungeon (CC0 1.0).
- Kenney Mini Forest: https://kenney.nl/assets/mini-forest (CC0 1.0).
- Kenney license texts are preserved in `public/assets/3d/licenses/`.
- Quaternius license basis is documented in `public/assets/3d/licenses/QUATERNIUS-ZOMBIE-APOCALYPSE.txt`.
