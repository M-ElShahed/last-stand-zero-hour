# Asset compression: staged plan and measurements

`public/models` (46 MB) and `public/assets/3d` (part of the 18 MB) are the heaviest
thing the app ships. This note records what was measured, in which stage, so each
stage can be reviewed and reverted on its own.

Tool: `npx --yes @gltf-transform/cli@4.5.1`. Nothing is added to `package.json`;
the assets are committed, the commands are here.

## Why it is done in stages

Re-encoding a GLB can change how a model looks. Each stage below is therefore
separate, and every stage has to pass the same visual check before its output is
committed:

```bash
# same camera, same light, before and after
python3 <renderer> public/models/crownfall/Skeleton_Warrior.glb  before.png
python3 <renderer> /tmp/optimized/Skeleton_Warrior.glb           after.png
# then compare the two PNGs pixel by pixel (max channel delta, differing pixels)
```

## Stage 1 - lossless cleanup (no texture re-encode, no simplification)

```bash
npx --yes @gltf-transform/cli@4.5.1 optimize in.glb out.glb \
  --compress false --texture-compress false --simplify false \
  --join false --flatten false --resample false
```

`dedupe`, `prune`, `weld`, `sparse` only. Vertex positions, UVs, skin weights,
animations and textures are untouched.

Measured on `public/models/crownfall/Skeleton_Warrior.glb`:

| variant | size | change |
|---|---|---|
| original | 4.86 MB | - |
| stage 1, `--resample false` | 3.98 MB | -18% |
| stage 1 + `--resample true` | 3.73 MB | -23% |
| + `--compress quantize` | 3.62 MB | -26% |
| + `--compress meshopt` | 2.64 MB | -46% |

These rigs are animation-bound: the base colour texture is 17 KB, the rest is
keyframes. `--resample true` drops 141,280 keyframes to 101,175, so it belongs in
a stage of its own with an animated-pose comparison, not in stage 1.

Some files come out a few bytes larger (already minimal). Those keep their
original bytes; stage 1 only replaces a file when the output is smaller.

## Stage 2 - textures

`--texture-compress webp` (or `ktx2` for VRAM). WebP is already used by
`hero_elena_hd.glb`, and three.js loads `EXT_texture_webp` natively, so this needs
no loader change. Compare each texture before/after (PSNR and a side-by-side crop)
before committing.

## Stage 3 - animation and geometry

`--compress quantize` (`KHR_mesh_quantization`, supported natively by three.js)
then `--compress meshopt` or `--compress draco`. Meshopt and Draco both need a
decoder wired into the three `GLTFLoader` call sites
(`src/game/modelLoader.ts`, `src/games/crownfall/crownfallModels.ts`,
`src/shared/three/assetStore.ts`), so they land as a code change with the assets,
not before it.

## Known gap

24 models under `public/assets/3d/crownfall/kenney/castle-kit/` reference
`Textures/colormap.png`, which is not in the repository, so they load without
their texture today. They are skipped by the pipeline until that file is restored.
