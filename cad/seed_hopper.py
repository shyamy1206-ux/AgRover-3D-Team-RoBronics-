"""Parametric CadQuery generator for the Agrover rover seed hopper and metering wheel.

Generates and exports two 3D-printable STL files (in millimeters) for PETG printing:
  - agrover_seed_hopper.stl: Gravity-fed hopper funnel (110x110 mm to 36x36 mm,
    95 mm height, 2.8 mm wall) with integrated 54 mm metering wheel housing
    (0.4 mm radial clearance), bottom seed-drop chute, NEMA 17 side mounting
    flange (31 mm bolt spacing, 22 mm pilot bore), and optical seed-drop
    sensor slot mount.
  - agrover_metering_wheel.stl: 54 mm OD, 18 mm thick metering wheel with
    5.2 mm NEMA 17 D-shaft bore and 8 radial seed pockets (6.5 mm dia, 5.0 mm depth).
"""

from __future__ import annotations

import argparse
import math
from pathlib import Path

import cadquery as cq

# ---------------------------------------------------------------------------
# Parametric Dimensions (all units in millimeters)
# ---------------------------------------------------------------------------

# Metering wheel
WHEEL_DIA = 54.0
WHEEL_RADIUS = WHEEL_DIA / 2.0
WHEEL_THICKNESS = 18.0
WHEEL_EDGE_CHAMFER = 0.5

# NEMA 17 D-shaft bore (5.0 mm nominal shaft + 0.2 mm PETG print clearance)
SHAFT_BORE_DIA = 5.2
SHAFT_BORE_RADIUS = SHAFT_BORE_DIA / 2.0
SHAFT_D_FLAT_DEPTH = 0.5  # Flat cut 0.5 mm inward from cylinder OD (4.7 mm across flat)
SHAFT_BORE_CHAMFER = 0.4

# Radial seed pockets
POCKET_COUNT = 8
POCKET_DIA = 6.5
POCKET_RADIUS = POCKET_DIA / 2.0
POCKET_DEPTH = 5.0

# Hopper funnel
FUNNEL_TOP_OPENING = 110.0
FUNNEL_BOT_OUTLET = 36.0
FUNNEL_HEIGHT = 95.0
WALL_THICKNESS = 2.8
FUNNEL_TOP_CORNER_R_IN = 6.0
FUNNEL_BOT_CORNER_R_IN = 4.0

# Lower wheel housing (wheel axis aligned with Y, center at origin (0, 0, 0))
RADIAL_CLEARANCE = 0.4
CAVITY_RADIUS = WHEEL_RADIUS + RADIAL_CLEARANCE  # 27.4 mm -> 54.8 mm bore
AXIAL_CLEARANCE = 0.5  # Clearance on motor side of the 18 mm wheel
HOUSING_RADIAL_WALL = 4.0
HOUSING_OUTER_RADIUS = CAVITY_RADIUS + HOUSING_RADIAL_WALL  # 31.4 mm

CAVITY_Y_MIN = -(WHEEL_THICKNESS / 2.0 + AXIAL_CLEARANCE)  # -9.5 mm
HOUSING_Y_MAX = WHEEL_THICKNESS / 2.0 + 3.0  # +12.0 mm (open +Y wheel insertion end)
HOUSING_Y_MIN = -14.5  # Drum outer -Y face before NEMA 17 flange pad

# Transition throat from 36x36 funnel outlet down into wheel cavity
Z_FUNNEL_BOT = 38.0
Z_THROAT_BOT = 22.0
THROAT_OUTER_X = 38.0
THROAT_OUTER_Y = 24.0
THROAT_INNER_X = 32.0
THROAT_INNER_Y = 17.2
THROAT_CENTER_Y = (HOUSING_Y_MAX - 12.5) / 2.0  # -0.25 mm; spans Y=[-12.25, +11.75]

# NEMA 17 side mounting flange (-Y side)
NEMA17_FLANGE_SIZE = 44.0
NEMA17_FLANGE_CORNER_R = 4.0
NEMA17_FLANGE_Y_FACE = -16.0  # 6.5 mm total wall from CAVITY_Y_MIN (-9.5)
NEMA17_BOLT_SPACING = 31.0
NEMA17_BOLT_HOLE_DIA = 3.4  # M3 clearance
NEMA17_BOLT_CBORE_DIA = 6.2  # Interior M3 socket head cap screw recess
NEMA17_BOLT_CBORE_DEPTH = 3.2
NEMA17_PILOT_BORE_DIA = 22.2  # 22.0 mm nominal pilot + 0.2 mm PETG clearance
NEMA17_PILOT_BORE_DEPTH = 3.0
NEMA17_SHAFT_CLEARANCE_DIA = 8.0

