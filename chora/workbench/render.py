"""Validate a workbench component graph and render an offline analysis artifact."""
import base64
import gzip
import html
import json
import re
import sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

ROOT = Path(__file__).resolve().parent


def validate_table_columns(raw: str, columns: set[str]) -> None:
    if not isinstance(raw, str):
        raise ValueError("Expected displayColumns JSON string")
    items = json.loads(raw)
    if not isinstance(items, list) or not items:
        raise ValueError("Select one or more table columns")
    seen: set[str] = set()
    for item in items:
        col = {"field": item} if isinstance(item, str) else item
        if not isinstance(col, dict) or any(not isinstance(v, str) or not v.strip() for v in col.values()):
            raise ValueError("Invalid table column")
        field = col.get("field", "")
        if field in seen or field not in columns:
            raise ValueError("Unknown or duplicate table field")
        seen.add(field)
        allowed = {"field", "type", "title", "empty"}
        kind = col.get("type", "text")
        if kind == "datetime":
            allowed.add("timeZone")
            try:
                ZoneInfo(col.get("timeZone", ""))
            except (ZoneInfoNotFoundError, ValueError) as error:
                raise ValueError("Invalid table time zone") from error
        elif kind == "object":
            allowed.update(("objectType", "objectTypeField"))
            if ("objectType" in col) == ("objectTypeField" in col):
                raise ValueError("Choose one object type binding")
            if "objectTypeField" in col and col["objectTypeField"] not in columns:
                raise ValueError("Unknown object type column")
            if "objectType" in col and not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_.:-]{0,127}", col["objectType"]):
                raise ValueError("Invalid object type")
        elif kind != "text":
            raise ValueError("Invalid table column type")
        if set(col) - allowed:
            raise ValueError("Invalid table column options")


def validate_info_fields(raw: str, columns: set[str]) -> None:
    items = json.loads(raw)
    if not isinstance(items, list) or not items:
        raise ValueError("An info card needs at least one field")
    seen: set[str] = set()
    for entry in items:
        item = {"field": entry} if isinstance(entry, str) else entry
        if not isinstance(item, dict) or set(item) - {"field", "label", "format"}:
            raise ValueError("Invalid info card field")
        name = item.get("field")
        if not isinstance(name, str) or name not in columns or name in seen:
            raise ValueError("Info card fields must reference distinct dataset columns")
        seen.add(name)
        if item.get("format", "text") not in ("text", "number", "percent"):
            raise ValueError("Unknown info card format")
        if "label" in item and (not isinstance(item["label"], str) or not item["label"].strip()):
            raise ValueError("Invalid info card label")


def validate_layout(plan: dict) -> None:
    layout = plan.get("layout", {})
    if not isinstance(layout, dict) or set(layout) - {"type", "columns"}:
        raise ValueError("Invalid layout object")
    mode = layout.get("type", "auto")
    if mode not in ("auto", "grid", "stack", "split", "fullscreen"):
        raise ValueError("Unknown layout type")
    columns = layout.get("columns", 12)
    if type(columns) is not int or not 1 <= columns <= 24:
        raise ValueError("Grid columns must be integers from 1 to 24")
    maps = {n["id"] for n in plan["nodes"] if n["component"].split(":")[-1] in ("DevicePoints", "ChoraFeatureSelection", "FlowArcs")}
    if mode == "fullscreen" and not maps:
        raise ValueError("Fullscreen needs a map")
    occupied: set[tuple[int, int]] = set()
    floats: set[str] = set()
    for node in plan["nodes"]:
        pos = node.get("layout")
        if "title" in node and not isinstance(node["title"], str):
            raise ValueError("Node title must be text")
        if pos is None:
            continue
        if not isinstance(pos, dict):
            raise ValueError("Expected node.layout object")
        if "float" in pos:
            target = pos["float"]
            if (set(pos) - {"float", "side"} or pos.get("side", "right") not in ("left", "right")
                    or node["component"] != "chora:ChoraInfoCard" or target not in maps or target in floats):
                raise ValueError("Use one floating ChoraInfoCard per target map")
            if not any(link["from"].split(".")[0] == target and link["to"] == node["id"] + ".selectedDevice" for link in plan["links"]):
                raise ValueError("Connect the map activeId to the floating card selectedDevice")
            floats.add(target)
            continue
        if mode != "grid" or set(pos) != {"x", "y", "w", "h"} or not all(type(v) is int for v in pos.values()):
            raise ValueError("Use integer x, y, w, h in grid layout")
        x, y, width, height = (pos[k] for k in ("x", "y", "w", "h"))
        if min(x, y) < 0 or min(width, height) < 1 or x + width > columns or y + height > 256:
            raise ValueError("Grid placement out of bounds")
        cells = {(i, j) for i in range(x, x + width) for j in range(y, y + height)}
        if cells & occupied:
            raise ValueError("Overlapping grid members")
        occupied.update(cells)


