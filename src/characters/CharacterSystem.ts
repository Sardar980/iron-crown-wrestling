import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { FacialExpression, OutfitVariant, WrestlerProfile } from '../types/game';

export interface CharacterInstance {
  root: THREE.Group;
  bones: Record<string, THREE.Bone>;
  baseBonePos: Record<string, THREE.Vector3>;
  skinnedMeshes: THREE.SkinnedMesh[];
  beltMesh: THREE.Group | null;
  pompoms: THREE.Mesh[];
  shadowBlob: THREE.Mesh;
  modelId: string;
  currentOutfit: OutfitVariant;
  defaultAlbedoMap: THREE.Texture | null;
  dispose: () => void;
}

export class CharacterSystem {
  private loader = new GLTFLoader();
  private texLoader = new THREE.TextureLoader();
  private cache = new Map<string, Promise<GLTF>>();
  private skinTexCache = new Map<string, THREE.Texture>();

  public preload(modelIds: string[]): Promise<void> {
    return Promise.all(modelIds.map((id) => this.loadRaw(id).catch(() => null))).then(() => undefined);
  }

  private loadRaw(modelId: string): Promise<GLTF> {
    const existing = this.cache.get(modelId);
    if (existing) return existing;
    const url = `./assets/models/${modelId}.glb`;
    const p = new Promise<GLTF>((resolve, reject) => {
      this.loader.load(url, resolve, undefined, reject);
    });
    this.cache.set(modelId, p);
    return p;
  }

  public async spawnCharacter(
    profile:
      | WrestlerProfile
      | {
          id: string;
          baseModelId?: string;
          heightCm?: number;
          championship?: string | null;
          isCustom?: boolean;
          appearance?: WrestlerProfile['appearance'];
          selectedOutfit?: OutfitVariant;
        },
    options?: {
      attachBelt?: boolean;
      beltAccentHex?: number;
      castShadow?: boolean;
      outfitOverride?: OutfitVariant;
      attachPompoms?: boolean;
      pompomColorHex?: number;
    }
  ): Promise<CharacterInstance> {
    const modelId = profile.baseModelId || profile.id;
    let gltf: GLTF;
    try {
      gltf = await this.loadRaw(modelId);
    } catch {
      gltf = await this.loadRaw('vektor-kron');
    }

    const cloned = SkeletonUtils.clone(gltf.scene);
    const root = new THREE.Group();
    root.name = `char_${profile.id}`;
    root.add(cloned);

    const bones: Record<string, THREE.Bone> = {};
    const baseBonePos: Record<string, THREE.Vector3> = {};
    const skinnedMeshes: THREE.SkinnedMesh[] = [];
    let defaultAlbedoMap: THREE.Texture | null = null;

    cloned.traverse((obj) => {
      if ((obj as THREE.Bone).isBone) {
        const b = obj as THREE.Bone;
        bones[b.name] = b;
        baseBonePos[b.name] = b.position.clone();
      }
      if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
        const sm = obj as THREE.SkinnedMesh;
        sm.frustumCulled = false;
        sm.castShadow = options?.castShadow ?? true;
        sm.receiveShadow = true;

        const mats = Array.isArray(sm.material) ? sm.material : [sm.material];
        const upgraded = mats.map((m) => {
          const cloneMat = m.clone() as THREE.MeshStandardMaterial;
          if (cloneMat.name === 'SkinAndGearPBR') {
            cloneMat.envMapIntensity = 0.48;
            cloneMat.roughness = 0.66;
            cloneMat.metalness = 0.04;
            if (!defaultAlbedoMap && cloneMat.map) {
              defaultAlbedoMap = cloneMat.map;
            }
            if (profile.isCustom && profile.appearance) {
              const [r, g, b] = profile.appearance.primaryColor;
              cloneMat.emissive = new THREE.Color(r / 255, g / 255, b / 255);
              cloneMat.emissiveIntensity = 0.04;
            }
          }
          cloneMat.needsUpdate = true;
          return cloneMat;
        });
        sm.material = Array.isArray(sm.material) ? upgraded : upgraded[0];
        skinnedMeshes.push(sm);
      }
    });

