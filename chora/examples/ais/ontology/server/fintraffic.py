"""REST v1 minute sampling. Times and unavailable values follow examples/ais/ais.mjs."""
from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from typing import Any, Optional, Union

Row = dict[str, Any]
ByShip = dict[str, Row]
Number = Union[int, float]
DAY_MS = 86_400_000
MAX_ROWS = 4_000  # Same batch limit as ontology/ingest.py.in
NAV = ("机动航行", "锚泊", "失控", "操纵受限", "吃水受限", "系泊", "搁浅", "捕鱼作业", "帆航",
       "未知", "未知", "船尾拖带", "推顶或旁拖", "保留", "应急信标", "未定义")
DYNAMIC = ("lon", "lat", "sog", "cog", "heading", "status", "reported")


def iso(ms: int) -> str:
    stamp = datetime.fromtimestamp(ms / 1000, timezone.utc)
    return stamp.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def millis(value: str) -> int:
    if not isinstance(value, str) or not re.search(r"(Z|[+-]\d\d:\d\d)$", value):
        raise ValueError("missing UTC offset")
    return round(datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp() * 1000)


def number(v: object, low: int, high: float) -> Optional[Number]:
    if isinstance(v, (int, float)) and not isinstance(v, bool) and low <= v <= high:
        return v
    return None


def integer(v: object, low: int, high: int) -> Optional[int]:
    n = number(v, low, high)
    return int(n) if n is not None and n == int(n) else None


def text(v: object) -> Optional[str]:
    return (re.sub(r"[@\s]+$", "", v).strip() or None) if isinstance(v, str) else None


def identifier(v: object) -> Optional[str]:
    mmsi = integer(v, 200_000_000, 799_999_999)
    return str(mmsi) if mmsi else None


