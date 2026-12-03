"""Build and export the iPhone 16 Pro Max flat-pack stand in Blender 5.x.

Run in an open Blender session with exec(open(path, encoding="utf-8").read())
or with blender --background --python path. The CAD profiles and Boolean
operands use millimeters. Finished Blender meshes use meters.
"""

import math
import os
import struct
import tempfile
from itertools import combinations
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree


EXPORT_DIR = Path(r"C:\Users\rekor\.t3\projects\startup\exports")
MM = 0.001
ANGLE = math.radians(65.0)
P0_MM = (0.0, -18.0, 26.0)
P0 = Vector(P0_MM) * MM
U_UP = Vector((0.0, math.cos(ANGLE), math.sin(ANGLE)))
U_FWD = Vector((0.0, -math.sin(ANGLE), math.cos(ANGLE)))
U_BACK = -U_FWD

RIB_THICKNESS = 6.0
RIB_X = 34.0
SLOT_WIDTH = 6.30
HOOK_STARTS = (35.0, 92.0)
HOOK_NECK = 6.5
HOOK_HEAD = 13.0
HOOK_BACK = 3.0
HOOK_FRONT = 0.2
INSERTION_STROKE = 7.75
BRIDGE_THICKNESS = 7.0
BRIDGE_S_MIN, BRIDGE_S_MAX = 20.0, 116.0
TRAY_Y_MIN, TRAY_Y_MAX = -18.0, 64.0
TRAY_THICKNESS = 6.0
PART_WIDTH = 84.0
PUCK_S = 81.5
CUT_PAD = 2.0

PHONE_WIDTH, PHONE_LENGTH, PHONE_DEPTH = 77.6, 163.0, 8.25
PHONE_RADIUS = 11.5
PLATE_CENTER_X = 240.0
PLATE_SIZE = 180.0
PART_GAP = 6.0
PART_NAMES = ("Rib_Left", "Rib_Right", "Spine_Bridge", "Base_Tray")
GENERATED = "iphone16pm_stand_builder"


def yz(s, d):
    """Map phone-frame coordinates in mm to the rib's YZ profile."""
    return (
        P0_MM[1] + s * math.cos(ANGLE) + d * math.sin(ANGLE),
        P0_MM[2] + s * math.sin(ANGLE) - d * math.cos(ANGLE),
    )


def arc(cx, cy, radius, start, end, steps):
    return [
        (cx + radius * math.cos(angle), cy + radius * math.sin(angle))
        for angle in (math.radians(start + (end - start) * i / steps) for i in range(steps + 1))
    ]


def cubic(a, b, c, d, steps):
    """Sample a Bézier segment, omitting its shared starting point."""
    points = []
    for i in range(1, steps + 1):
        t = i / steps
        u = 1.0 - t
        points.append(tuple(u**3 * a[k] + 3 * u**2 * t * b[k] + 3 * u * t**2 * c[k] + t**3 * d[k]
                            for k in (0, 1)))
    return points