    if (profile.isCustom && profile.heightCm) {
      cloned.scale.setScalar(profile.heightCm / 188);
    }

    const shadowGeo = new THREE.CircleGeometry(0.56, 20);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    const shadowBlob = new THREE.Mesh(shadowGeo, shadowMat);
    shadowBlob.rotation.x = -Math.PI / 2;
    shadowBlob.position.y = 0.015;
    root.add(shadowBlob);

    let beltMesh: THREE.Group | null = null;
    if ((options?.attachBelt || profile.championship) && bones.pelvis) {
      const hex =
        options?.beltAccentHex ??
        (profile.championship?.toLowerCase().includes('women')
          ? 0xe879f9
          : profile.championship?.toLowerCase().includes('hardcore')
            ? 0xf97316
            : profile.championship?.toLowerCase().includes('intercontinental')
              ? 0xe2e8f0
              : 0xd4af37);
      beltMesh = this.createChampionshipBelt(hex, profile.championship?.toLowerCase().includes('hardcore') ?? false);
      bones.pelvis.add(beltMesh);
    }

    // Physical Cheerleader Pompoms attached to hand_l & hand_r
    const pompoms: THREE.Mesh[] = [];
    if (options?.attachPompoms) {
      const pomGeo = new THREE.IcosahedronGeometry(0.13, 1);
      const pomMat = new THREE.MeshStandardMaterial({
        color: options.pompomColorHex ?? 0xfacc15,
        emissive: options.pompomColorHex ?? 0xfacc15,
        emissiveIntensity: 0.35,
        roughness: 0.4,
        metalness: 0.45,
      });
      for (const hName of ['hand_l', 'hand_r'] as const) {
        if (bones[hName]) {
          const pom = new THREE.Mesh(pomGeo, pomMat);
          pom.position.set(0, -0.05, 0.06);
          bones[hName].add(pom);
          pompoms.push(pom);
        }
      }
    }

    const inst: CharacterInstance = {
      root,
      bones,
      baseBonePos,
      skinnedMeshes,
      beltMesh,
      pompoms,
      shadowBlob,
      modelId,
      currentOutfit: 'default',
      defaultAlbedoMap,
      dispose: () => {
        skinnedMeshes.forEach((sm) => {
          const ms = Array.isArray(sm.material) ? sm.material : [sm.material];
          ms.forEach((m) => m.dispose());
        });
        shadowGeo.dispose();
        shadowMat.dispose();
      },
    };

    const chosenOutfit = options?.outfitOverride ?? profile.selectedOutfit ?? 'default';
    if (chosenOutfit !== 'default') {
      this.applyOutfitSkin(inst, modelId, chosenOutfit);
    }

