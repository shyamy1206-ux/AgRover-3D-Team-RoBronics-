from glob import glob
import os
from setuptools import find_packages, setup

package_name = "agrover_nav_stack_c"

setup(
    name=package_name,
    version="0.1.0",
    packages=find_packages(exclude=["test"]),
    data_files=[
        ("share/ament_index/resource_index/packages", ["resource/" + package_name]),
        ("share/" + package_name, ["package.xml"]),
        (os.path.join("share", package_name, "config"), glob("config/*.yaml")),
        (os.path.join("share", package_name, "launch"), glob("launch/*.launch.py")),
    ],
    install_requires=["setuptools", "numpy"],
    zip_safe=True,
    maintainer="Agrover Team",
    maintainer_email="agrover@example.com",
    description="Agrover Stack C navigation (UKF + MPPI + mission coordinator) for Raspberry Pi 5.",
    license="Apache-2.0",
    tests_require=["pytest"],
    entry_points={
        "console_scripts": [
            "mission_coordinator = agrover_nav_stack_c.mission_coordinator:main",
        ],
    },
)
