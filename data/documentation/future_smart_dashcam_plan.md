# RoadBouncer – Future Smart Dashcam Hardware Concept (Not Yet Implemented)

> **Status Notice:** This document describes a **PROPOSED FUTURE HARDWARE CONCEPT** (Phase 8 of the RoadBouncer Roadmap). No physical dashcam hardware, firmware, or edge-device build has been implemented in the current software prototype.

---

## 1. Proposed System Architecture & Workflow
1. **In-Vehicle Mounting:** Dedicated wide-angle camera mounted inside commercial, public-transport, or private vehicles.
2. **Edge Capture & Inference:** Embedded compute unit (e.g., Raspberry Pi 5 + AI Hat / NVIDIA Jetson Orin Nano) runs lightweight quantized YOLO inference on road-surface frames.
3. **Geotagging & Buffering:** External GNSS/GPS receiver attaches latitude, longitude, speed estimate, and UTC timestamp; records buffer locally on industrial microSD/NVMe when cellular coverage drops.
4. **Deferred Sync:** When 4G/Wi-Fi connectivity returns, only cropped damage metadata and compressed frames upload to RoadBouncer's `ai_detection_results` queue.
5. **Human Review Gate:** Uploaded detections remain `pending_review` until verified by an authorised reviewer before appearing as driver hazard warnings.

## 2. Candidate Hardware Components (Future Scope)
- **Compute:** Raspberry Pi 5 / NVIDIA Jetson Orin Nano
- **Optical Sensor:** 1080p/4K automotive-grade wide-dynamic-range (WDR) camera module with glare filter
- **Positioning:** Multi-constellation GNSS/GPS module (GPS + NavIC/GLONASS)
- **Storage & Power:** High-endurance industrial storage + supercapacitor-backed automotive power supply
- **Connectivity:** 4G LTE / Wi-Fi offload module

## 3. Target Vehicle Fleets
- Municipal & state highway inspection vehicles
- State transport buses & intercity coaches
- Commercial trucks & last-mile delivery fleets
- Taxis, cabs, and consenting private vehicles

## 4. Privacy, Consent, Data Protection & Field-Testing Considerations
- **Informed Consent:** Fleet operators and drivers must explicitly opt in with clear cabin/dashboard notice.
- **PII Redaction:** License plates and pedestrian faces must be blurred or discarded at the edge prior to cloud upload; raw continuous video is never uploaded by default.
- **Data Minimisation & Retention:** Store only road-surface frames containing candidate damage detections with bounded retention periods.
- **Security:** Mutual TLS / per-device API tokens, signed firmware updates, and encrypted local buffer storage.
- **Field Testing:** Before any deployment, conduct closed-track and controlled urban trials in Coimbatore across daytime, dusk, glare, and monsoon lighting conditions to measure false-positive rates and thermal durability.
