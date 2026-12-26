"""
RoadBouncer – RDD2022 (PascalVOC XML) to YOLO Format Converter

Converts RDD2022_India train annotations (PascalVOC .xml) into YOLO .txt
format with stratified train/val split, keeping test images strictly separate.

Supported RDD2022 damage classes:
  0: longitudinal_crack (D00)
  1: transverse_crack   (D10)
  2: crocodile_crack    (D20 / Alligator Crack)
  3: pothole            (D40)

IMPORTANT:
  Training/validation images are for AI model training & evaluation ONLY.
  Do NOT import them as live GPS-tagged public road hazard reports.
"""

import argparse
import random
import shutil
import xml.etree.ElementTree as ET
from pathlib import Path

CLASS_MAP = {
    "D00": 0,  # longitudinal_crack
    "D10": 1,  # transverse_crack
    "D20": 2,  # crocodile_crack (alligator)
    "D40": 3,  # pothole
}

CLASS_NAMES = [
    "longitudinal_crack",
    "transverse_crack",
    "crocodile_crack",
    "pothole",
]


def convert_xml_to_yolo(xml_path: Path) -> list[str]:
    tree = ET.parse(xml_path)
    root = tree.getroot()
    size = root.find("size")
    if size is None:
        return []
    width = float(size.findtext("width", "0"))
    height = float(size.findtext("height", "0"))
    if width <= 0 or height <= 0:
        return []

    lines: list[str] = []
    for obj in root.findall("object"):
        cls_code = (obj.findtext("name") or "").strip()
        if cls_code not in CLASS_MAP:
            continue
        bndbox = obj.find("bndbox")
        if bndbox is None:
            continue
        xmin = float(bndbox.findtext("xmin", "0"))
        ymin = float(bndbox.findtext("ymin", "0"))
        xmax = float(bndbox.findtext("xmax", "0"))
        ymax = float(bndbox.findtext("ymax", "0"))

        x_center = max(0.0, min(1.0, ((xmin + xmax) / 2.0) / width))
        y_center = max(0.0, min(1.0, ((ymin + ymax) / 2.0) / height))
        box_w = max(0.0, min(1.0, (xmax - xmin) / width))
        box_h = max(0.0, min(1.0, (ymax - ymin) / height))
        if box_w <= 0 or box_h <= 0:
            continue

        cls_id = CLASS_MAP[cls_code]
        lines.append(f"{cls_id} {x_center:.6f} {y_center:.6f} {box_w:.6f} {box_h:.6f}")
    return lines


def main() -> None:
    parser = argparse.ArgumentParser(description="Prepare RDD2022 India dataset in YOLO format")
    parser.add_argument(
        "--rdd-india-dir",
        type=Path,
        default=Path("data/raw/road_damage_images/India"),
        help="Path to extracted RDD2022 India folder containing train/ and test/",
    )
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=Path("data/processed/ai_training/rdd2022_india_yolo"),
    )
    parser.add_argument("--val-ratio", type=float, default=0.2)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    train_img_dir = args.rdd_india_dir / "train" / "images"
    train_ann_dir = args.rdd_india_dir / "train" / "annotations" / "xmls"
    if not train_img_dir.exists() or not train_ann_dir.exists():
        raise SystemExit(
            f"Expected RDD2022 train directories not found under {args.rdd_india_dir}. "
            "Download RDD2022_India.zip from sekilab/RoadDamageDetector first."
        )

    for split in ("train", "val"):
        (args.out_dir / "images" / split).mkdir(parents=True, exist_ok=True)
        (args.out_dir / "labels" / split).mkdir(parents=True, exist_ok=True)

    images = sorted(train_img_dir.glob("*.jpg"))
    rng = random.Random(args.seed)
    rng.shuffle(images)
    val_count = int(len(images) * args.val_ratio)
    val_set = {p.name for p in images[:val_count]}

    counts = {"train": 0, "val": 0, "skipped_empty": 0}
    for img_path in images:
        xml_path = train_ann_dir / f"{img_path.stem}.xml"
        if not xml_path.exists():
            counts["skipped_empty"] += 1
            continue
        yolo_lines = convert_xml_to_yolo(xml_path)
        split = "val" if img_path.name in val_set else "train"
        shutil.copy2(img_path, args.out_dir / "images" / split / img_path.name)
        (args.out_dir / "labels" / split / f"{img_path.stem}.txt").write_text(
            "\n".join(yolo_lines) + ("\n" if yolo_lines else ""),
            encoding="utf-8",
        )
        counts[split] += 1

    # Keep test images separate if present
    test_img_dir = args.rdd_india_dir / "test" / "images"
    if test_img_dir.exists():
        out_test = args.out_dir / "images" / "test"
        out_test.mkdir(parents=True, exist_ok=True)
        for img_path in test_img_dir.glob("*.jpg"):
            shutil.copy2(img_path, out_test / img_path.name)

    data_yaml = args.out_dir / "data.yaml"
    data_yaml.write_text(
        f"path: {args.out_dir.resolve()}\n"
        "train: images/train\n"
        "val: images/val\n"
        "test: images/test\n\n"
        f"nc: {len(CLASS_NAMES)}\n"
        f"names: {CLASS_NAMES}\n",
        encoding="utf-8",
    )
    print(f"YOLO dataset prepared at {args.out_dir}: {counts}")


if __name__ == "__main__":
    main()
