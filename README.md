# AgRover-3D-Team-RoBronics-

Autonomous agricultural rover digital twin, 3D-printable CAD suite, ROS 2 Stack C navigation, and Windows desktop application for **Project Agrover (Team RoBronics — eYIC 2026–27)**.

## Repository Structure
- `cad/` — Parametric CadQuery scripts (`seed_hopper.py`, `inspection_arm.py`, `chassis_mounts.py`) generating 3D-printable PETG `.STL` parts in millimeters.
- `agrover_description/` — ROS 2 URDF/Xacro robot description, CAD meshes, RViz2 config, and Gazebo Sim (`gz-sim` + `gz_ros2_control`) launch files.
- `agrover_nav_stack_c/` — ROS 2 Stack C navigation (`robot_localization` UKF + `nav2_mppi_controller` + Python `mission_coordinator`).
- `viewer/` — Standalone Python/VTK 3D assembly viewer (`agrover_3d_viewer.py`).
- `agrover-web/` — Interactive React + Three.js (`@react-three/fiber`) + Electron Windows desktop app with Manual Test, Photorealistic Farm Simulation, and 3D CAD Assembly & Build Blueprint tabs.
- `.github/workflows/build-windows-exe.yml` — Automated GitHub Actions workflow building and releasing Windows `.exe` installers on `v*` tags.

## Build Windows Desktop `.exe` Locally
```powershell
cd agrover-web
npm install
npm run build:win
```
Output executables are generated in `agrover-web/release/`:
- `AgRover-3D-Setup-<version>.exe` (NSIS Windows installer)
- `AgRover-3D-Portable-<version>.exe` (standalone portable executable)
