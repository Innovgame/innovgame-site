"""Build Valkyrie-X and export its five flat parts from Blender 5.3.

Run with exec(open(path, encoding="utf-8").read()) in Blender. CAD profiles
are in mm. Meshes use meter-sized coordinates and the STL exporter converts
them back to mm independently of the scene's unit display settings.
"""

import math
import os
import struct
import tempfile
from itertools import combinations
from pathlib import Path
from typing import NamedTuple

import bmesh
import bpy
from mathutils import Matrix, Vector


EXPORT_DIR = Path(r"C:\Users\rekor\.t3\projects\startup\exports\v2_valkyrie")
SCENE_NAME = "Valkyrie-X Kinetic Exoskeleton"
GENERATED = "valkyrie_kinetic_stand_builder"
MM = 0.001
CUT_PAD = 2.0
DIM_TOL = 0.005  # mm, including STL float32 roundoff

ANGLES = (75, 65, 55, 45)
PIVOT_Y, PIVOT_Z = -14.0, 40.0
PIVOT_S, PIVOT_D = 14.0, 3.5
HINGE_S, HINGE_D = 86.0, 7.0
STRUT_LENGTH, NOTCH_Z = 90.0, 22.0
WING_X, WING_T = 33.0, 6.5
PIVOT_R, NOTCH_R = 3.70, 3.55
SPINE_T, SPINE_HALF_WAIST = 7.0, 29.5
AXLE_HALF_WIDTH = 40.5
STRUT_T = 6.5

SLOT_X, SLOT_BOTTOM, SLOT_TOP = 16.0, 79.5, 90.0
TONGUE_X = SLOT_X - 0.30
BEARING_R = 1.50
BEARING_D = math.sqrt(2.0) * BEARING_R + 0.22
BEARING_INNER_X, BEARING_OUTER_X = 16.30, 24.0
FANG_X, FANG_WIDTH = 22.5, 11.0
SHELF_S, SHELF_DEPTH, FANG_DEPTH = 7.5, 14.8, 20.8

BASE_T = 6.5
BASE_Y_MIN, BASE_Y_MAX = -14.0, 78.0
CHANNEL_WIDTH, CHANNEL_Y_MIN, CHANNEL_Y_MAX = 6.80, -8.0, 72.0
CHANNEL_FLOOR, TENON_BOTTOM, RIM_CLEARANCE_Z = 3.20, 3.40, 6.75
LOCK_END_CLEARANCE = 0.25
PART_GAP, BED_MARGIN, PLATE_CENTER_X = 6.0, 6.0, 235.0

PHONE_LENGTH, PHONE_WIDTH, PHONE_DEPTH = 163.0, 77.6, 8.25
PHONE_MASS, CASE_DEPTH = 227.0, 14.5
PHONE_RADIUS = 12.45
SHOWCASE_X = -155.0

WING_LEFT, WING_RIGHT = "Wing_Left", "Wing_Right"
SPINE, STRUT, BASE = "Spine_Cradle", "Adjust_Strut", "Base_Cross_Yoke"
PART_NAMES = (WING_LEFT, WING_RIGHT, SPINE, STRUT, BASE)
WINGS = (WING_LEFT, WING_RIGHT)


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


def paint(obj, material):
    obj.data.materials.clear()
    obj.data.materials.append(material)
    for poly in obj.data.polygons:
        poly.material_index = 0


def finish_solid(obj, material, *, printable=True):
    if printable:
        normalize_mesh(obj.data)
    obj.data.transform(Matrix.Scale(MM, 4))
    obj.data.update()
    paint(obj, material)
    return obj


# Millimeter profiles and their flat-print construction


