"""
RoadBouncer – Public RDD2022 India Downloader & Balanced YOLO Organiser

Downloads genuine India road-damage images and YOLO annotations from the
public CC BY-SA 4.0 mirror `ashmeera/rdd2022-yolo` on Hugging Face (derived
from CRDDC'2022 / Figshare DOI 10.6084/m9.figshare.21431547).

Investigation findings addressed:
  1. Upstream India images contain non-target classes (e.g., D44 crosswalk blur)
     and ~62% frames with zero target labels. Training on 62% empty frames at
     320px caused small-object (pothole) recall/precision to collapse to 0.0.
  2. This script downloads all available train/val files up to --train-count /
     --val-count, preserves raw files in data/raw/, and constructs a balanced
     training set (all positive images + at most --max-neg-ratio empty backgrounds)
     while keeping held-out validation strictly separate.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import json
from pathlib import Path
import requests

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "data" / "raw" / "road_damage_images" / "rdd2022_india"
OUT_DIR = ROOT / "data" / "processed" / "ai_training" / "rdd2022_india_yolo"

HF_API_BASE = "https://huggingface.co/api/datasets/ashmeera/rdd2022-yolo/tree/main/India"
HF_RAW_BASE = "https://huggingface.co/datasets/ashmeera/rdd2022-yolo/resolve/main/India"

RAW_TO_CANONICAL = {
    0: 0,  # D00 -> longitudinal_crack
    3: 1,  # D10 -> transverse_crack
    5: 2,  # D20 -> crocodile_crack
    6: 3,  # D40 -> pothole
}

CANONICAL_NAMES = [
    "longitudinal_crack",
    "transverse_crack",
    "crocodile_crack",
    "pothole",
]


def list_hf_files(subpath: str, limit: int) -> list[str]:
    resp = requests.get(f"{HF_API_BASE}/{subpath}", timeout=30)
    resp.raise_for_status()
    entries = resp.json()
    files = [e["path"].removeprefix("India/") for e in entries if e.get("type") == "file"]
    return sorted(files)[:limit]


def download_file(rel_path: str, dest: Path) -> bool:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 0:
        return True
    url = f"{HF_RAW_BASE}/{rel_path}"
    resp = requests.get(url, timeout=30)
    if resp.status_code != 200:
        return False
    dest.write_bytes(resp.content)
    return True


def remap_yolo_label(raw_text: str) -> tuple[str, dict[str, int]]:
    out_lines: list[str] = []
    counts = {name: 0 for name in CANONICAL_NAMES}
    for line in raw_text.splitlines():
        parts = line.strip().split()
        if len(parts) != 5:
            continue
        raw_cls = int(float(parts[0]))
        if raw_cls not in RAW_TO_CANONICAL:
            continue
        canon_cls = RAW_TO_CANONICAL[raw_cls]
        counts[CANONICAL_NAMES[canon_cls]] += 1
        out_lines.append(f"{canon_cls} {' '.join(parts[1:])}")
    return ("\n".join(out_lines) + ("\n" if out_lines else "")), counts


def clear_dir(path: Path) -> None:
    if path.exists():
        for f in path.glob("*"):
            if f.is_file():
                f.unlink()


def main() -> None:
    parser = argparse.ArgumentParser(description="Download RDD2022 India subset via Hugging Face")
    parser.add_argument("--train-count", type=int, default=1000)
    parser.add_argument("--val-count", type=int, default=300)
    parser.add_argument("--test-count", type=int, default=50)
    parser.add_argument(
        "--max-neg-ratio",
        type=float,
        default=0.15,
        help="Max fraction of empty-label background images to keep in train/val splits",
    )
    args = parser.parse_args()

    RAW_DIR.mkdir(parents=True, exist_ok=True)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    download_file("data.yaml", RAW_DIR / "data.yaml")

    splits = {
        "train": args.train_count,
        "val": args.val_count,
        "test": args.test_count,
    }

    summary: dict = {
        "source": "https://huggingface.co/datasets/ashmeera/rdd2022-yolo (India subset)",
        "original_dataset": "RDD2022 (DOI: 10.6084/m9.figshare.21431547)",
        "licence": "CC BY-SA 4.0",
        "max_neg_ratio": args.max_neg_ratio,
        "splits": {},
        "class_totals": {name: 0 for name in CANONICAL_NAMES},
    }

    for split, limit in splits.items():
        img_rels = list_hf_files(f"images/{split}", limit)
        # Clear processed split dirs so balancing is exact & reproducible
        clear_dir(OUT_DIR / "images" / split)
        clear_dir(OUT_DIR / "labels" / split)
        (OUT_DIR / "images" / split).mkdir(parents=True, exist_ok=True)
        if split in ("train", "val"):
            (OUT_DIR / "labels" / split).mkdir(parents=True, exist_ok=True)

        # Download raw images and labels in parallel
        download_tasks: list[tuple[str, Path]] = []
        for img_rel in img_rels:
            download_tasks.append((img_rel, RAW_DIR / img_rel))
            if split in ("train", "val"):
                lbl_rel = f"labels/{split}/{Path(img_rel).stem}.txt"
                download_tasks.append((lbl_rel, RAW_DIR / lbl_rel))

        with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
            list(pool.map(lambda item: download_file(item[0], item[1]), download_tasks))

        if split == "test":
            kept = 0
            for img_rel in img_rels:
                raw_img = RAW_DIR / img_rel
                if raw_img.exists():
                    (OUT_DIR / img_rel).write_bytes(raw_img.read_bytes())
                    kept += 1
            summary["splits"][split] = {"images": kept, "labels": 0}
            continue

        # Filter positives vs empty negatives
        positives: list[tuple[Path, str, dict[str, int]]] = []
        negatives: list[Path] = []
        for img_rel in img_rels:
            raw_img = RAW_DIR / img_rel
            raw_lbl = RAW_DIR / "labels" / split / f"{Path(img_rel).stem}.txt"
            if not raw_img.exists() or not raw_lbl.exists():
                continue
            remapped, cls_counts = remap_yolo_label(
                raw_lbl.read_text(encoding="utf-8", errors="ignore")
            )
            if remapped.strip():
                positives.append((raw_img, remapped, cls_counts))
            else:
                negatives.append(raw_img)

        max_negs = int(len(positives) * (args.max_neg_ratio / max(0.01, 1.0 - args.max_neg_ratio)))
        kept_negs = negatives[:max_negs]

        split_class_counts = {name: 0 for name in CANONICAL_NAMES}
        for raw_img, remapped, cls_counts in positives:
            (OUT_DIR / "images" / split / raw_img.name).write_bytes(raw_img.read_bytes())
            (OUT_DIR / "labels" / split / f"{raw_img.stem}.txt").write_text(remapped, encoding="utf-8")
            for k, v in cls_counts.items():
                split_class_counts[k] += v
                summary["class_totals"][k] += v

        for raw_img in kept_negs:
            (OUT_DIR / "images" / split / raw_img.name).write_bytes(raw_img.read_bytes())
            (OUT_DIR / "labels" / split / f"{raw_img.stem}.txt").write_text("", encoding="utf-8")

        summary["splits"][split] = {
            "raw_checked": len(img_rels),
            "positive_images": len(positives),
            "negative_background_images": len(kept_negs),
            "total_images": len(positives) + len(kept_negs),
            "class_boxes": split_class_counts,
        }

    (OUT_DIR / "data.yaml").write_text(
        f"path: {OUT_DIR.resolve()}\n"
        "train: images/train\n"
        "val: images/val\n"
        "test: images/test\n\n"
        f"nc: {len(CANONICAL_NAMES)}\n"
        f"names: {CANONICAL_NAMES}\n",
        encoding="utf-8",
    )

    meta_path = ROOT / "data" / "documentation" / "rdd2022_india_summary.json"
    meta_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
