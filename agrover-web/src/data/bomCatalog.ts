import { BomComponentInfo, ComponentId } from "../types/agrover";

export interface AssemblyStepInfo {
  step: number;
  title: string;
  summary: string;
  fasteners: string;
}

export const ASSEMBLY_STEPS: AssemblyStepInfo[] = [
  {
    step: 1,
    title: "Step 1 — 2020 Aluminum Frame",
    summary:
      "450 × 240 × 140 mm T-slot aluminum extrusions, corner L-gussets, and weatherproof electronics deck.",
    fasteners: "24× M5×10 mm T-nuts + corner gussets, 8× M4×10 mm plate bolts",
  },
  {
    step: 2,
    title: "Step 2 — 4WD Drivetrain & Tires",
    summary:
      "4× OG555 12V 100RPM motors in PETG rail mounts, 4× OE-37 encoders, 4× 135×55 mm tires (< 2.5 PSI), and 2× Cytron MDD10A drivers.",
    fasteners: "24× M3×8 mm motor faceplate bolts, 16× M4×12 mm 2020 clamp bolts, 4× 6 mm hex hubs",
  },
  {
    step: 3,
    title: "Step 3 — Power & Safety Rails",
    summary:
      "12.8V 20Ah LiFePO4 pack in low-CoG tray, 30A fuse block, 5V/5A buck, 6V/10A UBEC, XT60 harness, and top red E-Stop.",
    fasteners: "6× M4×10 mm tray flange bolts, 2× 25 mm nylon battery cinch straps",
  },
  {
    step: 4,
    title: "Step 4 — Compute, MCU & Nav Sensors",
    summary:
      "Raspberry Pi 5 (8GB) + Active Cooler + 64GB SD, ESP32-S3 DevKitC-1, BNO085 IMU at CoM, NEO-M8N GNSS mast, front/rear JSN-SR04T.",
    fasteners: "8× M2.5×10 mm standoffs (Pi 5 & BNO085), ESP32 snap cradle, 4× M3 sensor brackets",
  },
  {
    step: 5,
    title: "Step 5 — Stepper-Metered Seed Hopper",
    summary:
      "PETG gravity hopper (110×110 → 36×36 mm), NEMA 17 + TMC2209, 54 mm 8-pocket metering wheel (0.4 mm clearance), furrow opener, and IR drop sensor.",
    fasteners: "4× M3×10 mm NEMA 17 bolts (31 mm pitch), 2× M3 IR sensor retention screws",
  },
  {
    step: 6,
    title: "Step 6 — 3-DOF Inspection Arm & End-Effector",
    summary:
      "Base yaw, shoulder & elbow links with 3× DS3225 25 kg·cm servos + PCA9685, RS485 soil probe (x=+100 mm), and front-tip Pi Camera 3 (x=+125 mm).",
    fasteners: "6× M4×12 mm base bolts, 12× M3×8 mm servo/25T horn screws, 4× M2×6 mm PiCam bolts",
  },
  {
    step: 7,
    title: "Step 7 — Wiring Harness & Bus Overlay",
    summary:
      "Color-coded 3D harness: 12V Power (Red), 5V/6V Logic & Servo Rails (Orange), I2C/SPI/UART Sensor Bus (Blue), RS485 Modbus (Green).",
    fasteners: "Internal arm truss cable ducts + zip-tie slots on electronics_plate.stl",
  },
];

