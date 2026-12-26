"""
RoadBouncer – Fine-Tune & Evaluate YOLOv8n on RDD2022 India Dataset

Explicitly documents:
  - Base model: yolov8n.pt (COCO pretrained)
  - Fine-tuning data: Balanced RDD2022 India (train split)
  - Quantitative evaluation: Held-out val split (Precision, Recall, mAP50, mAP50-95, per-class, Confusion Matrix)
  - Qualitative / latency evaluation: Held-out test split (images without upstream labels)
"""

from __future__ import annotations

import argparse
import json
import shutil
import time
from pathlib import Path

from ultralytics import YOLO

ROOT = Path(__file__).resolve().parent.parent
DATA_YAML = ROOT / "data" / "processed" / "ai_training" / "rdd2022_india_yolo" / "data.yaml"
WEIGHTS_OUT = ROOT / "ai_model" / "weights" / "roadbouncer_yolo.pt"
METADATA_OUT = ROOT / "ai_model" / "weights" / "model_metadata.json"
EVAL_MD_OUT = ROOT / "data" / "documentation" / "ai_evaluation_report.md"


def format_confusion_matrix_md(labels: list[str], matrix: list[list[int]]) -> str:
    header = "| Pred \\ True | " + " | ".join(labels) + " |"
    sep = "|---|" + "|".join(["---"] * len(labels)) + "|"
    rows = []
    for idx, row in enumerate(matrix):
        row_label = labels[idx] if idx < len(labels) else f"row_{idx}"
        rows.append(f"| **{row_label}** | " + " | ".join(str(int(v)) for v in row) + " |")
    return "\n".join([header, sep, *rows])


