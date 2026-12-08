'use client';

import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { Upload, Download, CheckCircle2, AlertTriangle, Loader2, FileSpreadsheet } from 'lucide-react';

const CABINET_TEMPLATE_ROWS = [
  {
    masterCode: 'LEMARI-12',
    name: 'Lemari Vault Antam 01',
    levels: 4,
    binCols: 'A-D',
    binRows: '1-2',
    maxBoxPerLevel: 8,
    doubleLevels: '1',
    warehouseCode: '10',
    zoneType: 'V',
    subZone: '1',
    cabinetNumber: '03',
    allowedRules: 'A:1,2,5,10,50,100,500',
    description: 'Lemari Vault 4 rak (Rak 1 lebar ganda 2x)',
  },
  {
    masterCode: 'LEMARI-13',
    name: 'Lemari Hub RFID Jakarta 02',
    levels: 4,
    binCols: 'A-D',
    binRows: '1-2',
    maxBoxPerLevel: 8,
    doubleLevels: '',
    warehouseCode: '20',
    zoneType: 'H',
    subZone: '1',
    cabinetNumber: '02',
    allowedRules: 'A:500,1000; U:500',
    description: 'Lemari Hub WH 20',
  },
];

const CABINET_GUIDE_ROWS = [
  { Kolom: 'masterCode', Wajib: 'Ya', Keterangan: 'Kode unik unit Master Lemari, contoh: LEMARI-12' },
  { Kolom: 'name', Wajib: 'Ya', Keterangan: 'Nama lemari, contoh: Lemari Vault Antam 01' },
  { Kolom: 'levels', Wajib: 'Opsional (default 4)', Keterangan: 'Jumlah rak vertikal (1 - 10)' },
  { Kolom: 'binCols', Wajib: 'Opsional (default A-D)', Keterangan: 'Axis X / kolom sekat, contoh: A-D atau A,B,C,D,E (maks A-J)' },
  { Kolom: 'binRows', Wajib: 'Opsional (default 1-2)', Keterangan: 'Axis Y / baris sekat, contoh: 1-2 atau 1,2,3 (maks 1-10)' },
  { Kolom: 'maxBoxPerLevel', Wajib: 'Opsional (default 8)', Keterangan: 'Kapasitas maks box per rak' },
  { Kolom: 'doubleLevels', Wajib: 'Opsional', Keterangan: 'Nomor rak yang lebar ganda 2x, pisah koma. Contoh: 1,2' },
  { Kolom: 'warehouseCode', Wajib: 'Opsional (isi jika langsung ditempatkan)', Keterangan: 'Kode gudang (10 = Vault, 20 = JKT-HUB, 21 = SBY-HUB)' },
  { Kolom: 'zoneType', Wajib: 'Opsional (jika warehouseCode diisi)', Keterangan: 'Kode Tipe Zona (V, Q, H, C, R, S)' },
  { Kolom: 'subZone', Wajib: 'Opsional (default 1)', Keterangan: 'Nomor sub-zona (1 - 9)' },
  { Kolom: 'cabinetNumber', Wajib: 'Opsional (default 01)', Keterangan: 'Nomor urut lemari 2 digit (01, 02, ...)' },
  { Kolom: 'allowedRules', Wajib: 'Opsional (kosong = semua diizinkan)', Keterangan: 'Filter produk & gramasi. Contoh: A:1,2,5; U:500' },
];

const GOLD_TEMPLATE_ROWS = [
  {
    serialNumber: 'SN-MIG-A500-001',
    productCode: 'A',
    weightGrams: 500,
    ownershipType: 'COMPANY',
    customerCode: '',
    warehouseCode: '10',
    cabinetCode: '10V1A01',
    level: 1,
    binCode: 'A1',
    boxCode: 'BOX-0001',
    sealCode: 'SEAL-0001',
    rfidEpc: '',
  },
  {
    serialNumber: 'SN-MIG-A500-002',
    productCode: 'A',
    weightGrams: 500,
    ownershipType: 'COMPANY',
    customerCode: '',
    warehouseCode: '20',
    cabinetCode: '20H1A12',
    level: 1,
    binCode: 'B1',
    boxCode: '',
    sealCode: '',
    rfidEpc: 'E28011606000020A1B000490',
  },
];

