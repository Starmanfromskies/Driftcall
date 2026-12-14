"""Linux-only checks. No privilege, service changes or external connections."""
from contextlib import ExitStack
from pathlib import Path
import socket
import subprocess
import tempfile
import unittest

from ports import select_ports


class InstallerTests(unittest.TestCase):
    def test_existing_services(self):
        with ExitStack() as stack:
            for port, kind in [(7880, socket.SOCK_STREAM), (7881, socket.SOCK_STREAM),
                               (7882, socket.SOCK_DGRAM), (18000, socket.SOCK_STREAM)]:
                sock = stack.enter_context(socket.socket(socket.AF_INET, kind))
                sock.bind(("127.0.0.1", port))
                if kind == socket.SOCK_STREAM:
                    sock.listen()
            before = stack.enter_context(socket.create_connection(sock.getsockname(), 2))
            peer = stack.enter_context(sock.accept()[0])
            peer.settimeout(2)
            chosen = select_ports([443, 18001])
            self.assertEqual(len(set(chosen)), 4)
            self.assertNotIn(select_ports(chosen, True)[0], chosen)
            self.assertTrue(all(18002 <= port < 30000 for port in chosen))
            before.sendall(b"still connected")
            self.assertEqual(peer.recv(100), b"still connected")
            print("Selected with defaults and SSH reserved:", chosen)

    def test_units(self):
        script = Path(__file__).with_name("prepare-node.sh").read_text()
        units = script.split("step units\n")[1].split("step activation\n")[0]
        with tempfile.TemporaryDirectory() as work:
            folder = Path(work)
            (folder / "runtime/bin").mkdir(parents=True)
            (folder / "server").mkdir()
            for binary in ["runtime/bin/node", "livekit-server"]:
                (folder / binary).symlink_to("/usr/bin/true")
            for name in ["tls.key", "livekit.yaml", "service.env"]:
                (folder / name).touch()
            subprocess.run(["bash", "-ec", "base=$PWD\n" + units], cwd=work, check=True)
            files = list(folder.glob("lucid-*"))
            self.assertEqual(len(files), 4)
            subprocess.run(["systemd-analyze", "verify", *files], cwd=work, check=True)


if __name__ == "__main__":
    unittest.main()
