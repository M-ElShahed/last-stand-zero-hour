# Stage 1 model compression: lossless cleanup

Stage 1 of the plan in `docs/asset-compression.md`: `dedupe`, `prune`, `weld` and `sparse` only.
No texture re-encode, no simplification, no keyframe resampling, no geometry quantization.

```bash
npx --yes @gltf-transform/cli@4.5.1 optimize in.glb out.glb \
  --compress false --texture-compress false --simplify false \
  --join false --flatten false --resample false
```

## What was kept and what was not

A file is only replaced when all three checks pass:

1. the output is smaller than the original;
2. triangle count and the set of vertex positions are unchanged;
3. a before/after render from the same camera differs by at most 1/255 per channel.

**27 files replaced: 42.59 MB to 33.75 MB, saving 8.85 MB (20.8%).**

## Per-model numbers

| file | before | after | saved | render max delta |
|---|---|---|---|---|
| `models/crownfall/Skeleton_Warrior.glb` | 4.64 MB | 3.56 MB | 1.08 MB | 0/255 |
| `models/crownfall/Skeleton_Rogue.glb` | 4.60 MB | 3.52 MB | 1.08 MB | 0/255 |
| `models/crownfall/Skeleton_Minion.glb` | 4.59 MB | 3.51 MB | 1.08 MB | 0/255 |
| `models/crownfall/Skeleton_Mage.glb` | 4.54 MB | 3.46 MB | 1.08 MB | 1/255 |
| `models/hero_elena_hd.glb` | 2.84 MB | 1.82 MB | 1.02 MB | 0/255 |
| `models/hero_sara.glb` | 2.71 MB | 1.85 MB | 0.86 MB | 0/255 |
| `models/soldier.glb` | 2.06 MB | 1.31 MB | 0.75 MB | 0/255 |
| `models/hero_tarek.glb` | 1.62 MB | 1.03 MB | 0.59 MB | 0/255 |
| `assets/3d/last-stand/quaternius-zombie-apocalypse/characters/Characters_Shaun.glb` | 1.76 MB | 1.61 MB | 0.15 MB | 1/255 |
| `assets/3d/last-stand/quaternius-zombie-apocalypse/characters/Characters_Sam.glb` | 1.69 MB | 1.54 MB | 0.15 MB | 0/255 |
| `assets/3d/last-stand/quaternius-zombie-apocalypse/characters/Characters_Matt.glb` | 1.62 MB | 1.47 MB | 0.15 MB | 1/255 |
| `assets/3d/last-stand/quaternius-zombie-apocalypse/characters/Characters_Lis.glb` | 1.68 MB | 1.53 MB | 0.15 MB | 0/255 |
| `models/zombie.glb` | 1.69 MB | 1.56 MB | 0.13 MB | 0/255 |
| `assets/3d/last-stand/quaternius-zombie-apocalypse/characters/Zombie_Basic.glb` | 0.84 MB | 0.72 MB | 0.12 MB | 0/255 |
| `assets/3d/last-stand/quaternius-zombie-apocalypse/characters/Characters_GermanShepherd.glb` | 0.74 MB | 0.61 MB | 0.12 MB | 0/255 |
| `assets/3d/last-stand/quaternius-zombie-apocalypse/characters/Zombie_Chubby.glb` | 0.82 MB | 0.70 MB | 0.11 MB | 0/255 |
| `assets/3d/last-stand/quaternius-zombie-apocalypse/characters/Characters_Pug.glb` | 0.54 MB | 0.44 MB | 0.10 MB | 0/255 |
| `assets/3d/last-stand/quaternius-zombie-apocalypse/characters/Zombie_Arm.glb` | 0.64 MB | 0.55 MB | 0.10 MB | 0/255 |
| `assets/3d/last-stand/quaternius-zombie-apocalypse/characters/Zombie_Ribcage.glb` | 0.27 MB | 0.26 MB | 0.01 MB | 0/255 |
| `assets/3d/last-stand/quaternius-zombie-apocalypse/vehicles/Vehicle_Pickup.glb` | 0.26 MB | 0.25 MB | 0.00 MB | 0/255 |
| `assets/3d/last-stand/quaternius-zombie-apocalypse/vehicles/Vehicle_Pickup_Armored.glb` | 0.57 MB | 0.57 MB | 0.00 MB | 0/255 |
| `assets/3d/last-stand/quaternius-zombie-apocalypse/vehicles/Vehicle_Truck.glb` | 0.31 MB | 0.31 MB | 0.00 MB | 0/255 |
| `assets/3d/last-stand/quaternius-zombie-apocalypse/vehicles/Vehicle_Truck_Armored.glb` | 0.72 MB | 0.71 MB | 0.00 MB | 0/255 |
| `assets/3d/last-stand/quaternius-zombie-apocalypse/environment/Chest_Special.glb` | 0.15 MB | 0.15 MB | 0.00 MB | 0/255 |
| `assets/3d/last-stand/quaternius-zombie-apocalypse/vehicles/Vehicle_Sports.glb` | 0.24 MB | 0.24 MB | 0.00 MB | 0/255 |
| `assets/3d/last-stand/quaternius-zombie-apocalypse/vehicles/Vehicle_Sports_Armored.glb` | 0.44 MB | 0.44 MB | 0.00 MB | 0/255 |
| `assets/3d/last-stand/quaternius-zombie-apocalypse/environment/StreetLights.glb` | 0.02 MB | 0.02 MB | 0.00 MB | 0/255 |

