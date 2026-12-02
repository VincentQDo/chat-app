"""Build a Helm chart whose defaults pin all three images from one workflow run."""
import argparse
import json
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

import yaml


def package(chart, image_dir, destination, version, commit, repository):
    values_file = chart / "values.yaml"
    values = yaml.safe_load(values_file.read_text())
    for component in ("api", "database", "ui"):
        record = json.loads((image_dir / f"{component}.json").read_text())
        expected_image = f"ghcr.io/{repository.lower()}-{component}"
        if (record["commit"] != commit or record["image"] != expected_image
                or not re.fullmatch(r"sha256:[0-9a-f]{64}", record["digest"])):
            raise ValueError(f"Invalid release input for {component}")
        values[component]["image"] = {"repository": expected_image, "digest": record["digest"], "tag": ""}
    values_file.write_text(yaml.safe_dump(values, sort_keys=False))
    subprocess.run(["helm", "package", str(chart), "--version", version, "--app-version",
                    commit, "--destination", str(destination)], check=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("image_dir", "destination"):
        parser.add_argument(name, type=Path)
    for name in ("version", "commit", "repository"):
        parser.add_argument(name)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as temp:
        chart = Path(temp) / "banterbox"
        shutil.copytree(Path(__file__).resolve().parents[1] / "deploy/helm/banterbox", chart)
        package(chart, **vars(args))