const GOLD_GUIDE_ROWS = [
  { Kolom: 'serialNumber', Wajib: 'Ya', Keterangan: 'Serial Number unik per keping emas' },
  { Kolom: 'productCode', Wajib: 'Ya', Keterangan: 'Kode produk/merek di Master Produk (A, G, H, L, U)' },
  { Kolom: 'weightGrams', Wajib: 'Ya', Keterangan: 'Berat gramasi per keping (angka, contoh: 1, 5, 500)' },
  { Kolom: 'ownershipType', Wajib: 'Ya', Keterangan: 'COMPANY atau CUSTOMER' },
  { Kolom: 'customerCode', Wajib: 'Wajib jika CUSTOMER', Keterangan: 'Kode nasabah terdaftar di Master Nasabah (contoh: CUST-001)' },
  { Kolom: 'warehouseCode', Wajib: 'Ya', Keterangan: 'Kode gudang (10 = Vault, 20 = JKT-HUB, 21 = SBY-HUB)' },
  { Kolom: 'cabinetCode', Wajib: 'Ya', Keterangan: 'Kode lemari tujuan yang sudah terdaftar (contoh: 10V1A01, 20H1A12)' },
  { Kolom: 'level', Wajib: 'Opsional (Auto jika kosong)', Keterangan: 'Nomor Rak (1..N)' },
  { Kolom: 'binCode', Wajib: 'Opsional (Auto jika kosong)', Keterangan: 'Koordinat Sekat X-Y (contoh: A1, B1)' },
  { Kolom: 'boxCode', Wajib: 'Wajib untuk Vault (WH 10)', Keterangan: 'Kode box penyimpanan; otomatis dibuat/dipakai ulang' },
  { Kolom: 'sealCode', Wajib: 'Wajib untuk Vault (WH 10)', Keterangan: 'Kode segel QR aktif untuk box tersebut' },
  { Kolom: 'rfidEpc', Wajib: 'Wajib untuk Hub (WH 20/21)', Keterangan: 'EPC Tag RFID unik per keping emas di Hub' },
];

const STATUS_PILL = {
  NEW: 'bg-emerald-100 text-emerald-800',
  VALID: 'bg-emerald-100 text-emerald-800',
  UPDATE: 'bg-sky-100 text-sky-800',
  DUPLICATE: 'bg-amber-100 text-amber-800',
  ERROR: 'bg-rose-100 text-rose-800',
};

