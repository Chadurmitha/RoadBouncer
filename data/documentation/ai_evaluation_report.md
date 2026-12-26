# RoadBouncer – AI Road Damage Detection Training & Evaluation Report

**Weights File:** `ai_model/weights/roadbouncer_yolo.pt`  
**Origin:** Fine-tuned from `yolov8n.pt` (COCO pretrained) on **RDD2022 India** (`CC BY-SA 4.0`)  
**Training Config:** `10` epochs, `imgsz=416`, `batch=16`, `cos_lr=True`, CPU (`2690.7 s`)

---

## 1. Root Cause Investigation of Initial Pothole `0.0` Metrics & Improvements Made

1. **61.6% Empty Background Ratio:** Upstream `RDD2022_India` frames included `43` non-target `D44` (crosswalk blur) boxes and unannotated negative frames, leaving `154 / 250` (`61.6%`) training labels empty. This suppressed positive detection gradients.
2. **Small Pothole Bounding Boxes at `320px`:** `35 / 95` training potholes covered `< 0.5%` of image area (`min 0.059%` on `720x720` frames), shrinking below ~`15px` at `imgsz=320`.
3. **Short Warmup-Dominated Run:** `5` epochs with `3.0` warmup epochs meant minimal post-warmup convergence.
4. **Fixes Applied:** Expanded download to `1,000` train / `400` val images, capped empty background frames at `15%` (`--max-neg-ratio 0.15`), increased resolution to `imgsz=416`, and trained for `10` epochs with cosine LR decay and `1.5`-epoch warmup.

---

## 2. Quantitative Evaluation (Held-Out `val` Split)

- **Overall Precision:** `0.1827`
- **Overall Recall:** `0.1201`
- **Overall mAP50:** `0.0796`
- **Overall mAP50-95:** `0.0355`

| Class | Precision | Recall | mAP50 | mAP50-95 |
|-------|-----------|--------|-------|----------|
| `longitudinal_crack` | 0.0 | 0.0 | 0.0 | 0.0 |
| `transverse_crack` | 0.0 | 0.0 | 0.0 | 0.0 |
| `crocodile_crack` | 0.3235 | 0.3498 | 0.2283 | 0.1018 |
| `pothole` | 0.4073 | 0.1307 | 0.0901 | 0.04 |

---

## 3. Confusion Matrix (Held-Out `val` Split, Rows = Predicted, Cols = Ground Truth)

| Pred \ True | longitudinal_crack | transverse_crack | crocodile_crack | pothole | background |
|---|---|---|---|---|---|
| **longitudinal_crack** | 0 | 0 | 0 | 0 | 0 |
| **transverse_crack** | 0 | 0 | 0 | 0 | 0 |
| **crocodile_crack** | 3 | 0 | 39 | 0 | 89 |
| **pothole** | 2 | 0 | 1 | 16 | 24 |
| **background** | 87 | 5 | 68 | 105 | 0 |

---

## 4. Held-Out `test` Split Inference Check (`50` Indian Road Images)

- **Images with >= 1 Detection (`conf >= 0.25`):** `15 / 50`
- **Average CPU Inference Latency:** `70.0 ms / image`
- **Predicted Boxes by Class:** `{"pothole": 2, "crocodile_crack": 15}`
- **Production Readiness Disclosure:** This CPU-trained model is a working prototype baseline, **not** yet production-ready; GPU training on the full `~7,700`-image RDD2022 India + IIT Madras dataset at `640px` for `50+` epochs is recommended before field deployment, and all AI outputs strictly require human verification.