def wing_profile(tilts):
    # The forward cheek is trimmed to clear the 75-degree phone envelope.
    front = [
        (-38.0, 0.0), (-38.0, 2.8), (-34.4, 7.6), (-30.9, 8.2),
        (-29.5, 11.0), (-25.6, 15.8), (-26.2, 18.0), (-22.1, 22.8),
        (-20.2, 29.1), (-19.3, 31.7), (-18.1, 33.0), (-17.8, 36.8),
        (-17.75, 38.0),
    ]
    saddle = arc(PIVOT_Y, PIVOT_Z, PIVOT_R, 200.0, 345.0, 29)
    c, s = math.cos(math.radians(75.0)), math.sin(math.radians(75.0))
    lead = 3.0
    rear_flare = (PIVOT_Y + lead * c + (PIVOT_R + lead) * s,
                  PIVOT_Z + lead * s - (PIVOT_R + lead) * c)
    crown = [rear_flare, (-5.7, 46.5), (-2.8, 46.5), (2.6, 42.0),
             (5.0, 36.6), (13.0, 33.2), (20.5, 35.2)]
    ridge = []
    for tilt in tilts.values():
        y, z = tilt.notch
        ridge.extend([(y - 8.2, 31.4), (y - NOTCH_R - 0.50, 31.4),
                      (y - NOTCH_R, 28.8)])
        ridge.extend(arc(y, z, NOTCH_R, 180.0, 360.0, 24))
        ridge.append((y + 6.30, 31.0))
    tail = [(108.3, 27.3), (106.8, 22.0), (112.0, 12.0), (106.0, 0.0)]
    y0, y1 = CHANNEL_Y_MIN + LOCK_END_CLEARANCE, CHANNEL_Y_MAX - LOCK_END_CLEARANCE
    lo, hi = BASE_Y_MIN - LOCK_END_CLEARANCE, BASE_Y_MAX + LOCK_END_CLEARANCE
    floor = [(hi, 0.0), (hi, RIM_CLEARANCE_Z), (y1, RIM_CLEARANCE_Z), (y1, TENON_BOTTOM),
             (y0, TENON_BOTTOM), (y0, RIM_CLEARANCE_Z), (lo, RIM_CLEARANCE_Z), (lo, 0.0)]
    outline = front + saddle + crown + ridge + tail + floor
    widths = (
        [0.0] + [0.50] * (len(front) - 3) + [0.0, 0.0]
        + [0.0] * len(saddle) + [0.0] + [0.50] * (len(crown) - 1)
        + [0.0] * len(ridge) + [0.50, 0.50, 0.50, 0.0] + [0.0] * len(floor)
    )
    return outline, widths


def wing_windows(tilts):
    forward = soften_corners([(-12.8, 19.4), (-9.5, 24.6), (-2.0, 26.8),
                              (5.7, 24.2), (3.5, 17.2), (-7.4, 15.5)])
    first = tilts[75].notch[0]
    # Put the low aero-slot ahead of the first notch to preserve its load path.
    rear = soften_corners([(11.4, 12.7), (15.0, 12.25), (first - 8.65, 13.2),
                           (first - 12.05, 17.3), (15.0, 16.6)])
    return forward, rear


def build_wing(collection, material, tilts):
    outline, widths = wing_profile(tilts)
    half = WING_T / 2.0
    wing = prism(WING_LEFT, outline, -half, half, collection,
                 axis=along_x, chamfer=0.50, widths=widths)
    for index, window in enumerate(wing_windows(tilts), 1):
        combine(wing, prism(f"Wing truss bay {index}", window, -half - CUT_PAD,
                            half + CUT_PAD, collection, axis=along_x))
    return finish_solid(wing, material)


def spine_outline():
    return mirror_outline([
        (SPINE_HALF_WAIST, 0.0), (SPINE_HALF_WAIST, 26.0), (31.0, 32.0),
        (32.4, 46.0), (35.5, 63.0), (39.5, 80.0), (44.0, 96.0),
        (44.0, 106.0), (40.0, 110.0), (26.0, 118.0), (0.0, 111.0),
    ])


def spine_louvers():
    profiles = [
        [(7.5, 33.0), (13.5, 32.5), (22.2, 38.7), (24.0, 46.8),
         (20.8, 46.5), (13.8, 41.8), (7.5, 40.0)],
        [(8.0, 52.4), (14.5, 51.5), (25.5, 58.8), (27.5, 66.0),
         (23.9, 65.3), (15.5, 60.6), (8.0, 59.8)],
        [(8.5, 96.2), (14.5, 95.3), (27.0, 100.3), (33.6, 102.5),
         (29.0, 104.0), (22.0, 103.6), (10.0, 100.6)],
    ]
    return [soften_corners(profile, 0.70) for profile in profiles]


