'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RotateCcw, Eye, Box, Layers, Search } from 'lucide-react';

const BOX_STATUS_HEX = {
  IN_VAULT: 0x059669,
  SEALED: 0x0284c7,
  HOLD: 0xd97706,
  QUARANTINE: 0xe11d48,
};

function createTextSprite(text, { color = '#334155', bg = 'rgba(255,255,255,0.88)', border = '#cbd5e1', fontSize = 26, scale = 0.55 } = {}) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  canvas.width = 256;
  canvas.height = 96;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (bg) {
    ctx.fillStyle = bg;
    ctx.strokeStyle = border;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(8, 12, canvas.width - 16, canvas.height - 24, 16);
    ctx.fill();
    ctx.stroke();
  }

  ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(text), canvas.width / 2, canvas.height / 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scale * 1.8, scale * 0.68, 1);
  return sprite;
}

export default function Cabinet3DViewer({ cabinet, zoneColor = '#047857', searchQuery = '' }) {
  const mountRef = useRef(null);
  const cameraRef = useRef(null);
  const controlsRef = useRef(null);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [hoveredSlot, setHoveredSlot] = useState(null);

  const cabLevels = Number(cabinet?.levels || cabinet?.masterCabinet?.levels) || 4;
  const cabCols = useMemo(
    () => (Array.isArray(cabinet?.binCols) && cabinet.binCols.length ? cabinet.binCols : cabinet?.masterCabinet?.binCols || ['A', 'B', 'C', 'D']),
    [cabinet]
  );
  const cabRows = useMemo(
    () => (Array.isArray(cabinet?.binRows) && cabinet.binRows.length ? cabinet.binRows : cabinet?.masterCabinet?.binRows || [1, 2]),
    [cabinet]
  );
  const cabLevelConfigs = useMemo(
    () => (Array.isArray(cabinet?.masterCabinet?.levelConfigs) ? cabinet.masterCabinet.levelConfigs : []),
    [cabinet]
  );

  const query = String(searchQuery || '').trim().toUpperCase();

  // Build slot lookup map
  const slotDataMap = useMemo(() => {
    const map = new Map();
    for (let lvl = 1; lvl <= cabLevels; lvl++) {
      for (const r of cabRows) {
        for (const c of cabCols) {
          const binCode = `${String(c).toUpperCase()}${r}`;
          const key = `${lvl}-${binCode}`;
          const boxes = (cabinet?.boxes || []).filter(
            (b) => Number(b.level) === lvl && String(b.binCode || '').toUpperCase() === binCode
          );
          const items = (cabinet?.items || []).filter(
            (it) => Number(it.level) === lvl && String(it.binCode || '').toUpperCase() === binCode
          );
          const highlighted = Boolean(
            query &&
              (boxes.some(
                (b) =>
                  String(b.boxCode || '').toUpperCase().includes(query) ||
                  String(b.seals?.[0]?.sealCode || '').toUpperCase().includes(query) ||
                  (b.items || []).some((it) => String(it.id || '').toUpperCase().includes(query))
              ) ||
                items.some(
                  (it) =>
                    String(it.id || '').toUpperCase().includes(query) ||
                    String(it.rfidTag || '').toUpperCase().includes(query)
                ))
          );
          map.set(key, { key, level: lvl, binCode, boxes, items, highlighted });
        }
      }
    }
    return map;
  }, [cabinet, cabLevels, cabCols, cabRows, query]);

  const setCameraPreset = (preset) => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const span = Math.max(cabCols.length * 1.1, cabLevels * 1.05, 4.5);
    const centerY = (cabLevels * 0.95) / 2;
    ctrl.target.set(0, centerY, 0);
    if (preset === 'FRONT') {
      cam.position.set(0, centerY + 0.3, span * 1.45);
    } else {
      cam.position.set(span * 1.15, centerY + span * 0.55, span * 1.3);
    }
    ctrl.update();
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container || !cabinet) return;

    setSelectedSlot(null);
    setHoveredSlot(null);

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 420;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf8fafc);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = false; // Lightweight for fast production FPS
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxDistance = 30;
    controls.minDistance = 2.5;
    controlsRef.current = controls;

    // Lights
    const ambient = new THREE.AmbientLight(0xffffff, 0.85);
    scene.add(ambient);
    const dir1 = new THREE.DirectionalLight(0xffffff, 0.75);
    dir1.position.set(6, 12, 8);
    scene.add(dir1);
    const dir2 = new THREE.DirectionalLight(0xe2e8f0, 0.35);
    dir2.position.set(-6, 4, -6);
    scene.add(dir2);

    // Dimensions
    const cellW = 0.92;
    const cellD = 0.92;
    const levelH = 0.92;
    const cabW = cabCols.length * cellW + 0.45;
    const cabD = cabRows.length * cellD + 0.45;
    const cabH = cabLevels * levelH + 0.35;

    const accentHex = /^#[0-9a-fA-F]{6}$/.test(String(zoneColor || '').trim())
      ? parseInt(String(zoneColor).trim().slice(1), 16)
      : 0x047857;

    const cabinetGroup = new THREE.Group();
    scene.add(cabinetGroup);

    // Shared geometries & materials for disposal tracking
    const disposables = [];
    const trackGeo = (g) => {
      disposables.push(g);
      return g;
    };
    const trackMat = (m) => {
      disposables.push(m);
      return m;
    };

    const frameMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.45, roughness: 0.5 }));
    const accentMat = trackMat(new THREE.MeshStandardMaterial({ color: accentHex, metalness: 0.25, roughness: 0.45 }));
    const shelfMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.2, roughness: 0.65 }));
    const backMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.35, side: THREE.DoubleSide }));

    // 4 Corner pillars
    const pillarGeo = trackGeo(new THREE.BoxGeometry(0.1, cabH, 0.1));
    [
      [-cabW / 2 + 0.05, cabH / 2, -cabD / 2 + 0.05],
      [cabW / 2 - 0.05, cabH / 2, -cabD / 2 + 0.05],
      [-cabW / 2 + 0.05, cabH / 2, cabD / 2 - 0.05],
      [cabW / 2 - 0.05, cabH / 2, cabD / 2 - 0.05],
    ].forEach(([x, y, z]) => {
      const m = new THREE.Mesh(pillarGeo, frameMat);
      m.position.set(x, y, z);
      cabinetGroup.add(m);
    });

    // Top accent cap & base plinth
    const capGeo = trackGeo(new THREE.BoxGeometry(cabW + 0.08, 0.1, cabD + 0.08));
    const topCap = new THREE.Mesh(capGeo, accentMat);
    topCap.position.set(0, cabH + 0.04, 0);
    cabinetGroup.add(topCap);

    const baseCap = new THREE.Mesh(capGeo, frameMat);
    baseCap.position.set(0, 0.05, 0);
    cabinetGroup.add(baseCap);

    // Subtle back panel
    const backGeo = trackGeo(new THREE.PlaneGeometry(cabW - 0.1, cabH - 0.1));
    const backPanel = new THREE.Mesh(backGeo, backMat);
    backPanel.position.set(0, cabH / 2, -cabD / 2 + 0.02);
    cabinetGroup.add(backPanel);

    // Column headers (A, B, C...)
    cabCols.forEach((col, cIdx) => {
      const x = (cIdx - (cabCols.length - 1) / 2) * cellW;
      const lbl = createTextSprite(String(col), { color: '#0f172a', bg: 'rgba(241,245,249,0.95)', border: '#94a3b8', fontSize: 28, scale: 0.42 });
      lbl.position.set(x, cabH + 0.34, cabD / 2 - 0.15);
      cabinetGroup.add(lbl);
      disposables.push(lbl.material.map, lbl.material);
    });

    // Interactive slot meshes
    const interactiveMeshes = [];
    const emptyGeo = trackGeo(new THREE.BoxGeometry(cellW * 0.72, 0.36, cellD * 0.72));
    const emptyEdgeGeo = trackGeo(new THREE.EdgesGeometry(emptyGeo));
    const emptyEdgeMat = trackMat(new THREE.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.55 }));
    const emptyHitMat = trackMat(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.04, depthWrite: false }));

    const vaultBoxGeo = trackGeo(new THREE.BoxGeometry(cellW * 0.68, 0.46, cellD * 0.68));
    const sealCapGeo = trackGeo(new THREE.BoxGeometry(cellW * 0.28, 0.06, cellD * 0.28));
    const sealCapMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 }));

    const trayGeo = trackGeo(new THREE.BoxGeometry(cellW * 0.7, 0.14, cellD * 0.7));
    const goldBarGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.09, 0.32));
    const goldBarMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.72, roughness: 0.24 }));

    for (let lvlIdx = 0; lvlIdx < cabLevels; lvlIdx++) {
      const lvl = lvlIdx + 1;
      const shelfY = 0.14 + lvlIdx * levelH;
      const lvlCfg = cabLevelConfigs.find((c) => Number(c.level) === lvl);
      const isDouble = lvlCfg?.widthType === 'DOUBLE';

      // Shelf deck
      const deckGeo = trackGeo(new THREE.BoxGeometry(cabW - 0.12, 0.05, cabD - 0.12));
      const deck = new THREE.Mesh(deckGeo, isDouble ? accentMat : shelfMat);
      deck.position.set(0, shelfY, 0);
      cabinetGroup.add(deck);

      // Left Rak label
      const rakLabel = createTextSprite(`Rak ${lvl}${isDouble ? ' (2x)' : ''}`, {
        color: isDouble ? '#3730a3' : '#334155',
        bg: isDouble ? 'rgba(224,231,255,0.95)' : 'rgba(255,255,255,0.92)',
        border: isDouble ? '#818cf8' : '#cbd5e1',
        fontSize: 22,
        scale: 0.65,
      });
      rakLabel.position.set(-cabW / 2 - 0.58, shelfY + 0.32, 0);
      cabinetGroup.add(rakLabel);
      disposables.push(rakLabel.material.map, rakLabel.material);

      cabRows.forEach((row, rIdx) => {
        // Front row (row 1) closer to +Z, back row closer to -Z
        const z = ((cabRows.length - 1) / 2 - rIdx) * cellD;
        cabCols.forEach((col, cIdx) => {
          const x = (cIdx - (cabCols.length - 1) / 2) * cellW;
          const binCode = `${String(col).toUpperCase()}${row}`;
          const slotInfo = slotDataMap.get(`${lvl}-${binCode}`);
          const firstBox = slotInfo?.boxes?.[0];
          const hasItems = (slotInfo?.items?.length || 0) > 0;
          const isHighlighted = Boolean(slotInfo?.highlighted);

          if (firstBox) {
            const baseColor = isHighlighted
              ? 0xf59e0b
              : BOX_STATUS_HEX[firstBox.status] || 0x059669;
            const boxMat = trackMat(
              new THREE.MeshStandardMaterial({
                color: baseColor,
                roughness: 0.38,
                metalness: 0.15,
                emissive: isHighlighted ? 0x78350f : 0x000000,
                emissiveIntensity: isHighlighted ? 0.35 : 0,
              })
            );
            const mesh = new THREE.Mesh(vaultBoxGeo, boxMat);
            mesh.position.set(x, shelfY + 0.25, z);
            mesh.userData = { slotInfo };
            cabinetGroup.add(mesh);
            interactiveMeshes.push(mesh);

            const cap = new THREE.Mesh(sealCapGeo, sealCapMat);
            cap.position.set(x, shelfY + 0.5, z);
            cabinetGroup.add(cap);
          } else if (hasItems) {
            const trayColor = isHighlighted ? 0xf59e0b : 0x4f46e5;
            const trayMat = trackMat(
              new THREE.MeshStandardMaterial({
                color: trayColor,
                roughness: 0.35,
                metalness: 0.25,
                emissive: isHighlighted ? 0x78350f : 0x000000,
                emissiveIntensity: isHighlighted ? 0.35 : 0,
              })
            );
            const tray = new THREE.Mesh(trayGeo, trayMat);
            tray.position.set(x, shelfY + 0.1, z);
            tray.userData = { slotInfo };
            cabinetGroup.add(tray);
            interactiveMeshes.push(tray);

            // Render up to 6 visible gold bars inside the tray
            const barCount = Math.min(slotInfo.items.length, 6);
            for (let bi = 0; bi < barCount; bi++) {
              const bx = ((bi % 3) - 1) * 0.21;
              const by = Math.floor(bi / 3) * 0.1 + 0.21;
              const bar = new THREE.Mesh(goldBarGeo, goldBarMat);
              bar.position.set(x + bx, shelfY + by, z);
              bar.userData = { slotInfo };
              cabinetGroup.add(bar);
              interactiveMeshes.push(bar);
            }
          } else {
            // Empty slot wireframe + hit box
            const wire = new THREE.LineSegments(emptyEdgeGeo, emptyEdgeMat);
            wire.position.set(x, shelfY + 0.2, z);
            cabinetGroup.add(wire);

            const hitMesh = new THREE.Mesh(emptyGeo, emptyHitMat);
            hitMesh.position.set(x, shelfY + 0.2, z);
            hitMesh.userData = { slotInfo };
            cabinetGroup.add(hitMesh);
            interactiveMeshes.push(hitMesh);
          }
        });
      });
    }

    // Initial camera position
    setCameraPreset('ISO');

    // Raycaster for hover & click
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downPos = { x: 0, y: 0 };

    const getHitSlot = (clientX, clientY) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(interactiveMeshes, false);
      return hits[0]?.object?.userData?.slotInfo || null;
    };

    const onPointerDown = (e) => {
      downPos = { x: e.clientX, y: e.clientY };
    };
    const onPointerUp = (e) => {
      const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
      if (dist < 6) {
        const hit = getHitSlot(e.clientX, e.clientY);
        if (hit) setSelectedSlot(hit);
      }
    };
    const onPointerMove = (e) => {
      const hit = getHitSlot(e.clientX, e.clientY);
      renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
      setHoveredSlot(hit ? { level: hit.level, binCode: hit.binCode, boxes: hit.boxes.length, items: hit.items.length } : null);
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);

    // Responsive resize observer
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = entry.contentRect.width;
        const h = entry.contentRect.height;
        if (w > 0 && h > 0) {
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
        }
      }
    });
    ro.observe(container);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      controls.dispose();
      disposables.forEach((d) => {
        if (d && typeof d.dispose === 'function') d.dispose();
      });
      renderer.dispose();
      if (container) container.innerHTML = '';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cabinet, cabLevels, cabCols, cabRows, cabLevelConfigs, zoneColor, slotDataMap]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
      <div className="lg:col-span-2 relative rounded-2xl border border-slate-200 bg-slate-50 overflow-hidden min-h-[340px] h-[55vh] max-h-[540px]">
        <div ref={mountRef} className="w-full h-full" />

        <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5 pointer-events-none">
          <span className="px-2.5 py-1 rounded-lg bg-white/90 backdrop-blur border border-slate-200 text-[11px] font-semibold text-slate-700 shadow-xs">
            Drag: Putar • Scroll: Zoom • Klik Sekat: Detail
          </span>
          {hoveredSlot && (
            <span className="px-2.5 py-1 rounded-lg bg-slate-900/85 text-white text-[11px] font-mono">
              Rak {hoveredSlot.level} • {hoveredSlot.binCode} ({hoveredSlot.boxes > 0 ? `${hoveredSlot.boxes} box` : hoveredSlot.items > 0 ? `${hoveredSlot.items} keping` : 'Kosong'})
            </span>
          )}
        </div>

        <div className="absolute top-3 right-3 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCameraPreset('FRONT')}
            className="px-2.5 py-1 rounded-lg bg-white/95 hover:bg-white border border-slate-200 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 shadow-xs"
          >
            <Eye className="w-3 h-3" /> Tampak Depan
          </button>
          <button
            type="button"
            onClick={() => setCameraPreset('ISO')}
            className="px-2.5 py-1 rounded-lg bg-white/95 hover:bg-white border border-slate-200 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 shadow-xs"
          >
            <RotateCcw className="w-3 h-3" /> Reset 3D
          </button>
        </div>

        <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center gap-2 pointer-events-none">
          <span className="px-2 py-0.5 rounded bg-white/90 border text-[10px] font-medium text-emerald-800 inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" /> Box Vault
          </span>
          <span className="px-2 py-0.5 rounded bg-white/90 border text-[10px] font-medium text-indigo-800 inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-indigo-600 inline-block" /> Tray RFID Hub
          </span>
          <span className="px-2 py-0.5 rounded bg-white/90 border text-[10px] font-medium text-amber-800 inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" /> Hold / Hasil Cari
          </span>
          <span className="px-2 py-0.5 rounded bg-white/90 border text-[10px] font-medium text-rose-800 inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-rose-600 inline-block" /> Karantina
          </span>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col justify-between space-y-3 text-xs max-h-[540px] overflow-y-auto">
        {selectedSlot ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b pb-2">
              <div>
                <div className="text-[11px] text-slate-500">Sekat Terpilih</div>
                <div className="text-sm font-bold text-slate-900 font-mono">
                  Rak {selectedSlot.level} • Sekat {selectedSlot.binCode}
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-slate-100 font-mono text-[10px] font-bold text-slate-700">
                {selectedSlot.boxes.length > 0
                  ? `${selectedSlot.boxes.length} Box`
                  : selectedSlot.items.length > 0
                  ? `${selectedSlot.items.length} Keping`
                  : 'Kosong'}
              </span>
            </div>

            {selectedSlot.boxes.length === 0 && selectedSlot.items.length === 0 && (
              <div className="p-4 rounded-xl border border-dashed text-center text-slate-400">
                Sekat {selectedSlot.binCode} di Rak {selectedSlot.level} saat ini kosong dan siap digunakan untuk Put-Away / Mutasi.
              </div>
            )}

            {selectedSlot.boxes.map((b) => (
              <div key={b.id} className="p-3 rounded-xl bg-slate-50 border space-y-1.5">
                <div className="flex items-center justify-between font-mono font-bold text-slate-900">
                  <span className="inline-flex items-center gap-1"><Box className="w-3.5 h-3.5 text-emerald-700" /> {b.boxCode}</span>
                  <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px]">{b.status}</span>
                </div>
                <div className="text-[11px] text-slate-600">
                  Segel: <span className="font-mono font-semibold">{b.seals?.[0]?.sealCode || '-'}</span> • {b.ownershipType}
                </div>
                <div className="text-[11px] text-slate-600">
                  Merk {b.brandCode} • {Number(b.weightGrams).toLocaleString('id-ID')}g • {b.items?.length || 0} pcs
                </div>
                {(b.items || []).length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1 border-t border-slate-200/70">
                    {b.items.map((it) => (
                      <span
                        key={it.id}
                        className={`px-1.5 py-0.5 rounded border font-mono text-[10px] ${
                          query && String(it.id).toUpperCase().includes(query)
                            ? 'bg-amber-100 border-amber-400 text-amber-950 font-bold'
                            : 'bg-white border-slate-200 text-slate-800'
                        }`}
                      >
                        {it.id}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {selectedSlot.items.length > 0 && (
              <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 space-y-2">
                <div className="flex items-center justify-between font-bold text-indigo-900">
                  <span className="inline-flex items-center gap-1"><Layers className="w-3.5 h-3.5" /> Keping RFID IN_HUB</span>
                  <span>{selectedSlot.items.length} pcs</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {selectedSlot.items.map((it) => (
                    <span
                      key={it.id}
                      className={`px-1.5 py-0.5 rounded border font-mono text-[10px] ${
                        query && (String(it.id).toUpperCase().includes(query) || String(it.rfidTag || '').toUpperCase().includes(query))
                          ? 'bg-amber-100 border-amber-400 text-amber-950 font-bold'
                          : 'bg-white border-indigo-200 text-slate-800'
                      }`}
                    >
                      {it.id}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="font-bold text-slate-800 text-sm">Inspeksi Sekat 3D</div>
            <p className="text-slate-500 text-[11px] leading-relaxed">
              Klik salah satu sekat atau box/tray emas pada model 3D di sebelah kiri untuk melihat detail nomor box, segel QR, dan daftar Serial Number di dalamnya.
            </p>
            {query && (
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] inline-flex items-center gap-1.5">
                <Search className="w-3.5 h-3.5 shrink-0" />
                <span>Pencarian aktif: <b className="font-mono">{query}</b> (sekat cocok disorot emas)</span>
              </div>
            )}
          </div>
        )}

        <div className="pt-2 border-t text-[11px] text-slate-500 flex items-center justify-between">
          <span>Total Rak: {cabLevels}</span>
          <span>Grid: {cabCols.length} × {cabRows.length} sekat/rak</span>
        </div>
      </div>
    </div>
  );
}
