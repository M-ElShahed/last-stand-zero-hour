import * as THREE from 'three';
import type { CityId } from '../cities';
import { assembleRoadInto } from '../combatEnvironment';
import { modelStore } from '../modelLoader';
import { disposeTransientRoot } from './disposal';

/**
 * What stands behind the hero in the lobby: the street of the city they are about to fight for.
 *
 * It is the stage's own road, sky and light and not a set built to look like one, so choosing a stage
 * shows the place. A few things from a forward post - a truck, crates, sandbags - stand at the kerb.
 */

/** Slides the road so its first lit lamp stands beyond the hero: a pool of light under the camera burns the frame out. */
export const LOBBY_ROAD_Z = 6;

/** At z -5.5 a portrait phone sees a little over two metres each side; the truck's nose is inside that. */
export const LOBBY_PROPS = [
  { id: 'armoredPickup', x: 2.9, z: -7.4, turn: -0.5, scale: 1 },
  { id: 'crate', x: -1.95, z: -5.2, turn: 0.35, scale: 0.52 },
  { id: 'crate', x: -2.6, z: -6.3, turn: -0.2, scale: 0.7 },
  { id: 'barrel', x: -1.75, z: -7.2, turn: 0, scale: 0.9 },
] as const;

export class LobbyStreet {
  private city: CityId | null = null;
  private street: THREE.Group | null = null;
  private props: THREE.Group | null = null;

  constructor(private readonly parent: THREE.Group) {}

  /** Builds the street if it is not the one already standing. Free to call every frame. */
  public show(city: CityId): void {
    if (this.city !== city) {
      this.dropStreet();
      this.city = city;
      const street = new THREE.Group();
      const { segments } = assembleRoadInto(street, { actId: 1, cityId: city });
      // The road signs would stand behind the game's own title.
      for (const segment of segments) {
        const overhead = segment.getObjectByName('overhead');
        if (overhead) overhead.visible = false;
      }
      street.position.z = LOBBY_ROAD_Z;
      this.street = street;
      this.parent.add(street);
    }
    // The models arrive after the first lobby frame, so the post fills in once they are here.
    if (!this.props && LOBBY_PROPS.every((p) => modelStore.props[p.id])) {
      const props = new THREE.Group();
      for (const p of LOBBY_PROPS) {
        const prop = modelStore.cloneProp(p.id);
        if (!prop) continue;
        prop.position.set(p.x, 0, p.z);
        prop.rotation.y += p.turn;
        prop.scale.multiplyScalar(p.scale);
        prop.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true;
        });
        props.add(prop);
      }
      props.add(sandbags());
      this.props = props;
      this.parent.add(props);
    }
  }

  /** Gives the street's memory back while a run has its own. */
  public clear(): void {
    this.dropStreet();
    if (!this.props) return;
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    modelStore.collectProtectedPropAssets(geometries, materials);
    this.props.removeFromParent();
    disposeTransientRoot(this.props, [...geometries], [...materials]);
    this.props = null;
  }

  private dropStreet(): void {
    this.street?.removeFromParent();
    if (this.street) disposeTransientRoot(this.street);
    this.street = null;
    this.city = null;
  }
}

/** Three courses of filled bags, laid like bricks. One draw call. */
function sandbags(): THREE.InstancedMesh {
  const rows = [5, 4, 3];
  const count = rows.reduce((a, b) => a + b, 0);
  const bag = new THREE.SphereGeometry(0.5, 10, 7);
  bag.scale(0.62, 0.24, 0.36);
  const mesh = new THREE.InstancedMesh(bag, new THREE.MeshStandardMaterial({ color: 0x8c7d5e, roughness: 1 }), count);
  const at = new THREE.Object3D();
  let i = 0;
  rows.forEach((n, row) => {
    for (let k = 0; k < n; k++) {
      const wobble = Math.sin(i * 12.9) * 0.5;
      at.position.set((k - (n - 1) / 2) * 0.56, 0.11 + row * 0.19, wobble * 0.05);
      at.rotation.set(0, wobble * 0.16, wobble * 0.08);
      at.updateMatrix();
      mesh.setMatrixAt(i, at.matrix);
      mesh.setColorAt(i, new THREE.Color().setScalar(0.88 + wobble * 0.2));
      i++;
    }
  });
  mesh.scale.setScalar(0.72);
  mesh.position.set(1.95, 0, -4.6);
  mesh.rotation.y = -0.25;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
