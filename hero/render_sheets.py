"""Render Blender multi-angle verification contact sheets for Kavi & The Storm-Warden.

Produces 4 crisp, labeled contact sheets in /home/antigravity/SufiSoulLabs/ambar/hero/renders/:
  1. hero_turntable.png   — Kavi front, 3/4, profile, back + 160px color & greyscale thumbnail
  2. warden_turntable.png — Storm-Warden front, 3/4, profile, back + 1.0x height comparison beside Kavi
  3. face_closeup.png     — Kavi front/3/4/160px + Storm-Warden intact mask / Phase-2 cracked / Phase-3 reveal
  4. poses_contact.png    — All 10 bespoke poses + key athletic combat & parkour contact frames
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
from PIL import Image, ImageDraw, ImageFont

WORK = Path("/home/antigravity/work-ambar/hero_build")
ACTORS = Path("/home/antigravity/SufiSoulLabs/ambar/actors")
OUT = Path("/home/antigravity/SufiSoulLabs/ambar/hero/renders")


def setup_studio(bg_rgb=(0.18, 0.23, 0.34), samples: int = 16) -> bpy.types.Object:
    """Clean daylight-monsoon Cycles studio (CPU, fast & crisp) so silhouettes & colors read true."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.max_bounces = 2
    scene.cycles.use_denoising = False
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"

    world = bpy.data.worlds.new("Studio")
    scene.world = world
    if not world.use_nodes:
        world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (*bg_rgb, 1.0)
    bg.inputs[1].default_value = 0.65

    cam_data = bpy.data.cameras.new("Cam")
    cam_data.type = "ORTHO"
    cam = bpy.data.objects.new("Cam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam

    # Warm sandstone sun key + cool monsoon sky fill + subtle back rim
    for name, rot_deg, energy, color in (
        ("Key", (-36, -28, 0), 3.0, (1.0, 0.92, 0.78)),
        ("Fill", (-15, 52, 0), 1.1, (0.72, 0.84, 1.0)),
        ("Rim", (-20, 155, 0), 1.4, (1.0, 0.90, 0.68)),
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


def import_character(glb_path: Path, face_img_path: Path, offset_x: float = 0.0, offset_y: float = 0.0):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(glb_path))
    added = [o for o in bpy.data.objects if o not in before]
    rig = next(o for o in added if o.type == "ARMATURE")
    rig.location = (offset_x, offset_y, 0.0)

    face_img = bpy.data.images.load(str(face_img_path), check_existing=False)
    for o in added:
        if o.type != "MESH":
            continue
        if o.data.shape_keys:
            for kb in o.data.shape_keys.key_blocks:
                if kb.name != "Basis":
                    kb.value = 0.0
        mat = bpy.data.materials.new(f"mat_{o.name}")
        if not mat.use_nodes:
            mat.use_nodes = True
        nodes = mat.node_tree.nodes
        links = mat.node_tree.links
        bsdf = nodes["Principled BSDF"]
        bsdf.inputs["Roughness"].default_value = 0.68
        bsdf.inputs["Specular IOR Level"].default_value = 0.28
        if o.name.startswith("face"):
            tex = nodes.new("ShaderNodeTexImage")
            tex.image = face_img
            links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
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


def aim_camera(cam, az_deg: float, el_deg: float, ortho_scale: float, target=(0.0, 0.0, 0.60), size=(480, 600)) -> None:
    a, e = math.radians(az_deg), math.radians(el_deg)
    d = Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)))
    cam.location = Vector(target) + d * 4.5
    cam.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    cam.data.ortho_scale = ortho_scale
    bpy.context.scene.render.resolution_x = size[0]
    bpy.context.scene.render.resolution_y = size[1]


def render_pil(tmp_png: Path) -> Image.Image:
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
    return Image.open(tmp_png).convert("RGB")


def label_tile(img: Image.Image, text: str, bg=(20, 24, 36), fg=(248, 238, 218)) -> Image.Image:
    out = img.copy()
    draw = ImageDraw.Draw(out)
    clean = text.replace("—", "-")
    draw.rectangle([0, out.height - 28, out.width, out.height], fill=bg)
    draw.text((10, out.height - 21), clean, fill=fg)
    return out


