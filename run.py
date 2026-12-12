"""Start Toneleaf locally with the bundled trained models."""
from pathlib import Path
import shutil
import subprocess
from bundle import bundle

if __name__ == "__main__":
    root = Path(__file__).resolve().parent
    node = shutil.which("node")
    if not node:
        raise SystemExit("Install Node.js 24 LTS from https://nodejs.org and restart the terminal.")
    bundle()
    try:
        subprocess.run([node, "run.mjs"], cwd=root, check=True)
    except KeyboardInterrupt:
        pass
