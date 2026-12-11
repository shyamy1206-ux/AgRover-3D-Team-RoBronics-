"""Parametric CadQuery generator for the Agrover 3-DOF robotic inspection arm.

Generates and exports three 3D-printable STL files (in millimeters) designed
around three DS3225 digital servos (40 x 20 x 40.5 mm body, 25T spline horn):
  - arm_base_mount.stl: Base turntable bracket with M4 mounting holes for a
    2020 aluminum extrusion frame and a pocket for the base yaw DS3225 servo.
  - arm_upper_link.stl: 130 mm center-to-center lightweight structural arm
    link connecting the shoulder DS3225 servo horn to the elbow DS3225 servo
    housing, with internal cable-routing channels.
  - arm_forearm_end_effector.stl: 120 mm forearm link ending in a dual sensor
    head holding a cylindrical RS485 soil moisture probe (8 mm diameter collar,
    pointing downward) and an angled mounting plate (25 mm x 24 mm, 20 deg
    downward tilt) for a Raspberry Pi Camera Module 3.
"""

from __future__ import annotations

import argparse
import math
from pathlib import Path

import cadquery as cq

# ---------------------------------------------------------------------------
# Parametric Dimensions (all units in millimeters)
# ---------------------------------------------------------------------------

# DS3225 digital servo dimensions (40 x 20 x 40.5 mm nominal body)
SERVO_BODY_L = 40.0
SERVO_BODY_W = 20.0
SERVO_BODY_H = 40.5
SERVO_CLEARANCE = 0.3  # Per-side PETG print fit clearance
SERVO_POCKET_L = SERVO_BODY_L + 2.0 * SERVO_CLEARANCE  # 40.6 mm
SERVO_POCKET_W = SERVO_BODY_W + 2.0 * SERVO_CLEARANCE  # 20.6 mm
SERVO_LOWER_H = 28.0  # Height from servo bottom to mounting flange underside
SERVO_SPLINE_OFFSET_FROM_END = 10.0  # Spline center 10 mm from spline-end face
SERVO_MOUNT_PITCH_L = 49.0  # Longitudinal hole spacing across servo body
SERVO_MOUNT_PITCH_W = 10.0  # Transverse hole spacing
SERVO_MOUNT_HOLE_DIA = 3.1  # M3 pilot / self-tapping hole in PETG lugs
SERVO_MOUNT_HOLE_DEPTH = 12.0

# 25T round CNC servo horn interface (20 mm OD disc, 4x M3 on 14 mm PCD)
HORN_RECESS_DIA = 20.5
HORN_RECESS_DEPTH = 2.5
HORN_CENTER_BORE_DIA = 8.5  # Center M3 spline-screw tool access
HORN_BOLT_PCD = 14.0
HORN_BOLT_HOLE_DIA = 3.4  # M3 clearance

# Part 1: Base turntable mount (2020 aluminum extrusion frame)
BASE_PLATE_L = 90.0
BASE_PLATE_W = 56.0
BASE_PLATE_THICKNESS = 6.0
BASE_PLATE_CORNER_R = 6.0
BASE_M4_HOLE_DIA = 4.5  # M4 clearance for 2020 T-nuts
BASE_M4_CBORE_DIA = 8.5
BASE_M4_CBORE_DEPTH = 1.5
BASE_HOUSING_L = 58.0
BASE_HOUSING_W = 29.0
BASE_TURNTABLE_DIA = 46.0
BASE_BOTTOM_WIRE_GAP = 0.5  # Extra depth below servo bottom

# Part 2: Upper link (130 mm center-to-center shoulder horn -> elbow housing)
UPPER_LINK_CTC = 130.0
UPPER_SHOULDER_HUB_DIA = 30.0
UPPER_SHOULDER_HUB_H = 10.0
UPPER_BEAM_W = 32.0
UPPER_BEAM_H = 24.0
UPPER_SPAR_W = 9.0
UPPER_CABLE_CH_W = 5.5
UPPER_CABLE_CH_H = 11.0
UPPER_ELBOW_HOUSING_L = 56.0
UPPER_ELBOW_HOUSING_W = 29.0
UPPER_ELBOW_FLOOR = 4.0
UPPER_ELBOW_HOUSING_H = UPPER_ELBOW_FLOOR + SERVO_LOWER_H  # 32.0 mm

