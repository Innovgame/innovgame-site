"""Cyber-Dougong Sun-Mao Stand | 赛博斗拱 · 天工榫卯.

Run in Blender 5.3 with exec(open(path, encoding="utf-8").read()).
For independent design checks run this file with --check-design using Python.
Profiles and solid operations use mm. Mesh coordinates use meters.
STL and 3MF exports convert explicitly to mm.
"""

import importlib.util
import math
import os
import struct
import sys
import tempfile
from itertools import combinations
from pathlib import Path
from typing import NamedTuple

if "--check-design" not in sys.argv:
    import bmesh
    import bpy
    from mathutils import Matrix, Vector


PROJECT_DIR = Path("C:/Users/rekor/.t3/projects/startup")
EXPORT_DIR = PROJECT_DIR / "exports/v3_sunmao"
SCENE_NAME = "Cyber-Dougong Sun-Mao Stand"
GENERATED = "sunmao_valkyrie_stand_builder"
MM = 0.001
CUT_PAD = 2.0
DIM_TOL = 0.005

ANGLES = (75, 65, 55, 45)
PIVOT_Y, PIVOT_Z = -14.0, 40.0
PIVOT_S, PIVOT_D = 14.0, 3.5
HINGE_S, HINGE_D = 86.0, 7.0
STRUT_LENGTH, NOTCH_Z = 90.0, 22.0

WING_X, WING_T = 33.0, 6.5
WING_INNER = WING_X - WING_T / 2.0
WING_OUTER = WING_X + WING_T / 2.0
PIVOT_R, PIVOT_ENTRY_ANGLE, PIVOT_KEY_WIDTH = 3.75, 5.0, 5.40
PIVOT_MINOR = 5.0
NOTCH_R = 3.55
SPINE_T, SPINE_HALF_WAIST = 7.0, 29.5
AXLE_HALF_WIDTH = 40.5
STRUT_T, BAR_HALF_RUN = 6.5, 3.10

ENTRY_HALF, NECK_HALF, HOOK_HALF = 18.2, 11.65, 17.7
WINDOW_HALF = 12.0
ENTRY_BOTTOM, ENTRY_TOP, WINDOW_TOP = 73.5, 82.5, 91.5
CHEEK_BACK = SPINE_T - 3.6
SHOULDER_OUTER, SHOULDER_INNER = 24.0, 18.5
SHOULDER_ROOT, SHOULDER_END = 83.6, 86.65
BEARING_FINISH_S, BEARING_DEPTH = 82.90, 3.35
HOOK_T, HOOK_END = 2.8, 96.31

# The captured pivot rim extends beyond the spine's nominal front face.
# Integral pads keep the phone outside that rim throughout its motion.
PHONE_STANDOFF = 4.0
FANG_X, FANG_WIDTH = 22.5, 11.0
SHELF_S, SHELF_DEPTH, FANG_DEPTH = 7.5, 14.8, 20.8

BASE_T, BASE_Z = 7.0, 6.0
BASE_Y_MIN, BASE_Y_MAX = -6.0, 72.0
DECK_HALF, TENON_HALF = 29.45, 48.5
MORTISE_Y = ((-2.0, 16.0), (50.0, 68.0))
MORTISE_BOTTOM, MORTISE_TOP = 6.0, 13.30
TENON_Y_CLEARANCE = 0.30
SLOT_X0, SLOT_X1 = 36.50, 42.90
SLOT_LENGTH = 9.0
KEY_Y = (7.0, 59.0)
KEY_X, KEY_T = 39.70, 6.0
KEY_BOTTOM, KEY_TOP, KEY_BRIDGE_BOTTOM = 2.0, 17.0, 13.2
KEY_WIDTH_TOP, KEY_WIDTH_TIP = 8.75, 7.30

PART_GAP, BED_MARGIN, PLATE_CENTER_X = 6.0, 6.0, 245.0
PHONE_LENGTH, PHONE_WIDTH, PHONE_DEPTH = 163.0, 77.6, 8.25
PHONE_MASS, CASE_DEPTH = 227.0, 14.5
PHONE_RADIUS = 12.45
SHOWCASE_X = -165.0

WING_LEFT, WING_RIGHT = "Wing_Left", "Wing_Right"
SPINE, STRUT, BASE = "Spine_Cradle", "Adjust_Strut", "Base_Cross_Yoke"
KEY_LEFT, KEY_RIGHT = "SunMao_Key_Left", "SunMao_Key_Right"
WINGS, KEYS = (WING_LEFT, WING_RIGHT), (KEY_LEFT, KEY_RIGHT)
PART_NAMES = (*WINGS, SPINE, STRUT, BASE, *KEYS)


class Tilt(NamedTuple):
    up: tuple
    back: tuple
    bottom: tuple
    hinge: tuple
    notch: tuple
    strut_axis: tuple


def kinematics(angle):
    """Solve the hinge and rear notch analytically in the assembled YZ plane."""
    c, s = math.cos(math.radians(angle)), math.sin(math.radians(angle))
    bottom = (PIVOT_Y - PIVOT_S * c - PIVOT_D * s,
              PIVOT_Z - PIVOT_S * s + PIVOT_D * c)
    ds, dd = HINGE_S - PIVOT_S, HINGE_D - PIVOT_D
    hinge = (PIVOT_Y + ds * c + dd * s, PIVOT_Z + ds * s - dd * c)
    rise = hinge[1] - NOTCH_Z
    run = math.sqrt(STRUT_LENGTH**2 - rise**2)
    notch = (hinge[0] + run, NOTCH_Z)
    return Tilt((c, s), (s, -c), bottom, hinge, notch,
                (-run / STRUT_LENGTH, rise / STRUT_LENGTH))


def arc(x, y, radius, start, end, steps):
    angles = (math.radians(start + (end - start) * i / steps) for i in range(steps + 1))
    return [(x + radius * math.cos(a), y + radius * math.sin(a)) for a in angles]


def rectangle(x0, x1, y0, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def rounded_rectangle(x0, x1, y0, y1, radius):
    corners = ((x1 - radius, y0 + radius, -90), (x1 - radius, y1 - radius, 0),
               (x0 + radius, y1 - radius, 90), (x0 + radius, y0 + radius, 180))
    return [p for x, y, a in corners for p in arc(x, y, radius, a, a + 90, 12)]


def mirror_outline(right):
    """Close a symmetric outline whose last point lies on the centerline."""
    return right + [(-x, y) for x, y in reversed(right) if x != 0.0]


def edges(points):
    return zip(points, points[1:] + points[:1])


def area2(points):
    return sum(x0 * y1 - y0 * x1 for (x0, y0), (x1, y1) in edges(points))


def bounds(points):
    axes = tuple(zip(*points))
    return tuple(min(axis) for axis in axes), tuple(max(axis) for axis in axes)


def mix(a, b, fraction):
    return tuple(x + (y - x) * fraction for x, y in zip(a, b))


def soften_corners(points, trim=0.85):
    """Round window tips with short quadratic curves on their original miters."""
    rounded = []
    for i, corner in enumerate(points):
        before, after = points[i - 1], points[(i + 1) % len(points)]
        start = mix(corner, before, min(0.25, trim / math.dist(corner, before)))
        end = mix(corner, after, min(0.25, trim / math.dist(corner, after)))
        for step in range(5):
            t = step / 4.0
            rounded.append(mix(mix(start, corner, t), mix(corner, end, t), t))
    return rounded


def point_edge_distance(p, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)
    return math.dist(p, mix(a, b, min(1.0, max(0.0, t))))


def cross2(a, b, c):
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])