def axle_octagon(center, diameter):
    """A deep 45-degree corner clip leaves print flats and round-seat clearance."""
    radius = diameter / 2.0
    flat = 0.50
    return [(center - flat, 0.0), (center + flat, 0.0),
            (center + radius, radius - flat), (center + radius, radius + flat),
            (center + flat, diameter), (center - flat, diameter),
            (center - radius, radius + flat), (center - radius, radius - flat)]


def fang_profile():
    front = SPINE_T + SHELF_DEPTH
    tip = SPINE_T + FANG_DEPTH
    # The shelf root shares the bed with the spine. The upper lip grows at 45 degrees.
    return [(-SHELF_S, 0.0), (1.8, 0.0), (1.8, SPINE_T - 1.0),
            (0.0, SPINE_T - 1.0), (0.0, front), (tip - front, tip),
            (1.0, tip), (-3.7, tip - 1.2), (-SHELF_S, front)]


def build_spine(collection, material):
    spine = prism(SPINE, spine_outline(), 0.0, SPINE_T, collection)
    combine(spine, prism("Octagonal pivot trunnions", axle_octagon(PIVOT_S, SPINE_T),
                         -AXLE_HALF_WIDTH, AXLE_HALF_WIDTH, collection, axis=along_x), "UNION")
    for sign in (-1, 1):
        x = sign * FANG_X
        fang = prism("Cradle fang and shelf", fang_profile(), x - FANG_WIDTH / 2.0,
                     x + FANG_WIDTH / 2.0, collection, axis=along_x)
        combine(spine, fang, "UNION")

    through = rectangle(-SLOT_X, SLOT_X, SLOT_BOTTOM, SLOT_TOP)
    combine(spine, prism("Upper hinge window", through, -CUT_PAD, SPINE_T + CUT_PAD, collection))
    # The V seats locate the rotary shoulders on both sides of the through-window.
    # Their two roof faces close in at 45 degrees in the back-down print pose.
    reach = BEARING_D + CUT_PAD
    groove = [(HINGE_S - reach, -CUT_PAD), (HINGE_S + reach, -CUT_PAD),
              (HINGE_S, BEARING_D)]
    for sign in (-1, 1):
        x0, x1 = sorted((sign * (SLOT_X - 0.25), sign * (BEARING_OUTER_X + 0.30)))
        combine(spine, prism("Upper bearing V-seat", groove, x0, x1, collection, axis=along_x))
        for window in spine_louvers():
            opening = [(sign * x, s) for x, s in window]
            combine(spine, prism("Ribcage louver", opening, -CUT_PAD, SPINE_T + CUT_PAD, collection))
    return finish_solid(spine, material)


def strut_outline():
    shoulder_x = WING_X - WING_T / 2.0 - 0.35
    return mirror_outline([
        (0.0, 0.2), (shoulder_x - 4.1, 0.2), (shoulder_x, 5.0), (shoulder_x, 14.0),
        (25.5, 19.6), (21.8, 33.5), (18.1, 47.0), (19.7, 58.0),
        (23.9, 70.5), (24.0, 77.5), (24.0, 84.20), (0.0, 84.20),
    ])


def tongue_profile():
    half = STRUT_T / 2.0
    root = STRUT_LENGTH - 7.4
    # The lower arc ends at its 45-degree tangent to a face rooted on the bed.
    heel = STRUT_LENGTH + half * (math.sqrt(2.0) - 1.0)
    nose = arc(STRUT_LENGTH, half, half, -45.0, 90.0, 27)
    return [(root, 0.0), (heel, 0.0), *nose, (root, STRUT_T)]


def upper_bearing_profile():
    half = STRUT_T / 2.0
    root = STRUT_LENGTH - 7.4
    heel = STRUT_LENGTH + math.sqrt(2.0) * BEARING_R - half
    bearing = arc(STRUT_LENGTH, half, BEARING_R, -45.0, 105.0, 30)
    # The tapered top retreats from the rear face of the cradle at 75 degrees.
    return [(root, 0.0), (heel, 0.0), *bearing,
            (STRUT_LENGTH - 3.5, half + 0.60), (STRUT_LENGTH - 5.7, STRUT_T),
            (root, STRUT_T)]


