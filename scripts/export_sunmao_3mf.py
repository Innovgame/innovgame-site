"""Export the seven Print_* meshes from the active Blender scene.

In Blender, run exec(open(path, encoding="utf-8").read(), {}) or import
export_sunmao_3mf and call it with an optional output path and scene.
"""

from itertools import combinations
from math import fsum, hypot, isfinite
from pathlib import Path
from tempfile import TemporaryDirectory
from xml.etree import ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile


PLATE_FILENAME = "SunMao_FullPlate_4Color.3mf"
EXPORT_PATH = Path("C:/Users/rekor/.t3/projects/startup/exports/v3_sunmao") / PLATE_FILENAME
MODEL_PART = "3D/3dmodel.model"
MODEL_NS = "http://schemas.microsoft.com/packaging/2015/02/3dmodel"
TYPES_NS = "http://schemas.openxmlformats.org/package/2006/content-types"
RELS_NS = "http://schemas.openxmlformats.org/package/2006/relationships"
MODEL_REL = "http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"
CONTENT_TYPES = {
    "rels": "application/vnd.openxmlformats-package.relationships+xml",
    "model": "application/vnd.ms-package.3dmanufacturing-3dmodel+xml",
}
PALETTE = (
    ("Ink Obsidian", "#1C2026"),
    ("Celadon Titanium", "#CDD5D0"),
    ("Cinnabar Vermilion", "#C93F2B"),
    ("Brushed Silk Gold", "#D6A548"),
)
PARTS = {
    "SunMao_Wing_Left": ("Print_Wing_Left", 0),
    "SunMao_Wing_Right": ("Print_Wing_Right", 0),
    "SunMao_Spine_Cradle": ("Print_Spine_Cradle", 1),
    "SunMao_Adjust_Strut": ("Print_Adjust_Strut", 2),
    "SunMao_Base_Cross_Yoke": ("Print_Base_Cross_Yoke", 2),
    "SunMao_Key_Left": ("Print_SunMao_Key_Left", 3),
    "SunMao_Key_Right": ("Print_SunMao_Key_Right", 3),
}
IDENTITY = "1 0 0 0 1 0 0 0 1"
LAYOUT_TOLERANCE = 0.005  # mm


def bounds(points):
    axes = tuple(zip(*points))
    return tuple(min(axis) for axis in axes), tuple(max(axis) for axis in axes)


def signed_volume(vertices, triangles):
    def triple_product(i, j, k):
        x, y, z = vertices[i]
        a, b, c = vertices[j]
        d, e, f = vertices[k]
        return x * (b * f - c * e) + y * (c * d - a * f) + z * (a * e - b * d)

    return fsum(triple_product(*triangle) for triangle in triangles) / 6.0


def number(value):
    # Normalize negative zero at export precision.
    return f"{round(value, 6) + 0.0:.6f}"


def write_package(path, model):
    types = ET.Element("Types", xmlns=TYPES_NS)
    for extension, content_type in CONTENT_TYPES.items():
        ET.SubElement(types, "Default", Extension=extension, ContentType=content_type)
    relationships = ET.Element("Relationships", xmlns=RELS_NS)
    ET.SubElement(relationships, "Relationship", Id="rel0", Type=MODEL_REL, Target="/" + MODEL_PART)
    with ZipFile(path, "w", compression=ZIP_DEFLATED) as archive:
        for name, element in (("[Content_Types].xml", types), ("_rels/.rels", relationships),
                              (MODEL_PART, model)):
            archive.writestr(name, ET.tostring(element, encoding="utf-8", xml_declaration=True))


