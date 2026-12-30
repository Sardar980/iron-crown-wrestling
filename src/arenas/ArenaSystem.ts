import * as THREE from 'three';
import type { ArenaConfig, GraphicsQuality, WeaponEntity } from '../types/game';

export const RING_HALF = 3.35;
export const RING_DECK_Y = 1.05;
export const ARENA_FLOOR_LIMIT = 8.4;

interface ArenaParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  color: THREE.Color;
  gravity: number;
}

export class ArenaSystem {
  public group = new THREE.Group();
  public weaponsGroup = new THREE.Group();
  public ringRopes: THREE.Mesh[] = [];
  public cageGroup: THREE.Group | null = null;
  public suspendedBeltGroup: THREE.Group | null = null;
  public announceTableGroup: THREE.Group | null = null;
  public announceTableBroken = false;
  public weaponMeshes = new Map<string, THREE.Group>();
  public isMegaStadium = false;

  private titantronCanvas: HTMLCanvasElement;
  private titantronCtx: CanvasRenderingContext2D;
  private titantronTex: THREE.CanvasTexture;
  private titantronTitle = 'IRON CROWN';
  private titantronSubtitle = 'WRESTLING REVOLUTION';
  private titantronColors: [string, string] = ['#d4af37', '#b91c1c'];

  private crowdInstanced: THREE.InstancedMesh | null = null;
  private crowdBaseMatrices: Array<{ x: number; y: number; z: number; ry: number; phase: number }> = [];
  private crowdDummy = new THREE.Object3D();
  private crowdExcitement = 0.25;

  private spotLights: THREE.SpotLight[] = [];
  private spotCones: THREE.Mesh[] = [];
  private sweepBeams: THREE.Mesh[] = [];
  private keyLight: THREE.DirectionalLight | null = null;
  private particles: ArenaParticle[] = [];
  private particlePoints: THREE.Points | null = null;
  private particlePositions: Float32Array;
  private particleColors: Float32Array;
  private ropeFlex = 0;
  private titantronTimer = 0;

  constructor() {
    this.group.name = 'ArenaRoot';
    this.weaponsGroup.name = 'WeaponsRoot';
    this.group.add(this.weaponsGroup);

    this.titantronCanvas = document.createElement('canvas');
    this.titantronCanvas.width = 1024;
    this.titantronCanvas.height = 512;
    this.titantronCtx = this.titantronCanvas.getContext('2d')!;
    this.titantronTex = new THREE.CanvasTexture(this.titantronCanvas);
    this.titantronTex.colorSpace = THREE.SRGBColorSpace;

    const maxP = 720;
    this.particlePositions = new Float32Array(maxP * 3);
    this.particleColors = new Float32Array(maxP * 3);
  }

  public build(
    arena: ArenaConfig,
    quality: GraphicsQuality,
    options?: { cageOverride?: 'none' | 'steel_cage' | 'hell_cell'; showSuspendedBelt?: boolean }
  ): void {
    this.clear();
    this.announceTableBroken = false;
    this.isMegaStadium = arena.venueStyle === 'mega_stadium';
    this.titantronColors = [arena.primaryColor, arena.accentColor];
    this.titantronTitle = arena.showBrand || 'IRON CROWN';
    this.titantronSubtitle = arena.name.toUpperCase();

    const texLoader = new THREE.TextureLoader();
    const canvasTex = texLoader.load('./assets/textures/ring_canvas.jpg');
    canvasTex.colorSpace = THREE.SRGBColorSpace;
    const apronTex = texLoader.load('./assets/textures/ring_apron.jpg');
    apronTex.colorSpace = THREE.SRGBColorSpace;
    const matTex = texLoader.load('./assets/textures/ringside_mat.jpg');
    matTex.colorSpace = THREE.SRGBColorSpace;
    matTex.wrapS = matTex.wrapT = THREE.RepeatWrapping;
    matTex.repeat.set(8, 8);

    // 1. Lighting Rig
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x111827, arena.ambientIntensity);
    this.group.add(hemi);

    const key = new THREE.DirectionalLight(new THREE.Color(arena.spotlightColor), 2.15);
    key.position.set(5, 16, 7);
    key.castShadow = quality !== 'low';
    const smSize = quality === 'ultra' ? 2048 : quality === 'high' ? 1024 : 512;
    key.shadow.mapSize.set(smSize, smSize);
    key.shadow.camera.near = 2;
    key.shadow.camera.far = 36;
    const d = 11;
    key.shadow.camera.left = -d;
    key.shadow.camera.right = d;
    key.shadow.camera.top = d;
    key.shadow.camera.bottom = -d;
    key.shadow.bias = -0.0005;
    this.group.add(key);
    this.keyLight = key;

    const rim = new THREE.DirectionalLight(new THREE.Color(arena.primaryColor), 1.1);
    rim.position.set(-7, 10, -10);
    this.group.add(rim);

    const frontFill = new THREE.DirectionalLight(0xfff8eb, 1.12);
    frontFill.position.set(1.5, 6.5, 11.5);
    this.group.add(frontFill);

    const stageSpot = new THREE.SpotLight(0xfff7e6, 38, 28, Math.PI / 4, 0.45, 1.0);
    stageSpot.position.set(0, 8.8, -13.5);
    stageSpot.target.position.set(0, 1.5, -19.2);
    this.group.add(stageSpot, stageSpot.target);

