"""
Headless Blender 5.2.1 Pipeline B1: Procedural 3D-to-Pixel VFX Spritesheets
Step 1 (Blender): renders raw frames into pipeline/work_vfx/<id>/
Step 2 (System Python): python pipeline/render_vfx_spritesheets.py --pack
"""
import argparse
import json
import math
import sys
from pathlib import Path

PALETTE_PATH = Path(__file__).resolve().parent.parent / "refs" / "palette.hex"
OUT_VFX_DIR = Path(__file__).resolve().parent.parent / "assets" / "vfx"
WORK_VFX_DIR = Path(__file__).resolve().parent.parent / "pipeline" / "work_vfx"

VFX_SPECS = [
    ("dagger_slash", 8, 18, 64),
    ("chaos_nova", 8, 16, 64),
    ("boss_slam", 8, 16, 64),
    ("arrow_volley", 8, 18, 48),
    ("sandstorm_vortex", 8, 14, 64),
    ("hit_spark", 6, 20, 48),
]


def pack_all():
    import numpy as np
    from PIL import Image

    colors = []
    for raw in PALETTE_PATH.read_text(encoding="utf-8").splitlines():
        h = raw.strip().lstrip("#")
        if len(h) == 6:
            colors.append([int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)])
    palette = np.array(colors, dtype=np.float32)
    OUT_VFX_DIR.mkdir(parents=True, exist_ok=True)

    for vfx_id, n_frames, fps, cell in VFX_SPECS:
        frames_dir = WORK_VFX_DIR / vfx_id
        sheet = Image.new("RGBA", (cell * n_frames, cell), (0, 0, 0, 0))
        for i in range(n_frames):
            im = Image.open(frames_dir / f"{i:02d}.png").convert("RGBA")
            arr = np.array(im)
            fg = arr[:, :, 3] >= 110
            out = np.zeros_like(arr, dtype=np.uint8)
            if np.any(fg):
                rgb = arr[fg, :3].astype(np.float32)
                diff = rgb[:, None, :] - palette[None, :, :]
                dist = (diff[:, :, 0] ** 2) * 2.5 + (diff[:, :, 1] ** 2) * 4.0 + (diff[:, :, 2] ** 2) * 2.5
                idx = np.argmin(dist, axis=1)
                out[fg, :3] = palette[idx].astype(np.uint8)
                out[fg, 3] = 255
            sheet.paste(Image.fromarray(out, mode="RGBA"), (i * cell, 0))
        sheet.save(OUT_VFX_DIR / f"{vfx_id}_sheet.png")
        (OUT_VFX_DIR / f"{vfx_id}_sheet.json").write_text(
            json.dumps({"id": vfx_id, "cellWidth": cell, "cellHeight": cell, "frames": n_frames, "fps": fps}, indent=2),
            encoding="utf-8",
        )
        print(f"[vfx] Packed {vfx_id}_sheet.png ({n_frames}x{cell})")