def verify_3mf(path, expected_parts):
    """Check the package and geometry against expected 3MF names and mesh counts."""
    with ZipFile(path) as archive:
        entries = ("[Content_Types].xml", "_rels/.rels", MODEL_PART)
        assert all(archive.getinfo(name).compress_type == ZIP_DEFLATED for name in entries)
        types, relationships, model = (ET.fromstring(archive.read(name)) for name in entries)

    assert types.tag == f"{{{TYPES_NS}}}Types"
    assert {entry.get("Extension"): entry.get("ContentType")
            for entry in types.findall(f"{{{TYPES_NS}}}Default")} == CONTENT_TYPES
    assert relationships.tag == f"{{{RELS_NS}}}Relationships"
    assert [(entry.get("Type"), entry.get("Target"))
            for entry in relationships.findall(f"{{{RELS_NS}}}Relationship")] == [
                (MODEL_REL, "/" + MODEL_PART)
            ]

    ns = {"m": MODEL_NS}
    assert model.tag == f"{{{MODEL_NS}}}model" and model.get("unit") == "millimeter"
    assert model.get("{http://www.w3.org/XML/1998/namespace}lang") == "en-US"
    palette = model.findall("m:resources/m:basematerials[@id='1']/m:base", ns)
    assert tuple((base.get("name"), base.get("displaycolor")) for base in palette) == PALETTE
    objects = model.findall("m:resources/m:object", ns)
    items = model.findall("m:build/m:item", ns)
    ids = {str(i) for i in range(2, 9)}
    assert len(objects) == len(items) == len(expected_parts) == 7
    assert {obj.get("id") for obj in objects} == {item.get("objectid") for item in items} == ids
    assert {obj.get("name") for obj in objects} == set(expected_parts)

    offsets = {}
    for item in items:
        transform = tuple(map(float, item.get("transform", "").split()))
        assert len(transform) == 12 and all(isfinite(value) for value in transform)
        assert transform[:9] == (1, 0, 0, 0, 1, 0, 0, 0, 1) and transform[11] == 0
        offsets[item.get("objectid")] = transform[9:]

    boxes, reports = [], []
    for obj in objects:
        name = obj.get("name")
        _, color = PARTS[name]
        assert obj.get("type") == "model" and obj.get("pid") == "1"
        assert obj.get("pindex") == str(color), f"{name} has the wrong material"
        vertices = [tuple(float(vertex.get(axis)) for axis in "xyz")
                    for vertex in obj.findall("m:mesh/m:vertices/m:vertex", ns)]
        assert all(isfinite(value) for vertex in vertices for value in vertex), name
        triangles = []
        edges = set()
        for triangle in obj.findall("m:mesh/m:triangles/m:triangle", ns):
            assert triangle.get("pid") == "1" and triangle.get("p1") == str(color), name
            indices = tuple(int(triangle.get(key)) for key in ("v1", "v2", "v3"))
            assert len(set(indices)) == 3 and all(0 <= i < len(vertices) for i in indices), name
            a, b, c = indices
            assert len({vertices[a], vertices[b], vertices[c]}) == 3, f"{name} has a collapsed triangle"
            for edge in ((a, b), (b, c), (c, a)):
                assert edge not in edges, f"{name} reuses directed edge {edge}"
                edges.add(edge)
            triangles.append(indices)
        assert (len(vertices), len(triangles)) == expected_parts[name], f"{name} mesh counts"
        assert all((b, a) in edges for a, b in edges), f"{name} has open or inconsistently wound edges"
        volume = signed_volume(vertices, triangles)
        assert volume > 0.0, f"{name} signed volume is {volume:.6f} mm³"
        lo, hi = bounds(vertices)
        assert lo[2] == 0.0 and all(abs(lo[i] + hi[i]) <= LAYOUT_TOLERANCE for i in (0, 1)), name
        translation = offsets[obj.get("id")]
        boxes.append(tuple(tuple(value + offset for value, offset in zip(point, translation))
                           for point in (lo, hi)))
        reports.append(f"{name} | {len(triangles)} triangles | {PALETTE[color][0]} {PALETTE[color][1]}")

    lo, hi = bounds(point for box in boxes for point in box)
    width, depth, height = (b - a for a, b in zip(lo, hi))
    assert (round(width, 1), round(depth, 1)) == (253.0, 247.1), (width, depth)
    assert lo[2] == 0.0 and all(abs(lo[i] + hi[i]) <= LAYOUT_TOLERANCE for i in (0, 1))
    for (a, b), (c, d) in combinations(boxes, 2):
        gap = hypot(max(a[0] - d[0], c[0] - b[0], 0.0), max(a[1] - d[1], c[1] - b[1], 0.0))
        assert gap >= 6.0 - LAYOUT_TOLERANCE, f"Plate gap is only {gap:.6f} mm"
    print("\n".join(reports))
    print(f"{PLATE_FILENAME} | {width:.6f} × {depth:.6f} × {height:.6f} mm | Z min {lo[2]:.6f} mm")


