"""Exercise the production packaging path before publishing any images."""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import yaml

with tempfile.TemporaryDirectory() as temp:
    expected = {}
    for index, component in enumerate(("api", "database", "ui")):
        image = f"ghcr.io/vincentqdo/chat-app-{component}"
        digest = "sha256:" + str(index) * 64
        expected[component] = f"{image}@{digest}"
        Path(temp, f"{component}.json").write_text(json.dumps({
            "image": image, "digest": digest, "commit": "example"
        }))

    package = [sys.executable, "scripts/package-release.py", temp, temp,
               "1.2.3", "example", "VincentQDo/chat-app"]
    subprocess.run(package, check=True)
    for profile in ("self-hosted", "external-ui"):
        manifests = subprocess.check_output([
            "helm", "template", "banterbox", str(Path(temp, "banterbox-1.2.3.tgz")),
            "-f", "deploy/values/cd-machine.example.yaml", "-f", f"deploy/values/{profile}.yaml"
        ])
        images = {container["image"] for doc in yaml.safe_load_all(manifests)
                  if doc and doc["kind"] == "Deployment"
                  for container in doc["spec"]["template"]["spec"]["containers"]}
        assert images == {image for component, image in expected.items()
                          if profile == "self-hosted" or component != "ui"}

    Path(temp, "database.json").unlink()
    assert subprocess.run(package, capture_output=True).returncode != 0