    // 4 Corner overhead spotlights + volumetric cones
    const spotPositions: Array<[number, number, number]> = [
      [-6.5, 13.5, -6.5],
      [6.5, 13.5, -6.5],
      [-6.5, 13.5, 6.5],
      [6.5, 13.5, 6.5],
    ];
    const coneGeo = new THREE.ConeGeometry(4.2, 14, 20, 1, true);
    spotPositions.forEach(([sx, sy, sz], idx) => {
      const col = idx % 2 === 0 ? arena.primaryColor : arena.accentColor;
      const sl = new THREE.SpotLight(new THREE.Color(col), 25, 36, Math.PI / 5, 0.55, 1.2);
      sl.position.set(sx, sy, sz);
      sl.target.position.set(0, RING_DECK_Y, 0);
      this.group.add(sl, sl.target);
      this.spotLights.push(sl);

      if (quality !== 'low') {
        const coneMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(col),
          transparent: true,
          opacity: 0.045,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const cone = new THREE.Mesh(coneGeo, coneMat);
        cone.position.set(sx * 0.52, sy * 0.52, sz * 0.52);
        cone.lookAt(0, RING_DECK_Y, 0);
        cone.rotateX(Math.PI / 2);
        this.group.add(cone);
        this.spotCones.push(cone);
      }
    });