# Part 3: Forearm & dual sensor head (120 mm center-to-center)
FOREARM_CTC = 120.0
FOREARM_ELBOW_HUB_DIA = 28.0
FOREARM_HUB_H = 10.0
FOREARM_BEAM_W = 26.0
FOREARM_BEAM_H = 14.0
FOREARM_SPAR_W = 7.5
FOREARM_CABLE_CH_W = 4.5
FOREARM_CABLE_CH_H = 7.5

# RS485 soil moisture probe collar (8 mm diameter, pointing downward -Y)
PROBE_COLLAR_ID = 8.2  # 8.0 mm nominal + 0.2 mm PETG clearance
PROBE_COLLAR_OD = 16.0
PROBE_COLLAR_LEN = 22.0
PROBE_PINCH_SLOT_W = 1.6
PROBE_CLAMP_M3_DIA = 3.2

# Raspberry Pi Camera Module 3 angled plate (25 mm x 24 mm, 20 deg downward tilt)
CAM_PLATE_W = 25.0  # Along Z (lateral axis of rover)
CAM_PLATE_H = 24.0  # Tilted in XY plane
CAM_PLATE_THICKNESS = 4.0
CAM_TILT_DEG = 20.0  # Downward tilt below forward +X axis
CAM_M2_HOLE_DIA = 2.3  # M2 clearance
CAM_M2_PITCH_W = 21.0
CAM_M2_PITCH_H = 12.5
CAM_M2_TOP_OFFSET = 2.0  # From top edge of 24 mm PCB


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


def _make_25t_horn_cutters(
    center_x: float,
    center_y: float,
    z_face: float,
    hub_thickness: float,
    recess_from_bottom: bool = True,
) -> cq.Workplane:
    """Build boolean cutters for a 25T round servo horn interface."""
    z_recess_0 = z_face - 1.0 if recess_from_bottom else z_face + hub_thickness - HORN_RECESS_DEPTH
    recess_h = HORN_RECESS_DEPTH + 1.0
    cutters: list[cq.Solid] = [
        cq.Solid.makeCylinder(
            HORN_RECESS_DIA / 2.0,
            recess_h,
            cq.Vector(center_x, center_y, z_recess_0),
            cq.Vector(0, 0, 1),
        ),
        cq.Solid.makeCylinder(
            HORN_CENTER_BORE_DIA / 2.0,
            hub_thickness + 4.0,
            cq.Vector(center_x, center_y, z_face - 2.0),
            cq.Vector(0, 0, 1),
        ),
    ]

    bolt_r = HORN_BOLT_PCD / 2.0
    for idx in range(4):
        ang = math.radians(45.0 + idx * 90.0)
        bx = center_x + bolt_r * math.cos(ang)
        by = center_y + bolt_r * math.sin(ang)
        cutters.append(
            cq.Solid.makeCylinder(
                HORN_BOLT_HOLE_DIA / 2.0,
                hub_thickness + 4.0,
                cq.Vector(bx, by, z_face - 2.0),
                cq.Vector(0, 0, 1),
            )
        )

    return cq.Workplane("XY").newObject(cutters)


