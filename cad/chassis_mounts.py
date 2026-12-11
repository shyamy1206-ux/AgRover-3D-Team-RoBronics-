"""Parametric CadQuery generator for Agrover 2020-extrusion chassis mounts.

Generates and exports three 3D-printable STL files (in millimeters) for a
450 mm x 360 mm x 260 mm rover frame built from 2020 T-slot aluminum extrusions:
  - motor_mount_og555.stl: Bracket for a 37 mm geared DC motor (OG555 + OE-37
    encoder) with a 31 mm M3 mounting hole circle and rear support cradle,
    clamping onto a 2020 extrusion rail.
  - battery_tray_lifepo4.stl: Low-CG centered restraint tray with corner walls,
    strap slots, and stepped 2020 mounting flanges for a 12.8V 20Ah LiFePO4
    battery pack (181 x 167 x 77 mm flat orientation).
  - electronics_plate.stl: Mounting plate with standoffs for Raspberry Pi 5
    (8GB), ESP32-S3 DevKitC-1, SmartElex BNO085 IMU (centered at rover CoM),
    and two Cytron MDD10A motor drivers.
"""

from __future__ import annotations

import argparse
import math
from pathlib import Path

import cadquery as cq

# ---------------------------------------------------------------------------
# Parametric Dimensions (all units in millimeters)
# ---------------------------------------------------------------------------

# 2020 T-slot aluminum extrusion & frame parameters
EXTRUSION_SIZE = 20.0
EXTRUSION_CLEARANCE = 0.2  # Per-side PETG fit clearance
EXTRUSION_SLOT_W = 5.8     # Alignment key width for 6 mm T-slot
EXTRUSION_SLOT_DEPTH = 1.5
M4_HOLE_DIA = 4.5          # M4 clearance hole for T-nuts

# Part 1: OG555 + OE-37 motor mount (37 mm gearbox)
MOTOR_DIA = 37.0
MOTOR_PILOT_BORE_DIA = 22.0
MOTOR_BCD_DIA = 31.0       # 6x M3 mounting hole circle
MOTOR_M3_HOLE_DIA = 3.4
MOTOR_M3_COUNT = 6
MOTOR_AXIS_Z = 44.0        # Clears 2020 top clamp plate (25.3 mm) + 18.5 mm radius
MOTOR_PLATE_THICKNESS = 5.0
MOTOR_BRACKET_W = 52.0     # X width of bracket and 2020 clamp
MOTOR_CLAMP_TOP_Y_MIN = -36.0
MOTOR_CLAMP_TOP_Y_MAX = 5.0
MOTOR_CRADLE_Y_CENTER = -30.0
MOTOR_CRADLE_LEN = 10.0

# Part 2: 12.8V 20Ah LiFePO4 battery tray (181 x 167 x 77 mm flat for low CoG)
BATT_L = 181.0
BATT_W = 167.0
BATT_CLEARANCE = 1.0       # Per-side clearance for pack / foam liner
TRAY_IN_X = BATT_L + 2.0 * BATT_CLEARANCE  # 183.0 mm
TRAY_IN_Y = BATT_W + 2.0 * BATT_CLEARANCE  # 169.0 mm
TRAY_WALL_T = 4.0
TRAY_FLOOR_T = 4.5
TRAY_WALL_H = 24.0
TRAY_FLANGE_STEP_Z = 12.0  # Drops battery floor 12 mm below 2020 rail top
STRAP_SLOT_W = 28.0
STRAP_SLOT_H = 5.0

# Part 3: Electronics plate (centered at rover CoM = (0, 0))
PLATE_W = 220.0
PLATE_H = 200.0
PLATE_THICKNESS = 4.0
PLATE_CORNER_R = 8.0

# SmartElex BNO085 IMU (25 x 22 mm, centered at (0, 0))
IMU_CX, IMU_CY = 0.0, 0.0
IMU_HOLE_PX = 20.0
IMU_HOLE_PY = 16.0
IMU_STANDOFF_H = 6.0
IMU_STANDOFF_OD = 5.0
IMU_HOLE_DIA = 2.6  # M2.5