def outline_gap(first, second):
    gap = math.inf
    for a, b in edges(first):
        for c, d in edges(second):
            if cross2(a, b, c) * cross2(a, b, d) < 0 and cross2(c, d, a) * cross2(c, d, b) < 0:
                return 0.0
            gap = min(gap, point_edge_distance(a, c, d), point_edge_distance(b, c, d),
                      point_edge_distance(c, a, b), point_edge_distance(d, a, b))
    return gap


def inset_loop(points, widths):
    """Inset a CCW loop by a per-vertex easing of the chamfer width."""
    normals = []
    for (x0, y0), (x1, y1) in edges(points):
        length = math.hypot(x1 - x0, y1 - y0)
        normals.append(((y0 - y1) / length, (x1 - x0) / length))
    result = []
    for i, ((x, y), width) in enumerate(zip(points, widths)):
        a, b = normals[i - 1], normals[i]
        factor = width / (1.0 + a[0] * b[0] + a[1] * b[1])
        result.append((x + factor * (a[0] + b[0]), y + factor * (a[1] + b[1])))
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
    if area2(points) < 0.0:
        points, widths = points[::-1], widths[::-1]

    levels = [(low, points), (high, points)]
    if chamfer:
        # Slightly steeper than 45 degrees so mitered corners stay strictly print-safe.
        inset = inset_loop(points, [w * 0.85 for w in widths])
        levels = [(low, inset), (low + chamfer, points), (high - chamfer, points), (high, inset)]

    n = len(points)
    vertices = [axis(u, v, height) for height, loop in levels for u, v in loop]
    last = (len(levels) - 1) * n
    faces = [tuple(reversed(range(n))), tuple(range(last, last + n))]
    for low_ring in range(0, last, n):
        for i in range(n):
            a, b = low_ring + i, low_ring + (i + 1) % n
            # A variable-width inset can make these quads slightly nonplanar.
            faces.extend(((a, b, b + n), (a, b + n, a + n)))
    return mesh_object(name, vertices, faces, collection)


def normalize_mesh(mesh):
    bm = bmesh.new()
    try:
        bm.from_mesh(mesh)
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
        counts = (sum(not e.is_manifold for e in bm.edges),
                  sum(e.is_boundary for e in bm.edges),
                  sum(not v.link_edges for v in bm.verts),
                  sum(e.is_manifold and not e.is_contiguous for e in bm.edges))
        visited, components = set(), 0
        for vert in bm.verts:
            if vert in visited:
                continue
            components += 1
            visited.add(vert)
            pending = [vert]
            while pending:
                for edge in pending.pop().link_edges:
                    for other in edge.verts:
                        if other not in visited:
                            visited.add(other)
                            pending.append(other)
        return counts, components, bm.calc_volume(signed=True)
    finally:
        bm.free()


def remove_object(obj):
    data = obj.data
    data_store = {"MESH": bpy.data.meshes, "CAMERA": bpy.data.cameras, "LIGHT": bpy.data.lights}
    store = data_store.get(obj.type)
    bpy.data.objects.remove(obj, do_unlink=True)
    if store is not None and data.users == 0:
        store.remove(data)


def combine(obj, operand, operation="DIFFERENCE"):
    """Bake a Boolean at millimeter scale, keeping only a valid single solid."""
    modifier = obj.modifiers.new(operand.name, "BOOLEAN")
    try:
        modifier.operation = operation
        modifier.object = operand
        source_volume = mesh_report(obj.data)[2]
        for solver in ("MANIFOLD", "EXACT"):
            modifier.solver = solver
            bpy.context.view_layer.update()
            depsgraph = bpy.context.evaluated_depsgraph_get()
            result = bpy.data.meshes.new_from_object(obj.evaluated_get(depsgraph), depsgraph=depsgraph)
            counts, components, volume = mesh_report(result)
            delta = volume - source_volume
            changed = delta < -1e-5 if operation == "DIFFERENCE" else delta > 1e-5
            if not any(counts) and components == 1 and volume > 0.0 and changed:
                old = obj.data
                name = old.name
                obj.data = result
                bpy.data.meshes.remove(old)
                result.name = name
                return
            bpy.data.meshes.remove(result)
        raise RuntimeError(f"{operation} failed for {obj.name} with {operand.name}")
    finally:
        obj.modifiers.remove(modifier)
        remove_object(operand)


def finish_solid(obj, material, *, printable=True):
    if printable:
        normalize_mesh(obj.data)
    obj.data.transform(Matrix.Scale(MM, 4))
    obj.data.update()
    obj.data.materials.clear()
    obj.data.materials.append(material)
    for poly in obj.data.polygons:
        poly.material_index = 0
    return obj


# Millimeter profiles and their flat-print construction


def wing_profile(tilts):
    """Swept flying eaves, four stepped ratchets, and two desk-contact pads."""
    front = [
        (-38.0, 0.0), (-38.0, 2.8), (-34.4, 7.6), (-30.9, 8.2),
        (-29.5, 11.0), (-25.6, 15.8), (-26.2, 18.0), (-22.1, 22.8),
        (-20.2, 29.1), (-19.3, 31.7), (-19.3, 33.0), (-20.5, 35.3),
        (-20.7, 38.2), (-20.45, 41.2), (-18.9, 44.9), (-16.55, 46.1),
        (-13.4, 46.9), (-9.5, 46.8), (-7.9, 46.1),
    ]
    crown = [
        (-5.7, 42.6), (-3.2, 37.0), (-1.0, 33.8), (5.0, 32.2),
        (13.0, 33.0), (20.5, 34.8),
    ]
    ridge = []
    for tilt in tilts.values():
        y, z = tilt.notch
        ridge.extend([
            (y - 8.2, 30.2), (y - 6.0, 33.2), (y - NOTCH_R - 0.50, 33.2),
            (y - NOTCH_R, 28.1),
        ])
        ridge.extend(arc(y, z, NOTCH_R, 180.0, 360.0, 24))
        ridge.extend([(y + NOTCH_R, 27.4), (y + 5.5, 30.4), (y + 7.1, 30.4)])
    tail = [(109.0, 26.9), (107.1, 22.0), (112.0, 12.0), (106.0, 0.0)]
    arch = [
        (46.0, 0.0), (44.0, 0.9), (40.0, 1.9), (35.0, 2.5),
        (31.0, 2.5), (26.0, 1.9), (22.0, 0.9), (20.0, 0.0),
    ]
    outline = front + crown + ridge + tail + arch
    widths = ([0.0] + [0.45] * 9 + [0.0] * (len(front) - 10)
              + [0.45] * len(crown) + [0.0] * len(ridge)
              + [0.45, 0.45, 0.45, 0.0] + [0.0] * len(arch))
    return outline, widths


def pivot_keyway():
    """户枢: circular socket and a narrow, flared radial entry."""
    half = PIVOT_KEY_WIDTH / 2.0
    meet = math.degrees(math.acos(half / PIVOT_R))
    profile = arc(0.0, 0.0, PIVOT_R, 180.0 - meet, 360.0 + meet, 56)
    lead_start, lead_end = 5.50, 10.0
    reach = half + lead_end - lead_start
    profile.extend([(half, lead_start), (reach, lead_end),
                    (-reach, lead_end), (-half, lead_start)])
    c, s = math.cos(math.radians(PIVOT_ENTRY_ANGLE)), math.sin(math.radians(PIVOT_ENTRY_ANGLE))
    return [(PIVOT_Y + c * u - s * v, PIVOT_Z + s * u + c * v) for u, v in profile]


def wing_mortises():
    return [rectangle(lo, hi, MORTISE_BOTTOM, MORTISE_TOP) for lo, hi in MORTISE_Y]


