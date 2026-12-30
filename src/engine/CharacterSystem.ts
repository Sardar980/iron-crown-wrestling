import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { WrestlerProfile } from '../types/game';

export interface CharacterInstance {
  root: THREE.Group;
  bones: Record<string, THREE.Bone>;
  baseBonePos: Record<string, THREE.Vector3>;
  skinnedMeshes: THREE.SkinnedMesh[];
  beltMesh: THREE.Group | null;
  shadowBlob: THREE.Mesh;
  modelId: string;
  dispose: () => void;
}

export class CharacterSystem {
  private loader = new GLTFLoader();
  private cache = new Map<string, Promise<GLTF>>();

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
    profile: WrestlerProfile | { id: string; baseModelId?: string; heightCm?: number; championship?: string | null; isCustom?: boolean; appearance?: WrestlerProfile['appearance'] },
    options?: { attachBelt?: boolean; castShadow?: boolean }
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

        // Upgrade PBR material realism (sweat sheen & crisp shadows)
        const mats = Array.isArray(sm.material) ? sm.material : [sm.material];
        const upgraded = mats.map((m) => {
          const cloneMat = m.clone() as THREE.MeshStandardMaterial;
          if (cloneMat.name === 'SkinAndGearPBR') {
            cloneMat.envMapIntensity = 0.85;
            if (profile.isCustom && profile.appearance) {
              const [r, g, b] = profile.appearance.primaryColor;
              // Subtle accent tint on custom wrestlers without washing skin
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

    // Apply custom height scaling for CAW wrestlers
    if (profile.isCustom && profile.heightCm) {
      const scale = profile.heightCm / 188;
      cloned.scale.setScalar(scale);
    }

    // Grounded contact shadow disc for crisp visual readability at all graphics levels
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
      beltMesh = this.createChampionshipBelt(profile.championship?.toLowerCase().includes('women') ? 0xe879f9 : 0xd4af37);
      bones.pelvis.add(beltMesh);
    }

    return {
      root,
      bones,
      baseBonePos,
      skinnedMeshes,
      beltMesh,
      shadowBlob,
      modelId,
      dispose: () => {
        skinnedMeshes.forEach((sm) => {
          const ms = Array.isArray(sm.material) ? sm.material : [sm.material];
          ms.forEach((m) => m.dispose());
        });
        shadowGeo.dispose();
        shadowMat.dispose();
      },
    };
  }

  public createChampionshipBelt(accentHex = 0xd4af37): THREE.Group {
    const group = new THREE.Group();
    group.name = 'ChampionshipBelt';
    const leatherMat = new THREE.MeshStandardMaterial({
      color: 0x111216,
      roughness: 0.46,
      metalness: 0.12,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: accentHex,
      roughness: 0.2,
      metalness: 0.92,
      emissive: accentHex,
      emissiveIntensity: 0.14,
    });

    // Sleek contoured flat leather championship strap around waist
    const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.182, 0.186, 0.085, 28, 1, true), leatherMat);
    strap.scale.set(1.04, 1.0, 0.78);
    group.add(strap);

    // Sculpted center gold main plate + inner crown medallion
    const mainPlate = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.115, 0.018), goldMat);
    mainPlate.position.set(0, 0.0, 0.148);
    group.add(mainPlate);

    const jewel = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.022, 0),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.15, metalness: 0.4, emissive: 0x7f1d1d })
    );
    jewel.position.set(0, 0.0, 0.16);
    group.add(jewel);

    // Side gold plates
    for (const sx of [-0.135, 0.135]) {
      const sidePlate = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.072, 0.014), goldMat);
      sidePlate.position.set(sx, 0.0, 0.098);
      sidePlate.rotation.y = sx > 0 ? 0.72 : -0.72;
      group.add(sidePlate);
    }

    group.position.set(0, 0.035, 0.0);
    return group;
  }

  public setDamageVisual(inst: CharacterInstance, healthRatio: number, hitFlash: number): void {
    const flash = Math.max(0, Math.min(1, hitFlash));
    const sweatRough = 0.44 - (1 - healthRatio) * 0.16; // sweatier as match gets intense
    for (const sm of inst.skinnedMeshes) {
      const mats = Array.isArray(sm.material) ? sm.material : [sm.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (std.name === 'SkinAndGearPBR') {
          std.roughness = Math.max(0.24, sweatRough);
          if (flash > 0.02) {
            std.emissive.setRGB(flash * 0.55, flash * 0.12, flash * 0.08);
            std.emissiveIntensity = 1.0;
          } else {
            std.emissiveIntensity = 0.0;
          }
        }
      }
    }
  }
}