# Raspberry Pi 5 (85 x 56 mm, 58 x 49 mm M2.5 pattern)
RPI_CX, RPI_CY = -46.0, 56.0
RPI_HOLE_PX = 58.0
RPI_HOLE_PY = 49.0
RPI_STANDOFF_H = 6.0
RPI_STANDOFF_OD = 6.0
RPI_HOLE_DIA = 2.7  # M2.5

# ESP32-S3 DevKitC-1 (69 x 25.4 mm header cradle)
ESP_CX, ESP_CY = 52.0, 56.0
ESP_PCB_L = 69.4
ESP_PCB_W = 25.8
ESP_STANDOFF_H = 8.0  # Clears 2.54 mm underside pin headers

# Two Cytron MDD10A motor drivers (84.5 x 62 mm, 77.5 x 55 mm M3 pattern)
MDD_CENTERS = [(-52.0, -54.0), (52.0, -54.0)]
MDD_HOLE_PX = 77.5
MDD_HOLE_PY = 55.0
MDD_STANDOFF_H = 6.0
MDD_STANDOFF_OD = 6.5
MDD_HOLE_DIA = 3.2  # M3

# PCA9685 16-Channel PWM Driver (62 x 25 mm, 55 x 14 mm M2.5 pattern)
PCA_CX, PCA_CY = 52.0, 8.0
PCA_HOLE_PX, PCA_HOLE_PY = 55.0, 14.0

# MAX485 TTL-to-RS485 Transceiver Module (44 x 18 mm, 28 x 12 mm M2.5 pattern)
MAX485_CX, MAX485_CY = -36.0, -8.0
MAX485_HOLE_PX, MAX485_HOLE_PY = 28.0, 12.0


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


def _add_standoff_group(
    center_x: float,
    center_y: float,
    pitch_x: float,
    pitch_y: float,
    z_base: float,
    height: float,
    outer_dia: float,
    hole_dia: float,
) -> tuple[list[cq.Solid], list[cq.Solid]]:
    """Return boss solids and hole cutter solids for a rectangular 4-standoff PCB pattern."""
    bosses: list[cq.Solid] = []
    holes: list[cq.Solid] = []
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            px = center_x + sx * (pitch_x / 2.0)
            py = center_y + sy * (pitch_y / 2.0)
            bosses.append(
                cq.Solid.makeCylinder(
                    outer_dia / 2.0,
                    height + 1.0,
                    cq.Vector(px, py, z_base - 1.0),
                    cq.Vector(0, 0, 1),
                )
            )
            holes.append(
                cq.Solid.makeCylinder(
                    hole_dia / 2.0,
                    z_base + height + 4.0,
                    cq.Vector(px, py, -2.0),
                    cq.Vector(0, 0, 1),
                )
            )
    return bosses, holes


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