export default function WmsImportTab({ onImported }) {
  const [importType, setImportType] = useState('CABINETS'); // CABINETS | GOLD
  const [fileName, setFileName] = useState('');
  const [rawRows, setRawRows] = useState([]);
  const [preview, setPreview] = useState(null);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [busy, setBusy] = useState(false);

  const resetState = () => {
    setFileName('');
    setRawRows([]);
    setPreview(null);
  };

  const handleDownloadTemplate = () => {
    const wb = XLSX.utils.book_new();
    if (importType === 'CABINETS') {
      const wsData = XLSX.utils.json_to_sheet(CABINET_TEMPLATE_ROWS);
      const wsGuide = XLSX.utils.json_to_sheet(CABINET_GUIDE_ROWS);
      XLSX.utils.book_append_sheet(wb, wsData, 'Data_Lemari');
      XLSX.utils.book_append_sheet(wb, wsGuide, 'Panduan');
      XLSX.writeFile(wb, 'template_migrasi_lemari.xlsx');
    } else {
      const wsData = XLSX.utils.json_to_sheet(GOLD_TEMPLATE_ROWS);
      const wsGuide = XLSX.utils.json_to_sheet(GOLD_GUIDE_ROWS);
      XLSX.utils.book_append_sheet(wb, wsData, 'Data_Stok_Emas');
      XLSX.utils.book_append_sheet(wb, wsGuide, 'Panduan');
      XLSX.writeFile(wb, 'template_migrasi_gold.xlsx');
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setBusy(true);
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(firstSheet, { defval: '' });
      if (!rows.length) {
        showToast.error('File kosong atau tidak memiliki baris data');
        setRawRows([]);
        setPreview(null);
        return;
      }
      setRawRows(rows);
      const url = importType === 'CABINETS' ? '/wms/import/cabinets/preview' : '/wms/import/gold/preview';
      const res = await apiClient.post(url, { rows });
      setPreview(res.data);
      showToast.success(`Validasi selesai: ${rows.length} baris dibaca`);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal membaca atau memvalidasi file');
      setPreview(null);
    } finally {
      setBusy(false);
    }
  };

  const handleCommit = async () => {
    if (!rawRows.length || !preview) return;
    setBusy(true);
    try {
      const url = importType === 'CABINETS' ? '/wms/import/cabinets/commit' : '/wms/import/gold/commit';
      const res = await apiClient.post(url, { rows: rawRows, skipDuplicates });
      showToast.success(res.message);
      resetState();
      if (onImported) onImported();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menyimpan data import');
    } finally {
      setBusy(false);
    }
  };

  const summary = preview?.summary || {};
  const canCommit = Boolean(
    preview &&
      summary.errorCount === 0 &&
      (importType === 'CABINETS'
        ? (summary.newCount || 0) + (summary.updateCount || 0) > 0
        : (summary.validCount || 0) > 0 && (skipDuplicates || (summary.duplicateCount || 0) === 0))
  );

  return (
    <div className="space-y-4 text-xs">
      <div className="bg-white p-5 rounded-2xl border space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
              Migrasi / Import Data Awal (Excel .xlsx &amp; CSV)
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Unduh template Excel, isi data lemari atau stok emas awal, lalu unggah untuk validasi per baris sebelum disimpan ke database.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setImportType('CABINETS');
                resetState();
              }}
              className={`px-3.5 py-2 rounded-xl font-semibold border ${importType === 'CABINETS' ? 'bg-emerald-700 text-white border-emerald-700' : 'bg-white text-slate-700'}`}
            >
              1. Import Data Lemari
            </button>
            <button
              type="button"
              onClick={() => {
                setImportType('GOLD');
                resetState();
              }}
              className={`px-3.5 py-2 rounded-xl font-semibold border ${importType === 'GOLD' ? 'bg-emerald-700 text-white border-emerald-700' : 'bg-white text-slate-700'}`}
            >
              2. Import Stok Emas Awal (Gold)
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 p-4 rounded-xl bg-slate-50 border border-dashed border-slate-300">
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="px-3.5 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 font-semibold text-slate-800 inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5 text-emerald-700" />
            Download Template {importType === 'CABINETS' ? 'Lemari' : 'Stok Emas'} (.xlsx)
          </button>

          <label className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer">
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            <span>{fileName ? `Ganti File (${fileName})` : 'Pilih File (.xlsx / .csv)'}</span>
            <input type="file" accept=".xlsx,.xls,.csv" onChange={handleFileChange} className="hidden" />
          </label>

          {importType === 'GOLD' && (
            <label className="inline-flex items-center gap-2 text-slate-700 font-medium cursor-pointer ml-auto">
              <input
                type="checkbox"
                checked={skipDuplicates}
                onChange={(e) => setSkipDuplicates(e.target.checked)}
              />
              Abaikan baris duplikat Serial Number
            </label>
          )}
        </div>
      </div>

      {preview && (
        <div className="bg-white rounded-2xl border overflow-hidden space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 rounded-full bg-slate-100 font-semibold text-slate-700">
                Total: {summary.total || 0}
              </span>
              {importType === 'CABINETS' ? (
                <>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-100 font-semibold text-emerald-800">
                    Baru: {summary.newCount || 0}
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-sky-100 font-semibold text-sky-800">
                    Update: {summary.updateCount || 0}
                  </span>
                </>
              ) : (
                <>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-100 font-semibold text-emerald-800">
                    Valid: {summary.validCount || 0}
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-amber-100 font-semibold text-amber-800">
                    Duplikat SN: {summary.duplicateCount || 0}
                  </span>
                </>
              )}
              <span className="px-2.5 py-1 rounded-full bg-rose-100 font-semibold text-rose-800">
                Error: {summary.errorCount || 0}
              </span>
            </div>

            <button
              type="button"
              disabled={!canCommit || busy}
              onClick={handleCommit}
              className="px-4 py-2 rounded-xl bg-emerald-700 text-white font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              Proses Import ke Database
            </button>
          </div>

          {summary.errorCount > 0 && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Terdapat {summary.errorCount} baris error. Perbaiki file Anda lalu unggah ulang sebelum memproses import.</span>
            </div>
          )}

          <div className="overflow-x-auto max-h-96 border rounded-xl">
            <table className="w-full text-left text-[11px]">
              <thead className="bg-slate-50 border-b text-slate-500 uppercase sticky top-0">
                <tr>
                  <th className="px-3 py-2">#</th>
                  <th className="px-3 py-2">{importType === 'CABINETS' ? 'Master / Lemari' : 'Serial Number'}</th>
                  <th className="px-3 py-2">{importType === 'CABINETS' ? 'Spesifikasi & Penempatan' : 'Produk & Lokasi'}</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Keterangan Validasi</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {(preview.rows || []).map((r) => {
                  const n = r.normalized || {};
                  return (
                    <tr key={r.rowNumber} className={r.status === 'ERROR' ? 'bg-rose-50/40' : ''}>
                      <td className="px-3 py-2 font-mono text-slate-500">{r.rowNumber}</td>
                      <td className="px-3 py-2 font-mono font-bold text-slate-900">
                        {importType === 'CABINETS'
                          ? `${n.masterCode || '-'}${n.cabinetCode ? ` → ${n.cabinetCode}` : ''}`
                          : n.serialNumber || '-'}
                      </td>
                      <td className="px-3 py-2 text-slate-700">
                        {importType === 'CABINETS' ? (
                          <span>
                            {n.name} • {n.levels} Rak ({n.binCols?.join('')} × {n.binRows?.join(',')})
                            {n.hasPlacement ? ` • WH ${n.warehouseCode} Zona ${n.zoneType}` : ' • Belum ditempatkan'}
                          </span>
                        ) : (
                          <span>
                            Merk {n.productCode} {n.weightGrams}g ({n.ownershipType}) • {n.cabinetCode} [Rak {n.level || 'Auto'} • {n.binCode || 'Auto'}] •{' '}
                            {n.isHub ? `RFID ${n.rfidEpc}` : `${n.boxCode} / ${n.sealCode}`}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${STATUS_PILL[r.status] || 'bg-slate-100'}`}>
                          {r.status}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-slate-600">
                        {r.errors?.length > 0
                          ? r.errors.join('; ')
                          : r.status === 'DUPLICATE'
                          ? 'Serial Number sudah ada di database'
                          : 'Siap diimport'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