def build_strut(collection, material):
    strut = prism(STRUT, strut_outline(), 0.0, STRUT_T, collection)
    axle = prism("Octagonal ratchet axle", axle_octagon(0.0, STRUT_T),
                 -AXLE_HALF_WIDTH, AXLE_HALF_WIDTH, collection, axis=along_x)
    combine(strut, axle, "UNION")
    tongue = prism("Bullnose hinge tongue", tongue_profile(), -TONGUE_X,
                   TONGUE_X, collection, axis=along_x)
    combine(strut, tongue, "UNION")
    for sign in (-1, 1):
        x0, x1 = sorted((sign * BEARING_INNER_X, sign * BEARING_OUTER_X))
        shoulder = prism("Faceted rotary bearing shoulder", upper_bearing_profile(),
                         x0, x1, collection, axis=along_x)
        combine(strut, shoulder, "UNION")

    eye = [(0.0, 16.8), (15.9, 31.5), (9.5, 48.3), (13.3, 66.0),
           (8.4, 73.0), (0.0, 78.8), (-8.4, 73.0), (-13.3, 66.0),
           (-9.5, 48.3), (-15.9, 31.5)]
    combine(strut, prism("Piston yoke opening", soften_corners(eye), -CUT_PAD,
                         STRUT_T + CUT_PAD, collection))
    return finish_solid(strut, material)


def base_outline():
    return mirror_outline([
        (0.0, -9.0), (13.0, BASE_Y_MIN), (32.5, BASE_Y_MIN), (43.0, -6.0),
        (43.0, 9.0), (41.0, 18.5), (38.9, 27.0), (38.9, 38.5), (41.8, 49.0),
        (43.0, 62.0), (43.0, 70.0), (40.3, 75.4), (36.5, BASE_Y_MAX),
        (18.0, BASE_Y_MAX), (8.0, 76.0), (4.2, BASE_Y_MAX), (0.0, BASE_Y_MAX),
    ])


def cable_keyhole():
    y, r, half_neck = 72.2, 3.20, 2.10
    tip = BASE_Y_MAX + CUT_PAD
    alpha = math.degrees(math.acos(half_neck / r))
    circle = (arc(0.0, y, r, 180.0 - alpha, 180.0, 9)[:-1]
              + arc(0.0, y, r, 180.0, 360.0, 36)[:-1]
              + arc(0.0, y, r, 360.0, 360.0 + alpha, 9))
    return [(half_neck, tip), (-half_neck, tip), *circle]


def build_base(collection, material):
    base = prism(BASE, base_outline(), 0.0, BASE_T, collection)
    high = BASE_T + CUT_PAD
    for x in (-WING_X, WING_X):
        half = CHANNEL_WIDTH / 2.0
        channel = rectangle(x - half, x + half, CHANNEL_Y_MIN, CHANNEL_Y_MAX)
        combine(base, prism("Blind rib-lock channel", channel, CHANNEL_FLOOR, high, collection))

    opening = [(0.0, 10.0), (18.0, 22.0), (13.0, 43.0), (0.0, 56.0),
               (-13.0, 43.0), (-18.0, 22.0)]
    combine(base, prism("Chassis diamond opening", opening, -CUT_PAD, high, collection))
    combine(base, prism("Split-fang USB-C keyhole", cable_keyhole(), -CUT_PAD, high, collection))
    return finish_solid(base, material)

    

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
    y, z = tilt.strut_axis
    normal = (-z, y)
    half = STRUT_T / 2.0
    origin = tuple(p - half * n for p, n in zip(tilt.notch, normal))
    return frame_matrix((y, z), normal, center_x, origin)


def linked_copy(original, name, collection):
    obj = original.copy()
    obj.name = name
    collection.objects.link(obj)
    return obj