# Bottom seed-drop chute
CHUTE_INNER_X = 26.0
CHUTE_INNER_Y = 17.6
CHUTE_CORNER_R_IN = 2.5
CHUTE_Z_TOP = -16.0
CHUTE_Z_BOT = -64.0

# Optical seed-drop sensor slot mounts (integrated on -X and +X chute walls)
SENSOR_Z_CENTER = -48.0
SENSOR_BEAM_SLOT_W = 10.0  # Y width of beam window
SENSOR_BEAM_SLOT_H = 4.0   # Z height of beam window
SENSOR_MOUNT_Z_BOT = -57.0
SENSOR_MOUNT_Z_TOP = -39.0
SENSOR_MOUNT_WIDTH_Y = 21.0
SENSOR_MOUNT_PROJECTION_X = 7.0
SENSOR_PCB_SLOT_W = 15.5
SENSOR_PCB_SLOT_THICKNESS = 2.2
SENSOR_PCB_SLOT_Z_FLOOR = -54.0
SENSOR_RETENTION_HOLE_DIA = 3.2  # M3 retention screw hole


# ---------------------------------------------------------------------------
# Geometry Helpers
# ---------------------------------------------------------------------------


def _draw_rounded_rect(
    wp: cq.Workplane,
    width_x: float,
    width_y: float,
    radius: float,
    center_x: float = 0.0,
    center_y: float = 0.0,
) -> cq.Workplane:
    """Append a closed rounded-rectangle wire on the active Workplane."""
    hx = width_x / 2.0
    hy = width_y / 2.0
    r = min(radius, hx - 0.05, hy - 0.05)
    d = r * (1.0 - math.sqrt(2.0) / 2.0)

    return (
        wp.moveTo(center_x + hx, center_y - hy + r)
        .lineTo(center_x + hx, center_y + hy - r)
        .threePointArc(
            (center_x + hx - d, center_y + hy - d),
            (center_x + hx - r, center_y + hy),
        )
        .lineTo(center_x - hx + r, center_y + hy)
        .threePointArc(
            (center_x - hx + d, center_y + hy - d),
            (center_x - hx, center_y + hy - r),
        )
        .lineTo(center_x - hx, center_y - hy + r)
        .threePointArc(
            (center_x - hx + d, center_y - hy + d),
            (center_x - hx + r, center_y - hy),
        )
        .lineTo(center_x + hx - r, center_y - hy)
        .threePointArc(
            (center_x + hx - d, center_y - hy + d),
            (center_x + hx, center_y - hy + r),
        )
        .close()
    )


def _loft_rounded_rects(
    z0: float,
    wx0: float,
    wy0: float,
    r0: float,
    z1: float,
    wx1: float,
    wy1: float,
    r1: float,
    cx0: float = 0.0,
    cy0: float = 0.0,
    cx1: float = 0.0,
    cy1: float = 0.0,
) -> cq.Workplane:
    """Create a solid loft between two horizontal rounded-rectangle profiles."""
    wp = cq.Workplane("XY").workplane(offset=z0)
    wp = _draw_rounded_rect(wp, wx0, wy0, r0, center_x=cx0, center_y=cy0)
    wp = wp.workplane(offset=z1 - z0)
    wp = _draw_rounded_rect(wp, wx1, wy1, r1, center_x=cx1, center_y=cy1)
    return wp.loft(combine=True)


def _extrude_rounded_rect(
    z0: float,
    z1: float,
    width_x: float,
    width_y: float,
    radius: float,
    center_x: float = 0.0,
    center_y: float = 0.0,
) -> cq.Workplane:
    """Create a vertical extruded rounded-rectangle prism from z0 to z1."""
    wp = cq.Workplane("XY").workplane(offset=z0)
    wp = _draw_rounded_rect(wp, width_x, width_y, radius, center_x, center_y)
    return wp.extrude(z1 - z0)


