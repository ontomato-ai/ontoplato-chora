#!/usr/bin/env python3
"""Run macOS Edge with Playwright pipes, independent of updater stdio lifetime."""
import os
import selectors
import subprocess
import sys

EDGE = "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"


def main() -> int:
    # Playwright speaks CDP on fd 3/4. EdgeUpdater can inherit stdout/stderr
    # long after Edge exits. Relay output while the browser itself is alive.
    with subprocess.Popen(
        [EDGE, *sys.argv[1:]], pass_fds=(3, 4), stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE, stderr=subprocess.PIPE,
    ) as edge, selectors.DefaultSelector() as events:
        os.close(3)
        os.close(4)
        assert edge.stdout and edge.stderr
        events.register(edge.stdout, selectors.EVENT_READ, sys.stdout.buffer)
        events.register(edge.stderr, selectors.EVENT_READ, sys.stderr.buffer)
        while edge.poll() is None:
            for key, _ in events.select(0.1):
                block = os.read(key.fd, 65536)
                if block:
                    key.data.write(block)
                    key.data.flush()
                else:
                    events.unregister(key.fd)
        return edge.wait()


if __name__ == "__main__":
    sys.exit(main())