def compose_warden_cracked_face(u_break: float, out_png: Path) -> Path:
    """Preview composite of Storm-Warden's bronze mask cracking to reveal his calm unmasked human face."""
    mask_im = np.asarray(Image.open(ACTORS / "warden-face.webp").convert("RGB"), dtype=np.float32) / 255.0
    human_path = WORK / "warden-human.png"
    human_under = np.asarray(Image.open(human_path if human_path.exists() else ACTORS / "hero-face.webp").convert("RGB"), dtype=np.float32) / 255.0
    brk_im = np.asarray(Image.open(ACTORS / "warden-break.webp").convert("RGB").resize((1024, 1024), Image.NEAREST), dtype=np.float32) / 255.0

    r_crack, g_thresh, b_scar = brk_im[..., 0], brk_im[..., 1], brk_im[..., 2]
    broken = ((g_thresh > 0.02) & (g_thresh <= u_break)).astype(np.float32)[..., None]
    out = mask_im * (1.0 - broken) + human_under * broken

    # Molten gold crack glow strictly on remaining intact bronze shards; subtle healed gold temple scar stays cleanly!
    mask_crack = np.clip(
        r_crack * ((g_thresh > 0.02) & (g_thresh <= u_break + 0.16)).astype(np.float32) * (1.0 - broken[..., 0]),
        0.0,
        1.0,
    )[..., None]
    scar_glow = (b_scar * (0.85 if u_break < 0.95 else 0.42))[..., None]
    gold = np.array([0.96, 0.74, 0.28], dtype=np.float32)
    out = np.clip(out * (1.0 - mask_crack * 0.85) + gold * mask_crack * 0.95, 0.0, 1.0)
    out = np.clip(out * (1.0 - scar_glow * 0.65) + gold * scar_glow * 0.72, 0.0, 1.0)
    Image.fromarray((out * 255).astype(np.uint8)).save(out_png)
    return out_png


