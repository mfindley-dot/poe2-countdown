"""
Headless Blender 5.2.1 LTS Pixel-Art Multi-Angle Renderer
Normalizes GLB -> analytical Auto-Rig -> snappy stepped game animations ->
3-band CONSTANT Toon Shader -> ORTHO native-pixel render (color + view-space normal pass).
Usage:
  blender -b --factory-startup --python pipeline/render_pixel_spritesheet.py -- --id hero_shadow --glb pipeline/work/hero_shadow/hero_shadow.glb --out-dir pipeline/work/hero_shadow --height-m 1.75 --cell-w 64 --cell-h 64
"""
import argparse
import json
import math
import os
import sys
from pathlib import Path

import bpy
from mathutils import Euler, Matrix, Vector


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    p = argparse.ArgumentParser()
    p.add_argument("--id", required=True)
    p.add_argument("--glb", default="")
    p.add_argument("--procedural", default="")
    p.add_argument("--out-dir", required=True)
    p.add_argument("--bible", default="config/art_bible.json")
    p.add_argument("--height-m", type=float, default=1.75)
    p.add_argument("--cell-w", type=int, default=64)
    p.add_argument("--cell-h", type=int, default=64)
    p.add_argument("--rig-type", default="biped", choices=["biped", "quadruped", "floating"])
    return p.parse_args(argv)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def create_procedural_fallback(rig_type: str, height_m: float):
    """Creates a chunky stylized dark-fantasy silhouette mesh if no GLB is supplied."""
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, height_m * 0.48))
    body = bpy.context.active_object
    body.name = "HeroMesh"
    body.scale = (0.45, 0.30, height_m * 0.42)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=height_m * 0.19, location=(0, 0, height_m * 0.80))
    head = bpy.context.active_object
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.38, 0.08, height_m * 0.46))
    weapon = bpy.context.active_object
    weapon.scale = (0.08, 0.42, 0.08)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    bpy.ops.object.select_all(action="DESELECT")
    for obj in (body, head, weapon):
        obj.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    # Subdivide once for clean vertex deformation
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.subdivide(number_cuts=2)
    bpy.ops.object.mode_set(mode="OBJECT")
    mat = bpy.data.materials.new(name="ProceduralToonMat")
    mat.use_nodes = True
    body.data.materials.append(mat)
    return [body]


def import_and_normalize_meshes(glb_path: Path, target_height: float, rig_type: str):
    if glb_path and glb_path.exists():
        bpy.ops.import_scene.gltf(filepath=str(glb_path))
        meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    else:
        meshes = create_procedural_fallback(rig_type, target_height)

    if not meshes:
        raise RuntimeError(f"No meshes found after importing {glb_path}")

    # Clear existing parent transforms & join/apply cleanly into one armature-ready mesh
    bpy.ops.object.select_all(action="DESELECT")
    for o in bpy.context.scene.objects:
        if o.type == "EMPTY" or o.type == "ARMATURE":
            continue
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    if len(meshes) > 1:
        bpy.ops.object.join()
    mesh_obj = bpy.context.view_layer.objects.active
    mesh_obj.name = "ActorMesh"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Compute world-space bbox
    coords = [mesh_obj.matrix_world @ Vector(v.co) for v in mesh_obj.data.vertices]
    xs = [c.x for c in coords]
    ys = [c.y for c in coords]
    zs = [c.z for c in coords]
    min_z, max_z = min(zs), max(zs)
    cur_h = max(0.01, max_z - min_z)
    cx = 0.5 * (min(xs) + max(xs))
    cy = 0.5 * (min(ys) + max(ys))

    scale = target_height / cur_h
    mesh_obj.location = (-cx * scale, -cy * scale, -min_z * scale)
    mesh_obj.scale = (scale, scale, scale)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Remesh modifier is skipped to preserve Meshy UVs; vertices are normalized feet-at-zero.
    return mesh_obj


def find_texture_node(nt):
    for node in nt.nodes:
        if node.type == "TEX_IMAGE" and node.image is not None:
            return node
    return None