def _cylinder_along_y(
    radius: float,
    y_min: float,
    y_max: float,
    center_x: float = 0.0,
    center_z: float = 0.0,
) -> cq.Workplane:
    """Create a solid cylinder aligned with the Y axis spanning [y_min, y_max]."""
    solid = cq.Solid.makeCylinder(
        radius,
        y_max - y_min,
        cq.Vector(center_x, y_min, center_z),
        cq.Vector(0, 1, 0),
    )
    return cq.Workplane("XY").newObject([solid])


def _validate_part(part: cq.Workplane, name: str) -> None:
    """Verify manifold BRep validity and single-solid integrity."""
    solids = part.solids().vals()
    if len(solids) != 1:
        raise ValueError(f"{name}: expected 1 solid, found {len(solids)}")
    solid = solids[0]
    if not solid.isValid():
        raise ValueError(f"{name}: invalid BRep geometry")
    vol = solid.Volume()
    if vol <= 0.0:
        raise ValueError(f"{name}: non-positive volume ({vol})")
    bb = solid.BoundingBox()
    print(
        f"[OK] {name}: valid single solid | "
        f"volume={vol:.1f} mm^3 | "
        f"bbox=({bb.xlen:.2f} x {bb.ylen:.2f} x {bb.zlen:.2f}) mm"
    )


# ---------------------------------------------------------------------------
# Part Builders
# ---------------------------------------------------------------------------


def build_metering_wheel() -> cq.Workplane:
    """Build the 54 mm diameter, 18 mm thick metering wheel with D-shaft and 8 pockets."""
    # Base disc resting on Z=0 for flat 3D printing
    wheel = (
        cq.Workplane("XY")
        .circle(WHEEL_RADIUS)
        .extrude(WHEEL_THICKNESS)
        .edges()
        .chamfer(WHEEL_EDGE_CHAMFER)
    )

    # 5.2 mm D-shaft bore cutter (cylinder intersected with flat-limiting box)
    d_flat_y = SHAFT_BORE_RADIUS - SHAFT_D_FLAT_DEPTH
    bore_cyl = cq.Solid.makeCylinder(
        SHAFT_BORE_RADIUS,
        WHEEL_THICKNESS + 4.0,
        cq.Vector(0, 0, -2.0),
        cq.Vector(0, 0, 1),
    )
    flat_clip = cq.Solid.makeBox(
        SHAFT_BORE_DIA + 2.0,
        SHAFT_BORE_RADIUS + d_flat_y + 2.0,
        WHEEL_THICKNESS + 6.0,
        cq.Vector(-(SHAFT_BORE_RADIUS + 1.0), -(SHAFT_BORE_RADIUS + 2.0), -3.0),
    )
    d_cutter = bore_cyl.intersect(flat_clip)
    wheel = wheel.cut(cq.Workplane("XY").newObject([d_cutter]))

    # Add slight lead-in countersink cones on both bore faces for easy shaft fit
    lead_top = cq.Solid.makeCone(
        SHAFT_BORE_RADIUS,
        SHAFT_BORE_RADIUS + SHAFT_BORE_CHAMFER,
        SHAFT_BORE_CHAMFER + 0.01,
        cq.Vector(0, 0, WHEEL_THICKNESS - SHAFT_BORE_CHAMFER),
        cq.Vector(0, 0, 1),
    )
    lead_bot = cq.Solid.makeCone(
        SHAFT_BORE_RADIUS + SHAFT_BORE_CHAMFER,
        SHAFT_BORE_RADIUS,
        SHAFT_BORE_CHAMFER + 0.01,
        cq.Vector(0, 0, -0.01),
        cq.Vector(0, 0, 1),
    )
    wheel = wheel.cut(cq.Workplane("XY").newObject([lead_top, lead_bot]))

    # 8 evenly spaced radial seed pockets (6.5 mm dia, 5.0 mm deep from OD)
    pocket_floor_r = WHEEL_RADIUS - POCKET_DEPTH
    pocket_len = POCKET_DEPTH + 4.0  # Extend past OD for clean boolean subtraction
    pocket_z = WHEEL_THICKNESS / 2.0
    pockets = []
    for idx in range(POCKET_COUNT):
        angle_rad = math.radians(idx * (360.0 / POCKET_COUNT))
        dir_vec = cq.Vector(math.cos(angle_rad), math.sin(angle_rad), 0.0)
        start_pt = cq.Vector(
            pocket_floor_r * math.cos(angle_rad),
            pocket_floor_r * math.sin(angle_rad),
            pocket_z,
        )
        pockets.append(cq.Solid.makeCylinder(POCKET_RADIUS, pocket_len, start_pt, dir_vec))

    wheel = wheel.cut(cq.Workplane("XY").newObject(pockets))
    return wheel


