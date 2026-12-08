'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { NumericInput, AppSelect } from '@/components/ui';
import { ClipboardList, Plus, CheckCircle2, CreditCard, Printer, X, Loader2, RefreshCw } from 'lucide-react';

export default function WmsOrdersAndWoCenterPage() {
  const { user, isReadOnly } = useAuth();
  const [tab, setTab] = useState('PO_GLD'); // PO_GLD | WO_CENTER | CUSTOMER | VAULT_SALES
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState(null);
  const [master, setMaster] = useState({ suppliers: [], customers: [], products: [], cabinets: [], locations: [], denominations: [] });
  const [pos, setPos] = useState([]);
  const [custOrders, setCustOrders] = useState([]);
  const [sales, setSales] = useState([]);
  const [availStock, setAvailStock] = useState([]);
  const [wos, setWos] = useState([]);
  const [printWo, setPrintWo] = useState(null);

  const [poForm, setPoForm] = useState({ supplierId: '', brandCode: 'A', weightGrams: 500, qtyOrdered: 5, estimatedArrivalAt: '', notes: '' });
  const [custForm, setCustForm] = useState({ orderType: 'DEPOSIT', customerId: '', whCode: '10', brandCode: 'A', weightGrams: 500, qty: 2 });
  const [saleForm, setSaleForm] = useState({ customerId: '', serialNumbers: [] });
  const [rootWoForm, setRootWoForm] = useState({ woType: 'WO_TOP', whCode: '10', ownershipType: 'COMPANY', brandCode: 'A', weightGrams: 500, qtyTarget: 5, plannedAt: '', notes: '' });
  const [movPlan, setMovPlan] = useState({
    moveMode: 'PARTIAL', // PARTIAL | FULL
    sourceBoxId: '',
    moveSerialNumbers: [],
    targetType: 'EXISTING_BOX', // EXISTING_BOX | NEW_BOX
    targetBoxId: '',
    targetBoxCode: 'BOX-NEW-01',
    destCabinetCode: '',
  });
  const [trfPlan, setTrfPlan] = useState({
    targetWhCode: '20',
    brandCode: 'A',
    weightGrams: 500,
    targetQty: 1,
    serialNumbers: [],
    estimatedArrivalAt: '',
  });

  const canApprove = !isReadOnly && ['ROLE_ADM', 'SUPER_ADMIN'].includes(user?.role);

  const loadAll = async () => {
    try {
      const [mRes, pRes, cRes, sRes, stRes, wRes] = await Promise.all([
        apiClient.get('/wms/master'),
        apiClient.get('/wms/procurement'),
        apiClient.get('/wms/customer-orders'),
        apiClient.get('/wms/vault-sales'),
        apiClient.get('/wms/vault-sales/available-stock'),
        apiClient.get('/wms/work-orders'),
      ]);
      const m = mRes.data || {};
      setMaster(m);
      setPos(pRes.data || []);
      setCustOrders(cRes.data || []);
      setSales(sRes.data || []);
      setAvailStock(stRes.data || []);
      setWos(wRes.data || []);
      if (m.suppliers?.[0] && !poForm.supplierId) {
        const firstSup = m.suppliers[0];
        const supBrand = firstSup.productCodes?.[0] || m.products?.[0]?.code || 'A';
        setPoForm((p) => ({ ...p, supplierId: firstSup.id, brandCode: supBrand }));
      }
      if (m.customers?.[0] && !custForm.customerId) {
        setCustForm((p) => ({ ...p, customerId: m.customers[0].id }));
        setSaleForm((p) => ({ ...p, customerId: m.customers[0].id }));
      }
      if (m.products?.length) {
        const firstCode = m.products[0].code;
        if (!m.products.some((p) => p.code === custForm.brandCode)) setCustForm((p) => ({ ...p, brandCode: firstCode }));
        if (!m.products.some((p) => p.code === rootWoForm.brandCode)) setRootWoForm((p) => ({ ...p, brandCode: firstCode }));
        if (!m.products.some((p) => p.code === trfPlan.brandCode)) setTrfPlan((p) => ({ ...p, brandCode: firstCode }));
      }
      const activeDenoms = (m.denominations || []).filter((d) => d.isActive).map((d) => Number(d.weightGrams));
      const firstHub = (m.locations || []).find((l) => l.type === 'HUB');
      if (firstHub && !trfPlan.targetWhCode) {
        setTrfPlan((p) => ({ ...p, targetWhCode: firstHub.warehouseCode }));
      }
      if (activeDenoms.length) {
        const defaultW = activeDenoms.includes(500) ? 500 : activeDenoms[0];
        if (!activeDenoms.includes(Number(poForm.weightGrams))) setPoForm((p) => ({ ...p, weightGrams: defaultW }));
        if (!activeDenoms.includes(Number(custForm.weightGrams))) setCustForm((p) => ({ ...p, weightGrams: defaultW }));
        if (!activeDenoms.includes(Number(rootWoForm.weightGrams))) setRootWoForm((p) => ({ ...p, weightGrams: defaultW }));
        if (!activeDenoms.includes(Number(trfPlan.weightGrams))) setTrfPlan((p) => ({ ...p, weightGrams: defaultW }));
      }
    } catch {
      showToast.error('Gagal memuat data Order & WO Center');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleCreatePo = async (e) => {
    e.preventDefault();
    setBusyKey('CREATE_PO');
    try {
      const res = await apiClient.post('/wms/procurement', poForm, { loadingLabel: 'Membuat PO pengadaan...' });
      showToast.success(res.message);
      loadAll();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal buat PO');
    } finally {
      setBusyKey(null);
    }
  };

  const handleApprovePo = async (id) => {
    setBusyKey(`APPROVE_PO_${id}`);
    try {
      const res = await apiClient.post(`/wms/procurement/${id}/approve`, {}, { loadingLabel: 'Menyetujui PO & membuat WO...' });
      showToast.success(res.message);
      loadAll();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal approve PO');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateCustOrder = async (e) => {
    e.preventDefault();
    setBusyKey('CREATE_CUST');
    try {
      const res = await apiClient.post('/wms/customer-orders', custForm, { loadingLabel: 'Membuat order nasabah...' });
      showToast.success(res.message);
      loadAll();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal buat Order Customer');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateSale = async (e) => {
    e.preventDefault();
    setBusyKey('CREATE_SALE');
    try {
      const res = await apiClient.post('/wms/vault-sales', saleForm, { loadingLabel: 'Membuat order penjualan...' });
      showToast.success(res.message);
      setSaleForm((p) => ({ ...p, serialNumbers: [] }));
      loadAll();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal buat SO-VLT');
    } finally {
      setBusyKey(null);
    }
  };

  const handlePaySale = async (id) => {
    setBusyKey(`PAY_SALE_${id}`);
    try {
      const res = await apiClient.post(`/wms/vault-sales/${id}/pay`, {}, { loadingLabel: 'Mengonfirmasi pembayaran...' });
      showToast.success(res.message);
      loadAll();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal konfirmasi bayar');
    } finally {
      setBusyKey(null);
    }
  };

  const activeVaultBoxes = (master.cabinets || []).flatMap((cab) =>
    (cab.boxes || [])
      .filter((b) => (b.items || []).length > 0 && ['IN_VAULT', 'SEALED'].includes(b.status))
      .map((b) => ({
        ...b,
        cabinetCode: cab.code,
        cabinetName: cab.name,
        warehouseCode: cab.warehouseCode,
        sealCode: b.seals?.[0]?.sealCode || '',
      }))
  );

  const selectedMovSourceBox = activeVaultBoxes.find((b) => b.id === movPlan.sourceBoxId);
  const selectedMovTargetBox = activeVaultBoxes.find((b) => b.id === movPlan.targetBoxId);
  const hubLocations = (master.locations || []).filter((l) => l.type === 'HUB');
  const trfEligibleBoxes = activeVaultBoxes.filter((b) => b.warehouseCode === '10' && b.ownershipType === 'COMPANY');
  const trfFilteredBoxes = trfEligibleBoxes.filter(
    (b) =>
      String(b.brandCode || '').toUpperCase() === String(trfPlan.brandCode || '').toUpperCase() &&
      Number(b.weightGrams) === Number(trfPlan.weightGrams)
  );
  const trfTargetQty = Math.max(1, Number(trfPlan.targetQty) || 0);
  const trfPickedCount = trfPlan.serialNumbers.length;
  const trfIsTargetMet = trfPickedCount === trfTargetQty && trfTargetQty > 0;

  const handleCreateRootWo = async (e) => {
    e.preventDefault();
    setBusyKey('CREATE_WO');
    try {
      let body = { ...rootWoForm };
      if (rootWoForm.woType === 'WO_MOV') {
        if (!selectedMovSourceBox) {
          return showToast.error('Pilih Box Asal yang akan dimutasi');
        }
        const isPartial = movPlan.moveMode === 'PARTIAL';
        if (isPartial && movPlan.moveSerialNumbers.length === 0) {
          return showToast.error('Pilih minimal 1 keping (SN) yang akan dipindahkan');
        }
        if (isPartial && movPlan.targetType === 'EXISTING_BOX' && !selectedMovTargetBox) {
          return showToast.error('Pilih Box Tujuan untuk penggabungan');
        }
        if (isPartial && movPlan.targetType === 'NEW_BOX' && (!movPlan.targetBoxCode.trim() || !movPlan.destCabinetCode)) {
          return showToast.error('Isi Kode Box Tujuan dan Lemari Tujuan');
        }
        if (!isPartial && !movPlan.destCabinetCode) {
          return showToast.error('Pilih Lemari Tujuan untuk mutasi penuh');
        }

        const movedSns = isPartial
          ? movPlan.moveSerialNumbers
          : (selectedMovSourceBox.items || []).map((it) => it.id);
        const destCabCode = isPartial
          ? movPlan.targetType === 'EXISTING_BOX'
            ? selectedMovTargetBox.cabinetCode
            : movPlan.destCabinetCode
          : movPlan.destCabinetCode;

        body = {
          ...rootWoForm,
          whCode: selectedMovSourceBox.warehouseCode || '10',
          ownershipType: selectedMovSourceBox.ownershipType,
          customerId: selectedMovSourceBox.customerId || null,
          brandCode: selectedMovSourceBox.brandCode,
          weightGrams: Number(selectedMovSourceBox.weightGrams),
          qtyTarget: movedSns.length,
          targetCabinetCode: destCabCode,
          payload: {
            moveMode: movPlan.moveMode,
            sourceBoxId: selectedMovSourceBox.id,
            sourceBoxCode: selectedMovSourceBox.boxCode,
            sourceSealCode: selectedMovSourceBox.sealCode,
            sourceTotalPcs: (selectedMovSourceBox.items || []).length,
            sourceCabinetCode: selectedMovSourceBox.cabinetCode,
            moveSerialNumbers: movedSns,
            serialNumbers: movedSns,
            targetType: isPartial ? movPlan.targetType : 'FULL_BOX',
            targetBoxId: isPartial && movPlan.targetType === 'EXISTING_BOX' ? selectedMovTargetBox.id : null,
            targetBoxCode: isPartial
              ? movPlan.targetType === 'EXISTING_BOX'
                ? selectedMovTargetBox.boxCode
                : movPlan.targetBoxCode.trim().toUpperCase()
              : selectedMovSourceBox.boxCode,
            targetOldSealCode: isPartial && movPlan.targetType === 'EXISTING_BOX' ? selectedMovTargetBox.sealCode : null,
            targetBeforePcs: isPartial && movPlan.targetType === 'EXISTING_BOX' ? (selectedMovTargetBox.items || []).length : 0,
            destCabinetCode: destCabCode,
          },
        };
      } else if (rootWoForm.woType === 'WO_TRF') {
        if (!trfPlan.targetWhCode) {
          return showToast.error('Pilih Hub Tujuan transfer');
        }
        if (trfPickedCount !== trfTargetQty) {
          return showToast.error(`Jumlah keping terpilih (${trfPickedCount}) harus sama dengan Target Qty (${trfTargetQty})`);
        }
        const selectedSnSet = new Set(trfPlan.serialNumbers);
        const touchedBoxes = trfFilteredBoxes.filter((b) => (b.items || []).some((it) => selectedSnSet.has(it.id)));
        const firstBox = touchedBoxes[0];
        const hubLoc = hubLocations.find((l) => l.warehouseCode === trfPlan.targetWhCode);
        const totalPcsInTouched = touchedBoxes.reduce((sum, b) => sum + (b.items || []).length, 0);
        body = {
          ...rootWoForm,
          whCode: '10',
          ownershipType: 'COMPANY',
          brandCode: trfPlan.brandCode,
          weightGrams: Number(trfPlan.weightGrams),
          qtyTarget: trfPlan.serialNumbers.length,
          payload: {
            sourceBoxId: firstBox?.id || null,
            sourceBoxCode: touchedBoxes.map((b) => b.boxCode).join(', '),
            sourceSealCode: firstBox?.sealCode || '',
            sourceSealCodes: touchedBoxes.map((b) => b.sealCode).filter(Boolean),
            sourceTotalPcs: totalPcsInTouched,
            sourceCabinetCode: touchedBoxes.map((b) => b.cabinetCode).join(', '),
            serialNumbers: trfPlan.serialNumbers,
            targetWhCode: trfPlan.targetWhCode,
            targetOutletCode: hubLoc?.code || `HUB-${trfPlan.targetWhCode}`,
            ...(trfPlan.estimatedArrivalAt ? { estimatedArrivalAt: trfPlan.estimatedArrivalAt } : {}),
          },
        };
      }

      const res = await apiClient.post('/wms/work-orders', body);
      showToast.success(res.message);
      if (rootWoForm.woType === 'WO_TRF') {
        setTrfPlan((p) => ({ ...p, serialNumbers: [], estimatedArrivalAt: '' }));
      }
      if (rootWoForm.woType === 'WO_MOV') {
        setMovPlan({
          moveMode: 'PARTIAL',
          sourceBoxId: '',
          moveSerialNumbers: [],
          targetType: 'EXISTING_BOX',
          targetBoxId: '',
          targetBoxCode: 'BOX-NEW-01',
          destCabinetCode: '',
        });
      }
      loadAll();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal merilis Root WO');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <ClipboardList className="w-6 h-6 text-emerald-700" />
                Order &amp; Work Order
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Pengadaan produsen, transaksi simpan/ambil nasabah, penjualan Vault, dan Work Order.
              </p>
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                setLoading(true);
                loadAll();
              }}
              className="px-3.5 py-2 rounded-xl border bg-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              {loading ? 'Memuat...' : 'Muat Ulang'}
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'PO_GLD', label: 'Pengadaan (PO)' },
              { id: 'WO_CENTER', label: 'Work Order' },
              { id: 'CUSTOMER', label: 'Nasabah (DEP / WDR)' },
              { id: 'VAULT_SALES', label: 'Penjualan Vault' },
            ].map((t) => (
              <button key={t.id} onClick={() => setTab(t.id)} className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${tab === t.id ? 'bg-emerald-700 text-white' : 'bg-white border text-slate-700'}`}>
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {tab === 'WO_CENTER' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {!isReadOnly && (
              <form onSubmit={handleCreateRootWo} className="bg-white p-5 rounded-2xl border space-y-3 text-xs">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5"><Plus className="w-4 h-4 text-emerald-700" /> Buat Work Order Baru</h2>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Jenis Work Order</label>
                  <AppSelect
                    value={rootWoForm.woType}
                    onValueChange={(val) => setRootWoForm({ ...rootWoForm, woType: val })}
                    options={[
                      { value: 'WO_TOP', label: 'WO-TOP (Tambah Isi Box)' },
                      { value: 'WO_MOV', label: 'WO-MOV (Pindah Antar-Lemari)' },
                      { value: 'WO_TRF', label: 'WO-TRF (Transfer Vault ke Hub)' },
                      { value: 'WO_OUT', label: 'WO-OUT (Pengeluaran Hub)' },
                      { value: 'WO_OPN', label: 'WO-OPN (Stock Opname Lemari)' },
                      { value: 'WO_HLD', label: 'WO-HLD (Tahan QC / Hold)' },
                    ]}
                  />
                </div>
                {rootWoForm.woType === 'WO_MOV' ? (
                  <div className="space-y-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Mode Mutasi</label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setMovPlan((p) => ({ ...p, moveMode: 'PARTIAL' }))}
                          className={`py-2 px-2 rounded-xl border font-bold text-[11px] ${movPlan.moveMode === 'PARTIAL' ? 'bg-amber-600 text-white border-amber-600' : 'bg-white text-slate-700'}`}
                        >
                          Per Keping / Gabung Box
                        </button>
                        <button
                          type="button"
                          onClick={() => setMovPlan((p) => ({ ...p, moveMode: 'FULL' }))}
                          className={`py-2 px-2 rounded-xl border font-bold text-[11px] ${movPlan.moveMode === 'FULL' ? 'bg-sky-600 text-white border-sky-600' : 'bg-white text-slate-700'}`}
                        >
                          Pindah Box Utuh
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Box Asal (Di Lemari)</label>
                      <AppSelect
                        value={movPlan.sourceBoxId}
                        onValueChange={(boxId) => {
                          const found = activeVaultBoxes.find((b) => b.id === boxId);
                          setMovPlan((p) => ({
                            ...p,
                            sourceBoxId: boxId,
                            moveSerialNumbers: found ? (found.items || []).map((it) => it.id) : [],
                            targetBoxId: '',
                          }));
                        }}
                        options={activeVaultBoxes.map((b) => ({
                          value: b.id,
                          label: `${b.boxCode} (${b.sealCode || '-'}) • ${b.cabinetCode} • Merk ${b.brandCode} ${Number(b.weightGrams).toLocaleString('id-ID')}g • ${(b.items || []).length} pcs`,
                        }))}
                        placeholder="-- Pilih Box Asal --"
                      />
                    </div>

                    {selectedMovSourceBox && movPlan.moveMode === 'PARTIAL' && (
                      <>
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <label className="font-medium text-slate-600">Pilih Keping yang Dipindah ({movPlan.moveSerialNumbers.length}/{(selectedMovSourceBox.items || []).length} pcs)</label>
                            <button
                              type="button"
                              onClick={() =>
                                setMovPlan((p) => ({
                                  ...p,
                                  moveSerialNumbers: (selectedMovSourceBox.items || []).map((it) => it.id),
                                }))
                              }
                              className="text-[11px] font-semibold text-emerald-700 hover:underline"
                            >
                              Pilih Semua
                            </button>
                          </div>
                          <div className="max-h-32 overflow-y-auto space-y-1 p-2 rounded-xl bg-white border">
                            {(selectedMovSourceBox.items || []).map((it) => {
                              const checked = movPlan.moveSerialNumbers.includes(it.id);
                              return (
                                <label key={it.id} className="flex items-center gap-2 font-mono text-[11px] cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() =>
                                      setMovPlan((p) => ({
                                        ...p,
                                        moveSerialNumbers: checked
                                          ? p.moveSerialNumbers.filter((x) => x !== it.id)
                                          : [...p.moveSerialNumbers, it.id],
                                      }))
                                    }
                                  />
                                  <span>{it.id}</span>
                                </label>
                              );
                            })}
                          </div>
                        </div>

                        <div>
                          <label className="block font-medium text-slate-600 mb-1">Tujuan Keping</label>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => setMovPlan((p) => ({ ...p, targetType: 'EXISTING_BOX' }))}
                              className={`py-2 px-2 rounded-xl border font-bold text-[11px] ${movPlan.targetType === 'EXISTING_BOX' ? 'bg-emerald-700 text-white border-emerald-700' : 'bg-white text-slate-700'}`}
                            >
                              Gabung ke Box Eksisting
                            </button>
                            <button
                              type="button"
                              onClick={() => setMovPlan((p) => ({ ...p, targetType: 'NEW_BOX' }))}
                              className={`py-2 px-2 rounded-xl border font-bold text-[11px] ${movPlan.targetType === 'NEW_BOX' ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-700'}`}
                            >
                              Box Baru / Pakai Ulang
                            </button>
                          </div>
                        </div>

                        {movPlan.targetType === 'EXISTING_BOX' ? (
                          <div>
                            <label className="block font-medium text-slate-600 mb-1">Box Tujuan (Merek &amp; Gramasi Sama)</label>
                            <AppSelect
                              value={movPlan.targetBoxId}
                              onValueChange={(id) => setMovPlan((p) => ({ ...p, targetBoxId: id }))}
                              options={activeVaultBoxes
                                .filter(
                                  (b) =>
                                    b.id !== selectedMovSourceBox.id &&
                                    b.brandCode === selectedMovSourceBox.brandCode &&
                                    Number(b.weightGrams) === Number(selectedMovSourceBox.weightGrams) &&
                                    b.ownershipType === selectedMovSourceBox.ownershipType &&
                                    (b.ownershipType !== 'CUSTOMER' || b.customerId === selectedMovSourceBox.customerId)
                                )
                                .map((b) => ({
                                  value: b.id,
                                  label: `${b.boxCode} (${b.sealCode || '-'}) • ${b.cabinetCode} • ${(b.items || []).length} pcs`,
                                }))}
                              placeholder="-- Pilih Box Tujuan --"
                            />
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block font-medium text-slate-600 mb-1">Box Kosong Tujuan (EMPTY)</label>
                              <AppSelect
                                value={movPlan.targetBoxCode}
                                onValueChange={(val) => setMovPlan((p) => ({ ...p, targetBoxCode: val }))}
                                options={(master.boxes || []).filter((b) => b.status === 'EMPTY').map((b) => ({ value: b.boxCode, label: b.boxCode }))}
                                placeholder="-- Pilih Box Kosong --"
                              />
                            </div>
                            <div>
                              <label className="block font-medium text-slate-600 mb-1">Lemari Tujuan</label>
                              <AppSelect
                                value={movPlan.destCabinetCode}
                                onValueChange={(val) => setMovPlan((p) => ({ ...p, destCabinetCode: val }))}
                                options={(master.cabinets || []).map((c) => ({ value: c.code, label: `${c.name} (${c.code})` }))}
                                placeholder="-- Pilih Lemari --"
                              />
                            </div>
                          </div>
                        )}
                      </>
                    )}

                    {selectedMovSourceBox && movPlan.moveMode === 'FULL' && (
                      <div>
                        <label className="block font-medium text-slate-600 mb-1">Lemari Tujuan Mutasi Utuh</label>
                        <AppSelect
                          value={movPlan.destCabinetCode}
                          onValueChange={(val) => setMovPlan((p) => ({ ...p, destCabinetCode: val }))}
                          options={(master.cabinets || [])
                            .filter((c) => c.code !== selectedMovSourceBox.cabinetCode)
                            .map((c) => ({ value: c.code, label: `${c.name} (${c.code})` }))}
                          placeholder="-- Pilih Lemari Tujuan --"
                        />
                      </div>
                    )}
                  </div>
                ) : rootWoForm.woType === 'WO_TRF' ? (
                  <div className="space-y-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block font-medium text-slate-600 mb-1">Hub Tujuan (Stok COMPANY)</label>
                        <AppSelect
                          value={trfPlan.targetWhCode}
                          onValueChange={(val) => setTrfPlan((p) => ({ ...p, targetWhCode: val }))}
                          options={hubLocations.map((l) => ({ value: l.warehouseCode, label: `WH ${l.warehouseCode} — ${l.name}` }))}
                          placeholder="-- Pilih Hub Tujuan --"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-600 mb-1">Estimasi Tiba di Hub (Opsional)</label>
                        <input
                          type="date"
                          value={trfPlan.estimatedArrivalAt}
                          onChange={(e) => setTrfPlan((p) => ({ ...p, estimatedArrivalAt: e.target.value }))}
                          className="w-full h-9 px-3 py-2 rounded-xl border border-slate-200 bg-white font-mono text-xs"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block font-medium text-slate-600 mb-1">Merek</label>
                        <AppSelect
                          value={trfPlan.brandCode}
                          onValueChange={(val) => setTrfPlan((p) => ({ ...p, brandCode: val, serialNumbers: [] }))}
                          options={(master.products || []).map((p) => ({ value: p.code, label: `${p.code} — ${p.brandName || p.name}` }))}
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-600 mb-1">Denom (Gram)</label>
                        <AppSelect
                          value={Number(trfPlan.weightGrams)}
                          onValueChange={(val) => setTrfPlan((p) => ({ ...p, weightGrams: val, serialNumbers: [] }))}
                          options={(master.denominations || []).filter((d) => d.isActive).map((d) => ({ value: Number(d.weightGrams), label: `${Number(d.weightGrams).toLocaleString('id-ID')} g` }))}
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-600 mb-1">Target Qty (Pcs)</label>
                        <NumericInput
                          min={1}
                          value={trfPlan.targetQty}
                          onValueChange={(val) => setTrfPlan((p) => ({ ...p, targetQty: val }))}
                          className="w-full h-9 px-3 py-2 rounded-xl border border-slate-200 bg-white font-mono"
                        />
                      </div>
                    </div>

                    {/* Progress Bar */}
                    {(() => {
                      const pct = Math.min(100, Math.round((trfPickedCount / trfTargetQty) * 100));
                      const barColor =
                        trfPickedCount === trfTargetQty
                          ? 'bg-emerald-600'
                          : trfPickedCount > trfTargetQty
                          ? 'bg-rose-600'
                          : 'bg-amber-500';
                      const totalAvailPcs = trfFilteredBoxes.reduce((s, b) => s + (b.items || []).length, 0);
                      return (
                        <div className="p-2.5 rounded-xl bg-white border space-y-1.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-bold text-slate-700">
                              Progres Pemilihan Keping: <span className="font-mono">{trfPickedCount} / {trfTargetQty} pcs</span> ({pct}%)
                            </span>
                            <button
                              type="button"
                              disabled={totalAvailPcs === 0}
                              onClick={() => {
                                const autoSns = [];
                                for (const b of trfFilteredBoxes) {
                                  for (const it of b.items || []) {
                                    if (autoSns.length < trfTargetQty) autoSns.push(it.id);
                                  }
                                }
                                setTrfPlan((p) => ({ ...p, serialNumbers: autoSns }));
                              }}
                              className="text-emerald-700 font-semibold hover:underline disabled:opacity-40"
                            >
                              Auto-Pilih ({Math.min(trfTargetQty, totalAvailPcs)} pcs)
                            </button>
                          </div>
                          <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                            <div className={`h-full transition-all duration-300 ${barColor}`} style={{ width: `${pct}%` }} />
                          </div>
                          <div className="text-[10px] text-slate-500 flex justify-between">
                            <span>Tersedia di Vault: {totalAvailPcs} pcs ({trfFilteredBoxes.length} box)</span>
                            {trfPickedCount > trfTargetQty && (
                              <span className="text-rose-600 font-bold">Kelebihan {trfPickedCount - trfTargetQty} pcs!</span>
                            )}
                            {trfIsTargetMet && (
                              <span className="text-emerald-700 font-bold">Target terpenuhi!</span>
                            )}
                          </div>
                        </div>
                      );
                    })()}

                    {/* Box list filtered by Merek + Denom */}
                    {trfFilteredBoxes.length === 0 ? (
                      <div className="p-3 rounded-xl bg-white border border-dashed text-center text-[11px] text-slate-400">
                        Tidak ada box stok COMPANY di Vault untuk Merk {trfPlan.brandCode} {Number(trfPlan.weightGrams).toLocaleString('id-ID')}g.
                      </div>
                    ) : (
                      <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                        {trfFilteredBoxes.map((box) => {
                          const boxItems = box.items || [];
                          const pickedInBox = boxItems.filter((it) => trfPlan.serialNumbers.includes(it.id)).length;
                          const allInBoxPicked = pickedInBox === boxItems.length && boxItems.length > 0;
                          return (
                            <div key={box.id} className="p-2.5 rounded-xl bg-white border space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <div className="font-mono font-bold text-slate-800 text-[11px]">
                                  {box.boxCode} ({box.sealCode || '-'}) • {box.cabinetCode}
                                </div>
                                <div className="flex items-center gap-2">
                                  <span className="text-[10px] font-mono text-slate-500">
                                    {pickedInBox}/{boxItems.length} pcs
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const boxIds = boxItems.map((it) => it.id);
                                      if (allInBoxPicked) {
                                        setTrfPlan((p) => ({
                                          ...p,
                                          serialNumbers: p.serialNumbers.filter((sn) => !boxIds.includes(sn)),
                                        }));
                                      } else {
                                        setTrfPlan((p) => {
                                          const merged = Array.from(new Set([...p.serialNumbers, ...boxIds]));
                                          return { ...p, serialNumbers: merged };
                                        });
                                      }
                                    }}
                                    className="text-[10px] font-semibold text-emerald-700 hover:underline"
                                  >
                                    {allInBoxPicked ? 'Batal Box' : 'Pilih Box'}
                                  </button>
                                </div>
                              </div>
                              <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-100">
                                {boxItems.map((it) => {
                                  const checked = trfPlan.serialNumbers.includes(it.id);
                                  return (
                                    <label
                                      key={it.id}
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-mono text-[10px] cursor-pointer ${
                                        checked
                                          ? 'bg-emerald-50 border-emerald-400 text-emerald-900 font-bold'
                                          : 'bg-slate-50 border-slate-200 text-slate-700'
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => {
                                          setTrfPlan((p) => ({
                                            ...p,
                                            serialNumbers: checked
                                              ? p.serialNumbers.filter((sn) => sn !== it.id)
                                              : [...p.serialNumbers, it.id],
                                          }));
                                        }}
                                      />
                                      <span>{it.id}</span>
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block font-medium text-slate-600 mb-1">Gudang (WH)</label>
                        <AppSelect
                          value={rootWoForm.whCode}
                          onValueChange={(val) => setRootWoForm({ ...rootWoForm, whCode: val })}
                          options={(master.locations || []).filter((l) => l.type !== 'VIRTUAL_TRANSIT').map((l) => ({ value: l.warehouseCode, label: `WH ${l.warehouseCode} — ${l.name}` }))}
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-600 mb-1">Kepemilikan Aset</label>
                        <AppSelect
                          isSearchable={false}
                          value={rootWoForm.ownershipType}
                          onValueChange={(val) => setRootWoForm({ ...rootWoForm, ownershipType: val })}
                          options={[
                            { value: 'COMPANY', label: 'COMPANY' },
                            { value: 'CUSTOMER', label: 'CUSTOMER' },
                          ]}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block font-medium text-slate-600 mb-1">Merek Emas</label>
                        <AppSelect
                          value={rootWoForm.brandCode}
                          onValueChange={(val) => setRootWoForm({ ...rootWoForm, brandCode: val })}
                          options={(master.products || []).map((p) => ({ value: p.code, label: `${p.code} — ${p.brandName || p.name}` }))}
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-600 mb-1">Denominasi (Gram)</label>
                        <AppSelect
                          value={Number(rootWoForm.weightGrams)}
                          onValueChange={(val) => setRootWoForm({ ...rootWoForm, weightGrams: val })}
                          options={(master.denominations || []).filter((d) => d.isActive).map((d) => ({ value: Number(d.weightGrams), label: `${Number(d.weightGrams).toLocaleString('id-ID')} g` }))}
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-600 mb-1">Target Qty (Pcs)</label>
                        <NumericInput min={1} required value={rootWoForm.qtyTarget} onValueChange={(val) => setRootWoForm({ ...rootWoForm, qtyTarget: val })} placeholder="5" className="w-full px-3 py-2 rounded-xl border" />
                      </div>
                    </div>
                  </>
                )}
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Tanggal Planning WO (Opsional, default hari ini)</label>
                  <input
                    type="date"
                    value={rootWoForm.plannedAt}
                    onChange={(e) => setRootWoForm({ ...rootWoForm, plannedAt: e.target.value })}
                    className="w-full h-9 px-3 py-2 rounded-xl border border-slate-200 bg-white font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Catatan Perintah</label>
                  <input placeholder="Catatan perintah (opsional)" value={rootWoForm.notes} onChange={(e) => setRootWoForm({ ...rootWoForm, notes: e.target.value })} className="w-full px-3 py-2 rounded-xl border" />
                </div>
                <button
                  type="submit"
                  disabled={Boolean(busyKey) || (rootWoForm.woType === 'WO_TRF' && !trfIsTargetMet)}
                  className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {busyKey === 'CREATE_WO' && <Loader2 className="w-4 h-4 animate-spin" />}
                  {busyKey === 'CREATE_WO' ? 'Membuat WO...' : 'Buat Work Order'}
                </button>
              </form>
            )}
            <div className="lg:col-span-2 bg-white rounded-2xl border overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[11px]">
                  <tr>
                    <th className="px-4 py-3">No. WO</th>
                    <th className="px-4 py-3">Tipe / Sumber</th>
                    <th className="px-4 py-3">WH / Kepemilikan</th>
                    <th className="px-4 py-3">Planning / Actual</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Cetak</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {wos.map((w) => (
                    <tr key={w.id}>
                      <td className="px-4 py-3 font-mono font-bold text-emerald-700">{w.woNumber}</td>
                      <td className="px-4 py-3">
                        <div className="font-semibold">{w.woType}</div>
                        <div className="text-[10px] text-slate-400 font-mono">{w.rootDocRef || '-'}</div>
                      </td>
                      <td className="px-4 py-3">WH {w.whCode} • {w.ownershipType}</td>
                      <td className="px-4 py-3 font-mono text-[11px]">
                        <div>P: {w.plannedAt ? new Date(w.plannedAt).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '-'}</div>
                        <div className={w.executedAt ? 'text-emerald-700 font-semibold' : 'text-slate-400'}>
                          A: {w.executedAt ? new Date(w.executedAt).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Pending'}
                        </div>
                      </td>
                      <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${w.status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-800' : w.status === 'RELEASED' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100'}`}>{w.status}</span></td>
                      <td className="px-4 py-3 text-right">
                        <button onClick={() => setPrintWo(w)} className="px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1"><Printer className="w-3 h-3" /> QR WO</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'PO_GLD' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {!isReadOnly && (() => {
              const selectedSup = (master.suppliers || []).find((s) => s.id === poForm.supplierId);
              const allowedCodes = Array.isArray(selectedSup?.productCodes) && selectedSup.productCodes.length > 0
                ? selectedSup.productCodes
                : null;
              const poProductOptions = (master.products || [])
                .filter((p) => !allowedCodes || allowedCodes.includes(p.code))
                .map((p) => ({ value: p.code, label: `${p.code} — ${p.brandName || p.name}` }));
              const denomOptions = (master.denominations || [])
                .filter((d) => d.isActive)
                .map((d) => ({ value: Number(d.weightGrams), label: `${Number(d.weightGrams).toLocaleString('id-ID')} g` }));

              return (
                <form onSubmit={handleCreatePo} className="bg-white p-5 rounded-2xl border space-y-3 text-xs">
                  <h2 className="text-sm font-bold">Buat PO Pengadaan Emas (PO-GLD)</h2>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Produsen / Supplier Emas</label>
                    <AppSelect
                      value={poForm.supplierId}
                      onValueChange={(supId) => {
                        const sup = (master.suppliers || []).find((s) => s.id === supId);
                        const allowed = Array.isArray(sup?.productCodes) && sup.productCodes.length > 0 ? sup.productCodes : null;
                        const nextBrand = allowed && !allowed.includes(poForm.brandCode) ? allowed[0] : poForm.brandCode;
                        setPoForm({ ...poForm, supplierId: supId, brandCode: nextBrand });
                      }}
                      options={(master.suppliers || []).map((s) => ({ value: s.id, label: `${s.name} (${s.code})` }))}
                      placeholder="-- Pilih Produsen --"
                    />
                    {!(master.suppliers || []).length && (
                      <p className="text-[11px] text-amber-700 mt-1">
                        Data produsen masih kosong. Tambahkan di menu <a href="/wms/master" className="underline font-semibold">Master Data → Produsen</a>.
                      </p>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Merek</label>
                      <AppSelect
                        value={poForm.brandCode}
                        onValueChange={(val) => setPoForm({ ...poForm, brandCode: val })}
                        options={poProductOptions}
                        placeholder="Pilih Merek"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Denom (Gram)</label>
                      <AppSelect
                        value={Number(poForm.weightGrams)}
                        onValueChange={(val) => setPoForm({ ...poForm, weightGrams: val })}
                        options={denomOptions}
                        placeholder="Pilih Denom"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Qty Order (Pcs)</label>
                      <NumericInput min={1} required value={poForm.qtyOrdered} onValueChange={(val) => setPoForm({ ...poForm, qtyOrdered: val })} className="w-full h-9 px-3 py-2 rounded-xl border border-slate-200" />
                    </div>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Tanggal Estimasi Tiba (Opsional)</label>
                    <input
                      type="date"
                      value={poForm.estimatedArrivalAt}
                      onChange={(e) => setPoForm({ ...poForm, estimatedArrivalAt: e.target.value })}
                      className="w-full h-9 px-3 py-2 rounded-xl border border-slate-200 bg-white font-mono text-xs"
                    />
                  </div>
                  <button
                  type="submit"
                  disabled={Boolean(busyKey) || (rootWoForm.woType === 'WO_TRF' && !trfIsTargetMet)}
                  className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                    {busyKey === 'CREATE_PO' && <Loader2 className="w-4 h-4 animate-spin" />}
                    {busyKey === 'CREATE_PO' ? 'Menyimpan PO...' : 'Buat PO Pengadaan'}
                  </button>
                </form>
              );
            })()}
            <div className="lg:col-span-2 bg-white rounded-2xl border overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[11px]">
                  <tr><th className="px-4 py-3">No. PO</th><th className="px-4 py-3">Produsen</th><th className="px-4 py-3">Detail</th><th className="px-4 py-3">Estimasi Tiba</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Aksi</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pos.map((p) => {
                    const etaDate = p.estimatedArrivalAt ? new Date(p.estimatedArrivalAt) : null;
                    const isOverdue = etaDate && p.status !== 'COMPLETED' && etaDate < new Date(new Date().toDateString());
                    return (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-mono font-bold">{p.docNumber}</td>
                      <td className="px-4 py-3">{p.supplier?.name}</td>
                      <td className="px-4 py-3">Merk {p.brandCode} {p.weightGrams}g ({p.qtyReceived}/{p.qtyOrdered})</td>
                      <td className="px-4 py-3 font-mono">
                        {etaDate ? (
                          <div className="flex flex-wrap items-center gap-1">
                            <span>{etaDate.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
                            {isOverdue && <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-bold">Lewat</span>}
                          </div>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="px-4 py-3"><span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold">{p.status}</span></td>
                      <td className="px-4 py-3 text-right">
                        {canApprove && p.status === 'SUBMITTED' && (
                          <button
                            type="button"
                            disabled={Boolean(busyKey)}
                            onClick={() => handleApprovePo(p.id)}
                            className="px-3 py-1 rounded-lg bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-60"
                          >
                            {busyKey === `APPROVE_PO_${p.id}` ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
                            {busyKey === `APPROVE_PO_${p.id}` ? 'Menyetujui...' : 'Setujui & Terbitkan WO'}
                          </button>
                        )}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'CUSTOMER' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {!isReadOnly && (
              <form onSubmit={handleCreateCustOrder} className="bg-white p-5 rounded-2xl border space-y-3 text-xs">
                <h2 className="text-sm font-bold">Order Simpan / Ambil Nasabah</h2>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Jenis Transaksi</label>
                  <AppSelect
                    isSearchable={false}
                    value={custForm.orderType}
                    onValueChange={(val) => setCustForm({ ...custForm, orderType: val })}
                    options={[
                      { value: 'DEPOSIT', label: 'Simpan / Titip Emas (DEP-CST)' },
                      { value: 'WITHDRAWAL', label: 'Ambil / Tarik Emas (WDR-CST)' },
                    ]}
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Nama Nasabah</label>
                  <AppSelect
                    value={custForm.customerId}
                    onValueChange={(val) => setCustForm({ ...custForm, customerId: val })}
                    options={(master.customers || []).map((c) => ({ value: c.id, label: `${c.name} (${c.code})` }))}
                    placeholder="-- Pilih Nasabah --"
                  />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Gudang</label>
                    <AppSelect
                      value={custForm.whCode}
                      onValueChange={(val) => setCustForm({ ...custForm, whCode: val })}
                      options={(master.locations || []).filter((l) => l.type !== 'VIRTUAL_TRANSIT').map((l) => ({ value: l.warehouseCode, label: `WH ${l.warehouseCode} — ${l.name}` }))}
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Merek</label>
                    <AppSelect
                      value={custForm.brandCode}
                      onValueChange={(val) => setCustForm({ ...custForm, brandCode: val })}
                      options={(master.products || []).map((p) => ({ value: p.code, label: `${p.code} — ${p.brandName || p.name}` }))}
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Gram</label>
                    <AppSelect
                      value={Number(custForm.weightGrams)}
                      onValueChange={(val) => setCustForm({ ...custForm, weightGrams: val })}
                      options={(master.denominations || []).filter((d) => d.isActive).map((d) => ({ value: Number(d.weightGrams), label: `${Number(d.weightGrams).toLocaleString('id-ID')} g` }))}
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Qty</label>
                    <NumericInput min={1} required value={custForm.qty} onValueChange={(val) => setCustForm({ ...custForm, qty: val })} className="w-full h-9 px-2 py-2 rounded-xl border border-slate-200" />
                  </div>
                </div>
                <button type="submit" disabled={Boolean(busyKey)} className="w-full py-2.5 rounded-xl bg-purple-700 text-white font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60">
                  {busyKey === 'CREATE_CUST' && <Loader2 className="w-4 h-4 animate-spin" />}
                  {busyKey === 'CREATE_CUST' ? 'Menyimpan Order...' : 'Buat Order Nasabah'}
                </button>
              </form>
            )}
            <div className="lg:col-span-2 bg-white rounded-2xl border overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[11px]">
                  <tr><th className="px-4 py-3">No. Dokumen</th><th className="px-4 py-3">Nasabah</th><th className="px-4 py-3">Jenis</th><th className="px-4 py-3">Detail</th><th className="px-4 py-3">Status</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {custOrders.map((o) => (
                    <tr key={o.id}>
                      <td className="px-4 py-3 font-mono font-bold">{o.docNumber}</td>
                      <td className="px-4 py-3">{o.customer?.name}</td>
                      <td className="px-4 py-3">{o.orderType} (WH {o.whCode})</td>
                      <td className="px-4 py-3">Merk {o.brandCode} {o.weightGrams}g × {o.qty}</td>
                      <td className="px-4 py-3"><span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold">{o.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'VAULT_SALES' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {!isReadOnly && (
              <form onSubmit={handleCreateSale} className="bg-white p-5 rounded-2xl border space-y-3 text-xs">
                <h2 className="text-sm font-bold">Penjualan Langsung Vault</h2>
                <p className="text-[11px] text-emerald-700 font-semibold">Hanya menampilkan stok perusahaan di Vault (titipan nasabah dikecualikan).</p>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Nasabah Pembeli</label>
                  <AppSelect
                    value={saleForm.customerId}
                    onValueChange={(val) => setSaleForm({ ...saleForm, customerId: val })}
                    options={(master.customers || []).map((c) => ({ value: c.id, label: c.name }))}
                    placeholder="-- Pilih Pembeli --"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Pilih Serial Number Stok COMPANY Tersedia</label>
                  <div className="max-h-44 overflow-y-auto border rounded-xl p-2 space-y-1 bg-slate-50">
                    {availStock.length === 0 ? <div className="text-slate-400 text-center py-4">Belum ada stok COMPANY IN_VAULT</div> : availStock.map((it) => (
                      <label key={it.id} className="flex items-center gap-2 p-1.5 rounded bg-white border font-mono text-[11px] cursor-pointer">
                        <input type="checkbox" checked={saleForm.serialNumbers.includes(it.id)} onChange={() => setSaleForm((p) => ({ ...p, serialNumbers: p.serialNumbers.includes(it.id) ? p.serialNumbers.filter((x) => x !== it.id) : [...p.serialNumbers, it.id] }))} />
                        <span>{it.id} (Merk {it.productCode} {it.weight}g • {it.box?.boxCode})</span>
                      </label>
                    ))}
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={Boolean(busyKey) || (rootWoForm.woType === 'WO_TRF' && !trfIsTargetMet)}
                  className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {busyKey === 'CREATE_SALE' && <Loader2 className="w-4 h-4 animate-spin" />}
                  {busyKey === 'CREATE_SALE' ? 'Membuat Order...' : 'Buat Order Penjualan'}
                </button>
              </form>
            )}
            <div className="lg:col-span-2 bg-white rounded-2xl border overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[11px]">
                  <tr><th className="px-4 py-3">No. SO</th><th className="px-4 py-3">Pembeli</th><th className="px-4 py-3">Serial Terpilih</th><th className="px-4 py-3">Pembayaran</th><th className="px-4 py-3 text-right">Aksi</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sales.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3 font-mono font-bold">{s.docNumber}</td>
                      <td className="px-4 py-3">{s.customer?.name}</td>
                      <td className="px-4 py-3 font-mono text-[11px]">{s.reservedSerials?.join(', ')}</td>
                      <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${s.paymentStatus === 'PAID' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>{s.paymentStatus}</span></td>
                      <td className="px-4 py-3 text-right">
                        {!isReadOnly && s.paymentStatus === 'UNPAID' && (
                          <button
                            type="button"
                            disabled={Boolean(busyKey)}
                            onClick={() => handlePaySale(s.id)}
                            className="px-3 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-60"
                          >
                            {busyKey === `PAY_SALE_${s.id}` ? <Loader2 className="w-3 h-3 animate-spin" /> : <CreditCard className="w-3 h-3" />}
                            {busyKey === `PAY_SALE_${s.id}` ? 'Memproses...' : 'Tandai Lunas & Terbitkan WO'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {printWo && (
          <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 text-xs">
              <div className="flex justify-between items-center border-b pb-2">
                <span className="font-bold text-sm">Lembar Work Order</span>
                <button onClick={() => setPrintWo(null)}><X className="w-4 h-4" /></button>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border space-y-1.5 font-mono">
                <div className="text-base font-bold text-emerald-700">{printWo.woNumber}</div>
                <div>Tipe: {printWo.woType} | WH: {printWo.whCode}</div>
                <div>Kepemilikan: {printWo.ownershipType} | Root: {printWo.rootDocRef || '-'}</div>
                <div>Target: Merk {printWo.brandCode || '-'} {printWo.weightGrams || '-'}g × {printWo.qtyTarget} pcs</div>
                <div>Status: {printWo.status}</div>
              </div>
              <div className="flex justify-end gap-2">
                <button onClick={() => window.print()} className="px-4 py-2 rounded-xl bg-slate-900 text-white font-semibold">Cetak PDF</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
