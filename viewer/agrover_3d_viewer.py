"""Standalone Windows 3D interactive viewer for the assembled Agrover rover model.

Loads all CAD .STL meshes (agrover_description/meshes/*.stl) using the exact
URDF kinematic transforms, renders the full rover with 2020 extrusion rails,
4WD wheels, sensors, LiFePO4 battery, electronics, seed hopper + metering wheel,
and 3-DOF inspection arm, and provides interactive sliders + mission animation.
"""

from __future__ import annotations

import math
import sys
from pathlib import Path
from typing import Dict, List, Optional, Tuple

# Ensure VTK OpenGL2 backend and interaction styles are registered when frozen
import vtkmodules.vtkInteractionStyle  # noqa: F401
import vtkmodules.vtkRenderingFreeType  # noqa: F401
import vtkmodules.vtkRenderingOpenGL2  # noqa: F401
from vtkmodules.vtkCommonDataModel import vtkCellArray, vtkPolyData
from vtkmodules.vtkCommonMath import vtkMatrix4x4
from vtkmodules.vtkCommonTransforms import vtkTransform
from vtkmodules.vtkFiltersCore import vtkPolyDataNormals
from vtkmodules.vtkFiltersSources import (
    vtkCubeSource,
    vtkCylinderSource,
    vtkLineSource,
)
from vtkmodules.vtkIOGeometry import vtkSTLReader
from vtkmodules.vtkInteractionStyle import vtkInteractorStyleTrackballCamera
from vtkmodules.vtkInteractionWidgets import (
    vtkSliderRepresentation2D,
    vtkSliderWidget,
)
from vtkmodules.vtkRenderingAnnotation import vtkAxesActor
from vtkmodules.vtkRenderingCore import (
    vtkActor,
    vtkPolyDataMapper,
    vtkProperty,
    vtkRenderer,
    vtkRenderWindow,
    vtkRenderWindowInteractor,
    vtkTextActor,
)


# ---------------------------------------------------------------------------
# Paths & Constants (meters, matching agrover_description/urdf/agrover.urdf.xacro)
# ---------------------------------------------------------------------------

CHASSIS_LEN = 0.450
CHASSIS_WID = 0.240
CHASSIS_HGT = 0.140
GROUND_CLEARANCE = 0.085
BASE_LINK_Z = GROUND_CLEARANCE + CHASSIS_HGT / 2.0  # 0.155 m

WHEEL_DIA = 0.135
WHEEL_RAD = WHEEL_DIA / 2.0  # 0.0675 m
WHEEL_WID = 0.055
TRACK_WIDTH = 0.360
WHEELBASE = 0.310
WHEEL_Z_REL = WHEEL_RAD - BASE_LINK_Z  # -0.0875 m

EXTRUSION = 0.020


def resource_mesh_dir() -> Path:
    """Resolve STL directory whether running from source or PyInstaller bundle."""
    if hasattr(sys, "_MEIPASS"):
        return Path(sys._MEIPASS) / "meshes"
    return Path(__file__).resolve().parent.parent / "agrover_description" / "meshes"


# ---------------------------------------------------------------------------
# Geometry & Transform Helpers
# ---------------------------------------------------------------------------


def _make_stl_actor(
    mesh_path: Path,
    color: Tuple[float, float, float],
    opacity: float = 1.0,
    scale: float = 0.001,
    local_xyz: Tuple[float, float, float] = (0.0, 0.0, 0.0),
    local_rpy_deg: Tuple[float, float, float] = (0.0, 0.0, 0.0),
    parent_transform: Optional[vtkTransform] = None,
) -> vtkActor:
    """Create a VTK actor from an STL file with local offset and optional parent transform."""
    reader = vtkSTLReader()
    reader.SetFileName(str(mesh_path))
    reader.Update()

    normals = vtkPolyDataNormals()
    normals.SetInputConnection(reader.GetOutputPort())
    normals.SplittingOff()
    normals.Update()

    mapper = vtkPolyDataMapper()
    mapper.SetInputConnection(normals.GetOutputPort())

    actor = vtkActor()
    actor.SetMapper(mapper)
    prop: vtkProperty = actor.GetProperty()
    prop.SetColor(*color)
    prop.SetOpacity(opacity)
    prop.SetSpecular(0.25)
    prop.SetSpecularPower(24.0)
    prop.SetDiffuse(0.85)
    prop.SetAmbient(0.15)

    tf = vtkTransform()
    tf.PostMultiply()
    tf.Scale(scale, scale, scale)
    tf.RotateX(local_rpy_deg[0])
    tf.RotateY(local_rpy_deg[1])
    tf.RotateZ(local_rpy_deg[2])
    tf.Translate(*local_xyz)
    if parent_transform is not None:
        tf.Concatenate(parent_transform)
    actor.SetUserTransform(tf)
    return actor