def _build_sensor_slot_mount(side_sign: float) -> cq.Workplane:
    """Build one optical seed-drop sensor slot mount bracket on +X (+1) or -X (-1)."""
    chute_outer_x = CHUTE_INNER_X / 2.0 + WALL_THICKNESS  # 15.8 mm
    inner_overlap = 1.0  # Overlap into chute wall for solid union
    x_in = side_sign * (chute_outer_x - inner_overlap)
    x_out = side_sign * (chute_outer_x + SENSOR_MOUNT_PROJECTION_X)
    x_min, x_max = min(x_in, x_out), max(x_in, x_out)

    # Main rectangular bracket body
    bracket = cq.Solid.makeBox(
        x_max - x_min,
        SENSOR_MOUNT_WIDTH_Y,
        SENSOR_MOUNT_Z_TOP - SENSOR_MOUNT_Z_BOT,
        cq.Vector(x_min, -SENSOR_MOUNT_WIDTH_Y / 2.0, SENSOR_MOUNT_Z_BOT),
    )

    # 45-degree printable support gusset underneath the bracket down to CHUTE_Z_BOT
    gusset_x0 = side_sign * chute_outer_x
    gusset_x1 = side_sign * (chute_outer_x + SENSOR_MOUNT_PROJECTION_X)
    gusset = (
        cq.Workplane("XZ")
        .moveTo(gusset_x0, SENSOR_MOUNT_Z_BOT)
        .lineTo(gusset_x1, SENSOR_MOUNT_Z_BOT)
        .lineTo(gusset_x0, CHUTE_Z_BOT)
        .close()
        .extrude(SENSOR_MOUNT_WIDTH_Y / 2.0, both=True)
    )
    mount = cq.Workplane("XY").newObject([bracket]).union(gusset)

    # Cut top-entry vertical PCB/sensor slot
    slot_x_center = side_sign * (chute_outer_x + 3.0)
    slot_cut = cq.Solid.makeBox(
        SENSOR_PCB_SLOT_THICKNESS,
        SENSOR_PCB_SLOT_W,
        (SENSOR_MOUNT_Z_TOP + 2.0) - SENSOR_PCB_SLOT_Z_FLOOR,
        cq.Vector(
            slot_x_center - SENSOR_PCB_SLOT_THICKNESS / 2.0,
            -SENSOR_PCB_SLOT_W / 2.0,
            SENSOR_PCB_SLOT_Z_FLOOR,
        ),
    )
    mount = mount.cut(cq.Workplane("XY").newObject([slot_cut]))

    # Cut M3 retention screw hole near the top of the bracket outer wall
    ret_x0 = side_sign * (chute_outer_x + 2.5)
    ret_dir = cq.Vector(side_sign, 0, 0)
    ret_hole = cq.Solid.makeCylinder(
        SENSOR_RETENTION_HOLE_DIA / 2.0,
        SENSOR_MOUNT_PROJECTION_X + 2.0,
        cq.Vector(ret_x0, 0.0, SENSOR_MOUNT_Z_TOP - 3.0),
        ret_dir,
    )
    mount = mount.cut(cq.Workplane("XY").newObject([ret_hole]))
    return mount