def convert_materials_to_toon(mesh_obj, saturation_boost: float = 1.18):
    if not mesh_obj.data.materials:
        mat = bpy.data.materials.new(name="DefaultActorMat")
        mesh_obj.data.materials.append(mat)

    for mat in mesh_obj.data.materials:
        if mat is None:
            continue
        mat.use_nodes = True
        nt = mat.node_tree
        tex_node = find_texture_node(nt)
        saved_image = tex_node.image if tex_node else None

        # Inspect existing base color if untextured
        base_color = (0.55, 0.42, 0.48, 1.0)
        for node in nt.nodes:
            if node.type == "BSDF_PRINCIPLED":
                inp = node.inputs.get("Base Color")
                if inp and not inp.is_linked:
                    base_color = tuple(inp.default_value)
                break

        nt.nodes.clear()
        out_node = nt.nodes.new("ShaderNodeOutputMaterial")
        out_node.location = (650, 0)

        # Diffuse -> ShaderToRGB -> 3-Band CONSTANT ColorRamp
        diff = nt.nodes.new("ShaderNodeBsdfDiffuse")
        diff.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
        diff.location = (-450, 120)

        s2rgb = nt.nodes.new("ShaderNodeShaderToRGB")
        s2rgb.location = (-250, 120)

        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.location = (-30, 120)
        cr = ramp.color_ramp
        cr.interpolation = "CONSTANT"
        # 3 crisp stepped shading bands: shadow, midtone, highlight
        cr.elements[0].position = 0.0
        cr.elements[0].color = (0.42, 0.36, 0.46, 1.0)
        cr.elements[1].position = 0.28
        cr.elements[1].color = (0.86, 0.84, 0.88, 1.0)
        hi = cr.elements.new(0.72)
        hi.color = (1.12, 1.10, 1.08, 1.0)

        nt.links.new(diff.outputs["BSDF"], s2rgb.inputs["Shader"])
        nt.links.new(s2rgb.outputs["Color"], ramp.inputs["Fac"])

        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs["Factor"].default_value = 1.0
        mix.location = (380, 50)

        if saved_image is not None:
            tex = nt.nodes.new("ShaderNodeTexImage")
            tex.image = saved_image
            tex.interpolation = "Closest"
            tex.location = (-280, -140)

            hsv = nt.nodes.new("ShaderNodeHueSaturation")
            hsv.inputs["Saturation"].default_value = saturation_boost
            hsv.inputs["Value"].default_value = 1.06
            hsv.location = (60, -140)
            nt.links.new(tex.outputs["Color"], hsv.inputs["Color"])
            nt.links.new(hsv.outputs["Color"], mix.inputs["A"])
        else:
            rgb_node = nt.nodes.new("ShaderNodeRGB")
            rgb_node.outputs["Color"].default_value = base_color
            rgb_node.location = (60, -140)
            nt.links.new(rgb_node.outputs["Color"], mix.inputs["A"])

        nt.links.new(ramp.outputs["Color"], mix.inputs["B"])

        # Emission outputs clean un-antialiased flat toon result in EEVEE
        emit = nt.nodes.new("ShaderNodeEmission")
        emit.inputs["Strength"].default_value = 1.0
        emit.location = (510, 50)
        nt.links.new(mix.outputs["Result"], emit.inputs["Color"])
        nt.links.new(emit.outputs["Emission"], out_node.inputs["Surface"])