def build_motor_mount_og555() -> cq.Workplane:
    """Build the OG555 + OE-37 37 mm motor mount clamping onto a 2020 rail."""
    rail_box_w = EXTRUSION_SIZE + 2.0 * EXTRUSION_CLEARANCE  # 20.4 mm
    clamp_z_top = rail_box_w  # 20.4 mm
    deck_z_top = clamp_z_top + MOTOR_PLATE_THICKNESS  # 25.4 mm

    # 2020 extrusion clamp body: top deck + front wall (Y=0..5) + inner clamp lip
    top_deck = cq.Solid.makeBox(
        MOTOR_BRACKET_W,
        MOTOR_CLAMP_TOP_Y_MAX - MOTOR_CLAMP_TOP_Y_MIN,
        MOTOR_PLATE_THICKNESS,
        cq.Vector(-MOTOR_BRACKET_W / 2.0, MOTOR_CLAMP_TOP_Y_MIN, clamp_z_top),
    )
    front_rail_wall = cq.Solid.makeBox(
        MOTOR_BRACKET_W,
        MOTOR_PLATE_THICKNESS,
        clamp_z_top + 1.0,
        cq.Vector(-MOTOR_BRACKET_W / 2.0, 0.0, 0.0),
    )
    inner_rail_lip = cq.Solid.makeBox(
        MOTOR_BRACKET_W,
        4.5,
        15.0,
        cq.Vector(-MOTOR_BRACKET_W / 2.0, -rail_box_w - 4.5, clamp_z_top - 14.0),
    )
    # T-slot anti-twist key protruding into top 6 mm slot of 2020 extrusion
    t_slot_key = cq.Solid.makeBox(
        MOTOR_BRACKET_W,
        EXTRUSION_SLOT_W,
        EXTRUSION_SLOT_DEPTH + 1.0,
        cq.Vector(
            -MOTOR_BRACKET_W / 2.0,
            -rail_box_w / 2.0 - EXTRUSION_SLOT_W / 2.0,
            clamp_z_top - EXTRUSION_SLOT_DEPTH,
        ),
    )

    # Vertical motor faceplate centered at (X=0, Z=MOTOR_AXIS_Z=44.0)
    faceplate_top_z = MOTOR_AXIS_Z + MOTOR_DIA / 2.0 + 4.5  # 67.0 mm
    faceplate_rect = cq.Solid.makeBox(
        MOTOR_BRACKET_W,
        MOTOR_PLATE_THICKNESS,
        faceplate_top_z - clamp_z_top,
        cq.Vector(-MOTOR_BRACKET_W / 2.0, 0.0, clamp_z_top),
    )

    # Side triangular gussets bracing the faceplate back to the top deck
    gusset_pts = [
        (0.0, deck_z_top - 1.0),
        (-28.0, deck_z_top - 1.0),
        (0.0, faceplate_top_z - 6.0),
    ]
    gussets: list[cq.Solid] = []
    for sx in (-1.0, 1.0):
        x_off = -MOTOR_BRACKET_W / 2.0 if sx < 0 else MOTOR_BRACKET_W / 2.0 - 4.5
        g = (
            cq.Workplane("YZ")
            .workplane(offset=x_off)
            .moveTo(*gusset_pts[0])
            .lineTo(*gusset_pts[1])
            .lineTo(*gusset_pts[2])
            .close()
            .extrude(4.5)
        )
        gussets.extend(g.solids().vals())

    # Rear 37 mm motor/gearbox support cradle ring at Y = -30 mm
    cradle_y0 = MOTOR_CRADLE_Y_CENTER - MOTOR_CRADLE_LEN / 2.0
    cradle_outer_r = MOTOR_DIA / 2.0 + 4.2
    cradle_ring = cq.Solid.makeCylinder(
        cradle_outer_r,
        MOTOR_CRADLE_LEN,
        cq.Vector(0.0, cradle_y0, MOTOR_AXIS_Z),
        cq.Vector(0, 1, 0),
    )
    cradle_pedestal = cq.Solid.makeBox(
        28.0,
        MOTOR_CRADLE_LEN,
        MOTOR_AXIS_Z - deck_z_top + 2.0,
        cq.Vector(-14.0, cradle_y0, deck_z_top - 1.0),
    )
    clamp_ears = cq.Solid.makeBox(
        14.0,
        MOTOR_CRADLE_LEN,
        10.0,
        cq.Vector(-7.0, cradle_y0, MOTOR_AXIS_Z + cradle_outer_r - 2.0),
    )

    mount = cq.Workplane("XY").newObject(
        [
            top_deck,
            front_rail_wall,
            inner_rail_lip,
            t_slot_key,
            faceplate_rect,
            *gussets,
            cradle_ring,
            cradle_pedestal,
            clamp_ears,
        ]
    ).combine()

    # Cutters: pilot bore, 6x M3 31 mm BCD, rear cradle bore + pinch slot, 2020 M4 bolts
    cutters: list[cq.Solid] = []
    # Central pilot/shaft clearance bore
    cutters.append(
        cq.Solid.makeCylinder(
            MOTOR_PILOT_BORE_DIA / 2.0,
            MOTOR_PLATE_THICKNESS + 4.0,
            cq.Vector(0.0, -2.0, MOTOR_AXIS_Z),
            cq.Vector(0, 1, 0),
        )
    )
    # 6x M3 holes on 31.0 mm BCD
    bcd_r = MOTOR_BCD_DIA / 2.0
    for idx in range(MOTOR_M3_COUNT):
        ang = math.radians(30.0 + idx * (360.0 / MOTOR_M3_COUNT))
        hx = bcd_r * math.cos(ang)
        hz = MOTOR_AXIS_Z + bcd_r * math.sin(ang)
        cutters.append(
            cq.Solid.makeCylinder(
                MOTOR_M3_HOLE_DIA / 2.0,
                MOTOR_PLATE_THICKNESS + 4.0,
                cq.Vector(hx, -2.0, hz),
                cq.Vector(0, 1, 0),
            )
        )

    # Rear cradle 37.3 mm bore + top pinch split + M3 clamp screw
    cutters.append(
        cq.Solid.makeCylinder(
            (MOTOR_DIA + 0.3) / 2.0,
            MOTOR_CRADLE_LEN + 4.0,
            cq.Vector(0.0, cradle_y0 - 2.0, MOTOR_AXIS_Z),
            cq.Vector(0, 1, 0),
        )
    )
    cutters.append(
        cq.Solid.makeBox(
            2.2,
            MOTOR_CRADLE_LEN + 4.0,
            16.0,
            cq.Vector(-1.1, cradle_y0 - 2.0, MOTOR_AXIS_Z + MOTOR_DIA / 2.0 - 1.0),
        )
    )
    cutters.append(
        cq.Solid.makeCylinder(
            MOTOR_M3_HOLE_DIA / 2.0,
            18.0,
            cq.Vector(-9.0, MOTOR_CRADLE_Y_CENTER, MOTOR_AXIS_Z + cradle_outer_r + 3.0),
            cq.Vector(1, 0, 0),
        )
    )

    # 2020 rail M4 clamping holes (2x top rail slot + 2x outer rail face)
    for mx in (-18.0, 18.0):
        cutters.append(
            cq.Solid.makeCylinder(
                M4_HOLE_DIA / 2.0,
                MOTOR_PLATE_THICKNESS + 6.0,
                cq.Vector(mx, -rail_box_w / 2.0, clamp_z_top - 3.0),
                cq.Vector(0, 0, 1),
            )
        )
        cutters.append(
            cq.Solid.makeCylinder(
                M4_HOLE_DIA / 2.0,
                MOTOR_PLATE_THICKNESS + 4.0,
                cq.Vector(mx, -2.0, clamp_z_top / 2.0),
                cq.Vector(0, 1, 0),
            )
        )

    return mount.cut(cq.Workplane("XY").newObject(cutters))


