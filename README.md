# TerritoryIQ

Visual MedTech Territory Planner, Product Repository, and Live Quota Simulator powered by **MapLibre GL** vector maps, **CMS 2024 Medicare Physician & Inpatient Utilization**, **NPI Registry**, **US Census Geocoder**, and **CMS 2025 Open Payments**.

## Features
- **MedTech Product Repository:** Browse or search **16+ major MedTech companies** and **40+ flagship devices** across Structural Heart (TMTT, TAVR, LAAO), Electrophysiology, CRM, Interventional Cardiology, Peripheral Vascular, Orthopedics, Spine & Neuromodulation, Neurovascular, and Robotics—each pre-mapped to real CMS CPT/DRG codes, typical ASP, payer mix, and competitors.
- **AI Product-to-CPT Resolver (`/api/products/lookup`):** Type any niche device or startup product and Gemini resolves its CMS CPT/DRG codes, typical ASP, and competitor Open Payments keywords automatically.
- **Live CMS Territory Builder (`/api/territory/build`):** Enter any US state, metro area, or corridor (e.g., *"Waco down to the Valley, TX"*, *"Phoenix Metro, AZ"*, *"South Florida"*) to automatically pull verified physicians, hospital affiliations, inpatient DRG volumes, Census geocodes, and 2025 Open Payments relationships.
- **Modern Interactive Vector Map (MapLibre GL):** Smooth pan/zoom, real street & highway vector tiles (`Standard` Voyager, `Clean` Positron, `Dark` Matter), 3D tilt, quick-fly sub-region pills, and TAM-scaled Apple Maps-style markers.
- **Quota & What-If Impact Simulator:** Circular Quota Attainment Ring, Yearly/Monthly/Weekly cadence toggle, Medicare FFS→All-Payer multiplier, per-physician Current vs. What-If sliders, Sales Stage tracking, persistent Field Notes, Top Impact White-Space ranker, and 1-click **Auto-Build Path to 100% Quota**.

## Local Development
```bash
npm install
npm run dev
```
Open `http://localhost:3000`.