def validate(plan: dict, catalog: dict) -> dict:
    validate_layout(plan)
    nodes = {}
    for n in plan["nodes"]:
        ident = n["id"]
        if not re.fullmatch(r"[A-Za-z][A-Za-z0-9_-]*", ident) or ident in nodes:
            raise ValueError(f"Invalid or duplicate node: {ident}")
        component = catalog[n["component"]]
        if component.get("module") == "chora/multi":
            raise ValueError("Map layers require chora-map-v1")
        metric = plan["datasets"][n["dataset"]]
        columns = {c["key"] for c in metric["columns"]}
        for field in component["config"]:
            key = n["config"].get(field["name"])
            if n["component"] in ("chora:ChoraInfoCard", "chora:ChoraFeatureSelection", "chora:DevicePoints"):
                choices = {"infoTheme": ("light", "dark"), "infoMode": ("popup", "panel"), "infoHover": ("on", "off")}
                if field["name"] in choices:
                    if key is not None and key not in choices[field["name"]]:
                        raise ValueError("Unsupported info card option")
                    continue
                if field["name"] == "infoFields":
                    if key is not None:
                        validate_info_fields(key, columns)
                    continue
            if field["name"] == "operation" and n["component"] in {"chora:Formula", "chora:ChoraFormula"}:
                if (key or "SUM") not in {"SUM","AVG","MAX","MIN","COUNT"} or ((key or "SUM") != "COUNT" and not n["config"].get("measure")):
                    raise ValueError("Formula requires a supported operation and a measure except for COUNT")
                continue
            if field["name"] == "bins" and n["component"] in {"chora:Histogram", "chora:ChoraHistogram"}:
                if key is not None and not re.fullmatch(r"(?:[1-9][0-9]?|100)", str(key)):
                    raise ValueError("bins must be 1 to 100")
                continue
            if field["name"] == "displayColumns" and n["component"] in {"chora:DataTable", "chora:ChoraTable"}:
                if key is not None:
                    validate_table_columns(key, columns)
                continue
            if field["name"] == "stepSize" and n["component"] == "chora:ChoraTimeSeries":
                if key is not None and key not in {"second","minute","hour","day","week","month","year"}:
                    raise ValueError("Invalid CARTO time step")
                continue
            if (field.get("required") or key is not None) and key not in columns:
                raise ValueError(f"{ident}.{field['name']} must reference a dataset column")
        for row in metric["rows"]:
            if not isinstance(row, dict) or not columns.issubset(row):
                raise ValueError(f"{ident}: rows must contain declared keys")
        nodes[ident] = n
    if not nodes:
        raise ValueError("At least one component is required")
    occupied = set()
    for link in plan["links"]:
        src, out = link["from"].split(".")
        dst, inp = link["to"].split(".")
        a, b = nodes[src], nodes[dst]
        if src == dst or link["to"] in occupied:
            raise ValueError("Self-link or multiple writers for one input")
        occupied.add(link["to"])
        if catalog[a["component"]]["outputs"][out] != catalog[b["component"]]["inputs"][inp]:
            raise ValueError("Incompatible component ports")
        if inp == "selectedDevice":
            source_key = a["config"]["device" if out == "activeId" else "dimension"]
            source_ids = {str(r[source_key]) for r in plan["datasets"][a["dataset"]]["rows"]}
            mapped_ids = {str(r[b["config"]["device"]]) for r in plan["datasets"][b["dataset"]]["rows"]}
            if mapped_ids and source_ids and not source_ids.intersection(mapped_ids):
                raise ValueError("Device selection needs the same stable identifiers in both views")
        if inp == "selectedPeriod":
            dim, period = a["config"]["dimension"], b["config"]["period"]
            source = {r[dim] for r in plan["datasets"][a["dataset"]]["rows"]}
            target = {r[period] for r in plan["datasets"][b["dataset"]]["rows"]}
            if not target.issubset(source):
                raise ValueError("A mapped period has no matching chart bucket")
            for key in source:
                datetime.fromisoformat(key.replace("Z", "+00:00"))
    for node in nodes.values():
        if node["config"].get("period") and "selectedPeriod" in catalog[node["component"]].get("inputs", {}):
            if node["id"] + ".selectedPeriod" not in occupied and len(nodes) > 1:
                raise ValueError("A period-bound layer in a composition needs a selection link")
    return plan