def build_seed_hopper() -> cq.Workplane:
    """Build the gravity-fed PETG seed hopper with wheel housing, chute, NEMA 17 flange, and sensor slot mount."""
    z_funnel_top = Z_FUNNEL_BOT + FUNNEL_HEIGHT
    funnel_slope = (FUNNEL_TOP_OPENING - FUNNEL_BOT_OUTLET) / (2.0 * FUNNEL_HEIGHT)

    bot_outer = FUNNEL_BOT_OUTLET + 2.0 * WALL_THICKNESS
    top_outer = FUNNEL_TOP_OPENING + 2.0 * WALL_THICKNESS
    bot_r_out = FUNNEL_BOT_CORNER_R_IN + WALL_THICKNESS
    top_r_out = FUNNEL_TOP_CORNER_R_IN + WALL_THICKNESS

    # 1. Outer solid shell: funnel + transition throat + wheel housing drum + flange + chute + sensor mounts
    funnel_outer = _loft_rounded_rects(
        Z_FUNNEL_BOT,
        bot_outer,
        bot_outer,
        bot_r_out,
        z_funnel_top,
        top_outer,
        top_outer,
        top_r_out,
    )

    throat_outer = _loft_rounded_rects(
        Z_THROAT_BOT,
        THROAT_OUTER_X,
        THROAT_OUTER_Y,
        4.5,
        Z_FUNNEL_BOT + 0.5,
        bot_outer,
        bot_outer,
        bot_r_out,
        cy0=THROAT_CENTER_Y,
        cy1=0.0,
    )

    housing_drum = _cylinder_along_y(HOUSING_OUTER_RADIUS, HOUSING_Y_MIN, HOUSING_Y_MAX)

    # NEMA 17 side mounting flange pad on -Y face (XZ normal is -Y)
    flange_y_start = HOUSING_Y_MIN + 1.5  # -13.0 mm (1.5 mm overlap into drum)
    nema_flange = _draw_rounded_rect(
        cq.Workplane("XZ").workplane(offset=-flange_y_start),
        NEMA17_FLANGE_SIZE,
        NEMA17_FLANGE_SIZE,
        NEMA17_FLANGE_CORNER_R,
    ).extrude(flange_y_start - NEMA17_FLANGE_Y_FACE)

    chute_outer_x = CHUTE_INNER_X + 2.0 * WALL_THICKNESS
    chute_outer_y = CHUTE_INNER_Y + 2.0 * WALL_THICKNESS
    chute_r_out = CHUTE_CORNER_R_IN + WALL_THICKNESS
    chute_outer = _extrude_rounded_rect(
        CHUTE_Z_BOT,
        CHUTE_Z_TOP,
        chute_outer_x,
        chute_outer_y,
        chute_r_out,
    )

    body = (
        funnel_outer.union(throat_outer)
        .union(housing_drum)
        .union(nema_flange)
        .union(chute_outer)
        .union(_build_sensor_slot_mount(1.0))
        .union(_build_sensor_slot_mount(-1.0))
    )

    # 2. Internal cavities & functional cutouts
    # Funnel interior (extended +2 mm above top opening along same taper to avoid coplanar artifacts)
    top_overcut = 2.0
    top_inner_overcut = FUNNEL_TOP_OPENING + 2.0 * top_overcut * funnel_slope
    funnel_inner = _loft_rounded_rects(
        Z_FUNNEL_BOT - 0.1,
        FUNNEL_BOT_OUTLET,
        FUNNEL_BOT_OUTLET,
        FUNNEL_BOT_CORNER_R_IN,
        z_funnel_top + top_overcut,
        top_inner_overcut,
        top_inner_overcut,
        FUNNEL_TOP_CORNER_R_IN,
    )

    throat_inner = _loft_rounded_rects(
        Z_THROAT_BOT - 4.0,
        THROAT_INNER_X,
        THROAT_INNER_Y,
        2.5,
        Z_FUNNEL_BOT + 0.1,
        FUNNEL_BOT_OUTLET,
        FUNNEL_BOT_OUTLET,
        FUNNEL_BOT_CORNER_R_IN,
    )
    throat_drop = _extrude_rounded_rect(
        0.0,
        Z_THROAT_BOT - 3.5,
        THROAT_INNER_X,
        THROAT_INNER_Y,
        2.5,
    )

    wheel_cavity = _cylinder_along_y(CAVITY_RADIUS, CAVITY_Y_MIN, HOUSING_Y_MAX + 2.0)

    # Slight lead-in chamfer at +Y open bore face for smooth wheel insertion
    bore_lead = cq.Solid.makeCone(
        CAVITY_RADIUS,
        CAVITY_RADIUS + 0.8,
        1.0,
        cq.Vector(0.0, HOUSING_Y_MAX - 0.99, 0.0),
        cq.Vector(0, 1, 0),
    )

    chute_inner = _extrude_rounded_rect(
        CHUTE_Z_BOT - 2.0,
        CHUTE_Z_TOP - 2.0,
        CHUTE_INNER_X,
        CHUTE_INNER_Y,
        CHUTE_CORNER_R_IN,
    )

    # Optical seed-drop beam slots through both -X and +X chute walls
    beam_slot = (
        cq.Workplane("YZ")
        .workplane(offset=-(chute_outer_x / 2.0 + SENSOR_MOUNT_PROJECTION_X + 2.0))
        .center(0.0, SENSOR_Z_CENTER)
        .slot2D(SENSOR_BEAM_SLOT_W, SENSOR_BEAM_SLOT_H, angle=0.0)
        .extrude(chute_outer_x + 2.0 * SENSOR_MOUNT_PROJECTION_X + 4.0)
    )

    # NEMA 17 pilot bore, shaft clearance bore, and 4x M3 bolt holes + interior counterbores
    pilot_bore = _cylinder_along_y(
        NEMA17_PILOT_BORE_DIA / 2.0,
        NEMA17_FLANGE_Y_FACE - 2.0,
        NEMA17_FLANGE_Y_FACE + NEMA17_PILOT_BORE_DEPTH,
    )
    shaft_clearance = _cylinder_along_y(
        NEMA17_SHAFT_CLEARANCE_DIA / 2.0,
        NEMA17_FLANGE_Y_FACE - 2.0,
        CAVITY_Y_MIN + 2.0,
    )

    bolt_half = NEMA17_BOLT_SPACING / 2.0
    bolt_cutters: list[cq.Solid] = []
    for sx in (-1.0, 1.0):
        for sz in (-1.0, 1.0):
            bx = sx * bolt_half
            bz = sz * bolt_half
            bolt_cutters.append(
                cq.Solid.makeCylinder(
                    NEMA17_BOLT_HOLE_DIA / 2.0,
                    (CAVITY_Y_MIN + 2.0) - (NEMA17_FLANGE_Y_FACE - 2.0),
                    cq.Vector(bx, NEMA17_FLANGE_Y_FACE - 2.0, bz),
                    cq.Vector(0, 1, 0),
                )
            )
            bolt_cutters.append(
                cq.Solid.makeCylinder(
                    NEMA17_BOLT_CBORE_DIA / 2.0,
                    NEMA17_BOLT_CBORE_DEPTH + 2.0,
                    cq.Vector(bx, CAVITY_Y_MIN - NEMA17_BOLT_CBORE_DEPTH, bz),
                    cq.Vector(0, 1, 0),
                )
            )

    cutters = (
        funnel_inner.union(throat_inner)
        .union(throat_drop)
        .union(wheel_cavity)
        .union(cq.Workplane("XY").newObject([bore_lead]))
        .union(chute_inner)
        .union(beam_slot)
        .union(pilot_bore)
        .union(shaft_clearance)
        .union(cq.Workplane("XY").newObject(bolt_cutters))
    )

    hopper = body.cut(cutters)
    return hopper