def build_battery_tray_lifepo4() -> cq.Workplane:
    """Build the low-CG centered LiFePO4 battery tray with strap slots and 2020 flanges."""
    outer_x = TRAY_IN_X + 2.0 * TRAY_WALL_T  # 191.0 mm
    outer_y = TRAY_IN_Y + 2.0 * TRAY_WALL_T  # 177.0 mm

    # Base floor + perimeter walls
    outer_box = _extrude_rounded_rect(
        0.0,
        TRAY_FLOOR_T + TRAY_WALL_H,
        outer_x,
        outer_y,
        8.0,
    )
    inner_pocket = _extrude_rounded_rect(
        TRAY_FLOOR_T,
        TRAY_FLOOR_T + TRAY_WALL_H + 2.0,
        TRAY_IN_X,
        TRAY_IN_Y,
        1.5,
    )
    tray = outer_box.cut(inner_pocket)

    # Cut wide side wall windows (leaving 40 mm corner L-restraints & center strap bridges)
    x_win_w = 55.0
    for sx in (-1.0, 1.0):
        # Windows along the X walls (+/-Y sides)
        for ox in (-42.0, 42.0):
            win = cq.Solid.makeBox(
                x_win_w,
                TRAY_WALL_T + 4.0,
                TRAY_WALL_H,
                cq.Vector(ox - x_win_w / 2.0, sx * (TRAY_IN_Y / 2.0 + TRAY_WALL_T / 2.0) - (TRAY_WALL_T + 4.0) / 2.0, TRAY_FLOOR_T + 8.0),
            )
            tray = tray.cut(cq.Workplane("XY").newObject([win]))

        # Windows along the Y walls (+/-X sides)
        for oy in (-38.0, 38.0):
            win = cq.Solid.makeBox(
                TRAY_WALL_T + 4.0,
                48.0,
                TRAY_WALL_H,
                cq.Vector(sx * (TRAY_IN_X / 2.0 + TRAY_WALL_T / 2.0) - (TRAY_WALL_T + 4.0) / 2.0, oy - 24.0, TRAY_FLOOR_T + 8.0),
            )
            tray = tray.cut(cq.Workplane("XY").newObject([win]))

    # Stepped 2020 extrusion mounting flanges on +/-Y sides so tray drops 12 mm below rail top
    flange_z0 = TRAY_FLOOR_T + TRAY_FLANGE_STEP_Z  # 16.5 mm
    flange_t = 5.0
    flange_ext_y = 20.0
    flanges: list[cq.Solid] = []
    m4_holes: list[cq.Solid] = []

    for sy in (-1.0, 1.0):
        y_edge = sy * (outer_y / 2.0)
        y_min = y_edge - 2.0 if sy > 0 else y_edge - flange_ext_y
        y_len = flange_ext_y + 2.0
        # Horizontal flange ear spanning X=[-90, +90]
        flanges.append(
            cq.Solid.makeBox(
                180.0,
                y_len,
                flange_t,
                cq.Vector(-90.0, y_min, flange_z0),
            )
        )
        # Vertical riser wall linking flange back down to tray bottom edge
        riser_y = y_edge - TRAY_WALL_T if sy > 0 else y_edge
        flanges.append(
            cq.Solid.makeBox(
                180.0,
                TRAY_WALL_T,
                flange_z0 + flange_t,
                cq.Vector(-90.0, riser_y, 0.0),
            )
        )
        # 3x M4 mounting holes on 80 mm pitch (20 mm grid compatible)
        hole_y = sy * (outer_y / 2.0 + flange_ext_y / 2.0)
        for hx in (-70.0, 0.0, 70.0):
            m4_holes.append(
                cq.Solid.makeCylinder(
                    M4_HOLE_DIA / 2.0,
                    flange_t + 4.0,
                    cq.Vector(hx, hole_y, flange_z0 - 2.0),
                    cq.Vector(0, 0, 1),
                )
            )

    tray = tray.union(cq.Workplane("XY").newObject(flanges))

    # Strap slots on all 4 sides + lightweight floor cooling/weight-relief slots
    slot_cutters: list[cq.Solid] = list(m4_holes)
    for sy in (-1.0, 1.0):
        # Transverse strap slots on +/-Y walls
        slot_cutters.append(
            cq.Solid.makeBox(
                STRAP_SLOT_W,
                TRAY_WALL_T + 8.0,
                STRAP_SLOT_H,
                cq.Vector(
                    -STRAP_SLOT_W / 2.0,
                    sy * (TRAY_IN_Y / 2.0 + TRAY_WALL_T / 2.0) - (TRAY_WALL_T + 8.0) / 2.0,
                    TRAY_FLOOR_T + 2.0,
                ),
            )
        )
    for sx in (-1.0, 1.0):
        # Longitudinal strap slots on +/-X walls
        slot_cutters.append(
            cq.Solid.makeBox(
                TRAY_WALL_T + 8.0,
                STRAP_SLOT_W,
                STRAP_SLOT_H,
                cq.Vector(
                    sx * (TRAY_IN_X / 2.0 + TRAY_WALL_T / 2.0) - (TRAY_WALL_T + 8.0) / 2.0,
                    -STRAP_SLOT_W / 2.0,
                    TRAY_FLOOR_T + 2.0,
                ),
            )
        )

    # 4 quadrant weight-reduction cutouts in the floor (leaving solid central cross ribs)
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            cut_w = 56.0
            cut_h = 50.0
            slot_cutters.append(
                cq.Solid.makeBox(
                    cut_w,
                    cut_h,
                    TRAY_FLOOR_T + 4.0,
                    cq.Vector(sx * 45.0 - cut_w / 2.0, sy * 42.0 - cut_h / 2.0, -2.0),
                )
            )

    return tray.cut(cq.Workplane("XY").newObject(slot_cutters))