def member_spec(item: dict, section: str, catalog: dict) -> dict:
    name = item["component"]
    if section == "nodes":
        name = name.removeprefix("chora:")
    spec: dict = catalog.get("chora:" + name, {}).get("choraMapV1", {})
    if spec.get("section") != section:
        raise ValueError(f"Invalid {section} component: {name}. Check choraMapV1.section in catalog.json")
    return spec


def validate_panels(plan: dict, catalog: dict, maps: set[str], members: set[str]) -> None:
    boxes = plan.get("panels", [])
    controls = plan.get("controls", [])
    ids = {a["id"] for a in boxes}
    for a in boxes + controls + plan["nodes"]:
        if "map" in a and a["map"] not in maps:
            raise ValueError("Unknown target map")
        if "panel" in a and a["panel"] not in ids:
            raise ValueError("Unknown panel")
        if a.get("side", "bottom") not in ("left", "top", "right", "bottom"):
            raise ValueError("Invalid dock")
    for a in boxes:
        spec = member_spec(a, "panels", catalog)
        if "panel" in a or "source" in a or type(a.get("columns", 1)) is not int or a.get("columns", 1) not in range(1, 5):
            raise ValueError("Invalid panel nesting or column count")
        if a["component"] == "ChoraFloatingPanel" and ("map" not in a or a.get("corner") not in spec["corners"]):
            raise ValueError("Floating panels require map and corner")
    for a in controls:
        spec = member_spec(a, "controls", catalog)
        if "source" in a or any(k not in a for k in spec.get("required", [])):
            raise ValueError("Missing control binding")
        if "tools" in a and ("tools" not in spec or not isinstance(a["tools"], list) or not set(a["tools"]) <= set(spec["tools"])):
            raise ValueError("Invalid toolbar")
        if "layer" in a and not any(l["id"] == a["layer"] and l["map"] == a.get("map", l["map"]) for l in plan["layers"]):
            raise ValueError("Invalid control layer")
        if "owners" in a and (not isinstance(a["owners"], list) or not set(a["owners"]) <= maps | members):
            raise ValueError("Invalid filter owners")


def validate_config(obj: object) -> None:
    if isinstance(obj, list):
        for v in obj:
            validate_config(v)
    if isinstance(obj, dict):
        for k, val in obj.items():
            if re.fullmatch(r"rows|datasets|data|script|html|__proto__|constructor|prototype|password|token|cookie|credentials|authorization|accessToken|apiKey|secret", k, re.I):
                raise ValueError("Unsafe map configuration")
            validate_config(val)


