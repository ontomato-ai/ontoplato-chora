"""Build the installable OntoPlato ZIP."""
import argparse
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile


def declarations(path: Path, strict_sdk: bool) -> bytes:
    raw = path.read_bytes()
    items = json.loads(raw)
    if not isinstance(items, list) or not items:
        raise ValueError("Chora 组件清单为空或格式不正确")
    for item in items:
        if not isinstance(item, dict) or item.get("group") != "地图":
            raise ValueError("Chora 用途分组必须为「地图」，请核对 package/components.json")
    if strict_sdk:
        legacy = [{k: v for k, v in item.items() if k != "group"} for item in items]
        return (json.dumps(legacy, ensure_ascii=False, indent=2) + "\n").encode()
    return raw


parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
parser.add_argument("--strict-sdk", action="store_true", help="单独构建不支持 group 的旧 SDK 兼容包")
args = parser.parse_args()
root = Path(__file__).resolve().parent
manifest = json.loads((root / "package/package.json").read_text())["ontomato"]
modules = set(manifest["entries"].values()) | {"dist/chora-react.mjs"}
components = declarations(root / "package" / manifest["components"], args.strict_sdk)
output = root / ("chora-strict.zip" if args.strict_sdk else "chora.zip")
with ZipFile(output, "w", ZIP_DEFLATED) as archive:
    archive.writestr(manifest["components"], components)
    for file in sorted((root / "package").rglob("*")):
        if not file.is_file() or "tiles" in file.parts or file.name == "basemap.zip":
            continue
        relative = file.relative_to(root / "package").as_posix()
        if relative == manifest["components"] or (file.suffix == ".mjs" and relative not in modules):
            continue
        archive.write(file, relative)
    for file in sorted((root / "public").rglob("*")):
        if file.is_file() and "tiles" not in file.parts and file.name != "basemap.zip":
            archive.write(file, f"dist/site/{file.relative_to(root / 'public')}")
