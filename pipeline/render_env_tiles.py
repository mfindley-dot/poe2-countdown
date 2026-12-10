"""
Headless Blender 5.2.1 2.5D Environment Tile & Prop Renderer
Step 1 (Blender): renders raw props to pipeline/work_env/
Step 2 (System Python): python pipeline/render_env_tiles.py --pack
"""
import math
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
OUT_ENV_DIR = ROOT_DIR / "assets" / "env"
WORK_ENV_DIR = ROOT_DIR / "pipeline" / "work_env"
PROPS = ["prop_ogham_tree", "prop_iron_brazier", "prop_sandstone_pillar", "prop_vaal_obelisk"]


def pack_env():
    import numpy as np
    from PIL import Image
    from compile_spritesheet import load_palette, post_process_frame, weighted_rgb_quantize

    palette, outline_rgb = load_palette(ROOT_DIR / "refs" / "palette.hex")
    OUT_ENV_DIR.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(20261211)

    # Act 1: Ogham mossy slate flagstones (seamless 64x64)
    tile1 = np.zeros((64, 64, 3), dtype=np.uint8)
    base_slate = np.array([31, 26, 41], dtype=np.uint8)
    stone_hi = np.array([61, 51, 76], dtype=np.uint8)
    stone_lo = np.array([20, 16, 28], dtype=np.uint8)
    moss = np.array([44, 87, 55], dtype=np.uint8)
    tile1[:, :] = base_slate
    for y in range(64):
        for x in range(64):
            row_id = y // 16
            x_off = (row_id % 2) * 16
            gx = (x + x_off) % 32
            gy = y % 16
            if gx == 0 or gy == 0:
                tile1[y, x] = stone_lo
            elif (gx == 1 or gy == 1) and ((x + y) % 5 != 0):
                tile1[y, x] = stone_hi
            elif rng.random() < 0.06:
                tile1[y, x] = moss
            elif rng.random() < 0.05:
                tile1[y, x] = np.array([44, 36, 56], dtype=np.uint8)
    q1 = weighted_rgb_quantize(tile1, np.full((64, 64), 255, dtype=np.uint8), palette)
    Image.fromarray(q1, mode="RGB").save(OUT_ENV_DIR / "tile_act1_ogham.png")

    # Act 2: Vastiri cracked ochre sandstone
    tile2 = np.zeros((64, 64, 3), dtype=np.uint8)
    sand_mid = np.array([125, 69, 45], dtype=np.uint8)
    sand_hi = np.array([166, 99, 60], dtype=np.uint8)
    sand_lo = np.array([59, 32, 25], dtype=np.uint8)
    tile2[:, :] = sand_mid
    for y in range(64):
        for x in range(64):
            wave = int(2 * math.sin((x / 64.0) * 4 * math.pi + y * 0.15))
            if (y + wave) % 16 == 0:
                tile2[y, x] = sand_hi
            elif (x * 3 + y * 5) % 41 == 0:
                tile2[y, x] = sand_lo
            elif rng.random() < 0.07:
                tile2[y, x] = np.array([92, 66, 29], dtype=np.uint8)
    q2 = weighted_rgb_quantize(tile2, np.full((64, 64), 255, dtype=np.uint8), palette)
    Image.fromarray(q2, mode="RGB").save(OUT_ENV_DIR / "tile_act2_vastiri.png")

    for pid in PROPS:
        raw = WORK_ENV_DIR / f"{pid}.png"
        if raw.exists():
            post_process_frame(Image.open(raw), palette, outline_rgb).save(OUT_ENV_DIR / f"{pid}.png")
    print("[env] Packed tiles and 2.5D props -> assets/env/")


