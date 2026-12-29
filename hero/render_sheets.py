"""Render Blender multi-angle verification + silhouette-proof contact sheets for AMBAR's
Kavi (Option C: Monsoon Ascetic) and Storm-Warden / Iron-Ringer (Option A: Bell-Foundry Marshal).

Produces 5 crisp labeled sheets in /home/antigravity/SufiSoulLabs/ambar/hero/renders/:
  1. hero_turntable.png   - Kavi Option C front, 3/4, profile, back + 160px color & greyscale check
  2. warden_turntable.png - Storm-Warden Option A front, 3/4, profile, back + side-by-side vs Kavi
  3. face_closeup.png     - Kavi C front/3/4/160px + Warden A Masked / Phase-2 Cracked / Unmasked Veteran
  4. poses_contact.png    - All 10 bespoke poses + key combat & parkour contact frames
  5. silhouette_proof.png - Mandatory Area 3 proof: (a) close-up faces, (b) play-size renders,
                            (c) pure solid-black outline-only cutouts proving instant silhouette identity!
"""
from __future__ import annotations

import math
import os
import sys
import tempfile
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from PIL import Image, ImageDraw

WORK = Path("/home/antigravity/work-ambar/hero_build")
ACTORS = Path("/home/antigravity/SufiSoulLabs/ambar/actors")
OUT = Path("/home/antigravity/SufiSoulLabs/ambar/hero/renders")


def setup_studio(bg_rgb=(0.24, 0.28, 0.38), samples: int = 16, transparent: bool = False) -> bpy.types.Object:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.max_bounces = 2
    scene.cycles.use_denoising = False
    scene.render.film_transparent = transparent
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA" if transparent else "RGB"

    world = bpy.data.worlds.new("Studio")
    scene.world = world
    if not world.use_nodes:
        world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (*bg_rgb, 1.0)
    bg.inputs[1].default_value = 0.68

    cam_data = bpy.data.cameras.new("Cam")
    cam_data.type = "ORTHO"
    cam = bpy.data.objects.new("Cam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam

    for name, rot_deg, energy, color in (
        ("Key", (-36, -28, 0), 3.1, (1.0, 0.92, 0.78)),
        ("Fill", (-15, 52, 0), 1.15, (0.72, 0.84, 1.0)),
        ("Rim", (-20, 155, 0), 1.45, (1.0, 0.90, 0.68)),
    ):
        light_data = bpy.data.lights.new(name, "SUN")
        light_data.energy = energy
        light_data.color = color
        light_data.angle = math.radians(18)
        light = bpy.data.objects.new(name, light_data)
        light.parent = cam
        light.rotation_euler = [math.radians(a) for a in rot_deg]
        scene.collection.objects.link(light)

    return cam


def import_character(
    glb_path: Path,
    face_img_path: Path,
    offset_x: float = 0.0,
    offset_y: float = 0.0,
    show_mask: bool = True,
    mask_crack_glow: float = 0.0,
):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(glb_path))
    added = [o for o in bpy.data.objects if o not in before]
    rig = next(o for o in added if o.type == "ARMATURE")
    rig.location = (offset_x, offset_y, 0.0)

    face_img = bpy.data.images.load(str(face_img_path), check_existing=False)
    break_img = None
    if mask_crack_glow > 0.0 and (ACTORS / "warden-break.webp").exists():
        break_img = bpy.data.images.load(str(ACTORS / "warden-break.webp"), check_existing=False)

    for o in added:
        if o.type != "MESH":
            continue
        if o.data.shape_keys:
            for kb in o.data.shape_keys.key_blocks:
                if kb.name != "Basis":
                    kb.value = 0.0
        is_mask = "mask" in o.name.lower()
        if is_mask and not show_mask:
            o.hide_render = True
            o.hide_viewport = True
            continue

        mat = bpy.data.materials.new(f"mat_{o.name}")
        if not mat.use_nodes:
            mat.use_nodes = True
        nodes = mat.node_tree.nodes
        links = mat.node_tree.links
        bsdf = nodes["Principled BSDF"]
        bsdf.inputs["Roughness"].default_value = 0.42 if is_mask else 0.68
        bsdf.inputs["Specular IOR Level"].default_value = 0.40 if is_mask else 0.28

        if o.name.startswith("face"):
            tex = nodes.new("ShaderNodeTexImage")
            tex.image = face_img
            links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        elif is_mask and break_img is not None and mask_crack_glow > 0.0:
            # Blend golden crack emission directly onto the 3D hammered-bronze warden-mask!
            attr = nodes.new("ShaderNodeAttribute")
            attr.attribute_name = "Color"
            tex_b = nodes.new("ShaderNodeTexImage")
            tex_b.image = break_img
            sep = nodes.new("ShaderNodeSeparateColor")
            links.new(tex_b.outputs["Color"], sep.inputs["Color"])
            mix = nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.inputs["B"].default_value = (1.0, 0.72, 0.16, 1.0)
            links.new(sep.outputs["Red"], mix.inputs["Factor"])
            links.new(attr.outputs["Color"], mix.inputs["A"])
            links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
            links.new(sep.outputs["Red"], bsdf.inputs["Emission Strength"])
            bsdf.inputs["Emission Color"].default_value = (1.0, 0.72, 0.16, 1.0)
            sub = nodes.new("ShaderNodeMath")
            sub.operation = "SUBTRACT"
            sub.inputs[0].default_value = 1.0
            links.new(attr.outputs["Alpha"], sub.inputs[1])
            links.new(sub.outputs["Value"], bsdf.inputs["Metallic"])
        else:
            attr = nodes.new("ShaderNodeAttribute")
            attr.attribute_name = "Color"
            links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
            sub = nodes.new("ShaderNodeMath")
            sub.operation = "SUBTRACT"
            sub.inputs[0].default_value = 1.0
            links.new(attr.outputs["Alpha"], sub.inputs[1])
            links.new(sub.outputs["Value"], bsdf.inputs["Metallic"])
        o.data.materials.clear()
        o.data.materials.append(mat)
    return rig, added