def wing_windows():
    forward = soften_corners([
        (-12.0, 22.0), (-11.0, 25.8), (-9.4, 27.2),
        (-6.5, 24.5), (-5.8, 22.6), (-8.8, 21.7),
    ], 0.40)
    heel = soften_corners([
        (77.5, 8.65), (84.5, 9.45), (90.2, 14.15),
        (95.7, 10.1), (96.5, 8.65),
    ], 0.20)
    return forward, heel


def build_wing(collection, material, tilts):
    outline, widths = wing_profile(tilts)
    half = WING_T / 2.0
    wing = prism(WING_LEFT, outline, -half, half, collection,
                 axis=along_x, chamfer=0.45, widths=widths)
    openings = [("Keyed door-pivot socket", pivot_keyway())]
    openings.extend((f"Through mortise {i}", profile)
                    for i, profile in enumerate(wing_mortises(), 1))
    openings.extend((f"Dougong truss bay {i}", profile)
                    for i, profile in enumerate(wing_windows(), 1))
    for name, profile in openings:
        combine(wing, prism(name, profile, -half - CUT_PAD,
                            half + CUT_PAD, collection, axis=along_x))
    wing["Joinery"] = "穿枋双透卯 / 户枢防脱活榫"
    return finish_solid(wing, material)


def spine_outline():
    return mirror_outline([
        (SPINE_HALF_WAIST, 0.0), (SPINE_HALF_WAIST, 26.0), (31.0, 32.0),
        (32.4, 46.0), (35.5, 63.0), (39.5, 80.0), (44.0, 96.0),
        (44.0, 106.0), (40.0, 110.0), (26.0, 118.0), (0.0, 111.0),
    ])


def spine_louvers():
    """Faceted lattice rails, with full-height webs around the captured hook."""
    profiles = [
        [(7.5, 33.0), (13.5, 32.5), (22.2, 38.7), (24.0, 46.8),
         (20.8, 46.5), (13.8, 41.8), (7.5, 40.0)],
        [(8.0, 52.4), (14.5, 51.5), (25.5, 58.8), (27.5, 66.0),
         (23.9, 65.3), (15.5, 60.6), (8.0, 59.8)],
    ]
    return [soften_corners(profile, 0.70) for profile in profiles]


def pivot_section():
    """5 x 7 clipped oblong with bed-facing flat and 45-degree corner clips."""
    center = PIVOT_S
    minor = PIVOT_MINOR / 2.0
    flat = 0.50
    return [(center - flat, 0.0), (center + flat, 0.0),
            (center + minor, minor - flat), (center + minor, SPINE_T - minor + flat),
            (center + flat, SPINE_T), (center - flat, SPINE_T),
            (center - minor, SPINE_T - minor + flat), (center - minor, minor - flat)]


def bar_section():
    """Faceted 81 mm ratchet bar with two flat faces and 45-degree clips."""
    flat = 0.50
    rise = BAR_HALF_RUN - flat
    return [(-flat, 0.0), (flat, 0.0), (BAR_HALF_RUN, rise),
            (BAR_HALF_RUN, STRUT_T - rise), (flat, STRUT_T),
            (-flat, STRUT_T), (-BAR_HALF_RUN, STRUT_T - rise),
            (-BAR_HALF_RUN, rise)]


def fang_profile():
    front = SPINE_T + PHONE_STANDOFF + SHELF_DEPTH
    tip = SPINE_T + PHONE_STANDOFF + FANG_DEPTH
    return [(-SHELF_S, 0.0), (1.8, 0.0), (1.8, SPINE_T - 1.0),
            (0.0, SPINE_T - 1.0), (0.0, front), (tip - front, tip),
            (1.0, tip), (-3.7, tip - 1.2), (-SHELF_S, front)]


def hook_window():
    return [(ENTRY_HALF, ENTRY_BOTTOM), (ENTRY_HALF, ENTRY_TOP),
            (WINDOW_HALF, ENTRY_TOP), (WINDOW_HALF, WINDOW_TOP),
            (-WINDOW_HALF, WINDOW_TOP), (-WINDOW_HALF, ENTRY_TOP),
            (-ENTRY_HALF, ENTRY_TOP), (-ENTRY_HALF, ENTRY_BOTTOM)]


def build_spine(collection, material):
    # h = 7 - d increases toward the phone, with the rear face on the bed.
    spine = prism(SPINE, spine_outline(), 0.0, SPINE_T, collection)
    combine(spine, prism("Door-pivot keyed trunnions", pivot_section(),
                         -AXLE_HALF_WIDTH, AXLE_HALF_WIDTH, collection, axis=along_x), "UNION")
    for sign in (-1, 1):
        x = sign * FANG_X
        combine(spine, prism("Flying-eave cradle fang", fang_profile(),
                             x - FANG_WIDTH / 2.0, x + FANG_WIDTH / 2.0,
                             collection, axis=along_x), "UNION")
        for s0, s1 in ((8.5, 22.0), (95.0, 103.0)):
            pad = rectangle(x - 3.0, x + 3.0, s0, s1)
            combine(spine, prism("Integral phone contact pad", pad,
                                 SPINE_T - 0.55, SPINE_T + PHONE_STANDOFF,
                                 collection, chamfer=0.40), "UNION")

    combine(spine, prism("凸字透卯 keyhole window", hook_window(),
                         -CUT_PAD, SPINE_T + CUT_PAD, collection))
    # One connected front cut leaves 3.4 mm retaining cheeks.
    cheeks = rectangle(-ENTRY_HALF, ENTRY_HALF, ENTRY_TOP - 0.05, WINDOW_TOP)
    combine(spine, prism("Front hook retaining cheeks", cheeks,
                         CHEEK_BACK, SPINE_T + CUT_PAD, collection))

    # A support-free rear V relief accommodates the shoulder at 75 degrees.
    reach = BEARING_DEPTH + CUT_PAD
    relief = [(BEARING_FINISH_S - reach, -CUT_PAD),
              (BEARING_FINISH_S + reach, -CUT_PAD),
              (BEARING_FINISH_S, BEARING_DEPTH)]
    for sign in (-1, 1):
        x0, x1 = sorted((sign * (ENTRY_HALF - 0.05), sign * (SHOULDER_OUTER + 0.30)))
        combine(spine, prism("Rear rotary shoulder relief", relief, x0, x1,
                             collection, axis=along_x))
        for window in spine_louvers():
            opening = [(sign * x, s) for x, s in window]
            combine(spine, prism("Celadon lattice louver", opening, -CUT_PAD,
                                 SPINE_T + CUT_PAD, collection))
    spine["Joinery"] = "户枢防脱活榫 / 凸字透卯"
    spine["Phone stand-off (mm)"] = PHONE_STANDOFF
    return finish_solid(spine, material)


def strut_outline():
    waist = WING_INNER - 0.35
    return mirror_outline([
        (0.0, 0.2), (waist - 4.1, 0.2), (waist, 5.0), (waist, 14.0),
        (25.5, 19.6), (21.8, 33.5), (18.1, 47.0), (19.7, 58.0),
        (23.9, 70.5), (SHOULDER_OUTER, 77.5),
        (SHOULDER_OUTER, SHOULDER_ROOT), (0.0, SHOULDER_ROOT),
    ])


def hook_profile():
    """Bed-flush T hook with a tapered section in the retaining cheeks.

    The 90 mm center distance puts the nominal hinge on the rear of the
    cradle. Extending the hook beyond that axis is required for capture
    even at 75 degrees.
    """
    return [(94.15, 0.0), (95.45, 0.0), (HOOK_END, 2.35),
            (HOOK_END, HOOK_T), (96.24, 2.70)]