def _make_box_actor(
    size: Tuple[float, float, float],
    color: Tuple[float, float, float],
    opacity: float = 1.0,
    local_xyz: Tuple[float, float, float] = (0.0, 0.0, 0.0),
    local_rpy_deg: Tuple[float, float, float] = (0.0, 0.0, 0.0),
    parent_transform: Optional[vtkTransform] = None,
) -> vtkActor:
    """Create a box primitive VTK actor."""
    src = vtkCubeSource()
    src.SetXLength(size[0])
    src.SetYLength(size[1])
    src.SetZLength(size[2])
    src.Update()

    mapper = vtkPolyDataMapper()
    mapper.SetInputConnection(src.GetOutputPort())

    actor = vtkActor()
    actor.SetMapper(mapper)
    prop = actor.GetProperty()
    prop.SetColor(*color)
    prop.SetOpacity(opacity)
    prop.SetSpecular(0.2)
    prop.SetSpecularPower(16.0)

    tf = vtkTransform()
    tf.PostMultiply()
    tf.RotateX(local_rpy_deg[0])
    tf.RotateY(local_rpy_deg[1])
    tf.RotateZ(local_rpy_deg[2])
    tf.Translate(*local_xyz)
    if parent_transform is not None:
        tf.Concatenate(parent_transform)
    actor.SetUserTransform(tf)
    return actor


def _make_cyl_actor(
    radius: float,
    length: float,
    color: Tuple[float, float, float],
    resolution: int = 32,
    local_xyz: Tuple[float, float, float] = (0.0, 0.0, 0.0),
    local_rpy_deg: Tuple[float, float, float] = (0.0, 0.0, 0.0),
    parent_transform: Optional[vtkTransform] = None,
) -> vtkActor:
    """Create a cylinder primitive VTK actor (default VTK cylinder axis is Y)."""
    src = vtkCylinderSource()
    src.SetRadius(radius)
    src.SetHeight(length)
    src.SetResolution(resolution)
    src.Update()

    mapper = vtkPolyDataMapper()
    mapper.SetInputConnection(src.GetOutputPort())

    actor = vtkActor()
    actor.SetMapper(mapper)
    prop = actor.GetProperty()
    prop.SetColor(*color)
    prop.SetSpecular(0.25)
    prop.SetSpecularPower(20.0)

    tf = vtkTransform()
    tf.PostMultiply()
    tf.RotateX(local_rpy_deg[0])
    tf.RotateY(local_rpy_deg[1])
    tf.RotateZ(local_rpy_deg[2])
    tf.Translate(*local_xyz)
    if parent_transform is not None:
        tf.Concatenate(parent_transform)
    actor.SetUserTransform(tf)
    return actor


