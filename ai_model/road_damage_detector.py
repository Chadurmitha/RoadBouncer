"""
RoadBouncer – YOLO + OpenCV Road Damage Inference Module

Supported damage classes (aligned with RDD2022 & IIT Madras datasets):
  - longitudinal_crack (RDD2022 D00)
  - transverse_crack   (RDD2022 D10)
  - crocodile_crack    (RDD2022 D20 / Alligator)
  - pothole            (RDD2022 D40)

Important Rules:
  1. Never invent unsupported damage classes.
  2. Never treat AI predictions as confirmed public road hazards.
  3. Never infer GPS coordinates from image pixels.
"""

from __future__ import annotations

import base64
import json
import logging
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import cv2
import numpy as np

logger = logging.getLogger("roadbouncer.ai")

SUPPORTED_CLASSES: dict[str, str] = {
    "longitudinal_crack": "Longitudinal Crack (D00)",
    "transverse_crack": "Transverse Crack (D10)",
    "crocodile_crack": "Crocodile / Alligator Crack (D20)",
    "pothole": "Pothole (D40)",
}

CLASS_ALIASES: dict[str, str] = {
    "d00": "longitudinal_crack",
    "longitudinal crack": "longitudinal_crack",
    "longitudinal_crack": "longitudinal_crack",
    "d10": "transverse_crack",
    "transverse crack": "transverse_crack",
    "transverse_crack": "transverse_crack",
    "d20": "crocodile_crack",
    "alligator crack": "crocodile_crack",
    "crocodile crack": "crocodile_crack",
    "crocodile_crack": "crocodile_crack",
    "d40": "pothole",
    "pothole": "pothole",
    "potholes": "pothole",
}

CLASS_COLORS_BGR: dict[str, tuple[int, int, int]] = {
    "pothole": (0, 69, 255),
    "crocodile_crack": (0, 165, 255),
    "transverse_crack": (0, 215, 255),
    "longitudinal_crack": (255, 191, 0),
}


@dataclass
class DetectionBox:
    damage_class: str
    display_label: str
    confidence: float
    bbox_xyxy: list[int]

    def to_dict(self) -> dict[str, Any]:
        return {
            "damage_class": self.damage_class,
            "display_label": self.display_label,
            "confidence": round(self.confidence, 4),
            "bbox_xyxy": self.bbox_xyxy,
        }


