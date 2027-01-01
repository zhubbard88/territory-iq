'use client';

import React, { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import { Layers, Mountain } from 'lucide-react';
import {
  BasemapStyle,
  MedTechProduct,
  PhysicianScenario,
  RegionView,
  TerritoryDataset,
  TerritoryHospital,
  VolumeCadence,
  VolumeMode,
} from '@/lib/types';
import { computeHospitalStats, formatCadence, HospitalStats } from '@/lib/territoryMath';

function buildRasterStyle(style: BasemapStyle): maplibregl.StyleSpecification {
  const bg = style === 'dark' ? '#16181d' : style === 'positron' ? '#f1f2f4' : '#e8eef2';
  const sources: maplibregl.StyleSpecification['sources'] = {
    'esri-base': {
      type: 'raster',
      tiles: [`/api/tiles/${style}/{z}/{x}/{y}`],
      tileSize: 256,
      maxzoom: 19,
      attribution: '© Esri · OpenStreetMap',
    },
  };
  const layers: maplibregl.StyleSpecification['layers'] = [
    { id: 'bg', type: 'background', paint: { 'background-color': bg } },
    { id: 'esri-base-layer', type: 'raster', source: 'esri-base', minzoom: 0, maxzoom: 20 },
  ];

  if (style === 'positron' || style === 'dark') {
    sources['esri-labels'] = {
      type: 'raster',
      tiles: [`/api/tiles/${style}_labels/{z}/{x}/{y}`],
      tileSize: 256,
      maxzoom: 16,
    };
    layers.push({ id: 'esri-labels-layer', type: 'raster', source: 'esri-labels', minzoom: 0, maxzoom: 17 });
  }

  return { version: 8, sources, layers };
}

interface TerritoryMapProps {
  dataset: TerritoryDataset;
  product: MedTechProduct;
  mode: VolumeMode;
  cadence: VolumeCadence;
  payerMult: number;
  scenarios: Record<string, PhysicianScenario>;
  selectedCcn: string;
  onSelectHospital: (ccn: string) => void;
  flyRequest: { center: [number, number]; zoom: number; nonce: number } | null;
}

function shortHospitalLabel(name: string): string {
  return name
    .replace('(incl. Heart Hospital of Austin)', '')
    .replace('(Doctors Hospital at Renaissance)', '')
    .replace('(Doctors Regional)', '')
    .replace('Medical Center', '')
    .replace('Baylor Scott & White', 'BSW')
    .replace('South Texas Health System', 'STHS')
    .replace('CHRISTUS Spohn Hospital', 'Spohn')
    .replace('CHRISTUS Santa Rosa -', 'Santa Rosa')
    .replace('University Hospital (UT Health San Antonio)', 'University / UT')
    .replace('Hospital', '')
    .trim()
    .slice(0, 22);
}

export default function TerritoryMap({
  dataset,
  product,
  mode,
  cadence,
  payerMult,
  scenarios,
  selectedCcn,
  onSelectHospital,
  flyRequest,
}: TerritoryMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);

  const [basemap, setBasemap] = useState<BasemapStyle>('voyager');
  const [is3D, setIs3D] = useState(false);
  const [activeRegionId, setActiveRegionId] = useState<string>('all');
  const [isZoomedIn, setIsZoomedIn] = useState(dataset.defaultZoom >= 8.5);
  const [hovered, setHovered] = useState<{ hospital: TerritoryHospital; stats: HospitalStats } | null>(null);

  // Initialize MapLibre once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    maplibregl.setWorkerUrl('/maplibre-worker.js');

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: buildRasterStyle('voyager'),
      center: dataset.defaultCenter,
      zoom: dataset.defaultZoom,
      pitch: 0,
      bearing: 0,
      attributionControl: { compact: true },
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'bottom-right');
    map.on('zoomend', () => {
      setIsZoomedIn(map.getZoom() >= 8.6);
    });
    mapRef.current = map;

    return () => {
      markersRef.current.forEach(m => m.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch basemap style cleanly
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setStyle(buildRasterStyle(basemap));
  }, [basemap]);

  // Smooth 3D tilt toggle
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({ pitch: is3D ? 45 : 0, duration: 500 });
  }, [is3D]);

  // Re-center when a new dataset is built/loaded
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    setActiveRegionId('all');
    setIsZoomedIn(dataset.defaultZoom >= 8.6);
    map.flyTo({
      center: dataset.defaultCenter,
      zoom: dataset.defaultZoom,
      duration: 950,
      essential: true,
    });
  }, [dataset.id, dataset.defaultCenter, dataset.defaultZoom]);

  // Handle explicit fly-to requests (e.g. clicking a hospital row in the table)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyRequest) return;
    map.flyTo({
      center: flyRequest.center,
      zoom: flyRequest.zoom,
      duration: 800,
      essential: true,
    });
  }, [flyRequest]);

  // Render & update custom Apple Maps-style hospital markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach(m => m.remove());
    markersRef.current = [];

    const statsList = dataset.hospitals.map(h => ({
      hospital: h,
      stats: computeHospitalStats(h, product, dataset.id, mode, payerMult, scenarios),
    }));
    const maxTam = Math.max(1, ...statsList.map(x => x.stats.tam));

    // Sort so selected & higher-TAM pins sit cleanly on top
    statsList.sort((a, b) => a.stats.tam - b.stats.tam);

    for (const { hospital, stats } of statsList) {
      if (!hospital.lat || !hospital.lng) continue;
      const isSelected = hospital.ccn === selectedCcn;

      const size = Math.round(28 + Math.sqrt(stats.tam / maxTam) * 18);
      const color =
        stats.status === 'captured'
          ? '#24a148'
          : stats.status === 'growth'
            ? '#d97706'
            : '#0071e3';

      const el = document.createElement('div');
      el.className = `tiq-marker${isSelected ? ' selected' : ''}`;
      el.style.zIndex = isSelected ? '30' : String(Math.round((stats.tam / maxTam) * 15) + 1);
      el.setAttribute('data-ccn', hospital.ccn);

      const bubble = document.createElement('div');
      bubble.className = 'tiq-marker-bubble';
      bubble.style.width = `${size}px`;
      bubble.style.height = `${size}px`;
      bubble.style.backgroundColor = color;
      bubble.textContent = String(stats.tam);
      el.appendChild(bubble);

      // Show crisp pill label for selected pin, or top hubs when zoomed in so labels never collide
      if (isSelected || (isZoomedIn && stats.tam >= maxTam * 0.28)) {
        const lbl = document.createElement('div');
        lbl.className = 'tiq-marker-label';
        lbl.textContent = shortHospitalLabel(hospital.name);
        el.appendChild(lbl);
      }

      el.addEventListener('click', (e) => {
        e.stopPropagation();
        onSelectHospital(hospital.ccn);
        map.easeTo({
          center: [hospital.lng, hospital.lat],
          zoom: Math.max(map.getZoom(), 9.4),
          duration: 600,
        });
      });

      el.addEventListener('mouseenter', () => setHovered({ hospital, stats }));
      el.addEventListener('mouseleave', () => setHovered(null));

      const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat([hospital.lng, hospital.lat])
        .addTo(map);
      markersRef.current.push(marker);
    }
  }, [dataset, product, mode, payerMult, scenarios, selectedCcn, isZoomedIn, onSelectHospital]);

  const handleRegionClick = (rv: RegionView) => {
    setActiveRegionId(rv.id);
    mapRef.current?.flyTo({
      center: rv.center,
      zoom: rv.zoom,
      duration: 850,
      essential: true,
    });
  };

  return (
    <div className="map-card">
      {/* Top Floating Frosted-Glass Apple Maps Toolbar */}
      <div className="map-overlay-top">
        <div className="glass-bar" role="group" aria-label="Region Quick Views">
          {dataset.regionViews.map(rv => (
            <button
              key={rv.id}
              type="button"
              onClick={() => handleRegionClick(rv)}
              className={`glass-pill-btn${activeRegionId === rv.id ? ' active' : ''}`}
            >
              {rv.label}
            </button>
          ))}
        </div>

        <div className="glass-bar" role="group" aria-label="Map Style Controls">
          <Layers size={13} style={{ marginLeft: 7, marginRight: 2, color: 'var(--text-tertiary)' }} />
          {(['voyager', 'positron', 'dark'] as BasemapStyle[]).map(style => (
            <button
              key={style}
              type="button"
              onClick={() => setBasemap(style)}
              className={`glass-pill-btn${basemap === style ? ' active' : ''}`}
            >
              {style === 'voyager' ? 'Standard' : style === 'positron' ? 'Clean' : 'Dark'}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setIs3D(v => !v)}
            className={`glass-pill-btn${is3D ? ' active' : ''}`}
            title="Toggle 3D map tilt"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
          >
            <Mountain size={12} />
            3D
          </button>
        </div>
      </div>

      {/* Real Interactive MapLibre GL Vector Canvas */}
      <div ref={containerRef} className="map-canvas" id="territory-map-canvas" />

      {/* Bottom-Left Frosted-Glass Legend */}
      <div className="map-overlay-bottom">
        <span><span className="legend-dot" style={{ background: '#24a148' }} />≥35% Share</span>
        <span><span className="legend-dot" style={{ background: '#d97706' }} />Active Target</span>
        <span><span className="legend-dot" style={{ background: '#0071e3' }} />Whitespace</span>
      </div>

      {/* Hover Preview Glass Card */}
      {hovered && (
        <div className="map-hover-card">
          <div style={{ fontWeight: 700, fontSize: 13, lineHeight: 1.25 }}>{hovered.hospital.name}</div>
          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
            {hovered.hospital.city}, {hovered.hospital.state} · {hovered.hospital.physicians.length} operators
          </div>
          <div
            className="tabular"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: 8,
              marginTop: 9,
              paddingTop: 8,
              borderTop: '1px solid var(--border-hairline)',
              fontSize: 12,
            }}
          >
            <div>
              <div style={{ fontSize: 10.5, color: 'var(--text-tertiary)' }}>Est. TAM</div>
              <div style={{ fontWeight: 700 }}>{formatCadence(hovered.stats.tam, cadence)}</div>
            </div>
            <div>
              <div style={{ fontSize: 10.5, color: 'var(--text-tertiary)' }}>Baseline</div>
              <div style={{ fontWeight: 700 }}>{formatCadence(hovered.stats.current, cadence)}</div>
            </div>
            <div>
              <div style={{ fontSize: 10.5, color: 'var(--text-tertiary)' }}>What-If</div>
              <div style={{ fontWeight: 700, color: 'var(--accent-green)' }}>
                {formatCadence(hovered.stats.simulated, cadence)}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