def _make_servo_pocket_cutters(
    spline_x: float,
    spline_y: float,
    z_top: float,
    pocket_depth: float,
    wire_exit_side: str = "-X",
) -> cq.Workplane:
    """Build DS3225 pocket, 4x M3 mounting pilot holes, and cable exit slot.

    The servo's 40 mm body is oriented along X with the spline end toward +X,
    so the pocket center is at X = spline_x - 10.0 mm.
    """
    body_cx = spline_x - (SERVO_BODY_L / 2.0 - SERVO_SPLINE_OFFSET_FROM_END)
    z_bot = z_top - pocket_depth

    pocket = cq.Solid.makeBox(
        SERVO_POCKET_L,
        SERVO_POCKET_W,
        pocket_depth + 2.0,
        cq.Vector(body_cx - SERVO_POCKET_L / 2.0, spline_y - SERVO_POCKET_W / 2.0, z_bot),
    )
    cutters: list[cq.Solid] = [pocket]

    # 4x M3 mounting holes on servo mounting flanges
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            hx = body_cx + sx * (SERVO_MOUNT_PITCH_L / 2.0)
            hy = spline_y + sy * (SERVO_MOUNT_PITCH_W / 2.0)
            cutters.append(
                cq.Solid.makeCylinder(
                    SERVO_MOUNT_HOLE_DIA / 2.0,
                    SERVO_MOUNT_HOLE_DEPTH + 1.0,
                    cq.Vector(hx, hy, z_top - SERVO_MOUNT_HOLE_DEPTH),
                    cq.Vector(0, 0, 1),
                )
            )

    # Wire exit slot near the bottom of the non-spline end of the servo
    # Spans Y=[-12, +12] so wires enter either lateral cable-routing channel easily
    if wire_exit_side == "-X":
        wire_slot = cq.Solid.makeBox(
            14.0,
            24.0,
            10.0,
            cq.Vector(body_cx - SERVO_POCKET_L / 2.0 - 12.0, spline_y - 12.0, z_bot),
        )
        cutters.append(wire_slot)

    return cq.Workplane("XY").newObject(cutters)


def _make_truss_beam_and_channels(
    x_start: float,
    x_end: float,
    beam_w: float,
    beam_h: float,
    spar_w: float,
    ch_w: float,
    ch_h: float,
    truss_bays: int,
) -> tuple[cq.Workplane, cq.Workplane]:
    """Create a dual-spar structural truss beam and its internal cable channels."""
    beam = _extrude_rounded_rect(
        0.0,
        beam_h,
        x_end - x_start,
        beam_w,
        4.0,
        center_x=(x_start + x_end) / 2.0,
        center_y=0.0,
    )

    # Cut triangular Warren truss lightening windows through the central web
    web_half_y = beam_w / 2.0 - spar_w
    bay_len = (x_end - x_start - 10.0) / truss_bays
    bay_x0 = x_start + 5.0
    truss_cuts: list[cq.Workplane] = []
    rib_thickness = 3.8

    for idx in range(truss_bays):
        bx0 = bay_x0 + idx * bay_len
        bx1 = bx0 + bay_len - rib_thickness
        if idx % 2 == 0:
            p1 = (bx0, -web_half_y)
            p2 = (bx1, -web_half_y)
            p3 = ((bx0 + bx1) / 2.0, web_half_y)
        else:
            p1 = (bx0, web_half_y)
            p2 = (bx1, web_half_y)
            p3 = ((bx0 + bx1) / 2.0, -web_half_y)

        tri = (
            cq.Workplane("XY")
            .workplane(offset=-1.0)
            .moveTo(*p1)
            .lineTo(*p2)
            .lineTo(*p3)
            .close()
            .extrude(beam_h + 2.0)
        )
        truss_cuts.append(tri)

    for cut_wp in truss_cuts:
        beam = beam.cut(cut_wp)

    # Dual internal cable-routing channels running inside the two outer spars
    ch_y_offset = beam_w / 2.0 - spar_w / 2.0
    ch_z_center = beam_h / 2.0
    ch_len = (x_end - x_start) + 12.0  # Break cleanly into end cavities/ports

    channels: list[cq.Solid] = []
    for sy in (-1.0, 1.0):
        yc = sy * ch_y_offset
        # Chamfered-top rectangular channel profile for support-free printing
        ch_wp = (
            cq.Workplane("YZ")
            .workplane(offset=x_start - 6.0)
            .moveTo(yc - ch_w / 2.0, ch_z_center - ch_h / 2.0)
            .lineTo(yc + ch_w / 2.0, ch_z_center - ch_h / 2.0)
            .lineTo(yc + ch_w / 2.0, ch_z_center + ch_h / 2.0 - 1.5)
            .lineTo(yc + ch_w / 2.0 - 1.5, ch_z_center + ch_h / 2.0)
            .lineTo(yc - ch_w / 2.0 + 1.5, ch_z_center + ch_h / 2.0)
            .lineTo(yc - ch_w / 2.0, ch_z_center + ch_h / 2.0 - 1.5)
            .close()
            .extrude(ch_len)
        )
        channels.extend(ch_wp.solids().vals())

    return beam, cq.Workplane("XY").newObject(channels)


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