def rectangle(x0, x1, y0, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def rounded_rectangle(x0, x1, y0, y1, radius):
    corners = (
        (x1 - radius, y0 + radius, -90, 0),
        (x1 - radius, y1 - radius, 0, 90),
        (x0 + radius, y1 - radius, 90, 180),
        (x0 + radius, y0 + radius, 180, 270),
    )
    return [point for x, y, start, end in corners for point in arc(x, y, radius, start, end, 12)]


def edge_loop(points):
    return list(zip(points, points[1:] + points[:1]))


def area2(points):
    return sum(a[0] * b[1] - a[1] * b[0] for a, b in edge_loop(points))


def inset_loop(points, widths):
    """Inset each vertex along its miter, preserving the marked mating edges."""
    inward = []
    for a, b in edge_loop(points):
        dx, dy = b[0] - a[0], b[1] - a[1]
        length = math.hypot(dx, dy)
        inward.append((-dy / length, dx / length))
    result = []
    for i, ((x, y), width) in enumerate(zip(points, widths)):
        ax, ay = inward[i - 1]
        bx, by = inward[i]
        offset = width / (1.0 + ax * bx + ay * by)
        result.append((x + offset * (ax + bx), y + offset * (ay + by)))
    return result


def mesh_object(name, vertices, faces, collection):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    obj[GENERATED] = True
    collection.objects.link(obj)
    return obj


def along_z(u, v, t):
    return (u, v, t)


def along_x(u, v, t):
    return (t, u, v)


def prism(name, points, low, high, collection, *, axis=along_z, chamfer=0.0, widths=None):
    if widths is None:
        widths = [chamfer] * len(points)
    if area2(points) < 0:
        points, widths = points[::-1], widths[::-1]
    if chamfer:
        inset = inset_loop(points, widths)
        levels = [(low, inset), (low + chamfer, points), (high - chamfer, points), (high, inset)]
    else:
        levels = [(low, points), (high, points)]

    n = len(points)
    vertices = [axis(u, v, level) for level, loop in levels for u, v in loop]
    last = (len(levels) - 1) * n
    faces = [tuple(reversed(range(n))), tuple(range(last, last + n))]
    for lower in range(0, last, n):
        for i in range(n):
            j = (i + 1) % n
            faces.append((lower + i, lower + j, lower + n + j, lower + n + i))
    return mesh_object(name, vertices, faces, collection)


def remove_mesh_object(obj):
    mesh = obj.data
    bpy.data.objects.remove(obj, do_unlink=True)
    if mesh.users == 0:
        bpy.data.meshes.remove(mesh)


def normalize_mesh(mesh, *, triangulate=False):
    bm = bmesh.new()
    try:
        bm.from_mesh(mesh)
        if triangulate:
            bmesh.ops.triangulate(bm, faces=list(bm.faces), quad_method="BEAUTY", ngon_method="EAR_CLIP")
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bm.to_mesh(mesh)
        mesh.update()
    finally:
        bm.free()


def mesh_report(mesh):
    bm = bmesh.new()
    try:
        bm.from_mesh(mesh)
        counts = (
            sum(not e.is_manifold for e in bm.edges),
            sum(e.is_boundary for e in bm.edges),
            sum(not v.link_edges for v in bm.verts),
            sum(e.is_manifold and not e.is_contiguous for e in bm.edges),
        )
        return counts, bm.calc_volume(signed=True)
    finally:
        bm.free()


def boolean_result(obj, cutter, operation, *, prefer_exact=False):
    mod = obj.modifiers.new(name=cutter.name, type="BOOLEAN")
    try:
        mod.operation = operation
        mod.object = cutter
        available = {item.identifier for item in mod.bl_rna.properties["solver"].enum_items}
        order = ("EXACT", "MANIFOLD") if prefer_exact else ("MANIFOLD", "EXACT")
        source_volume = mesh_report(obj.data)[1] if operation == "DIFFERENCE" else None
        for solver in order:
            if solver not in available:
                continue
            mod.solver = solver
            depsgraph = bpy.context.evaluated_depsgraph_get()
            result = bpy.data.meshes.new_from_object(obj.evaluated_get(depsgraph), depsgraph=depsgraph)
            if operation == "INTERSECT":
                return result
            counts, volume = mesh_report(result)
            if not any(counts) and 0.0 < volume < source_volume:
                return result
            bpy.data.meshes.remove(result)
        raise RuntimeError(f"{operation} failed for {obj.name} with {cutter.name}")
    finally:
        obj.modifiers.remove(mod)


def cut(obj, cutter):
    try:
        solid = boolean_result(obj, cutter, "DIFFERENCE")
        old = obj.data
        name = old.name
        obj.data = solid
        bpy.data.meshes.remove(old)
        solid.name = name
    finally:
        remove_mesh_object(cutter)


def finish_solid(obj, material, *, printable=False):
    normalize_mesh(obj.data, triangulate=printable)
    obj.data.transform(Matrix.Scale(MM, 4))
    obj.data.update()
    obj.data.materials.clear()
    obj.data.materials.append(material)
    for poly in obj.data.polygons:
        poly.material_index = 0
    return obj


# Stand parts -----------------------------------------------------------------


def rib_profile():
    profile = [
        (-36.0, 0.0), (-18.25, 0.0), (-18.25, 6.25), (-11.75, 6.25),
        (-11.75, 3.0), (57.75, 3.0), (57.75, 6.25), (64.25, 6.25),
        (64.25, 0.0), (78.0, 0.0), (78.0, 10.0),
    ]
    rear_start = len(profile) - 1
    shoulder = (64.25, 26.0)
    profile += cubic(profile[-1], (76.2, 15.0), (70.0, 21.0), shoulder, 8)
    profile += cubic(profile[-1], (55.625, 33.5), (35.5, 32.0), (27.0, 46.5), 16)
    profile += cubic(profile[-1], (18.5, 61.0), (37.0, 93.5), yz(114.0, 20.0), 18)
    profile += cubic(profile[-1], yz(120.0, 19.8), yz(117.7, 7.0), yz(114.0, 7.0), 8)
    rear_end = len(profile) - 1

    for s in reversed(HOOK_STARTS):
        profile.extend(yz(h, d) for h, d in (
            (s + HOOK_NECK, BRIDGE_THICKNESS), (s + HOOK_NECK, HOOK_BACK),
            (s + HOOK_HEAD - 0.5, HOOK_BACK), (s + HOOK_HEAD, HOOK_BACK - 0.5),
            (s + HOOK_HEAD, HOOK_FRONT), (s, HOOK_FRONT), (s, BRIDGE_THICKNESS),
        ))

    profile.extend(yz(s, d) for s, d in ((19.7, 7.0), (19.7, 0.0), (0.0, 0.0), (0.0, -14.5)))
    nose_start = len(profile)
    profile.extend(yz(s, d) for d, s in arc(-16.75, 6.25, 2.25, 0, 180, 12))
    profile.append(yz(2.0, -19.0))
    profile += cubic(profile[-1], yz(-3.0, -19.0), (-35.7, 27.5), (-34.9, 24.2), 8)
    profile += cubic(profile[-1], (-34.1, 20.9), (-23.6, 16.4), (-25.5, 12.0), 8)
    profile += cubic(profile[-1], (-27.4, 7.6), (-36.0, 7.5), (-36.0, 2.5), 8)

    # Keep the dimensioned desk, tray, shelf and bayonet faces intact.
    widths = [0.0] * len(profile)
    for i in range(rear_start, rear_end):
        widths[i] = 0.6
    for i in range(nose_start + 4, len(profile)):
        widths[i] = 0.6
    return profile, widths


def truss_window():
    start = (-2.0, 14.9)
    window = [start]
    window += cubic(window[-1], (8.0, 14.2), (22.0, 14.2), (28.8, 15.9), 12)
    window += cubic(window[-1], (35.6, 17.6), (24.6, 25.0), (19.1, 35.5), 12)
    window += cubic(window[-1], (15.8, 41.8), (11.6, 42.1), (7.2, 36.4), 10)
    window += cubic(window[-1], (0.9, 28.2), (-15.7, 15.86), start, 14)
    return window[:-1]


def build_ribs(collection, material, outline, widths):
    half = RIB_THICKNESS / 2.0
    left = prism("Stand_Rib_Left", outline, -half, half, collection,
                 axis=along_x, chamfer=0.6, widths=widths)
    window = prism("Truss window cutter", truss_window(), -half - CUT_PAD, half + CUT_PAD,
                   collection, axis=along_x)
    cut(left, window)
    finish_solid(left, material, printable=True)
    right = left.copy()
    right.name = "Stand_Rib_Right"
    collection.objects.link(right)
    left.location.x = -RIB_X * MM
    right.location.x = RIB_X * MM
    return left, right


def circle_with_neck(center, radius, half_width, stem_end):
    """Return the outline of a disk joined to a straight stem toward -Y."""
    alpha = math.degrees(math.acos(half_width / radius))
    circle = []
    limits = (-alpha, 0.0, 90.0, 180.0, 180.0 + alpha)
    for start, end in zip(limits[:-1], limits[1:]):
        circle.extend(arc(0.0, center, radius, start, end, math.ceil((end - start) / 3.0))[:-1])
    shoulder = center - math.sqrt(radius * radius - half_width * half_width)
    circle[0] = (half_width, shoulder)
    circle.append((-half_width, shoulder))
    return [(-half_width, stem_end), (half_width, stem_end), *circle]


def puck_cutter(collection):
    """One stepped cutter keeps the channel and puck floor seamless."""
    half_width = 3.1
    stem = BRIDGE_S_MIN - CUT_PAD
    exit_end = BRIDGE_S_MIN + 12.0
    points = circle_with_neck(PUCK_S, 56.4 / 2.0, half_width, stem)
    points.insert(2, (half_width, exit_end))
    points.append((-half_width, exit_end))
    n = len(points)
    deep = (0, 1, 2, n - 1)
    shallow = tuple(range(2, n))
    floor = BRIDGE_THICKNESS - 5.4
    high = BRIDGE_THICKNESS + CUT_PAD

    vertices = [(x, s, z) for z in (floor, high) for x, s in points]
    vertices.extend((*points[i], -CUT_PAD) for i in deep)
    faces = [shallow[::-1], tuple(n + i for i in deep), tuple(n + i for i in shallow)]
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, n + j, n + i))
    faces.append(tuple(range(2 * n + 3, 2 * n - 1, -1)))
    for k, i in enumerate(deep):
        next_k = (k + 1) % 4
        faces.append((2 * n + k, 2 * n + next_k, deep[next_k], i))
    return mesh_object("MagSafe recess and cable exit cutter", vertices, faces, collection)