def build_electronics_plate() -> cq.Workplane:
    """Build the 2020-mounted electronics plate with standoffs for all 4 boards."""
    plate = _extrude_rounded_rect(
        0.0,
        PLATE_THICKNESS,
        PLATE_W,
        PLATE_H,
        PLATE_CORNER_R,
    )

    bosses: list[cq.Solid] = []
    holes: list[cq.Solid] = []

    # 1. SmartElex BNO085 IMU centered strictly at (0, 0) (rover CoM)
    b, h = _add_standoff_group(
        IMU_CX, IMU_CY, IMU_HOLE_PX, IMU_HOLE_PY,
        PLATE_THICKNESS, IMU_STANDOFF_H, IMU_STANDOFF_OD, IMU_HOLE_DIA,
    )
    bosses.extend(b)
    holes.extend(h)

    # Raised +X forward orientation arrow ahead of the centered IMU
    arrow = (
        cq.Workplane("XY")
        .workplane(offset=PLATE_THICKNESS - 0.5)
        .moveTo(18.0, -3.0)
        .lineTo(24.0, 0.0)
        .lineTo(18.0, 3.0)
        .close()
        .extrude(1.7)
    )
    bosses.extend(arrow.solids().vals())

    # 2. Raspberry Pi 5 (8GB)
    b, h = _add_standoff_group(
        RPI_CX, RPI_CY, RPI_HOLE_PX, RPI_HOLE_PY,
        PLATE_THICKNESS, RPI_STANDOFF_H, RPI_STANDOFF_OD, RPI_HOLE_DIA,
    )
    bosses.extend(b)
    holes.extend(h)

    # 3. Two Cytron MDD10A motor drivers
    for mx, my in MDD_CENTERS:
        b, h = _add_standoff_group(
            mx, my, MDD_HOLE_PX, MDD_HOLE_PY,
            PLATE_THICKNESS, MDD_STANDOFF_H, MDD_STANDOFF_OD, MDD_HOLE_DIA,
        )
        bosses.extend(b)
        holes.extend(h)

    # 3b. PCA9685 16-Channel Servo Driver standoffs (M2.5)
    b, h = _add_standoff_group(
        PCA_CX, PCA_CY, PCA_HOLE_PX, PCA_HOLE_PY,
        PLATE_THICKNESS, IMU_STANDOFF_H, IMU_STANDOFF_OD, IMU_HOLE_DIA,
    )
    bosses.extend(b)
    holes.extend(h)

    # 3c. MAX485 TTL-to-RS485 Transceiver standoffs (M2.5)
    b, h = _add_standoff_group(
        MAX485_CX, MAX485_CY, MAX485_HOLE_PX, MAX485_HOLE_PY,
        PLATE_THICKNESS, IMU_STANDOFF_H, IMU_STANDOFF_OD, IMU_HOLE_DIA,
    )
    bosses.extend(b)
    holes.extend(h)

    # 4. ESP32-S3 DevKitC-1 elevated cradle posts (8 mm height for underside pin headers)
    post_size = 5.0
    wall_t = 2.0
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            cx = ESP_CX + sx * (ESP_PCB_L / 2.0 - post_size / 2.0)
            cy = ESP_CY + sy * (ESP_PCB_W / 2.0 - post_size / 2.0)
            # Support pad under PCB corner
            bosses.append(
                cq.Solid.makeBox(
                    post_size,
                    post_size,
                    ESP_STANDOFF_H + 1.0,
                    cq.Vector(cx - post_size / 2.0, cy - post_size / 2.0, PLATE_THICKNESS - 1.0),
                )
            )
            # Outer L-corner retention lip along X and Y edges
            lip_x = ESP_CX + sx * (ESP_PCB_L / 2.0 + wall_t / 2.0)
            bosses.append(
                cq.Solid.makeBox(
                    wall_t,
                    post_size + wall_t,
                    ESP_STANDOFF_H + 3.0,
                    cq.Vector(
                        lip_x - wall_t / 2.0,
                        cy - (post_size + wall_t) / 2.0 if sy < 0 else cy - post_size / 2.0,
                        PLATE_THICKNESS - 1.0,
                    ),
                )
            )
            lip_y = ESP_CY + sy * (ESP_PCB_W / 2.0 + wall_t / 2.0)
            bosses.append(
                cq.Solid.makeBox(
                    post_size + wall_t,
                    wall_t,
                    ESP_STANDOFF_H + 3.0,
                    cq.Vector(
                        cx - (post_size + wall_t) / 2.0 if sx < 0 else cx - post_size / 2.0,
                        lip_y - wall_t / 2.0,
                        PLATE_THICKNESS - 1.0,
                    ),
                )
            )

    # Perimeter M4 mounting holes on 20 mm grid for 2020 extrusion frame
    m4_coords = [
        (-100.0, -80.0), (-100.0, 0.0), (-100.0, 80.0),
        (100.0, -80.0), (100.0, 0.0), (100.0, 80.0),
        (0.0, -90.0), (0.0, 90.0),
    ]
    for mx, my in m4_coords:
        holes.append(
            cq.Solid.makeCylinder(
                M4_HOLE_DIA / 2.0,
                PLATE_THICKNESS + 4.0,
                cq.Vector(mx, my, -2.0),
                cq.Vector(0, 0, 1),
            )
        )

    # Cable routing, power-rail retention (30A Fuse / 5V Buck / 6V UBEC / TMC2209) & vent slots
    cable_slots = [
        (0.0, -54.0, 10.0, 40.0),    # Between left and right MDD10A drivers
        (-46.0, 56.0, 40.0, 26.0),   # Ventilation cutout under Raspberry Pi 5
        (52.0, 25.0, 36.0, 8.0),     # Cable slot between ESP32-S3 and PCA9685
        (-46.0, 15.0, 36.0, 8.0),    # Cable slot between RPi 5 and MAX485 bay
        (52.0, 76.0, 8.0, 4.0),      # Zip-tie retention slot beside ESP32-S3
        (52.0, 36.0, 8.0, 4.0),      # Power rail retention slot (5V Buck / 6V UBEC)
        (-86.0, -6.0, 8.0, 4.0),     # 30A fuse block / XT60 tie slot
        (-86.0, 14.0, 8.0, 4.0),     # TMC2209 carrier zip-tie retention slot
    ]
    for sx, sy, sw, sh in cable_slots:
        slot_wp = (
            cq.Workplane("XY")
            .workplane(offset=-2.0)
            .center(sx, sy)
            .slot2D(max(sw, sh), min(sw, sh), angle=0.0 if sw >= sh else 90.0)
            .extrude(PLATE_THICKNESS + 4.0)
        )
        holes.extend(slot_wp.solids().vals())

    plate = plate.union(cq.Workplane("XY").newObject(bosses))
    return plate.cut(cq.Workplane("XY").newObject(holes))


# ---------------------------------------------------------------------------
# Export & CLI
# ---------------------------------------------------------------------------


def export_all(output_dir: Path) -> tuple[Path, Path, Path]:
    """Generate, validate, and export all three chassis mount STL files."""
    output_dir.mkdir(parents=True, exist_ok=True)

    motor_path = output_dir / "motor_mount_og555.stl"
    tray_path = output_dir / "battery_tray_lifepo4.stl"
    plate_path = output_dir / "electronics_plate.stl"

    builders = [
        ("motor_mount_og555", build_motor_mount_og555, motor_path),
        ("battery_tray_lifepo4", build_battery_tray_lifepo4, tray_path),
        ("electronics_plate", build_electronics_plate, plate_path),
    ]

    for name, builder, path in builders:
        part = builder()
        _validate_part(part, name)
        cq.exporters.export(part, str(path), tolerance=0.05, angularTolerance=0.1)
        print(f"Exported: {path.resolve()} ({path.stat().st_size} bytes)")

    return motor_path, tray_path, plate_path


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Generate Agrover 2020 chassis mount STL files."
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