def place_assembly(parts, tilt, angle, center_x):
    for name, direction in zip(WINGS, (-1, 1)):
        parts[name].location = Vector((center_x + direction * WING_X, 0, 0)) * MM
    parts[SPINE].matrix_world = phone_pose(tilt, center_x, depth=SPINE_T)
    parts[STRUT].matrix_world = strut_pose(tilt, center_x)
    parts[BASE].location.x = center_x * MM
    parts[SPINE]["Nominal recline (degrees)"] = angle
    parts[STRUT]["Ratchet seat YZ (mm)"] = list(tilt.notch)


def world_points(obj, pose):
    return (pose @ vert.co for vert in obj.data.vertices)


def centered_flat_pose(name, obj):
    if name in WINGS:
        # (X, Y, Z) -> (Y, Z, X) lays down a wing without reflecting its mesh.
        half = WING_T * MM / 2.0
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
    columns = ((WING_LEFT, WING_RIGHT, STRUT), (SPINE, BASE))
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
    jobs = {f"Valkyrie_{name}.stl": {name: flat[name]} for name in PART_NAMES}
    jobs["Valkyrie_FullPlate.stl"] = plate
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
    body.matrix_world = phone_pose(tilt)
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
    finish_solid(floor, material("Valkyrie Matte Studio Ground", "343B49", 0.84), printable=False)
    world = bpy.data.worlds.get("Valkyrie Studio World") or bpy.data.worlds.new("Valkyrie Studio World")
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
        name = f"Valkyrie Studio {label}"
        light = bpy.data.lights.new(name, "AREA")
        light.energy, light.shape, light.size, light.color = power, "DISK", diameter * MM, color
        obj = bpy.data.objects.new(name, light)
        obj[GENERATED] = True
        collection.objects.link(obj)
        point_at(obj, Vector(location) * MM, Vector(target) * MM)

    name = "Valkyrie Studio Camera"
    data = bpy.data.cameras.new(name)
    camera = bpy.data.objects.new(name, data)
    camera[GENERATED] = True
    collection.objects.link(camera)
    data.type, data.clip_start, data.clip_end = "ORTHO", 1.0 * MM, 5.0
    scene.camera = camera
    scene.render.resolution_x, scene.render.resolution_y = 1680, 1050
    scene.render.resolution_percentage = 100

    bpy.context.view_layer.update()
    back = Vector((0.14, -0.94, 0.74)).normalized()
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
                view.region_3d.view_perspective = "ORTHO"
                view.shading.type = "SOLID"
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
        SPINE: (88.0, 118.0 + SHELF_S, SPINE_T + FANG_DEPTH),
        STRUT: (2.0 * AXLE_HALF_WIDTH, STRUT_LENGTH + STRUT_T, STRUT_T),
        BASE: (86.0, BASE_Y_MAX - BASE_Y_MIN, BASE_T),
    }


def hinge_section(profile, tilt):
    """Project a strut cross section into the portion inside the cradle."""
    dy, dz = tilt.strut_axis
    alpha = dy * tilt.up[0] + dz * tilt.up[1]
    beta = -(dy * tilt.back[0] + dz * tilt.back[1])
    section = []
    for length, height in profile:
        l, t = length - STRUT_LENGTH, height - STRUT_T / 2.0
        section.append((HINGE_S + alpha * l - beta * t, beta * l + alpha * t))
    inside = []
    for a, b in edges(section):
        if a[1] >= 0.0:
            inside.append(a)
        if (a[1] < 0.0) != (b[1] < 0.0):
            inside.append(mix(a, b, -a[1] / (b[1] - a[1])))
    return inside


