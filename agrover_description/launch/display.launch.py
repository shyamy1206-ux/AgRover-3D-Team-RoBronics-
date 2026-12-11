"""Launch Agrover URDF visualization in RViz2 and optionally Gazebo Sim (gz-sim)."""

from launch import LaunchDescription
from launch.actions import DeclareLaunchArgument, IncludeLaunchDescription, RegisterEventHandler
from launch.conditions import IfCondition
from launch.event_handlers import OnProcessExit
from launch.launch_description_sources import PythonLaunchDescriptionSource
from launch.substitutions import (
    Command,
    FindExecutable,
    LaunchConfiguration,
    PathJoinSubstitution,
    PythonExpression,
)
from launch_ros.actions import Node
from launch_ros.parameter_descriptions import ParameterValue
from launch_ros.substitutions import FindPackageShare


def generate_launch_description() -> LaunchDescription:
    pkg_share = FindPackageShare("agrover_description")

    use_sim_arg = DeclareLaunchArgument(
        "use_sim",
        default_value="false",
        description="Launch Gazebo Sim (gz-sim) + gz_ros2_control when true.",
    )
    use_gui_arg = DeclareLaunchArgument(
        "use_gui",
        default_value="true",
        description="Launch joint_state_publisher_gui when use_sim is false.",
    )
    use_rviz_arg = DeclareLaunchArgument(
        "use_rviz",
        default_value="true",
        description="Launch RViz2 with Agrover display configuration.",
    )
    gz_world_arg = DeclareLaunchArgument(
        "gz_world",
        default_value="empty.sdf",
        description="Gazebo Sim world file.",
    )

    use_sim = LaunchConfiguration("use_sim")
    use_gui = LaunchConfiguration("use_gui")
    use_rviz = LaunchConfiguration("use_rviz")
    gz_world = LaunchConfiguration("gz_world")

    xacro_file = PathJoinSubstitution([pkg_share, "urdf", "agrover.urdf.xacro"])
    controllers_yaml = PathJoinSubstitution([pkg_share, "config", "agrover_controllers.yaml"])
    bridge_yaml = PathJoinSubstitution([pkg_share, "config", "gz_bridge.yaml"])
    rviz_config = PathJoinSubstitution([pkg_share, "rviz", "agrover.rviz"])

    robot_description_content = ParameterValue(
        Command(
            [
                FindExecutable(name="xacro"),
                " ",
                xacro_file,
                " ",
                "controllers_yaml:=",
                controllers_yaml,
            ]
        ),
        value_type=str,
    )

    robot_state_publisher = Node(
        package="robot_state_publisher",
        executable="robot_state_publisher",
        output="screen",
        parameters=[
            {
                "robot_description": robot_description_content,
                "use_sim_time": use_sim,
            }
        ],
    )

    joint_state_publisher_gui = Node(
        package="joint_state_publisher_gui",
        executable="joint_state_publisher_gui",
        condition=IfCondition(
            PythonExpression(["'", use_sim, "' == 'false' and '", use_gui, "' == 'true'"])
        ),
    )

    joint_state_publisher = Node(
        package="joint_state_publisher",
        executable="joint_state_publisher",
        condition=IfCondition(
            PythonExpression(["'", use_sim, "' == 'false' and '", use_gui, "' == 'false'"])
        ),
    )

    rviz2 = Node(
        package="rviz2",
        executable="rviz2",
        arguments=["-d", rviz_config],
        parameters=[{"use_sim_time": use_sim}],
        condition=IfCondition(use_rviz),
        output="screen",
    )

    gz_sim = IncludeLaunchDescription(
        PythonLaunchDescriptionSource(
            PathJoinSubstitution(
                [FindPackageShare("ros_gz_sim"), "launch", "gz_sim.launch.py"]
            )
        ),
        launch_arguments={"gz_args": ["-r ", gz_world]}.items(),
        condition=IfCondition(use_sim),
    )

    gz_spawn_entity = Node(
        package="ros_gz_sim",
        executable="create",
        arguments=[
            "-topic",
            "robot_description",
            "-name",
            "agrover",
            "-z",
            "0.05",
        ],
        condition=IfCondition(use_sim),
        output="screen",
    )

    gz_bridge = Node(
        package="ros_gz_bridge",
        executable="parameter_bridge",
        parameters=[{"config_file": bridge_yaml}],
        condition=IfCondition(use_sim),
        output="screen",
    )

    spawn_jsb = Node(
        package="controller_manager",
        executable="spawner",
        arguments=["joint_state_broadcaster", "--controller-manager", "/controller_manager"],
        condition=IfCondition(use_sim),
        output="screen",
    )

    spawn_arm_ctrl = Node(
        package="controller_manager",
        executable="spawner",
        arguments=["arm_trajectory_controller", "--controller-manager", "/controller_manager"],
        condition=IfCondition(use_sim),
        output="screen",
    )

    spawn_seed_ctrl = Node(
        package="controller_manager",
        executable="spawner",
        arguments=["seed_metering_controller", "--controller-manager", "/controller_manager"],
        condition=IfCondition(use_sim),
        output="screen",
    )

    spawn_controllers_after_entity = RegisterEventHandler(
        OnProcessExit(
            target_action=gz_spawn_entity,
            on_exit=[spawn_jsb, spawn_arm_ctrl, spawn_seed_ctrl],
        ),
        condition=IfCondition(use_sim),
    )

    return LaunchDescription(
        [
            use_sim_arg,
            use_gui_arg,
            use_rviz_arg,
            gz_world_arg,
            robot_state_publisher,
            joint_state_publisher_gui,
            joint_state_publisher,
            rviz2,
            gz_sim,
            gz_spawn_entity,
            gz_bridge,
            spawn_controllers_after_entity,
        ]
    )