def render_props_blender():
    import bpy
    from mathutils import Euler

    def reset_scene(w: int, h: int, pitch_deg: float = 38.0, ortho_scale: float = 2.0):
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
        scene.render.resolution_x = w
        scene.render.resolution_y = h
        scene.render.image_settings.file_format = "PNG"
        scene.render.image_settings.color_mode = "RGBA"

        world = bpy.data.worlds.new("EnvWorld")
        scene.world = world
        world.use_nodes = True
        bg = world.node_tree.nodes.get("Background")
        if bg:
            bg.inputs["Color"].default_value = (0.16, 0.14, 0.22, 1.0)
            bg.inputs["Strength"].default_value = 0.5

        light_data = bpy.data.lights.new("EnvSun", "SUN")
        light_data.energy = 3.0
        light_obj = bpy.data.objects.new("EnvSun", light_data)
        scene.collection.objects.link(light_obj)
        light_obj.rotation_euler = Euler((math.radians(35), 0, math.radians(-35)), "XYZ")

        cam_data = bpy.data.cameras.new("EnvCam")
        cam_data.type = "ORTHO"
        cam_data.ortho_scale = ortho_scale
        cam_obj = bpy.data.objects.new("EnvCam", cam_data)
        scene.collection.objects.link(cam_obj)
        pitch = math.radians(pitch_deg)
        cam_obj.location = (0, -8.0 * math.cos(pitch), 8.0 * math.sin(pitch) + ortho_scale * 0.28)
        cam_obj.rotation_euler = Euler((math.radians(90.0) - pitch, 0, 0), "XYZ")
        scene.camera = cam_obj

    def make_toon_mat(name: str, rgb_tuple, emit_rgb=None):
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        nt = mat.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        if emit_rgb is not None:
            emit = nt.nodes.new("ShaderNodeEmission")
            emit.inputs["Color"].default_value = (*emit_rgb, 1.0)
            nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
            return mat
        diff = nt.nodes.new("ShaderNodeBsdfDiffuse")
        diff.inputs["Color"].default_value = (*rgb_tuple, 1.0)
        s2r = nt.nodes.new("ShaderNodeShaderToRGB")
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.interpolation = "CONSTANT"
        ramp.color_ramp.elements[0].position = 0.0
        ramp.color_ramp.elements[0].color = (rgb_tuple[0] * 0.48, rgb_tuple[1] * 0.45, rgb_tuple[2] * 0.55, 1.0)
        ramp.color_ramp.elements[1].position = 0.30
        ramp.color_ramp.elements[1].color = (*rgb_tuple, 1.0)
        hi = ramp.color_ramp.elements.new(0.75)
        hi.color = (min(1.0, rgb_tuple[0] * 1.25), min(1.0, rgb_tuple[1] * 1.25), min(1.0, rgb_tuple[2] * 1.20), 1.0)
        emit = nt.nodes.new("ShaderNodeEmission")
        nt.links.new(diff.outputs["BSDF"], s2r.inputs["Shader"])
        nt.links.new(s2r.outputs["Color"], ramp.inputs["Fac"])
        nt.links.new(ramp.outputs["Color"], emit.inputs["Color"])
        nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
        return mat

    WORK_ENV_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Ogham Dead Tree
    reset_scene(64, 96, 38.0, 3.0)
    m_bark = make_toon_mat("Bark", (0.28, 0.16, 0.12))
    m_moss = make_toon_mat("Moss", (0.18, 0.36, 0.22))
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.22, depth=1.6, location=(0, 0, 0.75))
    bpy.context.active_object.data.materials.append(m_bark)
    for dx, dz, rz in [(-0.42, 1.35, 38), (0.45, 1.25, -42), (-0.15, 1.75, 15)]:
        bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.10, depth=0.95, location=(dx, 0, dz))
        b = bpy.context.active_object
        b.data.materials.append(m_bark)
        b.rotation_euler = (0, math.radians(rz), 0)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.35, location=(-0.1, -0.05, 0.18))
    bpy.context.active_object.data.materials.append(m_moss)
    bpy.context.scene.render.filepath = str(WORK_ENV_DIR / "prop_ogham_tree.png")
    bpy.ops.render.render(write_still=True)

    # 2. Iron Brazier
    reset_scene(64, 96, 38.0, 2.4)
    m_iron = make_toon_mat("Iron", (0.24, 0.20, 0.30))
    m_fire = make_toon_mat("Fire", (1, 1, 1), emit_rgb=(0.98, 0.56, 0.25))
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.28, depth=0.65, location=(0, 0, 0.32))
    bpy.context.active_object.data.materials.append(m_iron)
    bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=0.38, depth=0.40, location=(0, 0, 0.78))
    bowl = bpy.context.active_object
    bowl.rotation_euler = (math.radians(180), 0, 0)
    bowl.data.materials.append(m_iron)
    bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.24, depth=0.55, location=(0, 0, 1.10))
    bpy.context.active_object.data.materials.append(m_fire)
    bpy.context.scene.render.filepath = str(WORK_ENV_DIR / "prop_iron_brazier.png")
    bpy.ops.render.render(write_still=True)

    # 3. Sandstone Pillar
    reset_scene(64, 96, 38.0, 2.8)
    m_sand = make_toon_mat("SandStone", (0.65, 0.39, 0.24))
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, 0.85))
    col = bpy.context.active_object
    col.scale = (0.55, 0.55, 1.55)
    bpy.ops.object.transform_apply(scale=True)
    col.data.materials.append(m_sand)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, 0.14))
    base = bpy.context.active_object
    base.scale = (0.80, 0.80, 0.28)
    base.data.materials.append(m_sand)
    bpy.context.scene.render.filepath = str(WORK_ENV_DIR / "prop_sandstone_pillar.png")
    bpy.ops.render.render(write_still=True)

    # 4. Vaal Obelisk
    reset_scene(64, 96, 38.0, 2.8)
    m_ob = make_toon_mat("VaalStone", (0.20, 0.16, 0.28))
    m_turq = make_toon_mat("VaalGlow", (1, 1, 1), emit_rgb=(0.41, 0.83, 0.81))
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.44, depth=1.9, location=(0, 0, 0.95))
    bpy.context.active_object.data.materials.append(m_ob)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.22, location=(0, 0, 1.25))
    bpy.context.active_object.data.materials.append(m_turq)
    bpy.context.scene.render.filepath = str(WORK_ENV_DIR / "prop_vaal_obelisk.png")
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    if "--pack" in sys.argv:
        pack_env()
    else:
        render_props_blender()