export const BOM_CATALOG: Record<ComponentId, BomComponentInfo> = {
  frame_2020: {
    id: "frame_2020",
    name: "2020 T-Slot Aluminum Extrusion Frame + Enclosure",
    category: "Chassis & Mobility",
    qty: "1 set",
    costInr: 3200,
    assemblyStep: 1,
    specs: "450 × 240 × 140 mm body, 85 mm ground clearance, IP54 electronics cover",
    role: "Rigid modular chassis backbone supporting drivetrain, battery, hopper, and arm.",
    mountingSpec:
      "12× 2020 aluminum rails joined by M5×10 mm T-slot gussets; electronics_plate.stl (PETG, 4 mm thick) bolted via 8× M4×10 mm T-nuts.",
    wiringSpec: "Common chassis ground bond to 12.8V battery negative star terminal.",
  },
  wheels_4wd: {
    id: "wheels_4wd",
    name: "Wide Low-Pressure Off-Road Tires + 6 mm Hex Hubs",
    category: "Chassis & Mobility",
    qty: "4×",
    costInr: 2200,
    assemblyStep: 2,
    specs: "135 mm dia × 55 mm width, 360 mm track width, 310 mm wheelbase (< 2.5 PSI)",
    role: "Distributes rover mass across soil beds without compacting seed furrows.",
    mountingSpec:
      "Pressed onto 6 mm D-bore aluminum hex hub couplers locked with M4 set-screw onto OG555 output shafts.",
    wiringSpec: "Mechanical assembly only (no electrical wiring).",
  },
  og555_motors: {
    id: "og555_motors",
    name: "Pro-Range OG555 12V 100RPM Metal-Gear Motors",
    category: "Drivetrain",
    qty: "4×",
    costInr: 5600,
    assemblyStep: 2,
    specs: "37 mm metal gearbox, 12V DC, 100 RPM, high torque",
    role: "Provides 4WD skid-steer propulsion across soft tilled soil and side slopes.",
    mountingSpec:
      "6× M3×8 mm bolts on 31 mm BCD into motor_mount_og555.stl (PETG 40% gyroid); clamp bolted to 2020 bottom rail with 4× M4×12 mm T-nuts.",
    wiringSpec: "16 AWG Red/Black motor leads → Cytron MDD10A M1A/M1B (Left) & M2A/M2B (Right).",
  },
  oe37_encoders: {
    id: "oe37_encoders",
    name: "OE-37 Quadrature Magnetic Encoders",
    category: "Drivetrain",
    qty: "4×",
    costInr: 2000,
    assemblyStep: 2,
    specs: "Dual-channel A/B quadrature pulses, 5V logic, rear-shaft mounted",
    role: "Measures individual wheel RPM and publishes /odom velocity for UKF fusion.",
    mountingSpec:
      "Factory rear-shaft press-fit magnetic disc + PCB seated inside motor_mount_og555.stl rear 37.2 mm split-clamp cradle.",
    wiringSpec: "5V/GND + Ch A/B → ESP32-S3 PCNT GPIO 4/5 (FL), 6/7 (FR), 15/16 (RL), 17/18 (RR).",
  },
  mdd10a_drivers: {
    id: "mdd10a_drivers",
    name: "Cytron MDD10A Dual-Channel 10A Motor Drivers",
    category: "Drivetrain",
    qty: "2×",
    costInr: 2800,
    assemblyStep: 2,
    specs: "Dual 10A continuous (30A peak), 5–30V, sign-magnitude PWM",
    role: "Drives left-side and right-side OG555 motor pairs from ESP32-S3 PWM.",
    mountingSpec:
      "4× M3×10 mm screws per board on electronics_plate.stl 6 mm standoffs (77.5 × 55.0 mm spacing).",
    wiringSpec: "12V Power from 30A fuse/E-Stop; PWM1/DIR1 & PWM2/DIR2 → ESP32-S3 GPIO 9–12.",
  },
  lifepo4_battery: {
    id: "lifepo4_battery",
    name: "12.8V 20Ah LiFePO4 Battery Pack + Low-CG Tray",
    category: "Power & Safety",
    qty: "1×",
    costInr: 6800,
    assemblyStep: 3,
    specs: "256 Wh 4S LiFePO4, 181×167×77 mm flat orientation, low CoM",
    role: "Provides 4+ hours field endurance while keeping center of gravity low.",
    mountingSpec:
      "Laid flat in battery_tray_lifepo4.stl (PETG, 183×169 mm pocket) hung 12 mm below rails via 6× M4×10 mm bolts + 2× 25 mm Velcro straps.",
    wiringSpec: "XT60 main output → 30A inline blade fuse → Industrial E-Stop contactor.",
  },
  power_rails: {
    id: "power_rails",
    name: "30A Fuse, 5V/5A Buck, 6V/10A UBEC & XT60 Harness",
    category: "Power & Safety",
    qty: "1 set",
    costInr: 1850,
    assemblyStep: 3,
    specs: "12.8V → 5.1V/5A Pi5 USB-C PD + 6.0V/10A Servo UBEC + 30A blade fuse",
    role: "Regulates clean isolated power for Pi 5, ESP32-S3, sensors, and servos.",
    mountingSpec:
      "Secured to underside/side ribs of electronics_plate.stl using M3 zip-tie slots and VHB foam pad.",
    wiringSpec: "12V Bus (Red) → 5V Buck (Pi 5 + ESP32-S3) & 6V/10A UBEC (PCA9685 V+ rail).",
  },
  estop_button: {
    id: "estop_button",
    name: "Industrial Latching Mushroom E-Stop + Contactor",
    category: "Power & Safety",
    qty: "1×",
    costInr: 650,
    assemblyStep: 3,
    specs: "22 mm NC mushroom head, 20A hardware cutoff + MCU interrupt",
    role: "Immediately cuts drive/actuator motion in field or test emergencies.",
    mountingSpec:
      "22 mm panel cutout on rear-top enclosure deck, secured with threaded collar nut.",
    wiringSpec: "Main NC contacts in series with 12V Drive/Servo bus; Aux NC → ESP32-S3 GPIO 1 (pull-up).",
  },
  rpi5: {
    id: "rpi5",
    name: "Raspberry Pi 5 (8GB RAM) + Active Cooler + 64GB SD",
    category: "Compute & MCU",
    qty: "1×",
    costInr: 8900,
    assemblyStep: 4,
    specs: "Quad-core Cortex-A76 @ 2.4 GHz, 8GB RAM, 64GB A2 microSD, ROS 2 Stack C",
    role: "Runs ROS 2 Nav2 MPPI controller, UKF sensor fusion, camera CV, and mission logs.",
    mountingSpec:
      "4× M2.5×10 mm bolts onto electronics_plate.stl 6 mm standoffs (58.0 × 49.0 mm spacing); ventilation cutout beneath.",
    wiringSpec: "5.1V/5A USB-C PD power; USB-C ↔ ESP32-S3; CSI-0 ↔ Pi Camera 3; I2C-1 (GPIO 2/3) ↔ BNO085/PCA9685.",
  },
  esp32_s3: {
    id: "esp32_s3",
    name: "ESP32-S3 DevKitC-1 Real-Time Controller",
    category: "Compute & MCU",
    qty: "1×",
    costInr: 950,
    assemblyStep: 4,
    specs: "Dual-core LX7 @ 240 MHz, hardware quadrature PCNT, micro-ROS bridge",
    role: "Executes deterministic wheel PID, encoder counting, TMC2209 step pulses & E-Stop.",
    mountingSpec:
      "Seated in electronics_plate.stl 8 mm elevated snap cradle (69.4 × 25.8 mm pocket clearing 2.54 mm underside headers).",
    wiringSpec: "USB-UART ↔ Raspberry Pi 5; GPIO 9–12 → Cytron MDD10A; GPIO 21/38 → TMC2209 STEP/DIR.",
  },
  bno085_imu: {
    id: "bno085_imu",
    name: "SmartElex BNO085 9-DOF Fusion IMU",
    category: "Navigation Sensors",
    qty: "1×",
    costInr: 2400,
    assemblyStep: 4,
    specs: "9-DOF accelerometer/gyro/magnetometer, centered at Rover CoM (0,0,0)",
    role: "Measures yaw, pitch/roll slope, and angular rate for UKF slip rejection.",
    mountingSpec:
      "4× M2.5×8 mm bolts on electronics_plate.stl center standoffs (20.0 × 16.0 mm) aligned with +X arrow at CoM.",
    wiringSpec: "3.3V/GND + I2C SDA/SCL (0x4A) → Raspberry Pi 5 GPIO 2/3 (or Qwiic bus).",
  },
  neo_m8n_gnss: {
    id: "neo_m8n_gnss",
    name: "u-blox NEO-M8N GNSS Receiver + Mast",
    category: "Navigation Sensors",
    qty: "1×",
    costInr: 1850,
    assemblyStep: 4,
    specs: "72-channel GPS/GLONASS/Galileo, 5 Hz /gps/fix, ceramic patch antenna",
    role: "Provides global field coordinates fused via navsat_transform_node + UKF.",
    mountingSpec:
      "PETG mast clamp bolted with 2× M4×10 mm T-nuts onto rear-left 2020 top rail (clear of hopper top).",
    wiringSpec: "5V/GND + UART TX/RX (38400 baud) → Raspberry Pi 5 UART0 (GPIO 14/15).",
  },
  ultrasonic_sensors: {
    id: "ultrasonic_sensors",
    name: "JSN-SR04T Waterproof Ultrasonic Sensors",
    category: "Navigation Sensors",
    qty: "2×",
    costInr: 900,
    assemblyStep: 4,
    specs: "IP67 sealed 40 kHz transducer, 0.25–4.5 m range, front & rear bumper",
    role: "Detects row obstacles and populates Nav2 local costmap collision layer.",
    mountingSpec:
      "22 mm transducer heads press-fit into front/rear 2020 rail brackets; driver PCBs inside enclosure.",
    wiringSpec: "5V/GND + TRIG/ECHO (with 1k/2k divider) → ESP32-S3 GPIO 39/40 (Front) & 41/42 (Rear).",
  },
  seed_hopper: {
    id: "seed_hopper",
    name: "PETG Gravity-Fed Seed Hopper Funnel & Housing",
    category: "Precision Seeder",
    qty: "1×",
    costInr: 850,
    assemblyStep: 5,
    specs: "110×110 mm top to 36×36 mm outlet, 95 mm height, 2.8 mm PETG wall",
    role: "Stores seeds and funnels them cleanly into the 8-pocket metering chamber.",
    mountingSpec:
      "Printed in PETG (0.2 mm layer, 40% gyroid); mounted on rear top 2020 crossbars aligned over chute opening.",
    wiringSpec: "Passive mechanical body (houses NEMA 17 flange and IR drop sensor slot).",
  },
  nema17_tmc2209: {
    id: "nema17_tmc2209",
    name: "NEMA 17 Stepper Motor + TMC2209 Silent Driver",
    category: "Precision Seeder",
    qty: "1×",
    costInr: 1450,
    assemblyStep: 5,
    specs: "42×42 mm 1.8° stepper, 22 mm pilot bore, 31 mm M3 flange, 256-microstep",
    role: "Indexes the metering wheel by 45° per seed drop synchronized to travel distance.",
    mountingSpec:
      "4× M3×8 mm SHCS inserted through open +Y bore into counterbored hopper flange (31 mm square pitch).",
    wiringSpec: "12V VMOT + 5V VIO; STEP/DIR/EN → ESP32-S3 GPIO 21/38/47; 4-pin coil → NEMA 17.",
  },
  metering_wheel: {
    id: "metering_wheel",
    name: "8-Pocket Rotary Seed Metering Wheel",
    category: "Precision Seeder",
    qty: "1×",
    costInr: 250,
    assemblyStep: 5,
    specs: "54 mm OD × 18 mm thick PETG, 0.4 mm radial clearance, 5.2 mm D-bore, 8× Ø6.5×5 mm pockets",
    role: "Singulates individual seeds and drops one per 45° step into the chute.",
    mountingSpec:
      "Slips axially from open +Y housing end onto NEMA 17 5 mm D-shaft (0.4 mm radial bore clearance).",
    wiringSpec: "Driven mechanically by NEMA 17 D-shaft.",
  },
  optical_drop_sensor: {
    id: "optical_drop_sensor",
    name: "Optical IR Seed-Drop Verification Sensor",
    category: "Precision Seeder",
    qty: "1×",
    costInr: 350,
    assemblyStep: 5,
    specs: "Slotted IR photo-interrupter across 26×17.6 mm drop chute",
    role: "Confirms every physical seed drop and detects hopper bridging/empty faults.",
    mountingSpec:
      "Emitter & receiver PCBs slide into dual 15.5×2.2 mm chute slot mounts locked with M3 retention screws.",
    wiringSpec: "5V/GND + Digital DO interrupt → ESP32-S3 GPIO 48 (hardware rising-edge ISR).",
  },
  furrow_opener: {
    id: "furrow_opener",
    name: "Chute & Steel-Tipped Furrow Opener Shoe",
    category: "Precision Seeder",
    qty: "1×",
    costInr: 750,
    assemblyStep: 5,
    specs: "25 mm depth V-opener mounted directly beneath seed-drop chute",
    role: "Slices a clean shallow furrow in tilled soil ahead of seed placement.",
    mountingSpec:
      "Bolted via 2× M4×12 mm bolts onto rear bottom 2020 rail directly inline beneath chute exit.",
    wiringSpec: "Passive ground-engaging steel/PETG assembly.",
  },
  ds3225_arm: {
    id: "ds3225_arm",
    name: "3-DOF Inspection Arm (3× DS3225 25 kg·cm Servos)",
    category: "3-DOF Inspection Arm",
    qty: "3×",
    costInr: 3900,
    assemblyStep: 6,
    specs: "40×20×40.5 mm servos, 25T CNC horn, 130 mm upper + 120 mm forearm PETG links",
    role: "Positions soil probe and sweeps Pi Camera 3 vertically (60→320 mm) across crops.",
    mountingSpec:
      "arm_base_mount.stl bolted to front 2020 rails (6× M4×12 mm); DS3225 flanges use 4× M3×10 mm; 25T horns use 4× M3×8 mm on 14 mm PCD.",
    wiringSpec: "3-wire PWM cables routed inside upper/forearm twin spar channels → PCA9685 Ch 0 (Yaw), Ch 1 (Shoulder), Ch 2 (Elbow).",
  },
  pca9685_driver: {
    id: "pca9685_driver",
    name: "PCA9685 16-Channel 12-Bit PWM Servo Driver",
    category: "3-DOF Inspection Arm",
    qty: "1×",
    costInr: 350,
    assemblyStep: 6,
    specs: "I2C bus @ 50 Hz, isolated 6V/10A UBEC servo power terminal",
    role: "Generates jitter-free PWM signals for the three DS3225 arm servos.",
    mountingSpec:
      "4× M2.5×8 mm standoffs beside arm_base_mount.stl inside front electronics bay.",
    wiringSpec: "6V UBEC → V+ terminal; 3.3V/GND + I2C SDA/SCL (0x40) → Raspberry Pi 5 I2C-1.",
  },
  soil_probe: {
    id: "soil_probe",
    name: "RS485 Stainless-Steel Soil Moisture & Temp Probe",
    category: "3-DOF Inspection Arm",
    qty: "1×",
    costInr: 3800,
    assemblyStep: 6,
    specs: "IP68 Modbus-RTU RS485, 8 mm collar at x=+100 mm (25 mm behind camera), 0–100% VWC",
    role: "Dipped into soil beds at waypoints without blocking Pi Camera 3 bottom-to-top scans.",
    mountingSpec:
      "Clamped inside forearm Ø 8.2 mm split-clamp collar (x=+100 mm) with M3×12 mm pinch screw.",
    wiringSpec: "12V Power + RS485 A+/B- (Green bus) routed through arm channels → Pi 5 USB-RS485 adapter (9600 8N1).",
  },
  pi_cam_v3: {
    id: "pi_cam_v3",
    name: "Raspberry Pi Camera Module 3 (12MP HDR)",
    category: "3-DOF Inspection Arm",
    qty: "1×",
    costInr: 3200,
    assemblyStep: 6,
    specs: "Sony IMX708 12MP PDAF, 66° HFOV, forward-facing at forearm tip (x=+125 mm)",
    role: "Streams live imagery during 60→320 mm vertical scans for stem/leaf/pest detection.",
    mountingSpec:
      "Mounted at forearm tip (25×24 mm plate) via 4× M2×6 mm screws (21.0×12.5 mm pitch); CSI ribbon passes through rear slot.",
    wiringSpec: "500 mm 15-to-22-pin FPC CSI ribbon routed through arm channels → Raspberry Pi 5 CAM/DISP 0.",
  },
};

export const BOM_LIST: BomComponentInfo[] = Object.values(BOM_CATALOG);
export const BOM_TOTAL_INR = BOM_LIST.reduce((acc, item) => acc + item.costInr, 0);