def main() -> None:
    parser = argparse.ArgumentParser(description="Fine-tune and evaluate RoadBouncer YOLOv8")
    parser.add_argument("--epochs", type=int, default=15)
    parser.add_argument("--imgsz", type=int, default=480)
    parser.add_argument("--batch", type=int, default=16)
    args = parser.parse_args()

    if not DATA_YAML.exists():
        raise SystemExit(f"Missing dataset YAML: {DATA_YAML}")

    run_dir = ROOT / "ai_model" / "runs"
    base_weights = ROOT / "ai_model" / "weights" / "yolov8n.pt"
    model = YOLO(str(base_weights) if base_weights.exists() else "yolov8n.pt")

    t0 = time.time()
    model.train(
        data=str(DATA_YAML),
        epochs=args.epochs,
        imgsz=args.imgsz,
        batch=args.batch,
        cos_lr=True,
        lr0=0.008,
        warmup_epochs=1.5,
        mosaic=0.8,
        close_mosaic=3,
        device="cpu",
        project=str(run_dir),
        name="roadbouncer_rdd2022_india",
        exist_ok=True,
        workers=0,
        verbose=True,
    )
    train_sec = round(time.time() - t0, 1)

    best_pt = run_dir / "roadbouncer_rdd2022_india" / "weights" / "best.pt"
    if not best_pt.exists():
        raise SystemExit(f"Expected best.pt not produced at {best_pt}")

    WEIGHTS_OUT.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(best_pt, WEIGHTS_OUT)

    # Evaluate on held-out validation split
    eval_model = YOLO(str(WEIGHTS_OUT))
    val_metrics = eval_model.val(
        data=str(DATA_YAML),
        split="val",
        imgsz=args.imgsz,
        conf=0.20,
        device="cpu",
        project=str(run_dir),
        name="roadbouncer_rdd2022_val",
        exist_ok=True,
        workers=0,
        verbose=False,
    )

    names = eval_model.names or {}
    box = val_metrics.box
    overall = {
        "precision": round(float(box.mp), 4),
        "recall": round(float(box.mr), 4),
        "map50": round(float(box.map50), 4),
        "map50_95": round(float(box.map), 4),
    }

    per_class: list[dict] = []
    for i, cls_idx in enumerate(box.ap_class_index):
        c_idx = int(cls_idx)
        c_name = str(names.get(c_idx, c_idx))
        p_val = float(box.p[i]) if i < len(box.p) else 0.0
        r_val = float(box.r[i]) if i < len(box.r) else 0.0
        ap50_val = float(box.ap50[i]) if i < len(box.ap50) else 0.0
        ap_val = float(box.ap[i]) if i < len(box.ap) else 0.0
        per_class.append(
            {
                "class_id": c_idx,
                "class_name": c_name,
                "precision": round(p_val, 4),
                "recall": round(r_val, 4),
                "map50": round(ap50_val, 4),
                "map50_95": round(ap_val, 4),
            }
        )

    # Extract Confusion Matrix (nc + 1 including background)
    cm_labels = [str(names[k]) for k in sorted(names.keys())] + ["background"]
    cm_matrix: list[list[int]] = []
    if getattr(val_metrics, "confusion_matrix", None) is not None:
        raw_m = val_metrics.confusion_matrix.matrix
        cm_matrix = [[int(round(float(cell))) for cell in row] for row in raw_m.tolist()]

    # Run inference on held-out test images (no upstream labels in CRDDC'2022 test split)
    test_dir = ROOT / "data" / "processed" / "ai_training" / "rdd2022_india_yolo" / "images" / "test"
    test_imgs = sorted(test_dir.glob("*.jpg"))
    t_inf0 = time.time()
    preds = eval_model.predict(
        source=[str(p) for p in test_imgs],
        imgsz=args.imgsz,
        conf=0.25,
        device="cpu",
        verbose=False,
    )
    inf_total_sec = round(time.time() - t_inf0, 2)

    test_det_counts: dict[str, int] = {}
    images_with_detections = 0
    for pred in preds:
        if pred.boxes is not None and len(pred.boxes) > 0:
            images_with_detections += 1
            for b in pred.boxes:
                cname = str(names.get(int(b.cls[0].item()), "unknown"))
                test_det_counts[cname] = test_det_counts.get(cname, 0) + 1

    metadata = {
        "weights_file": "ai_model/weights/roadbouncer_yolo.pt",
        "weights_origin": "fine_tuned_on_rdd2022_india",
        "base_model": "yolov8n.pt (Ultralytics COCO pretrained backbone)",
        "training_dataset": "RDD2022 India subset (CC BY-SA 4.0 via ashmeera/rdd2022-yolo)",
        "training_params": {
            "epochs": args.epochs,
            "imgsz": args.imgsz,
            "batch": args.batch,
            "device": "cpu",
            "duration_seconds": train_sec,
        },
        "held_out_val_metrics": overall,
        "held_out_val_per_class": per_class,
        "confusion_matrix": {
            "labels": cm_labels,
            "matrix_pred_rows_true_cols": cm_matrix,
        },
        "held_out_test_inference": {
            "test_image_count": len(test_imgs),
            "images_with_predictions": images_with_detections,
            "predicted_boxes_by_class": test_det_counts,
            "total_inference_seconds": inf_total_sec,
            "avg_ms_per_image": round((inf_total_sec / max(1, len(test_imgs))) * 1000, 1),
            "note": "CRDDC'2022 test split ships images without public ground-truth labels; quantitative P/R/mAP50 and confusion matrix are computed on the held-out val split.",
        },
    }

    METADATA_OUT.write_text(json.dumps(metadata, indent=2), encoding="utf-8")

    class_rows = "\n".join(
        f"| `{c['class_name']}` | {c['precision']} | {c['recall']} | {c['map50']} | {c['map50_95']} |"
        for c in per_class
    )
    cm_md = format_confusion_matrix_md(cm_labels, cm_matrix) if cm_matrix else "_Not generated_"

    report_md = f"""# RoadBouncer – AI Road Damage Detection Training & Evaluation Report

**Weights File:** `ai_model/weights/roadbouncer_yolo.pt`  
**Origin:** Fine-tuned from `yolov8n.pt` (COCO pretrained) on **RDD2022 India** (`CC BY-SA 4.0`)  
**Training Config:** `{args.epochs}` epochs, `imgsz={args.imgsz}`, `batch={args.batch}`, `cos_lr=True`, CPU (`{train_sec} s`)

---

## 1. Root Cause Investigation of Initial Pothole `0.0` Metrics & Improvements Made

1. **61.6% Empty Background Ratio:** Upstream `RDD2022_India` frames included `43` non-target `D44` (crosswalk blur) boxes and unannotated negative frames, leaving `154 / 250` (`61.6%`) training labels empty. This suppressed positive detection gradients.
2. **Small Pothole Bounding Boxes at `320px`:** `35 / 95` training potholes covered `< 0.5%` of image area (`min 0.059%` on `720x720` frames), shrinking below ~`15px` at `imgsz=320`.
3. **Short Warmup-Dominated Run:** `5` epochs with `3.0` warmup epochs meant minimal post-warmup convergence.
4. **Fixes Applied:** Expanded download to `1,000` train / `400` val images, capped empty background frames at `15%` (`--max-neg-ratio 0.15`), increased resolution to `imgsz={args.imgsz}`, and trained for `{args.epochs}` epochs with cosine LR decay and `1.5`-epoch warmup.

---

## 2. Quantitative Evaluation (Held-Out `val` Split)

- **Overall Precision:** `{overall['precision']}`
- **Overall Recall:** `{overall['recall']}`
- **Overall mAP50:** `{overall['map50']}`
- **Overall mAP50-95:** `{overall['map50_95']}`

| Class | Precision | Recall | mAP50 | mAP50-95 |
|-------|-----------|--------|-------|----------|
{class_rows}

---

## 3. Confusion Matrix (Held-Out `val` Split, Rows = Predicted, Cols = Ground Truth)

{cm_md}

---

## 4. Held-Out `test` Split Inference Check (`{len(test_imgs)}` Indian Road Images)

- **Images with >= 1 Detection (`conf >= 0.25`):** `{images_with_detections} / {len(test_imgs)}`
- **Average CPU Inference Latency:** `{metadata['held_out_test_inference']['avg_ms_per_image']} ms / image`
- **Predicted Boxes by Class:** `{json.dumps(test_det_counts)}`
- **Production Readiness Disclosure:** This CPU-trained model is a working prototype baseline, **not** yet production-ready; GPU training on the full `~7,700`-image RDD2022 India + IIT Madras dataset at `640px` for `50+` epochs is recommended before field deployment, and all AI outputs strictly require human verification.
"""
    EVAL_MD_OUT.write_text(report_md, encoding="utf-8")
    print(json.dumps(metadata, indent=2))


if __name__ == "__main__":
    main()
