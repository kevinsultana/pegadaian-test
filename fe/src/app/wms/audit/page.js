'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { FileText, Search, Loader2, CheckCircle2, Clock, AlertTriangle, ChevronDown, ChevronUp, MapPin, Tag } from 'lucide-react';

const EVENT_META = {
  RECEIVE_VAULT: { label: 'Terima Fisik di Vault', tone: 'emerald' },
  MIGRATION_INITIAL_VAULT: { label: 'Saldo Awal Migrasi (Vault)', tone: 'emerald' },
  MIGRATION_INITIAL_HUB: { label: 'Saldo Awal Migrasi (Hub)', tone: 'indigo' },
  QC_HOLD_CUTOFF: { label: 'Hold QC (H+1)', tone: 'amber' },
  QC_RESUME_PASS: { label: 'Lanjut QC (Hold)', tone: 'emerald' },
  QC_PASS: { label: 'Lolos Uji Kualitas (QC)', tone: 'emerald' },
  QC_DEFECT: { label: 'Tidak Lolos QC (Karantina)', tone: 'rose' },
  QUARANTINE_SJ_ISSUED: { label: 'Terbit Surat Jalan Retur', tone: 'amber' },
  QUARANTINE_RETURNED: { label: 'Diretur ke Produsen', tone: 'rose' },
  SJ_PICKED_UP_COMPLETED: { label: 'Surat Jalan Selesai Diambil', tone: 'emerald' },
  STAGING_VERIFIED: { label: 'Verifikasi Staging', tone: 'emerald' },
  PUTAWAY_VAULT: { label: 'Masuk Lemari Vault', tone: 'emerald' },
  TOPUP_BOX: { label: 'Top-Up Isi Box', tone: 'sky' },
  BOX_MOVE: { label: 'Mutasi Antar-Lemari', tone: 'sky' },
  TRF_RFID_TAGGED: { label: 'Tagging RFID di Vault', tone: 'amber' },
  TRF_RFID_ENCODED_IN_TRANSIT: { label: 'Kirim Fisik (In-Transit WH 90)', tone: 'indigo' },
  HUB_PUTAWAY_IN_HUB: { label: 'Masuk Lemari Hub RFID', tone: 'indigo' },
  HUB_OUTBOUND_RELEASED: { label: 'Outbound Hub', tone: 'emerald' },
  VAULT_SALE_RELEASED: { label: 'Penjualan Vault', tone: 'emerald' },
  CUSTOMER_WITHDRAW_RELEASED: { label: 'Penarikan Nasabah', tone: 'emerald' },
};

