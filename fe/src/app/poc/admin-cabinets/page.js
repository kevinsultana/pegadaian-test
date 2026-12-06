'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { Box, Plus, Save } from 'lucide-react';

const BRANDS = ['A', 'B', 'C'];
const WEIGHTS = [100, 500, 1000];

export default function PocAdminCabinetsPage() {
  const [cabinets, setCabinets] = useState([]);
  const [locations, setLocations] = useState([]);
  const [newCab, setNewCab] = useState({ code: 'LEMARI-04', name: 'Lemari Vault 04', outletCode: 'OUTLET-VAULT' });
  const [editingRules, setEditingRules] = useState({});

  const loadData = async () => {
    try {
      const [cRes, lRes] = await Promise.all([
        apiClient.get('/poc/cabinets'),
        apiClient.get('/poc/locations'),
      ]);
      const cabs = cRes.data || [];
      setCabinets(cabs);
      setLocations(lRes.data || []);
      const map = {};
      cabs.forEach((c) => {
        map[c.id] = Array.isArray(c.allowedRules) ? c.allowedRules : [];
      });
      setEditingRules(map);
    } catch {
      showToast.error('Gagal memuat data lemari');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const toggleRule = (cabId, brand, weight) => {
    setEditingRules((prev) => {
      const current = [...(prev[cabId] || [])];
      const idx = current.findIndex((r) => r.brand === brand);
      if (idx === -1) {
        current.push({ brand, weights: [weight] });
      } else {
        const wSet = new Set(current[idx].weights || []);
        if (wSet.has(weight)) wSet.delete(weight);
        else wSet.add(weight);
        const nextWeights = [...wSet].sort((a, b) => a - b);
        if (nextWeights.length === 0) current.splice(idx, 1);
        else current[idx] = { brand, weights: nextWeights };
      }
      return { ...prev, [cabId]: current };
    });
  };

  const isChecked = (cabId, brand, weight) => {
    const rules = editingRules[cabId] || [];
    const found = rules.find((r) => r.brand === brand);
    return found ? (found.weights || []).includes(weight) : false;
  };

  const handleSaveFilter = async (cabId) => {
    try {
      const res = await apiClient.put(`/poc/cabinets/${cabId}/filter`, {
        allowedRules: editingRules[cabId] || [],
      });
      showToast.success(res.message);
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menyimpan filter lemari');
    }
  };

  const handleCreateCab = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/poc/cabinets', {
        ...newCab,
        allowedRules: [{ brand: 'A', weights: [500] }],
      });
      showToast.success(res.message);
      setNewCab({ code: '', name: '', outletCode: 'OUTLET-VAULT' });
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menambah lemari');
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Box className="w-6 h-6 text-emerald-700" />
            Master Lemari &amp; Filter Dinamis Merek/Denom (UC-02)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Ubah aturan Merek &amp; Denominasi per lemari secara real-time tanpa perlu mengganti stiker QR fisik lemari.
          </p>
        </div>

        <form onSubmit={handleCreateCab} className="bg-white p-4 rounded-2xl border border-slate-200 grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
          <input required placeholder="Kode Lemari (LEMARI-04)" value={newCab.code} onChange={(e) => setNewCab({ ...newCab, code: e.target.value.toUpperCase() })} className="px-3 py-2 rounded-xl border font-mono" />
          <input required placeholder="Nama Lemari" value={newCab.name} onChange={(e) => setNewCab({ ...newCab, name: e.target.value })} className="px-3 py-2 rounded-xl border" />
          <select value={newCab.outletCode} onChange={(e) => setNewCab({ ...newCab, outletCode: e.target.value })} className="px-3 py-2 rounded-xl border">
            {locations.map((l) => <option key={l.id} value={l.code}>{l.code} — {l.name}</option>)}
          </select>
          <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-700 text-white font-semibold flex items-center justify-center gap-1.5">
            <Plus className="w-4 h-4" /> Tambah Lemari Baru
          </button>
        </form>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {cabinets.map((cab) => (
            <div key={cab.id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between border-b pb-2.5">
                <div>
                  <div className="font-mono font-bold text-sm text-emerald-700">{cab.code}</div>
                  <div className="text-slate-600 font-medium">{cab.name}</div>
                  <div className="font-mono text-[10px] text-slate-400">QR Statis: {cab.qrCode} • {cab.location?.code}</div>
                </div>
                <button
                  onClick={() => handleSaveFilter(cab.id)}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-emerald-700 text-white font-semibold inline-flex items-center gap-1 transition"
                >
                  <Save className="w-3.5 h-3.5" /> Simpan Filter
                </button>
              </div>

              <div className="space-y-2">
                <div className="font-bold text-slate-700">Aturan Filter Merek &amp; Denominasi Diizinkan:</div>
                {BRANDS.map((brand) => (
                  <div key={brand} className="flex items-center justify-between p-2 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="font-bold text-slate-800">Merk {brand}</span>
                    <div className="flex gap-2">
                      {WEIGHTS.map((w) => (
                        <label key={w} className="inline-flex items-center gap-1 cursor-pointer px-2 py-1 rounded-lg bg-white border border-slate-200">
                          <input
                            type="checkbox"
                            checked={isChecked(cab.id, brand, w)}
                            onChange={() => toggleRule(cab.id, brand, w)}
                          />
                          <span>{w}g</span>
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </DashboardLayout>
  );
}
