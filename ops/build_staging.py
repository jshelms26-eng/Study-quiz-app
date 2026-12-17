"""Build a tested, isolated staging candidate. No AWS calls or deployment."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
FRONT = ("index.html", "app.js", "style.css", "workspace.css")
BACK = ("backend/index.mjs", "backend/credits.mjs")
TESTS = ("backend/auth.test.mjs", "backend/credits.test.mjs",
         "ops/analytics.test.mjs", "ops/planner-ui.test.mjs", "ops/workspace-ui.test.mjs")
# Public resource identifiers only; never put credentials or provider keys here.
BASELINE = {
    "userPoolId": "us-east-2_cdV52773x",
    "appClientId": "3rnfhleib6217ns4gdoit1edb1",
    "identityPoolId": "us-east-2:bfaeb922-43f1-40ac-a3d9-0eb7302c5595",
    "authDomain": "https://us-east-2cdv52773x.auth.us-east-2.amazoncognito.com",
    "lambdaUrl": "https://wduwdecn3h7o6w62qlfnnjc7ka0dpxmf.lambda-url.us-east-2.on.aws/",
    "userTable": "EstudiosoUserData",
    "creditTable": "estudioso-credits",
}
PATTERNS = {
    "userPoolId": r"us-east-2_[A-Za-z0-9]+",
    "appClientId": r"[a-z0-9]{10,128}",
    "identityPoolId": r"us-east-2:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}",
    "authDomain": r"https://[a-z0-9][a-z0-9-]*\.auth\.us-east-2\.amazoncognito\.com",
    "lambdaUrl": r"https://[a-z0-9]+\.lambda-url\.us-east-2\.on\.aws/",
    "userTable": r"[A-Za-z0-9_.-]{3,255}",
    "creditTable": r"[A-Za-z0-9_.-]{3,255}",
}
# Restrict substitutions to their existing source files; never scan arbitrary files.
TARGETS = {
    "userPoolId": ("index.html", "app.js", "backend/index.mjs", "backend/auth.test.mjs"),
    "appClientId": ("index.html", "backend/index.mjs", "backend/auth.test.mjs"),
    "identityPoolId": ("app.js",),
    "authDomain": ("index.html",),
    "lambdaUrl": ("app.js",),
    "userTable": ("app.js",),
    "creditTable": ("backend/index.mjs", "backend/credits.mjs"),
}

def validate_config(config):
    if not isinstance(config, dict) or set(config) != set(BASELINE):
        raise ValueError("Expected exactly the seven staging resource identifiers.")
    for key, pattern in PATTERNS.items():
        value = config[key]
        if not isinstance(value, str) or not re.fullmatch(pattern, value):
            raise ValueError("Invalid staging identifier: " + key)
        if value.lower() == BASELINE[key].lower() or any(old.lower() in value.lower() for old in BASELINE.values()):
            raise ValueError("Production identifier is not allowed in staging: " + key)
    if config["userTable"] == config["creditTable"]:
        raise ValueError("Staging data and credit tables must be distinct.")
    return config

def render_sources(root, config):
    validate_config(config)
    # A source refactor must update this mapping explicitly, rather than silently
    # retaining a production endpoint.
    for key, paths in TARGETS.items():
        old, new = BASELINE[key], config[key]
        for path in paths:
            p = root / path
            text = p.read_text(encoding="utf-8")
            if old not in text:
                raise ValueError("Expected source identifier missing: " + key + " in " + path)
            p.write_text(text.replace(old, new), encoding="utf-8")
    for name in FRONT + BACK + TESTS:
        text = (root / name).read_text(encoding="utf-8")
        if any(old in text for old in BASELINE.values()):
            raise ValueError("Production identifier remains in staging source: " + name)

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def write_zip(path, root, names):
    with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_DEFLATED) as z:
        for name in names:
            entry = zipfile.ZipInfo(name)
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            z.writestr(entry, (root / name).read_bytes(), compress_type=zipfile.ZIP_DEFLATED)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--node", default="node")
    args = parser.parse_args()
    config = validate_config(json.loads(args.config.read_text(encoding="utf-8")))
    dest = args.output.resolve()
    if dest.exists() or ROOT == dest or ROOT in dest.parents:
        raise SystemExit("Choose a new output directory outside the repository.")
    commit = subprocess.check_output(["git","rev-parse","HEAD"],cwd=ROOT,text=True).strip()
    if not re.fullmatch(r"[0-9a-f]{40}",commit):
        raise SystemExit("Cannot determine source revision.")
    if subprocess.check_output(["git","status","--porcelain","--untracked-files=no"],cwd=ROOT,text=True).strip():
        raise SystemExit("Tracked source must be clean before packaging.")
    with tempfile.TemporaryDirectory(prefix="estudioso-stage-") as temp:
        root = Path(temp)
        for name in FRONT + BACK + TESTS + ("ops/prepare.py",):
            source = ROOT / name
            if source.is_symlink() or not source.is_file():
                raise ValueError("Missing or unsafe source: " + name)
            target = root / name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source,target)
        render_sources(root,config)
        # Test the rendered staging source, including its distinct Cognito issuer
        # and client ID. No live service requests are made by the tests.
        subprocess.run([args.node,"--check",str(root/"app.js")],check=True)
        subprocess.run([sys.executable,str(root/"ops/prepare.py"),"--node",args.node],check=True)
        dest.mkdir(parents=True)
        write_zip(dest/"frontend.zip",root,FRONT)
        write_zip(dest/"backend.zip",root/"backend",("index.mjs","credits.mjs"))
        manifest={"environment":"staging","sourceCommit":commit,"configurationSha256":hashlib.sha256(json.dumps(config,sort_keys=True,separators=(",",":")).encode()).hexdigest(),"artifacts":{name:digest(dest/name) for name in ("frontend.zip","backend.zip")},"deploymentApproved":False}
        (dest/"manifest.json").write_text(json.dumps(manifest,indent=2)+"\n",encoding="utf-8")
    print("Staging candidate built; no deployment performed:",dest)

if __name__ == "__main__":
    main()