## Excluded on purpose

| file | before | after | reason |
|---|---|---|---|
| `models/crownfall/Barbarian.glb` | 3.45 MB | 2.66 MB | weld drops 274 degenerate faces; renders differ on 14 pixels (max 108/255) |
| `models/crownfall/Knight.glb` | 3.49 MB | 2.70 MB | weld drops 300 degenerate faces; renders differ on 13 pixels (max 153/255) |
| `models/crownfall/Mage.glb` | 3.42 MB | 2.65 MB | renders differ on 12 pixels (max 23/255) |
| `models/crownfall/Rogue_Hooded.glb` | 3.43 MB | 2.65 MB | weld drops 172 degenerate faces |
| `models/rpm_idle.glb` | 0.38 MB | 0.34 MB | animation-only file, no geometry to render and compare |
| `models/rpm_run.glb` | 0.05 MB | 0.04 MB | animation-only file, no geometry to render and compare |
| `models/sara_anims.glb` | 0.37 MB | 0.36 MB | animation-only file, no geometry to render and compare |

The four Crownfall rigs are the only place where `weld` changed the triangle count: it merges coincident vertices and drops the faces that collapse. That is invisible in principle, but it is a geometry change, so it belongs in its own change with an animated comparison, not here.

## Before and after

`models/hero_elena_hd.glb`

![before](asset-comparison/hero-elena-hd-before.png) ![after](asset-comparison/hero-elena-hd-after.png)

`models/zombie.glb`

![before](asset-comparison/zombie-before.png) ![after](asset-comparison/zombie-after.png)

`assets/3d/last-stand/quaternius-zombie-apocalypse/characters/Characters_Matt.glb`

![before](asset-comparison/characters-matt-before.png) ![after](asset-comparison/characters-matt-after.png)

`assets/3d/last-stand/quaternius-zombie-apocalypse/vehicles/Vehicle_Pickup_Armored.glb`

![before](asset-comparison/vehicle-pickup-armored-before.png) ![after](asset-comparison/vehicle-pickup-armored-after.png)

Rendered with a small software renderer: same camera, same light, bind pose, no textures re-encoded, so any difference would come from the file itself.

## Not touched

40 Kenney kit models were skipped: their GLBs point at `Textures/colormap.png` (or a sibling `Textures` folder) that is not in the repository, so the tool cannot resolve them. They already load without that texture today.