def build_base_mount() -> cq.Workplane:
    """Build the base turntable bracket for 2020 extrusion and base yaw DS3225 servo."""
    # Center the turntable yaw spline at (0, 0); servo body centered at X = -10.0 mm
    servo_body_cx = -(SERVO_BODY_L / 2.0 - SERVO_SPLINE_OFFSET_FROM_END)  # -10.0 mm
    housing_z_top = BASE_PLATE_THICKNESS + BASE_BOTTOM_WIRE_GAP + SERVO_LOWER_H  # 34.5 mm

    base_plate = _extrude_rounded_rect(
        0.0,
        BASE_PLATE_THICKNESS,
        BASE_PLATE_L,
        BASE_PLATE_W,
        BASE_PLATE_CORNER_R,
        center_x=servo_body_cx,
        center_y=0.0,
    )

    servo_housing = _extrude_rounded_rect(
        BASE_PLATE_THICKNESS - 1.0,
        housing_z_top,
        BASE_HOUSING_L,
        BASE_HOUSING_W,
        4.0,
        center_x=servo_body_cx,
        center_y=0.0,
    )

    # Circular turntable collar centered on the yaw spline axis (0, 0)
    turntable_collar = cq.Workplane("XY").newObject(
        [
            cq.Solid.makeCylinder(
                BASE_TURNTABLE_DIA / 2.0,
                housing_z_top - (BASE_PLATE_THICKNESS - 1.0),
                cq.Vector(0.0, 0.0, BASE_PLATE_THICKNESS - 1.0),
                cq.Vector(0, 0, 1),
            )
        ]
    )

    # Side buttress ribs stiffening the housing to the 2020 mounting plate
    rib_x = servo_body_cx
    rib_shape = (
        cq.Workplane("YZ")
        .workplane(offset=rib_x - 3.0)
        .moveTo(BASE_HOUSING_W / 2.0 - 1.0, BASE_PLATE_THICKNESS)
        .lineTo(BASE_HOUSING_W / 2.0 + 10.0, BASE_PLATE_THICKNESS)
        .lineTo(BASE_HOUSING_W / 2.0 - 1.0, BASE_PLATE_THICKNESS + 16.0)
        .close()
        .extrude(6.0)
    )
    rib_neg = (
        cq.Workplane("YZ")
        .workplane(offset=rib_x - 3.0)
        .moveTo(-(BASE_HOUSING_W / 2.0 - 1.0), BASE_PLATE_THICKNESS)
        .lineTo(-(BASE_HOUSING_W / 2.0 + 10.0), BASE_PLATE_THICKNESS)
        .lineTo(-(BASE_HOUSING_W / 2.0 - 1.0), BASE_PLATE_THICKNESS + 16.0)
        .close()
        .extrude(6.0)
    )

    mount = (
        base_plate.union(servo_housing)
        .union(turntable_collar)
        .union(rib_shape)
        .union(rib_neg)
    )

    # Servo pocket + M3 flange holes + bottom cable exit tunnel
    servo_cutters = _make_servo_pocket_cutters(
        spline_x=0.0,
        spline_y=0.0,
        z_top=housing_z_top,
        pocket_depth=SERVO_LOWER_H + BASE_BOTTOM_WIRE_GAP,
        wire_exit_side="-X",
    )

    # M4 mounting holes on 20 mm grid for single or dual 2020 aluminum extrusions
    # 4x outer holes at (servo_body_cx +/- 20, +/- 20) + 2x centerline holes at (servo_body_cx +/- 36, 0)
    m4_coords = [
        (servo_body_cx - 20.0, -20.0),
        (servo_body_cx - 20.0, 20.0),
        (servo_body_cx + 20.0, -20.0),
        (servo_body_cx + 20.0, 20.0),
        (servo_body_cx - 36.0, 0.0),
        (servo_body_cx + 36.0, 0.0),
    ]
    m4_cutters: list[cq.Solid] = []
    for mx, my in m4_coords:
        m4_cutters.append(
            cq.Solid.makeCylinder(
                BASE_M4_HOLE_DIA / 2.0,
                BASE_PLATE_THICKNESS + 4.0,
                cq.Vector(mx, my, -2.0),
                cq.Vector(0, 0, 1),
            )
        )
        m4_cutters.append(
            cq.Solid.makeCylinder(
                BASE_M4_CBORE_DIA / 2.0,
                BASE_M4_CBORE_DEPTH + 1.0,
                cq.Vector(mx, my, BASE_PLATE_THICKNESS - BASE_M4_CBORE_DEPTH),
                cq.Vector(0, 0, 1),
            )
        )

    mount = mount.cut(servo_cutters).cut(cq.Workplane("XY").newObject(m4_cutters))
    return mount