def edit_map(plan: dict, changes: list[dict]) -> dict:
    if plan.get("version") != "chora-map-v1" or not isinstance(changes, list):
        raise ValueError("Expected chora-map-v1 and a list of edits")
    result = json.loads(json.dumps(plan))
    for change in changes:
        section, identity, op = change["section"], change["id"], change["op"]
        if section not in ("maps", "layers", "controls", "panels", "nodes", "filterBindings", "links"):
            raise ValueError("Unsupported edit section")
        key = {"filterBindings": "from", "links": "to"}.get(section, "id")
        items = result.setdefault(section, [])
        current = next((it for it in items if it[key] == identity), None)
        patch = change.get("value", {})
        if not isinstance(patch, dict) or key in patch and patch[key] != identity:
            raise ValueError("Changing member identity is not supported")
        if op == "add" and current is None:
            items.append({**patch, key: identity})
        elif op == "update" and current is not None:
            if "config" in patch:
                patch = {**patch, "config": {**current.get("config", {}), **patch["config"]}}
            current.update(patch)
            for k in change.get("unset", []):
                if k == key:
                    raise ValueError("Cannot remove identity")
                current.pop(k, None)
        elif op == "remove" and current is not None:
            items.remove(current)
        else:
            raise ValueError("Invalid edit or conflicting member ID")
    return result