def export_sunmao_3mf(path=EXPORT_PATH, *, scene=None):
    import bpy

    if scene is None:
        scene = bpy.context.scene
    bpy.context.view_layer.update()
    model = ET.Element("model", {"xmlns": MODEL_NS, "unit": "millimeter", "xml:lang": "en-US"})
    ET.SubElement(model, "metadata", name="Title").text = "Cyber-Dougong Sun-Mao Stand"
    ET.SubElement(model, "metadata", name="Application").text = f"Blender {bpy.app.version_string}"
    ET.SubElement(model, "metadata", name="Description").text = (
        "Seven flat-oriented Sun-Mao stand parts with four PLA material assignments."
    )
    resources = ET.SubElement(model, "resources")
    palette = ET.SubElement(resources, "basematerials", id="1")
    for name, color in PALETTE:
        ET.SubElement(palette, "base", name=name, displaycolor=color)
    build = ET.SubElement(model, "build")

    expected_parts, centers, plate_corners = {}, {}, []
    for object_id, (name, (source_name, color)) in enumerate(PARTS.items(), 2):
        source = scene.objects.get(source_name)
        if source is None or source.type != "MESH" or not source.data.vertices:
            raise ValueError(f"Scene {scene.name!r} is missing mesh {source_name}")
        mesh = source.data
        mesh.calc_loop_triangles()
        pose = source.matrix_world
        orientation = pose.to_3x3()
        # Apply translation separately to preserve local vertex precision.
        points = [tuple(value * 1000.0 for value in orientation @ vertex.co)
                  for vertex in mesh.vertices]
        lo, hi = bounds(points)
        cx, cy = ((lo[i] + hi[i]) / 2.0 for i in (0, 1))
        tx, ty = (pose.translation[i] * 1000.0 for i in (0, 1))
        centers[str(object_id)] = (cx + tx, cy + ty)
        plate_corners.extend((point[0] + tx, point[1] + ty) for point in (lo, hi))

        obj = ET.SubElement(resources, "object", id=str(object_id), name=name, type="model",
                            pid="1", pindex=str(color))
        mesh_xml = ET.SubElement(obj, "mesh")
        vertices = ET.SubElement(mesh_xml, "vertices")
        for x, y, z in points:
            ET.SubElement(vertices, "vertex", x=number(x - cx), y=number(y - cy), z=number(z - lo[2]))
        triangles = ET.SubElement(mesh_xml, "triangles")
        mirrored = orientation.determinant() < 0.0
        for triangle in mesh.loop_triangles:
            a, b, c = triangle.vertices
            if mirrored:
                b, c = c, b
            ET.SubElement(triangles, "triangle", v1=str(a), v2=str(b), v3=str(c), pid="1", p1=str(color))
        expected_parts[name] = (len(mesh.vertices), len(mesh.loop_triangles))

    lo, hi = bounds(plate_corners)
    plate_x, plate_y = ((a + b) / 2.0 for a, b in zip(lo, hi))
    for object_id, (x, y) in centers.items():
        transform = f"{IDENTITY} {number(x - plate_x)} {number(y - plate_y)} 0"
        ET.SubElement(build, "item", objectid=object_id, transform=transform)

    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix=".sunmao-3mf-", dir=path.parent) as temporary:
        candidate = Path(temporary) / path.name
        write_package(candidate, model)
        verify_3mf(candidate, expected_parts)
        candidate.replace(path)
    return path


if globals().get("__spec__") is None or __name__ == "__main__":
    export_sunmao_3mf()
