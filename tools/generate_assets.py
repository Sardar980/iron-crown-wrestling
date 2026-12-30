#!/usr/bin/env python3
"""
IRON CROWN: WRESTLING REVOLUTION — Anatomical 3D Human Wrestler GLB Asset Pipeline
Uses CC0 1.0 Public Domain MakeHuman/MPFB2 base mesh, macrodetails morph targets,
game_engine humanoid skeleton + skin weights, and 3D-projected PBR skin/gear baking.
"""

import gzip
import io
import json
import math
import os
import struct
import time
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "tools" / "mpfb_cache"
ROSTER_PATH = ROOT / "src" / "data" / "rosterData.json"
OUT_MODELS = ROOT / "public" / "assets" / "models"
OUT_TEXTURES = ROOT / "public" / "assets" / "textures"
HD_PACK_DIR = ROOT / "assets-hd-pack"

# 23-bone AAA game-engine humanoid rig (finger weights fold into hand_l / hand_r)
CORE_BONES = [
    "Root",
    "pelvis",
    "spine_01",
    "spine_02",
    "spine_03",
    "neck_01",
    "head",
    "clavicle_l",
    "upperarm_l",
    "lowerarm_l",
    "hand_l",
    "clavicle_r",
    "upperarm_r",
    "lowerarm_r",
    "hand_r",
    "thigh_l",
    "calf_l",
    "foot_l",
    "ball_l",
    "thigh_r",
    "calf_r",
    "foot_r",
    "ball_r",
]
BONE_INDEX = {b: i for i, b in enumerate(CORE_BONES)}


def map_bone_name(name: str) -> str:
    if name in BONE_INDEX:
        return name
    if name.endswith("_l"):
        return "hand_l"
    if name.endswith("_r"):
        return "hand_r"
    return "pelvis"


def parse_base_obj(obj_path: Path):
    """Parse base.obj keeping all vertex indices intact for morph/weight mapping, plus 'body' faces."""
    verts = []
    uvs = []
    body_quads = []
    cur_g = None
    with open(obj_path, "r", encoding="utf-8") as f:
        for line in f:
            if line.startswith("v "):
                parts = line.split()
                verts.append((float(parts[1]) * 0.1, float(parts[2]) * 0.1, float(parts[3]) * 0.1))
            elif line.startswith("vt "):
                parts = line.split()
                uvs.append((float(parts[1]), float(parts[2])))
            elif line.startswith("g "):
                cur_g = line.strip().split(" ", 1)[1]
            elif line.startswith("f ") and cur_g == "body":
                pts = line.split()[1:]
                face = []
                for pt in pts:
                    sp = pt.split("/")
                    vi = int(sp[0]) - 1
                    ti = int(sp[1]) - 1 if len(sp) > 1 and sp[1] else 0
                    face.append((vi, ti))
                body_quads.append(face)

    verts_np = np.array(verts, dtype=np.float32)
    uvs_np = np.array(uvs, dtype=np.float32)

    # Deduplicate (vi, ti) pairs for clean indexed glTF triangle mesh
    pair_to_idx = {}
    orig_v_of_new = []
    uv_of_new = []
    tris = []

    def get_idx(vi, ti):
        key = (vi, ti)
        idx = pair_to_idx.get(key)
        if idx is None:
            idx = len(orig_v_of_new)
            pair_to_idx[key] = idx
            orig_v_of_new.append(vi)
            uv_of_new.append(uvs_np[ti])
        return idx

    for face in body_quads:
        idxs = [get_idx(vi, ti) for vi, ti in face]
        if len(idxs) == 4:
            tris.append((idxs[0], idxs[1], idxs[2]))
            tris.append((idxs[0], idxs[2], idxs[3]))
        elif len(idxs) == 3:
            tris.append((idxs[0], idxs[1], idxs[2]))

    return (
        verts_np,
        np.array(orig_v_of_new, dtype=np.int32),
        np.array(uv_of_new, dtype=np.float32),
        np.array(tris, dtype=np.uint32),
    )