def neck_profile():
    return [(83.0, 0.0), (94.80, 0.0), (95.80, 1.60), (96.30, 2.65),
            (94.30, 3.25), (90.0, STRUT_T), (83.0, STRUT_T)]


def shoulder_profile():
    return [(82.8, 0.0), (SHOULDER_END, 0.0), (89.9, 3.25),
            (87.9, STRUT_T), (82.8, STRUT_T)]


def build_strut(collection, material):
    # The thin integral T-hook rests on the broad print face.
    strut = prism(STRUT, strut_outline(), 0.0, STRUT_T, collection)
    combine(strut, prism("Octagonal ratchet bar", bar_section(),
                         -AXLE_HALF_WIDTH, AXLE_HALF_WIDTH, collection, axis=along_x), "UNION")
    combine(strut, prism("Rotary hook neck", neck_profile(), -NECK_HALF,
                         NECK_HALF, collection, axis=along_x), "UNION")
    combine(strut, prism("勾头活榫 T-head", hook_profile(), -HOOK_HALF,
                         HOOK_HALF, collection, axis=along_x), "UNION")
    for sign in (-1, 1):
        x0, x1 = sorted((sign * SHOULDER_INNER, sign * SHOULDER_OUTER))
        combine(strut, prism("Faceted bearing shoulder", shoulder_profile(), x0,
                             x1, collection, axis=along_x), "UNION")

    eye = [(0.0, 16.8), (15.9, 31.5), (9.5, 48.3), (13.3, 66.0),
           (8.4, 73.0), (0.0, 78.8), (-8.4, 73.0), (-13.3, 66.0),
           (-9.5, 48.3), (-15.9, 31.5)]
    combine(strut, prism("Chinese diamond lattice", soften_corners(eye), -CUT_PAD,
                         STRUT_T + CUT_PAD, collection))
    strut["Joinery"] = "Integral 勾头活榫 and four-position 斗拱 ratchet"
    return finish_solid(strut, material)


def base_outline():
    front, rear = MORTISE_Y
    a, b = front[0] + TENON_Y_CLEARANCE, front[1] - TENON_Y_CLEARANCE
    c, d = rear[0] + TENON_Y_CLEARANCE, rear[1] - TENON_Y_CLEARANCE
    return mirror_outline([
        (0.0, BASE_Y_MIN), (25.0, BASE_Y_MIN), (DECK_HALF, -3.5),
        (DECK_HALF, a), (TENON_HALF, a), (TENON_HALF, b), (DECK_HALF, b),
        (DECK_HALF, 21.0), (25.5, 25.0), (25.5, 44.0), (DECK_HALF, 49.0),
        (DECK_HALF, c), (TENON_HALF, c), (TENON_HALF, d), (DECK_HALF, d),
        (DECK_HALF, 69.5), (25.0, BASE_Y_MAX), (0.0, BASE_Y_MAX),
    ])


def cable_keyhole():
    y, r, half_neck = 67.5, 3.20, 2.10
    tip = BASE_Y_MAX + CUT_PAD
    alpha = math.degrees(math.acos(half_neck / r))
    circle = (arc(0.0, y, r, 180.0 - alpha, 180.0, 9)[:-1]
              + arc(0.0, y, r, 180.0, 360.0, 36)[:-1]
              + arc(0.0, y, r, 360.0, 360.0 + alpha, 9))
    return [(half_neck, tip), (-half_neck, tip), *circle]


def build_base(collection, material):
    base = prism(BASE, base_outline(), 0.0, BASE_T, collection)
    high = BASE_T + CUT_PAD
    for sign in (-1, 1):
        x0, x1 = sorted((sign * SLOT_X0, sign * SLOT_X1))
        for center in KEY_Y:
            slot = rectangle(x0, x1, center - SLOT_LENGTH / 2.0, center + SLOT_LENGTH / 2.0)
            combine(base, prism("Through-tenon wedge eye", slot, -CUT_PAD, high, collection))

    lattice = [
        (0.0, 10.0), (8.0, 14.0), (17.5, 25.0), (17.5, 41.0),
        (8.0, 52.0), (0.0, 56.0), (-8.0, 52.0), (-17.5, 41.0),
        (-17.5, 25.0), (-8.0, 14.0),
    ]
    combine(base, prism("Octagonal 窗棂 lattice", lattice, -CUT_PAD, high, collection))
    combine(base, prism("Rear USB-C cable keyhole", cable_keyhole(), -CUT_PAD, high, collection))
    base["Joinery"] = "四出头穿枋透榫 with four 销眼"
    return finish_solid(base, material)


def wedge_prong(center):
    """Trace one prong from its rear root across the chamfered tip."""
    top = KEY_WIDTH_TOP / 2.0
    tip = KEY_WIDTH_TIP / 2.0
    # A short flared root permits final frictional seating with a 0.20 mm
    # press, subject to actual material and printer fit.
    root = (SLOT_LENGTH + 0.05) / 2.0
    return [(center + root, KEY_BRIDGE_BOTTOM), (center + top, 13.0),
            (center + tip + 0.16, KEY_BOTTOM + 0.45), (center + tip, KEY_BOTTOM),
            (center - tip, KEY_BOTTOM), (center - tip - 0.16, KEY_BOTTOM + 0.45),
            (center - top, 13.0), (center - root, KEY_BRIDGE_BOTTOM)]


def key_profile():
    """如意梁 with two integral Luban wedge prongs."""
    return [
        (1.0, KEY_BRIDGE_BOTTOM), (1.0, 14.5), (2.2, 16.2), (4.0, KEY_TOP),
        (10.0, KEY_TOP), (14.5, 16.2), (25.0, 16.2), (33.0, KEY_TOP),
        (41.0, 16.2), (51.5, 16.2), (56.0, KEY_TOP), (62.0, KEY_TOP),
        (64.5, 16.2), (65.0, 14.5), (65.0, KEY_BRIDGE_BOTTOM),
        *wedge_prong(KEY_Y[1]),
        (52.0, 13.70), (41.0, 13.55), (33.0, 14.25), (25.0, 13.55),
        (14.0, 13.70), *wedge_prong(KEY_Y[0]),
    ]


def build_key(collection, material):
    key = prism(KEY_LEFT, key_profile(), -KEY_T / 2.0, KEY_T / 2.0,
                collection, axis=along_x)
    key["Joinery"] = "连体双脚鲁班楔销 / 如意梁"
    key["Final press allowance (mm)"] = 0.20
    return finish_solid(key, material)


# Assembly and print transforms


def phone_yz(tilt, s, d):
    return tuple(p + s * u + d * b for p, u, b in zip(tilt.bottom, tilt.up, tilt.back))


def frame_matrix(up, forward, center_x, origin_yz):
    """Construct a right-handed local-to-world frame, with its origin in mm."""
    u, f = Vector((0.0, *up)), Vector((0.0, *forward))
    pose = Matrix((Vector((1.0, 0.0, 0.0)), u, f)).transposed().to_4x4()
    pose.translation = Vector((center_x, *origin_yz)) * MM
    return pose


def phone_pose(tilt, center_x=0.0, depth=0.0):
    return frame_matrix(tilt.up, tuple(-b for b in tilt.back),
                        center_x, phone_yz(tilt, 0.0, depth))


def strut_pose(tilt, center_x):
    # Flip X and the section normal together to retain a right-handed frame.
    y, z = tilt.strut_axis
    normal = (z, -y)
    half = STRUT_T / 2.0
    origin = tuple(p - half * n for p, n in zip(tilt.notch, normal))
    pose = Matrix((Vector((-1.0, 0.0, 0.0)), Vector((0.0, y, z)),
                   Vector((0.0, *normal)))).transposed().to_4x4()
    pose.translation = Vector((center_x, *origin)) * MM
    return pose