def verify_design(tilts, *, report=False):
    notch_y = [tilts[angle].notch[0] for angle in ANGLES]
    gaps = [b - a for a, b in zip(notch_y, notch_y[1:])]
    assert min(gaps) >= 18.0 and max(notch_y) <= 106.0, f"Notch spacing {gaps} mm"

    outline, widths = wing_profile(tilts)
    if area2(outline) < 0.0:
        outline, widths = outline[::-1], widths[::-1]
    chamfer = inset_loop(outline, widths)
    windows = wing_windows(tilts)
    minimum_wall = min(outline_gap(a, b) for a, b in (
        (windows[0], outline), (windows[1], outline), (windows[0], chamfer),
        (windows[1], chamfer), windows,
    ))
    assert minimum_wall >= 8.5, f"Wing truss wall {minimum_wall:.3f} mm"
    louvers = spine_louvers()
    assert min(outline_gap(spine_outline(), window) for window in louvers) >= 8.0
    assert min(x for window in louvers for x, _ in window) >= 7.0
    if report:
        print(f"Wing truss minimum rib {minimum_wall:.3f} mm. Notch gaps {', '.join(f'{g:.2f}' for g in gaps)} mm.")

    for angle, tilt in tilts.items():
        assert math.isclose(math.dist(tilt.hinge, tilt.notch), STRUT_LENGTH, abs_tol=1e-8)
        pivot = phone_yz(tilt, PIVOT_S, PIVOT_D)
        assert math.dist(pivot, (PIVOT_Y, PIVOT_Z)) < 1e-8
        phone = [phone_yz(tilt, s, d) for s, d in rectangle(0.0, PHONE_LENGTH, -CASE_DEPTH, 0.0)]
        assert outline_gap(phone, outline) >= 0.20, f"{angle}° wing/phone envelope"
        tongue = hinge_section(tongue_profile(), tilt)
        assert all(SLOT_BOTTOM < s < SLOT_TOP and h < SPINE_T for s, h in tongue), f"{angle}° hinge window"
        bearings = hinge_section(upper_bearing_profile(), tilt)
        assert all(abs(s - HINGE_S) + h < BEARING_D for s, h in bearings), f"{angle}° V-seat"
        if report:
            usb_z = phone_yz(tilt, 0.0, -PHONE_DEPTH / 2.0)[1]
            print(f"{angle}° notch Y/Z ({tilt.notch[0]:.5f}, {tilt.notch[1]:.5f}) mm. "
                  f"Bare USB-C center {usb_z:.2f} mm above desk.")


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
        assert all(abs(a - b) <= DIM_TOL for a, b in zip(actual, expected_dims[name])), (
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
        assert all(abs(a - b) <= DIM_TOL for a, b in zip(size, nominal)), (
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
    alternate = scene_collection(scene, "02_Stand_45deg_Showcase")
    print_plate = scene_collection(scene, "03_Print_Plate_Flat")
    references = scene_collection(scene, "04_Reference_Objects")
    carbon = material("Obsidian Carbon PLA", "1E2229", 0.45)
    silver = material("Cyber Titanium Silver PLA", "CFD6DE", 0.42, 0.12)
    orange = material("Signal Cyber Orange PLA", "E45428", 0.44)

    left = build_wing(primary, carbon, tilts)
    right = linked_copy(left, WING_RIGHT, primary)
    assembled = {
        WING_LEFT: left,
        WING_RIGHT: right,
        SPINE: build_spine(primary, silver),
        STRUT: build_strut(primary, orange),
        BASE: build_base(primary, orange),
    }
    place_assembly(assembled, tilts[65], 65, 0.0)
    reclined = {name: linked_copy(part, f"Showcase_45deg_{name}", alternate)
                for name, part in assembled.items()}
    place_assembly(reclined, tilts[45], 45, SHOWCASE_X)
    primary["Nominal positions (degrees)"] = list(sorted(tilts))
    primary["Adjustment"] = ("Remove phone, support cradle, unseat strut, then reseat tongue and axle "
                             "at the selected notch.")
    primary["Case depth limit (mm)"] = CASE_DEPTH

    printing, jobs, bed = build_print_layout(print_plate, assembled)
    phone = phone_reference(references, tilts[65])
    plate = build_plate_reference(references, bed)
    framed = [*assembled.values(), *reclined.values(), *phone, plate]
    frame_viewport(scene, *build_studio(scene, references, framed))
    return printing, jobs


def main():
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
        with tempfile.TemporaryDirectory(prefix=".valkyrie-stl-", dir=EXPORT_DIR) as temporary:
            directory = Path(temporary)
            for filename, poses in jobs.items():
                export_stl(directory / filename, poses, printing)
            verify_all(printing, jobs, directory, tilts)
            for filename in jobs:
                os.replace(directory / filename, EXPORT_DIR / filename)
        print(f"Verified Valkyrie-X STL exports in {EXPORT_DIR}")


# Blender MCP may provide an exec namespace without __name__ == "__main__".
main()
