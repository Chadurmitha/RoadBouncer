# RoadBouncer – India-wide Smart Road Safety & Infrastructure Intelligence System

**Tagline:** Making Roads Safer for Drivers and Smarter for Authorities  
**Main Concept:** Detect. Protect. Improve.  
**Vision:** The Road Shouldn't Surprise You.

**Team:** `infinityLoop` – Chadurmitha A | Rithika Sree V  
**Institution:** Sri Krishna Deemed to be University

---

## 1. Theme and Problem Definition

**Theme:** Road Safety and Intelligent Road Infrastructure.

Road users in India face dangerous road conditions such as potholes, damaged surfaces, unsafe road sections and inadequate road-condition information. Drivers may not receive timely warnings about hazards, while authorities may lack a centralised and transparent system to organise road-condition reports and inspection priorities.

RoadBouncer aims to connect driver safety information with road infrastructure intelligence through a shared digital platform.

## 2. Road Users and Places Affected

The primary users are:

- **Drivers:** People travelling on city roads, rural roads and highways.
- **Government inspectors:** Officials responsible for inspecting and maintaining roads.
- **Road maintenance authorities:** Departments responsible for identifying and addressing road infrastructure problems.
- **Other road users:** Two-wheeler riders, pedestrians and public transport users who may be affected by unsafe road conditions.

The problem can occur across urban, rural and highway environments, particularly where road damage is not reported, inspected or repaired promptly.

## 3. Proposed Solution

RoadBouncer is an India-wide road-safety and infrastructure-intelligence prototype with two main modules.

### A. Driver Safety Module

A Progressive Web Application (PWA) designed to help drivers access road-safety information.

Key features:

- Smart navigation interface.
- GPS-based estimated speed monitoring.
- Speed-limit comparison where verified road-specific data is available.
- Visual and voice-alert interface.
- Road-hazard warnings along routes where hazard information is available.
- Mobile-friendly interface.

### B. Government Road Intelligence Module

A dashboard designed to help authorities organise road-condition information.

Key features:

- Multi-state road intelligence dashboard.
- Road image upload interface.
- YOLO and OpenCV-based road-damage detection approach.
- Human review and verification workflow.
- Inspection-priority information.
- Unmet Road Needs tracking.

The proposed Unmet Road Needs lifecycle includes:

1. Needs Inspection
2. Awaiting Verification
3. Repair Status Unknown
4. Inspection Completed
5. Repair Confirmed

These statuses help distinguish reported problems from inspected and confirmed repair outcomes.

## 4. Novelty and Innovation

RoadBouncer combines driver-focused safety information and government-focused road infrastructure monitoring in one platform.

Its distinguishing ideas include:

- **Two connected modules:** Driver safety and government road intelligence.
- **AI-assisted inspection:** Road images can be analysed using a YOLO and OpenCV-based approach.
- **Human verification:** AI-generated results are intended to support, not replace, human inspection.
- **Transparent tracking:** Road problems can be tracked through different inspection and repair stages.
- **Geographical coverage tracking:** State and Union Territory coverage is represented in the database.
- **Scalable architecture:** A shared PostgreSQL and PostGIS database is intended to support location-based road information.

Unlike a navigation-only application, RoadBouncer also focuses on how road-condition information can support infrastructure inspection and maintenance.

## 5. Road Safety Impact and Measurement

RoadBouncer aims to support safer journeys and more organised road maintenance.

Potential outcomes include:

- Improved awareness of reported road hazards.
- Better access to available road-condition information.
- Faster identification of locations that require inspection.
- More organised tracking of reported road problems.
- Improved visibility of inspection and repair progress.

Possible evaluation metrics:

| Metric | How it can be measured |
|---|---|
| Hazard reporting | Number of road hazards recorded |
| Inspection coverage | Number of locations inspected |
| Detection performance | Precision and recall on labelled test images |
| Verification progress | Number of reports reviewed |
| Repair tracking | Number of reports with confirmed repair status |
| Alert performance | Accuracy and timeliness of tested alerts |

These are proposed evaluation measures. Actual improvements in road safety must be established through testing and field deployment.

## 6. Evidence and Dataset Sources

RoadBouncer uses public road-related datasets and clearly labelled demonstration data.

### Data sources

**1. Ministry of Road Transport and Highways (MoRTH)**

Official road accident statistics are used as a source of national and state-level road-safety information.

Website: https://morth.nic.in/

**2. OpenStreetMap (OSM)**

OpenStreetMap geographical data is used for road-network and corridor information.

Website: https://www.openstreetmap.org/

**3. Geofabrik**

Regional OpenStreetMap extracts are used for geographical data processing.

Website: https://download.geofabrik.de/asia/india.html

**4. RDD2022 – Road Damage Detection Dataset**

A research dataset used as a reference for road-damage detection development and evaluation.

Dataset repository: https://github.com/sekilab/RoadDamageDetector

### Evidence and limitations

The prototype includes official MoRTH accident statistics, regional OSM extracts and explicitly labelled demonstration fixtures.

The current data inventory covers all 36 States and Union Territories for the accident-statistics component. The available OSM corridor extracts cover selected geographical areas; they do not represent complete road-level coverage across India.

Demonstration records must not be interpreted as verified real-world road hazards.

## 7. How RoadBouncer Works – System Architecture