def validate_map(plan: dict, catalog: dict) -> None:
    identifiers: set[str] = set()
    validate_config({k: v for k, v in plan.items() if k != "datasets"})
    if not isinstance(plan.get("title"), str) or not plan["title"].strip():
        raise ValueError("Expected map title")
    for section in ("maps", "sources", "layers", "nodes", "controls", "panels"):
        if not isinstance(plan.get(section, []), list):
            raise ValueError("Expected component list")
        for entry in plan.get(section, []):
            key = entry["id"]
            if not isinstance(key, str) or not re.fullmatch(r"[a-zA-Z][a-zA-Z0-9_-]*", key) or key in identifiers:
                raise ValueError("Invalid or duplicate map member id")
            identifiers.add(key)
    maps = {m["id"] for m in plan["maps"]}
    members = {m["id"] for m in plan["layers"] + plan["nodes"]}
    tiles = {s["id"] for s in plan["sources"] if s["kind"] == "tile"}
    if not maps:
        raise ValueError("Missing map container")
    forbidden = {"constructor", "__proto__", "prototype", "toString", "toLocaleString", "valueOf", "hasOwnProperty", "propertyIsEnumerable", "isPrototypeOf"}
    if identifiers & forbidden or any(len(k) > 101 for k in identifiers):
        raise ValueError("Reserved or invalid member ID")
    validate_panels(plan, catalog, maps, members)
    for link in plan["links"]:
        if any(link[k].split(".")[0] not in members for k in ("from", "to")):
            raise ValueError("Invalid link endpoint")
    columns: dict[str, set[str]] = {}
    for source in plan["sources"]:
        key = source["id"]
        if source["kind"] == "zones":
            columns[key] = {"name", "id", "geometry"}
            continue
        if source["kind"] == "tile":
            if not re.fullmatch(r"[a-z][a-z0-9-]{0,63}", source["type"]):
                raise ValueError("Use an authorized tile service id")
            columns[key] = set()
            continue
        if source["kind"] not in ("ontology", "metric", "snapshot"):
            raise ValueError("Unknown source binding")
        if source["kind"] in ("ontology", "metric") and not re.fullmatch(r"[a-zA-Z0-9_.:-]+", source.get("type", "")):
            raise ValueError("Missing data binding")
        data = plan["datasets"][key]
        fields = {c["key"] for c in data["columns"]}
        if not all(isinstance(row, dict) and set(row).issubset(fields) for row in data["rows"]):
            raise ValueError("Undeclared data fields")
        columns[key] = fields
        for name in ("key", "x", "y", "geometry", "time"):
            if source.get(name) and source[name] not in fields:
                raise ValueError("Missing source column " + name)
    for m in plan["maps"]:
        if "syncGroup" in m and (not isinstance(m["syncGroup"], str) or not re.fullmatch(r"[a-zA-Z][a-zA-Z0-9_-]{0,100}", m["syncGroup"]) or m["syncGroup"] in forbidden):
            raise ValueError("Invalid camera sync group")
        center = m.get("center", [0, 0])
        if len(center) != 2 or abs(center[0]) > 180 or abs(center[1]) > 90 or not 0 <= m.get("zoom", 0) <= 24:
            raise ValueError("Invalid camera")
        if m.get("source") and m["source"] not in columns:
            raise ValueError("Invalid spatial source")
    for layer in plan["layers"]:
        if layer.get("action", "pick") not in ("pick", "view", "filter") or layer.get("operation", "count") not in ("count", "sum", "avg"):
            raise ValueError("Invalid layer action or aggregation")
        for attr in ("width", "size", "radius", "speed", "height", "fontSize", "resolution"):
            if attr in layer and (type(layer[attr]) not in (int, float) or layer[attr] < 0):
                raise ValueError("Invalid style number")
        if layer["type"] == "H3" and layer.get("resolution", 9) not in range(16):
            raise ValueError("Invalid hexagon resolution")
        if layer["type"] == "Quadbin" and layer.get("resolution", 14) not in (8, 10, 12, 14, 16, 18):
            raise ValueError("Invalid grid resolution")
        for attr in ("color", "stroke", "labelColor"):
            if layer.get(attr) and not re.fullmatch(r"#[\da-fA-F]{6}", layer[attr]):
                raise ValueError("Invalid color")
        component = "chora:Chora" + layer["type"] + "Layer"
        if catalog.get(component, {}).get("choraMapV1", {}).get("section") != "layers" or layer["map"] not in maps or layer["source"] not in columns:
            raise ValueError("Invalid layer type, map or data source")
        if (layer["type"] in ("VectorTile", "RasterTile")) != (layer["source"] in tiles):
            raise ValueError("Tile source and layer do not match")
        measure = layer.get("measure")
        aggregate = layer.get("aggregate") or layer["source"]
        if aggregate not in columns or (measure and measure != "$count" and measure not in columns[aggregate]):
            raise ValueError("Invalid aggregate binding")
        summary = layer.get("summary")
        if summary:
            target = columns.get(summary.get("source"), set())
            if summary.get("left") not in columns[aggregate] or summary.get("right") not in target:
                raise ValueError("Invalid detail join")
            if any(summary.get(k) and summary[k] not in target for k in ("unique", "time", "note")):
                raise ValueError("Unknown summary column")
        if not 0 <= layer.get("opacity", 1) <= 1 or not 0 <= layer.get("minZoom", 0) <= layer.get("maxZoom", 24) <= 24:
            raise ValueError("Invalid opacity or zoom range")
        fields = columns[layer["source"]]
        for name in ("key", "x", "y", "geometry", "targetX", "targetY", "infoTitle", "category", "label", "where"):
            if layer.get(name) and layer[name] not in fields:
                raise ValueError("Missing layer column " + name)
        if layer.get("infoFields"):
            validate_info_fields(layer["infoFields"], fields)
        for field, choices in {"infoMode": ("popup", "panel"), "infoHover": ("on", "off"), "infoTheme": ("light", "dark")}.items():
            if field in layer and layer[field] not in choices:
                raise ValueError("Unsupported card configuration")
    for node in plan["nodes"]:
        spec = member_spec(node, "nodes", catalog)
        cfg = node["config"]
        if not isinstance(cfg, dict) or any(not cfg.get(k) for k in spec["requiredConfig"]):
            raise ValueError("Missing widget configuration for " + node["id"])
        if cfg.get("operation", "COUNT") not in ("COUNT", "SUM", "MIN", "MAX", "AVG", "DISTINCT"):
            raise ValueError("Invalid aggregation")
        if cfg.get("operation", "COUNT") != "COUNT" and not cfg.get("measure"):
            raise ValueError("Missing measure")
        if cfg.get("stepSize", "hour") not in ("minute", "hour", "day", "week", "month"):
            raise ValueError("Invalid step")
        if spec["kind"] == "ChoraPlayback" and cfg.get("track") and not cfg.get("targetLayer"):
            raise ValueError("Track playback requires a point layer")
        if spec["kind"] == "ChoraPlayback" and cfg.get("targetLayer"):
            if not cfg.get("track") or not any(l["source"] == node["source"] and l["id"] == cfg["targetLayer"] and l["type"] == "Point" for l in plan["layers"]):
                raise ValueError("Track playback requires a point layer on the same source")
        elif cfg.get("targetLayer"):
            locate = any(l["id"] == cfg["targetLayer"] and l["type"] in ("Point", "Polygon", "Line", "Choropleth", "Column", "Arc") for l in plan["layers"])
            has_key = cfg.get("rowKey") or any(s["id"] == node["source"] and s.get("key") for s in plan["sources"])
            if spec["kind"] != "ChoraTable" or not locate or not has_key:
                raise ValueError("Invalid table layer or row key")
        if node["source"] not in columns or node["source"] in tiles:
            raise ValueError("Unknown widget or source")
        if cfg.get("related"):
            related = cfg["related"]
            if related.get("field") not in columns.get(related.get("source"), set()) or related.get("key") not in columns[node["source"]]:
                raise ValueError("Invalid table relation")
        if "displayColumns" in cfg:
            validate_table_columns(cfg["displayColumns"], columns[node["source"]])
        if cfg.get("infoFields"):
            validate_info_fields(cfg["infoFields"], columns[node["source"]])
        if cfg.get("infoTheme", "light") not in ("light", "dark"):
            raise ValueError("Invalid card theme")
        for key in ("dimension", "measure", "device", "x", "y", "period", "track", "report", "time", "note", "order", "infoTitle", "series", "rowKey"):
            value = node["config"].get(key)
            if value and value not in columns[node["source"]]:
                raise ValueError("Unknown widget field " + key)
    for rule in plan["relations"]:
        if rule.get("direction", "forward") not in ("forward", "both") or rule["from"] == rule["to"]:
            raise ValueError("Invalid relation direction")
        a, b = columns[rule["from"]], columns[rule["to"]]
        if rule["kind"] == "key":
            if rule["left"] not in a or rule["right"] not in b:
                raise ValueError("Missing join column")
        elif rule["kind"] != "intersects":
            raise ValueError("Unknown spatial relation")
    writers: set[str] = set()
    for binding in plan["filterBindings"]:
        if binding["from"] in writers or binding["scope"] not in ("global", "source", "targets", "self", "highlight", "view"):
            raise ValueError("Conflicting or invalid filter binding")
        writers.add(binding["from"])
        if binding["scope"] == "targets" and not binding.get("targets"):
            raise ValueError("Missing filter targets")
        if binding["from"] not in maps | members or not set(binding.get("targets", [])).issubset(members):
            raise ValueError("Unknown filter target")