class RoadDamageDetector:
    """Reusable YOLO + OpenCV detector with explicit weights provenance metadata."""

    def __init__(
        self,
        weights_path: str | None = None,
        conf_threshold: float = 0.25,
    ) -> None:
        default_weights = Path(__file__).resolve().parent / "weights" / "roadbouncer_yolo.pt"
        self.weights_path = weights_path or os.getenv("AI_MODEL_PATH") or str(default_weights)
        self.conf_threshold = conf_threshold
        self._yolo_model = None
        self.model_mode = "uninitialized"
        self.weights_origin = "none"
        self.base_model = "none"
        self.model_version = "1.0.0"
        self.eval_summary: dict[str, Any] = {}
        self._load_model()

    def _load_model(self) -> None:
        weights_file = Path(self.weights_path)
        if not weights_file.is_absolute() and not weights_file.exists():
            candidate = Path(__file__).resolve().parent / self.weights_path
            if candidate.exists():
                weights_file = candidate

        if weights_file.exists():
            try:
                from ultralytics import YOLO

                self._yolo_model = YOLO(str(weights_file))
                self.model_mode = "yolo_custom_weights"
                meta_file = weights_file.parent / "model_metadata.json"
                if meta_file.exists():
                    meta = json.loads(meta_file.read_text(encoding="utf-8"))
                    self.weights_origin = meta.get("weights_origin", "fine_tuned_on_rdd2022_india")
                    self.base_model = meta.get("base_model", "yolov8n.pt")
                    self.eval_summary = meta.get("held_out_val_metrics", {})
                else:
                    self.weights_origin = "custom_yolo_weights_unverified_metadata"
                    self.base_model = "yolo"
                logger.info("Loaded YOLO weights from %s (%s)", weights_file, self.weights_origin)
                return
            except Exception as exc:
                logger.warning("Failed to load YOLO weights: %s", exc)

        self._yolo_model = None
        self.model_mode = "opencv_diagnostic_demo_no_weights"
        self.weights_origin = "opencv_heuristic_no_trained_weights"
        self.base_model = "OpenCV AdaptiveThreshold"
        logger.warning(
            "YOLO weights not found at %s. Running in OpenCV diagnostic mode.",
            self.weights_path,
        )

    def _normalize_class(self, raw_label: str) -> str | None:
        return CLASS_ALIASES.get(raw_label.strip().lower())

    def _run_yolo(self, image_bgr: np.ndarray) -> list[DetectionBox]:
        results = self._yolo_model.predict(
            source=image_bgr, conf=self.conf_threshold, verbose=False
        )
        detections: list[DetectionBox] = []
        if not results:
            return detections
        result = results[0]
        names = result.names or {}
        if result.boxes is None:
            return detections

        for box in result.boxes:
            cls_idx = int(box.cls[0].item())
            raw_name = str(names.get(cls_idx, ""))
            canonical = self._normalize_class(raw_name)
            if canonical is None:
                continue
            conf = float(box.conf[0].item())
            x1, y1, x2, y2 = [int(round(v)) for v in box.xyxy[0].tolist()]
            detections.append(
                DetectionBox(
                    damage_class=canonical,
                    display_label=SUPPORTED_CLASSES[canonical],
                    confidence=conf,
                    bbox_xyxy=[x1, y1, x2, y2],
                )
            )
        return detections

    def _run_opencv_diagnostic(self, image_bgr: np.ndarray) -> list[DetectionBox]:
        h, w = image_bgr.shape[:2]
        gray = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2GRAY)
        blurred = cv2.GaussianBlur(gray, (7, 7), 0)
        roi_top = int(h * 0.25)
        roi = blurred[roi_top:, :]
        thresh = cv2.adaptiveThreshold(
            roi, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, 25, 9
        )
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
        closed = cv2.morphologyEx(thresh, cv2.MORPH_CLOSE, kernel, iterations=2)
        contours, _ = cv2.findContours(closed, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

        min_area = max(350, int(h * w * 0.004))
        max_area = int(h * w * 0.35)
        candidates: list[DetectionBox] = []

        for cnt in sorted(contours, key=cv2.contourArea, reverse=True):
            area = cv2.contourArea(cnt)
            if area < min_area or area > max_area:
                continue
            x, y, bw, bh = cv2.boundingRect(cnt)
            aspect = bw / max(1, bh)
            y_full = y + roi_top

            if aspect > 3.0 and bh < h * 0.12:
                cls_name = "transverse_crack"
            elif aspect < 0.45 and bw < w * 0.12:
                cls_name = "longitudinal_crack"
            else:
                cls_name = "pothole"

            norm_area = min(1.0, area / max(1.0, h * w * 0.08))
            conf = round(0.32 + 0.30 * norm_area, 3)
            if conf < self.conf_threshold:
                continue

            candidates.append(
                DetectionBox(
                    damage_class=cls_name,
                    display_label=SUPPORTED_CLASSES[cls_name],
                    confidence=conf,
                    bbox_xyxy=[x, y_full, x + bw, y_full + bh],
                )
            )
            if len(candidates) >= 5:
                break
        return candidates

    def _annotate_image(self, image_bgr: np.ndarray, detections: list[DetectionBox]) -> bytes:
        annotated = image_bgr.copy()
        for det in detections:
            x1, y1, x2, y2 = det.bbox_xyxy
            color = CLASS_COLORS_BGR.get(det.damage_class, (0, 200, 255))
            cv2.rectangle(annotated, (x1, y1), (x2, y2), color, 2)
            label = f"{det.damage_class} ({det.confidence:.2f})"
            (tw, th), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.55, 2)
            y_text = max(th + 8, y1)
            cv2.rectangle(annotated, (x1, y_text - th - 8), (x1 + tw + 8, y_text), color, -1)
            cv2.putText(
                annotated,
                label,
                (x1 + 4, y_text - 4),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.55,
                (255, 255, 255),
                2,
                cv2.LINE_AA,
            )

        ok, encoded = cv2.imencode(".jpg", annotated, [int(cv2.IMWRITE_JPEG_QUALITY), 88])
        if not ok:
            raise RuntimeError("Failed to encode annotated image")
        return encoded.tobytes()

    def predict_bytes(self, image_bytes: bytes) -> dict[str, Any]:
        arr = np.frombuffer(image_bytes, dtype=np.uint8)
        image_bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if image_bgr is None:
            raise ValueError("Invalid or corrupted image file")

        if self._yolo_model is not None:
            detections = self._run_yolo(image_bgr)
        else:
            detections = self._run_opencv_diagnostic(image_bgr)

        annotated_bytes = self._annotate_image(image_bgr, detections)
        annotated_b64 = base64.b64encode(annotated_bytes).decode("ascii")

        primary_class = detections[0].damage_class if detections else None
        max_conf = max((d.confidence for d in detections), default=None)

        return {
            "model_name": "RoadBouncer-YOLOv8n-RDD2022" if self._yolo_model else "RoadBouncer-OpenCV-Diagnostic",
            "model_version": self.model_version,
            "model_mode": self.model_mode,
            "weights_origin": self.weights_origin,
            "base_model": self.base_model,
            "eval_summary": self.eval_summary,
            "supported_classes": list(SUPPORTED_CLASSES.keys()),
            "is_ai_prediction": True,
            "requires_human_verification": True,
            "primary_damage_class": primary_class,
            "max_confidence": round(max_conf, 4) if max_conf is not None else None,
            "detections": [d.to_dict() for d in detections],
            "annotated_image_base64_jpeg": annotated_b64,
            "image_dimensions": {
                "width": int(image_bgr.shape[1]),
                "height": int(image_bgr.shape[0]),
            },
        }