def build_analytical_rig(mesh_obj, target_height: float, rig_type: str):
    """Builds a grounded skeleton and assigns deterministic distance-based vertex weights."""
    arm_data = bpy.data.armatures.new("ActorArmature")
    arm_obj = bpy.data.objects.new("ActorRig", arm_data)
    bpy.context.scene.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj

    h = target_height
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def add_bone(name, head, tail, parent_name=None):
        b = eb.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        if parent_name and parent_name in eb:
            b.parent = eb[parent_name]
        return b

    add_bone("Root", (0, 0, 0), (0, 0, h * 0.25))
    add_bone("Torso", (0, 0, h * 0.36), (0, 0, h * 0.72), "Root")
    add_bone("Head", (0, 0, h * 0.72), (0, 0, h * 1.00), "Torso")
    if rig_type == "quadruped":
        add_bone("Leg_L", (-h * 0.14, 0, h * 0.34), (-h * 0.16, 0, 0.0), "Root")
        add_bone("Leg_R", (h * 0.14, 0, h * 0.34), (h * 0.16, 0, 0.0), "Root")
        add_bone("Arm_L", (-h * 0.18, -h * 0.15, h * 0.42), (-h * 0.24, -h * 0.22, h * 0.05), "Torso")
        add_bone("Arm_R", (h * 0.18, -h * 0.15, h * 0.42), (h * 0.24, -h * 0.22, h * 0.05), "Torso")
    else:
        add_bone("Leg_L", (-h * 0.12, 0, h * 0.36), (-h * 0.12, 0, 0.0), "Root")
        add_bone("Leg_R", (h * 0.12, 0, h * 0.36), (h * 0.12, 0, 0.0), "Root")
        add_bone("Arm_L", (-h * 0.18, 0, h * 0.66), (-h * 0.40, 0, h * 0.40), "Torso")
        add_bone("Arm_R", (h * 0.18, 0, h * 0.66), (h * 0.40, 0, h * 0.40), "Torso")

    bpy.ops.object.mode_set(mode="OBJECT")

    # Parent mesh to armature and compute smooth analytical capsule weights (never fails!)
    mesh_obj.parent = arm_obj
    mod = mesh_obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj

    bone_segments = {}
    for b in arm_data.bones:
        bone_segments[b.name] = (b.head_local.copy(), b.tail_local.copy())
        if b.name not in mesh_obj.vertex_groups:
            mesh_obj.vertex_groups.new(name=b.name)

    def seg_dist(p, a, b):
        ab = b - a
        denom = ab.length_squared
        if denom < 1e-8:
            return (p - a).length
        t = max(0.0, min(1.0, (p - a).dot(ab) / denom))
        return (p - (a + ab * t)).length

    falloff = max(0.08, h * 0.16)
    for v in mesh_obj.data.vertices:
        p = v.co
        weights = {}
        total_w = 0.0
        for bname, (a, b) in bone_segments.items():
            if bname == "Root":
                continue
            d = seg_dist(p, a, b)
            # Bias lower legs below hips and arms outside torso width
            if bname in ("Leg_L", "Leg_R") and p.z > h * 0.44:
                d += h * 0.28
            if bname in ("Arm_L", "Arm_R") and abs(p.x) < h * 0.12:
                d += h * 0.25
            w = math.exp(-(d * d) / (falloff * falloff))
            if w > 0.005:
                weights[bname] = w
                total_w += w
        if total_w <= 1e-6:
            mesh_obj.vertex_groups["Torso"].add([v.index], 1.0, "REPLACE")
        else:
            for bname, w in weights.items():
                mesh_obj.vertex_groups[bname].add([v.index], w / total_w, "REPLACE")

    return arm_obj


def pose_reset(arm_obj):
    for pb in arm_obj.pose.bones:
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)


def apply_stepped_pose(arm_obj, anim: str, f: int, n_frames: int, h: float):
    pose_reset(arm_obj)
    pb = arm_obj.pose.bones
    t = f / float(max(1, n_frames))

    if anim == "idle":
        # Punchy 4-frame stepped breathing & ready bounce
        bob = [0.0, -0.025, -0.04, -0.015][f % 4] * h
        pb["Torso"].location = (0, 0, bob)
        pb["Torso"].scale = (1.0 + (-bob / h) * 0.6, 1.0, 1.0 + (bob / h) * 0.8)
        pb["Arm_L"].rotation_euler = (math.radians(-10 if f % 2 == 0 else -16), 0, math.radians(-8))
        pb["Arm_R"].rotation_euler = (math.radians(-12 if f % 2 == 0 else -18), 0, math.radians(8))

    elif anim == "walk":
        # Snappy 6-frame contact-passing-up cycle
        ang = t * 2.0 * math.pi
        stride = math.sin(ang)
        lift_l = max(0.0, math.cos(ang)) * 0.06 * h
        lift_r = max(0.0, -math.cos(ang)) * 0.06 * h
        pb["Leg_L"].rotation_euler = (stride * 0.65, 0, 0)
        pb["Leg_R"].rotation_euler = (-stride * 0.65, 0, 0)
        pb["Leg_L"].location = (0, 0, lift_l)
        pb["Leg_R"].location = (0, 0, lift_r)
        pb["Arm_L"].rotation_euler = (-stride * 0.55, 0, math.radians(-10))
        pb["Arm_R"].rotation_euler = (stride * 0.55, 0, math.radians(10))
        pb["Torso"].location = (0, 0, abs(math.cos(ang)) * 0.045 * h)
        pb["Torso"].rotation_euler = (math.radians(8), stride * math.radians(7), stride * math.radians(8))

    elif anim == "attack":
        # Classic stepped timing: 2 anticipation -> 2 extreme smear/impact -> 2 recovery
        if f in (0, 1):  # Wind-up coil
            k = 0.6 if f == 0 else 1.0
            pb["Torso"].rotation_euler = (math.radians(-12 * k), 0, math.radians(-28 * k))
            pb["Arm_R"].rotation_euler = (math.radians(-85 * k), math.radians(-20 * k), math.radians(35 * k))
            pb["Arm_L"].rotation_euler = (math.radians(25 * k), 0, math.radians(-15))
            pb["Torso"].scale = (1.06, 1.06, 0.90)
        elif f in (2, 3):  # Extreme impact lunge + smear
            k = 1.0 if f == 2 else 0.85
            pb["Torso"].rotation_euler = (math.radians(26 * k), 0, math.radians(42 * k))
            pb["Arm_R"].rotation_euler = (math.radians(78 * k), math.radians(25 * k), math.radians(-40 * k))
            pb["Arm_L"].rotation_euler = (math.radians(-45 * k), 0, math.radians(-25))
            pb["Root"].location = (0, -0.14 * h * k, 0)
            pb["Torso"].scale = (0.92, 1.12, 1.08)
        else:  # Quick settle
            k = 0.45 if f == 4 else 0.15
            pb["Torso"].rotation_euler = (math.radians(12 * k), 0, math.radians(16 * k))
            pb["Arm_R"].rotation_euler = (math.radians(32 * k), 0, math.radians(-12 * k))

    elif anim == "hit":
        pb["Torso"].rotation_euler = (math.radians(-22 if f == 0 else -10), 0, math.radians(-10))
        pb["Head"].rotation_euler = (math.radians(-18), 0, 0)
        pb["Root"].location = (0, 0.10 * h if f == 0 else 0.04 * h, 0)
        pb["Arm_L"].rotation_euler = (0, 0, math.radians(-40))
        pb["Arm_R"].rotation_euler = (0, 0, math.radians(40))

    elif anim == "death":
        # Squash -> stagger -> collapse onto ground
        progress = min(1.0, (f + 1) / float(n_frames))
        pitch = math.radians(-88 * (progress ** 1.35))
        drop_z = -0.15 * h * progress
        pb["Root"].rotation_euler = (pitch, math.radians(16 * progress), math.radians(22 * progress))
        pb["Root"].location = (0, 0.08 * h * progress, drop_z)
        pb["Arm_L"].rotation_euler = (0, 0, math.radians(-55 * progress))
        pb["Arm_R"].rotation_euler = (0, 0, math.radians(55 * progress))