def linked_copy(original, name, collection):
    obj = original.copy()
    obj.name = name
    collection.objects.link(obj)
    return obj


def place_assembly(parts, tilt, angle, center_x, *, explode_key=False):
    for name, direction in zip(WINGS, (-1, 1)):
        parts[name].location = Vector((center_x + direction * WING_X, 0, 0)) * MM
    parts[SPINE].matrix_world = phone_pose(tilt, center_x, depth=SPINE_T)
    parts[STRUT].matrix_world = strut_pose(tilt, center_x)
    parts[BASE].location = Vector((center_x, 0.0, BASE_Z)) * MM
    for name, direction in zip(KEYS, (-1, 1)):
        lift = 10.0 if explode_key and name == KEY_LEFT else 0.0
        parts[name].location = Vector((center_x + direction * KEY_X, 0.0, lift)) * MM
    parts[SPINE]["Nominal recline (degrees)"] = angle
    parts[STRUT]["Ratchet seat YZ (mm)"] = list(tilt.notch)


def world_points(obj, pose):
    return (pose @ vert.co for vert in obj.data.vertices)


def centered_flat_pose(name, obj):
    if name in (*WINGS, *KEYS):
        # (X, Y, Z) -> (Y, Z, X) lays down the side face without reflecting the mesh.
        half = (WING_T if name in WINGS else KEY_T) * MM / 2.0
        pose = Matrix(((0, 1, 0, 0), (0, 0, 1, 0), (1, 0, 0, half), (0, 0, 0, 1)))
    else:
        pose = Matrix.Identity(4)
    lo, hi = bounds(world_points(obj, pose))
    pose.translation -= Vector(((lo[0] + hi[0]) / 2.0, (lo[1] + hi[1]) / 2.0, lo[2]))
    return pose


def dimensions_mm(points):
    lo, hi = bounds(points)
    return tuple((b - a) / MM for a, b in zip(lo, hi))


def footprint_layout(dimensions):
    """Pack two columns using measured XY bounds and a fixed six-mm gap."""
    columns = ((WING_LEFT, WING_RIGHT, KEY_LEFT, KEY_RIGHT, STRUT), (SPINE, BASE))
    footprints = {}
    column_x = 0.0
    for names in columns:
        column_width = max(dimensions[name][0] for name in names)
        y = 0.0
        for name in names:
            width, depth, _ = dimensions[name]
            x = column_x + (column_width - width) / 2.0
            footprints[name] = (x, y, x + width, y + depth)
            y += depth + PART_GAP
        column_x += column_width + PART_GAP

    width = max(box[2] for box in footprints.values())
    depth = max(box[3] for box in footprints.values())
    min_gap = math.inf
    for a, b in combinations(footprints.values(), 2):
        gap = math.hypot(max(a[0] - b[2], b[0] - a[2], 0.0),
                         max(a[1] - b[3], b[1] - a[3], 0.0))
        assert gap >= PART_GAP - DIM_TOL
        min_gap = min(min_gap, gap)
    centers = {name: ((a + c - width) / 2.0, (b + d - depth) / 2.0)
               for name, (a, b, c, d) in footprints.items()}
    return centers, (width, depth), min_gap


def build_print_layout(collection, assembled):
    flat = {name: centered_flat_pose(name, obj) for name, obj in assembled.items()}
    sizes = {name: dimensions_mm(world_points(assembled[name], pose)) for name, pose in flat.items()}
    centers, size, gap = footprint_layout(sizes)
    plate = {}
    printing = {}
    for name in PART_NAMES:
        x, y = centers[name]
        plate[name] = Matrix.Translation(Vector((x, y, 0.0)) * MM) @ flat[name]
        obj = linked_copy(assembled[name], "Print_" + name, collection)
        obj.matrix_world = Matrix.Translation((PLATE_CENTER_X * MM, 0.0, 0.0)) @ plate[name]
        printing[name] = obj

    bed = tuple(length + 2.0 * BED_MARGIN for length in size)
    collection["Bed width and depth (mm)"] = list(bed)
    collection["Minimum print gap (mm)"] = gap
    print(f"Flat plate {size[0]:.2f} x {size[1]:.2f} mm with {gap:.2f} mm minimum gap")
    jobs = {f"{name if name in KEYS else 'SunMao_' + name}.stl": {name: flat[name]}
            for name in PART_NAMES}
    jobs["SunMao_FullPlate.stl"] = plate
    return printing, jobs, bed


# Materials and stage


