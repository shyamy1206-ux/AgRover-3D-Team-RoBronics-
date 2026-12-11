"""ROS 2 Mission Coordinator for Agrover Stack C.

Coordinates row-following navigation via Nav2 MPPI, pauses at target waypoints
to actuate the 3-DOF inspection arm (RS485 soil moisture probe + Raspberry Pi
Camera Module 3 plant-health capture), logs telemetry, and triggers the
stepper-metered seed wheel during row traversal.
"""

from __future__ import annotations

import json
import math
import threading
import time
from pathlib import Path
from typing import List, Optional, Tuple

import rclpy
from builtin_interfaces.msg import Duration
from control_msgs.action import FollowJointTrajectory
from geometry_msgs.msg import PoseStamped
from nav2_msgs.action import NavigateToPose
from nav_msgs.msg import Odometry
from rclpy.action import ActionClient
from rclpy.executors import MultiThreadedExecutor
from rclpy.node import Node
from sensor_msgs.msg import Image
from std_msgs.msg import Float32, String
from trajectory_msgs.msg import JointTrajectoryPoint

from agrover_nav_stack_c.mission_helpers import (
    PlantHealthMetrics,
    SeedMeterTracker,
    append_mission_log,
    compute_plant_health,
)


class MissionCoordinator(Node):
    """State-machine node uniting Nav2 row traversal, 3-DOF sampling, and seeding."""

    def __init__(self) -> None:
        super().__init__("mission_coordinator")

        # Mission parameters
        self.declare_parameter("waypoints_x", [2.0, 4.0])
        self.declare_parameter("waypoints_y", [0.0, 0.0])
        self.declare_parameter("waypoints_yaw", [0.0, 0.0])
        self.declare_parameter("seed_drop_interval_m", 0.25)
        self.declare_parameter("seed_wheel_pockets", 8)
        self.declare_parameter("probe_settle_sec", 1.5)
        self.declare_parameter("arm_move_duration_sec", 1.5)
        self.declare_parameter("log_csv_path", "/tmp/agrover_mission_log.csv")
        self.declare_parameter("arm_stow_pose", [0.0, -0.85, 1.45])
        self.declare_parameter("arm_hover_pose", [0.0, 0.35, 0.65])
        self.declare_parameter("arm_probe_pose", [0.0, 0.78, 0.82])
        self.declare_parameter("arm_camera_pose", [0.0, 0.25, 0.45])

        wx = list(self.get_parameter("waypoints_x").value)
        wy = list(self.get_parameter("waypoints_y").value)
        wyaw = list(self.get_parameter("waypoints_yaw").value)
        self.waypoints: List[Tuple[float, float, float]] = list(zip(wx, wy, wyaw))

        self.probe_settle_sec = float(self.get_parameter("probe_settle_sec").value)
        self.arm_move_duration_sec = float(
            self.get_parameter("arm_move_duration_sec").value
        )
        self.log_csv_path = Path(str(self.get_parameter("log_csv_path").value))

        self.arm_stow_pose = [float(v) for v in self.get_parameter("arm_stow_pose").value]
        self.arm_hover_pose = [float(v) for v in self.get_parameter("arm_hover_pose").value]
        self.arm_probe_pose = [float(v) for v in self.get_parameter("arm_probe_pose").value]
        self.arm_camera_pose = [float(v) for v in self.get_parameter("arm_camera_pose").value]

        drop_interval = float(self.get_parameter("seed_drop_interval_m").value)
        pockets = int(self.get_parameter("seed_wheel_pockets").value)
        self.seed_tracker = SeedMeterTracker(drop_interval, pockets)
        self._seeding_active = False

        # Sensor state caches protected by lock
        self._lock = threading.Lock()
        self._latest_pose_xy: Tuple[float, float] = (0.0, 0.0)
        self._latest_moisture_pct: Optional[float] = None
        self._latest_image: Optional[Image] = None

        # Publishers & Subscribers
        self.log_pub = self.create_publisher(String, "/agrover/mission_log", 10)
        self.create_subscription(Odometry, "/odometry/filtered", self._odom_cb, 20)
        self.create_subscription(Float32, "/soil_moisture", self._moisture_cb, 10)
        self.create_subscription(Image, "/camera/image_raw", self._image_cb, 5)

        # Action Clients
        self.nav_client = ActionClient(self, NavigateToPose, "navigate_to_pose")
        self.arm_client = ActionClient(
            self,
            FollowJointTrajectory,
            "/arm_trajectory_controller/follow_joint_trajectory",
        )
        self.seed_client = ActionClient(
            self,
            FollowJointTrajectory,
            "/seed_metering_controller/follow_joint_trajectory",
        )

        self._mission_thread = threading.Thread(
            target=self._run_mission_loop, daemon=True
        )
        self._mission_thread.start()

    def _odom_cb(self, msg: Odometry) -> None:
        x = msg.pose.pose.position.x
        y = msg.pose.pose.position.y
        with self._lock:
            self._latest_pose_xy = (x, y)
            active = self._seeding_active

        new_angle = self.seed_tracker.update(x, y, active=active)
        if new_angle is not None:
            self._dispatch_seed_step(new_angle)

    def _moisture_cb(self, msg: Float32) -> None:
        with self._lock:
            self._latest_moisture_pct = float(msg.data)

    def _image_cb(self, msg: Image) -> None:
        with self._lock:
            self._latest_image = msg

    def _dispatch_seed_step(self, target_angle_rad: float) -> None:
        """Command the seed metering stepper/wheel trajectory controller asynchronously."""
        if not self.seed_client.server_is_ready():
            return
        goal = FollowJointTrajectory.Goal()
        goal.trajectory.joint_names = ["seed_metering_joint"]
        pt = JointTrajectoryPoint()
        pt.positions = [target_angle_rad]
        pt.time_from_start = Duration(sec=0, nanosec=300_000_000)
        goal.trajectory.points = [pt]
        self.seed_client.send_goal_async(goal)

    def _move_arm_sync(self, positions: List[float], duration_sec: float) -> bool:
        """Send a synchronous 3-DOF arm trajectory goal and wait for completion."""
        if not self.arm_client.wait_for_server(timeout_sec=5.0):
            self.get_logger().warning("Arm trajectory controller unavailable; skipping move.")
            return False

        goal = FollowJointTrajectory.Goal()
        goal.trajectory.joint_names = [
            "arm_yaw_joint",
            "arm_shoulder_joint",
            "arm_elbow_joint",
        ]
        pt = JointTrajectoryPoint()
        pt.positions = positions
        sec = int(duration_sec)
        nsec = int((duration_sec - sec) * 1e9)
        pt.time_from_start = Duration(sec=sec, nanosec=nsec)
        goal.trajectory.points = [pt]

        future = self.arm_client.send_goal_async(goal)
        while rclpy.ok() and not future.done():
            time.sleep(0.05)
        goal_handle = future.result()
        if goal_handle is None or not goal_handle.accepted:
            self.get_logger().warning("Arm trajectory goal rejected.")
            return False

        res_future = goal_handle.get_result_async()
        while rclpy.ok() and not res_future.done():
            time.sleep(0.05)
        return True

    def _navigate_to_sync(self, x: float, y: float, yaw: float) -> bool:
        """Navigate to (x, y, yaw) in map frame using Nav2 MPPI."""
        if not self.nav_client.wait_for_server(timeout_sec=10.0):
            self.get_logger().error("Nav2 navigate_to_pose server unavailable.")
            return False

        goal = NavigateToPose.Goal()
        pose = PoseStamped()
        pose.header.frame_id = "map"
        pose.header.stamp = self.get_clock().now().to_msg()
        pose.pose.position.x = x
        pose.pose.position.y = y
        pose.pose.orientation.z = math.sin(yaw / 2.0)
        pose.pose.orientation.w = math.cos(yaw / 2.0)
        goal.pose = pose

        future = self.nav_client.send_goal_async(goal)
        while rclpy.ok() and not future.done():
            time.sleep(0.05)
        goal_handle = future.result()
        if goal_handle is None or not goal_handle.accepted:
            self.get_logger().warning(f"Nav2 rejected waypoint ({x:.2f}, {y:.2f}).")
            return False

        res_future = goal_handle.get_result_async()
        while rclpy.ok() and not res_future.done():
            time.sleep(0.1)
        return True

    def _inspect_and_log(self, wp_idx: int, x: float, y: float) -> None:
        """Execute RS485 soil probe insertion, Pi Camera capture, and log telemetry."""
        self.get_logger().info(f"Waypoint {wp_idx}: inserting RS485 soil moisture probe...")
        self._move_arm_sync(self.arm_hover_pose, self.arm_move_duration_sec)
        self._move_arm_sync(self.arm_probe_pose, self.arm_move_duration_sec)
        time.sleep(self.probe_settle_sec)

        with self._lock:
            moisture = self._latest_moisture_pct

        self.get_logger().info(f"Waypoint {wp_idx}: capturing Pi Camera Module 3 frame...")
        self._move_arm_sync(self.arm_camera_pose, self.arm_move_duration_sec)
        time.sleep(0.4)

        with self._lock:
            img = self._latest_image

        if img is not None:
            try:
                health = compute_plant_health(
                    bytes(img.data), img.width, img.height, img.encoding
                )
            except ValueError as exc:
                self.get_logger().warning(f"Camera frame decode failed: {exc}")
                health = PlantHealthMetrics(0.0, 0.0, 0.0, "camera_decode_error")
        else:
            health = PlantHealthMetrics(0.0, 0.0, 0.0, "no_camera_frame")

        self._move_arm_sync(self.arm_stow_pose, self.arm_move_duration_sec)

        record = {
            "timestamp_sec": round(time.time(), 3),
            "waypoint_index": wp_idx,
            "x_m": round(x, 3),
            "y_m": round(y, 3),
            "soil_moisture_pct": round(moisture, 2) if moisture is not None else "N/A",
            "plant_health_ngrdi": round(health.ngrdi, 4),
            "plant_health_exg": round(health.exg, 4),
            "green_coverage_pct": round(health.green_coverage_pct, 2),
            "health_status": health.status,
            "seed_drops_total": self.seed_tracker.drop_count,
        }
        append_mission_log(self.log_csv_path, record)
        msg = String()
        msg.data = json.dumps(record)
        self.log_pub.publish(msg)
        self.get_logger().info(f"Logged waypoint {wp_idx}: {msg.data}")

    def _run_mission_loop(self) -> None:
        """Execute waypoint-by-waypoint agricultural row traversal and inspection."""
        time.sleep(2.0)  # Allow TF, UKF, and controllers to initialize
        self.get_logger().info(
            f"MissionCoordinator ready with {len(self.waypoints)} waypoints."
        )
        self._move_arm_sync(self.arm_stow_pose, self.arm_move_duration_sec)

        for idx, (wx, wy, wyaw) in enumerate(self.waypoints):
            if not rclpy.ok():
                break

            with self._lock:
                px, py = self._latest_pose_xy
                self.seed_tracker.reset_position(px, py)
                self._seeding_active = True

            self.get_logger().info(
                f"Traversing row to waypoint {idx}: ({wx:.2f}, {wy:.2f}, {wyaw:.2f})..."
            )
            arrived = self._navigate_to_sync(wx, wy, wyaw)

            with self._lock:
                self._seeding_active = False

            if arrived:
                self._inspect_and_log(idx, wx, wy)
            else:
                self.get_logger().warning(f"Skipping inspection at failed waypoint {idx}.")

        self.get_logger().info("Agrover row mission complete.")


def main(args=None) -> None:
    rclpy.init(args=args)
    node = MissionCoordinator()
    executor = MultiThreadedExecutor(num_threads=4)
    executor.add_node(node)
    try:
        executor.spin()
    except KeyboardInterrupt:
        pass
    finally:
        node.destroy_node()
        rclpy.shutdown()


if __name__ == "__main__":
    main()