def script_json(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False).replace("<", "\\u003c")


def chora_plan(value: dict) -> dict:
    # Old documents stay immutable. Translate declaration fields only.
    result = dict(value)
    if result.get("version") == "carto-map-v1":
        result["version"] = "chora-map-v1"
    for section in ("nodes", "controls", "panels"):
        if not isinstance(result.get(section), list):
            continue
        def member(item: dict) -> dict:
            name = item.get("component")
            if not isinstance(name, str):
                return item
            key = re.sub(r"^local-carto-lab:", "chora:", name)
            return {**item, "component": re.sub(r"^(chora:)?Carto(?=[A-Z])", r"\1Chora", key)}
        result[section] = [member(item) for item in result[section]]
    return result


def document(plan: dict, inspection: bool = False, *, replay: bool = False, query_only: bool = False) -> str:
    catalog = {c["componentId"]: c for c in json.loads((ROOT / "catalog.json").read_text())}
    plan = chora_plan(plan)
    multi = plan.get("version") == "chora-map-v1"
    if replay:
        catalog.update({c["componentId"]: c for c in json.loads((ROOT / "compatibility.json").read_text())})
    if multi:
        validate_map(plan, catalog)
    elif plan.get("recipe") == "campus-regions-v1":
        if not replay:
            raise ValueError("Use ChoraMap for new maps")
        regional = json.loads((ROOT / "regional-catalog.json").read_text())
        if plan.get("operators") != [op["id"] for op in regional["operators"]] or sorted(plan["views"]) != sorted(regional["views"]):
            raise ValueError("Select the regional operators and three catalog views")
        for source, fields in [("devices", {"id", "longitude", "latitude"}), ("reports", {"id", "pump_id", "created_at"})]:
            rows = plan[source]
            if not isinstance(rows, list) or any(not fields.issubset(r) or not isinstance(r["id"], str) or not r["id"] for r in rows):
                raise ValueError("Missing source keys in " + source)
            if len({r["id"] for r in rows}) != len(rows):
                raise ValueError("Duplicate primary keys in " + source)
    else:
        if any(n["component"] not in catalog for n in plan["nodes"]):
            raise ValueError("Component unavailable for authoring. Use ChoraMap and registered members")
        validate(plan, catalog)
    official = multi or any(n["component"].startswith("chora:Chora") for n in plan.get("nodes", []))
    asset = "official-assets.gz.b64" if official else "assets.gz.b64"
    bundle = json.loads(gzip.decompress(base64.b64decode((ROOT / asset).read_bytes())))
    lang = html.escape(plan.get("locale", "zh-CN"), quote=True)
    title = html.escape(plan["title"])
    css = "body{margin:16px;font:15px system-ui;color:#193331}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:16px}article{min-width:0}button{background:white;border:1px solid #ddd;color:inherit;cursor:pointer}button[aria-pressed=true]{background:#cceee6;font-weight:700}"
    js = re.sub(r"</script", lambda _: "<\\/script", bundle["js"], flags=re.I)
    intro = ""
    if multi and all(source["kind"] == "snapshot" for source in plan["sources"]):
        intro = '<aside class="mx-snapshot">查询快照 · 仅统计原答复中的记录，点位不代表行政区归属。</aside>'
        if query_only:
            intro = '<aside class="mx-snapshot">查询快照 · 仅显示可核验的查询结果。未附查询回执的汇总表请在原回答查看。</aside>'
    if inspection:
        status = "" if any(node["id"] == "alarmCount" for node in plan["nodes"]) else " 告警状态缺失或无法核实，未统计告警设备。"
        intro = ('<aside class="mx-snapshot">查询快照 · 仅统计原答复中的上报记录，点位不代表行政区归属。'
                 f'{status}</aside>')
    return (f'<!doctype html><html lang="{lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
               f'<title>{title}</title><style>{bundle["css"]}{css}</style></head><body><h2>{title}</h2>{intro}<div id="app"></div>'
               f'<script type="application/json" id="composition">{script_json(plan)}</script>'
               f'<script type="application/json" id="tiles">{script_json(bundle["tiles"])}</script><script>{js}</script></body></html>')
