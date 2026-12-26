"""
Diagnostic audit of the downloaded RDD2022 India dataset:
  - Raw upstream class IDs vs remapped classes
  - Train/val image counts, background (empty label) ratio
  - Bounding box area distribution (tiny vs medium vs large) per class
  - Image resolutions
"""

from pathlib import Path
import json
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
RAW_INDIA = ROOT / "data" / "raw" / "road_damage_images" / "rdd2022_india"
PROC_INDIA = ROOT / "data" / "processed" / "ai_training" / "rdd2022_india_yolo"

CANON_NAMES = {
    0: "longitudinal_crack",
    1: "transverse_crack",
    2: "crocodile_crack",
    3: "pothole",
}


def audit_split(split: str) -> dict:
    img_dir = PROC_INDIA / "images" / split
    lbl_dir = PROC_INDIA / "labels" / split
    imgs = sorted(img_dir.glob("*.jpg"))
    resolutions: dict[str, int] = {}
    empty_labels = 0
    class_boxes: dict[str, list[float]] = {v: [] for v in CANON_NAMES.values()}

    for img_p in imgs:
        with Image.open(img_p) as im:
            res_key = f"{im.width}x{im.height}"
            resolutions[res_key] = resolutions.get(res_key, 0) + 1
        lbl_p = lbl_dir / f"{img_p.stem}.txt"
        if not lbl_p.exists():
            continue
        lines = [l.strip() for l in lbl_p.read_text(encoding="utf-8").splitlines() if l.strip()]
        if not lines:
            empty_labels += 1
            continue
        for line in lines:
            parts = line.split()
            cls_id = int(float(parts[0]))
            w_norm = float(parts[3])
            h_norm = float(parts[4])
            area_pct = round(w_norm * h_norm * 100.0, 3)
            cname = CANON_NAMES.get(cls_id, f"unknown_{cls_id}")
            class_boxes.setdefault(cname, []).append(area_pct)

    class_summary = {}
    for cname, areas in class_boxes.items():
        if areas:
            sorted_a = sorted(areas)
            class_summary[cname] = {
                "count": len(areas),
                "min_area_pct": sorted_a[0],
                "median_area_pct": sorted_a[len(sorted_a) // 2],
                "max_area_pct": sorted_a[-1],
                "tiny_boxes_lt_0.5pct": sum(1 for a in areas if a < 0.5),
            }
        else:
            class_summary[cname] = {"count": 0}

    return {
        "total_images": len(imgs),
        "empty_or_non_target_images": empty_labels,
        "resolutions": resolutions,
        "classes": class_summary,
    }


def audit_raw_classes() -> dict[str, int]:
    raw_counts: dict[str, int] = {}
    for p in (RAW_INDIA / "labels").rglob("*.txt"):
        for line in p.read_text(encoding="utf-8", errors="ignore").splitlines():
            parts = line.strip().split()
            if len(parts) == 5:
                cid = parts[0]
                raw_counts[cid] = raw_counts.get(cid, 0) + 1
    return dict(sorted(raw_counts.items()))


def main() -> None:
    report = {
        "raw_upstream_class_counts": audit_raw_classes(),
        "processed_train": audit_split("train"),
        "processed_val": audit_split("val"),
    }
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
