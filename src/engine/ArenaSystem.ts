import * as THREE from 'three';
import type { ArenaConfig, GraphicsQuality, WeaponEntity } from '../types/game';

export const RING_HALF = 3.35; // 6.7m x 6.7m ring interior
export const RING_DECK_Y = 1.05; // elevated canvas height
export const ARENA_FLOOR_LIMIT = 8.4; // ringside barricade boundary

interface PyroParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  color: THREE.Color;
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
  private keyLight: THREE.DirectionalLight | null = null;
  private pyroParticles: PyroParticle[] = [];
  private pyroPoints: THREE.Points | null = null;
  private pyroPositions: Float32Array;
  private pyroColors: Float32Array;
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

    const maxP = 420;
    this.pyroPositions = new Float32Array(maxP * 3);
    this.pyroColors = new Float32Array(maxP * 3);
  }

  public build(
    arena: ArenaConfig,
    quality: GraphicsQuality,
    options?: { cageOverride?: 'none' | 'steel_cage' | 'hell_cell'; showSuspendedBelt?: boolean }
  ): void {
    this.clear();
    this.announceTableBroken = false;
    this.titantronColors = [arena.primaryColor, arena.accentColor];
    this.titantronTitle = 'IRON CROWN';
    this.titantronSubtitle = arena.name.toUpperCase();

    const texLoader = new THREE.TextureLoader();
    const canvasTex = texLoader.load('./assets/textures/ring_canvas.jpg');
    canvasTex.colorSpace = THREE.SRGBColorSpace;
    const apronTex = texLoader.load('./assets/textures/ring_apron.jpg');
    apronTex.colorSpace = THREE.SRGBColorSpace;
    const matTex = texLoader.load('./assets/textures/ringside_mat.jpg');
    matTex.colorSpace = THREE.SRGBColorSpace;
    matTex.wrapS = matTex.wrapT = THREE.RepeatWrapping;
    matTex.repeat.set(6, 6);

    // 1. Arena Lighting
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x111827, arena.ambientIntensity);
    this.group.add(hemi);

    const key = new THREE.DirectionalLight(new THREE.Color(arena.spotlightColor), 2.1);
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

    const rim = new THREE.DirectionalLight(new THREE.Color(arena.primaryColor), 1.05);
    rim.position.set(-7, 10, -10);
    this.group.add(rim);

    // Broadcast front fill light for crisp face & skin illumination in ring & entrance stage
    const frontFill = new THREE.DirectionalLight(0xfff8eb, 1.05);
    frontFill.position.set(1.5, 6.5, 11.5);
    this.group.add(frontFill);

    const stageSpot = new THREE.SpotLight(0xfff7e6, 36, 26, Math.PI / 4, 0.45, 1.0);
    stageSpot.position.set(0, 8.5, -13.5);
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
      const sl = new THREE.SpotLight(new THREE.Color(col), 24, 34, Math.PI / 5, 0.55, 1.2);
      sl.position.set(sx, sy, sz);
      sl.target.position.set(0, RING_DECK_Y, 0);
      this.group.add(sl);
      this.group.add(sl.target);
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

    // 2. Arena Floor & Ringside Protective Mats
    const floorMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(56, 56),
      new THREE.MeshStandardMaterial({ map: matTex, roughness: 0.82, metalness: 0.08 })
    );
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    this.group.add(floorMesh);

    // 3. Wrestling Ring Platform + Canvas + Apron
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

    // Steel Ring Posts + Turnbuckle Pads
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

      // 3 turnbuckle pads per corner
      for (const h of [0.46, 0.92, 1.38]) {
        const pad = new THREE.Mesh(
          new THREE.CylinderGeometry(0.085, 0.085, 0.34, 12),
          idx % 2 === 0 ? padMatGold : padMatAcc
        );
        const inwardX = cx > 0 ? -0.18 : 0.18;
        const inwardZ = cz > 0 ? -0.18 : 0.18;
        pad.position.set(cx + inwardX, RING_DECK_Y + h, cz + inwardZ);
        pad.rotation.z = Math.PI / 2;
        pad.rotation.y = Math.atan2(inwardX, inwardZ);
        this.group.add(pad);
      }
    });

    // 3 Tiers of Tensioned Ring Ropes on all 4 sides
    const ropeColors = [arena.accentColor, '#f8fafc', arena.primaryColor];
    const ropeHeights = [0.46, 0.92, 1.38];
    const ropeSpan = RING_HALF * 2;
    this.ringRopes = [];
    ropeHeights.forEach((rh, ti) => {
      const rMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(ropeColors[ti]),
        roughness: 0.52,
        metalness: 0.08,
      });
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

    // 4. Steel Ring Steps (2 corners)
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

    // 5. Ringside Barricades (4 sides with open ramp entrance at -Z)
    const barrMat = new THREE.MeshStandardMaterial({ color: 0x181c26, roughness: 0.65, metalness: 0.25 });
    const ledStripMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(arena.primaryColor),
      emissive: new THREE.Color(arena.primaryColor),
      emissiveIntensity: 0.65,
    });
    const addBarricade = (x: number, z: number, len: number, rotY: number) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(len, 1.15, 0.24), barrMat);
      b.position.set(x, 0.575, z);
      b.rotation.y = rotY;
      b.receiveShadow = true;
      this.group.add(b);
      const led = new THREE.Mesh(new THREE.BoxGeometry(len - 0.2, 0.12, 0.26), ledStripMat);
      led.position.set(x, 1.02, z);
      led.rotation.y = rotY;
      this.group.add(led);
    };
    addBarricade(0, ARENA_FLOOR_LIMIT, ARENA_FLOOR_LIMIT * 2, 0);
    addBarricade(-ARENA_FLOOR_LIMIT, 0, ARENA_FLOOR_LIMIT * 2, Math.PI / 2);
    addBarricade(ARENA_FLOOR_LIMIT, 0, ARENA_FLOOR_LIMIT * 2, Math.PI / 2);
    // Split back barricade around entrance ramp (-Z)
    addBarricade(-5.6, -ARENA_FLOOR_LIMIT, 5.6, 0);
    addBarricade(5.6, -ARENA_FLOOR_LIMIT, 5.6, 0);

    // 6. Announce & Commentary Table (+X ringside)
    this.announceTableGroup = this.buildAnnounceTable(arena);
    this.announceTableGroup.position.set(6.4, 0, 1.2);
    this.group.add(this.announceTableGroup);

    // 7. Grand Entrance Ramp & LED Titantron Stage (-Z)
    const ramp = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 0.22, 12.0),
      new THREE.MeshStandardMaterial({ color: 0x161a24, roughness: 0.35, metalness: 0.55 })
    );
    ramp.position.set(0, 0.11, -13.6);
    ramp.receiveShadow = true;
    this.group.add(ramp);

    // Ramp LED side rails
    for (const rx of [-2.05, 2.05]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, 12.0), ledStripMat);
      rail.position.set(rx, 0.16, -13.6);
      this.group.add(rail);
    }

    // Main LED Stage & Titantron Video Screen
    const stageDeck = new THREE.Mesh(
      new THREE.BoxGeometry(14.5, 0.48, 4.8),
      new THREE.MeshStandardMaterial({ color: 0x12151f, roughness: 0.32, metalness: 0.65 })
    );
    stageDeck.position.set(0, 0.24, -19.8);
    this.group.add(stageDeck);

    const screenMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(12.2, 5.8),
      new THREE.MeshBasicMaterial({ map: this.titantronTex })
    );
    screenMesh.position.set(0, 3.85, -21.2);
    this.group.add(screenMesh);

    const screenFrame = new THREE.Mesh(
      new THREE.BoxGeometry(12.7, 6.2, 0.4),
      new THREE.MeshStandardMaterial({ color: 0x0e1118, roughness: 0.35, metalness: 0.8 })
    );
    screenFrame.position.set(0, 3.85, -21.45);
    this.group.add(screenFrame);

    // Side LED towers flanking the Titantron
    for (const tx of [-7.3, 7.3]) {
      const tower = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 6.6, 0.5),
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(arena.accentColor),
          emissive: new THREE.Color(arena.accentColor),
          emissiveIntensity: 0.45,
        })
      );
      tower.position.set(tx, 3.6, -20.5);
      tower.rotation.y = tx < 0 ? 0.32 : -0.32;
      this.group.add(tower);
    }

    // Overhead Lighting Truss Grid
    const trussMat = new THREE.MeshStandardMaterial({ color: 0x222733, roughness: 0.4, metalness: 0.85 });
    for (const tz of [-6.5, 6.5]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(13.8, 0.42, 0.42), trussMat);
      beam.position.set(0, 13.8, tz);
      this.group.add(beam);
    }
    for (const tx of [-6.5, 6.5]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 13.8), trussMat);
      beam.position.set(tx, 13.8, 0);
      this.group.add(beam);
    }

    // 8. Multi-Tier Animated 3D Stadium Crowd + Crowd Signs
    this.buildAnimatedCrowd(arena, quality);

    // 9. Optional Steel Cage / Iron Hell Cell Structure
    const cageType = options?.cageOverride ?? arena.cageType;
    if (cageType !== 'none') {
      this.cageGroup = this.buildCageStructure(cageType);
      this.group.add(this.cageGroup);
    }

    // 10. Optional Suspended Championship Belt for Ladder Match
    if (options?.showSuspendedBelt) {
      this.suspendedBeltGroup = this.buildSuspendedChampionship();
      this.group.add(this.suspendedBeltGroup);
    }

    // 11. Pyro & Smoke Particle System
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(this.pyroPositions, 3));
    pGeo.setAttribute('color', new THREE.BufferAttribute(this.pyroColors, 3));
    const pMat = new THREE.PointsMaterial({
      size: 0.38,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.pyroPoints = new THREE.Points(pGeo, pMat);
    this.pyroPoints.frustumCulled = false;
    this.group.add(this.pyroPoints);

    this.renderTitantron(0);
  }

  private buildAnnounceTable(arena: ArenaConfig): THREE.Group {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.96, 2.8),
      new THREE.MeshStandardMaterial({ color: 0x181c26, roughness: 0.5, metalness: 0.25 })
    );
    body.position.y = 0.48;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    const top = new THREE.Mesh(
      new THREE.BoxGeometry(1.28, 0.1, 2.95),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(arena.primaryColor), roughness: 0.35, metalness: 0.4 })
    );
    top.position.y = 0.98;
    top.name = 'AnnounceTop';
    g.add(top);

    // 2 broadcast monitors
    const monMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: 0x1d4ed8, emissiveIntensity: 0.45 });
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
  }

  private buildCageStructure(kind: 'steel_cage' | 'hell_cell'): THREE.Group {
    const g = new THREE.Group();
    const span = kind === 'steel_cage' ? RING_HALF * 2 + 0.55 : RING_HALF * 2 + 5.6;
    const height = kind === 'steel_cage' ? 4.4 : 6.0;
    const baseY = kind === 'steel_cage' ? RING_DECK_Y : 0;

    // Procedural chain-link alpha texture
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, 128, 128);
    ctx.strokeStyle = kind === 'hell_cell' ? '#991b1b' : '#cbd5e1';
    ctx.lineWidth = 4;
    for (let i = -128; i < 256; i += 24) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 128, 128);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i + 128, 0);
      ctx.lineTo(i, 128);
      ctx.stroke();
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
    const sides: Array<{ x: number; z: number; ry: number }> = [
      { x: 0, z: -half, ry: 0 },
      { x: 0, z: half, ry: Math.PI },
      { x: -half, z: 0, ry: Math.PI / 2 },
      { x: half, z: 0, ry: -Math.PI / 2 },
    ];
    for (const s of sides) {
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
      emissiveIntensity: 0.35,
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
    const tiers = quality === 'low' ? 3 : quality === 'medium' ? 5 : 7;
    const perTierSide = quality === 'low' ? 14 : quality === 'medium' ? 20 : 26;
    const positions: Array<{ x: number; y: number; z: number; ry: number; phase: number; color: THREE.Color }> = [];

    const palette = [
      new THREE.Color(arena.primaryColor),
      new THREE.Color(arena.accentColor),
      new THREE.Color('#334155'),
      new THREE.Color('#475569'),
      new THREE.Color('#1e293b'),
      new THREE.Color('#991b1b'),
      new THREE.Color('#1d4ed8'),
      new THREE.Color('#e2e8f0'),
    ];

    // Stepped concrete bleachers on Left (-X), Right (+X), and Front (+Z)
    const riserMat = new THREE.MeshStandardMaterial({ color: 0x0b0e16, roughness: 0.9 });
    for (let t = 0; t < tiers; t++) {
      const dist = 10.6 + t * 1.45;
      const y = 0.55 + t * 0.85;
      const riserL = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.85, 28), riserMat);
      riserL.position.set(-dist, y - 0.42, 1);
      const riserR = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.85, 28), riserMat);
      riserR.position.set(dist, y - 0.42, 1);
      const riserF = new THREE.Mesh(new THREE.BoxGeometry(28, 0.85, 1.35), riserMat);
      riserF.position.set(0, y - 0.42, dist);
      this.group.add(riserL, riserR, riserF);

      for (let i = 0; i < perTierSide; i++) {
        const frac = (i / (perTierSide - 1)) * 2 - 1;
        const spread = frac * 12.2;
        const col = palette[(t * 7 + i * 3) % palette.length];
        positions.push({ x: -dist, y, z: spread, ry: Math.PI / 2, phase: i * 0.7 + t, color: col });
        positions.push({ x: dist, y, z: spread, ry: -Math.PI / 2, phase: i * 0.9 + t, color: palette[(t * 5 + i * 2) % palette.length] });
        positions.push({ x: spread, y, z: dist, ry: Math.PI, phase: i * 0.6 + t, color: palette[(t * 3 + i * 5) % palette.length] });
      }
    }

    // Stylized silhouette spectator body (torso + head merged via capsule) — efficient instancing for 500+ fans
    const fanGeo = new THREE.CapsuleGeometry(0.22, 0.55, 5, 8);
    const fanMat = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0.05 });
    const inst = new THREE.InstancedMesh(fanGeo, fanMat, positions.length);
    this.crowdBaseMatrices = [];
    positions.forEach((p, idx) => {
      this.crowdDummy.position.set(p.x, p.y + 0.52, p.z);
      this.crowdDummy.rotation.set(0, p.ry, 0);
      this.crowdDummy.scale.set(1, 0.9 + (idx % 5) * 0.05, 1);
      this.crowdDummy.updateMatrix();
      inst.setMatrixAt(idx, this.crowdDummy.matrix);
      inst.setColorAt(idx, p.color);
      this.crowdBaseMatrices.push({ x: p.x, y: p.y + 0.52, z: p.z, ry: p.ry, phase: p.phase });
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    this.crowdInstanced = inst;
    this.group.add(inst);

    // Crowd Signs scattered in front rows
    const signTexts = ['IRON CROWN!', 'THIS IS AWESOME', 'CHAMPION!', '1-2-3!', 'FIGHT FOREVER', 'NEW ERA'];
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
      sctx.font = '900 30px sans-serif';
      sctx.textAlign = 'center';
      sctx.fillText(txt, 128, 76);
      const tex = new THREE.CanvasTexture(sc);
      tex.colorSpace = THREE.SRGBColorSpace;
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(1.15, 0.58),
        new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
      );
      const side = i % 3;
      if (side === 0) {
        sign.position.set(-10.5, 2.35, -4 + i * 1.8);
        sign.rotation.y = Math.PI / 2;
      } else if (side === 1) {
        sign.position.set(10.5, 2.35, -4 + i * 1.6);
        sign.rotation.y = -Math.PI / 2;
      } else {
        sign.position.set(-5 + i * 2.1, 2.45, 10.5);
        sign.rotation.y = Math.PI;
      }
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
      }
      if (w.type === 'ladder') {
        mesh.rotation.x = w.setupStanding ? 0 : Math.PI / 2;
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
    } else {
      // Tall climbable steel A-frame wrestling ladder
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
          const ry = 0.34 + r * 0.35;
          rung.position.set(0, ry, side * (0.62 - r * 0.065));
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
    this.spotLights.forEach((sl, idx) => {
      sl.color.set(colors[idx % 2]);
    });
    this.spotCones.forEach((cone, idx) => {
      (cone.material as THREE.MeshBasicMaterial).color.set(colors[idx % 2]);
    });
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

    for (const sx of [-4.2, -2.2, 2.2, 4.2]) {
      for (let i = 0; i < 32; i++) {
        this.pyroParticles.push({
          pos: new THREE.Vector3(sx + (Math.random() - 0.5) * 0.6, 0.6, originZ + (Math.random() - 0.5) * 0.6),
          vel: new THREE.Vector3((Math.random() - 0.5) * 2.4, 5.5 + Math.random() * 6.5, (Math.random() - 0.5) * 2.4),
          life: 0,
          maxLife: 0.9 + Math.random() * 0.9,
          color: col.clone(),
        });
      }
    }
  }

  public update(dt: number, elapsed: number): void {
    // 1. Animate Titantron LED video wall (~7Hz canvas update for smooth mobile GPU performance)
    this.titantronTimer += dt;
    if (this.titantronTimer >= 0.14) {
      this.titantronTimer = 0;
      this.renderTitantron(elapsed);
    }

    // 2. Animate crowd jumping/cheering with excitement level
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

    // 3. Rope bounce oscillation
    if (this.ropeFlex > 0.01) {
      this.ropeFlex = Math.max(0, this.ropeFlex - dt * 2.4);
      const osc = Math.sin(elapsed * 32) * 0.09 * this.ropeFlex;
      for (const r of this.ringRopes) {
        const { baseX, baseZ, sideAxis } = r.userData as { baseX: number; baseZ: number; sideAxis: string };
        if (sideAxis === 'z') r.position.z = baseZ + osc;
        else r.position.x = baseX + osc;
      }
    }

    // 4. Gently rotate suspended championship belt
    if (this.suspendedBeltGroup) {
      this.suspendedBeltGroup.rotation.y = elapsed * 0.85;
    }

    // 5. Update Pyro Particles
    if (this.pyroPoints) {
      const alive: PyroParticle[] = [];
      for (const p of this.pyroParticles) {
        p.life += dt;
        if (p.life < p.maxLife) {
          p.vel.y -= 6.8 * dt;
          p.pos.addScaledVector(p.vel, dt);
          alive.push(p);
        }
      }
      this.pyroParticles = alive;
      const maxP = this.pyroPositions.length / 3;
      for (let i = 0; i < maxP; i++) {
        if (i < alive.length) {
          const p = alive[i];
          const fade = 1 - p.life / p.maxLife;
          this.pyroPositions[i * 3] = p.pos.x;
          this.pyroPositions[i * 3 + 1] = p.pos.y;
          this.pyroPositions[i * 3 + 2] = p.pos.z;
          this.pyroColors[i * 3] = p.color.r * fade;
          this.pyroColors[i * 3 + 1] = p.color.g * fade;
          this.pyroColors[i * 3 + 2] = p.color.b * fade;
        } else {
          this.pyroPositions[i * 3 + 1] = -999;
        }
      }
      this.pyroPoints.geometry.attributes.position.needsUpdate = true;
      this.pyroPoints.geometry.attributes.color.needsUpdate = true;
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

    // Animated diagonal broadcast energy bars
    ctx.save();
    ctx.globalAlpha = 0.24;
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

    // Metallic border frame
    ctx.strokeStyle = c1;
    ctx.lineWidth = 10;
    ctx.strokeRect(18, 18, w - 36, h - 36);

    // Main title + subtitle
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 88px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.shadowColor = c1;
    ctx.shadowBlur = 24;
    ctx.fillText(this.titantronTitle, w / 2, h / 2 - 12);

    ctx.shadowBlur = 0;
    ctx.fillStyle = c1;
    ctx.font = '700 38px system-ui, sans-serif';
    ctx.fillText(this.titantronSubtitle, w / 2, h / 2 + 56);

    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.font = '600 22px system-ui, sans-serif';
    ctx.fillText('IRON CROWN: WRESTLING REVOLUTION  •  MOBEEN DIGITAL SOLUTIONS', w / 2, h - 42);

    this.titantronTex.needsUpdate = true;
  }

  public setQuality(quality: GraphicsQuality): void {
    if (this.keyLight) {
      this.keyLight.castShadow = quality !== 'low';
    }
    this.spotCones.forEach((c) => {
      c.visible = quality !== 'low';
    });
  }

  public clear(): void {
    while (this.group.children.length > 0) {
      const ch = this.group.children[0];
      if (ch === this.weaponsGroup) {
        this.group.remove(ch);
        continue;
      }
      this.group.remove(ch);
    }
    while (this.weaponsGroup.children.length > 0) {
      this.weaponsGroup.remove(this.weaponsGroup.children[0]);
    }
    this.group.add(this.weaponsGroup);
    this.weaponMeshes.clear();
    this.spotLights = [];
    this.spotCones = [];
    this.ringRopes = [];
    this.cageGroup = null;
    this.suspendedBeltGroup = null;
    this.announceTableGroup = null;
    this.crowdInstanced = null;
    this.pyroParticles = [];
  }
}