const TONE_CLASSES = {
  emerald: { dot: 'bg-emerald-600 text-white ring-emerald-100', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  indigo: { dot: 'bg-indigo-600 text-white ring-indigo-100', badge: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  sky: { dot: 'bg-sky-600 text-white ring-sky-100', badge: 'bg-sky-50 text-sky-800 border-sky-200' },
  amber: { dot: 'bg-amber-500 text-white ring-amber-100', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
  rose: { dot: 'bg-rose-600 text-white ring-rose-100', badge: 'bg-rose-50 text-rose-800 border-rose-200' },
  slate: { dot: 'bg-slate-600 text-white ring-slate-100', badge: 'bg-slate-100 text-slate-700 border-slate-200' },
};

function computeItemPhases(item) {
  const events = (item.histories || []).map((h) => String(h.event || '').toUpperCase());
  const st = String(item.currentStatus || '');
  const hasEvent = (prefixes) => events.some((ev) => prefixes.some((p) => ev.includes(p)));

  const isDefectOrReturn = ['QC_DEFECT', 'RETURNED'].includes(st);
  const isHold = st === 'HOLD_QUARANTINE';

  const rcvDone = events.length > 0 || st !== 'PENDING_RCV';
  const qcDone =
    hasEvent(['QC_PASS', 'STAGING', 'PUTAWAY', 'TOPUP', 'BOX_MOVE', 'TRF_', 'HUB_', 'VAULT_SALE', 'WITHDRAW', 'MIGRATION']) ||
    ['IN_STAGING', 'IN_VAULT', 'RESERVED', 'IN_TRANSIT', 'IN_HUB', 'RELEASED'].includes(st);
  const vaultDone =
    hasEvent(['PUTAWAY_VAULT', 'BOX_MOVE', 'TOPUP', 'TRF_', 'HUB_', 'MIGRATION_INITIAL_VAULT']) ||
    ['IN_VAULT', 'RESERVED', 'IN_TRANSIT', 'IN_HUB', 'RELEASED'].includes(st);
  const hubDone = hasEvent(['HUB_PUTAWAY', 'HUB_OUTBOUND', 'MIGRATION_INITIAL_HUB']) || ['IN_HUB'].includes(st);
  const hubActive = !hubDone && (hasEvent(['TRF_']) || st === 'IN_TRANSIT');
  const outDone = ['RELEASED', 'RETURNED'].includes(st);

  return [
    { key: 'RCV', label: 'Terima', state: rcvDone ? 'done' : 'pending' },
    {
      key: 'QC',
      label: isDefectOrReturn ? 'Defect' : isHold ? 'Hold' : 'Uji QC',
      state: isDefectOrReturn ? 'error' : isHold ? 'active' : qcDone ? 'done' : 'pending',
    },
    { key: 'VLT', label: 'Vault', state: vaultDone ? 'done' : st === 'IN_STAGING' ? 'active' : 'pending' },
    { key: 'HUB', label: 'Hub', state: hubDone ? 'done' : hubActive ? 'active' : 'pending' },
    { key: 'OUT', label: st === 'RETURNED' ? 'Retur' : 'Keluar', state: outDone ? (st === 'RETURNED' ? 'error' : 'done') : 'pending' },
  ];
}

export default function WmsAuditPage() {
  const [data, setData] = useState({ auditTrails: [], workOrders: [], items: [], seals: [] });
  const [serial, setSerial] = useState('');
  const [expandedItems, setExpandedItems] = useState({});
  const [loading, setLoading] = useState(true);

  const loadData = async (sn = '') => {
    try {
      const res = await apiClient.get(`/wms/audit${sn ? `?serial=${encodeURIComponent(sn)}` : ''}`);
      setData(res.data || { auditTrails: [], workOrders: [], items: [], seals: [] });
    } catch {
      showToast.error('Gagal memuat jejak audit');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="space-y-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <FileText className="w-6 h-6 text-emerald-700" />
              Jejak Audit
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">Riwayat kronologis per keping emas, Work Order, segel QR, RFID, cabang, dan scanner.</p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <input value={serial} onChange={(e) => setSerial(e.target.value.toUpperCase())} placeholder="Cari nomor seri (Serial Number)..." className="w-full sm:w-72 px-3 py-1.5 rounded-xl border font-mono bg-white" />
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                setLoading(true);
                loadData(serial);
              }}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-700 text-white font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              {loading ? 'Mencari...' : 'Cari'}
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl border overflow-hidden text-xs">
          <div className="px-5 py-3.5 border-b bg-slate-50 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">Realisasi Work Order: Tanggal Planning vs Tanggal Actual ({data.workOrders?.length || 0})</h2>
            <span className="text-[11px] text-slate-500">Perbandingan jadwal rencana (Planning) dengan realisasi eksekusi (Actual) per WO</span>
          </div>
          <div className="overflow-x-auto max-h-80">
            <table className="w-full text-left">
              <thead className="bg-slate-50/90 text-slate-500 uppercase text-[11px] border-b sticky top-0">
                <tr>
                  <th className="px-4 py-2.5">No. WO</th>
                  <th className="px-4 py-2.5">Tipe / Sumber</th>
                  <th className="px-4 py-2.5">Gudang</th>
                  <th className="px-4 py-2.5">Tanggal Planning</th>
                  <th className="px-4 py-2.5">Tanggal Actual</th>
                  <th className="px-4 py-2.5">Status &amp; Deviasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data.workOrders || []).map((w) => {
                  const planDate = w.plannedAt ? new Date(w.plannedAt) : new Date(w.createdAt);
                  const actualDate = w.executedAt ? new Date(w.executedAt) : null;
                  const planDay = new Date(planDate.toDateString());
                  const actualDay = actualDate ? new Date(actualDate.toDateString()) : null;
                  const todayDay = new Date(new Date().toDateString());
                  let devBadge = { label: 'Menunggu Eksekusi', cls: 'bg-slate-100 text-slate-600' };
                  if (actualDay) {
                    const diffDays = Math.round((actualDay - planDay) / 86400000);
                    if (diffDays === 0) devBadge = { label: 'Tepat Waktu', cls: 'bg-emerald-100 text-emerald-800' };
                    else if (diffDays < 0) devBadge = { label: `Lebih Awal (${Math.abs(diffDays)} hr)`, cls: 'bg-sky-100 text-sky-800' };
                    else devBadge = { label: `Terlambat (${diffDays} hr)`, cls: 'bg-rose-100 text-rose-800' };
                  } else if (w.status === 'CANCELLED') {
                    devBadge = { label: 'Dibatalkan', cls: 'bg-slate-200 text-slate-600' };
                  } else if (planDay < todayDay) {
                    const lateDays = Math.round((todayDay - planDay) / 86400000);
                    devBadge = { label: `Lewat Planning (${lateDays} hr)`, cls: 'bg-amber-100 text-amber-800' };
                  }
                  return (
                    <tr key={w.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-mono font-bold text-emerald-700">{w.woNumber}</td>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-slate-800">{w.woType}</div>
                        <div className="text-[10px] font-mono text-slate-400">{w.rootDocRef || '-'}</div>
                      </td>
                      <td className="px-4 py-2.5 font-mono">WH {w.whCode}</td>
                      <td className="px-4 py-2.5 font-mono text-slate-800">
                        {planDate.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })}
                      </td>
                      <td className="px-4 py-2.5 font-mono">
                        {actualDate ? (
                          <div>
                            <div className="text-slate-900 font-semibold">
                              {actualDate.toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                            </div>
                            {w.executedBy && <div className="text-[10px] text-slate-400">oleh {w.executedBy}</div>}
                          </div>
                        ) : (
                          <span className="text-slate-400">Belum selesai</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold">{w.status}</span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${devBadge.cls}`}>{devBadge.label}</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {(data.workOrders || []).length === 0 && (
                  <tr><td colSpan={6} className="px-4 py-6 text-center text-slate-400">Belum ada data Work Order.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
          <div className="bg-white p-5 rounded-2xl border space-y-3 max-h-135 overflow-y-auto">
            <h2 className="text-sm font-bold">Riwayat Milestone Keping Emas ({data.items?.length || 0})</h2>
            {(data.items || []).map((it, itemIdx) => {
              const phases = computeItemPhases(it);
              const histories = it.histories || [];
              const isOpen = serial.trim() ? true : expandedItems[it.id] ?? itemIdx === 0;
              return (
                <div key={it.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/40 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-emerald-700 text-sm">{it.id}</span>
                        <span className="px-2 py-0.5 rounded-full bg-white border font-bold text-[10px] text-slate-700">
                          {it.currentStatus} • {it.ownershipType}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600 mt-0.5 flex flex-wrap items-center gap-2">
                        <span>Merk {it.productCode} ({Number(it.weight).toLocaleString('id-ID')}g)</span>
                        <span>•</span>
                        <span className="inline-flex items-center gap-1"><MapPin className="w-3 h-3 text-slate-400" /> {it.outletCode}</span>
                        {it.rfidTag && (
                          <>
                            <span>•</span>
                            <span className="inline-flex items-center gap-1 font-mono"><Tag className="w-3 h-3 text-indigo-500" /> {it.rfidTag}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setExpandedItems((p) => ({ ...p, [it.id]: !isOpen }))}
                      className="px-2.5 py-1 rounded-lg bg-white border text-[11px] font-semibold text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1"
                    >
                      {histories.length} Tahap {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                  </div>

                  {/* Horizontal Phase Stepper */}
                  <div className="grid grid-cols-5 gap-1.5">
                    {phases.map((ph, idx) => {
                      const cls =
                        ph.state === 'done'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : ph.state === 'active'
                            ? 'bg-amber-100 text-amber-900 border-amber-400'
                            : ph.state === 'error'
                              ? 'bg-rose-600 text-white border-rose-600'
                              : 'bg-white text-slate-400 border-slate-200';
                      return (
                        <div key={ph.key} className={`px-1.5 py-1 rounded-lg border text-center text-[10px] font-bold flex items-center justify-center gap-1 ${cls}`}>
                          {ph.state === 'done' && <CheckCircle2 className="w-3 h-3 shrink-0" />}
                          {ph.state === 'active' && <Clock className="w-3 h-3 shrink-0" />}
                          {ph.state === 'error' && <AlertTriangle className="w-3 h-3 shrink-0" />}
                          <span className="truncate">{idx + 1}. {ph.label}</span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Vertical Milestone Timeline */}
                  {isOpen && (
                    <div className="pt-1 pl-2 space-y-3 relative before:content-[''] before:absolute before:left-4.25 before:top-2 before:bottom-3 before:w-0.5 before:bg-slate-200">
                      {histories.length === 0 ? (
                        <div className="pl-6 text-[11px] text-slate-400 italic">Belum ada riwayat milestone tercatat.</div>
                      ) : (
                        histories.map((h, hIdx) => {
                          const meta = EVENT_META[h.event] || { label: h.event, tone: 'slate' };
                          const tone = TONE_CLASSES[meta.tone] || TONE_CLASSES.slate;
                          return (
                            <div key={h.id} className="relative pl-8">
                              <span className={`absolute left-0 top-0.5 w-5 h-5 rounded-full ring-4 flex items-center justify-center text-[10px] font-bold ${tone.dot}`}>
                                {hIdx + 1}
                              </span>
                              <div className="p-2.5 rounded-xl bg-white border border-slate-200 space-y-1">
                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                  <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${tone.badge}`}>
                                    {meta.label}
                                  </span>
                                  <span className="text-[10px] font-mono text-slate-400">
                                    {new Date(h.timestamp).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-700">{h.details}</div>
                                <div className="flex flex-wrap gap-1.5 text-[10px] font-mono text-slate-500 pt-0.5">
                                  {h.woNumber && <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">{h.woNumber}</span>}
                                  {h.boxCode && <span className="px-1.5 py-0.5 rounded bg-slate-100">Box: {h.boxCode}</span>}
                                  {h.sealCode && <span className="px-1.5 py-0.5 rounded bg-slate-100">Segel: {h.sealCode}</span>}
                                  {h.cabinetCode && <span className="px-1.5 py-0.5 rounded bg-slate-100">Lemari: {h.cabinetCode}</span>}
                                  {h.rfidEpc && <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700">RFID: {h.rfidEpc}</span>}
                                  <span className="ml-auto text-slate-400">{h.actor} • {h.outletCode}</span>
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            {(data.items || []).length === 0 && (
              <div className="p-6 text-center text-slate-400 border border-dashed rounded-xl">Belum ada riwayat keping emas.</div>
            )}
          </div>

          <div className="bg-white p-5 rounded-2xl border space-y-2 max-h-135 overflow-y-auto">
            <h2 className="text-sm font-bold">Log Aktivitas Sistem</h2>
            {(data.auditTrails || []).map((a) => (
              <div key={a.id} className="py-2 border-b border-slate-100 space-y-0.5">
                <div className="flex justify-between">
                  <span className="font-bold">{a.action} {a.woNumber ? `(${a.woNumber})` : ''}</span>
                  <span className="font-mono text-[10px] text-slate-400">{new Date(a.timestamp).toLocaleString('id-ID')}</span>
                </div>
                <div className="text-slate-600">{a.details}</div>
                {a.woNumber && (a.woPlannedAt || a.woActualAt) && (
                  <div className="flex flex-wrap gap-2 text-[10px] font-mono text-slate-600">
                    <span className="px-1.5 py-0.5 rounded bg-slate-100">
                      Planning: {a.woPlannedAt ? new Date(a.woPlannedAt).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '-'}
                    </span>
                    <span className={`px-1.5 py-0.5 rounded ${a.woActualAt ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}`}>
                      Actual: {a.woActualAt ? new Date(a.woActualAt).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Belum selesai'}
                    </span>
                  </div>
                )}
                <div className="font-mono text-[10px] text-slate-400">{a.actor} ({a.actorRole}) • {a.outletCode} • {a.scannerId}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