def build_upper_link() -> cq.Workplane:
    """Build the 130 mm upper arm link (shoulder horn -> elbow servo housing)."""
    # Proximal shoulder horn hub centered at (0, 0)
    shoulder_hub = cq.Workplane("XY").newObject(
        [
            cq.Solid.makeCylinder(
                UPPER_SHOULDER_HUB_DIA / 2.0,
                UPPER_SHOULDER_HUB_H,
                cq.Vector(0.0, 0.0, 0.0),
                cq.Vector(0, 0, 1),
            )
        ]
    )

    # Tapered collar transitioning from 10 mm hub into 24 mm beam
    shoulder_collar = _extrude_rounded_rect(
        0.0,
        UPPER_BEAM_H,
        14.0,
        UPPER_BEAM_W,
        4.0,
        center_x=17.0,
        center_y=0.0,
    )

    # Lightweight structural truss beam + dual internal cable channels
    beam, channels = _make_truss_beam_and_channels(
        x_start=16.0,
        x_end=102.0,
        beam_w=UPPER_BEAM_W,
        beam_h=UPPER_BEAM_H,
        spar_w=UPPER_SPAR_W,
        ch_w=UPPER_CABLE_CH_W,
        ch_h=UPPER_CABLE_CH_H,
        truss_bays=5,
    )

    # Cable entry ports on top of shoulder collar leading into the two internal channels
    ch_y_offset = UPPER_BEAM_W / 2.0 - UPPER_SPAR_W / 2.0
    entry_ports: list[cq.Solid] = []
    for sy in (-1.0, 1.0):
        entry_ports.append(
            cq.Solid.makeBox(
                10.0,
                UPPER_CABLE_CH_W,
                UPPER_BEAM_H,
                cq.Vector(
                    11.0,
                    sy * ch_y_offset - UPPER_CABLE_CH_W / 2.0,
                    UPPER_BEAM_H / 2.0 - UPPER_CABLE_CH_H / 2.0,
                ),
            )
        )

    # Distal elbow DS3225 servo housing with spline centered at X = 130.0 mm
    elbow_body_cx = UPPER_LINK_CTC - (SERVO_BODY_L / 2.0 - SERVO_SPLINE_OFFSET_FROM_END)  # 120.0 mm
    elbow_housing = _extrude_rounded_rect(
        0.0,
        UPPER_ELBOW_HOUSING_H,
        UPPER_ELBOW_HOUSING_L,
        UPPER_ELBOW_HOUSING_W,
        4.0,
        center_x=elbow_body_cx,
        center_y=0.0,
    )

    link = shoulder_hub.union(shoulder_collar).union(beam).union(elbow_housing)

    horn_cutters = _make_25t_horn_cutters(
        center_x=0.0,
        center_y=0.0,
        z_face=0.0,
        hub_thickness=UPPER_SHOULDER_HUB_H,
        recess_from_bottom=True,
    )
    elbow_cutters = _make_servo_pocket_cutters(
        spline_x=UPPER_LINK_CTC,
        spline_y=0.0,
        z_top=UPPER_ELBOW_HOUSING_H,
        pocket_depth=SERVO_LOWER_H,
        wire_exit_side="-X",
    )

    all_cuts = (
        horn_cutters.union(elbow_cutters)
        .union(channels)
        .union(cq.Workplane("XY").newObject(entry_ports))
    )
    return link.cut(all_cuts)


