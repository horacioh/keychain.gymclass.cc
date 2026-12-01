import argparse
import math
from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Vector


def linear(hex_value):
    srgb = [int(hex_value[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v < 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in srgb)


def material(name, color, roughness, metallic=0, texture=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    shader = nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*linear(color), 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    if texture:
        coords = nodes.new("ShaderNodeTexCoord")
        wave = nodes.new("ShaderNodeTexWave")
        wave.bands_direction = 'X'
        wave.inputs["Scale"].default_value = 7.5
        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = .10
        bump.inputs["Distance"].default_value = .002
        links.new(coords.outputs["Object"], wave.inputs["Vector"])
        links.new(wave.outputs["Color"], bump.inputs["Height"])
        links.new(bump.outputs["Normal"], shader.inputs["Normal"])
    return mat


def surface(name, rows, mat):
    count = len(rows[0])
    mesh = bpy.data.meshes.new(name)
    faces = [
        (j * count + i, j * count + (i + 1) % count,
         (j + 1) * count + (i + 1) % count, (j + 1) * count + i)
        for j in range(len(rows) - 1) for i in range(count)
    ]
    faces += [tuple(reversed(range(count))), tuple(range((len(rows) - 1) * count, len(rows) * count))]
    mesh.from_pydata([v for row in rows for v in row], [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    for polygon in mesh.polygons[:-2]:
        polygon.use_smooth = True
    return obj


HEIGHT = .506


def lathe(name, profile, mat, creases=()):
    angles = [2 * math.pi * i / 160 for i in range(160)]
    obj = surface(name, [
        [(x, r * math.cos(t), HEIGHT + r * math.sin(t)) for t in angles]
        for x, r in profile
    ], mat)
    for edge in obj.data.edges:
        start, end = edge.vertices
        if start // 160 == end // 160 and start // 160 in creases:
            edge.use_edge_sharp = True
    return obj


def add_light(name, target, position, power, size, color, width=None):
    data = bpy.data.lights.new(name, "AREA")
    data.energy = power
    data.color = linear(color)
    if width:
        data.shape = "RECTANGLE"
        data.size, data.size_y = size, width
    else:
        data.shape = "DISK"
        data.size = size
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = position
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()


PALETTE = {"grey": "65696d", "yellow": "e7dd00", "orange": "d77800", "green": "00623d"}
EXPLODED_PALETTE = {
    "white": "f4f3ef", "blue": "1951ac", "purple": "662f92", "brown": "733c20",
    "black": "242424", "black-teacher": "242424", **PALETTE,
}
FILAMENT_SWATCHES = {"yellow", "orange"}
BAR = [False, False, True, False, True, False, True, False, True, False, False]


def set_body_color(mat, name, color):
    shader = mat.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = (*linear(color), 1)
    shader.inputs["Specular IOR Level"].default_value = .22 if name in FILAMENT_SWATCHES else .33


def rig():
    body = material("Belt body PLA", "65696d", .43, texture=True)
    body.node_tree.nodes.get("Principled BSDF").inputs["Specular IOR Level"].default_value = .33
    black = material("Black PLA", "242424", .48, texture=True)
    white = material("White PLA", "f4f3ef", .44, texture=True)
    black.node_tree.nodes.get("Principled BSDF").inputs["Specular IOR Level"].default_value = .31
    steel = material("Polished split-ring steel", "d5d7db", .16, 1)
    floor = material("Warm neutral matte studio surface", "c1bab0", .8)

    direction = Vector((.215, -.61, .763)).normalized()
    axial_right = (Vector((1, 0, 0)) - direction * direction.x).normalized()
    axial_up = direction.cross(axial_right)
    roll = math.radians(36)
    right = axial_right * math.cos(roll) + axial_up * math.sin(roll)
    up = -axial_right * math.sin(roll) + axial_up * math.cos(roll)
    target = Vector((0, 0, HEIGHT)) - right * .38 + up * .232
    camera_scale = 7.9

    ellipse_tilt = math.radians(31.7)
    ring_major = right * math.cos(ellipse_tilt) + up * math.sin(ellipse_tilt)
    ring_radius = .864
    ring_x = ring_major * ring_radius - direction * .206
    ring_y = direction.cross(ring_major) * (.725 * ring_radius) - direction * .45
    ring_center = target + right * (-.20467 * camera_scale) + up * (.13933 * camera_scale) - direction * .64

    def ring_offset(angle):
        radians = math.radians(angle)
        return ring_x * math.cos(radians) + ring_y * math.sin(radians)

    entry = ring_center + ring_offset(264)
    exit = ring_center + ring_offset(333)
    hole_axis = (exit - entry).normalized()
    pivot = (entry + exit) / 2

    def make_head():
        head = lathe("Chamfered key-ring end", [
            (-2.30, .426), (-2.296, .445), (-2.232, .498), (-2.208, .5), (-1.146, .5), (-1.142, .495),
        ], body, (0, 2, 3, 4, 5))
        hole_center = pivot + ring_offset(299).normalized() * .10
        bpy.ops.mesh.primitive_cylinder_add(vertices=128, radius=.18, depth=2, location=hole_center)
        cutter = bpy.context.object
        cutter.rotation_euler = hole_axis.to_track_quat('Z', 'Y').to_euler()
        bpy.context.view_layer.objects.active = head
        bpy.context.view_layer.update()
        boolean = head.modifiers.new("Bore for the split ring", "BOOLEAN")
        boolean.object = cutter
        bpy.ops.object.modifier_apply(modifier=boolean.name)
        bpy.data.objects.remove(cutter, do_unlink=True)
        bevel = head.modifiers.new("Soft lip on bore", "BEVEL")
        bevel.width = .007
        bevel.segments = 3
        bevel.limit_method = 'ANGLE'
        return head

    def make_steel(center=ring_center, x=ring_x, y=ring_y):
        cross_section = [
            (.051, .014), (.033, .023), (-.034, .023), (-.052, .014),
            (-.052, -.014), (-.034, -.023), (.033, -.023), (.051, -.014),
        ]
        normal = x.cross(y).normalized()
        rows = []
        for i in range(421):
            angle = math.radians(105 + 713 * i / 420)
            offset = x * math.cos(angle) + y * math.sin(angle)
            outward = offset.normalized()
            rise = -.042 + .084 * i / 420
            rows.append([
                tuple(center + offset + outward * radial + normal * (rise + height))
                for radial, height in cross_section
            ])
        return surface("Two turns of the steel split ring", [row[::-1] for row in rows], steel)

    def assemble(stripes, hanging=False):
        objects = [make_head(), lathe("Chamfered cap", [
            (1.142, .495), (1.146, .5), (2.208, .5), (2.232, .498), (2.296, .445), (2.30, .426),
        ], body, (0, 1, 2, 3, 5)), lathe("Post below the rank rings", [(-1.151, .37), (1.151, .37)], body, (0, 1)), make_steel()]
        if hanging:
            transform([objects[-1]], Matrix.Translation(pivot) @ Matrix.Rotation(math.radians(163), 4, hole_axis)
                      @ Matrix.Translation(-pivot))
        for i in range(len(BAR)):
            pitch = 2.284 / len(BAR)
            a = -1.142 + i * pitch
            b = a + pitch
            objects.append(lathe(f"Rank ring {i + 1:02d}", [
                (a + .002, .494), (a + .007, .5), (b - .007, .5), (b - .002, .494),
            ], white if i in stripes else black, (0, 1, 2, 3)))
        return objects

    def transform(objects, matrix):
        for obj in objects:
            obj.matrix_world = matrix @ obj.matrix_world

    def exploded(variant):
        instructor = variant == "instructor"
        red_bar = variant != "regular"
        top = 2.35 if red_bar else 2.03
        head = make_head()
        shaft = lathe("Threaded post core", [(-1.146, .372), (1.15, .372), (1.16, .286), (1.83, .286)], body, (0, 1, 2, 3))
        rows = []
        for i in range(241):
            t = i / 240
            a = t * 5.4 * math.pi
            amount = min(1, 20 * t, 20 * (1 - t))
            rows.append([
                (1.205 + t * .58 + x, (.282 + r * amount) * math.cos(a), HEIGHT + (.282 + r * amount) * math.sin(a))
                for x, r in [(-.069, 0), (-.023, .073), (.016, .073), (.066, 0)]
            ])
        thread = surface("Male screw thread", rows, body)
        post_scale = 1.16 if instructor else 1
        transform([head, shaft, thread], Matrix.Translation(Vector((-1.59 + 1.83 * (1 - post_scale), top, 0)))
                  @ Matrix.Diagonal((post_scale, 1, 1, 1)))
        bezel = annulus("Open threaded cap", .37, .5, .45, body)
        bezel.location = (1.33, top, .01)
        bpy.ops.mesh.primitive_cylinder_add(vertices=128, radius=.382, depth=.09, location=(1.33, top, .055))
        bpy.context.object.name = "Closed end of the cap"
        bpy.context.object.data.materials.append(body)
        for i in range(3):
            lip = annulus("Internal thread", .32 + i * .012, .383, .035, body)
            lip.location = (1.33, top, .16 + i * .09)
        make_steel(Vector((3.04, top, .067)), Vector((ring_radius, 0, 0)), Vector((0, ring_radius, 0)))
        if red_bar:
            red = material("Red PLA", "dc222a", .46, texture=True)
            ring_rows = [(8, red, .17), (8, red, .17), (8, white, .17)]
            if instructor:
                ring_rows.append((3, white, .34))
            radius, spacing, first_row, row_step = .405, 1.03, .96, 1.13
        else:
            ring_rows = [(6, black, .194), (6, black, .194), (5, white, .194)]
            radius, spacing, first_row, row_step = .5, 1.32, .29, 1.35
        for row, (count, color, thickness) in enumerate(ring_rows):
            for i in range(count):
                piece = annulus("Interchangeable rank ring", .75 * radius, radius, thickness, color)
                piece.location = ((i - (count - 1) / 2) * spacing, first_row - row * row_step, .009)

    bpy.ops.mesh.primitive_plane_add(size=200)
    bpy.context.object.name = "Seamless backdrop"
    bpy.context.object.data.materials.append(floor)

    scene = bpy.context.scene
    scene.world = bpy.data.worlds.new("Soft studio ambience")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (.67, .68, .71, 1)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value = .48
    add_light("Key softbox", (0, 0, 0), (-3.0, -2.2, 7.0), 1150, 6.0, "fff7eb", 5.0)
    add_light("Broad top edge reflection", (0, 0, .5), (-1.1, 4.3, 4.8), 440, 5.0, "f1f5ff", 2.0)
    add_light("Front fill", (0, 0, .5), (3.5, -3, 3), 85, 4.0, "fffaf4")

    camera = bpy.data.cameras.new("Orthographic product camera")
    camera.type = "ORTHO"
    camera_obj = bpy.data.objects.new("Orthographic product camera", camera)
    bpy.context.collection.objects.link(camera_obj)
    scene.camera = camera_obj

    def pose(target, direction, scale, axes=None):
        direction = Vector(direction).normalized()
        camera.ortho_scale = scale
        camera_obj.location = Vector(target) + direction * 14
        camera_obj.rotation_euler = (Matrix((*axes, direction)).transposed().to_euler() if axes
                                     else direction.to_track_quat('Z', 'Y').to_euler())

    return body, assemble, exploded, transform, pose, target, direction, camera_scale, right, up


def annulus(name, inner, outer, height, mat):
    profile = [(outer - .011, 0), (outer, .011), (outer, height - .011),
               (outer - .011, height), (inner + .011, height), (inner, height - .011),
               (inner, .011), (inner + .011, 0)]
    steps = 128
    vertices = [(r * math.cos(a), r * math.sin(a), z) for r, z in profile
                for a in (2 * math.pi * i / steps for i in range(steps))]
    faces = [(j * steps + i, j * steps + (i + 1) % steps, ((j + 1) % len(profile)) * steps + (i + 1) % steps,
              ((j + 1) % len(profile)) * steps + i) for j in range(len(profile)) for i in range(steps)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def stage(view, variant="regular"):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    body, assemble, exploded, transform, pose, target, direction, scale, right, up = rig()
    stripes = [i for i, on in enumerate(BAR) if on]
    if view == "main":
        assemble(stripes)
        pose(target, direction, scale, (right, up))
    elif view == "angle":
        assemble(stripes)
        eye = Vector((-.53, -.53, .66)).normalized()
        along = (Vector((1, 0, 0)) - eye * eye.x).normalized()
        upright = eye.cross(along)
        roll = math.radians(-37)
        horizontal = along * math.cos(roll) + upright * math.sin(roll)
        vertical = -along * math.sin(roll) + upright * math.cos(roll)
        pose(Vector((-.42, 0, .36)), eye, 6.75, (horizontal, vertical))
    elif view == "exploded":
        exploded(variant)
        pose((0, .01, 0), (0, 0, 1), 9.6 if variant == "instructor" else 9,
             (Vector((1, 0, 0)), Vector((0, 1, 0))))
    elif view == "stripes":
        for i in range(5):
            objects = assemble(stripes[4 - i:], hanging=True)
            rotation = Matrix.Rotation(math.pi / 2, 4, 'Y')
            transform(objects, Matrix.Translation(Vector(((i - 2) * 2.55, 0, 2.30))) @ rotation)
        pose((0, 0, 2.55), (0, -1, .15), 15.25)
    else:
        for i, (name, color) in enumerate({"white": "f4f3ef", **PALETTE}.items()):
            mat = body.copy()
            set_body_color(mat, name, color)
            objects = assemble(stripes)
            for obj in objects:
                if obj.data.materials[0] == body:
                    obj.data.materials[0] = mat
            transform(objects, Matrix.Translation(Vector((0, (i - 2) * 1.99, 0))))
        pose(Vector((-.45, 0, .5)), (.31, -.35, .884), 11.7,
             bundle_axes())
    return body


def bundle_axes():
    direction = Vector((.31, -.35, .884)).normalized()
    x = (Vector((1, 0, 0)) - direction * direction.x).normalized()
    y = direction.cross(x)
    return (x + y).normalized(), (y - x).normalized()


def render_to(path, size, samples, swatch_colors=False):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.adaptive_threshold = .035
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = "Khronos PBR Neutral" if swatch_colors else "AgX"
    scene.view_settings.exposure = -.58 if swatch_colors else 0
    floor = bpy.data.materials["Warm neutral matte studio surface"]
    floor.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (
        *linear("b8b8b6" if swatch_colors else "c1bab0"), 1)
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.image_settings.quality = 94
    scene.render.filepath = str(path.resolve())
    bpy.ops.render.render(write_still=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    parser.add_argument("--samples", type=int, default=32)
    parser.add_argument("--scale", type=float, default=1)
    parser.add_argument("--views", nargs="+", choices=["main", "angle", "stripes", "exploded", "bundle"],
                        default=["main", "angle", "stripes", "exploded", "bundle"])
    parser.add_argument("--colors", nargs="+", choices=list(EXPLODED_PALETTE))
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    for view in args.views:
        palette = EXPLODED_PALETTE if view == "exploded" else PALETTE
        dimensions = (2400, 1350) if view == "stripes" else (1000, 1000) if view == "bundle" else (1600, 1600)
        size = tuple(round(axis * args.scale) for axis in dimensions)
        if view == "bundle":
            stage(view)
            render_to(args.output / "belt-bundle-kids.webp", size, args.samples, swatch_colors=True)
            continue
        current_variant = None
        for name in args.colors or palette:
            if name not in palette:
                continue
            variant = {"black": "red-bar", "black-teacher": "instructor"}.get(name, "regular")
            if variant != current_variant:
                body = stage(view, variant)
                current_variant = variant
            set_body_color(body, name, palette[name])
            version = 4 if view == "exploded" else 3
            filename = f"belt-{name}.webp" if view == "main" else f"{name}-{view}-v{version}.webp"
            render_to(args.output / filename, size, args.samples, swatch_colors=name in FILAMENT_SWATCHES)


if __name__ == "__main__":
    main()
