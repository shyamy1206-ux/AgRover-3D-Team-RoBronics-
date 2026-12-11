import { ArmPose } from "../types/agrover";

export interface LiveTwinCallbacks {
  onStatusChange: (status: "connecting" | "connected" | "disconnected" | "error", detail?: string) => void;
  onOdom: (x: number, z: number, yaw: number) => void;
  onJointStates: (armPose: Partial<ArmPose>, seedWheelRad?: number) => void;
  onMoisture: (moisturePct: number) => void;
}

/**
 * Lightweight rosbridge_suite WebSocket client streaming /odom, /joint_states,
 * and /soil_moisture from Raspberry Pi 5 when connected.
 */
export class RosbridgeTwinClient {
  private ws: WebSocket | null = null;
  private callbacks: LiveTwinCallbacks;

  constructor(callbacks: LiveTwinCallbacks) {
    this.callbacks = callbacks;
  }

  connect(url: string): void {
    this.disconnect();
    try {
      this.callbacks.onStatusChange("connecting", `Connecting to ${url}...`);
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        this.callbacks.onStatusChange("connected", `Live Twin connected (${url})`);
        this.subscribe("/odometry/filtered", "nav_msgs/msg/Odometry");
        this.subscribe("/joint_states", "sensor_msgs/msg/JointState");
        this.subscribe("/soil_moisture", "std_msgs/msg/Float32");
      };

      ws.onmessage = (evt) => {
        try {
          const data = JSON.parse(String(evt.data));
          if (data.op !== "publish" || !data.msg) return;

          if (data.topic === "/odometry/filtered" && data.msg.pose?.pose) {
            const p = data.msg.pose.pose.position;
            const q = data.msg.pose.pose.orientation;
            const yaw = Math.atan2(
              2 * (q.w * q.z + q.x * q.y),
              1 - 2 * (q.y * q.y + q.z * q.z)
            );
            // Convert ROS (+X fwd, +Y left) -> Three.js (+X fwd, -Z left)
            this.callbacks.onOdom(Number(p.x) || 0, -(Number(p.y) || 0), yaw);
          } else if (data.topic === "/joint_states" && Array.isArray(data.msg.name)) {
            const names: string[] = data.msg.name;
            const pos: number[] = data.msg.position ?? [];
            const patch: Partial<ArmPose> = {};
            let seedRad: number | undefined;
            names.forEach((n, idx) => {
              const rad = Number(pos[idx] ?? 0);
              if (n === "arm_yaw_joint") patch.yawDeg = (rad * 180) / Math.PI;
              else if (n === "arm_shoulder_joint") patch.shoulderDeg = (rad * 180) / Math.PI;
              else if (n === "arm_elbow_joint") patch.elbowDeg = (rad * 180) / Math.PI;
              else if (n === "seed_metering_joint") seedRad = rad;
            });
            this.callbacks.onJointStates(patch, seedRad);
          } else if (data.topic === "/soil_moisture") {
            this.callbacks.onMoisture(Number(data.msg.data) || 0);
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onerror = () => {
        this.callbacks.onStatusChange("error", "WebSocket unreachable — using browser sim");
      };

      ws.onclose = () => {
        if (this.ws === ws) {
          this.ws = null;
          this.callbacks.onStatusChange("disconnected", "Disconnected — browser sim active");
        }
      };
    } catch {
      this.callbacks.onStatusChange("error", "Invalid ws:// URL — using browser sim");
    }
  }

  private subscribe(topic: string, type: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ op: "subscribe", topic, type }));
  }

  disconnect(): void {
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      old.close();
    }
    this.callbacks.onStatusChange("disconnected", "Disconnected — browser sim active");
  }
}
