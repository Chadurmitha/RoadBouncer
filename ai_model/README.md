---
title: RoadBouncer AI Inference
emoji: "\U0001F6E3\uFE0F"
colorFrom: amber
colorTo: slate
sdk: docker
app_port: 7860
---

# RoadBouncer – AI Road Damage Detection Module (`ai_model/`)

## Supported Damage Classes
RoadBouncer strictly supports four road-damage classes matching **RDD2022** (`sekilab/RoadDamageDetector`) and **IIT Madras Pothole Detection** (`pothole-detection-huf2x`):
- `longitudinal_crack` (`D00`)
- `transverse_crack` (`D10`)
- `crocodile_crack` (`D20` / Alligator Crack)
- `pothole` (`D40`)

---

## Training YOLOv8 on RDD2022 India + IIT Madras Datasets

1. **Prepare RDD2022 India in YOLO format:**
   ```bash
   python scripts/prepare_rdd2022_yolo.py --rdd-india-dir data/raw/road_damage_images/India
   ```
2. **Train YOLOv8 Nano (CPU-friendly for cloud deployment):**
   ```bash
   yolo detect train \
     model=yolov8n.pt \
     data=data/processed/ai_training/rdd2022_india_yolo/data.yaml \
     epochs=50 \
     imgsz=640 \
     batch=16 \
     project=ai_model/runs \
     name=roadbouncer_rdd2022
   ```
3. **Deploy Trained Weights:**
   Copy `best.pt` to `ai_model/weights/roadbouncer_yolo.pt` (or host via Hugging Face Hub / Spaces).

> **Important:** When `ai_model/weights/roadbouncer_yolo.pt` is not present, `RoadDamageDetector` switches to `opencv_diagnostic_demo_no_weights` mode and explicitly reports `model_mode` so uncalibrated contour detections are never misrepresented as trained YOLO predictions. All AI detections require human review before becoming public road hazards.