def load_target(name: str, num_verts: int) -> np.ndarray:
    """Load MakeHuman .target.gz morph deltas (decimeters -> meters)."""
    path = CACHE / "targets" / "macrodetails" / f"{name}.target.gz"
    delta = np.zeros((num_verts, 3), dtype=np.float32)
    if not path.exists():
        return delta
    with gzip.open(path, "rt", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            parts = line.split()
            if len(parts) >= 4:
                vi = int(parts[0])
                if 0 <= vi < num_verts:
                    delta[vi, 0] = float(parts[1]) * 0.1
                    delta[vi, 1] = float(parts[2]) * 0.1
                    delta[vi, 2] = float(parts[3]) * 0.1
    return delta


def load_rig_and_weights(num_verts: int):
    rig = json.load(open(CACHE / "rig.game_engine.json", "r", encoding="utf-8"))
    raw_weights = json.load(open(CACHE / "weights.game_engine.json", "r", encoding="utf-8"))["weights"]

    # Accumulate weights per original vertex into CORE_BONES
    v_weights = [dict() for _ in range(num_verts)]
    for bname, entries in raw_weights.items():
        mapped = map_bone_name(bname)
        bi = BONE_INDEX[mapped]
        for vi, w in entries:
            if 0 <= vi < num_verts and w > 0.0:
                v_weights[vi][bi] = v_weights[vi].get(bi, 0.0) + float(w)

    joints = np.zeros((num_verts, 4), dtype=np.uint8)
    weights = np.zeros((num_verts, 4), dtype=np.float32)
    for vi in range(num_verts):
        items = sorted(v_weights[vi].items(), key=lambda kv: -kv[1])[:4]
        if not items:
            joints[vi, 0] = BONE_INDEX["pelvis"]
            weights[vi, 0] = 1.0
        else:
            total = sum(w for _, w in items)
            for k, (bi, w) in enumerate(items):
                joints[vi, k] = bi
                weights[vi, k] = w / total if total > 1e-6 else (1.0 if k == 0 else 0.0)

    # Convert Blender Z-up rig positions to Three.js Y-up: (x, y, z)_bl -> (x, z, -y)_gl
    bone_pos = {}
    bone_parent = {}
    for b in CORE_BONES:
        info = rig[b]
        hp = info["head"]["default_position"]
        bone_pos[b] = np.array([hp[0], hp[2], -hp[1]], dtype=np.float32)
        p = info.get("parent", "")
        bone_parent[b] = p if p in BONE_INDEX else ""

    return bone_pos, bone_parent, joints, weights


def compute_vertex_normals(positions: np.ndarray, tris: np.ndarray) -> np.ndarray:
    v0 = positions[tris[:, 0]]
    v1 = positions[tris[:, 1]]
    v2 = positions[tris[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    normals = np.zeros_like(positions)
    np.add.at(normals, tris[:, 0], fn)
    np.add.at(normals, tris[:, 1], fn)
    np.add.at(normals, tris[:, 2], fn)
    lengths = np.linalg.norm(normals, axis=1, keepdims=True)
    normals = np.divide(normals, np.maximum(lengths, 1e-8))
    return normals.astype(np.float32)


def build_uv_lookup(base_positions: np.ndarray, uvs: np.ndarray, tris: np.ndarray, tex_size: int = 1024):
    """
    Rasterize the MakeHuman body UV layout ONCE into (tex_size, tex_size) lookup maps:
    - pos_map: 3D position (x, y, z) normalized relative to standing height [0..1]
    - norm_map: 3D surface normal
    - mask_map: boolean covered pixels
    """
    cache_file = CACHE / f"uv_lookup_{tex_size}.npz"
    if cache_file.exists():
        d = np.load(cache_file)
        return d["pos_map"], d["norm_map"], d["mask_map"]

    print(f"Building {tex_size}x{tex_size} 3D-to-UV projection cache (one-time)...")
    t0 = time.time()
    normals = compute_vertex_normals(base_positions, tris)
    pos_shifted = base_positions.copy()
    min_y = pos_shifted[:, 1].min()
    max_y = pos_shifted[:, 1].max()
    pos_shifted[:, 1] = (pos_shifted[:, 1] - min_y) / max(max_y - min_y, 1e-5)  # 0 (feet) .. 1 (top of head)

    pos_map = np.zeros((tex_size, tex_size, 3), dtype=np.float32)
    norm_map = np.zeros((tex_size, tex_size, 3), dtype=np.float32)
    mask_map = np.zeros((tex_size, tex_size), dtype=np.bool_)

    # Convert UV (0..1, v=0 bottom) to pixel coords (px, py where py=0 is top of image)
    uv_px = np.empty_like(uvs)
    uv_px[:, 0] = uvs[:, 0] * (tex_size - 1)
    uv_px[:, 1] = (1.0 - uvs[:, 1]) * (tex_size - 1)

    for tri in tris:
        i0, i1, i2 = tri
        p0, p1, p2 = uv_px[i0], uv_px[i1], uv_px[i2]
        min_x = max(0, int(math.floor(min(p0[0], p1[0], p2[0]))))
        max_x = min(tex_size - 1, int(math.ceil(max(p0[0], p1[0], p2[0]))))
        min_y_i = max(0, int(math.floor(min(p0[1], p1[1], p2[1]))))
        max_y_i = min(tex_size - 1, int(math.ceil(max(p0[1], p1[1], p2[1]))))
        if min_x > max_x or min_y_i > max_y_i:
            continue

        denom = (p1[1] - p2[1]) * (p0[0] - p2[0]) + (p2[0] - p1[0]) * (p0[1] - p2[1])
        if abs(denom) < 1e-6:
            continue

        xs = np.arange(min_x, max_x + 1, dtype=np.float32)
        ys = np.arange(min_y_i, max_y_i + 1, dtype=np.float32)
        gx, gy = np.meshgrid(xs, ys)

        w0 = ((p1[1] - p2[1]) * (gx - p2[0]) + (p2[0] - p1[0]) * (gy - p2[1])) / denom
        w1 = ((p2[1] - p0[1]) * (gx - p2[0]) + (p0[0] - p2[0]) * (gy - p2[1])) / denom
        w2 = 1.0 - w0 - w1

        inside = (w0 >= -0.02) & (w1 >= -0.02) & (w2 >= -0.02)
        if not np.any(inside):
            continue

        iy, ix = np.where(inside)
        py = min_y_i + iy
        px = min_x + ix
        bw0 = w0[inside, None]
        bw1 = w1[inside, None]
        bw2 = w2[inside, None]

        pos_map[py, px] = bw0 * pos_shifted[i0] + bw1 * pos_shifted[i1] + bw2 * pos_shifted[i2]
        norm_map[py, px] = bw0 * normals[i0] + bw1 * normals[i1] + bw2 * normals[i2]
        mask_map[py, px] = True

    # Dilate mask by 3 pixels to eliminate any UV seam bleeding
    for _ in range(3):
        unfilled = ~mask_map
        for dy, dx in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
            shifted_mask = np.roll(np.roll(mask_map, dy, axis=0), dx, axis=1)
            fill = unfilled & shifted_mask
            if np.any(fill):
                pos_map[fill] = np.roll(np.roll(pos_map, dy, axis=0), dx, axis=1)[fill]
                norm_map[fill] = np.roll(np.roll(norm_map, dy, axis=0), dx, axis=1)[fill]
                mask_map[fill] = True
                unfilled = ~mask_map

    np.savez_compressed(cache_file, pos_map=pos_map, norm_map=norm_map, mask_map=mask_map)
    print(f"UV lookup cache built in {time.time() - t0:.1f}s")
    return pos_map, norm_map, mask_map


def synthesize_character_textures(char: dict, pos_map: np.ndarray, norm_map: np.ndarray, face_ref: np.ndarray, tex_size: int = 1024):
    """
    Generate photorealistic PBR Albedo (RGB) and MetallicRoughness (G=roughness, B=metallic)
    textures using 3D anatomical coordinates, realistic skin shading, facial features,
    tattoos, and detailed wrestling attire.
    """
    app = char["appearance"]
    gender = char["gender"]
    skin = np.array(app["skinTone"], dtype=np.float32)
    primary = np.array(app["primaryColor"], dtype=np.float32)
    secondary = np.array(app["secondaryColor"], dtype=np.float32)
    accent = np.array(app["accentColor"], dtype=np.float32)
    hair_col = np.array(app["hairColor"], dtype=np.float32)
    gear = app["gearStyle"]
    muscle = float(app.get("muscle", 0.75))

    x = pos_map[:, :, 0]
    y = pos_map[:, :, 1]  # 0.0 (feet) .. 1.0 (crown)
    z = pos_map[:, :, 2]
    nx = norm_map[:, :, 0]
    ny = norm_map[:, :, 1]
    nz = norm_map[:, :, 2]

    # Deterministic subtle skin pore micro-texture
    rng = np.random.default_rng(abs(hash(char["id"])) % (2**32))
    pores = rng.normal(0.0, 2.2, (tex_size, tex_size, 1)).astype(np.float32)

    # Base realistic skin with subsurface-inspired warm shadows + muscle cavity definition
    albedo = np.broadcast_to(skin[None, None, :], (tex_size, tex_size, 3)).copy() + pores

    # Blend CC0 MakeHuman facial texture detail subtly into head/skin
    if face_ref is not None:
        face_lum = (face_ref.mean(axis=2, keepdims=True) - 165.0) * 0.22
        head_blend = np.clip((y - 0.84) / 0.06, 0.0, 1.0)[:, :, None]
        albedo += face_lum * head_blend

    # Anatomical muscle definition shading (pectorals, six-pack abs, obliques, quads, traps, back spine)
    mus_strength = 0.06 + 0.10 * muscle
    # Pectoral contour (front chest y ~ 0.69..0.77)
    pec_line = np.exp(-((y - 0.705) / 0.014) ** 2) * np.exp(-((np.abs(x) - 0.075) / 0.065) ** 2) * (z > 0.04)
    sternum = np.exp(-(x / 0.018) ** 2) * np.clip((y - 0.68) * 14, 0, 1) * np.clip((0.77 - y) * 14, 0, 1) * (z > 0.04)
    # Ab grid (front abdomen y ~ 0.54..0.69)
    abs_vert = np.exp(-(x / 0.015) ** 2) * (np.abs(x) < 0.08) * (y > 0.54) * (y < 0.69) * (z > 0.03)
    abs_horiz = (
        np.exp(-((y - 0.65) / 0.008) ** 2)
        + np.exp(-((y - 0.61) / 0.008) ** 2)
        + np.exp(-((y - 0.57) / 0.008) ** 2)
    ) * np.exp(-(x / 0.075) ** 2) * (z > 0.03)
    # Collarbone & neck sternocleidomastoid
    collar = np.exp(-((y - 0.805) / 0.009) ** 2) * np.exp(-((np.abs(x) - 0.06) / 0.07) ** 2) * (z > 0.01)
    # Back spine furrow
    spine_furrow = np.exp(-(x / 0.018) ** 2) * (y > 0.52) * (y < 0.81) * (z < -0.02)
    # Warm athletic shading
    cavity = np.clip(pec_line * 0.7 + sternum * 0.55 + abs_vert * 0.45 + abs_horiz * 0.5 + collar * 0.5 + spine_furrow * 0.6, 0.0, 1.0)
    albedo *= 1.0 - cavity[:, :, None] * mus_strength
    # Subtle warm highlight on upward-facing muscles (shoulders, upper pecs, quads)
    highlight = np.clip(ny, 0.0, 1.0) * 0.07
    albedo += highlight[:, :, None] * np.array([255.0, 232.0, 212.0], dtype=np.float32) * 0.14

    # Roughness (G channel) and Metallic (B channel) for glTF MetallicRoughnessTexture
    roughness = np.full((tex_size, tex_size), 0.44, dtype=np.float32)  # athletic sheen skin
    metallic = np.zeros((tex_size, tex_size), dtype=np.float32)

    # --- FACIAL DETAILS (eyes, eyebrows, lips, facial hair / athletic makeup) ---
    # Approximate 3D face landmarks on normalized MakeHuman body:
    # Eyes: y ~ 0.917, |x| ~ 0.031, z > 0.06
    # Brows: y ~ 0.931, |x| ~ 0.031, z > 0.06
    # Lips: y ~ 0.880, |x| < 0.027, z > 0.065
    front_face = (z > 0.045) & (y > 0.84) & (y < 0.98)

    # Eye sockets subtle shadow
    eye_dist = np.sqrt(((np.abs(x) - 0.031) / 0.016) ** 2 + ((y - 0.916) / 0.009) ** 2)
    socket = front_face & (eye_dist < 1.35)
    albedo[socket] *= 0.86

    # Sclera (white of eye)
    sclera = front_face & (np.sqrt(((np.abs(x) - 0.031) / 0.012) ** 2 + ((y - 0.916) / 0.0055) ** 2) < 1.0)
    albedo[sclera] = np.array([236, 232, 228], dtype=np.float32)
    roughness[sclera] = 0.12

    # Iris & pupil
    iris_r = np.sqrt(((np.abs(x) - 0.031) / 0.0055) ** 2 + ((y - 0.916) / 0.005) ** 2)
    iris = front_face & (iris_r < 1.0)
    iris_color = np.array([62, 46, 32], dtype=np.float32) if app["ethnicity"] != "caucasian" else np.array([58, 92, 118], dtype=np.float32)
    albedo[iris] = iris_color
    pupil = front_face & (iris_r < 0.48)
    albedo[pupil] = np.array([12, 12, 14], dtype=np.float32)

    # Eyebrows
    brow = front_face & (np.abs(x) > 0.012) & (np.abs(x) < 0.052) & (np.abs(y - (0.931 - 0.05 * np.abs(np.abs(x) - 0.032))) < 0.0042)
    albedo[brow] = hair_col * 0.72 + skin * 0.28

    # Lips (natural warm tone for men, bold athletic lip tint for women)
    lip_r = np.sqrt((x / 0.024) ** 2 + ((y - 0.878) / 0.0068) ** 2)
    lips = front_face & (lip_r < 1.0)
    if gender == "female":
        lip_col = skin * 0.35 + np.array([165, 58, 72], dtype=np.float32) * 0.65
        roughness[lips] = 0.28
        # Subtle eyeliner for female superstars
        liner = front_face & (np.abs(np.abs(x) - 0.031) < 0.014) & (np.abs(y - 0.920) < 0.0022)
        albedo[liner] = np.array([22, 20, 26], dtype=np.float32)
    else:
        lip_col = skin * 0.62 + np.array([150, 82, 76], dtype=np.float32) * 0.38
        roughness[lips] = 0.36
    albedo[lips] = lip_col

    # Facial hair (stubble / goatee / full beard)
    fh = app.get("facialHair", "none")
    if fh == "full_beard":
        beard = (
            (y > 0.846) & (y < 0.902) & (z > 0.015) & (np.abs(x) < 0.072)
            & ~((np.abs(x) < 0.032) & (y > 0.888))
            & ~lips
        )
        albedo[beard] = albedo[beard] * 0.18 + hair_col * 0.82
        roughness[beard] = 0.82
    elif fh == "goatee":
        goatee = (
            (y > 0.852) & (y < 0.892) & (z > 0.055) & (np.abs(x) < 0.032)
            & ~lips
        )
        albedo[goatee] = albedo[goatee] * 0.22 + hair_col * 0.78
        roughness[goatee] = 0.80
    elif fh == "stubble":
        stubble = (
            (y > 0.852) & (y < 0.898) & (z > 0.025) & (np.abs(x) < 0.068)
            & ~((np.abs(x) < 0.030) & (y > 0.889))
            & ~lips
        )
        albedo[stubble] = albedo[stubble] * 0.62 + hair_col * 0.38
        roughness[stubble] = 0.65

    # Scalp hairline shading (under 3D hair mesh so zero bald gaps)
    scalp = (y > 0.942) | ((y > 0.905) & (z < 0.015))
    albedo[scalp] = hair_col * 0.90 + skin * 0.10
    roughness[scalp] = 0.72

    # --- TATTOOS ---
    tat = app.get("tattoos", "none")
    tat_col = np.array([28, 34, 42], dtype=np.float32)
    if tat in ("tribal_left", "tribal_both"):
        arm_l = (x > 0.15) & (y > 0.57) & (y < 0.78)
        pattern = (np.sin(y * 95.0 + z * 55.0) * np.cos(x * 70.0 - y * 40.0)) > 0.25
        m = arm_l & pattern
        albedo[m] = albedo[m] * 0.45 + tat_col * 0.55
    if tat == "tribal_both":
        arm_r = (x < -0.15) & (y > 0.57) & (y < 0.78)
        pattern = (np.sin(y * 95.0 - z * 55.0) * np.cos(x * 70.0 + y * 40.0)) > 0.25
        m = arm_r & pattern
        albedo[m] = albedo[m] * 0.45 + tat_col * 0.55
    if tat == "arm_bands":
        bands = (np.abs(x) > 0.17) & ((np.abs(y - 0.69) < 0.012) | (np.abs(y - 0.66) < 0.008))
        albedo[bands] = albedo[bands] * 0.35 + tat_col * 0.65
    if tat == "chest_tribal":
        chest_t = (z > 0.04) & (y > 0.68) & (y < 0.78) & (np.abs(x) < 0.15)
        pat = (np.sin(x * 65.0) * np.sin(y * 85.0)) > 0.35
        m = chest_t & pat
        albedo[m] = albedo[m] * 0.42 + tat_col * 0.58

    # --- WRESTLING ATTIRE & BOOTS ---
    def paint_cloth(mask, col, rough=0.62, metal=0.05):
        albedo[mask] = col
        roughness[mask] = rough
        metallic[mask] = metal

    # Helper stripe patterns
    side_stripe = np.abs(z) < 0.024
    waistband = (y > 0.535) & (y < 0.562) & (np.abs(x) < 0.18)

    if gear in ("trunks_classic", "trunks_champion"):
        trunks = (y > 0.445) & (y < 0.558) & (np.abs(x) < 0.19)
        paint_cloth(trunks, primary, rough=0.48, metal=0.08)
        paint_cloth(trunks & waistband, secondary, rough=0.35, metal=0.45 if gear == "trunks_champion" else 0.15)
        paint_cloth(trunks & side_stripe & (np.abs(x) > 0.12), accent, rough=0.40, metal=0.25)
        # Front emblem diamond
        emblem = trunks & (z > 0.06) & ((np.abs(x) * 1.4 + np.abs(y - 0.505)) < 0.042)
        paint_cloth(emblem, secondary, rough=0.28, metal=0.65)
        # Knee pads
        kpads = (y > 0.255) & (y < 0.335) & (np.abs(x) < 0.20)
        paint_cloth(kpads, primary * 0.85, rough=0.55, metal=0.04)
        paint_cloth(kpads & (np.abs(y - 0.33) < 0.008), accent, rough=0.45, metal=0.20)
        # Wrist tape
        wtape = (np.abs(x) > 0.36) & (y > 0.49) & (y < 0.56)
        paint_cloth(wtape, np.array([232, 232, 236], dtype=np.float32), rough=0.82, metal=0.0)
        # Laced Wrestling Boots
        boots = y < 0.195
        paint_cloth(boots, primary * 0.78, rough=0.32, metal=0.12)
        paint_cloth(boots & (y > 0.175), secondary, rough=0.30, metal=0.35)
        laces = boots & (z > 0.045) & (np.abs(np.abs(x) - 0.095) < 0.014) & ((np.sin(y * 280.0)) > 0.1)
        paint_cloth(laces, accent, rough=0.65, metal=0.0)

    elif gear == "tights":
        tights = (y > 0.14) & (y < 0.562) & (np.abs(x) < 0.20)
        paint_cloth(tights, primary, rough=0.45, metal=0.12)
        paint_cloth(tights & waistband, secondary, rough=0.35, metal=0.35)
        # Dynamic lightning/athletic leg stripes
        leg_stripe = tights & (np.abs(z - 0.01 * np.sin(y * 26.0)) < 0.022)
        paint_cloth(leg_stripe, secondary, rough=0.38, metal=0.25)
        leg_trim = tights & (np.abs(z - 0.01 * np.sin(y * 26.0)) < 0.008)
        paint_cloth(leg_trim, accent, rough=0.30, metal=0.45)
        # Knee pads + wrist wraps + boots
        kpads = (y > 0.26) & (y < 0.33) & (np.abs(x) < 0.20)
        paint_cloth(kpads, np.array([20, 22, 26], dtype=np.float32), rough=0.52, metal=0.05)
        wtape = (np.abs(x) > 0.35) & (y > 0.48) & (y < 0.56)
        paint_cloth(wtape, secondary, rough=0.72, metal=0.05)
        boots = y < 0.155
        paint_cloth(boots, np.array([22, 22, 26], dtype=np.float32), rough=0.30, metal=0.15)
        paint_cloth(boots & (y > 0.138), accent, rough=0.30, metal=0.40)

    elif gear == "singlet":
        # Full heavyweight wrestling singlet (torso + straps + upper thighs)
        body_s = (y > 0.39) & (y < 0.72) & (np.abs(x) < 0.18)
        straps = (y >= 0.72) & (y < 0.83) & (np.abs(x) > 0.045) & (np.abs(x) < 0.135)
        singlet = body_s | straps
        paint_cloth(singlet, primary, rough=0.50, metal=0.08)
        chest_stripe = body_s & (y > 0.61) & (y < 0.68)
        paint_cloth(chest_stripe, secondary, rough=0.40, metal=0.25)
        chest_accent = body_s & (np.abs(y - 0.645) < 0.012)
        paint_cloth(chest_accent, accent, rough=0.32, metal=0.45)
        kpads = (y > 0.255) & (y < 0.33) & (np.abs(x) < 0.20)
        paint_cloth(kpads, primary, rough=0.55, metal=0.05)
        wtape = (np.abs(x) > 0.36) & (y > 0.49) & (y < 0.56)
        paint_cloth(wtape, np.array([235, 235, 240], dtype=np.float32), rough=0.80, metal=0.0)
        boots = y < 0.20
        paint_cloth(boots, np.array([18, 20, 24], dtype=np.float32), rough=0.32, metal=0.12)
        paint_cloth(boots & (y > 0.18), secondary, rough=0.30, metal=0.35)

    elif gear in ("female_champion", "female_athletic", "female_armor"):
        # Realistic professional female wrestling athletic gear:
        # Structured athletic wrestling top + shoulder straps + fitted shorts/tights + kickpads/boots
        top = (y > 0.655) & (y < 0.755) & (np.abs(x) < 0.175)
        straps = (y >= 0.755) & (y < 0.825) & (np.abs(x) > 0.048) & (np.abs(x) < 0.105)
        paint_cloth(top | straps, primary, rough=0.42, metal=0.18 if gear != "female_athletic" else 0.08)
        top_trim = top & ((y < 0.670) | (np.abs(y - 0.745) < 0.009))
        paint_cloth(top_trim, secondary, rough=0.28, metal=0.55)
        if gear == "female_armor":
            bottom = (y > 0.18) & (y < 0.565) & (np.abs(x) < 0.19)
            paint_cloth(bottom, primary, rough=0.38, metal=0.24)
            paint_cloth(bottom & side_stripe, secondary, rough=0.30, metal=0.45)
        else:
            bottom = (y > 0.435) & (y < 0.560) & (np.abs(x) < 0.19)
            paint_cloth(bottom, primary, rough=0.44, metal=0.16)
            paint_cloth(bottom & waistband, secondary, rough=0.30, metal=0.55)
            paint_cloth(bottom & side_stripe, accent, rough=0.35, metal=0.35)
        # Knee pads + stylish tall wrestling boots + arm sleeves/wrist wraps
        kpads = (y > 0.255) & (y < 0.330) & (np.abs(x) < 0.19)
        paint_cloth(kpads, primary * 0.85, rough=0.48, metal=0.10)
        paint_cloth(kpads & (np.abs(y - 0.322) < 0.007), secondary, rough=0.30, metal=0.50)
        wtape = (np.abs(x) > 0.34) & (y > 0.48) & (y < 0.57)
        paint_cloth(wtape, secondary, rough=0.52, metal=0.20)
        boots = y < 0.215
        paint_cloth(boots, primary * 0.75, rough=0.28, metal=0.20)
        paint_cloth(boots & (y > 0.195), secondary, rough=0.26, metal=0.55)
        paint_cloth(boots & (z > 0.04) & (np.abs(np.abs(x) - 0.088) < 0.012), accent, rough=0.55, metal=0.1)

    elif gear == "referee":
        # Classic black-and-white vertical striped referee shirt + dark slacks + black shoes
        shirt = (y > 0.53) & (y < 0.83) & (np.abs(x) < 0.35)
        stripes = (np.floor((x + 0.5) * 38.0).astype(np.int32) % 2) == 0
        paint_cloth(shirt & stripes, np.array([242, 242, 246], dtype=np.float32), rough=0.72, metal=0.0)
        paint_cloth(shirt & ~stripes, np.array([18, 18, 22], dtype=np.float32), rough=0.72, metal=0.0)
        collar_r = (y > 0.805) & (y < 0.84) & (np.abs(x) < 0.11)
        paint_cloth(collar_r, np.array([18, 18, 22], dtype=np.float32), rough=0.70, metal=0.0)
        pants = (y > 0.07) & (y <= 0.535) & (np.abs(x) < 0.20)
        paint_cloth(pants, np.array([22, 24, 28], dtype=np.float32), rough=0.75, metal=0.0)
        shoes = y <= 0.075
        paint_cloth(shoes, np.array([14, 14, 16], dtype=np.float32), rough=0.30, metal=0.10)

    elif gear == "formal_suit":
        # Broadcast announcer / ringside manager formal suit
        jacket = (y > 0.48) & (y < 0.83) & (np.abs(x) < 0.42)
        paint_cloth(jacket, primary, rough=0.68, metal=0.05)
        shirt_v = (y > 0.64) & (y < 0.82) & (z > 0.04) & (np.abs(x) < (y - 0.62) * 0.42)
        paint_cloth(shirt_v, accent, rough=0.72, metal=0.0)
        tie = (y > 0.58) & (y < 0.80) & (z > 0.045) & (np.abs(x) < 0.018)
        paint_cloth(tie, secondary, rough=0.40, metal=0.25)
        pants = (y > 0.07) & (y <= 0.49) & (np.abs(x) < 0.20)
        paint_cloth(pants, primary * 0.90, rough=0.70, metal=0.04)
        shoes = y <= 0.075
        paint_cloth(shoes, np.array([18, 16, 16], dtype=np.float32), rough=0.25, metal=0.15)

    # Sole of boots dark rubber
    sole = y < 0.016
    paint_cloth(sole, np.array([14, 14, 16], dtype=np.float32), rough=0.85, metal=0.0)

    albedo_u8 = np.clip(albedo, 0, 255).astype(np.uint8)
    # glTF metallicRoughnessTexture uses G = roughness, B = metallic
    mr_u8 = np.zeros((tex_size, tex_size, 3), dtype=np.uint8)
    mr_u8[:, :, 0] = 255  # AO placeholder
    mr_u8[:, :, 1] = np.clip(roughness * 255.0, 0, 255).astype(np.uint8)
    mr_u8[:, :, 2] = np.clip(metallic * 255.0, 0, 255).astype(np.uint8)

    albedo_img = Image.fromarray(albedo_u8, mode="RGB")
    mr_img = Image.fromarray(mr_u8, mode="RGB").resize((tex_size // 2, tex_size // 2), Image.BILINEAR)
    return albedo_img, mr_img


def generate_hair_geometry(positions: np.ndarray, hair_style: str, hair_color: list, head_bone_idx: int):
    """
    Create realistic 3D hair volume mesh extruded directly from the character's scalp
    so wrestlers have unmistakable, athletic, realistic hair silhouettes (never bald spheres).
    Returns (verts, normals, uvs, tris, joints, weights) or None.
    """
    min_y = positions[:, 1].min()
    max_y = positions[:, 1].max()
    h = max(max_y - min_y, 1e-5)
    yn = (positions[:, 1] - min_y) / h

    # Center of head
    head_mask = yn > 0.87
    head_pts = positions[head_mask]
    hc = head_pts.mean(axis=0)
    hc[1] = min_y + 0.935 * h
    rx = float(np.percentile(np.abs(head_pts[:, 0] - hc[0]), 95)) * 1.06
    ry = 0.068 * h
    rz = float(np.percentile(np.abs(head_pts[:, 2] - hc[2]), 95)) * 1.06

    if hair_style == "buzz":
        # Tight athletic skullcap hair shell
        return build_hair_shell(hc, rx * 1.03, ry * 0.98, rz * 1.03, head_bone_idx, style="buzz")
    elif hair_style == "fade":
        return build_hair_shell(hc, rx * 1.04, ry * 1.12, rz * 1.04, head_bone_idx, style="fade")
    elif hair_style == "mohawk":
        return build_hair_shell(hc, rx * 1.02, ry * 1.35, rz * 1.06, head_bone_idx, style="mohawk")
    elif hair_style in ("short_parted", "slicked_back", "spiky_mid"):
        return build_hair_shell(hc, rx * 1.08, ry * 1.15, rz * 1.10, head_bone_idx, style=hair_style)
    elif hair_style in ("long_flowing", "long_wavy", "bob_cut", "ponytail"):
        return build_hair_shell(hc, rx * 1.12, ry * 1.12, rz * 1.14, head_bone_idx, style=hair_style)
    return build_hair_shell(hc, rx * 1.05, ry * 1.08, rz * 1.06, head_bone_idx, style="short_parted")


def build_hair_shell(hc: np.ndarray, rx: float, ry: float, rz: float, head_bone_idx: int, style: str):
    """Build realistic sculpted 3D hair geometry sitting cleanly above the forehead/eyebrows."""
    rings = 14
    segs = 24
    verts = []
    uvs = []
    tris = []

    # Fit hair snugly onto cranium above the hairline
    hx = hc[0]
    hy = hc[1] + ry * 0.03
    hz = hc[2] - rz * 0.09

    for r in range(rings + 1):
        v = r / rings  # 0 (crown) -> 1 (hair ends)
        for s in range(segs):
            u = s / segs
            phi = u * 2.0 * math.pi  # 0=+X, pi/2=+Z (front forehead), 3pi/2=-Z (back of head)
            front_amt = max(0.0, math.sin(phi))  # 1 at dead center forehead
            back_amt = max(0.0, -math.sin(phi))  # 1 at back of skull

            # Max polar angle from crown: short at forehead (hairline above brows), deeper at back/nape
            max_theta = math.pi * (0.29 * front_amt + 0.56 * (1.0 - front_amt) + 0.10 * back_amt)
            theta = v * max_theta

            sin_t = math.sin(theta)
            cos_t = math.cos(theta)
            dx = math.cos(phi) * sin_t * rx * 0.96
            dz = math.sin(phi) * sin_t * rz * 0.96
            dy = cos_t * ry * 0.72

            if style == "buzz":
                dx *= 0.97
                dz *= 0.97
                dy *= 0.96
            elif style == "mohawk":
                dx *= 0.24
                if v < 0.7:
                    dy += (1.0 - v * 0.5) * 0.042
            elif style == "spiky_mid":
                spike = 0.016 * abs(math.sin(phi * 7.0 + v * 4.0)) * (1.0 - v * 0.4)
                dy += spike
            elif style == "slicked_back":
                dz -= v * 0.022
                dy += (1.0 - v) * 0.014
            elif style == "bob_cut":
                if front_amt < 0.35 and v > 0.55:
                    drop = (v - 0.55) / 0.45
                    dy -= drop * 0.13
                    dx *= 1.05
                    dz -= drop * 0.02
            elif style in ("long_flowing", "long_wavy"):
                if front_amt < 0.30 and v > 0.52:
                    drop = (v - 0.52) / 0.48
                    wave = 0.010 * math.sin(drop * 8.0 + phi * 4.0) if style == "long_wavy" else 0.004 * math.sin(phi * 5.0)
                    dy -= drop * 0.30
                    dz -= drop * 0.055 + wave
                    dx *= 1.06 + 0.08 * drop
            elif style == "ponytail":
                if back_amt > 0.35 and v > 0.55:
                    drop = (v - 0.55) / 0.45
                    dx *= max(0.22, 1.0 - drop * 0.74)
                    dz -= 0.04 + drop * 0.05
                    dy -= drop * 0.26

            strand = 0.0025 * math.sin(phi * 20.0 + v * 5.0)
            verts.append([hx + dx + strand, hy + dy, hz + dz])
            uvs.append([u, v])

    for r in range(rings):
        for s in range(segs):
            s_next = (s + 1) % segs
            a = r * segs + s
            b = r * segs + s_next
            c = (r + 1) * segs + s_next
            d = (r + 1) * segs + s
            tris.append((a, b, c))
            tris.append((a, c, d))

    verts_np = np.array(verts, dtype=np.float32)
    uvs_np = np.array(uvs, dtype=np.float32)
    tris_np = np.array(tris, dtype=np.uint32)
    normals_np = compute_vertex_normals(verts_np, tris_np)

    n = len(verts_np)
    joints_np = np.zeros((n, 4), dtype=np.uint8)
    joints_np[:, 0] = head_bone_idx
    weights_np = np.zeros((n, 4), dtype=np.float32)
    weights_np[:, 0] = 1.0
    return verts_np, normals_np, uvs_np, tris_np, joints_np, weights_np


def pack_glb(
    out_path: Path,
    body_data: tuple,
    hair_data: tuple,
    albedo_img: Image.Image,
    mr_img: Image.Image,
    hair_color: list,
    bone_world_pos: dict,
    bone_parent: dict,
):
    """Write a complete, spec-compliant glTF 2.0 binary (.glb) with SkinnedMesh + 23-bone rig + PBR textures."""
    pos, norm, uv, tris, joints, weights = body_data
    h_pos, h_norm, h_uv, h_tris, h_joints, h_weights = hair_data

    # Encode textures as compact high-quality JPEG (albedo) and PNG (metallicRoughness)
    alb_buf = io.BytesIO()
    albedo_img.save(alb_buf, format="JPEG", quality=88, optimize=True)
    alb_bytes = alb_buf.getvalue()

    mr_buf = io.BytesIO()
    mr_img.save(mr_buf, format="PNG", optimize=True)
    mr_bytes = mr_buf.getvalue()

    # Build inverse bind matrices (column-major 4x4 float32 for each bone)
    ibms = []
    for b in CORE_BONES:
        wx, wy, wz = bone_world_pos[b]
        # Translation matrix T(-w) in column-major order
        m = [
            1.0, 0.0, 0.0, 0.0,
            0.0, 1.0, 0.0, 0.0,
            0.0, 0.0, 1.0, 0.0,
            float(-wx), float(-wy), float(-wz), 1.0,
        ]
        ibms.append(m)
    ibm_np = np.array(ibms, dtype=np.float32)

    bin_chunks = bytearray()
    buffer_views = []
    accessors = []

    def add_view(raw: bytes, target=None):
        while len(bin_chunks) % 4 != 0:
            bin_chunks.append(0)
        offset = len(bin_chunks)
        bin_chunks.extend(raw)
        bv = {"buffer": 0, "byteOffset": offset, "byteLength": len(raw)}
        if target is not None:
            bv["target"] = target
        idx = len(buffer_views)
        buffer_views.append(bv)
        return idx

    def add_accessor(arr: np.ndarray, comp_type: int, acc_type: str, target=None, include_bounds=False):
        bv = add_view(arr.tobytes(), target=target)
        acc = {
            "bufferView": bv,
            "componentType": comp_type,
            "count": int(arr.shape[0]),
            "type": acc_type,
        }
        if include_bounds:
            acc["min"] = [float(x) for x in arr.min(axis=0)]
            acc["max"] = [float(x) for x in arr.max(axis=0)]
        idx = len(accessors)
        accessors.append(acc)
        return idx

    # Flip V for glTF (glTF UV origin is top-left)
    uv_gl = uv.copy()
    uv_gl[:, 1] = 1.0 - uv_gl[:, 1]

    # Body accessors
    acc_pos = add_accessor(pos.astype(np.float32), 5126, "VEC3", 34962, True)
    acc_norm = add_accessor(norm.astype(np.float32), 5126, "VEC3", 34962)
    acc_uv = add_accessor(uv_gl.astype(np.float32), 5126, "VEC2", 34962)
    acc_joints = add_accessor(joints.astype(np.uint8), 5121, "VEC4", 34962)
    acc_weights = add_accessor(weights.astype(np.float32), 5126, "VEC4", 34962)
    acc_idx = add_accessor(tris.reshape(-1).astype(np.uint32), 5125, "SCALAR", 34963)

    # Hair accessors
    acc_h_pos = add_accessor(h_pos.astype(np.float32), 5126, "VEC3", 34962, True)
    acc_h_norm = add_accessor(h_norm.astype(np.float32), 5126, "VEC3", 34962)
    acc_h_uv = add_accessor(h_uv.astype(np.float32), 5126, "VEC2", 34962)
    acc_h_joints = add_accessor(h_joints.astype(np.uint8), 5121, "VEC4", 34962)
    acc_h_weights = add_accessor(h_weights.astype(np.float32), 5126, "VEC4", 34962)
    acc_h_idx = add_accessor(h_tris.reshape(-1).astype(np.uint32), 5125, "SCALAR", 34963)

    # IBM accessor
    acc_ibm = add_accessor(ibm_np, 5126, "MAT4")

    # Embedded image views
    bv_alb = add_view(alb_bytes)
    bv_mr = add_view(mr_bytes)

    # Nodes: 0..22 = skeleton bones, 23 = WrestlerRoot (contains mesh + Root bone)
    nodes = []
    children_map = {b: [] for b in CORE_BONES}
    for i, b in enumerate(CORE_BONES):
        p = bone_parent[b]
        if p and p in children_map:
            children_map[p].append(i)

    for i, b in enumerate(CORE_BONES):
        p = bone_parent[b]
        if p and p in bone_world_pos:
            rel = bone_world_pos[b] - bone_world_pos[p]
        else:
            rel = bone_world_pos[b]
        node = {
            "name": b,
            "translation": [float(rel[0]), float(rel[1]), float(rel[2])],
        }
        if children_map[b]:
            node["children"] = children_map[b]
        nodes.append(node)

    mesh_node_idx = len(nodes)
    nodes.append({"name": "WrestlerMesh", "mesh": 0, "skin": 0})
    root_wrapper_idx = len(nodes)
    nodes.append({"name": "CharacterRoot", "children": [0, mesh_node_idx]})

    hc_srgb = [round((c / 255.0) ** 2.2, 4) for c in hair_color]

    gltf = {
        "asset": {"version": "2.0", "generator": "IronCrownAssetPipeline 1.0 (CC0 MakeHuman Base)"},
        "scene": 0,
        "scenes": [{"name": "WrestlerScene", "nodes": [root_wrapper_idx]}],
        "nodes": nodes,
        "skins": [
            {
                "name": "WrestlerRig",
                "inverseBindMatrices": acc_ibm,
                "skeleton": 0,
                "joints": list(range(len(CORE_BONES))),
            }
        ],
        "meshes": [
            {
                "name": "WrestlerBodyAndHair",
                "primitives": [
                    {
                        "attributes": {
                            "POSITION": acc_pos,
                            "NORMAL": acc_norm,
                            "TEXCOORD_0": acc_uv,
                            "JOINTS_0": acc_joints,
                            "WEIGHTS_0": acc_weights,
                        },
                        "indices": acc_idx,
                        "material": 0,
                    },
                    {
                        "attributes": {
                            "POSITION": acc_h_pos,
                            "NORMAL": acc_h_norm,
                            "TEXCOORD_0": acc_h_uv,
                            "JOINTS_0": acc_h_joints,
                            "WEIGHTS_0": acc_h_weights,
                        },
                        "indices": acc_h_idx,
                        "material": 1,
                    },
                ],
            }
        ],
        "materials": [
            {
                "name": "SkinAndGearPBR",
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": 0},
                    "metallicRoughnessTexture": {"index": 1},
                    "metallicFactor": 1.0,
                    "roughnessFactor": 1.0,
                },
            },
            {
                "name": "HairPBR",
                "pbrMetallicRoughness": {
                    "baseColorFactor": [hc_srgb[0], hc_srgb[1], hc_srgb[2], 1.0],
                    "metallicFactor": 0.05,
                    "roughnessFactor": 0.68,
                },
                "doubleSided": True,
            },
        ],
        "textures": [
            {"sampler": 0, "source": 0},
            {"sampler": 0, "source": 1},
        ],
        "samplers": [
            {"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}
        ],
        "images": [
            {"bufferView": bv_alb, "mimeType": "image/jpeg"},
            {"bufferView": bv_mr, "mimeType": "image/png"},
        ],
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_chunks)}],
    }

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "
    while len(bin_chunks) % 4 != 0:
        bin_chunks.append(0)

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_chunks)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total_len))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(bin_chunks), 0x004E4942))
        f.write(bin_chunks)