def build_forearm_end_effector() -> cq.Workplane:
    """Build the 120 mm forearm link ending in the RS485 probe collar and Pi Camera 3 mount."""
    # Proximal elbow horn hub at (0, 0)
    elbow_hub = cq.Workplane("XY").newObject(
        [
            cq.Solid.makeCylinder(
                FOREARM_ELBOW_HUB_DIA / 2.0,
                FOREARM_HUB_H,
                cq.Vector(0.0, 0.0, 0.0),
                cq.Vector(0, 0, 1),
            )
        ]
    )

    proximal_collar = _extrude_rounded_rect(
        0.0,
        FOREARM_BEAM_H,
        14.0,
        FOREARM_BEAM_W,
        4.0,
        center_x=15.0,
        center_y=0.0,
    )

    beam, channels = _make_truss_beam_and_channels(
        x_start=14.0,
        x_end=112.0,
        beam_w=FOREARM_BEAM_W,
        beam_h=FOREARM_BEAM_H,
        spar_w=FOREARM_SPAR_W,
        ch_w=FOREARM_CABLE_CH_W,
        ch_h=FOREARM_CABLE_CH_H,
        truss_bays=6,
    )

    ch_y_offset = FOREARM_BEAM_W / 2.0 - FOREARM_SPAR_W / 2.0
    cable_ports: list[cq.Solid] = []
    for sy in (-1.0, 1.0):
        # Proximal entry and distal sensor head exit ports
        for px in (9.0, 108.0):
            cable_ports.append(
                cq.Solid.makeBox(
                    10.0,
                    FOREARM_CABLE_CH_W,
                    FOREARM_BEAM_H,
                    cq.Vector(
                        px,
                        sy * ch_y_offset - FOREARM_CABLE_CH_W / 2.0,
                        FOREARM_BEAM_H / 2.0 - FOREARM_CABLE_CH_H / 2.0,
                    ),
                )
            )

    # Dual sensor head hub ending cleanly at X = 120.0 mm
    head_hub = _extrude_rounded_rect(
        0.0,
        FOREARM_BEAM_H,
        16.0,
        FOREARM_BEAM_W,
        4.0,
        center_x=FOREARM_CTC - 6.0,
        center_y=0.0,
    )

    # 1. RS485 soil moisture probe collar (8 mm bore pointing downward -Y)
    # Centered at X = 116 mm with open top clearance so probe body/cable never fouls
    probe_cx = FOREARM_CTC - 4.0  # 116.0 mm
    probe_z_center = PROBE_COLLAR_OD / 2.0  # 8.0 mm (Z from 0 to 16 mm)
    probe_y_top = 4.0
    probe_y_bot = probe_y_top - PROBE_COLLAR_LEN  # -18.0 mm

    probe_sleeve = cq.Workplane("XY").newObject(
        [
            cq.Solid.makeCylinder(
                PROBE_COLLAR_OD / 2.0,
                PROBE_COLLAR_LEN,
                cq.Vector(probe_cx, probe_y_bot, probe_z_center),
                cq.Vector(0, 1, 0),
            )
        ]
    )
    # Clamp ear projecting below head_hub on -X side for accessible M3 pinch screw
    clamp_ear = cq.Workplane("XY").newObject(
        [
            cq.Solid.makeBox(
                9.0,
                10.0,
                10.0,
                cq.Vector(
                    probe_cx - PROBE_COLLAR_OD / 2.0 - 5.0,
                    probe_y_bot + 1.0,
                    probe_z_center - 5.0,
                ),
            )
        ]
    )
    probe_collar = probe_sleeve.union(clamp_ear)

    # Full-height vertical bore + top clearance chimney so probe passes freely
    probe_bore = cq.Solid.makeCylinder(
        PROBE_COLLAR_ID / 2.0,
        60.0,
        cq.Vector(probe_cx, probe_y_bot - 4.0, probe_z_center),
        cq.Vector(0, 1, 0),
    )
    pinch_slot = cq.Solid.makeBox(
        15.0,
        14.0,
        PROBE_PINCH_SLOT_W,
        cq.Vector(
            probe_cx - 15.0,
            probe_y_bot - 2.0,
            probe_z_center - PROBE_PINCH_SLOT_W / 2.0,
        ),
    )
    clamp_screw_hole = cq.Solid.makeCylinder(
        PROBE_CLAMP_M3_DIA / 2.0,
        14.0,
        cq.Vector(
            probe_cx - PROBE_COLLAR_OD / 2.0 - 1.5,
            probe_y_bot + 6.0,
            probe_z_center - 7.0,
        ),
        cq.Vector(0, 0, 1),
    )

    # 2. Raspberry Pi Camera Module 3 mounting plate (25 mm x 24 mm, 20 deg downward tilt)
    # Positioned ahead of the probe collar (X = 136 mm) so probe never enters FOV.
    tilt_rad = math.radians(CAM_TILT_DEG)
    cam_nx, cam_ny = math.cos(tilt_rad), -math.sin(tilt_rad)  # Front outward normal
    cam_ux, cam_uy = math.sin(tilt_rad), math.cos(tilt_rad)  # Upward along 24 mm height

    cam_cx = FOREARM_CTC + 16.0  # 136.0 mm
    cam_cy = 10.0
    half_h = CAM_PLATE_H / 2.0

    # Corner points of the tilted 24 mm x 4 mm cross-section in XY
    p_bl = (
        cam_cx - half_h * cam_ux - CAM_PLATE_THICKNESS * cam_nx,
        cam_cy - half_h * cam_uy - CAM_PLATE_THICKNESS * cam_ny,
    )
    p_br = (
        cam_cx - half_h * cam_ux,
        cam_cy - half_h * cam_uy,
    )
    p_tr = (
        cam_cx + half_h * cam_ux,
        cam_cy + half_h * cam_uy,
    )
    p_tl = (
        cam_cx + half_h * cam_ux - CAM_PLATE_THICKNESS * cam_nx,
        cam_cy + half_h * cam_uy - CAM_PLATE_THICKNESS * cam_ny,
    )

    cam_plate = (
        cq.Workplane("XY")
        .moveTo(*p_bl)
        .lineTo(*p_br)
        .lineTo(*p_tr)
        .lineTo(*p_tl)
        .close()
        .extrude(CAM_PLATE_W)
    )

    # Support web connecting the tilted camera plate back to head_hub, clear of probe bore
    cam_arm = (
        cq.Workplane("XY")
        .moveTo(FOREARM_CTC + 1.0, -6.0)
        .lineTo(p_bl[0] + 1.5, p_bl[1])
        .lineTo(p_tl[0] + 1.5, p_tl[1])
        .lineTo(FOREARM_CTC + 1.0, 12.0)
        .close()
        .extrude(FOREARM_BEAM_H)
    )

    # 4x M2 mounting holes on Pi Camera Module 3 pattern (21.0 mm x 12.5 mm)
    # Extended deep behind the plate for full rear nut/screw clearance
    cam_cuts: list[cq.Solid] = []
    cam_z_center = CAM_PLATE_W / 2.0
    for sz in (-1.0, 1.0):
        hz = cam_z_center + sz * (CAM_M2_PITCH_W / 2.0)
        for sh in (half_h - CAM_M2_TOP_OFFSET, half_h - CAM_M2_TOP_OFFSET - CAM_M2_PITCH_H):
            hx = cam_cx + sh * cam_ux - 14.0 * cam_nx
            hy = cam_cy + sh * cam_uy - 14.0 * cam_ny
            cam_cuts.append(
                cq.Solid.makeCylinder(
                    CAM_M2_HOLE_DIA / 2.0,
                    18.0,
                    cq.Vector(hx, hy, hz),
                    cq.Vector(cam_nx, cam_ny, 0.0),
                )
            )

    # CSI ribbon pass-through slot near the bottom edge of the camera plate
    csi_sh = -half_h + 3.0
    csi_x = cam_cx + csi_sh * cam_ux - 12.0 * cam_nx
    csi_y = cam_cy + csi_sh * cam_uy - 12.0 * cam_ny
    csi_slot = (
        cq.Workplane("XY")
        .newObject(
            [
                cq.Solid.makeCylinder(
                    2.0,
                    16.0,
                    cq.Vector(csi_x, csi_y, cam_z_center - 6.0),
                    cq.Vector(cam_nx, cam_ny, 0.0),
                ),
                cq.Solid.makeCylinder(
                    2.0,
                    16.0,
                    cq.Vector(csi_x, csi_y, cam_z_center + 6.0),
                    cq.Vector(cam_nx, cam_ny, 0.0),
                ),
            ]
        )
    )

    forearm = (
        elbow_hub.union(proximal_collar)
        .union(beam)
        .union(head_hub)
        .union(probe_collar)
        .union(cam_plate)
        .union(cam_arm)
    )

    horn_cutters = _make_25t_horn_cutters(
        center_x=0.0,
        center_y=0.0,
        z_face=0.0,
        hub_thickness=FOREARM_HUB_H,
        recess_from_bottom=True,
    )

    all_cuts = (
        horn_cutters.union(channels)
        .union(cq.Workplane("XY").newObject(cable_ports))
        .union(cq.Workplane("XY").newObject([probe_bore, pinch_slot, clamp_screw_hole]))
        .union(cq.Workplane("XY").newObject(cam_cuts))
        .union(csi_slot)
    )
    return forearm.cut(all_cuts)


# ---------------------------------------------------------------------------
# Export & CLI
# ---------------------------------------------------------------------------


def export_all(output_dir: Path) -> tuple[Path, Path, Path]:
    """Generate, validate, and export all three robotic arm STL files."""
    output_dir.mkdir(parents=True, exist_ok=True)

    base_path = output_dir / "arm_base_mount.stl"
    upper_path = output_dir / "arm_upper_link.stl"
    forearm_path = output_dir / "arm_forearm_end_effector.stl"

    builders = [
        ("arm_base_mount", build_base_mount, base_path),
        ("arm_upper_link", build_upper_link, upper_path),
        ("arm_forearm_end_effector", build_forearm_end_effector, forearm_path),
    ]

    for name, builder, path in builders:
        part = builder()
        _validate_part(part, name)
        cq.exporters.export(part, str(path), tolerance=0.05, angularTolerance=0.1)
        print(f"Exported: {path.resolve()} ({path.stat().st_size} bytes)")

    return base_path, upper_path, forearm_path


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Generate Agrover 3-DOF inspection arm STL files."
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
