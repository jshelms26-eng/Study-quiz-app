"""Run offline tests and build the Estudioso Lambda package. No AWS calls."""
import argparse
import base64
import hashlib
import io
from pathlib import Path
import subprocess
import tempfile
import zipfile


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--node", default="node", help="Path to Node.js 26")
    args = parser.parse_args()
    backend = Path(__file__).resolve().parents[1] / "backend"
    sources = {name: (backend / name).read_bytes() for name in ("index.mjs", "credits.mjs")}
    subprocess.run([args.node, "--test", "--test-reporter=spec", "auth.test.mjs", "credits.test.mjs", "../ops/analytics.test.mjs", "../ops/planner-ui.test.mjs", "../ops/workspace-ui.test.mjs"],
                   cwd=backend, check=True)
    if any((backend / name).read_bytes() != content for name, content in sources.items()):
        raise SystemExit("The source changed during testing. Run the checks again.")
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        for name, content in sources.items():
            entry = zipfile.ZipInfo(name)
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, content)
    data = buffer.getvalue()
    digest = hashlib.sha256(data)
    path = Path(tempfile.gettempdir()) / ("estudioso-" + digest.hexdigest() + ".zip")
    if not path.exists():
        with path.open("xb") as output:
            output.write(data)
    if path.read_bytes() != data:
        raise SystemExit("Unexpected contents at package destination.")
    print("Package", path)
    print("Lambda CodeSha256", base64.b64encode(digest.digest()).decode())


if __name__ == "__main__":
    main()