def generate_arena_textures():
    """Generate genuine high-res PBR arena textures (ring canvas, apron banner, turnbuckle, steel, crowd)."""
    OUT_TEXTURES.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(42)

    # 1. Ring Canvas (1024x1024 woven canvas with Iron Crown center emblem & scuff wear)
    sz = 1024
    canvas = np.full((sz, sz, 3), [212, 214, 218], dtype=np.float32)
    weave = (np.sin(np.arange(sz)[:, None] * 1.4) + np.sin(np.arange(sz)[None, :] * 1.4)) * 3.5
    noise = rng.normal(0, 4.5, (sz, sz, 1))
    canvas += weave[:, :, None] + noise
    # Radial center scuffs from wrestling boots
    yy, xx = np.mgrid[0:sz, 0:sz]
    dist = np.sqrt((xx - sz / 2) ** 2 + (yy - sz / 2) ** 2) / (sz / 2)
    scuff = np.exp(-((dist - 0.15) / 0.45) ** 2) * 14.0
    canvas -= scuff[:, :, None]
    img = Image.fromarray(np.clip(canvas, 0, 255).astype(np.uint8))
    draw = ImageDraw.Draw(img)
    # Outer metallic border & Iron Crown ring center logo
    draw.rectangle([28, 28, sz - 28, sz - 28], outline=(38, 42, 52), width=12)
    draw.rectangle([48, 48, sz - 48, sz - 48], outline=(196, 158, 44), width=5)
    cx, cy = sz // 2, sz // 2
    draw.ellipse([cx - 190, cy - 190, cx + 190, cy + 190], outline=(185, 145, 38), width=14)
    draw.ellipse([cx - 160, cy - 160, cx + 160, cy + 160], outline=(24, 28, 38), width=8)
    # Crown polygon
    crown_pts = [
        (cx - 95, cy + 45), (cx - 110, cy - 45), (cx - 48, cy + 5),
        (cx, cy - 75), (cx + 48, cy + 5), (cx + 110, cy - 45), (cx + 95, cy + 45)
    ]
    draw.polygon(crown_pts, fill=(198, 158, 44), outline=(28, 26, 24))
    draw.rectangle([cx - 98, cy + 48, cx + 98, cy + 66], fill=(24, 28, 38))
    img.save(OUT_TEXTURES / "ring_canvas.jpg", quality=90, optimize=True)

    # 2. Ring Apron Banner (1024x256)
    apron = Image.new("RGB", (1024, 256), (14, 16, 24))
    ad = ImageDraw.Draw(apron)
    ad.rectangle([0, 0, 1024, 22], fill=(212, 175, 55))
    ad.rectangle([0, 234, 1024, 256], fill=(158, 22, 30))
    for i in range(0, 1024, 64):
        ad.line([(i, 22), (i + 32, 234)], fill=(24, 28, 40), width=4)
    # Gold chevron frame
    ad.polygon([(380, 52), (644, 52), (684, 128), (644, 204), (380, 204), (340, 128)], fill=(22, 24, 34), outline=(212, 175, 55))
    # Crown emblem in apron center
    cx, cy = 512, 128
    ad.polygon([(cx - 56, cy + 28), (cx - 64, cy - 26), (cx - 26, cy + 4), (cx, cy - 44), (cx + 26, cy + 4), (cx + 64, cy - 26), (cx + 56, cy + 28)], fill=(212, 175, 55))
    apron.save(OUT_TEXTURES / "ring_apron.jpg", quality=90, optimize=True)

    # 3. Arena Floor Mats (512x512 dark rubberized ringside mat)
    mat = np.full((512, 512, 3), [28, 30, 36], dtype=np.float32) + rng.normal(0, 4.0, (512, 512, 1))
    mat[::64, :, :] *= 0.72
    mat[:, ::64, :] *= 0.72
    Image.fromarray(np.clip(mat, 0, 255).astype(np.uint8)).save(OUT_TEXTURES / "ringside_mat.jpg", quality=88)


