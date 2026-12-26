import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Combatant } from './math';

export interface SceneCallbacks { onGate: (side: number) => void; onFinish: () => void; onEnemy: () => void; onHazard: () => void; }
export class HeroTowerScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(48, 1, 0.1, 120);
  private hero = new THREE.Group();
  private gates: THREE.Group[] = [];
  private raf = 0;
  private clock = new THREE.Clock();
  private pointerDown = false;
  private pointerX = 0;
  private heroX = -1.35;
  private distance = 0;
  private done = false;
  private callbacks: SceneCallbacks;
  private resizeObserver: ResizeObserver;
  private loaded: THREE.Object3D[] = [];
  private heroModel: THREE.Object3D | null = null;
  private resolvedPairs = new Set<number>();
  private paused = false;
  private enemy = new THREE.Group();
  private enemyModel: THREE.Object3D | null = null;
  private squad: THREE.Group[] = [];
  private hazards: Array<{ z: number; lane: number; triggered: boolean }> = [];
  private finishTriggered = false;
  private finishDelay = 0;
  private warningRing: THREE.Mesh | null = null;
  constructor(private host: HTMLElement, private themeColor: number, callbacks: SceneCallbacks, private enemyKind: Combatant['kind'], private boss: boolean) {
    this.callbacks = callbacks;
    this.scene.background = new THREE.Color(0x09172b);
    this.scene.fog = new THREE.Fog(0x09172b, 18, 68);
    this.camera.position.set(0, 6.8, 11.5);
    this.camera.lookAt(0, 1, -3);
    const mobile = window.innerWidth < 760;
    this.renderer = new THREE.WebGLRenderer({ antialias: !mobile, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.1 : 1.5));
    this.renderer.shadowMap.enabled = !mobile;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    host.appendChild(this.renderer.domElement);
    this.scene.add(new THREE.HemisphereLight(0xbfe8ff, 0x26351d, 2.1));
    const sun = new THREE.DirectionalLight(0xffe6b0, 3.2); sun.position.set(-5, 12, 7); sun.castShadow = true; this.scene.add(sun);
    this.buildWorld(); this.buildHero(); this.buildGates(); this.buildHazards(); this.buildEnemy();
    this.resizeObserver = new ResizeObserver(() => this.resize()); this.resizeObserver.observe(host); this.resize();
    window.addEventListener('keydown', this.onKeyDown);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.addEventListener('pointermove', this.onPointerMove);
    this.renderer.domElement.addEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.addEventListener('pointercancel', this.onPointerUp);
    this.tryLoadSharedModels();
    this.tryLoadEnemyModel();
    this.animate();
  }
  private mat(color: number, roughness = 0.8, metalness = 0) { return new THREE.MeshStandardMaterial({ color, roughness, metalness }); }
  private buildWorld() {
    const isFrost = this.themeColor === 0x67e8f9;
    const isEmber = this.themeColor === 0xfb923c;
    const isStorm = this.themeColor === 0xa78bfa;
    const isDragon = this.themeColor === 0xf87171;
    const groundColor = isFrost ? 0x536d82 : isEmber ? 0x49372f : isStorm ? 0x3d4058 : isDragon ? 0x49323a : 0x455b50;
    const pathColor = isFrost ? 0x9bbacb : isEmber ? 0x8c5b3f : isStorm ? 0x777a98 : isDragon ? 0x8a5b61 : 0x9a8060;
    const floor = new THREE.Mesh(new THREE.BoxGeometry(9, 0.5, 190), this.mat(groundColor)); floor.position.set(0, -0.35, -82); floor.receiveShadow = true; this.scene.add(floor);
    const path = new THREE.Mesh(new THREE.BoxGeometry(5.3, 0.12, 190), this.mat(pathColor)); path.position.set(0, -0.03, -82); this.scene.add(path);
    const pillarCount = 74;
    const pillarGeometry = new THREE.BoxGeometry(0.72, 3.7, 0.72);
    const pillarInstances = new THREE.InstancedMesh(pillarGeometry, this.mat(0x94a3b8), pillarCount);
    const capInstances = new THREE.InstancedMesh(new THREE.ConeGeometry(0.62, 0.85, 4), this.mat(this.themeColor), pillarCount);
    const dummy = new THREE.Object3D();
    let instance = 0;
    for (const x of [-3.35, 3.35]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.8, 190), this.mat(0x64748b)); wall.position.set(x, 1.1, -82); wall.castShadow = true; this.scene.add(wall);
      for (let z = 4; z > -180; z -= 5) {
        dummy.position.set(x, 1.35, z); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); pillarInstances.setMatrixAt(instance, dummy.matrix);
        dummy.position.set(x, 3.6, z); dummy.rotation.set(0, Math.PI / 4, 0); dummy.updateMatrix(); capInstances.setMatrixAt(instance, dummy.matrix);
        instance++;
      }
    }
    pillarInstances.count = instance; capInstances.count = instance;
    pillarInstances.castShadow = true; pillarInstances.receiveShadow = true; capInstances.castShadow = true;
    pillarInstances.instanceMatrix.needsUpdate = true; capInstances.instanceMatrix.needsUpdate = true;
    this.scene.add(pillarInstances, capInstances);
    const arch = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.5, 0.8), this.mat(this.themeColor, 0.45, 0.15)); arch.position.set(0, 4.1, -8); this.scene.add(arch);
    const torchGeometry = new THREE.ConeGeometry(0.16, 0.6, 6);
    const torchInstances = new THREE.InstancedMesh(torchGeometry, this.mat(isFrost ? 0x67e8f9 : isEmber ? 0xff7b32 : 0xffb454, 0.4, 0.2), 58);
    for (let i = 0; i < 58; i++) {
      dummy.position.set(i % 2 ? 3.1 : -3.1, 1.8, -i * 3); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); torchInstances.setMatrixAt(i, dummy.matrix);
    }
    torchInstances.instanceMatrix.needsUpdate = true; this.scene.add(torchInstances);
    this.buildThemeDressing(isFrost, isEmber, isStorm, isDragon);
  }
  private buildThemeDressing(isFrost: boolean, isEmber: boolean, isStorm: boolean, isDragon: boolean) {
    for (let i = 0; i < 16; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * 2.72;
      const z = -7 - Math.floor(i / 2) * 19;
      const group = new THREE.Group(); group.position.set(x, 0, z);
      if (isFrost) {
        const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.8 + (i % 3) * 0.16, 0), this.mat(0x9be7ff, 0.22, 0.25));
        crystal.scale.y = 1.8; crystal.position.y = 1.1; crystal.castShadow = true; group.add(crystal);
        const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.35, 0), this.mat(0xe0f2fe, 0.18, 0.3)); shard.position.set(side * 0.45, 0.55, 0.35); group.add(shard);
      } else if (isEmber) {
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.48, 1.2, 8), this.mat(0x713f32)); base.position.y = 0.6; base.castShadow = true; group.add(base);
        const flame = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1.15, 7), new THREE.MeshStandardMaterial({ color: 0xff8a32, emissive: 0xff4d0a, emissiveIntensity: 1.4 })); flame.position.y = 1.75; group.add(flame);
      } else if (isStorm) {
        const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.42, 2.5, 6), this.mat(0x5b4b8c, 0.3, 0.6)); pylon.position.y = 1.25; pylon.castShadow = true; group.add(pylon);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.08, 6, 16), new THREE.MeshStandardMaterial({ color: 0xc4b5fd, emissive: 0x8b5cf6, emissiveIntensity: 0.8 })); ring.position.y = 2; ring.rotation.x = Math.PI / 2; group.add(ring);
      } else if (isDragon) {
        const skull = new THREE.Mesh(new THREE.DodecahedronGeometry(0.7, 0), this.mat(0x4b3038)); skull.position.y = 1.05; skull.castShadow = true; group.add(skull);
        for (const hornSide of [-1, 1]) { const horn = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.05, 6), this.mat(0xd6a36b)); horn.position.set(hornSide * 0.42, 1.75, -0.05); horn.rotation.z = hornSide * -0.5; group.add(horn); }
      } else {
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 1.4, 6), this.mat(0x79543a)); trunk.position.y = 0.7; group.add(trunk);
        const leaves = new THREE.Mesh(new THREE.ConeGeometry(0.9, 2.1, 7), this.mat(0x228b53)); leaves.position.y = 2.1; leaves.castShadow = true; group.add(leaves);
        const canopy = new THREE.Mesh(new THREE.ConeGeometry(0.64, 1.5, 7), this.mat(0x3ba66b)); canopy.position.y = 2.9; group.add(canopy);
      }
      this.scene.add(group);
    }
  }
  private buildHero() {
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.38, 0.75, 5, 10), this.mat(0x2563eb)); body.position.y = 1.05; body.castShadow = true; this.hero.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.31, 16, 12), this.mat(0xffd7a8)); head.position.y = 1.8; head.castShadow = true; this.hero.add(head);
    const crown = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.42, 5), this.mat(0xfbbf24, 0.35, 0.5)); crown.position.y = 2.14; crown.rotation.y = 0.3; this.hero.add(crown);
    const sword = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.9, 0.16), this.mat(0xe2e8f0, 0.25, 0.8)); sword.position.set(0.48, 1.12, -0.05); sword.rotation.z = -0.25; this.hero.add(sword);
    this.hero.position.set(0, 0, 3); this.scene.add(this.hero);
    for (let i = 0; i < 12; i++) {
      const ally = new THREE.Group();
      const allyBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.38, 4, 7), this.mat(i % 3 === 0 ? 0x0f766e : 0x1d4ed8)); allyBody.position.y = 0.48; allyBody.castShadow = true; ally.add(allyBody);
      const allyHead = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 7), this.mat(0xffd7a8)); allyHead.position.y = 0.88; ally.add(allyHead);
      ally.position.set(((i % 4) - 1.5) * 0.48, 0, 3.65 + Math.floor(i / 4) * 0.58); this.scene.add(ally); this.squad.push(ally);
    }
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.72, 24), new THREE.MeshBasicMaterial({ color: 0x020617, transparent: true, opacity: 0.4 })); shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.02; this.hero.add(shadow);
  }
  private makeGate(x: number, z: number, label: string, color: number, side: number) {
    const group = new THREE.Group(); group.position.set(x, 0, z);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.15, 3.5, 0.32), this.mat(color, 0.28, 0.35)); frame.position.y = 1.75; frame.castShadow = true; group.add(frame);
    const inner = new THREE.Mesh(new THREE.BoxGeometry(1.75, 3.05, 0.12), new THREE.MeshStandardMaterial({ color: 0x0b1728, emissive: color, emissiveIntensity: 0.42, transparent: true, opacity: 0.88 })); inner.position.set(0, 1.75, -0.2); group.add(inner);
    const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 256;
    const ctx = canvas.getContext('2d')!; ctx.fillStyle = '#071426'; ctx.fillRect(0, 0, 512, 256); ctx.fillStyle = '#ffffff'; ctx.font = 'bold 110px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, 256, 130);
    const texture = new THREE.CanvasTexture(canvas); const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.8), new THREE.MeshBasicMaterial({ map: texture, transparent: true })); sign.position.set(0, 2.1, -0.29); group.add(sign);
    group.userData.side = side; group.userData.pair = Math.round((-z - 7) / 13); group.userData.sign = sign; this.scene.add(group); this.gates.push(group);
  }
  private buildGates() {
    for (let i = 0; i < 10; i++) {
      const z = -7 - i * 13;
      this.makeGate(-1.35, z, '+', i % 2 ? 0x0891b2 : 0x16a34a, 0);
      this.makeGate(1.35, z, '×', i % 2 ? 0xea580c : 0x7c3aed, 1);
    }
  }
  private buildHazards() {
    const zones = [-50, -86, -112];
    zones.forEach((z, index) => {
      const lane = index % 2;
      const x = lane === 0 ? -1.35 : 1.35;
      const group = new THREE.Group(); group.position.set(x, 0, z);
      const plate = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.06, 1.55), new THREE.MeshStandardMaterial({ color: 0x7f1d1d, emissive: 0xdc2626, emissiveIntensity: 0.65, transparent: true, opacity: 0.8 }));
      plate.position.y = 0.08; group.add(plate);
      for (let spike = 0; spike < 4; spike++) {
        const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.62, 5), this.mat(0xfca5a5, 0.35, 0.2));
        tooth.position.set(-0.62 + spike * 0.41, 0.38, 0); tooth.castShadow = true; group.add(tooth);
      }
      this.scene.add(group); this.hazards.push({ z, lane, triggered: false });
    });
  }
  private buildEnemy() {
    const palette: Record<Combatant['kind'], number> = {
      goblin: 0x238b45, orc: 0x7f1d1d, archer: 0x92400e,
      shield: 0x475569, splitter: 0x6d28d9, guardian: 0x991b1b,
    };
    const scale = this.boss ? 1.35 : this.enemyKind === 'goblin' ? 0.72 : this.enemyKind === 'archer' ? 0.82 : 1;
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.58 * scale, 0.95 * scale, 5, 10), this.mat(palette[this.enemyKind]));
    body.position.y = 0.9 * scale; body.castShadow = true; this.enemy.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.43 * scale, 16, 12), this.mat(this.enemyKind === 'goblin' ? 0x4ade80 : palette[this.enemyKind]));
    head.position.y = 1.72 * scale; head.castShadow = true; this.enemy.add(head);
    if (this.enemyKind === 'guardian' || this.enemyKind === 'orc' || this.enemyKind === 'goblin') {
      for (const side of [-1, 1]) { const horn = new THREE.Mesh(new THREE.ConeGeometry(0.15 * scale, 0.72 * scale, 7), this.mat(0xfde68a)); horn.position.set(side * 0.34 * scale, 2.15 * scale, 0); horn.rotation.z = side * -0.45; this.enemy.add(horn); }
    }
    if (this.enemyKind === 'shield' || this.enemyKind === 'guardian') {
      const shield = new THREE.Mesh(new THREE.CircleGeometry(0.55 * scale, 8), this.mat(0xcbd5e1, 0.25, 0.55));
      shield.position.set(0.58 * scale, 1.18 * scale, 0.38); shield.rotation.y = -0.25; this.enemy.add(shield);
    }
    if (this.enemyKind === 'archer') {
      const bow = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.045, 6, 16, Math.PI), this.mat(0xfbbf24, 0.4, 0.25));
      bow.position.set(0.58, 1.35, 0.22); bow.rotation.z = -Math.PI / 2; this.enemy.add(bow);
    }
    if (this.enemyKind === 'splitter') {
      const clone = new THREE.Group(); const miniBody = body.clone(); const miniHead = head.clone();
      miniBody.position.y = 0.5; miniHead.position.y = 0.95; clone.add(miniBody, miniHead); clone.scale.setScalar(0.55); clone.position.set(0.95, 0, 0.2); this.enemy.add(clone);
    }
    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.75 * scale, 0.22 * scale, 0.12), this.mat(this.themeColor, 0.35, 0.35));
    chest.position.set(0, 1.25 * scale, 0.52); this.enemy.add(chest);
    this.enemy.position.set(0, 0, -145); this.scene.add(this.enemy);
    this.warningRing = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.08, 8, 32), new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 1.2, transparent: true, opacity: 0.9 }));
    this.warningRing.rotation.x = -Math.PI / 2; this.warningRing.position.set(0, 0.08, -143.2); this.warningRing.visible = false; this.scene.add(this.warningRing);
    const chestGroup = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.58, 0.62), this.mat(0x92400e, 0.35, 0.45)); box.position.y = 0.35; chestGroup.add(box);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.18, 0.68), this.mat(0xfbbf24, 0.3, 0.6)); lid.position.y = 0.72; chestGroup.add(lid);
    chestGroup.position.set(0, 0, -151); this.scene.add(chestGroup);
  }
  public setPaused(value: boolean) { this.paused = value; }
  public setLane(side: number) { this.heroX = side === 0 ? -1.35 : 1.35; }
  public setPower(value: number) { const count = Math.min(this.squad.length, Math.max(1, Math.floor(Math.log2(Math.max(1, value))) + 1)); this.squad.forEach((ally, index) => { ally.visible = index < count; }); }
  public updateGateLabels(labels: [string, string]) {
    for (const gate of this.gates) {
      const sign = gate.userData.sign as THREE.Mesh | undefined;
      if (!sign) continue;
      const old = sign.material as THREE.MeshBasicMaterial;
      const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 256;
      const ctx = canvas.getContext('2d'); if (!ctx) continue;
      ctx.fillStyle = '#071426'; ctx.fillRect(0, 0, 512, 256); ctx.fillStyle = '#ffffff'; ctx.font = 'bold 110px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(labels[Number(gate.userData.side)] || '?', 256, 130);
      const texture = new THREE.CanvasTexture(canvas); old.map?.dispose(); old.map = texture; old.needsUpdate = true;
    }
  }
  private tryLoadSharedModels() {
    const loader = new GLTFLoader();
    const attachHero = (gltf: { scene: THREE.Group }) => {
      if (this.done) return;
      const model = gltf.scene; model.scale.setScalar(0.85); model.position.set(0, 0, 3);
      model.traverse(o => { if ((o as THREE.Mesh).isMesh) { (o as THREE.Mesh).castShadow = true; } });
      this.hero.visible = false; this.heroModel = model; this.scene.add(model); this.loaded.push(model);
    };
    loader.load(
      '/assets/3d/crownfall/kenney/mini-dungeon/character-human.glb',
      attachHero,
      undefined,
      () => loader.load('/models/soldier.glb', attachHero, undefined, () => { /* Procedural hero remains visible. */ })
    );
  }
  private tryLoadEnemyModel() {
    const loader = new GLTFLoader();
    const asset = this.enemyKind === 'archer'
      ? '/assets/3d/crownfall/kenney/mini-forest/character-archer.glb'
      : '/assets/3d/crownfall/kenney/mini-dungeon/character-orc.glb';
    loader.load(asset, gltf => {
      if (this.done) return;
      const model = gltf.scene; model.scale.setScalar(this.boss ? 1.45 : this.enemyKind === 'goblin' ? 0.72 : 0.95);
      model.position.set(0, 0, -145);
      model.traverse(object => { if ((object as THREE.Mesh).isMesh) (object as THREE.Mesh).castShadow = true; });
      this.enemy.visible = false; this.enemyModel = model; this.scene.add(model);
    }, undefined, () => { /* Keep the procedural monster if shared GLBs are unavailable. */ });
  }
  private onKeyDown = (event: KeyboardEvent) => { if (event.key === 'ArrowLeft' || event.key.toLowerCase() === 'a') this.heroX = THREE.MathUtils.clamp(this.heroX - 0.7, -2.1, 2.1); if (event.key === 'ArrowRight' || event.key.toLowerCase() === 'd') this.heroX = THREE.MathUtils.clamp(this.heroX + 0.7, -2.1, 2.1); };
  private onPointerDown = (event: PointerEvent) => { this.pointerDown = true; this.pointerX = event.clientX; this.renderer.domElement.setPointerCapture(event.pointerId); };
  private onPointerMove = (event: PointerEvent) => { if (!this.pointerDown) return; const dx = event.clientX - this.pointerX; this.pointerX = event.clientX; this.heroX = THREE.MathUtils.clamp(this.heroX + dx / Math.max(120, this.host.clientWidth) * 7, -2.1, 2.1); };
  private onPointerUp = () => { this.pointerDown = false; };
  private resize() { const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight); this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
  private animate = () => {
    if (this.done) return; this.raf = requestAnimationFrame(this.animate); const dt = Math.min(this.clock.getDelta(), 0.04);
    if (this.paused) return;
    if (!this.finishTriggered) this.distance += dt * 0.95;
    else this.finishDelay += dt;
    this.hero.position.x = THREE.MathUtils.damp(this.hero.position.x, this.heroX, 8, dt); this.hero.position.y = Math.sin(this.clock.elapsedTime * 5) * 0.035; this.hero.position.z = 3 - this.distance;
    this.squad.forEach((ally, index) => { ally.position.x = this.hero.position.x + ((index % 4) - 1.5) * 0.48; ally.position.z = 3.65 + Math.floor(index / 4) * 0.58 - this.distance; ally.position.y = Math.sin(this.clock.elapsedTime * 5 + index * 0.35) * 0.025; });
    this.hero.rotation.z = THREE.MathUtils.damp(this.hero.rotation.z, -this.heroX * 0.08, 5, dt);
    if (this.heroModel) { this.heroModel.position.x = this.hero.position.x; this.heroModel.position.z = this.hero.position.z; this.heroModel.rotation.z = this.hero.rotation.z; }
    for (const gate of this.gates) { const z = gate.position.z + this.distance; if (z > 4) { const pair = Number(gate.userData.pair); if (!this.resolvedPairs.has(pair)) { this.resolvedPairs.add(pair); this.callbacks.onGate(this.heroX < 0 ? 0 : 1); } gate.position.z = 1000; } }
    for (const hazard of this.hazards) { if (!hazard.triggered && hazard.z + this.distance > 3) { hazard.triggered = true; if ((this.heroX < 0 ? 0 : 1) === hazard.lane) this.callbacks.onHazard(); } }
    this.enemy.position.y = Math.sin(this.clock.elapsedTime * 2.2) * 0.04; this.enemy.rotation.y = Math.sin(this.clock.elapsedTime * 1.3) * 0.08;
    if (this.enemyModel) { this.enemyModel.position.y = Math.sin(this.clock.elapsedTime * 2.2) * 0.04; this.enemyModel.rotation.y = Math.sin(this.clock.elapsedTime * 1.3) * 0.08; }
    if (!this.finishTriggered && this.distance > 147) { this.finishTriggered = true; if (this.warningRing) this.warningRing.visible = true; this.callbacks.onEnemy(); }
    if (this.warningRing?.visible) { const pulse = 1 + Math.sin(this.finishDelay * 12) * 0.12; this.warningRing.scale.setScalar(pulse); }
    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.heroX * 0.18, 2, dt); this.camera.position.z = 11.5 - this.distance; this.camera.lookAt(this.hero.position.x * 0.25, 1.1, -3 - this.distance);
    this.renderer.render(this.scene, this.camera);
    if (this.finishTriggered && this.finishDelay > 1.25) { this.done = true; this.callbacks.onFinish(); }
  };
  destroy() {
    this.done = true; cancelAnimationFrame(this.raf); this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.onKeyDown);
    const canvas = this.renderer.domElement; canvas.removeEventListener('pointerdown', this.onPointerDown); canvas.removeEventListener('pointermove', this.onPointerMove); canvas.removeEventListener('pointerup', this.onPointerUp); canvas.removeEventListener('pointercancel', this.onPointerUp);
    this.scene.traverse(o => { const mesh = o as THREE.Mesh; if (mesh.geometry) mesh.geometry.dispose(); if (mesh.material) (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach(material => { Object.values(material).forEach(value => { if (value instanceof THREE.Texture) value.dispose(); }); material.dispose(); }); });
    this.renderer.dispose(); this.host.removeChild(canvas);
  }
}
