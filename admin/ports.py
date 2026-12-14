"""Choose non-conflicting local ports. Never probe a remote machine."""
from contextlib import ExitStack
from pathlib import Path
import socket
import sys


def occupied():
    used = set()
    for name in ("tcp", "tcp6", "udp", "udp6"):
        path = Path("/proc/net") / name
        if path.exists():
            for line in path.read_text().splitlines()[1:]:
                used.add(int(line.split()[1].split(":")[1], 16))
    return used


def select_ports(exclude=()):
    used = occupied().union(exclude)
    ports = []
    with ExitStack() as held:
        for first in (443, 7880, 7881, 7882):
            for port in (first, *range(18000, 30000)):
                if port in used:
                    continue
                try:
                    with ExitStack() as trial:
                        for kind in (socket.SOCK_STREAM, socket.SOCK_DGRAM):
                            probe = trial.enter_context(socket.socket(socket.AF_INET, kind))
                            probe.bind(("0.0.0.0", port))
                        held.enter_context(trial.pop_all())
                except OSError:
                    continue
                used.add(port)
                ports.append(port)
                break
            else:
                raise RuntimeError("No unused local port")
    return ports


if __name__ == "__main__":
    print(*select_ports(map(int, sys.argv[1:])))
