"""Create a static frontend staging directory without backend source or secrets."""
import argparse
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parents[1]
FILES = ("index.html", "app.js", "style.css", "workspace.css")

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("destination", help="New output directory outside the source repository")
    args = parser.parse_args()
    dest = Path(args.destination).resolve()
    if dest == ROOT or ROOT in dest.parents or dest.exists():
        raise SystemExit("Choose a new output directory outside the repository.")
    for name in FILES:
        source = ROOT / name
        if not source.is_file() or source.is_symlink():
            raise SystemExit("Missing or unsafe frontend file: " + name)
    dest.mkdir(parents=True)
    for name in FILES:
        shutil.copyfile(ROOT / name, dest / name)
    print("Static frontend staged:", dest)
    print("No backend, API route, deployment package, or credential files copied.")

if __name__ == "__main__":
    main()
