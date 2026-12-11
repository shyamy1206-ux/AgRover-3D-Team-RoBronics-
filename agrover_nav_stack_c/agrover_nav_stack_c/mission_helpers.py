"""Pure-Python helpers for Agrover plant health imaging, seed metering, and logging."""

from __future__ import annotations

import csv
import math
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, Optional, Tuple

import numpy as np


@dataclass
class PlantHealthMetrics:
    """Vegetation health metrics derived from an RGB camera frame."""

    ngrdi: float
    exg: float
    green_coverage_pct: float
    status: str


def compute_plant_health(
    image_data: bytes,
    width: int,
    height: int,
    encoding: str = "rgb8",
) -> PlantHealthMetrics:
    """Compute NGRDI, Excess Green (ExG), and green canopy coverage from an RGB/BGR frame."""
    if width <= 0 or height <= 0:
        raise ValueError("Image dimensions must be positive")
    expected_len = width * height * 3
    if len(image_data) < expected_len:
        raise ValueError(
            f"Image buffer too small: got {len(image_data)} bytes, expected {expected_len}"
        )

    arr = np.frombuffer(image_data[:expected_len], dtype=np.uint8).reshape(
        (height, width, 3)
    )
    arr_f = arr.astype(np.float32) / 255.0

    enc = encoding.lower()
    if enc == "bgr8":
        b, g, r = arr_f[:, :, 0], arr_f[:, :, 1], arr_f[:, :, 2]
    elif enc == "rgb8":
        r, g, b = arr_f[:, :, 0], arr_f[:, :, 1], arr_f[:, :, 2]
    else:
        raise ValueError(f"Unsupported image encoding '{encoding}' (expected rgb8 or bgr8)")

    denom = g + r + 1e-5
    ngrdi_map = (g - r) / denom
    exg_map = 2.0 * g - r - b

    mean_ngrdi = float(np.mean(ngrdi_map))
    mean_exg = float(np.mean(exg_map))
    green_mask = (exg_map > 0.08) & (ngrdi_map > 0.02)
    green_coverage_pct = float(np.mean(green_mask) * 100.0)

    if green_coverage_pct >= 25.0 and mean_ngrdi >= 0.08:
        status = "healthy"
    elif green_coverage_pct >= 8.0 or mean_ngrdi >= 0.0:
        status = "moderate_stress"
    else:
        status = "bare_soil_or_stressed"

    return PlantHealthMetrics(
        ngrdi=mean_ngrdi,
        exg=mean_exg,
        green_coverage_pct=green_coverage_pct,
        status=status,
    )


class SeedMeterTracker:
    """Distance-triggered stepper angle accumulator for the 8-pocket metering wheel."""

    def __init__(self, drop_interval_m: float = 0.25, pockets_per_rev: int = 8) -> None:
        if drop_interval_m <= 0.0:
            raise ValueError("drop_interval_m must be positive")
        if pockets_per_rev <= 0:
            raise ValueError("pockets_per_rev must be positive")
        self.drop_interval_m = drop_interval_m
        self.step_rad = (2.0 * math.pi) / float(pockets_per_rev)
        self._last_xy: Optional[Tuple[float, float]] = None
        self._accumulated_dist_m = 0.0
        self.current_angle_rad = 0.0
        self.drop_count = 0

    def reset_position(self, x: float, y: float) -> None:
        """Sync anchor pose before starting a new row segment."""
        self._last_xy = (x, y)

    def update(self, x: float, y: float, active: bool) -> Optional[float]:
        """Update traveled distance; return new target wheel angle (rad) if a drop fires."""
        if self._last_xy is None:
            self._last_xy = (x, y)
            return None

        dx = x - self._last_xy[0]
        dy = y - self._last_xy[1]
        self._last_xy = (x, y)
        if not active:
            return None

        step_dist = math.hypot(dx, dy)
        # Ignore unrealistic single-step GPS/odom glitches (> 1.0 m in one callback)
        if step_dist > 1.0:
            return None

        self._accumulated_dist_m += step_dist
        drops_due = int(self._accumulated_dist_m // self.drop_interval_m)
        if drops_due <= 0:
            return None

        self._accumulated_dist_m -= drops_due * self.drop_interval_m
        self.drop_count += drops_due
        self.current_angle_rad += drops_due * self.step_rad
        return self.current_angle_rad


CSV_FIELDS = [
    "timestamp_sec",
    "waypoint_index",
    "x_m",
    "y_m",
    "soil_moisture_pct",
    "plant_health_ngrdi",
    "plant_health_exg",
    "green_coverage_pct",
    "health_status",
    "seed_drops_total",
]


def append_mission_log(csv_path: Path, row: Dict[str, object]) -> None:
    """Append one soil/camera inspection sample to a CSV log file."""
    csv_path.parent.mkdir(parents=True, exist_ok=True)
    file_exists = csv_path.exists() and csv_path.stat().st_size > 0
    with csv_path.open("a", newline="", encoding="utf-8") as fp:
        writer = csv.DictWriter(fp, fieldnames=CSV_FIELDS)
        if not file_exists:
            writer.writeheader()
        writer.writerow({k: row.get(k, "") for k in CSV_FIELDS})