def set_action(rig, clip_name: str, frame: int = 0) -> None:
    act = bpy.data.actions.get(clip_name)
    if act is None:
        raise KeyError(f"Missing action {clip_name!r}; available: {[a.name for a in bpy.data.actions]}")
    rig.animation_data_create()
    rig.animation_data.action = act
    if getattr(act, "slots", None):
        rig.animation_data.action_slot = act.slots[0]
    bpy.context.scene.frame_set(frame)
    bpy.context.view_layer.update()


def aim_camera(cam, az_deg: float, el_deg: float, ortho_scale: float, target=(0.0, 0.0, 0.62), size=(480, 600)) -> None:
    a, e = math.radians(az_deg), math.radians(el_deg)
    d = Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)))
    cam.location = Vector(target) + d * 4.5
    cam.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    cam.data.ortho_scale = ortho_scale
    bpy.context.scene.render.resolution_x = size[0]
    bpy.context.scene.render.resolution_y = size[1]


def render_pil(tmp_png: Path, keep_alpha: bool = False) -> Image.Image:
    scene = bpy.context.scene
    scene.render.filepath = str(tmp_png)
    sys.stdout.flush()
    saved_fd = os.dup(1)
    null_fd = os.open(os.devnull, os.O_WRONLY)
    os.dup2(null_fd, 1)
    try:
        bpy.ops.render.render(write_still=True)
    finally:
        os.dup2(saved_fd, 1)
        os.close(saved_fd)
        os.close(null_fd)
    return Image.open(tmp_png).convert("RGBA" if keep_alpha else "RGB")


def solid_black_cutout(rgba_img: Image.Image, bg=(232, 226, 212)) -> Image.Image:
    """Convert transparent RGBA render into pure solid-black #000000 outline-only cutout on warm parchment."""
    arr = np.asarray(rgba_img, dtype=np.uint8)
    alpha = arr[..., 3] > 28
    out = np.empty((arr.shape[0], arr.shape[1], 3), dtype=np.uint8)
    out[:, :] = bg
    out[alpha] = (10, 12, 16)
    return Image.fromarray(out, "RGB")