    // 2. Arena Floor
    const floorSize = this.isMegaStadium ? 92 : 58;
    const floorMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(floorSize, floorSize),
      new THREE.MeshStandardMaterial({ map: matTex, roughness: 0.82, metalness: 0.08 })
    );
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    this.group.add(floorMesh);

    // 3. Wrestling Ring Platform + Canvas + Apron + Posts + Ropes
    const ringSize = RING_HALF * 2 + 0.7;
    const apronMat = new THREE.MeshStandardMaterial({ map: apronTex, roughness: 0.55, metalness: 0.15 });
    const canvasMat = new THREE.MeshStandardMaterial({ map: canvasTex, roughness: 0.72, metalness: 0.04 });
    const ringBase = new THREE.Mesh(
      new THREE.BoxGeometry(ringSize, RING_DECK_Y, ringSize),
      [apronMat, apronMat, canvasMat, apronMat, apronMat, apronMat]
    );
    ringBase.position.y = RING_DECK_Y * 0.5;
    ringBase.receiveShadow = true;
    ringBase.castShadow = true;
    this.group.add(ringBase);

    const postMat = new THREE.MeshStandardMaterial({ color: 0x262b36, roughness: 0.28, metalness: 0.86 });
    const padMatGold = new THREE.MeshStandardMaterial({ color: new THREE.Color(arena.primaryColor), roughness: 0.45, metalness: 0.25 });
    const padMatAcc = new THREE.MeshStandardMaterial({ color: new THREE.Color(arena.accentColor), roughness: 0.45, metalness: 0.2 });

    const postOffset = RING_HALF + 0.18;
    const corners: Array<[number, number]> = [
      [-postOffset, -postOffset],
      [postOffset, -postOffset],
      [postOffset, postOffset],
      [-postOffset, postOffset],
    ];
    corners.forEach(([cx, cz], idx) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 2.55, 16), postMat);
      post.position.set(cx, 1.275, cz);
      post.castShadow = true;
      this.group.add(post);

      for (const h of [0.46, 0.92, 1.38]) {
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.34, 12), idx % 2 === 0 ? padMatGold : padMatAcc);
        const inwardX = cx > 0 ? -0.18 : 0.18;
        const inwardZ = cz > 0 ? -0.18 : 0.18;
        pad.position.set(cx + inwardX, RING_DECK_Y + h, cz + inwardZ);
        pad.rotation.z = Math.PI / 2;
        pad.rotation.y = Math.atan2(inwardX, inwardZ);
        this.group.add(pad);
      }
    });

    const ropeColors = [arena.accentColor, '#f8fafc', arena.primaryColor];
    const ropeHeights = [0.46, 0.92, 1.38];
    const ropeSpan = RING_HALF * 2;
    this.ringRopes = [];
    ropeHeights.forEach((rh, ti) => {
      const rMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(ropeColors[ti]), roughness: 0.52, metalness: 0.08 });
      const sides: Array<{ x: number; z: number; rotY: number }> = [
        { x: 0, z: -RING_HALF, rotY: 0 },
        { x: 0, z: RING_HALF, rotY: 0 },
        { x: -RING_HALF, z: 0, rotY: Math.PI / 2 },
        { x: RING_HALF, z: 0, rotY: Math.PI / 2 },
      ];
      for (const s of sides) {
        const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, ropeSpan, 10), rMat);
        rope.rotation.z = Math.PI / 2;
        rope.rotation.y = s.rotY;
        rope.position.set(s.x, RING_DECK_Y + rh, s.z);
        rope.userData = { baseX: s.x, baseZ: s.z, sideAxis: s.rotY === 0 ? 'z' : 'x' };
        this.group.add(rope);
        this.ringRopes.push(rope);
      }
    });

    // 4. Steel Ring Steps
    const stepMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.85 });
    for (const [sx, sz, ry] of [
      [-RING_HALF - 0.95, RING_HALF + 0.1, 0],
      [RING_HALF + 0.95, -RING_HALF - 0.1, Math.PI],
    ] as Array<[number, number, number]>) {
      const steps = new THREE.Group();
      const lower = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.38, 0.72), stepMat);
      lower.position.set(0, 0.19, 0.25);
      const upper = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.76, 0.55), stepMat);
      upper.position.set(0, 0.38, -0.22);
      steps.add(lower, upper);
      steps.position.set(sx, 0, sz);
      steps.rotation.y = ry;
      this.group.add(steps);
    }

    // 5. LED Barricades & Ringside Broadcast Desk / Announcer Podium
    const barrMat = new THREE.MeshStandardMaterial({ color: 0x181c26, roughness: 0.65, metalness: 0.25 });
    const ledStripMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(arena.primaryColor),
      emissive: new THREE.Color(arena.primaryColor),
      emissiveIntensity: 0.72,
    });
    const addBarricade = (x: number, z: number, len: number, rotY: number) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(len, 1.15, 0.24), barrMat);
      b.position.set(x, 0.575, z);
      b.rotation.y = rotY;
      this.group.add(b);
      const led = new THREE.Mesh(new THREE.BoxGeometry(len - 0.2, 0.14, 0.27), ledStripMat);
      led.position.set(x, 1.02, z);
      led.rotation.y = rotY;
      this.group.add(led);
    };
    addBarricade(0, ARENA_FLOOR_LIMIT, ARENA_FLOOR_LIMIT * 2, 0);
    addBarricade(-ARENA_FLOOR_LIMIT, 0, ARENA_FLOOR_LIMIT * 2, Math.PI / 2);
    addBarricade(ARENA_FLOOR_LIMIT, 0, ARENA_FLOOR_LIMIT * 2, Math.PI / 2);
    addBarricade(-5.6, -ARENA_FLOOR_LIMIT, 5.6, 0);
    addBarricade(5.6, -ARENA_FLOOR_LIMIT, 5.6, 0);

    // Commentators Desk (+X) + Ring Announcer Podium (-X) + Ringside Camera Tripod
    this.announceTableGroup = this.buildAnnounceTable(arena);
    this.announceTableGroup.position.set(6.4, 0, 1.2);
    this.group.add(this.announceTableGroup);

    const podium = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, 1.08, 0.75),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.4, metalness: 0.5 })
    );
    podium.position.set(5.5, 0.54, 3.1);
    this.group.add(podium);

    // 6. Grand Entrance Ramp & Venue-Specific Stage Set (Weekly TV vs Grand Crown Open-Air Stadium!)
    const ramp = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 0.22, 12.2),
      new THREE.MeshStandardMaterial({ color: 0x141824, roughness: 0.30, metalness: 0.60 })
    );
    ramp.position.set(0, 0.11, -13.6);
    ramp.receiveShadow = true;
    this.group.add(ramp);
    for (const rx of [-2.15, 2.15]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.30, 12.2), ledStripMat);
      rail.position.set(rx, 0.16, -13.6);
      this.group.add(rail);
    }

    const stageW = this.isMegaStadium ? 22.0 : 15.5;
    const stageDeck = new THREE.Mesh(
      new THREE.BoxGeometry(stageW, 0.48, 5.4),
      new THREE.MeshStandardMaterial({ color: 0x10131d, roughness: 0.30, metalness: 0.68 })
    );
    stageDeck.position.set(0, 0.24, -19.8);
    this.group.add(stageDeck);

    // Main LED Titantron Screen (colossal in Grand Crown Stadium!)
    const tronW = this.isMegaStadium ? 17.5 : 12.8;
    const tronH = this.isMegaStadium ? 8.2 : 5.8;
    const tronY = this.isMegaStadium ? 5.1 : 3.85;
    const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(tronW, tronH), new THREE.MeshBasicMaterial({ map: this.titantronTex }));
    screenMesh.position.set(0, tronY, -21.4);
    this.group.add(screenMesh);

    const screenFrame = new THREE.Mesh(
      new THREE.BoxGeometry(tronW + 0.6, tronH + 0.6, 0.45),
      new THREE.MeshStandardMaterial({ color: 0x0b0e16, roughness: 0.32, metalness: 0.85 })
    );
    screenFrame.position.set(0, tronY, -21.68);
    this.group.add(screenFrame);

    // Side LED Ribbons / Curved TV Wings
    const wingMatPrimary = new THREE.MeshStandardMaterial({
      color: new THREE.Color(arena.primaryColor),
      emissive: new THREE.Color(arena.primaryColor),
      emissiveIntensity: 0.55,
    });
    const wingMatAccent = new THREE.MeshStandardMaterial({
      color: new THREE.Color(arena.accentColor),
      emissive: new THREE.Color(arena.accentColor),
      emissiveIntensity: 0.55,
    });
    const wingOffset = tronW * 0.5 + 1.4;
    for (const side of [-1, 1]) {
      const tower = new THREE.Mesh(
        new THREE.BoxGeometry(2.0, tronH + 1.1, 0.45),
        side < 0 ? wingMatPrimary : wingMatAccent
      );
      tower.position.set(side * wingOffset, tronY, -20.6);
      tower.rotation.y = side < 0 ? 0.34 : -0.34;
      this.group.add(tower);
    }

    // Grand Crown Mega-Stadium Canopy Truss Towers & Sweeping Sky Searchlights!
    const trussMat = new THREE.MeshStandardMaterial({ color: 0x262c3a, roughness: 0.38, metalness: 0.88 });
    if (this.isMegaStadium) {
      for (const [px, pz] of [[-7.2, -7.2], [7.2, -7.2], [-7.2, 7.2], [7.2, 7.2]] as Array<[number, number]>) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.55, 16.5, 0.55), trussMat);
        pillar.position.set(px, 8.25, pz);
        this.group.add(pillar);
        // Pyro/Firework launch cap on each stadium tower
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.4, 0.95), wingMatPrimary);
        cap.position.set(px, 16.6, pz);
        this.group.add(cap);
      }
      // Sweeping Stadium Sky Searchlights behind the mega stage
      if (quality !== 'low') {
        const beamGeo = new THREE.ConeGeometry(2.4, 24, 16, 1, true);
        for (const bx of [-10, -4, 4, 10]) {
          const bMat = new THREE.MeshBasicMaterial({
            color: bx % 8 === 0 ? new THREE.Color(arena.primaryColor) : new THREE.Color(arena.accentColor),
            transparent: true,
            opacity: 0.08,
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          });
          const beam = new THREE.Mesh(beamGeo, bMat);
          beam.position.set(bx, 11.5, -24);
          beam.userData = { baseX: bx };
          this.group.add(beam);
          this.sweepBeams.push(beam);
        }
      }
    }

    // Overhead Lighting Truss Grid
    for (const tz of [-7.2, 7.2]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(15.0, 0.45, 0.45), trussMat);
      beam.position.set(0, 14.2, tz);
      this.group.add(beam);
    }
    for (const tx of [-7.2, 7.2]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 15.0), trussMat);
      beam.position.set(tx, 14.2, 0);
      this.group.add(beam);
    }

    // 7. Animated Multi-Tier Stadium Crowd
    this.buildAnimatedCrowd(arena, quality);

    // 8. Optional Steel Cage / Iron Hell Cell
    const cageType = options?.cageOverride ?? arena.cageType;
    if (cageType !== 'none') {
      this.cageGroup = this.buildCageStructure(cageType);
      this.group.add(this.cageGroup);
    }

    // 9. Optional Suspended Belt for Ladder Match
    if (options?.showSuspendedBelt) {
      this.suspendedBeltGroup = this.buildSuspendedChampionship();
      this.group.add(this.suspendedBeltGroup);
    }

    // 10. Pyro, Fireworks, Kendo Splinters & Victory Confetti Particle System
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(this.particlePositions, 3));
    pGeo.setAttribute('color', new THREE.BufferAttribute(this.particleColors, 3));
    const sparkCanvas = document.createElement('canvas');
    sparkCanvas.width = 64;
    sparkCanvas.height = 64;
    const sctx = sparkCanvas.getContext('2d')!;
    const grad = sctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.4, 'rgba(255,240,180,0.85)');
    grad.addColorStop(1, 'rgba(255,200,100,0)');
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, 64, 64);
    const sparkTex = new THREE.CanvasTexture(sparkCanvas);
    const pMat = new THREE.PointsMaterial({
      size: 0.28,
      map: sparkTex,
      alphaTest: 0.02,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.particlePoints = new THREE.Points(pGeo, pMat);
    this.particlePoints.frustumCulled = false;
    this.group.add(this.particlePoints);

    this.renderTitantron(0);
  }

  private buildAnnounceTable(arena: ArenaConfig): THREE.Group {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.96, 2.85),
      new THREE.MeshStandardMaterial({ color: 0x161a24, roughness: 0.48, metalness: 0.28 })
    );
    body.position.y = 0.48;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    const top = new THREE.Mesh(
      new THREE.BoxGeometry(1.28, 0.1, 2.98),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(arena.primaryColor), roughness: 0.32, metalness: 0.45 })
    );
    top.position.y = 0.98;
    g.add(top);

    const monMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: 0x2563eb, emissiveIntensity: 0.55 });
    for (const mz of [-0.65, 0.65]) {
      const mon = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.36), monMat);
      mon.position.set(-0.1, 1.14, mz);
      g.add(mon);
    }
    return g;
  }

  public breakAnnounceTable(): void {
    if (this.announceTableBroken || !this.announceTableGroup) return;
    this.announceTableBroken = true;
    this.announceTableGroup.children.forEach((c, idx) => {
      c.position.y *= 0.35;
      c.rotation.z = (idx % 2 === 0 ? 1 : -1) * 0.48;
      c.rotation.x = 0.22;
    });
    this.triggerSplinterBurst(6.4, 0.9, 1.2);
  }

  private buildCageStructure(kind: 'steel_cage' | 'hell_cell'): THREE.Group {
    const g = new THREE.Group();
    const span = kind === 'steel_cage' ? RING_HALF * 2 + 0.55 : RING_HALF * 2 + 5.6;
    const height = kind === 'steel_cage' ? 4.4 : 6.0;
    const baseY = kind === 'steel_cage' ? RING_DECK_Y : 0;

    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.strokeStyle = kind === 'hell_cell' ? '#991b1b' : '#cbd5e1';
    ctx.lineWidth = 4;
    for (let i = -128; i < 256; i += 24) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 128, 128); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(i + 128, 0); ctx.lineTo(i, 128); ctx.stroke();
    }
    const meshTex = new THREE.CanvasTexture(c);
    meshTex.wrapS = meshTex.wrapT = THREE.RepeatWrapping;
    meshTex.repeat.set(10, 6);

    const wallMat = new THREE.MeshStandardMaterial({
      map: meshTex,
      transparent: true,
      opacity: 0.72,
      roughness: 0.32,
      metalness: 0.88,
      side: THREE.DoubleSide,
    });
    const frameMat = new THREE.MeshStandardMaterial({
      color: kind === 'hell_cell' ? 0x7f1d1d : 0x64748b,
      roughness: 0.3,
      metalness: 0.9,
    });

    const half = span / 2;
    for (const s of [
      { x: 0, z: -half, ry: 0 },
      { x: 0, z: half, ry: Math.PI },
      { x: -half, z: 0, ry: Math.PI / 2 },
      { x: half, z: 0, ry: -Math.PI / 2 },
    ]) {
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(span, height), wallMat);
      wall.position.set(s.x, baseY + height / 2, s.z);
      wall.rotation.y = s.ry;
      g.add(wall);
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(span + 0.16, 0.14, 0.14), frameMat);
      topBar.position.set(s.x, baseY + height, s.z);
      topBar.rotation.y = s.ry;
      g.add(topBar);
    }
    if (kind === 'hell_cell') {
      const roof = new THREE.Mesh(new THREE.PlaneGeometry(span, span), wallMat);
      roof.rotation.x = Math.PI / 2;
      roof.position.y = baseY + height;
      g.add(roof);
    }
    return g;
  }

  private buildSuspendedChampionship(): THREE.Group {
    const g = new THREE.Group();
    const cable = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, 8.2, 8),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.9, roughness: 0.2 })
    );
    cable.position.y = 8.9;
    g.add(cable);
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xb45309,
      emissiveIntensity: 0.4,
      metalness: 0.95,
      roughness: 0.18,
    });
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.22, 0.08), new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.4 }));
    strap.position.y = 4.75;
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.34, 0.12), goldMat);
    plate.position.y = 4.75;
    g.add(strap, plate);
    return g;
  }

  private buildAnimatedCrowd(arena: ArenaConfig, quality: GraphicsQuality): void {
    const baseTiers = quality === 'low' ? 3 : quality === 'medium' ? 5 : 7;
    const tiers = this.isMegaStadium ? baseTiers + 3 : baseTiers;
    const perTierSide = quality === 'low' ? 14 : quality === 'medium' ? 20 : this.isMegaStadium ? 30 : 24;
    const positions: Array<{ x: number; y: number; z: number; ry: number; phase: number; color: THREE.Color }> = [];

    const palette = [
      new THREE.Color(arena.primaryColor),
      new THREE.Color(arena.accentColor),
      new THREE.Color('#334155'),
      new THREE.Color('#475569'),
      new THREE.Color('#1e293b'),
      new THREE.Color('#991b1b'),
      new THREE.Color('#1d4ed8'),
      new THREE.Color('#cbd5e1'),
    ];

    const riserMat = new THREE.MeshStandardMaterial({ color: 0x090c14, roughness: 0.92 });
    const spreadSpan = this.isMegaStadium ? 17.5 : 12.2;
    for (let t = 0; t < tiers; t++) {
      const dist = 10.6 + t * 1.45;
      const y = 0.55 + t * 0.85;
      const riserLen = this.isMegaStadium ? 38 : 28;
      const riserL = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.85, riserLen), riserMat);
      riserL.position.set(-dist, y - 0.42, 1);
      const riserR = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.85, riserLen), riserMat);
      riserR.position.set(dist, y - 0.42, 1);
      const riserF = new THREE.Mesh(new THREE.BoxGeometry(riserLen, 0.85, 1.35), riserMat);
      riserF.position.set(0, y - 0.42, dist);
      this.group.add(riserL, riserR, riserF);

      for (let i = 0; i < perTierSide; i++) {
        const frac = (i / (perTierSide - 1)) * 2 - 1;
        const spread = frac * spreadSpan;
        positions.push({ x: -dist, y, z: spread, ry: Math.PI / 2, phase: i * 0.7 + t, color: palette[(t * 7 + i * 3) % palette.length] });
        positions.push({ x: dist, y, z: spread, ry: -Math.PI / 2, phase: i * 0.9 + t, color: palette[(t * 5 + i * 2) % palette.length] });
        positions.push({ x: spread, y, z: dist, ry: Math.PI, phase: i * 0.6 + t, color: palette[(t * 3 + i * 5) % palette.length] });
      }
    }

    const fanGeo = new THREE.CapsuleGeometry(0.21, 0.52, 4, 7);
    const fanMat = new THREE.MeshStandardMaterial({ roughness: 0.84, metalness: 0.05 });
    const inst = new THREE.InstancedMesh(fanGeo, fanMat, positions.length);
    this.crowdBaseMatrices = [];
    positions.forEach((p, idx) => {
      this.crowdDummy.position.set(p.x, p.y + 0.5, p.z);
      this.crowdDummy.rotation.set(0, p.ry, 0);
      this.crowdDummy.scale.set(1, 0.9 + (idx % 5) * 0.05, 1);
      this.crowdDummy.updateMatrix();
      inst.setMatrixAt(idx, this.crowdDummy.matrix);
      inst.setColorAt(idx, p.color);
      this.crowdBaseMatrices.push({ x: p.x, y: p.y + 0.5, z: p.z, ry: p.ry, phase: p.phase });
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    this.crowdInstanced = inst;
    this.group.add(inst);

    // Crowd Signs
    const signTexts = ['IRON CROWN!', 'GRAND CROWN', 'IRON PULSE', 'THIS IS AWESOME', '1-2-3!', 'FIGHT FOREVER'];
    signTexts.forEach((txt, i) => {
      const sc = document.createElement('canvas');
      sc.width = 256;
      sc.height = 128;
      const sctx = sc.getContext('2d')!;
      sctx.fillStyle = i % 2 === 0 ? '#facc15' : '#ffffff';
      sctx.fillRect(0, 0, 256, 128);
      sctx.strokeStyle = '#111827';
      sctx.lineWidth = 10;
      sctx.strokeRect(5, 5, 246, 118);
      sctx.fillStyle = '#0f172a';
      sctx.font = '900 28px sans-serif';
      sctx.textAlign = 'center';
      sctx.fillText(txt, 128, 76);
      const tex = new THREE.CanvasTexture(sc);
      tex.colorSpace = THREE.SRGBColorSpace;
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.58), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
      const side = i % 3;
      if (side === 0) { sign.position.set(-10.5, 2.35, -4 + i * 1.8); sign.rotation.y = Math.PI / 2; }
      else if (side === 1) { sign.position.set(10.5, 2.35, -4 + i * 1.6); sign.rotation.y = -Math.PI / 2; }
      else { sign.position.set(-5 + i * 2.1, 2.45, 10.5); sign.rotation.y = Math.PI; }
      this.group.add(sign);
    });
  }

  public syncWeapons(weapons: WeaponEntity[]): void {
    const aliveIds = new Set(weapons.map((w) => w.id));
    for (const [id, mesh] of this.weaponMeshes.entries()) {
      if (!aliveIds.has(id)) {
        this.weaponsGroup.remove(mesh);
        this.weaponMeshes.delete(id);
      }
    }
    for (const w of weapons) {
      let mesh = this.weaponMeshes.get(w.id);
      if (!mesh) {
        mesh = this.createWeaponMesh(w.type);
        this.weaponMeshes.set(w.id, mesh);
        this.weaponsGroup.add(mesh);
      }
      mesh.position.set(w.position.x, w.position.y, w.position.z);
      mesh.rotation.y = w.rotationY;
      if (w.type === 'table') {
        mesh.scale.y = w.broken ? 0.25 : 1.0;
        mesh.rotation.z = w.broken ? 0.24 : 0;
      } else if (w.type === 'ladder') {
        mesh.rotation.x = w.setupStanding ? 0 : Math.PI / 2;
      } else if (w.type === 'kendo_stick' || w.type === 'sledgehammer') {
        mesh.visible = !w.broken;
      }
    }
  }

  private createWeaponMesh(type: WeaponEntity['type']): THREE.Group {
    const g = new THREE.Group();
    if (type === 'chair') {
      const steel = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.88, roughness: 0.26 });
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.44), steel);
      seat.position.y = 0.04;
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.04), steel);
      back.position.set(0, 0.27, -0.2);
      g.add(seat, back);
    } else if (type === 'table') {
      const wood = new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.72, metalness: 0.06 });
      const legMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.8, roughness: 0.35 });
      const top = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.08, 0.88), wood);
      top.position.y = 0.76;
      top.castShadow = true;
      g.add(top);
      for (const lx of [-0.82, 0.82]) {
        for (const lz of [-0.34, 0.34]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.76, 8), legMat);
          leg.position.set(lx, 0.38, lz);
          g.add(leg);
        }
      }
    } else if (type === 'kendo_stick') {
      const bamboo = new THREE.MeshStandardMaterial({ color: 0xd4a95a, roughness: 0.58, metalness: 0.05 });
      const wrap = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 1.18, 10), bamboo);
      shaft.rotation.x = Math.PI / 2;
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.28, 10), wrap);
      grip.rotation.x = Math.PI / 2;
      grip.position.z = -0.44;
      g.add(shaft, grip);
    } else if (type === 'sledgehammer') {
      const handle = new THREE.MeshStandardMaterial({ color: 0x7c4a24, roughness: 0.74 });
      const iron = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.32, metalness: 0.92 });
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 1.02, 10), handle);
      shaft.rotation.x = Math.PI / 2;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.14), iron);
      head.position.z = 0.48;
      g.add(shaft, head);
    } else {
      const alum = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.88, roughness: 0.24 });
      for (const side of [-1, 1]) {
        for (const railX of [-0.26, 0.26]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 3.05, 0.07), alum);
          rail.position.set(railX, 1.5, side * 0.36);
          rail.rotation.x = side * -0.18;
          g.add(rail);
        }
        for (let r = 0; r < 8; r++) {
          const rung = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.035, 0.05), alum);
          rung.position.set(0, 0.34 + r * 0.35, side * (0.62 - r * 0.065));
          g.add(rung);
        }
      }
    }
    return g;
  }

  public setTitantron(title: string, subtitle: string, colors: [string, string]): void {
    this.titantronTitle = title.toUpperCase();
    this.titantronSubtitle = subtitle.toUpperCase();
    this.titantronColors = colors;
    this.spotLights.forEach((sl, idx) => sl.color.set(colors[idx % 2]));
    this.spotCones.forEach((cone, idx) => (cone.material as THREE.MeshBasicMaterial).color.set(colors[idx % 2]));
    this.renderTitantron(0);
  }

  public setCrowdExcitement(level: number): void {
    this.crowdExcitement = Math.max(0.15, Math.min(1.0, level));
  }

  public triggerRopeBounce(): void {
    this.ropeFlex = 1.0;
  }

  public triggerPyro(pyroType: string, originZ = -18.5): void {
    const colorMap: Record<string, [number, number, number]> = {
      gold_pillars: [1.0, 0.82, 0.22],
      flame_burst: [1.0, 0.38, 0.08],
      red_sparks: [1.0, 0.16, 0.16],
      frost_smoke: [0.55, 0.88, 1.0],
      cyan_burst: [0.1, 0.92, 1.0],
      emerald_flare: [0.12, 0.95, 0.52],
      crimson_mist: [0.95, 0.2, 0.55],
      gold_sparks: [1.0, 0.85, 0.3],
      laser_sweep: [0.2, 1.0, 0.8],
    };
    const rgb = colorMap[pyroType] || [1.0, 0.78, 0.22];
    const col = new THREE.Color(rgb[0], rgb[1], rgb[2]);

    for (const sx of [-4.5, -2.2, 2.2, 4.5]) {
      for (let i = 0; i < 34; i++) {
        this.particles.push({
          pos: new THREE.Vector3(sx + (Math.random() - 0.5) * 0.6, 0.6, originZ + (Math.random() - 0.5) * 0.6),
          vel: new THREE.Vector3((Math.random() - 0.5) * 2.5, 5.8 + Math.random() * 6.8, (Math.random() - 0.5) * 2.5),
          life: 0,
          maxLife: 1.0 + Math.random() * 0.9,
          color: col.clone(),
          gravity: 6.8,
        });
      }
    }

    // Extra aerial stadium tower fireworks in Grand Crown Stadium!
    if (this.isMegaStadium) {
      for (const [fx, fz] of [[-7.2, -7.2], [7.2, -7.2], [-7.2, 7.2], [7.2, 7.2]] as Array<[number, number]>) {
        for (let i = 0; i < 24; i++) {
          const ang = Math.random() * Math.PI * 2;
          const elev = (Math.random() - 0.2) * 5.0;
          this.particles.push({
            pos: new THREE.Vector3(fx, 16.8, fz),
            vel: new THREE.Vector3(Math.cos(ang) * 4.5, elev + 3.2, Math.sin(ang) * 4.5),
            life: 0,
            maxLife: 1.4 + Math.random() * 0.8,
            color: i % 2 === 0 ? new THREE.Color(1, 0.85, 0.2) : col.clone(),
            gravity: 3.4,
          });
        }
      }
    }
  }

  public triggerSplinterBurst(x: number, y: number, z: number): void {
    const woodCol = new THREE.Color(0.88, 0.68, 0.36);
    for (let i = 0; i < 42; i++) {
      this.particles.push({
        pos: new THREE.Vector3(x, y, z),
        vel: new THREE.Vector3((Math.random() - 0.5) * 6.2, 2.2 + Math.random() * 4.5, (Math.random() - 0.5) * 6.2),
        life: 0,
        maxLife: 0.75 + Math.random() * 0.45,
        color: woodCol.clone(),
        gravity: 9.8,
      });
    }
  }

  public triggerVictoryConfetti(): void {
    const colors = [
      new THREE.Color(0xfacc15),
      new THREE.Color(0xef4444),
      new THREE.Color(0x38bdf8),
      new THREE.Color(0xf8fafc),
    ];
    for (let i = 0; i < 220; i++) {
      this.particles.push({
        pos: new THREE.Vector3((Math.random() - 0.5) * 9.0, 9.5 + Math.random() * 4.0, (Math.random() - 0.5) * 9.0),
        vel: new THREE.Vector3((Math.random() - 0.5) * 2.2, -1.8 - Math.random() * 1.4, (Math.random() - 0.5) * 2.2),
        life: 0,
        maxLife: 3.8 + Math.random() * 1.8,
        color: colors[i % colors.length].clone(),
        gravity: 0.45,
      });
    }
  }

  public update(dt: number, elapsed: number): void {
    this.titantronTimer += dt;
    if (this.titantronTimer >= 0.14) {
      this.titantronTimer = 0;
      this.renderTitantron(elapsed);
    }

    // Sweeping Grand Crown Stadium searchlights
    for (let i = 0; i < this.sweepBeams.length; i++) {
      const b = this.sweepBeams[i];
      b.rotation.z = Math.sin(elapsed * 0.8 + i * 1.4) * 0.45;
      b.rotation.x = 0.25 + Math.cos(elapsed * 0.6 + i) * 0.15;
    }

    if (this.crowdInstanced) {
      const speed = 3.2 + this.crowdExcitement * 7.5;
      const amp = 0.04 + this.crowdExcitement * 0.24;
      for (let i = 0; i < this.crowdBaseMatrices.length; i++) {
        const b = this.crowdBaseMatrices[i];
        const jump = Math.max(0, Math.sin(elapsed * speed + b.phase)) * amp;
        this.crowdDummy.position.set(b.x, b.y + jump, b.z);
        this.crowdDummy.rotation.set(0, b.ry, Math.sin(elapsed * 2.5 + b.phase) * 0.05);
        this.crowdDummy.scale.set(1, 0.92 + (i % 4) * 0.04, 1);
        this.crowdDummy.updateMatrix();
        this.crowdInstanced.setMatrixAt(i, this.crowdDummy.matrix);
      }
      this.crowdInstanced.instanceMatrix.needsUpdate = true;
    }

    if (this.ropeFlex > 0.01) {
      this.ropeFlex = Math.max(0, this.ropeFlex - dt * 2.4);
      const osc = Math.sin(elapsed * 32) * 0.09 * this.ropeFlex;
      for (const r of this.ringRopes) {
        const { baseX, baseZ, sideAxis } = r.userData as { baseX: number; baseZ: number; sideAxis: string };
        if (sideAxis === 'z') r.position.z = baseZ + osc;
        else r.position.x = baseX + osc;
      }
    }

    if (this.suspendedBeltGroup) {
      this.suspendedBeltGroup.rotation.y = elapsed * 0.85;
    }

    if (this.particlePoints) {
      const alive: ArenaParticle[] = [];
      for (const p of this.particles) {
        p.life += dt;
        if (p.life < p.maxLife) {
          p.vel.y -= p.gravity * dt;
          p.pos.addScaledVector(p.vel, dt);
          alive.push(p);
        }
      }
      this.particles = alive;
      const maxP = this.particlePositions.length / 3;
      for (let i = 0; i < maxP; i++) {
        if (i < alive.length) {
          const p = alive[i];
          const fade = 1 - p.life / p.maxLife;
          this.particlePositions[i * 3] = p.pos.x;
          this.particlePositions[i * 3 + 1] = p.pos.y;
          this.particlePositions[i * 3 + 2] = p.pos.z;
          this.particleColors[i * 3] = p.color.r * fade;
          this.particleColors[i * 3 + 1] = p.color.g * fade;
          this.particleColors[i * 3 + 2] = p.color.b * fade;
        } else {
          this.particlePositions[i * 3 + 1] = -999;
        }
      }
      this.particlePoints.geometry.attributes.position.needsUpdate = true;
      this.particlePoints.geometry.attributes.color.needsUpdate = true;
    }
  }

  private renderTitantron(elapsed: number): void {
    const ctx = this.titantronCtx;
    const w = this.titantronCanvas.width;
    const h = this.titantronCanvas.height;
    const [c1, c2] = this.titantronColors;

    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#07090f');
    grad.addColorStop(0.5, c2);
    grad.addColorStop(1, '#07090f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = c1;
    const offset = (elapsed * 180) % 160;
    for (let x = -200; x < w + 200; x += 160) {
      ctx.beginPath();
      ctx.moveTo(x + offset, 0);
      ctx.lineTo(x + offset + 54, 0);
      ctx.lineTo(x + offset - 60, h);
      ctx.lineTo(x + offset - 114, h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    ctx.strokeStyle = c1;
    ctx.lineWidth = 10;
    ctx.strokeRect(18, 18, w - 36, h - 36);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 84px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.shadowColor = c1;
    ctx.shadowBlur = 24;
    ctx.fillText(this.titantronTitle, w / 2, h / 2 - 12);

    ctx.shadowBlur = 0;
    ctx.fillStyle = c1;
    ctx.font = '700 36px system-ui, sans-serif';
    ctx.fillText(this.titantronSubtitle, w / 2, h / 2 + 56);

    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    ctx.font = '600 22px system-ui, sans-serif';
    ctx.fillText('IRON CROWN: WRESTLING REVOLUTION  •  CREATED BY SARDAR MOBEEN • MOBEEN DIGITAL SOLUTIONS', w / 2, h - 42);

    this.titantronTex.needsUpdate = true;
  }

  public setQuality(quality: GraphicsQuality): void {
    if (this.keyLight) this.keyLight.castShadow = quality !== 'low';
    this.spotCones.forEach((c) => { c.visible = quality !== 'low'; });
    this.sweepBeams.forEach((b) => { b.visible = quality !== 'low'; });
  }

  public clear(): void {
    while (this.group.children.length > 0) {
      const ch = this.group.children[0];
      this.group.remove(ch);
    }
    while (this.weaponsGroup.children.length > 0) {
      this.weaponsGroup.remove(this.weaponsGroup.children[0]);
    }
    this.group.add(this.weaponsGroup);
    this.weaponMeshes.clear();
    this.spotLights = [];
    this.spotCones = [];
    this.sweepBeams = [];
    this.ringRopes = [];
    this.cageGroup = null;
    this.suspendedBeltGroup = null;
    this.announceTableGroup = null;
    this.crowdInstanced = null;
    this.particles = [];
  }
}