def main():
    t_start = time.time()
    roster = json.load(open(ROSTER_PATH, "r", encoding="utf-8"))
    all_chars = roster["wrestlers"] + roster["officials"]

    print(f"Parsing MakeHuman CC0 base.obj...")
    base_verts, orig_v_of_new, uvs, tris = parse_base_obj(CACHE / "base.obj")
    num_orig_v = len(base_verts)
    bone_pos_base, bone_parent, orig_joints, orig_weights = load_rig_and_weights(num_orig_v)

    body_base_pos = base_verts[orig_v_of_new]
    body_joints = orig_joints[orig_v_of_new]
    body_weights = orig_weights[orig_v_of_new]

    # Preload macrodetails morph targets
    target_names = [
        "caucasian-male-young", "african-male-young", "asian-male-young",
        "caucasian-female-young", "african-female-young", "asian-female-young",
        "universal-male-young-maxmuscle-averageweight",
        "universal-male-young-maxmuscle-maxweight",
        "universal-male-young-averagemuscle-minweight",
        "universal-female-young-maxmuscle-averageweight",
        "universal-female-young-averagemuscle-minweight",
    ]
    targets = {n: load_target(n, num_orig_v) for n in target_names}

    # Build/load 3D-to-UV projection cache (1024x1024)
    pos_map, norm_map, _ = build_uv_lookup(body_base_pos, uvs, tris, tex_size=1024)

    face_ref_path = CACHE / "textures" / "mpfb_face.jpg"
    face_ref = None
    if face_ref_path.exists():
        face_ref = np.array(Image.open(face_ref_path).convert("RGB").resize((1024, 1024)), dtype=np.float32)

    OUT_MODELS.mkdir(parents=True, exist_ok=True)
    HD_PACK_DIR.mkdir(parents=True, exist_ok=True)

    manifest = {"models": [], "textures": [], "hd_pack": []}

    for idx, ch in enumerate(all_chars):
        cid = ch["id"]
        app = ch["appearance"]
        gender = ch["gender"]
        eth = app["ethnicity"]
        muscle = float(app.get("muscle", 0.75))
        weight = float(app.get("weight", 0.45))
        target_height_m = float(ch.get("heightCm", 185)) / 100.0

        # Apply anatomical CC0 morph targets
        v_morphed = base_verts.copy()
        eth_key = f"{eth}-{gender}-young"
        if eth_key in targets:
            v_morphed += targets[eth_key]

        if gender == "male":
            if weight >= 0.62:
                w_blend = min(1.0, (weight - 0.5) * 1.8)
                v_morphed += targets["universal-male-young-maxmuscle-maxweight"] * w_blend
                v_morphed += targets["universal-male-young-maxmuscle-averageweight"] * (1.0 - w_blend) * muscle
            elif weight <= 0.34:
                v_morphed += targets["universal-male-young-averagemuscle-minweight"] * (0.45 - weight) * 1.8
                v_morphed += targets["universal-male-young-maxmuscle-averageweight"] * muscle * 0.75
            else:
                v_morphed += targets["universal-male-young-maxmuscle-averageweight"] * muscle
        else:
            if weight <= 0.30:
                v_morphed += targets["universal-female-young-averagemuscle-minweight"] * (0.38 - weight) * 2.0
            v_morphed += targets["universal-female-young-maxmuscle-averageweight"] * muscle * 0.9

        body_pos = v_morphed[orig_v_of_new]
        raw_min_y = float(body_pos[:, 1].min())
        raw_max_y = float(body_pos[:, 1].max())
        raw_h = max(raw_max_y - raw_min_y, 0.5)
        scale = target_height_m / raw_h

        # Scale uniformly to real wrestler height and plant feet at Y=0
        body_pos = body_pos * scale
        y_shift = -float(body_pos[:, 1].min())
        body_pos[:, 1] += y_shift

        # Scale & align 23 skeleton bones identically
        bone_world = {}
        for b, bp in bone_pos_base.items():
            if b == "Root":
                bone_world[b] = np.array([0.0, 0.0, 0.0], dtype=np.float32)
            else:
                bone_world[b] = np.array([bp[0] * scale, bp[1] * scale + y_shift, bp[2] * scale], dtype=np.float32)

        body_normals = compute_vertex_normals(body_pos, tris)
        hair_data = generate_hair_geometry(body_pos, app["hairStyle"], app["hairColor"], BONE_INDEX["head"])
        albedo_img, mr_img = synthesize_character_textures(ch, pos_map, norm_map, face_ref, tex_size=1024)

        glb_path = OUT_MODELS / f"{cid}.glb"
        pack_glb(
            glb_path,
            (body_pos, body_normals, uvs, tris, body_joints, body_weights),
            hair_data,
            albedo_img,
            mr_img,
            app["hairColor"],
            bone_world,
            bone_parent,
        )
        size_kb = glb_path.stat().st_size / 1024.0
        manifest["models"].append({
            "id": cid,
            "file": f"assets/models/{cid}.glb",
            "bytes": glb_path.stat().st_size,
            "triangles": int(len(tris) + len(hair_data[3])),
            "bones": len(CORE_BONES),
        })
        print(f"  [{idx+1:02d}/{len(all_chars)}] Built {cid}.glb ({size_kb:.1f} KB, {len(tris)+len(hair_data[3])} tris, {len(CORE_BONES)} bones)")

    # Generate Arena PBR textures
    generate_arena_textures()
    for p in sorted(OUT_TEXTURES.glob("*.jpg")):
        manifest["textures"].append({"file": f"assets/textures/{p.name}", "bytes": p.stat().st_size})

    # Write asset manifest
    manifest_path = ROOT / "public" / "assets" / "manifest.json"
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)

    total_mb = sum(m["bytes"] for m in manifest["models"]) / (1024 * 1024)
    print(f"\nDONE! Built {len(all_chars)} photorealistic rigged GLB characters ({total_mb:.2f} MB total) in {time.time() - t_start:.1f}s")


if __name__ == "__main__":
    main()