def render_vfx_blender():
    import bpy
    from mathutils import Euler

    def clear_and_setup(cell: int = 64, pitch_deg: float = 38.0):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        scene = bpy.context.scene
        scene.render.engine = "BLENDER_EEVEE"
        scene.render.film_transparent = True
        scene.render.filter_size = 0.01
        if hasattr(scene.eevee, "taa_render_samples"):
            scene.eevee.taa_render_samples = 1
        try:
            scene.view_settings.view_transform = "Standard"
        except Exception:
            pass
        scene.render.resolution_x = cell
        scene.render.resolution_y = cell
        scene.render.image_settings.file_format = "PNG"
        scene.render.image_settings.color_mode = "RGBA"

        cam_data = bpy.data.cameras.new("VfxOrtho")
        cam_data.type = "ORTHO"
        cam_data.ortho_scale = 2.4
        cam_obj = bpy.data.objects.new("VfxOrtho", cam_data)
        scene.collection.objects.link(cam_obj)
        pitch = math.radians(pitch_deg)
        cam_obj.location = (0, -8.0 * math.cos(pitch), 8.0 * math.sin(pitch))
        cam_obj.rotation_euler = Euler((math.radians(90.0) - pitch, 0, 0), "XYZ")
        scene.camera = cam_obj

    def make_emit_mat(name: str, rgba):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        emit = nt.nodes.new("ShaderNodeEmission")
        emit.inputs["Color"].default_value = rgba
        emit.inputs["Strength"].default_value = 1.0
        nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
        return m

    WORK_VFX_DIR.mkdir(parents=True, exist_ok=True)

    # 1. dagger_slash (crescent blade smear arc rather than full circle)
    fdir = WORK_VFX_DIR / "dagger_slash"
    fdir.mkdir(parents=True, exist_ok=True)
    for f in range(8):
        clear_and_setup(64, 32.0)
        t = f / 7.0
        m_outer = make_emit_mat("M1", (0.26, 0.65, 0.32, 1))
        m_core = make_emit_mat("M2", (0.95, 0.96, 0.72, 1))
        for seg_i in range(6):
            frac = seg_i / 5.0
            ang = math.radians(-125 + f * 22 + frac * 115)
            rad = 0.78
            w = max(0.03, (0.20 - frac * 0.14) * (1.0 - t * 0.55))
            bpy.ops.mesh.primitive_cube_add(size=1.0, location=(math.cos(ang) * rad, math.sin(ang) * rad, 0.02))
            seg = bpy.context.active_object
            seg.scale = (w, 0.32, 0.06)
            seg.rotation_euler = (0, 0, ang)
            seg.data.materials.append(m_core if frac < 0.45 else m_outer)
        bpy.context.scene.render.filepath = str(fdir / f"{f:02d}.png")
        bpy.ops.render.render(write_still=True)

    # 2. chaos_nova
    fdir = WORK_VFX_DIR / "chaos_nova"
    fdir.mkdir(parents=True, exist_ok=True)
    for f in range(8):
        clear_and_setup(64, 38.0)
        t = f / 7.0
        m_ring = make_emit_mat("R1", (0.52, 0.37, 0.78, 1))
        m_hi = make_emit_mat("R2", (0.87, 0.73, 1.0, 1))
        bpy.ops.mesh.primitive_torus_add(major_radius=0.18 + t * 0.85, minor_radius=max(0.03, 0.14 * (1 - t * 0.7)), location=(0, 0, 0))
        bpy.context.active_object.data.materials.append(m_ring)
        for k in range(6):
            ang = k * (math.pi / 3.0) + t * 1.4
            rad = 0.20 + t * 0.88
            bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.12 * (1 - t * 0.5), depth=0.35, location=(math.cos(ang) * rad, math.sin(ang) * rad, 0.05))
            sp = bpy.context.active_object
            sp.data.materials.append(m_hi)
            sp.rotation_euler = (math.radians(90), 0, ang - math.radians(90))
        bpy.context.scene.render.filepath = str(fdir / f"{f:02d}.png")
        bpy.ops.render.render(write_still=True)

    # 3. boss_slam
    fdir = WORK_VFX_DIR / "boss_slam"
    fdir.mkdir(parents=True, exist_ok=True)
    for f in range(8):
        clear_and_setup(64, 38.0)
        t = f / 7.0
        m_red = make_emit_mat("B1", (0.85, 0.32, 0.25, 1))
        m_gold = make_emit_mat("B2", (1.0, 0.88, 0.49, 1))
        bpy.ops.mesh.primitive_torus_add(major_radius=0.15 + t * 0.90, minor_radius=max(0.03, 0.16 * (1 - t * 0.7)), location=(0, 0, 0))
        bpy.context.active_object.data.materials.append(m_red)
        for k in range(8):
            ang = k * (math.pi / 4.0)
            rad = 0.15 + t * 0.78
            z = math.sin(t * math.pi) * 0.45
            bpy.ops.mesh.primitive_cube_add(size=max(0.04, 0.18 * (1 - t * 0.5)), location=(math.cos(ang) * rad, math.sin(ang) * rad, z))
            bpy.context.active_object.data.materials.append(m_gold)
        bpy.context.scene.render.filepath = str(fdir / f"{f:02d}.png")
        bpy.ops.render.render(write_still=True)

    # 4. arrow_volley
    fdir = WORK_VFX_DIR / "arrow_volley"
    fdir.mkdir(parents=True, exist_ok=True)
    for f in range(8):
        clear_and_setup(48, 38.0)
        t = f / 7.0
        m_gold = make_emit_mat("A1", (1.0, 0.82, 0.34, 1))
        m_core = make_emit_mat("A2", (1.0, 0.98, 0.72, 1))
        for dx in (-0.28, 0.0, 0.28):
            bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.09, depth=0.45 * (1 - t * 0.4), location=(dx, -0.4 + t * 1.1, 0))
            c = bpy.context.active_object
            c.data.materials.append(m_gold if dx != 0 else m_core)
            c.rotation_euler = (math.radians(-90), 0, 0)
        bpy.context.scene.render.filepath = str(fdir / f"{f:02d}.png")
        bpy.ops.render.render(write_still=True)

    # 5. sandstorm_vortex
    fdir = WORK_VFX_DIR / "sandstorm_vortex"
    fdir.mkdir(parents=True, exist_ok=True)
    for f in range(8):
        clear_and_setup(64, 38.0)
        t = f / 7.0
        m_sand = make_emit_mat("S1", (0.77, 0.57, 0.22, 1))
        m_lit = make_emit_mat("S2", (1.0, 0.96, 0.73, 1))
        for ring_i in range(3):
            z = ring_i * 0.32
            r = 0.35 + ring_i * 0.24
            bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=0.06, location=(math.sin(t * 6.28 + ring_i) * 0.12, 0, z))
            obj = bpy.context.active_object
            obj.data.materials.append(m_lit if ring_i == 2 else m_sand)
            obj.rotation_euler = (math.radians(8), math.radians(10 * math.sin(t * 6.28)), t * 6.28)
        bpy.context.scene.render.filepath = str(fdir / f"{f:02d}.png")
        bpy.ops.render.render(write_still=True)

    # 6. hit_spark
    fdir = WORK_VFX_DIR / "hit_spark"
    fdir.mkdir(parents=True, exist_ok=True)
    for f in range(6):
        clear_and_setup(48, 0.0)
        t = f / 5.0
        m_hi = make_emit_mat("H1", (1.0, 0.96, 0.73, 1))
        m_or = make_emit_mat("H2", (0.97, 0.55, 0.35, 1))
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=max(0.05, 0.36 * (1 - t)), location=(0, 0, 0))
        bpy.context.active_object.data.materials.append(m_hi)
        for k in range(5):
            ang = k * (2 * math.pi / 5.0) + t * 0.5
            r = 0.18 + t * 0.68
            bpy.ops.mesh.primitive_cube_add(size=max(0.04, 0.16 * (1 - t * 0.65)), location=(math.cos(ang) * r, 0, math.sin(ang) * r))
            bpy.context.active_object.data.materials.append(m_or)
        bpy.context.scene.render.filepath = str(fdir / f"{f:02d}.png")
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    if "--pack" in sys.argv:
        pack_all()
    else:
        render_vfx_blender()