def phone_transform(local_z_origin=0.0):
    """Local X / s / -d is a right-handed frame."""
    frame = Matrix((Vector((1.0, 0.0, 0.0)), U_UP, U_FWD)).transposed().to_4x4()
    frame.translation = P0 + local_z_origin * MM * U_FWD
    return frame


def build_bridge(collection, material, outline):
    bridge = prism("Stand_Spine_Bridge", outline, 0.0, BRIDGE_THICKNESS, collection, chamfer=0.8)
    cut(bridge, puck_cutter(collection))
    center_hole = arc(0.0, PUCK_S, 16.0, 0, 360, 96)[:-1]
    cut(bridge, prism("Puck push-through cutter", center_hole, -CUT_PAD,
                      BRIDGE_THICKNESS + CUT_PAD, collection))

    for x in (-RIB_X, RIB_X):
        for s in HOOK_STARTS:
            entry = s - 8.0
            ledge = s + HOOK_NECK + 0.2
            pocket_end = s + HOOK_HEAD + 1.0
            low, high = -CUT_PAD, BRIDGE_THICKNESS + CUT_PAD
            pocket_floor = BRIDGE_THICKNESS - (HOOK_BACK + 0.2)
            profile = [(entry, low), (ledge, low), (ledge, pocket_floor),
                       (pocket_end, pocket_floor), (pocket_end, high), (entry, high)]
            cut(bridge, prism("Bayonet mortise cutter", profile, x - SLOT_WIDTH / 2.0,
                              x + SLOT_WIDTH / 2.0, collection, axis=along_x))

    finish_solid(bridge, material, printable=True)
    bridge.matrix_world = phone_transform(-BRIDGE_THICKNESS)
    return bridge


