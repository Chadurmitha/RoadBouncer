"""
RoadBouncer – Validate Downloaded PMGSY GeoSadak Rural Road Shapefiles (GODL)

Inspects shapefile records, geometry types, and attribute schemas inside
data/raw/rural_roads/Road_DRRP_*.zip using pure-Python `pyshp` (`shapefile`)
and outputs a validated inventory to data/processed/rural_roads/pmgsy_summary.json.
"""

from __future__ import annotations

import json
import zipfile
from pathlib import Path

import shapefile

ROOT = Path(__file__).resolve().parent.parent
RAW_RURAL = ROOT / "data" / "raw" / "rural_roads"
OUT_RURAL = ROOT / "data" / "processed" / "rural_roads"


def inspect_pmgsy_zip(zip_path: Path) -> dict:
    with zipfile.ZipFile(zip_path, "r") as zf:
        names = zf.namelist()
        shp_names = [n for n in names if n.lower().endswith(".shp")]
        dbf_names = [n for n in names if n.lower().endswith(".dbf")]
        if not shp_names or not dbf_names:
            return {"file": zip_path.name, "error": "Missing .shp or .dbf inside archive"}

        with zf.open(shp_names[0]) as shp_f, zf.open(dbf_names[0]) as dbf_f:
            reader = shapefile.Reader(shp=shp_f, dbf=dbf_f, encoding="utf-8", encodingErrors="replace")
            fields = [f[0] for f in reader.fields[1:]]
            total_records = len(reader)
            sample_records = []
            for idx in range(min(3, total_records)):
                rec = reader.record(idx).as_dict()
                sample_records.append(rec)

            return {
                "file": zip_path.name,
                "size_bytes": zip_path.stat().st_size,
                "shp_layer": shp_names[0],
                "shape_type_name": reader.shapeTypeName,
                "record_count": total_records,
                "fields": fields,
                "sample_records": sample_records,
            }


def main() -> None:
    OUT_RURAL.mkdir(parents=True, exist_ok=True)
    zips = sorted(RAW_RURAL.glob("Road_DRRP_*.zip"))
    results = [inspect_pmgsy_zip(zp) for zp in zips]
    summary = {
        "source": "PMGSY GeoSadak (via DataMeet mirror, GODL)",
        "attribution": "Ministry of Rural Development, Government of India. PMGSY Rural Connectivity Datasets (PRCD).",
        "archives_validated": len(results),
        "total_rural_road_features": sum(r.get("record_count", 0) for r in results),
        "archives": results,
    }
    out_path = OUT_RURAL / "pmgsy_rural_roads_summary.json"
    out_path.write_text(json.dumps(summary, indent=2, default=str), encoding="utf-8")
    print(json.dumps(summary, indent=2, default=str))


if __name__ == "__main__":
    main()