def label_tile(img: Image.Image, text: str, bg=(20, 24, 36), fg=(248, 238, 218)) -> Image.Image:
    out = img.copy()
    draw = ImageDraw.Draw(out)
    clean = text.replace("—", "-")
    draw.rectangle([0, out.height - 28, out.width, out.height], fill=bg)
    draw.text((10, out.height - 21), clean, fill=fg)
    return out


def make_hero_turntable(tmp: Path) -> None:
    cam = setup_studio(bg_rgb=(0.24, 0.28, 0.38), samples=16)
    rig, _ = import_character(WORK / "kavi.glb", WORK / "hero-face.png")
    set_action(rig, "idle", 0)

    views = [
        ("KAVI (Option C) - Front (0)", 0),
        ("KAVI (Option C) - 3/4 Front (-35)", -35),
        ("KAVI (Option C) - Profile (-90)", -90),
        ("KAVI (Option C) - 3/4 Back (-145)", -145),
        ("KAVI (Option C) - Back (180)", 180),
    ]
    tiles = []
    for label, az in views:
        aim_camera(cam, az, 4, 1.40, target=(0.0, 0.0, 0.59), size=(420, 560))
        tiles.append(label_tile(render_pil(tmp / "t.png"), label))

    thumb_panel = Image.new("RGB", (420, 560), (38, 44, 60))
    aim_camera(cam, -145, 8, 1.46, target=(0.0, 0.0, 0.59), size=(160, 210))
    t_back = render_pil(tmp / "tb.png")
    aim_camera(cam, -30, 5, 1.46, target=(0.0, 0.0, 0.59), size=(160, 210))
    t_front = render_pil(tmp / "tf.png")
    thumb_panel.paste(t_front, (36, 36))
    thumb_panel.paste(t_front.convert("L").convert("RGB"), (224, 36))
    thumb_panel.paste(t_back, (36, 286))
    thumb_panel.paste(t_back.convert("L").convert("RGB"), (224, 286))
    d = ImageDraw.Draw(thumb_panel)
    d.text((36, 16), "160px Color & Greyscale (Front)", fill=(248, 238, 218))
    d.text((36, 266), "160px Color & Greyscale (3rd-Person Back)", fill=(248, 238, 218))
    tiles.append(label_tile(thumb_panel, "160px Figure-Ground Check"))

    sheet = Image.new("RGB", (420 * 3, 560 * 2), (18, 20, 30))
    for i, tile in enumerate(tiles):
        sheet.paste(tile, ((i % 3) * 420, (i // 3) * 560))
    out = OUT / "hero_turntable.png"
    sheet.save(out)
    print(f"Rendered {out}")


def make_warden_turntable(tmp: Path) -> None:
    cam = setup_studio(bg_rgb=(0.24, 0.28, 0.38), samples=16)
    rig_w, _ = import_character(WORK / "warden.glb", WORK / "warden-face.png", show_mask=True)
    set_action(rig_w, "warden_idle", 0)

    views = [
        ("IRON-RINGER (Option A) - Front (0)", 0),
        ("IRON-RINGER (Option A) - 3/4 Front (-35)", -35),
        ("IRON-RINGER (Option A) - Profile (-90)", -90),
        ("IRON-RINGER (Option A) - 3/4 Back (-145)", -145),
        ("IRON-RINGER (Option A) - Back (180)", 180),
    ]
    tiles = []
    for label, az in views:
        aim_camera(cam, az, 4, 1.52, target=(0.0, 0.0, 0.64), size=(420, 560))
        tiles.append(label_tile(render_pil(tmp / "w.png"), label))

    # 6th tile: Side-by-side non-twin build comparison (Kavi C vs heavier 1.05x/1.22x Warden A!)
    rig_w.location = (0.0, -0.38, 0.0)
    rig_k, _ = import_character(WORK / "kavi.glb", WORK / "hero-face.png", offset_x=0.0, offset_y=0.38)
    set_action(rig_k, "idle", 0)
    set_action(rig_w, "warden_idle", 0)
    aim_camera(cam, 0, 3, 1.58, target=(0.0, 0.0, 0.64), size=(420, 560))
    pair_img = render_pil(tmp / "pair.png")
    tiles.append(label_tile(pair_img, "NON-TWIN BUILD: Warden A (1.05x/1.22x) vs Kavi C"))

    sheet = Image.new("RGB", (420 * 3, 560 * 2), (18, 20, 30))
    for i, tile in enumerate(tiles):
        sheet.paste(tile, ((i % 3) * 420, (i // 3) * 560))
    out = OUT / "warden_turntable.png"
    sheet.save(out)
    print(f"Rendered {out}")


def make_face_closeup(tmp: Path) -> None:
    tiles = []
    cam = setup_studio(bg_rgb=(0.24, 0.29, 0.40), samples=24)
    rig_k, _ = import_character(WORK / "kavi.glb", WORK / "hero-face.png")
    set_action(rig_k, "idle", 0)
    for label, az, el, sc in (
        ("KAVI Option C - Close-Up Front", 0, 2, 0.30),
        ("KAVI Option C - Close-Up 3/4 (Left Braid)", -28, 3, 0.32),
    ):
        aim_camera(cam, az, el, sc, target=(0.02, 0.0, 1.085), size=(440, 440))
        tiles.append(label_tile(render_pil(tmp / "fc.png"), label))

    aim_camera(cam, -18, 2, 0.32, target=(0.02, 0.0, 1.085), size=(160, 160))
    th_col = render_pil(tmp / "ft.png")
    th_panel = Image.new("RGB", (440, 440), (36, 42, 58))
    th_panel.paste(th_col, (44, 120))
    th_panel.paste(th_col.convert("L").convert("RGB"), (236, 120))
    d = ImageDraw.Draw(th_panel)
    d.text((44, 92), "160px Color", fill=(248, 238, 218))
    d.text((236, 92), "160px Greyscale", fill=(248, 238, 218))
    tiles.append(label_tile(th_panel, "KAVI Option C - 160px Readability"))

    # Storm-Warden Option A: Phase 1 Masked -> Phase 2 Glowing Cracked 3D Mask -> Phase 3 Unmasked 48yo Veteran!
    for label, show_m, glow_m, az in (
        ("WARDEN Option A - Phase 1 Temple Mask", True, 0.0, -18),
        ("WARDEN Option A - Phase 2 Cracked Mask", True, 1.0, -18),
        ("WARDEN Option A - Phase 3 Unmasked Veteran", False, 0.0, -18),
    ):
        cam = setup_studio(bg_rgb=(0.20, 0.25, 0.35), samples=24)
        rig_w, _ = import_character(
            WORK / "warden.glb", WORK / "warden-face.png", show_mask=show_m, mask_crack_glow=glow_m
        )
        set_action(rig_w, "warden_idle", 0)
        aim_camera(cam, az, 2, 0.36, target=(0.02, 0.0, 1.155), size=(440, 440))
        tiles.append(label_tile(render_pil(tmp / "wf.png"), label))

    sheet = Image.new("RGB", (440 * 3, 440 * 2), (18, 20, 30))
    for i, tile in enumerate(tiles):
        sheet.paste(tile, ((i % 3) * 440, (i // 3) * 440))
    out = OUT / "face_closeup.png"
    sheet.save(out)
    print(f"Rendered {out}")


def make_poses_contact(tmp: Path) -> None:
    tiles = []
    cam = setup_studio(bg_rgb=(0.23, 0.27, 0.37), samples=14)
    rig_k, _ = import_character(WORK / "kavi.glb", WORK / "hero-face.png")

    kavi_shots = [
        ("idle", 0, -32, 4, 1.42, (0, 0, 0.59)),
        ("combat_guard", 0, -45, 5, 1.44, (0, 0, 0.56)),
        ("deflect_stance", 0, -48, 5, 1.44, (0, 0, 0.56)),
        ("wind_glide", 0, -68, 8, 1.66, (-0.08, 0, 0.72)),
        ("fall_dive", 0, -65, 6, 1.56, (-0.04, 0, 0.68)),
        ("bell_palm", 0, -58, 4, 1.50, (0.04, 0, 0.55)),
        ("kneel_dawn", 0, -32, 6, 1.28, (0.0, 0, 0.44)),
        ("crossG", 3, -65, 5, 1.50, (0.04, 0, 0.58)),
        ("flying_kick", 3, -72, 6, 1.70, (0.04, 0, 0.72)),
        ("blockG", 3, -48, 5, 1.46, (0.02, 0, 0.56)),
        ("hand", 10, -68, 8, 1.66, (0.0, 0, 0.65)),
        ("swing", 12, -55, 6, 1.56, (0.0, 0, 0.58)),
    ]
    for clip, f, az, el, sc, tgt in kavi_shots:
        set_action(rig_k, clip, f)
        aim_camera(cam, az, el, sc, target=tgt, size=(360, 420))
        tiles.append(label_tile(render_pil(tmp / "p.png"), f"Kavi C: {clip} (f{f})"))

    cam = setup_studio(bg_rgb=(0.20, 0.24, 0.34), samples=14)
    rig_w, _ = import_character(WORK / "warden.glb", WORK / "warden-face.png", show_mask=True)
    warden_shots = [
        ("warden_idle", 0, -32, 4, 1.54, (0, 0, 0.64)),
        ("warden_warn", 0, -52, 5, 1.62, (0, 0, 0.60)),
        ("warden_stagger", 0, -35, 5, 1.62, (0, 0, 0.60)),
    ]
    for clip, f, az, el, sc, tgt in warden_shots:
        set_action(rig_w, clip, f)
        aim_camera(cam, az, el, sc, target=tgt, size=(360, 420))
        tiles.append(label_tile(render_pil(tmp / "pw.png"), f"Warden A: {clip} (f{f})"))

    cols, rows = 5, 3
    sheet = Image.new("RGB", (360 * cols, 420 * rows), (18, 20, 30))
    for i, tile in enumerate(tiles):
        sheet.paste(tile, ((i % cols) * 360, (i // cols) * 420))
    out = OUT / "poses_contact.png"
    sheet.save(out)
    print(f"Rendered {out}")


def make_silhouette_proof(tmp: Path) -> None:
    """Mandatory Area 3 Silhouette Proof Sheet:
      Row 1 (3 cols): Close-up Faces — Kavi Option C | Warden Option A Masked | Warden Option A Unmasked Veteran
      Row 2 (3 cols): Play-Size Full-Body — Kavi Option C (3/4 + Kneel Title C) | Warden Option A (3/4) | Side-by-Side Pair
      Row 3 (3 cols): PURE SOLID-BLACK OUTLINE-ONLY CUTOUTS — Kavi C | Warden A | Side-by-Side Pair!
    """
    W_TILE, H_TILE = 440, 460
    row1, row2, row3 = [], [], []

    # ---- Row 1: Close-up Faces
    cam = setup_studio(bg_rgb=(0.22, 0.26, 0.36), samples=24)
    rig_k, _ = import_character(WORK / "kavi.glb", WORK / "hero-face.png")
    set_action(rig_k, "idle", 0)
    aim_camera(cam, -22, 2, 0.33, target=(0.02, 0.0, 1.075), size=(W_TILE, H_TILE))
    row1.append(label_tile(render_pil(tmp / "s_f1.png"), "FACE 1: Kavi Option C (26yo Monsoon Ascetic)"))

    cam = setup_studio(bg_rgb=(0.20, 0.24, 0.34), samples=24)
    rig_w, _ = import_character(WORK / "warden.glb", WORK / "warden-face.png", show_mask=True)
    set_action(rig_w, "warden_idle", 0)
    aim_camera(cam, -22, 2, 0.37, target=(0.02, 0.0, 1.155), size=(W_TILE, H_TILE))
    row1.append(label_tile(render_pil(tmp / "s_f2.png"), "FACE 2: Iron-Ringer Option A (Masked)"))

    cam = setup_studio(bg_rgb=(0.20, 0.24, 0.34), samples=24)
    rig_wu, _ = import_character(WORK / "warden.glb", WORK / "warden-face.png", show_mask=False)
    set_action(rig_wu, "warden_idle", 0)
    aim_camera(cam, -22, 2, 0.37, target=(0.02, 0.0, 1.155), size=(W_TILE, H_TILE))
    row1.append(label_tile(render_pil(tmp / "s_f3.png"), "FACE 3: Iron-Ringer Option A (Unmasked 48yo Veteran)"))

    # ---- Row 2 & Row 3: Full-Body Play-Size & Pure Solid-Black Outline-Only Cutouts (transparent RGBA pass!)
    # Kavi C (combat_guard / idle 3/4)
    cam = setup_studio(bg_rgb=(0.24, 0.28, 0.38), samples=16, transparent=True)
    rig_k, _ = import_character(WORK / "kavi.glb", WORK / "hero-face.png")
    set_action(rig_k, "idle", 0)
    aim_camera(cam, -25, 3, 1.56, target=(0.0, 0.0, 0.62), size=(W_TILE, H_TILE))
    rgba_k = render_pil(tmp / "s_k.png", keep_alpha=True)
    bg_plate = Image.new("RGB", (W_TILE, H_TILE), (60, 72, 96))
    bg_plate.paste(rgba_k, (0, 0), rgba_k)
    row2.append(label_tile(bg_plate, "PLAY SIZE: Kavi Option C (Shawl + X-Straps + Skirt)"))
    row3.append(label_tile(solid_black_cutout(rgba_k), "SILHOUETTE ONLY: Kavi Option C"))

    # Warden A (warden_idle 3/4)
    cam = setup_studio(bg_rgb=(0.24, 0.28, 0.38), samples=16, transparent=True)
    rig_w, _ = import_character(WORK / "warden.glb", WORK / "warden-face.png", show_mask=True)
    set_action(rig_w, "warden_idle", 0)
    aim_camera(cam, -25, 3, 1.56, target=(0.0, 0.0, 0.62), size=(W_TILE, H_TILE))
    rgba_w = render_pil(tmp / "s_w.png", keep_alpha=True)
    bg_plate_w = Image.new("RGB", (W_TILE, H_TILE), (60, 72, 96))
    bg_plate_w.paste(rgba_w, (0, 0), rgba_w)
    row2.append(label_tile(bg_plate_w, "PLAY SIZE: Iron-Ringer Option A (Turban + Bell + Choga)"))
    row3.append(label_tile(solid_black_cutout(rgba_w), "SILHOUETTE ONLY: Iron-Ringer Option A"))

    # Side-by-Side Pair (exact relative scale: Kavi left + Warden right!)
    cam = setup_studio(bg_rgb=(0.24, 0.28, 0.38), samples=16, transparent=True)
    rig_k2, _ = import_character(WORK / "kavi.glb", WORK / "hero-face.png", offset_x=0.0, offset_y=0.39)
    rig_w2, _ = import_character(WORK / "warden.glb", WORK / "warden-face.png", offset_x=0.0, offset_y=-0.39, show_mask=True)
    set_action(rig_k2, "idle", 0)
    set_action(rig_w2, "warden_idle", 0)
    aim_camera(cam, 0, 3, 1.62, target=(0.0, 0.0, 0.64), size=(W_TILE, H_TILE))
    rgba_pair = render_pil(tmp / "s_pair.png", keep_alpha=True)
    bg_plate_p = Image.new("RGB", (W_TILE, H_TILE), (60, 72, 96))
    bg_plate_p.paste(rgba_pair, (0, 0), rgba_pair)
    row2.append(label_tile(bg_plate_p, "SIDE-BY-SIDE: Warden A vs Kavi C (Zero Twin Look)"))
    row3.append(label_tile(solid_black_cutout(rgba_pair), "SILHOUETTE PROOF: Instant Outline Recognition"))

    sheet = Image.new("RGB", (W_TILE * 3, H_TILE * 3), (18, 20, 30))
    for r_idx, row in enumerate((row1, row2, row3)):
        for c_idx, tile in enumerate(row):
            sheet.paste(tile, (c_idx * W_TILE, r_idx * H_TILE))
    out = OUT / "silhouette_proof.png"
    sheet.save(out)
    print(f"Rendered {out}")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as td:
        tmp = Path(td)
        make_hero_turntable(tmp)
        make_warden_turntable(tmp)
        make_face_closeup(tmp)
        make_poses_contact(tmp)
        make_silhouette_proof(tmp)


if __name__ == "__main__":
    main()