def build_tray(collection, material, outline):
    tray = prism("Stand_Base_Tray", outline, 0.0, TRAY_THICKNESS, collection, chamfer=0.7)
    high = TRAY_THICKNESS + CUT_PAD
    for x in (-RIB_X, RIB_X):
        pocket = rectangle(x - SLOT_WIDTH / 2.0, x + SLOT_WIDTH / 2.0, -12.0, 58.0)
        cut(tray, prism("Rib lock channel cutter", pocket, 2.8, high, collection))
    dish = rounded_rectangle(-23.0, 23.0, -6.0, 46.0, 10.0)
    cut(tray, prism("Valet dish cutter", dish, 3.6, high, collection))
    reverse_keyhole = circle_with_neck(-57.5, 3.2, 2.1, -TRAY_Y_MAX - CUT_PAD)
    keyhole = [(x, -y) for x, y in reverse_keyhole]
    cut(tray, prism("USB-C parking keyhole cutter", keyhole, -CUT_PAD, high, collection))
    return finish_solid(tray, material, printable=True)


# Flat layouts -----------------------------------------------------------------

# With the specified outlines and 6 mm spacing, the verified combined layout
# occupies about 208.8 x 208.7 mm. Two jobs cover a 180 mm bed. The positions
# below are layout inputs only. They never change the size of any part.
FULL_PLATE_SIZE = 210.0
FULL_LAYOUT = {
    "Spine_Bridge": (51.4182, 31.8287, 99.5124, False),
    "Base_Tray": (57.8584, -61.8227, 181.4905, False),
    "Rib_Left": (-66.6146, 52.7466, -52.7000, False),
    "Rib_Right": (-26.0305, -56.4994, 11.4868, True),
}
PLATE_A = {
    "Spine_Bridge": (0.0, -44.5, 90.0, False),
    "Base_Tray": (0.0, 45.5, 0.0, False),
}
PLATE_B = {
    "Rib_Left": (69.3827, 9.8676, 76.1911, False),
    "Rib_Right": (-71.5624, -40.8915, -117.1680, True),
}


def cross2(a, b, c):
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])


def point_segment_distance(p, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    fraction = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)
    t = max(0.0, min(1.0, fraction))
    return math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)


def outline_gap(first, second):
    gap = math.inf
    for a, b in edge_loop(first):
        for c, d in edge_loop(second):
            if cross2(a, b, c) * cross2(a, b, d) < 0.0 and cross2(c, d, a) * cross2(c, d, b) < 0.0:
                return 0.0
            gap = min(gap, point_segment_distance(a, c, d), point_segment_distance(b, c, d),
                      point_segment_distance(c, a, b), point_segment_distance(d, a, b))
    return gap


def inside_outline(point, outline):
    x, y = point
    inside = False
    for a, b in edge_loop(outline):
        if (a[1] > y) != (b[1] > y):
            edge_x = a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1])
            if x < edge_x:
                inside = not inside
    return inside


def flat_pose(name, placement):
    """Return a rigid flattening matrix with a millimeter translation."""
    x, y, degrees, flip = placement
    if name.startswith("Rib_"):
        sign = -1.0 if flip else 1.0
        base_pose = Matrix(((0, sign, 0, 0), (0, 0, 1, 0),
                            (sign, 0, 0, RIB_THICKNESS / 2.0), (0, 0, 0, 1)))
    else:
        middle = ((BRIDGE_S_MIN + BRIDGE_S_MAX) if name == "Spine_Bridge" else (TRAY_Y_MIN + TRAY_Y_MAX)) / 2.0
        base_pose = Matrix.Translation((0, -middle, 0))
    return Matrix.Translation((x, y, 0)) @ Matrix.Rotation(math.radians(degrees), 4, "Z") @ base_pose


def bounds(points):
    coordinates = list(zip(*points))
    return tuple(min(axis) for axis in coordinates), tuple(max(axis) for axis in coordinates)


def checked_layout(label, placements, outlines, size, center_x=0.0):
    poses = {name: flat_pose(name, placement) for name, placement in placements.items()}
    footprints = {}
    for name, pose in poses.items():
        if name.startswith("Rib_"):
            points = (Vector((0.0, y, z)) for y, z in outlines[name])
        else:
            points = (Vector((x, y, 0.0)) for x, y in outlines[name])
        footprints[name] = [(p.x, p.y) for p in (pose @ point for point in points)]

    low, high = bounds(p for footprint in footprints.values() for p in footprint)
    width, depth = (b - a for a, b in zip(low, high))
    assert max(width, depth) <= size, f"{label} exceeds its {size:g} mm bed: {width:.3f} x {depth:.3f} mm"
    min_gap = math.inf
    for (name_a, a), (name_b, b) in combinations(footprints.items(), 2):
        gap = outline_gap(a, b)
        assert gap >= PART_GAP and not (inside_outline(a[0], b) or inside_outline(b[0], a)), (
            f"{label}: {name_a} / {name_b} gap {gap:.3f} mm"
        )
        min_gap = min(min_gap, gap)

    offset = Vector((center_x - (low[0] + high[0]) / 2.0, -(low[1] + high[1]) / 2.0, 0.0))
    for pose in poses.values():
        pose.translation = (pose.translation + offset) * MM
    print(f"{label}: {width:.3f} x {depth:.3f} mm on {size:g} mm bed, gap {min_gap:.3f} mm")
    return poses