def setup_world_and_light(bible: dict):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.film_transparent = True
    scene.render.filter_size = 0.01
    if hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 1
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"

    # Standard view transform preserves pure vibrant palette tones instead of muddy AgX desaturation
    try:
        scene.view_settings.view_transform = "Standard"
    except Exception:
        pass

    world = bpy.data.worlds.new("PixelWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.18, 0.16, 0.24, 1.0)
        bg.inputs["Strength"].default_value = 0.45

    az = math.radians(bible["lighting"]["key_azimuth_deg"])
    el = math.radians(bible["lighting"]["key_elevation_deg"])
    light_data = bpy.data.lights.new(name="KeySun", type="SUN")
    light_data.energy = 3.2
    light_data.angle = math.radians(2.0)
    light_obj = bpy.data.objects.new(name="KeySun", object_data=light_data)
    scene.collection.objects.link(light_obj)
    light_obj.rotation_euler = Euler((math.radians(90) - el, 0.0, az), "XYZ")

    # Subtle cool rim fill from bottom-right
    fill_data = bpy.data.lights.new(name="RimFill", type="SUN")
    fill_data.energy = 0.7
    fill_data.color = (0.72, 0.80, 1.0)
    fill_obj = bpy.data.objects.new(name="RimFill", object_data=fill_data)
    scene.collection.objects.link(fill_obj)
    fill_obj.rotation_euler = Euler((math.radians(70), 0.0, math.radians(145)), "XYZ")

    return light_obj, fill_obj


def setup_camera_rig(bible: dict, target_height: float, cell_w: int, cell_h: int):
    scene = bpy.context.scene
    scene.render.resolution_x = cell_w
    scene.render.resolution_y = cell_h
    scene.render.resolution_percentage = 100

    pivot = bpy.data.objects.new("CameraTurntable", None)
    pivot.location = (0, 0, target_height * 0.48)
    scene.collection.objects.link(pivot)

    cam_data = bpy.data.cameras.new("OrthoPixelCam")
    cam_data.type = "ORTHO"
    ppu = float(bible["camera"]["ppu"])
    # Ensure full height + dynamic weapon/death poses fit cleanly inside cell_h
    cam_data.ortho_scale = max(cell_h / ppu, target_height * 1.30)
    cam_data.clip_start = 0.1
    cam_data.clip_end = 100.0

    cam_obj = bpy.data.objects.new("OrthoPixelCam", cam_data)
    scene.collection.objects.link(cam_obj)
    cam_obj.parent = pivot

    pitch = math.radians(bible["camera"]["pitch_deg"])
    dist = 10.0
    cam_obj.location = (0.0, -dist * math.cos(pitch), dist * math.sin(pitch))
    cam_obj.rotation_euler = Euler((math.radians(90.0) - pitch, 0.0, 0.0), "XYZ")
    scene.camera = cam_obj
    return pivot, cam_obj


def apply_view_normal_materials(mesh_obj):
    mat = bpy.data.materials.new(name="ViewSpaceNormalMat")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    geom = nt.nodes.new("ShaderNodeNewGeometry")
    vtrans = nt.nodes.new("ShaderNodeVectorTransform")
    vtrans.vector_type = "NORMAL"
    vtrans.convert_from = "WORLD"
    vtrans.convert_to = "CAMERA"
    # Map [-1, 1] -> [0, 1]
    mul = nt.nodes.new("ShaderNodeVectorMath")
    mul.operation = "MULTIPLY_ADD"
    mul.inputs[1].default_value = (0.5, 0.5, 0.5)
    mul.inputs[2].default_value = (0.5, 0.5, 0.5)
    emit = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(geom.outputs["Normal"], vtrans.inputs["Vector"])
    nt.links.new(vtrans.outputs["Vector"], mul.inputs[0])
    nt.links.new(mul.outputs["Vector"], emit.inputs["Color"])
    nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])

    saved = list(mesh_obj.data.materials)
    mesh_obj.data.materials.clear()
    mesh_obj.data.materials.append(mat)
    return saved