# ---------------------------------------------------------------------------
# Export & CLI
# ---------------------------------------------------------------------------


def export_all(output_dir: Path) -> tuple[Path, Path]:
    """Generate, validate, and export both Agrover STL files."""
    output_dir.mkdir(parents=True, exist_ok=True)

    hopper_path = output_dir / "agrover_seed_hopper.stl"
    wheel_path = output_dir / "agrover_metering_wheel.stl"

    wheel = build_metering_wheel()
    _validate_part(wheel, "agrover_metering_wheel")
    cq.exporters.export(wheel, str(wheel_path), tolerance=0.05, angularTolerance=0.1)

    hopper = build_seed_hopper()
    _validate_part(hopper, "agrover_seed_hopper")
    cq.exporters.export(hopper, str(hopper_path), tolerance=0.05, angularTolerance=0.1)

    print(f"Exported: {hopper_path.resolve()} ({hopper_path.stat().st_size} bytes)")
    print(f"Exported: {wheel_path.resolve()} ({wheel_path.stat().st_size} bytes)")
    return hopper_path, wheel_path


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Generate Agrover seed hopper and metering wheel STLs."
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=Path("."),
        help="Directory where STL files are written (default: current directory).",
    )
    args = parser.parse_args()
    export_all(args.output_dir)


if __name__ == "__main__":
    main()
