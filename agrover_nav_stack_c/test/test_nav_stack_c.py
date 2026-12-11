"""Unit tests for Agrover Stack C configs, plant health imaging, and seed metering."""

from __future__ import annotations

import ast
import csv
import math
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np
import yaml

PKG_ROOT = Path(__file__).resolve().parents[1]
if str(PKG_ROOT) not in sys.path:
    sys.path.insert(0, str(PKG_ROOT))

from agrover_nav_stack_c.mission_helpers import (  # noqa: E402
    SeedMeterTracker,
    append_mission_log,
    compute_plant_health,
)


class TestNavStackConfigs(unittest.TestCase):
    def test_ukf_params_structure(self) -> None:
        cfg = yaml.safe_load((PKG_ROOT / "config" / "ukf_params.yaml").read_text())
        for node_name in ("ukf_local_node", "ukf_global_node"):
            params = cfg[node_name]["ros__parameters"]
            self.assertEqual(len(params["odom0_config"]), 15)
            self.assertEqual(len(params["imu0_config"]), 15)
            self.assertEqual(len(params["process_noise_covariance"]), 225)
            self.assertTrue(params["two_d_mode"])
            self.assertEqual(params["odom0"], "/odom")
            self.assertEqual(params["imu0"], "/imu/data")

        global_params = cfg["ukf_global_node"]["ros__parameters"]
        self.assertEqual(global_params["odom1"], "/odometry/gps")
        self.assertEqual(len(global_params["odom1_config"]), 15)

    def test_nav2_mppi_params(self) -> None:
        cfg = yaml.safe_load((PKG_ROOT / "config" / "nav2_mppi_params.yaml").read_text())
        ctrl = cfg["controller_server"]["ros__parameters"]
        mppi = ctrl["FollowPath"]
        self.assertEqual(mppi["plugin"], "nav2_mppi_controller::MPPIController")
        self.assertEqual(mppi["motion_model"], "DiffDrive")
        self.assertIn("PathAlignCritic", mppi["critics"])
        self.assertLessEqual(
            ctrl["precise_goal_checker"]["xy_goal_tolerance"], 0.08
        )
        local_cm = cfg["local_costmap"]["local_costmap"]["ros__parameters"]
        self.assertLessEqual(local_cm["resolution"], 0.05)

    def test_python_sources_compile(self) -> None:
        for rel in (
            "setup.py",
            "launch/nav_stack_c.launch.py",
            "agrover_nav_stack_c/mission_coordinator.py",
            "agrover_nav_stack_c/mission_helpers.py",
        ):
            ast.parse((PKG_ROOT / rel).read_text(encoding="utf-8"))


class TestMissionHelpers(unittest.TestCase):
    def test_plant_health_healthy_vs_bare_soil(self) -> None:
        green_img = np.zeros((16, 16, 3), dtype=np.uint8)
        green_img[:, :, 0] = 40   # R
        green_img[:, :, 1] = 180  # G
        green_img[:, :, 2] = 40   # B
        healthy = compute_plant_health(green_img.tobytes(), 16, 16, "rgb8")
        self.assertEqual(healthy.status, "healthy")
        self.assertGreater(healthy.ngrdi, 0.5)
        self.assertGreater(healthy.green_coverage_pct, 99.0)

        soil_img = np.zeros((16, 16, 3), dtype=np.uint8)
        soil_img[:, :, 0] = 120  # R
        soil_img[:, :, 1] = 90   # G
        soil_img[:, :, 2] = 70   # B
        bare = compute_plant_health(soil_img.tobytes(), 16, 16, "rgb8")
        self.assertEqual(bare.status, "bare_soil_or_stressed")
        self.assertLess(bare.ngrdi, 0.0)

    def test_seed_meter_tracker(self) -> None:
        tracker = SeedMeterTracker(drop_interval_m=0.25, pockets_per_rev=8)
        tracker.reset_position(0.0, 0.0)
        self.assertIsNone(tracker.update(0.10, 0.0, active=True))
        angle = tracker.update(0.26, 0.0, active=True)
        self.assertIsNotNone(angle)
        self.assertAlmostEqual(angle, math.pi / 4.0, places=6)
        self.assertEqual(tracker.drop_count, 1)

        # Paused while sampling at waypoint
        self.assertIsNone(tracker.update(0.60, 0.0, active=False))
        self.assertEqual(tracker.drop_count, 1)

    def test_append_mission_log(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            csv_path = Path(tmpdir) / "log.csv"
            append_mission_log(
                csv_path,
                {
                    "timestamp_sec": 123.4,
                    "waypoint_index": 0,
                    "x_m": 2.0,
                    "y_m": 0.0,
                    "soil_moisture_pct": 34.5,
                    "plant_health_ngrdi": 0.42,
                    "plant_health_exg": 0.31,
                    "green_coverage_pct": 68.0,
                    "health_status": "healthy",
                    "seed_drops_total": 8,
                },
            )
            with csv_path.open("r", encoding="utf-8") as fp:
                rows = list(csv.DictReader(fp))
            self.assertEqual(len(rows), 1)
            self.assertEqual(rows[0]["health_status"], "healthy")
            self.assertEqual(rows[0]["seed_drops_total"], "8")


if __name__ == "__main__":
    unittest.main()