def _make_ground_grid(half_extent: float = 1.0, step: float = 0.1) -> vtkActor:
    """Create a ground plane line grid at Z = 0 (base_footprint)."""
    from vtkmodules.vtkCommonCore import vtkPoints

    points = vtkPoints()
    lines = vtkCellArray()
    n = int(round(half_extent / step))
    pid = 0
    for i in range(-n, n + 1):
        coord = i * step
        # Line parallel to X
        p0 = pid
        points.InsertNextPoint(-half_extent, coord, 0.0)
        pid += 1
        p1 = pid
        points.InsertNextPoint(half_extent, coord, 0.0)
        pid += 1
        lines.InsertNextCell(2, [p0, p1])

        # Line parallel to Y
        p2 = pid
        points.InsertNextPoint(coord, -half_extent, 0.0)
        pid += 1
        p3 = pid
        points.InsertNextPoint(coord, half_extent, 0.0)
        pid += 1
        lines.InsertNextCell(2, [p2, p3])

    poly = vtkPolyData()
    poly.SetPoints(points)
    poly.SetLines(lines)

    mapper = vtkPolyDataMapper()
    mapper.SetInputData(poly)

    actor = vtkActor()
    actor.SetMapper(mapper)
    actor.GetProperty().SetColor(0.28, 0.32, 0.38)
    actor.GetProperty().SetLineWidth(1.0)
    return actor


def _build_2020_frame(base_tf: vtkTransform) -> List[vtkActor]:
    """Build the 12 perimeter 2020 T-slot aluminum extrusion rails of the chassis."""
    alu = (0.76, 0.78, 0.82)
    actors: List[vtkActor] = []
    hx = CHASSIS_LEN / 2.0 - EXTRUSION / 2.0
    hy = CHASSIS_WID / 2.0 - EXTRUSION / 2.0
    hz = CHASSIS_HGT / 2.0 - EXTRUSION / 2.0

    # 4 longitudinal X rails
    for sy in (-1.0, 1.0):
        for sz in (-1.0, 1.0):
            actors.append(
                _make_box_actor(
                    (CHASSIS_LEN, EXTRUSION, EXTRUSION),
                    alu,
                    local_xyz=(0.0, sy * hy, sz * hz),
                    parent_transform=base_tf,
                )
            )
    # 4 transverse Y rails
    for sx in (-1.0, 1.0):
        for sz in (-1.0, 1.0):
            actors.append(
                _make_box_actor(
                    (EXTRUSION, CHASSIS_WID - 2 * EXTRUSION, EXTRUSION),
                    alu,
                    local_xyz=(sx * hx, 0.0, sz * hz),
                    parent_transform=base_tf,
                )
            )
    # 4 vertical Z corner posts
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            actors.append(
                _make_box_actor(
                    (EXTRUSION, EXTRUSION, CHASSIS_HGT - 2 * EXTRUSION),
                    alu,
                    local_xyz=(sx * hx, sy * hy, 0.0),
                    parent_transform=base_tf,
                )
            )
    return actors


# ---------------------------------------------------------------------------
# Main Interactive Viewer Application
# ---------------------------------------------------------------------------