RoadBouncer follows a modular architecture.

### Technology Stack

| Component | Technology |
|---|---|
| Frontend | React, TypeScript, Vite |
| Styling | Tailwind CSS |
| Backend | Python, FastAPI |
| Database | PostgreSQL |
| Geospatial support | PostGIS |
| AI approach | YOLO and OpenCV |
| Frontend hosting | Vercel |
| Backend hosting | Render |
| Database hosting | Neon PostgreSQL |

### Architecture Flow

1. A driver accesses the RoadBouncer PWA.
2. Available location and road information is used to support navigation and safety features.
3. Road-condition information can be displayed where relevant data is available.
4. An inspector can access the government dashboard and submit road images.
5. The AI component is designed to analyse road images for possible damage.
6. Human review is intended to verify inspection findings.
7. Road-condition information can be organised and tracked through the database.

### Architecture Diagram

```text
             ROADBOUNCER PLATFORM
                      |
          +-----------+-----------+
          |                       |
     DRIVER MODULE          GOVERNMENT MODULE
          |                       |
     Navigation              Inspector Dashboard
     GPS Interface           Image Upload
     Safety Alerts           AI Damage Analysis
          |                       |
          +-----------+-----------+
                      |
                FASTAPI BACKEND
                      |
              POSTGRESQL + POSTGIS
                      |
             ROAD INFORMATION DATA
```

## 8. Feasibility and Estimated Deployment Cost

RoadBouncer is designed using commonly available web technologies and open-source tools.

### Potential deployment stakeholders

- State Public Works Departments (PWD).
- National and state highway authorities.
- Municipal road-maintenance departments.
- Local road inspection teams.

### Suggested implementation approach

1. Start with a limited geographical pilot.
2. Collect and validate road-condition information.
3. Test the driver and inspector modules.
4. Evaluate AI detection performance using labelled images.
5. Expand geographical coverage after successful testing.

### Indicative cost considerations

The following are rough planning estimates, not vendor quotations.

| Component | Estimated cost |
|---|---|
| Prototype development | Student-developed prototype |
| Open-source software | No licence fee for selected tools |
| Initial cloud hosting | Free tiers, subject to provider limits |
| Larger-scale cloud hosting | Depends on usage and provider |
| GPS-enabled smartphones | Existing compatible devices can be used |
| Field inspections | Depends on staff and travel requirements |

A real government deployment would require infrastructure, hosting, maintenance, field validation and operational funding.

## 9. Repository Structure

```text
RoadBouncer/
├── frontend/                  # React + TypeScript + Vite PWA
├── backend/                   # Python FastAPI REST API
├── ai_model/                  # YOLO and OpenCV model resources
├── data/
│   ├── raw/                   # Original datasets and extracts
│   ├── processed/             # Cleaned and processed datasets
│   ├── database/              # SQL schema and migrations
│   └── documentation/         # Dataset inventory and quality reports
├── scripts/                   # Data download, processing and import scripts
├── deployment/                # Deployment documentation
├── .env.example               # Environment variable template
├── .gitignore
├── render.yaml
└── README.md
```

## 10. Setup and Run Instructions

### Prerequisites

- Node.js 20 or later.
- Python 3.10 or later.
- PostgreSQL with PostGIS.
- Git.

### Step 1: Clone the repository

```bash
git clone https://github.com/Chadurmitha/RoadBouncer.git
cd RoadBouncer
```

### Step 2: Configure environment variables

Copy the example environment file:

```bash
cp .env.example .env
```

Configure the required database and service variables using your own credentials. Never upload private credentials or `.env` files to GitHub.

### Step 3: Download available datasets

```bash
node scripts/download_datasets.mjs
```

Optional regional download:

```bash
node scripts/download_datasets.mjs --zone=northern-zone
```

### Step 4: Process datasets

```bash
node scripts/process_datasets.mjs
```

### Step 5: Install database dependencies

```bash
pip install psycopg[binary] python-dotenv
```

### Step 6: Initialise the database schema

```bash
python scripts/import_to_postgres.py --init-schema
```

Refer to the deployment documentation for additional configuration and hosting instructions.

[Deployment Architecture Guide](https://github.com/Chadurmitha/RoadBouncer/blob/main/deployment/DEPLOYMENT_ARCHITECTURE.md)

## 11. Current Implementation Status and Limitations

RoadBouncer is a working software prototype under development.

- The React-based frontend and dashboard interfaces are available.
- The FastAPI backend is deployed.
- PostgreSQL database infrastructure is configured.
- Public datasets and geographical data processing are included in the project.
- YOLO model resources are included in the repository.
- Production AI inference still requires service configuration and validation.
- GPS speed monitoring and automatic speed alerts require further real-device testing.
- Road-hazard coverage depends on the availability and verification of geographical data.
- Government integration and official field deployment are future possibilities, not current capabilities.

RoadBouncer does not claim legally certified speed measurements, complete live hazard coverage across India, or official government integration.

## Conclusion

RoadBouncer aims to make road safety more proactive by connecting driver awareness with road infrastructure intelligence.

Through navigation support, road-condition information, AI-assisted inspection and transparent issue tracking, the project proposes a scalable approach to identifying and managing road infrastructure problems.

**RoadBouncer – Detect. Protect. Improve.**