def render(plan: dict, destination: Path) -> None:
    content = document(plan)
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(content, encoding="utf-8")


if __name__ == "__main__":
    if len(sys.argv) == 6 and sys.argv[1] == "--edit":
        original, changes, updated, output = map(Path, sys.argv[2:])
        if len({p.resolve() for p in (original, changes, updated, output)}) != 4 or output.exists() or updated.exists():
            raise ValueError("Use new paths to preserve the original plan and existing output")
        candidate = edit_map(chora_plan(json.loads(original.read_text())), json.loads(changes.read_text()))
        render(candidate, output)
        updated.write_text(json.dumps(candidate, ensure_ascii=False), encoding="utf-8")
    elif len(sys.argv) == 4 and sys.argv[1] == "--replay":
        Path(sys.argv[3]).write_text(document(json.loads(Path(sys.argv[2]).read_text()), replay=True), encoding="utf-8")
    elif sys.argv[1:] in (["--composition-stdin"], ["--composition-stdin", "--query-only"]):
        sys.stdout.buffer.write(document(json.load(sys.stdin), query_only="--query-only" in sys.argv).encode("utf-8"))
    elif sys.argv[1:] == ["--inspection-stdin"]:
        sys.stdout.buffer.write(document(json.load(sys.stdin), inspection=True).encode("utf-8"))
    else:
        render(json.loads(Path(sys.argv[1]).read_text()), Path(sys.argv[2]))