class Agrover3DApp:
    """Interactive 3D viewer & kinematic demonstrator for the Agrover rover."""

    def __init__(self) -> None:
        self.mesh_dir = resource_mesh_dir()
        if not self.mesh_dir.exists():
            raise FileNotFoundError(f"STL mesh directory not found: {self.mesh_dir}")

        self.renderer = vtkRenderer()
        self.renderer.SetBackground(0.09, 0.11, 0.14)
        self.renderer.SetBackground2(0.18, 0.22, 0.28)
        self.renderer.GradientBackgroundOn()

        self.render_win = vtkRenderWindow()
        self.render_win.SetWindowName("Agrover 3D Rover Assembly Viewer (Windows)")
        self.render_win.SetSize(1320, 840)
        self.render_win.AddRenderer(self.renderer)

        self.interactor = vtkRenderWindowInteractor()
        self.interactor.SetRenderWindow(self.render_win)
        self.interactor.SetInteractorStyle(vtkInteractorStyleTrackballCamera())

        # Joint state (degrees): shoulder=-30, elbow=+30 keeps forearm level & probe vertical
        self.arm_yaw_deg = 0.0
        self.arm_shoulder_deg = -30.0
        self.arm_elbow_deg = 30.0
        self.seed_wheel_deg = 0.0
        self.drive_wheel_deg = 0.0
        self.animating = False
        self.anim_phase = 0.0
        self.wireframe = False
        self.show_hud = True

        # Hierarchical kinematic transforms
        self.base_tf = vtkTransform()
        self.base_tf.Translate(0.0, 0.0, BASE_LINK_Z)

        self.wheel_tfs: List[vtkTransform] = []
        self.seed_wheel_tf = vtkTransform()
        self.arm_yaw_tf = vtkTransform()
        self.arm_shoulder_tf = vtkTransform()
        self.arm_elbow_tf = vtkTransform()

        self.all_actors: List[vtkActor] = []
        self.sliders: Dict[str, vtkSliderWidget] = {}
        self.hud_actor = vtkTextActor()
        self.axes_actor = vtkAxesActor()

        self._build_scene()
        self._build_sliders()
        self._build_hud()
        self._update_kinematics()
        self._reset_camera()
        self._bind_events()

    def _add(self, actor: vtkActor) -> vtkActor:
        self.renderer.AddActor(actor)
        self.all_actors.append(actor)
        return actor

    def _build_scene(self) -> None:
        # Ground grid & origin axes
        self.renderer.AddActor(_make_ground_grid(half_extent=0.8, step=0.1))
        self.axes_actor.SetTotalLength(0.12, 0.12, 0.12)
        self.axes_actor.AxisLabelsOff()
        self.renderer.AddActor(self.axes_actor)

        # 2020 extrusion chassis cage
        for rail in _build_2020_frame(self.base_tf):
            self._add(rail)

        # LiFePO4 battery tray + 12.8V 20Ah battery pack
        self._add(
            _make_stl_actor(
                self.mesh_dir / "battery_tray_lifepo4.stl",
                color=(0.18, 0.20, 0.23),
                local_xyz=(0.0, 0.0, -CHASSIS_HGT / 2.0),
                parent_transform=self.base_tf,
            )
        )
        self._add(
            _make_box_actor(
                (0.181, 0.167, 0.077),
                color=(0.10, 0.36, 0.56),
                local_xyz=(0.0, 0.0, -CHASSIS_HGT / 2.0 + 0.0045 + 0.0385),
                parent_transform=self.base_tf,
            )
        )

        # Upper electronics plate + BNO085 IMU (at CoM) + RPi 5 + ESP32-S3 + 2x MDD10A
        plate_z = CHASSIS_HGT / 2.0 - 0.015
        self._add(
            _make_stl_actor(
                self.mesh_dir / "electronics_plate.stl",
                color=(0.20, 0.22, 0.25),
                local_xyz=(0.0, 0.0, plate_z),
                parent_transform=self.base_tf,
            )
        )
        # BNO085 IMU centered strictly at rover CoM (0, 0, 0)
        self._add(
            _make_box_actor(
                (0.025, 0.022, 0.004),
                color=(0.85, 0.52, 0.18),
                local_xyz=(0.0, 0.0, 0.0),
                parent_transform=self.base_tf,
            )
        )
        # RPi 5, ESP32-S3, 2x Cytron MDD10A representations on electronics plate
        self._add(
            _make_box_actor(
                (0.085, 0.056, 0.014),
                color=(0.12, 0.52, 0.22),
                local_xyz=(-0.046, 0.056, plate_z + 0.012),
                parent_transform=self.base_tf,
            )
        )
        self._add(
            _make_box_actor(
                (0.069, 0.0254, 0.008),
                color=(0.14, 0.16, 0.19),
                local_xyz=(0.052, 0.056, plate_z + 0.014),
                parent_transform=self.base_tf,
            )
        )
        for mx in (-0.052, 0.052):
            self._add(
                _make_box_actor(
                    (0.0845, 0.062, 0.018),
                    color=(0.22, 0.35, 0.55),
                    local_xyz=(mx, -0.054, plate_z + 0.015),
                    parent_transform=self.base_tf,
                )
            )

        # GNSS antenna + front/rear ultrasonic sensors
        self._add(
            _make_cyl_actor(
                0.028,
                0.022,
                color=(0.15, 0.15, 0.17),
                local_xyz=(-0.175, 0.080, CHASSIS_HGT / 2.0 + 0.050),
                local_rpy_deg=(90.0, 0.0, 0.0),
                parent_transform=self.base_tf,
            )
        )
        for sx in (-1.0, 1.0):
            self._add(
                _make_box_actor(
                    (0.015, 0.045, 0.020),
                    color=(0.75, 0.78, 0.82),
                    local_xyz=(sx * (CHASSIS_LEN / 2.0 + 0.008), 0.0, -0.020),
                    parent_transform=self.base_tf,
                )
            )

        # 4x OG555 Motor Mounts (clamped onto bottom 2020 rail) + 4x 135 mm x 55 mm Wheels
        for sx in (-1.0, 1.0):
            for sy in (-1.0, 1.0):
                wx = sx * (WHEELBASE / 2.0)
                wy = sy * (TRACK_WIDTH / 2.0)
                mount_y = sy * (CHASSIS_WID / 2.0)
                mount_yaw = 0.0 if sy > 0 else 180.0
                self._add(
                    _make_stl_actor(
                        self.mesh_dir / "motor_mount_og555.stl",
                        color=(0.15, 0.55, 0.28),
                        local_xyz=(wx, mount_y, -CHASSIS_HGT / 2.0 + 0.020),
                        local_rpy_deg=(180.0, 0.0, mount_yaw),
                        parent_transform=self.base_tf,
                    )
                )
                # OG555 + OE-37 motor body
                self._add(
                    _make_cyl_actor(
                        0.0185,
                        0.075,
                        color=(0.45, 0.47, 0.50),
                        local_xyz=(wx, mount_y - sy * 0.037, -CHASSIS_HGT / 2.0 - 0.024),
                        parent_transform=self.base_tf,
                    )
                )

                # Dynamic wheel transform
                wtf = vtkTransform()
                self.wheel_tfs.append(wtf)
                tire = _make_cyl_actor(
                    WHEEL_RAD,
                    WHEEL_WID,
                    color=(0.11, 0.11, 0.12),
                    resolution=36,
                    parent_transform=wtf,
                )
                hub = _make_cyl_actor(
                    0.028,
                    WHEEL_WID + 0.004,
                    color=(0.70, 0.72, 0.76),
                    resolution=18,
                    parent_transform=wtf,
                )
                spoke = _make_box_actor(
                    (0.085, WHEEL_WID + 0.005, 0.010),
                    color=(0.20, 0.65, 0.34),
                    parent_transform=wtf,
                )
                self._add(tire)
                self._add(hub)
                self._add(spoke)

        # Seed Hopper + Rotating Metering Wheel
        hopper_tf = vtkTransform()
        hopper_tf.PostMultiply()
        hopper_tf.Translate(-0.095, 0.0, CHASSIS_HGT / 2.0 + 0.070)
        hopper_tf.Concatenate(self.base_tf)
        self._add(
            _make_stl_actor(
                self.mesh_dir / "agrover_seed_hopper.stl",
                color=(0.16, 0.58, 0.30),
                opacity=0.88,
                parent_transform=hopper_tf,
            )
        )
        self._add(
            _make_stl_actor(
                self.mesh_dir / "agrover_metering_wheel.stl",
                color=(0.90, 0.60, 0.16),
                local_xyz=(0.0, 0.009, 0.0),
                local_rpy_deg=(90.0, 0.0, 0.0),
                parent_transform=self.seed_wheel_tf,
            )
        )

        # 3-DOF Inspection Arm
        arm_base_tf = vtkTransform()
        arm_base_tf.PostMultiply()
        arm_base_tf.Translate(0.145, 0.0, CHASSIS_HGT / 2.0)
        arm_base_tf.Concatenate(self.base_tf)
        self._add(
            _make_stl_actor(
                self.mesh_dir / "arm_base_mount.stl",
                color=(0.22, 0.24, 0.28),
                parent_transform=arm_base_tf,
            )
        )

        # Yaw Turret + DS3225 Shoulder Servo
        self._add(
            _make_cyl_actor(
                0.022,
                0.032,
                color=(0.16, 0.56, 0.30),
                local_xyz=(0.0, 0.0, 0.015),
                local_rpy_deg=(90.0, 0.0, 0.0),
                parent_transform=self.arm_yaw_tf,
            )
        )

        # 130 mm Upper Link
        self._add(
            _make_stl_actor(
                self.mesh_dir / "arm_upper_link.stl",
                color=(0.18, 0.62, 0.34),
                local_rpy_deg=(90.0, 0.0, 0.0),
                parent_transform=self.arm_shoulder_tf,
            )
        )

        # 120 mm Forearm + Dual Sensor Head (RS485 Soil Probe + Pi Camera Module 3)
        self._add(
            _make_stl_actor(
                self.mesh_dir / "arm_forearm_end_effector.stl",
                color=(0.20, 0.68, 0.38),
                local_rpy_deg=(90.0, 0.0, 0.0),
                parent_transform=self.arm_elbow_tf,
            )
        )
        # RS485 Soil Moisture Probe Cylinder (pointing downward)
        self._add(
            _make_cyl_actor(
                0.004,
                0.075,
                color=(0.82, 0.84, 0.88),
                local_xyz=(0.116, -0.008, -0.032),
                local_rpy_deg=(90.0, 0.0, 0.0),
                parent_transform=self.arm_elbow_tf,
            )
        )
        # Raspberry Pi Camera Module 3 PCB + Lens (20 deg downward tilt)
        self._add(
            _make_box_actor(
                (0.008, 0.025, 0.024),
                color=(0.12, 0.45, 0.22),
                local_xyz=(0.138, -0.0125, 0.010),
                local_rpy_deg=(0.0, 20.0, 0.0),
                parent_transform=self.arm_elbow_tf,
            )
        )

    def _update_kinematics(self) -> None:
        """Recompute all joint vtkTransforms from current joint angles."""
        # 4 Drive Wheels
        wheel_coords = [
            (WHEELBASE / 2.0, TRACK_WIDTH / 2.0),
            (WHEELBASE / 2.0, -TRACK_WIDTH / 2.0),
            (-WHEELBASE / 2.0, TRACK_WIDTH / 2.0),
            (-WHEELBASE / 2.0, -TRACK_WIDTH / 2.0),
        ]
        for wtf, (wx, wy) in zip(self.wheel_tfs, wheel_coords):
            wtf.Identity()
            wtf.PostMultiply()
            wtf.RotateY(self.drive_wheel_deg)
            wtf.Translate(wx, wy, WHEEL_Z_REL)
            wtf.Concatenate(self.base_tf)

        # Seed Metering Wheel inside Hopper
        self.seed_wheel_tf.Identity()
        self.seed_wheel_tf.PostMultiply()
        self.seed_wheel_tf.RotateY(self.seed_wheel_deg)
        self.seed_wheel_tf.Translate(-0.095, 0.0, CHASSIS_HGT / 2.0 + 0.070)
        self.seed_wheel_tf.Concatenate(self.base_tf)

        # 3-DOF Arm: base_mount -> yaw -> shoulder -> elbow
        self.arm_yaw_tf.Identity()
        self.arm_yaw_tf.PostMultiply()
        self.arm_yaw_tf.RotateZ(self.arm_yaw_deg)
        self.arm_yaw_tf.Translate(0.145, 0.0, CHASSIS_HGT / 2.0 + 0.044)
        self.arm_yaw_tf.Concatenate(self.base_tf)

        self.arm_shoulder_tf.Identity()
        self.arm_shoulder_tf.PostMultiply()
        self.arm_shoulder_tf.RotateY(self.arm_shoulder_deg)
        self.arm_shoulder_tf.Translate(0.0, 0.0, 0.030)
        self.arm_shoulder_tf.Concatenate(self.arm_yaw_tf)

        self.arm_elbow_tf.Identity()
        self.arm_elbow_tf.PostMultiply()
        self.arm_elbow_tf.RotateY(self.arm_elbow_deg)
        self.arm_elbow_tf.Translate(0.130, -0.038, 0.0)
        self.arm_elbow_tf.Concatenate(self.arm_shoulder_tf)

    def _add_slider(
        self,
        key: str,
        title: str,
        min_val: float,
        max_val: float,
        init_val: float,
        x0: float,
        x1: float,
    ) -> None:
        rep = vtkSliderRepresentation2D()
        rep.SetMinimumValue(min_val)
        rep.SetMaximumValue(max_val)
        rep.SetValue(init_val)
        rep.SetTitleText(title)
        rep.GetPoint1Coordinate().SetCoordinateSystemToNormalizedDisplay()
        rep.GetPoint1Coordinate().SetValue(x0, 0.08)
        rep.GetPoint2Coordinate().SetCoordinateSystemToNormalizedDisplay()
        rep.GetPoint2Coordinate().SetValue(x1, 0.08)
        rep.SetSliderLength(0.020)
        rep.SetSliderWidth(0.025)
        rep.SetEndCapLength(0.008)
        rep.SetEndCapWidth(0.020)
        rep.SetTubeWidth(0.006)
        rep.SetLabelFormat("%.0f deg")
        rep.GetTitleProperty().SetColor(0.88, 0.92, 0.96)
        rep.GetTitleProperty().SetFontSize(11)
        rep.GetLabelProperty().SetColor(0.70, 0.90, 0.76)
        rep.GetLabelProperty().SetFontSize(10)
        rep.GetSliderProperty().SetColor(0.24, 0.78, 0.44)
        rep.GetSelectedProperty().SetColor(0.95, 0.68, 0.22)
        rep.GetTubeProperty().SetColor(0.35, 0.40, 0.48)

        widget = vtkSliderWidget()
        widget.SetInteractor(self.interactor)
        widget.SetRepresentation(rep)
        widget.SetAnimationModeToAnimate()
        widget.EnabledOn()

        def _on_slide(obj: vtkSliderWidget, _event: str) -> None:
            val = obj.GetRepresentation().GetValue()
            if key == "yaw":
                self.arm_yaw_deg = val
            elif key == "shoulder":
                self.arm_shoulder_deg = val
            elif key == "elbow":
                self.arm_elbow_deg = val
            elif key == "seed":
                self.seed_wheel_deg = val
            self._update_kinematics()
            self.render_win.Render()

        widget.AddObserver("InteractionEvent", _on_slide)
        self.sliders[key] = widget

    def _build_sliders(self) -> None:
        self._add_slider("yaw", "Arm Yaw", -150.0, 150.0, self.arm_yaw_deg, 0.04, 0.24)
        self._add_slider("shoulder", "Arm Shoulder", -90.0, 90.0, self.arm_shoulder_deg, 0.28, 0.48)
        self._add_slider("elbow", "Arm Elbow", -120.0, 120.0, self.arm_elbow_deg, 0.52, 0.72)
        self._add_slider("seed", "Seed Wheel", 0.0, 360.0, self.seed_wheel_deg, 0.76, 0.96)

    def _build_hud(self) -> None:
        self.hud_actor.SetInput(
            "AGROVER 3D ASSEMBLY VIEWER\n"
            "Mouse: Left=Orbit | Shift+Left/Mid=Pan | Scroll=Zoom\n"
            "[Space] Auto-Animate Mission | [1] Stow | [2] Soil Probe | [3] Camera\n"
            "[W] Wireframe | [R] Reset View | [H] Toggle Help | [Q] Quit"
        )
        tp = self.hud_actor.GetTextProperty()
        tp.SetFontSize(14)
        tp.SetColor(0.90, 0.93, 0.96)
        tp.SetBackgroundColor(0.05, 0.07, 0.10)
        tp.SetBackgroundOpacity(0.55)
        tp.SetVerticalJustificationToTop()
        pos = self.hud_actor.GetPositionCoordinate()
        pos.SetCoordinateSystemToNormalizedViewport()
        pos.SetValue(0.015, 0.975)
        self.renderer.AddViewProp(self.hud_actor)

    def _sync_sliders(self) -> None:
        self.sliders["yaw"].GetRepresentation().SetValue(self.arm_yaw_deg)
        self.sliders["shoulder"].GetRepresentation().SetValue(self.arm_shoulder_deg)
        self.sliders["elbow"].GetRepresentation().SetValue(self.arm_elbow_deg)
        self.sliders["seed"].GetRepresentation().SetValue(self.seed_wheel_deg % 360.0)

    def _reset_camera(self) -> None:
        cam = self.renderer.GetActiveCamera()
        cam.SetFocalPoint(0.02, 0.0, 0.21)
        cam.SetPosition(0.92, -0.78, 0.62)
        cam.SetViewUp(0.0, 0.0, 1.0)
        self.renderer.ResetCameraClippingRange()

    def _bind_events(self) -> None:
        def _on_key(obj: vtkRenderWindowInteractor, _event: str) -> None:
            key = obj.GetKeySym().lower()
            if key == "space":
                self.animating = not self.animating
            elif key == "1":
                self.animating = False
                self.arm_yaw_deg, self.arm_shoulder_deg, self.arm_elbow_deg = 0.0, -75.0, 115.0
            elif key == "2":
                self.animating = False
                self.arm_yaw_deg, self.arm_shoulder_deg, self.arm_elbow_deg = 0.0, 28.0, -28.0
            elif key == "3":
                self.animating = False
                self.arm_yaw_deg, self.arm_shoulder_deg, self.arm_elbow_deg = 0.0, -25.0, 25.0
            elif key == "r":
                self._reset_camera()
            elif key == "w":
                self.wireframe = not self.wireframe
                for actor in self.all_actors:
                    if self.wireframe:
                        actor.GetProperty().SetRepresentationToWireframe()
                    else:
                        actor.GetProperty().SetRepresentationToSurface()
            elif key == "h":
                self.show_hud = not self.show_hud
                self.hud_actor.SetVisibility(1 if self.show_hud else 0)
            elif key in ("q", "escape"):
                self.interactor.ExitCallback()
                return

            self._sync_sliders()
            self._update_kinematics()
            self.render_win.Render()

        def _on_timer(_obj: vtkRenderWindowInteractor, _event: str) -> None:
            if not self.animating:
                return
            self.anim_phase += 0.04
            self.drive_wheel_deg = (self.drive_wheel_deg + 4.0) % 360.0
            self.seed_wheel_deg = (self.seed_wheel_deg + 2.5) % 360.0
            self.arm_yaw_deg = 35.0 * math.sin(self.anim_phase * 0.5)
            self.arm_shoulder_deg = 10.0 + 35.0 * math.sin(self.anim_phase)
            self.arm_elbow_deg = 45.0 + 25.0 * math.cos(self.anim_phase)
            self._sync_sliders()
            self._update_kinematics()
            self.render_win.Render()

        self.interactor.AddObserver("KeyPressEvent", _on_key)
        self.interactor.AddObserver("TimerEvent", _on_timer)

    def render_offscreen_check(self, output_png: Optional[Path] = None) -> None:
        """Render one offscreen frame to verify VTK pipeline and meshes cleanly."""
        self.render_win.SetOffScreenRendering(1)
        self.render_win.Render()
        if output_png is not None:
            from vtkmodules.vtkIOImage import vtkPNGWriter
            from vtkmodules.vtkRenderingCore import vtkWindowToImageFilter

            w2if = vtkWindowToImageFilter()
            w2if.SetInput(self.render_win)
            w2if.Update()
            writer = vtkPNGWriter()
            writer.SetFileName(str(output_png))
            writer.SetInputConnection(w2if.GetOutputPort())
            writer.Write()

    def run(self) -> None:
        """Start the interactive 3D viewer window."""
        self.render_win.Render()
        self.interactor.Initialize()
        self.interactor.CreateRepeatingTimer(33)  # ~30 FPS animation timer
        self.interactor.Start()


def main() -> None:
    app = Agrover3DApp()
    if "--offscreen-test" in sys.argv:
        out_png = Path(sys.argv[sys.argv.index("--offscreen-test") + 1]) if len(sys.argv) > sys.argv.index("--offscreen-test") + 1 else None
        app.render_offscreen_check(out_png)
        print(f"Offscreen render OK ({len(app.all_actors)} actors loaded)")
        return
    app.run()


if __name__ == "__main__":
    main()