    return inst;
  }

  /**
   * Swap selectable realistic outfit skin live on the character (default, ppv_grand_crown, street_hardcore, entrance_jacket).
   */
  public applyOutfitSkin(inst: CharacterInstance, modelId: string, variant: OutfitVariant): void {
    inst.currentOutfit = variant;
    if (variant === 'default') {
      if (inst.defaultAlbedoMap) {
        this.setSkinTexture(inst, inst.defaultAlbedoMap);
      }
      return;
    }

    const key = `${modelId}_${variant}`;
    let tex = this.skinTexCache.get(key);
    if (!tex) {
      tex = this.texLoader.load(`./assets/skins/${key}.jpg`);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.flipY = false;
      this.skinTexCache.set(key, tex);
    }
    this.setSkinTexture(inst, tex);
  }

  private setSkinTexture(inst: CharacterInstance, tex: THREE.Texture): void {
    for (const sm of inst.skinnedMeshes) {
      const mats = Array.isArray(sm.material) ? sm.material : [sm.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (std.name === 'SkinAndGearPBR') {
          std.map = tex;
          std.needsUpdate = true;
        }
      }
    }
  }

  /**
   * Drive real glTF 2.0 FACS facial expression morph targets (roar_angry, pain_sell, blink, victory_smile).
   */
  public setExpression(inst: CharacterInstance, expr: FacialExpression, weight = 1.0, autoBlink = 0): void {
    const names = ['roar_angry', 'pain_sell', 'blink', 'victory_smile'];
    for (const sm of inst.skinnedMeshes) {
      if (!sm.morphTargetInfluences || sm.morphTargetInfluences.length < 4) continue;
      for (let i = 0; i < names.length; i++) {
        let target = 0;
        if (names[i] === expr) target = weight;
        if (names[i] === 'blink' && autoBlink > 0) target = Math.max(target, autoBlink);
        sm.morphTargetInfluences[i] += (target - sm.morphTargetInfluences[i]) * 0.28;
      }
    }
  }

  public createChampionshipBelt(accentHex = 0xd4af37, isHardcore = false): THREE.Group {
    const group = new THREE.Group();
    group.name = 'ChampionshipBelt';
    const leatherMat = new THREE.MeshStandardMaterial({
      color: isHardcore ? 0x261812 : 0x111216,
      roughness: 0.45,
      metalness: 0.14,
    });
    const plateMat = new THREE.MeshStandardMaterial({
      color: accentHex,
      roughness: isHardcore ? 0.35 : 0.18,
      metalness: 0.94,
      emissive: accentHex,
      emissiveIntensity: 0.16,
    });

    const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.182, 0.186, 0.088, 28, 1, true), leatherMat);
    strap.scale.set(1.04, 1.0, 0.78);
    group.add(strap);

    const mainPlate = new THREE.Mesh(new THREE.BoxGeometry(0.172, 0.122, 0.02), plateMat);
    mainPlate.position.set(0, 0.0, 0.148);
    group.add(mainPlate);

    const jewel = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.024, 0),
      new THREE.MeshStandardMaterial({
        color: isHardcore ? 0xf97316 : 0xdc2626,
        roughness: 0.14,
        metalness: 0.4,
        emissive: isHardcore ? 0x9a3412 : 0x7f1d1d,
      })
    );
    jewel.position.set(0, 0.0, 0.162);
    group.add(jewel);

    for (const sx of [-0.136, 0.136]) {
      const sidePlate = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.074, 0.015), plateMat);
      sidePlate.position.set(sx, 0.0, 0.098);
      sidePlate.rotation.y = sx > 0 ? 0.72 : -0.72;
      group.add(sidePlate);
    }

    group.position.set(0, 0.035, 0.0);
    return group;
  }

  /**
   * Update stamina-linked sweat sheen & hit flash feedback + LOD shadow toggling for distant wrestlers.
   */
  public setDamageAndSweat(inst: CharacterInstance, healthRatio: number, staminaRatio: number, hitFlash: number, camDist = 6): void {
    const flash = Math.max(0, Math.min(1, hitFlash));
    const fatigue = 1 - Math.min(healthRatio, staminaRatio * 0.8 + 0.2);
    const sweatRough = Math.max(0.48, 0.66 - fatigue * 0.18);

    for (const sm of inst.skinnedMeshes) {
      sm.castShadow = camDist < 19; // LOD shadow culling for distant stage characters
      const mats = Array.isArray(sm.material) ? sm.material : [sm.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (std.name === 'SkinAndGearPBR') {
          std.roughness = sweatRough;
          if (flash > 0.02) {
            std.emissive.setRGB(flash * 0.58, flash * 0.14, flash * 0.08);
            std.emissiveIntensity = 1.0;
          } else {
            std.emissiveIntensity = 0.0;
          }
        }
      }
    }
  }
}
