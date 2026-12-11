"""Launch Stack C navigation on Agrover: UKF sensor fusion, Nav2 MPPI, and mission coordinator."""

from launch import LaunchDescription
from launch.actions import DeclareLaunchArgument, IncludeLaunchDescription
from launch.conditions import IfCondition
from launch.launch_description_sources import PythonLaunchDescriptionSource
from launch.substitutions import LaunchConfiguration, PathJoinSubstitution
from launch_ros.actions import Node
from launch_ros.substitutions import FindPackageShare


def generate_launch_description() -> LaunchDescription:
    pkg_share = FindPackageShare("agrover_nav_stack_c")

    use_sim_time_arg = DeclareLaunchArgument(
        "use_sim_time",
        default_value="false",
        description="Use Gazebo /clock simulation time.",
    )
    run_mission_arg = DeclareLaunchArgument(
        "run_mission",
        default_value="true",
        description="Start the autonomous row-inspection mission coordinator node.",
    )
    gps_topic_arg = DeclareLaunchArgument(
        "gps_topic",
        default_value="/gps/fix",
        description="Input NavSatFix topic (e.g., /gps/fix for u-blox NEO-M8N or /gnss/fix in gz-sim).",
    )

    use_sim_time = LaunchConfiguration("use_sim_time")
    run_mission = LaunchConfiguration("run_mission")
    gps_topic = LaunchConfiguration("gps_topic")

    ukf_params = PathJoinSubstitution([pkg_share, "config", "ukf_params.yaml"])
    nav2_params = PathJoinSubstitution([pkg_share, "config", "nav2_mppi_params.yaml"])
    mission_params = PathJoinSubstitution([pkg_share, "config", "mission_waypoints.yaml"])

    ukf_local = Node(
        package="robot_localization",
        executable="ukf_node",
        name="ukf_local_node",
        output="screen",
        parameters=[ukf_params, {"use_sim_time": use_sim_time}],
        remappings=[("odometry/filtered", "/odometry/local")],
    )

    navsat_transform = Node(
        package="robot_localization",
        executable="navsat_transform_node",
        name="navsat_transform_node",
        output="screen",
        parameters=[ukf_params, {"use_sim_time": use_sim_time}],
        remappings=[
            ("imu", "/imu/data"),
            ("gps/fix", gps_topic),
            ("odometry/filtered", "/odometry/filtered"),
            ("odometry/gps", "/odometry/gps"),
        ],
    )

    ukf_global = Node(
        package="robot_localization",
        executable="ukf_node",
        name="ukf_global_node",
        output="screen",
        parameters=[ukf_params, {"use_sim_time": use_sim_time}],
    )

    nav2_bringup = IncludeLaunchDescription(
        PythonLaunchDescriptionSource(
            PathJoinSubstitution(
                [FindPackageShare("nav2_bringup"), "launch", "navigation_launch.py"]
            )
        ),
        launch_arguments={
            "use_sim_time": use_sim_time,
            "params_file": nav2_params,
        }.items(),
    )

    mission_coordinator = Node(
        package="agrover_nav_stack_c",
        executable="mission_coordinator",
        name="mission_coordinator",
        output="screen",
        parameters=[mission_params, {"use_sim_time": use_sim_time}],
        condition=IfCondition(run_mission),
    )

    return LaunchDescription(
        [
            use_sim_time_arg,
            run_mission_arg,
            gps_topic_arg,
            ukf_local,
            navsat_transform,
            ukf_global,
            nav2_bringup,
            mission_coordinator,
        ]
    )