def main():
    args = parse_args()
    bible = json.loads(Path(args.bible).resolve().read_text(encoding="utf-8"))
    out_dir = Path(args.out_dir).resolve()
    frames_dir = out_dir / "frames"
    normal_dir = out_dir / "frames_normal"
    frames_dir.mkdir(parents=True, exist_ok=True)
    normal_dir.mkdir(parents=True, exist_ok=True)

    clear_scene()
    glb_path = Path(args.glb).resolve() if args.glb else None
    mesh_obj = import_and_normalize_meshes(glb_path, args.height_m, args.rig_type)
    convert_materials_to_toon(mesh_obj, saturation_boost=1.25)
    arm_obj = build_analytical_rig(mesh_obj, args.height_m, args.rig_type)
    key_light, fill_light = setup_world_and_light(bible)
    pivot, cam_obj = setup_camera_rig(bible, args.height_m, args.cell_w, args.cell_h)

    directions = bible["camera"]["directions"]
    dir_angles = bible["camera"]["direction_angles_deg"]
    anims = bible["animations"]

    # Render color toon pass
    key_base_az = math.radians(bible["lighting"]["key_azimuth_deg"])
    key_el = math.radians(bible["lighting"]["key_elevation_deg"])

    for d in directions:
        yaw = math.radians(dir_angles[d])
        pivot.rotation_euler = Euler((0.0, 0.0, yaw), "XYZ")
        # Keep top-left screen-relative key light consistent across facing directions
        key_light.rotation_euler = Euler((math.radians(90.0) - key_el, 0.0, key_base_az + yaw), "XYZ")
        for anim_name, cfg in anims.items():
            n_frames = cfg["frames"]
            for f in range(n_frames):
                apply_stepped_pose(arm_obj, anim_name, f, n_frames, args.height_m)
                bpy.context.view_layer.update()
                bpy.context.scene.render.filepath = str(frames_dir / f"{anim_name}_{d}_{f:02d}.png")
                bpy.ops.render.render(write_still=True)

    # Render view-space normal pass (2.5D dynamic torch/spell lighting)
    apply_view_normal_materials(mesh_obj)
    for d in directions:
        yaw = math.radians(dir_angles[d])
        pivot.rotation_euler = Euler((0.0, 0.0, yaw), "XYZ")
        for anim_name, cfg in anims.items():
            n_frames = cfg["frames"]
            for f in range(n_frames):
                apply_stepped_pose(arm_obj, anim_name, f, n_frames, args.height_m)
                bpy.context.view_layer.update()
                bpy.context.scene.render.filepath = str(normal_dir / f"{anim_name}_{d}_{f:02d}.png")
                bpy.ops.render.render(write_still=True)

    print(f"[blender] Rendered color + normal frames for {args.id} -> {out_dir}")


if __name__ == "__main__":
    main()