def material(name, hex_rgb, roughness, metallic=0.0):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    srgb = [int(hex_rgb[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    rgba = tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055)**2.4 for v in srgb) + (1.0,)
    mat.diffuse_color = rgba
    mat.roughness = roughness
    mat.metallic = metallic
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    shader = next(node for node in nodes if node.type == "BSDF_PRINCIPLED")
    shader.inputs["Base Color"].default_value = rgba
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    return mat


def phone_reference(collection, tilt):
    # The nominal case dimensions follow Apple's published product specs.
    # Camera positions and relief depths follow Apple's accessory drawing.
    titanium = material("Desert Titanium", "B39379", 0.30, 0.70)
    back_glass = material("Desert Titanium Matte Back", "C3A68B", 0.38, 0.20)
    glass = material("iPhone Ceramic Shield", "151B24", 0.23, 0.24)
    dark_glass = material("iPhone Dynamic Island", "080B10", 0.22, 0.28)
    lens_glass = material("iPhone Coated Lens Glass", "101927", 0.17, 0.34)
    flash = material("iPhone True Tone Flash", "E9DBB4", 0.26, 0.12)
    half = PHONE_WIDTH / 2.0
    outline = rounded_rectangle(-half, half, 0.0, PHONE_LENGTH, PHONE_RADIUS)
    body = prism("Ref_iPhone_16_Pro_Max_Desert_Titanium", outline, 0.0, PHONE_DEPTH,
                 collection, chamfer=0.44)
    screen = rounded_rectangle(-half + 1.05, half - 1.05, 1.0, PHONE_LENGTH - 1.0, 11.5)
    combine(body, prism("Cover glass recess", screen, PHONE_DEPTH - 0.45,
                        PHONE_DEPTH + CUT_PAD, collection))
    rear = rounded_rectangle(-half + 1.08, half - 1.08, 1.15, PHONE_LENGTH - 1.15, 11.4)
    combine(body, prism("Matte back panel seat", rear, -CUT_PAD, 0.28, collection))

    posed = []
    posed.append(finish_solid(body, titanium, printable=False))
    body["Nominal dimensions length, width, depth (mm)"] = [PHONE_LENGTH, PHONE_WIDTH, PHONE_DEPTH]
    body["Mass (g)"] = PHONE_MASS
    pill = rounded_rectangle(-9.9, 9.9, 153.95, 158.25, 2.12)
    display = prism("Ref_iPhone_Ceramic_Shield", screen, PHONE_DEPTH - 0.45, PHONE_DEPTH, collection)
    combine(display, prism("Dynamic Island surface seat", pill, PHONE_DEPTH - 0.05,
                           PHONE_DEPTH + CUT_PAD, collection))
    posed.append(finish_solid(display, glass, printable=False))
    glass_back = prism("Ref_iPhone_Matte_Back", rear, 0.0, 0.28, collection)
    posed.append(finish_solid(glass_back, back_glass, printable=False))
    island = rounded_rectangle(-2.65, 37.50, 120.0, 161.5, 9.1)
    plateau = prism("Ref_iPhone_Camera_Plateau", island, -2.05, 0.035, collection, chamfer=0.52)
    posed.append(finish_solid(plateau, titanium, printable=False))

    def round_detail(name, x, s, r, low, high, mat, chamfer=0.0):
        outline = arc(x, s, r, 0.0, 360.0, 48)[:-1]
        detail = prism(name, outline, low, high, collection, chamfer=chamfer)
        posed.append(finish_solid(detail, mat, printable=False))

    for index, (x, s) in enumerate(((24.62, 148.83), (24.62, 130.84), (6.64, 139.21)), 1):
        round_detail(f"Ref_iPhone_Camera_{index}_Rim", x, s, 8.10, -4.23, -2.02, titanium, 0.18)
        round_detail(f"Ref_iPhone_Camera_{index}_Glass", x, s, 6.65, -4.28, -4.16, lens_glass)
    round_detail("Ref_iPhone_True_Tone_Flash", 6.6, 152.0, 2.64, -2.14, -2.02, flash)
    round_detail("Ref_iPhone_LiDAR", 6.6, 126.8, 2.54, -2.12, -2.02, dark_glass)
    sensor = prism("Ref_iPhone_Dynamic_Island", pill, PHONE_DEPTH - 0.05, PHONE_DEPTH, collection)
    posed.append(finish_solid(sensor, dark_glass, printable=False))

    # Preserve the common local phone frame when linking components to the body.
    body.matrix_world = phone_pose(tilt, depth=-PHONE_STANDOFF)
    for child in posed[1:]:
        child.parent = body
    return posed


def build_plate_reference(collection, bed):
    half_x, half_y = (d / 2.0 for d in bed)
    outside = rectangle(-half_x, half_x, -half_y, half_y)
    border = 0.85
    inside = rectangle(-half_x + border, half_x - border, -half_y + border, half_y - border)
    border_mat = material("Build Plate Edge", "506476", 0.54, 0.12)
    bed_mat = material("Build Plate Surface", "293640", 0.77)
    slab = prism("Ref_Flat_Print_Bed", outside, -0.80, -0.23, collection)
    finish_solid(slab, bed_mat, printable=False)
    points = [(x, y, -0.19) for x, y in outside + inside]
    faces = [(i, (i + 1) % 4, (i + 1) % 4 + 4, i + 4) for i in range(4)]
    frame = mesh_object("Ref_Flat_Print_Bed_Border", points, faces, collection)
    finish_solid(frame, border_mat, printable=False)
    for obj in (slab, frame):
        obj.location.x = PLATE_CENTER_X * MM
    return slab


def point_at(obj, location, target):
    obj.location = location
    obj.rotation_euler = (target - location).to_track_quat("-Z", "Y").to_euler()


def build_studio(scene, collection, framed):
    floor = mesh_object("Ref_Studio_Floor", [(x, y, -0.85) for x, y in rectangle(-1450, 1450, -1450, 1450)],
                        [(0, 1, 2, 3)], collection)
    finish_solid(floor, material("Sun-Mao Matte Studio Ground", "343B49", 0.84), printable=False)
    world = bpy.data.worlds.get("Sun-Mao Studio World") or bpy.data.worlds.new("Sun-Mao Studio World")
    world.use_nodes = True
    background = next(node for node in world.node_tree.nodes if node.type == "BACKGROUND")
    background.inputs["Color"].default_value = (0.55, 0.63, 0.76, 1.0)
    background.inputs["Strength"].default_value = 0.32
    scene.world = world

    lamps = (
        ("Key", (-40, -285, 355), (20, 8, 55), 36.0, 260.0, (1.0, 0.87, 0.77)),
        ("Fill", (330, -65, 220), (130, 12, 30), 19.0, 260.0, (0.77, 0.87, 1.0)),
        ("Rim", (55, 210, 300), (25, 8, 72), 42.0, 240.0, (0.84, 0.93, 1.0)),
    )
    for label, location, target, power, diameter, color in lamps:
        name = f"Sun-Mao Studio {label}"
        light = bpy.data.lights.new(name, "AREA")
        light.energy, light.shape, light.size, light.color = power, "DISK", diameter * MM, color
        obj = bpy.data.objects.new(name, light)
        obj[GENERATED] = True
        collection.objects.link(obj)
        point_at(obj, Vector(location) * MM, Vector(target) * MM)

    name = "Sun-Mao Studio Camera"
    data = bpy.data.cameras.new(name)
    camera = bpy.data.objects.new(name, data)
    camera[GENERATED] = True
    collection.objects.link(camera)
    data.type, data.clip_start, data.clip_end = "ORTHO", 1.0 * MM, 5.0
    scene.camera = camera
    scene.render.resolution_x, scene.render.resolution_y = 1680, 1050
    scene.render.resolution_percentage = 100

    bpy.context.view_layer.update()
    back = Vector((0.27, -0.94, 0.78)).normalized()
    rotation = back.to_track_quat("Z", "Y")
    to_camera = rotation.inverted()
    points = (to_camera @ v for obj in framed for v in world_points(obj, obj.matrix_world))
    lo, hi = bounds(points)
    center = rotation @ Vector(mix(lo, hi, 0.5))
    ratio = scene.render.resolution_x / scene.render.resolution_y
    data.ortho_scale = max(hi[0] - lo[0], ratio * (hi[1] - lo[1])) * 1.12
    point_at(camera, center + back * 0.74, center)
    return center, rotation, data.ortho_scale


def frame_viewport(scene, center, rotation, scale):
    manager = bpy.context.window_manager
    for window in manager.windows if manager else ():
        if window.scene != scene:
            continue
        for area in window.screen.areas:
            if area.type == "VIEW_3D":
                view = area.spaces.active
                view.clip_start = MM
                view.clip_end = 10.0
                view.region_3d.view_location = center
                view.region_3d.view_rotation = rotation
                view.region_3d.view_distance = scale * 1.10
                view.region_3d.view_perspective = "PERSP"
                view.shading.type = "MATERIAL"
                view.shading.color_type = "MATERIAL"
                view.overlay.show_extras = False
                view.overlay.show_floor = False
                area.tag_redraw()



# Checks and STL output


def nominal_dimensions(tilts):
    wing, _ = wing_profile(tilts)
    lo, hi = bounds(wing)
    return {
        WING_LEFT: (hi[0] - lo[0], hi[1] - lo[1], WING_T),
        WING_RIGHT: (hi[0] - lo[0], hi[1] - lo[1], WING_T),
        SPINE: (88.0, 118.0 + SHELF_S, SPINE_T + FANG_DEPTH + PHONE_STANDOFF),
        STRUT: (2.0 * AXLE_HALF_WIDTH, HOOK_END + BAR_HALF_RUN, STRUT_T),
        BASE: (2.0 * TENON_HALF, BASE_Y_MAX - BASE_Y_MIN, BASE_T),
        KEY_LEFT: (64.0, KEY_TOP - KEY_BOTTOM, KEY_T),
        KEY_RIGHT: (64.0, KEY_TOP - KEY_BOTTOM, KEY_T),
    }


def hinge_section(profile, tilt):
    """Project a strut section into spine coordinates (s, h = 7 - d)."""
    dy, dz = tilt.strut_axis
    alpha = dy * tilt.up[0] + dz * tilt.up[1]
    beta = -(dy * tilt.back[0] + dz * tilt.back[1])
    return [(HINGE_S + alpha * (length - STRUT_LENGTH) - beta * (STRUT_T / 2.0 - height),
             beta * (length - STRUT_LENGTH) + alpha * (STRUT_T / 2.0 - height))
            for length, height in profile]


def clip_above_bed(section):
    inside = []
    for a, b in edges(section):
        if a[1] >= 0.0:
            inside.append(a)
        if (a[1] < 0.0) != (b[1] < 0.0):
            inside.append(mix(a, b, -a[1] / (b[1] - a[1])))
    return inside


def verify_design(tilts, *, report=False):
    """Independent kinematics, joinery dimensions and print footprint checks."""
    notch_y = [tilts[angle].notch[0] for angle in ANGLES]
    gaps = [b - a for a, b in zip(notch_y, notch_y[1:])]
    assert min(gaps) >= 18.0 and max(notch_y) <= 106.0, f"Notch spacing {gaps} mm"

    outline, widths = wing_profile(tilts)
    if area2(outline) < 0.0:
        outline, widths = outline[::-1], widths[::-1]
    chamfer = inset_loop(outline, [w * 0.85 for w in widths])
    windows = wing_windows()
    surrounding = [outline, chamfer, pivot_keyway(), *wing_mortises()]
    minimum_wall = min(outline_gap(window, boundary)
                       for window in windows for boundary in surrounding)
    minimum_wall = min(minimum_wall, outline_gap(*windows))
    assert minimum_wall >= 8.5, f"Wing truss wall {minimum_wall:.3f} mm"

    assert math.isclose(WING_INNER - DECK_HALF, 0.30, abs_tol=1e-9)
    assert math.isclose(MORTISE_TOP - MORTISE_BOTTOM - BASE_T, 0.30, abs_tol=1e-9)
    assert math.isclose((SLOT_X1 - SLOT_X0 - KEY_T) / 2, 0.20, abs_tol=1e-9)
    assert math.isclose(KEY_X - KEY_T / 2 - WING_OUTER, 0.45, abs_tol=1e-9)
    assert math.isclose(TENON_HALF - SLOT_X1, 5.60, abs_tol=1e-9)
    assert KEY_BOTTOM < BASE_Z and KEY_BRIDGE_BOTTOM > BASE_Z + BASE_T
    assert KEY_WIDTH_TIP < KEY_WIDTH_TOP < SLOT_LENGTH
    assert HOOK_HALF < ENTRY_HALF and NECK_HALF < WINDOW_HALF < HOOK_HALF
    assert SPINE_HALF_WAIST < WING_INNER
    assert AXLE_HALF_WIDTH > WING_OUTER
    trunnion = [(s - PIVOT_S, h - SPINE_T / 2) for s, h in pivot_section()]
    assert max(math.hypot(s, h) for s, h in trunnion) < PIVOT_R
    assert max(s for s, _ in trunnion) - min(s for s, _ in trunnion) == PIVOT_MINOR
    assert PIVOT_MINOR < PIVOT_KEY_WIDTH
    assert max(math.hypot(l, h - STRUT_T / 2) for l, h in bar_section()) < NOTCH_R

    if report:
        print(f"Wing truss minimum rib {minimum_wall:.3f} mm. "
              f"Notch gaps {', '.join(f'{g:.2f}' for g in gaps)} mm.")
        print("Through-tenon clearance 0.30 mm per Y side, 0.30 mm vertically. "
              "Wedge clearance 0.20 mm per X side, 0.45 mm from wing.")

    for angle, tilt in tilts.items():
        assert math.isclose(math.dist(tilt.hinge, tilt.notch), STRUT_LENGTH, abs_tol=1e-8)
        pivot = phone_yz(tilt, PIVOT_S, PIVOT_D)
        assert math.dist(pivot, (PIVOT_Y, PIVOT_Z)) < 1e-8
        phone = [phone_yz(tilt, s, d) for s, d in rectangle(
            0.0, PHONE_LENGTH, -PHONE_STANDOFF - CASE_DEPTH, -PHONE_STANDOFF)]
        phone_gap = outline_gap(phone, outline)
        assert phone_gap >= 0.20, f"{angle} degree phone/wing envelope {phone_gap:.3f} mm"

        delta = math.radians(angle - PIVOT_ENTRY_ANGLE)
        across = [s * math.cos(delta) - h * math.sin(delta) for s, h in trunnion]
        capture_width = max(across) - min(across)
        assert capture_width > PIVOT_KEY_WIDTH + 0.20, f"{angle} degree trunnion capture"

        neck = clip_above_bed(hinge_section(neck_profile(), tilt))
        assert all(ENTRY_BOTTOM < s < WINDOW_TOP and h <= SPINE_T - 0.55
                   for s, h in neck), f"{angle} degree neck window"
        hook = hinge_section(hook_profile(), tilt)
        assert all(ENTRY_TOP + 0.1 <= s <= WINDOW_TOP - 0.1
                   and CHEEK_BACK + 0.1 <= h <= SPINE_T - 0.55
                   for s, h in hook), f"{angle} degree T-head retaining cheeks: {hook}"
        bearings = clip_above_bed(hinge_section(shoulder_profile(), tilt))
        assert all(abs(s - BEARING_FINISH_S) + h <= BEARING_DEPTH - 0.05
                   for s, h in bearings), f"{angle} degree bearing V relief"

        dy, dz = tilt.strut_axis
        bar_bottom = NOTCH_Z + min(dz * l - dy * (h - STRUT_T / 2)
                                   for l, h in bar_section())
        assert bar_bottom >= 18.75, f"{angle} degree ratchet bar bottom {bar_bottom:.3f} mm"
        assert bar_bottom - KEY_TOP >= 1.75
        if report:
            usb_z = phone_yz(tilt, 0.0, -PHONE_STANDOFF - PHONE_DEPTH / 2.0)[1]
            print(f"{angle}° notch Y/Z ({tilt.notch[0]:.5f}, {tilt.notch[1]:.5f}) mm, "
                  f"pivot width {capture_width:.2f} mm, key clearance {bar_bottom - KEY_TOP:.2f} mm, "
                  f"phone clearance {phone_gap:.2f} mm, USB-C height {usb_z:.2f} mm.")

    footprint_layout(nominal_dimensions(tilts))


def export_stl(path, poses, printing):
    layer = bpy.context.view_layer
    active = layer.objects.active
    selected = [obj for obj in layer.objects if obj.select_get()]
    parts = [(printing[name], pose) for name, pose in poses.items()]
    original_matrices = [(obj, obj.matrix_world.copy()) for obj, _ in parts]
    try:
        for obj in selected:
            obj.select_set(False)
        for obj, pose in parts:
            obj.matrix_world = pose
            obj.select_set(True)
        layer.objects.active = parts[0][0]
        layer.update()
        result = bpy.ops.wm.stl_export(
            filepath=str(path), check_existing=False, ascii_format=False,
            export_selected_objects=True, global_scale=1000.0, use_scene_unit=False,
            forward_axis="Y", up_axis="Z", apply_modifiers=False,
        )
        if "FINISHED" not in result:
            raise RuntimeError(f"STL export failed for {path}")
    finally:
        for obj, pose in original_matrices:
            obj.matrix_world = pose
            obj.select_set(False)
        for obj in selected:
            obj.select_set(True)
        layer.objects.active = active
        layer.update()


def read_binary_stl(path):
    record = struct.Struct("<12fH")
    with path.open("rb") as stream:
        stream.read(80)
        count, = struct.unpack("<I", stream.read(4))
        payload = stream.read()
    assert count > 0 and len(payload) == count * record.size, f"Invalid binary STL {path.name}"
    points = []
    for triangle in record.iter_unpack(payload):
        a, b, c = triangle[3:6], triangle[6:9], triangle[9:12]
        assert len({a, b, c}) == 3, f"Collapsed triangle in {path.name}"
        points.extend((a, b, c))
    assert all(math.isfinite(v) for point in points for v in point), f"Invalid coordinates in {path.name}"
    return count, bounds(points)


def verify_flat_support(obj):
    pose = obj.matrix_world
    points = list(world_points(obj, pose))
    assert abs(min(point.z for point in points)) <= DIM_TOL * MM, f"{obj.name} is off the print bed"
    orientation = pose.to_3x3()
    obj.data.calc_loop_triangles()
    # Exclude down-facing bed faces and allow float roundoff on 45-degree slopes.
    for tri in obj.data.loop_triangles:
        if tri.area <= 1e-9:
            continue
        if (orientation @ tri.normal).z < -math.sqrt(0.5) - 0.00015:
            assert max(points[i].z for i in tri.vertices) <= DIM_TOL * MM, (
                f"{obj.name} face {tri.polygon_index} exceeds 45 degrees from vertical"
            )


def verify_all(printing, jobs, directory, tilts):
    expected_dims = nominal_dimensions(tilts)
    for name, obj in printing.items():
        counts, components, signed_volume = mesh_report(obj.data)
        assert counts == (0, 0, 0, 0) and components == 1 and signed_volume > 0.0, (
            f"{obj.name} has edge/vertex/winding counts {counts}, {components} shells "
            f"and signed volume {signed_volume}"
        )
        verify_flat_support(obj)
        actual = dimensions_mm(world_points(obj, obj.matrix_world))
        assert all(abs(a - b) <= 0.15 for a, b in zip(actual, expected_dims[name])), (
            f"{name} has dimensions {actual} mm, expected {expected_dims[name]} mm"
        )
        print(f"{name} has 0 non-manifold edges, 0 boundary edges, 0 loose vertices "
              f"and {signed_volume / MM**3:.1f} mm³ signed volume.")

    for filename, poses in jobs.items():
        count, (lo, hi) = read_binary_stl(directory / filename)
        expected_count = sum(len(printing[name].data.loop_triangles) for name in poses)
        assert count == expected_count, f"{filename} has {count} triangles, expected {expected_count}"
        targets = bounds(v for name, pose in poses.items() for v in world_points(printing[name], pose))
        assert all(abs(a - b / MM) <= DIM_TOL for pair in zip((lo, hi), targets)
                   for a, b in zip(*pair)), f"{filename} bounds differ from the print mesh"
        assert abs(lo[2]) <= DIM_TOL, f"{filename} Z minimum {lo[2]:.6f} mm"
        size = tuple(b - a for a, b in zip(lo, hi))
        if len(poses) == 1:
            nominal = expected_dims[next(iter(poses))]
        else:
            _, footprint, _ = footprint_layout(expected_dims)
            nominal = (*footprint, max(dim[2] for dim in expected_dims.values()))
        assert all(abs(a - b) <= 0.25 for a, b in zip(size, nominal)), (
            f"{filename} has dimensions {size} mm, expected {nominal} mm"
        )
        print(f"{filename} {size[0]:.3f} x {size[1]:.3f} x {size[2]:.3f} mm, "
              f"Z min {lo[2]:.6f} mm, {count} triangles")
    verify_design(tilts, report=True)


def scene_collection(scene, name):
    collection = scene.collection.children.get(name)
    if collection is None:
        collection = bpy.data.collections.new(name)
        scene.collection.children.link(collection)
    return collection


def build_scene(scene, tilts):
    for obj in list(scene.objects):
        if obj.get(GENERATED):
            remove_object(obj)
    units = scene.unit_settings
    units.system = "METRIC"
    units.scale_length = 0.001
    units.length_unit = "MILLIMETERS"

    primary = scene_collection(scene, "01_Stand_65deg_Assembled")
    alternate = scene_collection(scene, "02_Stand_45deg_Exploded_Showcase")
    print_plate = scene_collection(scene, "03_Print_Plate_Flat")
    references = scene_collection(scene, "04_Reference_Objects")
    ink = material("Ink Obsidian | 玄墨黑", "1C2026", 0.45)
    celadon = material("Celadon Titanium | 青玉钛银", "CDD5D0", 0.40, 0.12)
    cinnabar = material("Cinnabar Vermilion | 故宫朱砂红", "C93F2B", 0.44)
    gold = material("Brushed Silk Gold | 鎏金铜色", "D6A548", 0.32, 0.55)

    left = build_wing(primary, ink, tilts)
    right = linked_copy(left, WING_RIGHT, primary)
    key_l = build_key(primary, gold)
    key_r = linked_copy(key_l, KEY_RIGHT, primary)
    assembled = {
        WING_LEFT: left,
        WING_RIGHT: right,
        SPINE: build_spine(primary, celadon),
        STRUT: build_strut(primary, cinnabar),
        BASE: build_base(primary, cinnabar),
        KEY_LEFT: key_l,
        KEY_RIGHT: key_r,
    }
    place_assembly(assembled, tilts[65], 65, 0.0)
    reclined = {name: linked_copy(part, f"Showcase_45deg_{name}", alternate)
                for name, part in assembled.items()}
    place_assembly(reclined, tilts[45], 45, SHOWCASE_X, explode_key=True)
    primary["Design"] = "赛博斗拱 · 天工榫卯 / Cyber-Dougong Sun-Mao Stand"
    primary["Nominal positions (degrees)"] = list(sorted(tilts))
    primary["Assembly"] = (
        "Insert the four tie-beam tenons through both wing mortises and seat both wedge keys. "
        "Insert the lower keyed trunnions near five degrees and rotate to capture. "
        "Insert the T-head through the wider lower window and slide it into the front retaining cheeks."
    )
    primary["Adjustment"] = (
        "Remove phone, support cradle, lift the ratchet bar, rotate, and reseat at the selected notch. "
        "Keep the T-head in the upper keyhole pocket."
    )
    primary["Case depth limit (mm)"] = CASE_DEPTH

    printing, jobs, bed = build_print_layout(print_plate, assembled)
    phone = phone_reference(references, tilts[65])
    plate = build_plate_reference(references, bed)
    framed = [*assembled.values(), *reclined.values(), *phone, plate]
    frame_viewport(scene, *build_studio(scene, references, framed))
    return printing, jobs


def main():
    # Blender MCP can execute the builder without the scripts directory on sys.path.
    spec = importlib.util.spec_from_file_location(
        "export_sunmao_3mf", PROJECT_DIR / "scripts/export_sunmao_3mf.py"
    )
    exporter = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(exporter)

    tilts = {angle: kinematics(angle) for angle in ANGLES}
    verify_design(tilts)
    context = bpy.context
    if context.object and context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    scene = bpy.data.scenes.get(SCENE_NAME) or bpy.data.scenes.new(SCENE_NAME)
    manager = context.window_manager
    window = context.window or (next(iter(manager.windows), None) if manager else None)
    override = {"scene": scene, "view_layer": scene.view_layers[0]}
    if window is not None:
        window.scene = scene
        override["window"] = window

    with context.temp_override(**override):
        printing, jobs = build_scene(scene, tilts)
        EXPORT_DIR.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix=".sunmao-", dir=EXPORT_DIR) as temporary:
            directory = Path(temporary)
            for filename, poses in jobs.items():
                export_stl(directory / filename, poses, printing)
            verify_all(printing, jobs, directory, tilts)
            exporter.export_sunmao_3mf(directory / exporter.PLATE_FILENAME, scene=scene)
            for filename in (*jobs, exporter.PLATE_FILENAME):
                os.replace(directory / filename, EXPORT_DIR / filename)
        print(f"Verified Cyber-Dougong Sun-Mao STL and 3MF exports in {EXPORT_DIR}")


# Blender MCP may provide an exec namespace without __name__ == "__main__".
if "--check-design" in sys.argv:
    verify_design({angle: kinematics(angle) for angle in ANGLES}, report=True)
else:
    main()
