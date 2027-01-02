"""Version local CSS/JS/SVG/PNG references in the generated site to refresh browser caches."""
import argparse
import hashlib
from pathlib import Path
import re

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--directory", type=Path, required=True)
args = parser.parse_args()
root = args.directory.resolve()
pattern = re.compile(r'''((?:src|href)=["'])(\./[^"'?#]+\.(?:css|js|svg|png))(?:\?[^"']*)?(["'])''')


def version(match):
    asset = (root / match[2][2:]).resolve()
    if not asset.is_relative_to(root) or not asset.is_file():
        raise ValueError(f"Missing local website asset: {match[2]}")
    digest = hashlib.sha256(asset.read_bytes()).hexdigest()[:12]
    return f"{match[1]}{match[2]}?v={digest}{match[3]}"


def scripts(match):
    """The scripts that research.js loads when an appendix tool is opened."""
    return match[1] + " ".join(pattern.sub(version, f'src="{path}"')[5:-1] for path in match[2].split()) + '"'


for name in ("index.html", "research.html", "overview.html", "helplines.html", "statistics.html", "accessibility.html", "analysis.html", "atlas.html"):
    path = root / name
    page = re.sub(r'(data-scripts=")([^"]+)"', scripts, path.read_text(encoding="utf-8"))
    path.write_text(pattern.sub(version, page), encoding="utf-8")