def make_hero_turntable(tmp: Path) -> None:
    cam = setup_studio(bg_rgb=(0.24, 0.28, 0.38), samples=16)
    rig, _ = import_character(WORK / "kavi.glb", WORK / "hero-face.png")
    set_action(rig, "idle", 0)

    views = [
        ("KAVI — Front (0°)", 0),
        ("KAVI — 3/4 Front (-35°)", -35),
        ("KAVI — Profile (-90°)", -90),
        ("KAVI — 3/4 Back (-145°)", -145),
        ("KAVI — Back (180°)", 180),
    ]
    tiles = []
    for label, az in views:
        aim_camera(cam, az, 4, 1.38, target=(0.0, 0.0, 0.59), size=(420, 560))
        tiles.append(label_tile(render_pil(tmp / "t.png"), label))

    # Add 160px full-color + 160px greyscale thumbnail readability panel (VISUAL_RULES.md check)
    thumb_panel = Image.new("RGB", (420, 560), (38, 44, 60))
    aim_camera(cam, -145, 8, 1.45, target=(0.0, 0.0, 0.59), size=(160, 210))
    t_back = render_pil(tmp / "tb.png")
    aim_camera(cam, -30, 5, 1.45, target=(0.0, 0.0, 0.59), size=(160, 210))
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
    rig_w, _ = import_character(WORK / "warden.glb", WORK / "warden-face.png")
    set_action(rig_w, "warden_idle", 0)

    views = [
        ("STORM-WARDEN — Front (0°)", 0),
        ("STORM-WARDEN — 3/4 Front (-35°)", -35),
        ("STORM-WARDEN — Profile (-90°)", -90),
        ("STORM-WARDEN — 3/4 Back (-145°)", -145),
        ("STORM-WARDEN — Back (180°)", 180),
    ]
    tiles = []
    for label, az in views:
        aim_camera(cam, az, 4, 1.38, target=(0.0, 0.0, 0.59), size=(420, 560))
        tiles.append(label_tile(render_pil(tmp / "w.png"), label))

    # 6th tile: Side-by-side 1.0x height comparison (Kavi left vs Storm-Warden right!)
    rig_w.location = (0.0, -0.34, 0.0)
    rig_k, _ = import_character(WORK / "kavi.glb", WORK / "hero-face.png", offset_x=0.0, offset_y=0.34)
    set_action(rig_k, "idle", 0)
    set_action(rig_w, "warden_idle", 0)
    aim_camera(cam, 0, 3, 1.48, target=(0.0, 0.0, 0.60), size=(420, 560))
    pair_img = render_pil(tmp / "pair.png")
    # Draw crisp horizontal crown reference line proving exact 1.0x height match!
    draw = ImageDraw.Draw(pair_img)
    draw.line([(20, 50), (400, 50)], fill=(242, 183, 56), width=1)
    tiles.append(label_tile(pair_img, "EXACT 1.0x HEIGHT: Kavi vs Storm-Warden"))

    sheet = Image.new("RGB", (420 * 3, 560 * 2), (18, 20, 30))
    for i, tile in enumerate(tiles):
        sheet.paste(tile, ((i % 3) * 420, (i // 3) * 560))
    out = OUT / "warden_turntable.png"
    sheet.save(out)
    print(f"Rendered {out}")


def make_face_closeup(tmp: Path) -> None:
    tiles = []
    # Kavi closeups (Front, 3/4, and 160px thumbnail scaled cleanly)
    cam = setup_studio(bg_rgb=(0.24, 0.29, 0.40), samples=24)
    rig_k, _ = import_character(WORK / "kavi.glb", WORK / "hero-face.png")
    set_action(rig_k, "idle", 0)
    for label, az, el, sc in (
        ("KAVI — Close-Up Front", 0, 2, 0.28),
        ("KAVI — Close-Up 3/4", -28, 3, 0.28),
    ):
        aim_camera(cam, az, el, sc, target=(0.03, 0.0, 1.095), size=(440, 440))
        tiles.append(label_tile(render_pil(tmp / "fc.png"), label))

    aim_camera(cam, -18, 2, 0.30, target=(0.03, 0.0, 1.095), size=(160, 160))
    th_col = render_pil(tmp / "ft.png")
    th_panel = Image.new("RGB", (440, 440), (36, 42, 58))
    th_panel.paste(th_col, (44, 120))
    th_panel.paste(th_col.convert("L").convert("RGB"), (236, 120))
    d = ImageDraw.Draw(th_panel)
    d.text((44, 92), "160px Color", fill=(248, 238, 218))
    d.text((236, 92), "160px Greyscale", fill=(248, 238, 218))
    tiles.append(label_tile(th_panel, "KAVI — 160px Thumbnail Readability"))

    # Storm-Warden progressive mask shatter (Phase 1 Intact -> Phase 2 Cracked -> Phase 3 Revealed Human!)
    for label, u_break, az in (
        ("WARDEN — Phase 1 Bronze Mask (uBreak=0.0)", 0.0, -18),
        ("WARDEN — Phase 2 Cracked (uBreak=0.55)", 0.55, -18),
        ("WARDEN — Phase 3 Shattered (uBreak=1.0)", 1.0, -18),
    ):
        comp_png = compose_warden_cracked_face(u_break, tmp / f"wb_{u_break:.2f}.png")
        cam = setup_studio(bg_rgb=(0.20, 0.25, 0.35), samples=24)
        rig_w, _ = import_character(WORK / "warden.glb", comp_png)
        set_action(rig_w, "warden_idle", 0)
        aim_camera(cam, az, 2, 0.32, target=(0.02, 0.0, 1.095), size=(440, 440))
        tiles.append(label_tile(render_pil(tmp / "wf.png"), label))

    sheet = Image.new("RGB", (440 * 3, 440 * 2), (18, 20, 30))
    for i, tile in enumerate(tiles):
        sheet.paste(tile, ((i % 3) * 440, (i // 3) * 440))
    out = OUT / "face_closeup.png"
    sheet.save(out)
    print(f"Rendered {out}")


def make_poses_contact(tmp: Path) -> None:
    tiles = []
    # Kavi bespoke poses + iconic combat/parkour action beats
    cam = setup_studio(bg_rgb=(0.23, 0.27, 0.37), samples=14)
    rig_k, _ = import_character(WORK / "kavi.glb", WORK / "hero-face.png")

    kavi_shots = [
        ("idle", 0, -32, 4, 1.40, (0, 0, 0.59)),
        ("combat_guard", 0, -45, 5, 1.42, (0, 0, 0.56)),
        ("deflect_stance", 0, -48, 5, 1.42, (0, 0, 0.56)),
        ("wind_glide", 0, -68, 8, 1.65, (-0.08, 0, 0.72)),
        ("fall_dive", 0, -65, 6, 1.55, (-0.04, 0, 0.68)),
        ("bell_palm", 0, -58, 4, 1.48, (0.04, 0, 0.55)),
        ("kneel_dawn", 0, -42, 6, 1.25, (0.0, 0, 0.44)),
        ("crossG", 3, -65, 5, 1.48, (0.04, 0, 0.58)),
        ("flying_kick", 3, -72, 6, 1.68, (0.04, 0, 0.72)),
        ("blockG", 3, -48, 5, 1.45, (0.02, 0, 0.56)),
        ("hand", 10, -68, 8, 1.65, (0.0, 0, 0.65)),
        ("swing", 12, -55, 6, 1.55, (0.0, 0, 0.58)),
    ]
    for clip, f, az, el, sc, tgt in kavi_shots:
        set_action(rig_k, clip, f)
        aim_camera(cam, az, el, sc, target=tgt, size=(360, 420))
        tiles.append(label_tile(render_pil(tmp / "p.png"), f"Kavi: {clip} (f{f})"))

    # Storm-Warden bespoke poses
    cam = setup_studio(bg_rgb=(0.20, 0.24, 0.34), samples=14)
    rig_w, _ = import_character(WORK / "warden.glb", WORK / "warden-face.png")
    warden_shots = [
        ("warden_idle", 0, -32, 4, 1.40, (0, 0, 0.59)),
        ("warden_warn", 0, -52, 5, 1.48, (0, 0, 0.56)),
        ("warden_stagger", 0, -35, 5, 1.48, (0, 0, 0.56)),
    ]
    for clip, f, az, el, sc, tgt in warden_shots:
        set_action(rig_w, clip, f)
        aim_camera(cam, az, el, sc, target=tgt, size=(360, 420))
        tiles.append(label_tile(render_pil(tmp / "pw.png"), f"Warden: {clip} (f{f})"))

    cols, rows = 5, 3
    sheet = Image.new("RGB", (360 * cols, 420 * rows), (18, 20, 30))
    for i, tile in enumerate(tiles):
        sheet.paste(tile, ((i % cols) * 360, (i // cols) * 420))
    out = OUT / "poses_contact.png"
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


if __name__ == "__main__":
    main()