def build_print_copies(collection, assembled, poses):
    printing = {}
    for name, original in assembled.items():
        obj = original.copy()
        obj.name = f"Print_{name}"
        collection.objects.link(obj)
        obj.matrix_world = poses[name]
        printing[name] = obj
    return printing


# Reference objects and studio ------------------------------------------------


def shader_input(node, identifier):
    return next(socket for socket in node.inputs if socket.identifier == identifier)


def srgb_color(hex_color):
    srgb = [int(hex_color[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    linear = [value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4 for value in srgb]
    return (*linear, 1.0)


def material(name, color, roughness, metallic=0.0):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    rgba = srgb_color(color)
    mat.diffuse_color = rgba
    bsdf = next(node for node in mat.node_tree.nodes if node.type == "BSDF_PRINCIPLED")
    shader_input(bsdf, "Base Color").default_value = rgba
    shader_input(bsdf, "Roughness").default_value = roughness
    shader_input(bsdf, "Metallic").default_value = metallic
    return mat


def phone_reference(collection):
    titanium = material("iPhone Desert Titanium", "C6B49D", 0.32, 0.75)
    screen_glass = material("iPhone Screen Glass", "10151D", 0.14, 0.18)
    lens_ring = material("iPhone Camera Trim", "55535B", 0.26, 0.72)
    lens_glass = material("iPhone Camera Glass", "161C29", 0.12, 0.32)
    half = PHONE_WIDTH / 2.0
    body_profile = rounded_rectangle(-half, half, 0.0, PHONE_LENGTH, PHONE_RADIUS)
    body = prism("Ref_iPhone_16_Pro_Max", body_profile, 0.0, PHONE_DEPTH, collection, chamfer=0.38)
    seat = rounded_rectangle(-37.28, 37.28, 1.65, PHONE_LENGTH - 1.60, 10.25)
    cut(body, prism("Reference display recess cutter", seat, PHONE_DEPTH - 0.48,
                    PHONE_DEPTH + CUT_PAD, collection))
    finish_solid(body, titanium)
    # The exact P0 is the nominal phone and puck registration plane.
    body.matrix_world = phone_transform()
    body["nominal dimensions mm"] = [PHONE_LENGTH, PHONE_WIDTH, PHONE_DEPTH]
    body["mass g"] = 227.0

    display = rounded_rectangle(-37.24, 37.24, 1.69, PHONE_LENGTH - 1.64, 10.21)
    screen = prism("Ref_iPhone_Screen", display, PHONE_DEPTH - 0.47, PHONE_DEPTH - 0.025,
                   collection, chamfer=0.04)
    finish_solid(screen, screen_glass)
    screen.parent = body

    # +X is the upper-left camera side as viewed from behind the phone.
    camera_x, camera_s = 17.5, 141.5
    a = 39.0 / 2.0
    camera_outline = rounded_rectangle(camera_x - a, camera_x + a, camera_s - a, camera_s + a, 9.2)
    island = prism("Ref_iPhone_Camera_Plateau", camera_outline, -4.3, 0.04, collection, chamfer=0.65)
    finish_solid(island, titanium)
    island.parent = body

    cameras = ((camera_x + 8.2, camera_s + 8.25), (camera_x + 8.2, camera_s - 8.25),
               (camera_x - 6.8, camera_s))
    for number, (x, s) in enumerate(cameras, 1):
        trim_outline = arc(x, s, 7.1, 0, 360, 64)[:-1]
        trim = prism(f"Ref_iPhone_Camera_{number}_Trim", trim_outline, -5.25, -4.26,
                     collection, chamfer=0.16)
        finish_solid(trim, lens_ring)
        trim.parent = body
        glass_outline = arc(x, s, 5.6, 0, 360, 64)[:-1]
        glass = prism(f"Ref_iPhone_Camera_{number}_Lens", glass_outline, -5.42, -5.21,
                      collection, chamfer=0.08)
        finish_solid(glass, lens_glass)
        glass.parent = body
    return body


def plate_border(collection, name, size, height, border_material):
    h = size / 2.0
    width = 0.65
    outside = rectangle(-h, h, -h, h)
    inside = rectangle(-h + width, h - width, -h + width, h - width)
    points = [((x + PLATE_CENTER_X) * MM, y * MM, height * MM) for x, y in outside + inside]
    faces = [(i, (i + 1) % 4, (i + 1) % 4 + 4, i + 4) for i in range(4)]
    border = mesh_object(name, points, faces, collection)
    border.data.materials.append(border_material)
    border.hide_render = True
    return border


def point_at(obj, position_mm, target_mm):
    obj.location = Vector(position_mm) * MM
    obj.rotation_euler = (Vector(target_mm) * MM - obj.location).to_track_quat("-Z", "Y").to_euler()


def studio(scene, references, collection):
    floor = mesh_object("Ref_Studio_Floor", [(x * MM, y * MM, -0.5 * MM)
                        for x, y in rectangle(-1500.0, 1500.0, -1500.0, 1500.0)], [(0, 1, 2, 3)], references)
    floor.data.materials.append(material("Studio Matte Ground", "899098", 0.82))
    border_mat = material("Print Bed Border", "55636D", 0.70)
    plate_border(references, "Ref_BuildPlate_180mm", PLATE_SIZE, -0.3, border_mat)
    plate_border(references, "Ref_BuildPlate_210mm", FULL_PLATE_SIZE, -0.3, border_mat)

    world = bpy.data.worlds.get("Stand Studio World") or bpy.data.worlds.new("Stand Studio World")
    bg = next(node for node in world.node_tree.nodes if node.type == "BACKGROUND")
    shader_input(bg, "Color").default_value = (0.52, 0.60, 0.72, 1.0)
    shader_input(bg, "Strength").default_value = 0.24
    scene.world = world

    lights = (
        ("Studio_Key", (-200, -240, 350), (0, 10, 75), 18.0, 230.0, (1.0, 0.89, 0.78)),
        ("Studio_Fill", (240, -95, 175), (0, 0, 65), 8.0, 210.0, (0.78, 0.88, 1.0)),
        ("Studio_Rim", (85, 245, 285), (0, 18, 94), 22.0, 155.0, (1.0, 0.94, 0.86)),
    )
    for name, position, target, power, size, color in lights:
        lamp = bpy.data.lights.new(name, type="AREA")
        lamp.shape = "DISK"
        lamp.energy = power
        lamp.size = size * MM
        lamp.color = color
        obj = bpy.data.objects.new(name, lamp)
        obj[GENERATED] = True
        collection.objects.link(obj)
        point_at(obj, position, target)

    camera_data = bpy.data.cameras.new("Studio_Camera")
    camera_data.lens = 59.0
    camera_data.clip_start = 1.0 * MM
    camera_data.clip_end = 5000.0 * MM
    camera = bpy.data.objects.new("Studio_Camera", camera_data)
    camera[GENERATED] = True
    collection.objects.link(camera)
    point_at(camera, (245.0, -365.0, 235.0), (0.0, 14.0, 83.0))
    scene.camera = camera
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 1060
    scene.render.resolution_percentage = 100
    return camera


# STL export and verification -------------------------------------------------


def world_points(obj, pose=None):
    matrix = obj.matrix_world if pose is None else pose
    return [matrix @ v.co for v in obj.data.vertices]


def centered_pose(obj, pose):
    pose = pose.copy()
    lo, hi = bounds(world_points(obj, pose))
    pose.translation -= Vector(((lo[0] + hi[0]) / 2.0, (lo[1] + hi[1]) / 2.0, lo[2]))
    return pose


def file_layouts(printing, full, job_a, job_b):
    jobs = {}
    for name, obj in printing.items():
        pose = flat_pose(name, (0.0, 0.0, 0.0, False))
        pose.translation *= MM
        jobs[f"Stand_{name}.stl"] = {name: centered_pose(obj, pose)}
    use_origin = Matrix.Translation((-PLATE_CENTER_X * MM, 0.0, 0.0))
    jobs[f"iPhone16ProMax_Stand_FullPlate_{FULL_PLATE_SIZE:g}mm.stl"] = {
        name: use_origin @ pose for name, pose in full.items()
    }
    jobs[f"iPhone16ProMax_Stand_Plate_A_{PLATE_SIZE:g}mm.stl"] = job_a
    jobs[f"iPhone16ProMax_Stand_Plate_B_{PLATE_SIZE:g}mm.stl"] = job_b
    return jobs


def export_stl(path, poses, printing):
    layer = bpy.context.view_layer
    active = layer.objects.active
    selected = [obj for obj in layer.objects if obj.select_get()]
    parts = [(printing[name], pose) for name, pose in poses.items()]
    old_matrices = [(obj, obj.matrix_world.copy()) for obj, _ in parts]
    try:
        for obj in selected:
            obj.select_set(False)
        for obj, pose in parts:
            obj.matrix_world = pose
            obj.select_set(True)
        layer.objects.active = parts[0][0]
        layer.update()
        result = bpy.ops.wm.stl_export(
            filepath=str(path), check_existing=False, ascii_format=False, export_selected_objects=True,
            global_scale=1000.0, use_scene_unit=False, forward_axis="Y", up_axis="Z", apply_modifiers=False,
        )
        assert "FINISHED" in result, f"STL export failed: {path}"
    finally:
        for obj, pose in old_matrices:
            obj.matrix_world = pose
            obj.select_set(False)
        for obj in selected:
            obj.select_set(True)
        layer.objects.active = active
        layer.update()


def intersection_volume_mm3(first, second, collection):
    """Resolve BVH surface contacts using a solid intersection in mm space."""
    operands = []
    try:
        for obj in (first, second):
            mesh = obj.data.copy()
            mesh.transform(Matrix.Scale(1.0 / MM, 4) @ obj.matrix_world)
            mesh.update()
            copy = bpy.data.objects.new("Clearance check operand", mesh)
            collection.objects.link(copy)
            operands.append(copy)
        intersection = boolean_result(*operands, "INTERSECT", prefer_exact=True)
        try:
            return abs(mesh_report(intersection)[1])
        finally:
            bpy.data.meshes.remove(intersection)
    finally:
        for operand in operands:
            remove_mesh_object(operand)


def verify_assembly(assembled):
    collection = assembled["Rib_Left"].users_collection[0]
    boxes, trees = {}, {}
    for obj in assembled.values():
        vertices = [point / MM for point in world_points(obj)]
        boxes[obj] = bounds(vertices)
        trees[obj] = BVHTree.FromPolygons(vertices, [tuple(p.vertices) for p in obj.data.polygons],
                                         all_triangles=True)

    for first, second in combinations(assembled.values(), 2):
        low_a, high_a = boxes[first]
        low_b, high_b = boxes[second]
        label = f"{first.name} / {second.name}"
        if any(a < b or c < d for a, b, c, d in zip(high_a, low_b, high_b, low_a)):
            print(f"{label}: separated bounds")
            continue
        hits = len(trees[first].overlap(trees[second]))
        volume = intersection_volume_mm3(first, second, collection)
        # Float transforms on the intentional d=7 shoulder contact can leave a
        # numerical skin. 0.02 mm^3 is below 0.00005 mm over that bearing area.
        assert volume <= 0.02, f"{label}: intersecting solids, {volume:.6f} mm^3"
        print(f"{label}: {hits} BVH face pairs, penetration {volume:.6f} mm^3")


def read_binary_stl(path):
    record = struct.Struct("<12fH")
    with path.open("rb") as stream:
        stream.read(80)
        triangle_count, = struct.unpack("<I", stream.read(4))
        payload = stream.read()
    assert triangle_count > 0 and len(payload) == triangle_count * record.size, f"Invalid binary STL: {path}"
    vertices = []
    for triangle in record.iter_unpack(payload):
        a, b, c = triangle[3:6], triangle[6:9], triangle[9:12]
        assert len({a, b, c}) == 3, f"Collapsed STL triangle in {path.name}"
        vertices.extend((a, b, c))
    assert all(math.isfinite(v) for point in vertices for v in point), f"Invalid coordinates in {path.name}"
    return triangle_count, bounds(vertices)


def verify_flat_support(obj):
    points = world_points(obj)
    assert abs(min(point.z for point in points)) <= 0.005 * MM, f"{obj.name} is off the print bed"
    orientation = obj.matrix_world.to_3x3()
    obj.data.calc_loop_triangles()
    limit = -math.sqrt(0.5) - 0.00002  # Allow float roundoff on the 45-degree chamfers.
    for face in obj.data.loop_triangles:
        if (orientation @ face.normal).z < limit:
            assert max(points[i].z for i in face.vertices) <= 0.005 * MM, (
                f"{obj.name}: face {face.polygon_index} needs support"
            )


def verify_all(assembled, printing, jobs, directory):
    for obj in (*assembled.values(), *printing.values()):
        counts, volume = mesh_report(obj.data)
        assert counts == (0, 0, 0, 0) and volume > 0.0, (
            f"{obj.name}: non-manifold, boundary, loose, winding = {counts}, signed volume = {volume}"
        )
        print(f"{obj.name}: 0 non-manifold edges, 0 boundary edges, 0 loose vertices")
    for obj in printing.values():
        verify_flat_support(obj)
    print("Flat print copies: bed contact and 45-degree overhang limit verified")
    verify_assembly(assembled)

    for filename, poses in jobs.items():
        triangles, (low, high) = read_binary_stl(directory / filename)
        expected_triangles = 0
        expected_points = []
        for name, pose in poses.items():
            obj = printing[name]
            obj.data.calc_loop_triangles()
            expected_triangles += len(obj.data.loop_triangles)
            expected_points.extend(world_points(obj, pose))
        assert triangles == expected_triangles, f"{filename}: expected {expected_triangles} triangles, got {triangles}"
        expected = bounds(expected_points)
        assert all(abs(actual - target / MM) <= 0.005 for a, b in zip((low, high), expected)
                   for actual, target in zip(a, b)), f"{filename}: STL bounds differ from the flattened mesh (mm)"
        assert abs(low[2]) <= 0.005, f"{filename}: Z minimum is {low[2]:.6f} mm"
        assert all(abs(low[i] + high[i]) <= 0.01 for i in (0, 1)), f"{filename}: XY bounds are off-center"
        size = [b - a for a, b in zip(low, high)]
        print(f"{filename}: {triangles} triangles, {size[0]:.5f} x {size[1]:.5f} x {size[2]:.5f} mm, "
              f"Z min {low[2]:.6f} mm")


def prepare_scene():
    scene = bpy.context.scene
    if bpy.context.object and bpy.context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    defaults = {"Cube": "MESH", "Camera": "CAMERA", "Light": "LIGHT"}
    data_sets = {"MESH": bpy.data.meshes, "CAMERA": bpy.data.cameras, "LIGHT": bpy.data.lights}
    for obj in list(scene.objects):
        if not obj.get(GENERATED) and defaults.get(obj.name) != obj.type:
            continue
        data, data_set = obj.data, data_sets.get(obj.type)
        bpy.data.objects.remove(obj, do_unlink=True)
        if data_set is not None and data is not None and data.users == 0:
            data_set.remove(data)

    units = scene.unit_settings
    units.system = "METRIC"
    units.scale_length = 0.001
    units.length_unit = "MILLIMETERS"
    return scene


def scene_collection(scene, name):
    collection = scene.collection.children.get(name)
    if collection is None:
        collection = bpy.data.collections.new(name)
        scene.collection.children.link(collection)
    return collection


def frame_viewport():
    windows = list(bpy.context.window_manager.windows) if bpy.context.window_manager else []
    if not windows and bpy.context.window is not None:
        windows = [bpy.context.window]
    for window in windows:
        for area in window.screen.areas:
            if area.type != "VIEW_3D":
                continue
            view = area.spaces.active
            view.clip_start = 1.0 * MM
            view.clip_end = 100.0
            view.region_3d.view_location = Vector((110.0, 5.0, 50.0)) * MM
            view.region_3d.view_distance = 450.0 * MM
            view.region_3d.view_rotation = Vector((140.0, -340.0, 210.0)).to_track_quat("Z", "Y")
            view.region_3d.view_perspective = "PERSP"
            view.shading.type = "MATERIAL"
            view.shading.color_type = "MATERIAL"
            view.overlay.show_extras = False
            area.tag_redraw()


def check_design(outline, widths):
    window = truss_window()
    inset = inset_loop(outline, widths)
    wall = min(outline_gap(window, outline), outline_gap(window, inset))
    assert inside_outline(window[0], inset) and wall >= 10.0, f"Truss wall is only {wall:.3f} mm"
    # Offer the bridge from the front, 7.75 mm upslope, then slide it down.
    assert INSERTION_STROKE < 8.0 and HOOK_HEAD - INSERTION_STROKE < HOOK_NECK + 0.2
    cable_axis_distance = yz(0.0, -PHONE_DEPTH / 2.0)[1] / math.sin(ANGLE)
    bearing_x = RIB_X - RIB_THICKNESS / 2.0
    corner_dx = max(0.0, bearing_x - (PHONE_WIDTH / 2.0 - PHONE_RADIUS))
    corner_drop = PHONE_RADIUS - math.sqrt(PHONE_RADIUS**2 - corner_dx**2)
    print(f"Minimum truss wall {wall:.3f} mm. Bayonet insertion stroke {INSERTION_STROKE:.2f} mm.")
    print(f"USB-C axis to desk: {cable_axis_distance:.2f} mm at the nominal anchor. "
          f"A bare rounded phone settles about {corner_drop:.2f} mm along the shelf under load.")


def main():
    rib_outline, rib_widths = rib_profile()
    half = PART_WIDTH / 2.0
    bridge_outline = rounded_rectangle(-half, half, BRIDGE_S_MIN, BRIDGE_S_MAX, 9.0)
    tray_outline = rounded_rectangle(-half, half, TRAY_Y_MIN, TRAY_Y_MAX, 9.0)
    outlines = dict(zip(PART_NAMES, (rib_outline, rib_outline, bridge_outline, tray_outline)))
    check_design(rib_outline, rib_widths)
    full = checked_layout("Combined layout", FULL_LAYOUT, outlines, FULL_PLATE_SIZE, PLATE_CENTER_X)
    job_a = checked_layout("180 mm job A", PLATE_A, outlines, PLATE_SIZE)
    job_b = checked_layout("180 mm job B", PLATE_B, outlines, PLATE_SIZE)

    scene = prepare_scene()
    assembled_collection = scene_collection(scene, "01_Assembled_Stand")
    print_collection = scene_collection(scene, "02_Print_Plate_Flat")
    references = scene_collection(scene, "03_Reference_Objects")
    studio_collection = scene_collection(scene, "04_Studio")
    print_collection.hide_render = False
    print_collection["Combined bed size mm"] = FULL_PLATE_SIZE
    print_collection["180 mm jobs"] = "A: bridge and tray, B: both ribs"
    charcoal = material("PLA Matte Charcoal", "2B2F36", 0.48)
    warm_stone = material("PLA Matte Warm Stone", "DCD7CE", 0.50)
    left, right = build_ribs(assembled_collection, charcoal, rib_outline, rib_widths)
    bridge = build_bridge(assembled_collection, warm_stone, bridge_outline)
    tray = build_tray(assembled_collection, warm_stone, tray_outline)
    assembled = dict(zip(PART_NAMES, (left, right, bridge, tray)))
    printing = build_print_copies(print_collection, assembled, full)
    phone_reference(references)
    studio(scene, references, studio_collection)
    frame_viewport()
    bpy.context.view_layer.update()

    jobs = file_layouts(printing, full, job_a, job_b)
    EXPORT_DIR.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".stand-stl-", dir=EXPORT_DIR) as temporary:
        directory = Path(temporary)
        for filename, poses in jobs.items():
            export_stl(directory / filename, poses, printing)
        verify_all(assembled, printing, jobs, directory)
        for filename in jobs:
            os.replace(directory / filename, EXPORT_DIR / filename)
    print_collection.hide_render = True
    print(f"Verified STL files are in {EXPORT_DIR}")


# Blender MCP may supply its own exec namespace, including its own __name__.
main()