def category(code: Optional[int]) -> str:
    if code is None or code < 20:
        return "船型未知"
    if 60 <= code < 90:
        return ("客船", "货船", "液货船")[code // 10 - 6]
    return "拖轮及拖带" if code in (31, 32, 52) else "其他船舶"


def profiles(raw: object) -> ByShip:
    if not isinstance(raw, list):
        raise ValueError("invalid vessel list")
    by_id: ByShip = {}
    for item in raw:
        if not isinstance(item, dict):
            continue
        key = identifier(item.get("mmsi"))
        stamp = integer(item.get("timestamp"), 1, 8_640_000_000_000_000)
        if not key or not stamp or (key in by_id and by_id[key]["meta_time"] >= iso(stamp)):
            continue
        code = integer(item.get("shipType"), 0, 99)
        by_id[key] = dict(id=key, name=text(item.get("name")), imo=integer(item.get("imo"), 1000000, 9999999),
                          call_sign=text(item.get("callSign")), destination=text(item.get("destination")),
                          ship_type=code, category=category(code), meta_time=iso(stamp))
    if not by_id:
        raise ValueError("no valid vessel profiles")
    return by_id


def point(feature: object, now: int) -> Optional[Row]:
    if not isinstance(feature, dict) or feature.get("type") != "Feature":
        return None
    p, g = feature.get("properties"), feature.get("geometry")
    if not isinstance(p, dict) or not isinstance(g, dict) or g.get("type") != "Point":
        return None
    coords = g.get("coordinates")
    if not isinstance(coords, list) or len(coords) < 2:
        return None
    lon, lat = number(coords[0], -180, 180), number(coords[1], -90, 90)
    key = identifier(p.get("mmsi"))
    stamp = integer(p.get("timestampExternal"), now - DAY_MS, now)
    if not key or not stamp or lon is None or lat is None:
        return None
    if feature.get("mmsi") is not None and identifier(feature["mmsi"]) != key:
        return None
    nav = integer(p.get("navStat"), 0, 15)
    return dict(id=key, lon=lon, lat=lat, reported=iso(stamp), sog=number(p.get("sog"), 0, 102.2),
                cog=number(p.get("cog"), 0, 359.9), heading=integer(p.get("heading"), 0, 359),
                status=NAV[nav] if nav is not None else "未知")


def check_same(a: Row, b: Row) -> None:
    if (a["lon"], a["lat"]) != (b["lon"], b["lat"]):
        raise ValueError("conflicting coordinates for one report")


def frame(raw: object, now: int) -> tuple[str, ByShip]:
    if not isinstance(raw, dict) or raw.get("type") != "FeatureCollection" or not isinstance(raw.get("features"), list):
        raise ValueError("invalid position snapshot")
    stamp = millis(raw["dataUpdatedTime"])
    if not now - DAY_MS <= stamp <= now:
        raise ValueError("snapshot outside requested time window")
    rows: ByShip = {}
    for f in raw["features"]:
        row = point(f, now)
        if row is None:
            continue
        old = rows.get(row["id"])
        if old and old["reported"] == row["reported"]:
            check_same(old, row)
        if not old or old["reported"] < row["reported"]:
            rows[row["id"]] = row
    if not 1 <= len(rows) <= MAX_ROWS:
        raise ValueError("empty or oversized snapshot")
    return iso(stamp), rows


def metadata(key: str, incoming: Row, known: Row, previous: Row) -> tuple[Row, Optional[str]]:
    if incoming and (incoming["meta_time"] >= (known.get("meta_time") or "")):
        return {k: v for k, v in incoming.items() if k != "destination"}, incoming["destination"]
    if known:
        return known, previous.get("destination")
    return dict(id=key, name=None, category=category(None), imo=None, call_sign=None,
                ship_type=None, meta_time=None), None


def samples(old: Row, fix: Row, limit: int) -> str:
    data = json.loads(old["samples"]) if old else []
    if old and (not data or data[-1][:3] != [millis(old["reported"]), old["lon"], old["lat"]]):
        raise ValueError("inconsistent previous preview")
    ms = millis(fix["reported"])
    if not data or data[-1][0] < ms:
        data.append([ms, fix["lon"], fix["lat"], fix["cog"], fix["sog"]])
    else:
        check_same(old, fix)
    return json.dumps(data[-limit:], separators=(",", ":"), allow_nan=False)


def plan(stamp: str, points: ByShip, info: ByShip, prior: ByShip, known: ByShip,
         limit: int) -> tuple[list[Row], list[Row], ByShip]:
    changed: list[Row] = []
    positions: list[Row] = []
    observations: ByShip = {}
    for key, fix in sorted(points.items()):
        old, previous = prior.get(key, {}), known.get(key, {})
        meta, dest = metadata(key, info.get(key, {}), previous, old)
        if meta != previous:
            changed.append(meta)
        if old and old["reported"] >= fix["reported"]:
            if old["reported"] == fix["reported"]:
                check_same(old, fix)
            fix = old  # a previous push may be ahead of REST
        values = {k: fix[k] for k in DYNAMIC}
        name = meta["name"]
        positions.append(dict(id=key, name=name, category=meta["category"], destination=dest,
                              search=(name + " " if name else "") + key, samples=samples(old, fix, limit),
                              snapshot=stamp, **values))
        uid = key + "-" + str(millis(fix["reported"]))
        observations[uid] = dict(id=uid, mmsi=key, snapshot=stamp, **values)
    return changed, positions, observations


def missing(observations: ByShip, stored: ByShip) -> list[Row]:
    for key, row in stored.items():
        check_same(row, observations[key])
    return [row for key, row in observations.items() if key not in stored]


def gap_reports(raw: object, start: int, end: int, now: int, current: ByShip) -> ByShip:
    """Keep only real observations in the missed interval, never interpolated positions."""
    if not isinstance(raw, dict) or raw.get("type") != "FeatureCollection":
        raise ValueError("invalid recovery response")
    features = raw.get("features")
    if not isinstance(features, list) or len(features) > MAX_ROWS:
        raise ValueError("invalid recovery batch")
    if not features:
        return {}
    captured = iso(millis(raw["dataUpdatedTime"]))
    if millis(captured) > now:
        raise ValueError("future recovery batch")
    recovered: ByShip = {}
    for feature in features:
        fix = point(feature, now)
        if not fix or fix["id"] not in current:
            continue
        ms = millis(fix["reported"])
        if not start <= ms < end:
            continue
        key = fix["id"]
        uid = key + "-" + str(ms)
        if uid in recovered:
            check_same(fix, recovered[uid])
        elif fix["reported"] == current[key]["reported"]:
            check_same(fix, current[key])
        elif fix["reported"] < current[key]["reported"]:
            recovered[uid] = dict(id=uid, mmsi=key, snapshot=captured, **{k: fix[k] for k in DYNAMIC})
    return recovered
