#!/usr/bin/env python3
"""Read-only preflight for an authorized local Linux Compose operator."""
import argparse
import json
import os
from pathlib import Path
import shutil
import socket
import stat
import subprocess
import sys


class Blocked(Exception):
    pass


def require(condition, code):
    if not condition:
        raise Blocked(code)


def run(args, cwd):
    try:
        p = subprocess.run(args, cwd=cwd, stdin=subprocess.DEVNULL,
                           stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                           text=True, timeout=30, check=False)
    except (OSError, subprocess.SubprocessError):
        raise Blocked("DOCKER_UNAVAILABLE") from None
    require(p.returncode == 0, "DOCKER_COMMAND_FAILED")
    return p.stdout


def memory_available():
    for line in Path("/proc/meminfo").read_text().splitlines():
        if line.startswith("MemAvailable:"):
            return int(line.split()[1]) * 1024
    raise Blocked("MEMORY_UNKNOWN")


def check(root, min_memory, min_disk):
    require(sys.platform.startswith("linux"), "LINUX_REQUIRED")
    env = root / ".env"
    require(env.is_file() and not env.is_symlink(), "PRIVATE_ENV_REQUIRED")
    s = env.stat()
    require(s.st_uid == os.getuid() and stat.S_IMODE(s.st_mode) == 0o600, "PRIVATE_ENV_PERMISSIONS")
    endpoint = os.environ.get("DOCKER_HOST") or run(
        ["docker", "context", "inspect", "--format", "{{.Endpoints.docker.Host}}"], root
    ).strip()
    require(endpoint.startswith("unix://"), "LOCAL_DOCKER_REQUIRED")
    version = run(["docker", "compose", "version", "--short"], root).strip()
    # Docker supports both Compose v2 and v5 under the same CLI/spec.
    major = version.lstrip("v").split(".")[0]
    require(major in {"2", "5"}, "SUPPORTED_COMPOSE_REQUIRED")
    config = json.loads(run(["docker", "compose", "config", "--format", "json"], root))
    require(config.get("name") == "sims-mod-health-registry", "PROJECT_SCOPE")
    services = config["services"]
    require(not services["db"].get("ports"), "DATABASE_EXPOSED")
    require("network_mode" not in services["api"] and "network_mode" not in services["db"], "UNEXPECTED_NETWORK_MODE")
    ports = services["api"].get("ports", [])
    require(len(ports) == 1 and ports[0].get("host_ip") == "127.0.0.1" and int(ports[0].get("target", 0)) == 8000, "API_MUST_BIND_LOOPBACK")
    port = int(ports[0]["published"])
    require(1024 <= port <= 65535, "PORT_OUT_OF_RANGE")
    # Initial deployment only: an occupied port must be reviewed, not taken over.
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
            listener.bind(("127.0.0.1", port))
    except OSError:
        raise Blocked("LOCAL_PORT_OCCUPIED") from None
    available = memory_available()
    root_dir = run(["docker", "info", "--format", "{{.DockerRootDir}}"], root).strip()
    require(root_dir.startswith("/"), "DOCKER_DISK_UNKNOWN")
    try:
        disk = shutil.disk_usage(root_dir).free
    except OSError:
        raise Blocked("DOCKER_DISK_UNREADABLE") from None
    require(available >= min_memory * 1024**2, "MEMORY_BUDGET")
    require(disk >= min_disk * 1024**2, "DISK_BUDGET")
    return {"status": "ready_for_initial_local_install", "compose_major": int(major),
            "loopback_only": True, "database_unpublished": True, "port": port,
            "available_memory_mib": available // 1024**2, "docker_free_mib": disk // 1024**2,
            "minimum_memory_mib": min_memory, "minimum_disk_mib": min_disk}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--min-memory-mib", type=int, required=True)
    parser.add_argument("--min-disk-mib", type=int, required=True)
    args = parser.parse_args()
    try:
        require(args.min_memory_mib > 0 and args.min_disk_mib > 0, "INVALID_BUDGET")
        print(json.dumps(check(Path(__file__).resolve().parents[1], args.min_memory_mib, args.min_disk_mib), sort_keys=True))
    except Blocked as error:
        print(json.dumps({"status": "blocked", "code": str(error)}))
        raise SystemExit(1)
    except (OSError, ValueError, KeyError, TypeError):
        # Do not log resolved Compose configuration or environment secrets.
        print(json.dumps({"status": "blocked", "code": "HOST_INSPECTION_FAILED"}))
        raise SystemExit(1)


if __name__ == "__main__":
    main()
