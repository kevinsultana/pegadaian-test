'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { NumericInput, AppSelect } from '@/components/ui';
import WmsImportTab from '@/components/wms/WmsImportTab';
import { Settings, Plus, Save, Pencil, Trash2, X, Eye, MapPin, ChevronDown, ChevronUp, ScanLine, Users, Shield, RefreshCw, Loader2 } from 'lucide-react';

const ZONE_STYLE_MAP = {
  V: {
    card: 'border-emerald-200 border-l-4 border-l-emerald-600 bg-emerald-50/30',
    badge: 'bg-emerald-100 text-emerald-800',
    title: 'text-emerald-800',
  },
  Q: {
    card: 'border-amber-200 border-l-4 border-l-amber-500 bg-amber-50/30',
    badge: 'bg-amber-100 text-amber-800',
    title: 'text-amber-800',
  },
  H: {
    card: 'border-indigo-200 border-l-4 border-l-indigo-600 bg-indigo-50/30',
    badge: 'bg-indigo-100 text-indigo-800',
    title: 'text-indigo-800',
  },
};

const FALLBACK_ZONE_STYLES = [
  {
    card: 'border-sky-200 border-l-4 border-l-sky-600 bg-sky-50/30',
    badge: 'bg-sky-100 text-sky-800',
    title: 'text-sky-800',
  },
  {
    card: 'border-purple-200 border-l-4 border-l-purple-600 bg-purple-50/30',
    badge: 'bg-purple-100 text-purple-800',
    title: 'text-purple-800',
  },
  {
    card: 'border-teal-200 border-l-4 border-l-teal-600 bg-teal-50/30',
    badge: 'bg-teal-100 text-teal-800',
    title: 'text-teal-800',
  },
  {
    card: 'border-rose-200 border-l-4 border-l-rose-600 bg-rose-50/30',
    badge: 'bg-rose-100 text-rose-800',
    title: 'text-rose-800',
  },
];

function getZoneCardStyle(zoneType, customColor) {
  if (/^#[0-9a-fA-F]{6}$/.test(String(customColor || '').trim())) {
    const hex = String(customColor).trim().toLowerCase();
    return {
      card: 'border border-l-4',
      badge: '',
      title: '',
      cardStyle: { borderColor: `${hex}38`, borderLeftColor: hex, backgroundColor: `${hex}10` },
      badgeStyle: { backgroundColor: `${hex}22`, color: hex },
      titleStyle: { color: hex },
    };
  }
  const key = String(zoneType || '').toUpperCase();
  if (ZONE_STYLE_MAP[key]) return ZONE_STYLE_MAP[key];
  const hash = [...key].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return FALLBACK_ZONE_STYLES[hash % FALLBACK_ZONE_STYLES.length];
}

const ZONE_COLOR_PRESETS = ['#047857', '#d97706', '#4f46e5', '#0284c7', '#9333ea', '#0d9488', '#e11d48'];

const ALL_AXIS_X = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
const ALL_AXIS_Y = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const SIZE_CATEGORY_OPTIONS = [
  { value: 'KECIL', label: 'KECIL (0,5g – 10g)' },
  { value: 'SEDANG', label: 'SEDANG (25g – 100g)' },
  { value: 'BESAR', label: 'BESAR (250g – 1.000g)' },
];
const SIZE_CATEGORY_BADGE = {
  KECIL: 'bg-sky-100 text-sky-800',
  SEDANG: 'bg-amber-100 text-amber-800',
  BESAR: 'bg-purple-100 text-purple-800',
};

function getWeightCategory(weightGrams) {
  const w = Number(weightGrams);
  if (!Number.isFinite(w) || w <= 0) return 'SEDANG';
  if (w <= 10) return 'KECIL';
  if (w <= 100) return 'SEDANG';
  return 'BESAR';
}

function buildDefaultLevelConfigs(levels = 4, existing = [], defaultCap = 8, defaultSize = 'SEDANG') {
  const count = Math.max(1, Math.min(10, Number(levels) || 4));
  const map = new Map((Array.isArray(existing) ? existing : []).map((c) => [Number(c.level), c]));
  return Array.from({ length: count }, (_, idx) => {
    const lvl = idx + 1;
    const prev = map.get(lvl);
    return {
      level: lvl,
      widthType: prev?.widthType === 'DOUBLE' ? 'DOUBLE' : 'SINGLE',
      capacity: Number(prev?.capacity) > 0 ? Number(prev.capacity) : Number(defaultCap) || 8,
      sizeCategory: prev?.sizeCategory || defaultSize || 'SEDANG',
    };
  });
}

const ROLE_OPTIONS = [
  { value: 'SUPER_ADMIN', label: 'SUPER_ADMIN — Akses Penuh Sistem' },
  { value: 'ROLE_SPV', label: 'ROLE_SPV — Supervisor Operasional' },
  { value: 'ROLE_ADM', label: 'ROLE_ADM — Kepala Gudang / Admin' },
  { value: 'ROLE_RCV', label: 'ROLE_RCV — Petugas Preparasi & Receiving' },
  { value: 'ROLE_CST', label: 'ROLE_CST — Petugas Penyimpan / Custodian' },
  { value: 'ROLE_AUD', label: 'ROLE_AUD — Internal Auditor (Read-Only)' },
];

const SCANNER_TECH_OPTIONS = [
  { value: 'QR_OFFLINE', label: 'QR_OFFLINE — Mobile QR Scanner (Vault)' },
  { value: 'RFID_HANDHELD', label: 'RFID_HANDHELD — UHF RFID Bulk Sled (Hub)' },
  { value: 'RFID_GATE', label: 'RFID_GATE — Portal Gate / Tray Reader (Hub)' },
  { value: 'RFID_PRINTER_ENCODER', label: 'RFID_PRINTER_ENCODER — Printer & Encoder Transfer' },
  { value: 'WEB_BROWSER', label: 'WEB_BROWSER — Desktop Office (Non-Scan)' },
];

export default function WmsMasterPage() {
  const [tab, setTab] = useState('CABINETS'); // CABINETS | MASTER_CABINETS | WAREHOUSES | ZONES | PRODUCTS | DENOMINATIONS | CUSTOMERS | USERS | SCANNERS
  const [master, setMaster] = useState({ cabinets: [], masterCabinets: [], customers: [], suppliers: [], locations: [], denominations: [], zoneTypes: [], products: [], boxes: [], seals: [], rfidTags: [] });
  const [editingMasterCabId, setEditingMasterCabId] = useState(null);
  const [boxSizeFilter, setBoxSizeFilter] = useState('');
  const [masterCabForm, setMasterCabForm] = useState({
    code: '',
    name: '',
    levels: 4,
    binCols: ['A', 'B', 'C', 'D'],
    binRows: [1, 2],
    maxBoxPerLevel: 8,
    sizeCategory: 'SEDANG',
    levelConfigs: buildDefaultLevelConfigs(4, [], 8, 'SEDANG'),
    allowedRules: [],
    description: '',
  });
  const [boxGenForm, setBoxGenForm] = useState({ count: 10, prefix: 'BOX-' });
  const [sealGenForm, setSealGenForm] = useState({ count: 20, prefix: 'SEAL-' });
  const [rfidGenForm, setRfidGenForm] = useState({ count: 50, batchCode: 'BATCH-MASTER-01', locationId: '' });
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState(null);
  const [editingUserId, setEditingUserId] = useState(null);
  const [userForm, setUserForm] = useState({
    userCode: '',
    username: '',
    fullName: '',
    password: '',
    role: 'ROLE_CST',
    locationIds: [],
    defaultLocationId: '',
    isActive: true,
  });
  const [editingScannerId, setEditingScannerId] = useState(null);
  const [scannerForm, setScannerForm] = useState({
    scannerCode: '',
    name: '',
    techType: 'QR_OFFLINE',
    locationId: '',
    allowedRoles: ['ROLE_RCV'],
    notes: '',
    isActive: true,
  });
  const [editingRules, setEditingRules] = useState({});
  const [editingDenomId, setEditingDenomId] = useState(null);
  const [denomForm, setDenomForm] = useState({ weightGrams: '', label: '', isActive: true });
  const [editingZoneCode, setEditingZoneCode] = useState(null);
  const [zoneForm, setZoneForm] = useState({ code: '', name: '', description: '', color: '#047857', isActive: true });
  const [editingProductCode, setEditingProductCode] = useState(null);
  const [productForm, setProductForm] = useState({ code: '', name: '', brandName: '' });
  const [editingSupplierId, setEditingSupplierId] = useState(null);
  const [supplierForm, setSupplierForm] = useState({ code: '', name: '', contact: '', productCodes: [] });
  const [editingLocationId, setEditingLocationId] = useState(null);
  const [editingLocationWh, setEditingLocationWh] = useState('');
  const [detailLocation, setDetailLocation] = useState(null);
  const [locationForm, setLocationForm] = useState({ code: '', warehouseCode: '', name: '', type: 'HUB', address: '' });
  const [expandedCabinets, setExpandedCabinets] = useState({});

  const [cabForm, setCabForm] = useState({ masterCabinetId: '', warehouseCode: '10', zoneType: 'V', subZone: '1', cabinetNumber: '01', name: '' });
  const [custForm, setCustForm] = useState({ code: 'CUST-003', name: '', idNumber: '', phone: '' });

  const loadData = async () => {
    try {
      const [mRes, uRes] = await Promise.all([apiClient.get('/wms/master'), apiClient.get('/wms/users')]);
      const m = mRes.data || {};
      setMaster(m);
      setUsers(uRes.data || []);
      const map = {};
      (m.cabinets || []).forEach((c) => {
        map[c.id] = Array.isArray(c.allowedRules) ? c.allowedRules : [];
      });
      setEditingRules(map);
      if (m.locations?.length) {
        if (!userForm.locationId) {
          setUserForm((p) => ({ ...p, locationId: m.locations[0].id }));
        }
        const nonVirtual = m.locations.filter((l) => l.type !== 'VIRTUAL_TRANSIT');
        if (nonVirtual[0] && !nonVirtual.some((l) => l.warehouseCode === cabForm.warehouseCode)) {
          setCabForm((p) => ({ ...p, warehouseCode: nonVirtual[0].warehouseCode }));
        }
        if (detailLocation) {
          const refreshed = m.locations.find((l) => l.id === detailLocation.id);
          setDetailLocation(refreshed || null);
        }
      }
      if (m.zoneTypes?.length) {
        const activeZ = m.zoneTypes.filter((z) => z.isActive);
        if (activeZ[0] && !activeZ.some((z) => z.code === cabForm.zoneType)) {
          setCabForm((p) => ({ ...p, zoneType: activeZ[0].code }));
        }
      }
      if (m.products?.length && !m.products.some((p) => p.code === cabForm.productCode)) {
        setCabForm((p) => ({ ...p, productCode: m.products[0].code }));
      }
    } catch {
      showToast.error('Gagal memuat Master Data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const nonVirtualLocations = (master.locations || []).filter(
    (l) => !['VIRTUAL', 'VIRTUAL_TRANSIT'].includes(l.type) && l.isActive !== false
  );

  const resetUserForm = () => {
    setEditingUserId(null);
    const defaultLoc = nonVirtualLocations[0]?.id || '';
    setUserForm({
      userCode: '',
      username: '',
      fullName: '',
      password: '',
      role: 'ROLE_CST',
      locationIds: defaultLoc ? [defaultLoc] : [],
      defaultLocationId: defaultLoc,
      isActive: true,
    });
  };

  const handleSaveUser = async (e) => {
    e.preventDefault();
    setBusyKey('SAVE_USER');
    try {
      if (!userForm.username.trim() || !userForm.fullName.trim()) {
        return showToast.error('Username dan Nama Lengkap wajib diisi');
      }
      if (!userForm.locationIds.length) {
        return showToast.error('Minimal satu Outlet Tugas wajib dipilih');
      }
      const payload = {
        userCode: userForm.userCode.trim() || undefined,
        username: userForm.username.trim(),
        fullName: userForm.fullName.trim(),
        role: userForm.role,
        locationIds: userForm.locationIds,
        defaultLocationId: userForm.defaultLocationId || userForm.locationIds[0],
        locationId: userForm.defaultLocationId || userForm.locationIds[0],
        isActive: userForm.isActive,
        ...(userForm.password.trim() ? { password: userForm.password.trim() } : {}),
      };
      if (editingUserId) {
        const res = await apiClient.put(`/wms/users/${editingUserId}`, payload);
        showToast.success(res.message);
      } else {
        const res = await apiClient.post('/wms/users', payload);
        showToast.success(res.message);
      }
      resetUserForm();
      loadData();
    } catch (err) {
      showToast.error(err.message || 'Gagal menyimpan user');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleUserActive = async (u) => {
    setBusyKey(`TOGGLE_USER_${u.id}`);
    try {
      const res = await apiClient.put(`/wms/users/${u.id}`, {
        isActive: !u.isActive,
        locationIds: u.locationIds?.length ? u.locationIds : [u.locationId],
        defaultLocationId: u.locationId,
      });
      showToast.success(res.message);
      loadData();
    } catch (err) {
      showToast.error(err.message || 'Gagal mengubah status user');
    } finally {
      setBusyKey(null);
    }
  };

  const resetScannerForm = () => {
    setEditingScannerId(null);
    const defaultLoc = nonVirtualLocations[0]?.id || '';
    setScannerForm({
      scannerCode: '',
      name: '',
      techType: 'QR_OFFLINE',
      locationId: defaultLoc,
      allowedRoles: ['ROLE_RCV'],
      notes: '',
      isActive: true,
    });
  };

  const handleSaveScanner = async (e) => {
    e.preventDefault();
    setBusyKey('SAVE_SCANNER');
    try {
      if (!scannerForm.scannerCode.trim() || !scannerForm.name.trim()) {
        return showToast.error('Kode Scanner dan Nama Perangkat wajib diisi');
      }
      if (!scannerForm.allowedRoles.length) {
        return showToast.error('Pilih minimal satu Role yang diizinkan');
      }
      if (scannerForm.techType !== 'WEB_BROWSER' && !scannerForm.locationId) {
        return showToast.error('Scanner fisik wajib dikunci ke satu Outlet');
      }
      const payload = {
        scannerCode: scannerForm.scannerCode.trim().toUpperCase(),
        name: scannerForm.name.trim(),
        techType: scannerForm.techType,
        locationId: scannerForm.techType === 'WEB_BROWSER' && !scannerForm.locationId ? null : (scannerForm.locationId || null),
        allowedRoles: scannerForm.allowedRoles,
        notes: scannerForm.notes.trim() || null,
        isActive: scannerForm.isActive,
      };
      if (editingScannerId) {
        const res = await apiClient.put(`/wms/scanners/${editingScannerId}`, payload);
        showToast.success(res.message);
      } else {
        const res = await apiClient.post('/wms/scanners', payload);
        showToast.success(res.message);
      }
      resetScannerForm();
      loadData();
    } catch (err) {
      showToast.error(err.message || 'Gagal menyimpan perangkat scanner');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleScannerActive = async (sc) => {
    setBusyKey(`TOGGLE_SCANNER_${sc.id}`);
    try {
      const res = await apiClient.put(`/wms/scanners/${sc.id}`, { isActive: !sc.isActive });
      showToast.success(res.message);
      loadData();
    } catch (err) {
      showToast.error(err.message || 'Gagal mengubah status scanner');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteScanner = async (sc) => {
    if (!window.confirm(`Hapus perangkat scanner ${sc.scannerCode}?`)) return;
    setBusyKey(`DELETE_SCANNER_${sc.id}`);
    try {
      const res = await apiClient.delete(`/wms/scanners/${sc.id}`);
      showToast.success(res.message);
      loadData();
    } catch (err) {
      showToast.error(err.message || 'Gagal menghapus perangkat scanner');
    } finally {
      setBusyKey(null);
    }
  };

  const toggleRule = (cabId, brand, weight) => {
    setEditingRules((prev) => {
      const cur = [...(prev[cabId] || [])];
      const idx = cur.findIndex((r) => r.brand === brand);
      if (idx === -1) cur.push({ brand, weights: [weight] });
      else {
        const s = new Set(cur[idx].weights || []);
        if (s.has(weight)) s.delete(weight);
        else s.add(weight);
        const w = [...s].sort((a, b) => a - b);
        if (w.length === 0) cur.splice(idx, 1);
        else cur[idx] = { brand, weights: w };
      }
      return { ...prev, [cabId]: cur };
    });
  };

  const isChecked = (cabId, brand, weight) => {
    const found = (editingRules[cabId] || []).find((r) => r.brand === brand);
    return found ? (found.weights || []).includes(weight) : false;
  };

  const activeWeights = (master.denominations || [])
    .filter((d) => d.isActive)
    .map((d) => Number(d.weightGrams))
    .filter((w) => Number.isFinite(w) && w > 0)
    .sort((a, b) => a - b);

  const resetDenomForm = () => {
    setEditingDenomId(null);
    setDenomForm({ weightGrams: '', label: '', isActive: true });
  };

  const handleSaveDenom = async (e) => {
    e.preventDefault();
    try {
      if (!denomForm.weightGrams || Number(denomForm.weightGrams) <= 0) {
        return showToast.error('Berat denominasi harus lebih dari 0 gram');
      }
      if (editingDenomId) {
        const res = await apiClient.put(`/wms/denominations/${editingDenomId}`, denomForm);
        showToast.success(res.message);
      } else {
        const res = await apiClient.post('/wms/denominations', denomForm);
        showToast.success(res.message);
      }
      resetDenomForm();
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menyimpan denominasi');
    }
  };

  const handleToggleDenomActive = async (d) => {
    try {
      const res = await apiClient.put(`/wms/denominations/${d.id}`, { isActive: !d.isActive });
      showToast.success(res.message);
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal mengubah status denominasi');
    }
  };

  const handleDeleteDenom = async (d) => {
    if (!window.confirm(`Hapus denominasi ${Number(d.weightGrams).toLocaleString('id-ID')} gram?`)) return;
    try {
      const res = await apiClient.delete(`/wms/denominations/${d.id}`);
      showToast.success(res.message);
      if (editingDenomId === d.id) resetDenomForm();
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menghapus denominasi');
    }
  };

  const resetZoneForm = () => {
    setEditingZoneCode(null);
    setZoneForm({ code: '', name: '', description: '', color: '#047857', isActive: true });
  };

  const handleSaveZone = async (e) => {
    e.preventDefault();
    try {
      if (editingZoneCode) {
        const res = await apiClient.put(`/wms/zone-types/${editingZoneCode}`, zoneForm);
        showToast.success(res.message);
      } else {
        const res = await apiClient.post('/wms/zone-types', zoneForm);
        showToast.success(res.message);
      }
      resetZoneForm();
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menyimpan tipe zona');
    }
  };

  const handleToggleZoneActive = async (z) => {
    try {
      const res = await apiClient.put(`/wms/zone-types/${z.code}`, { isActive: !z.isActive });
      showToast.success(res.message);
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal mengubah status tipe zona');
    }
  };

  const handleUpdateZoneColor = async (z, color) => {
    if (!/^#[0-9a-fA-F]{6}$/.test(String(color || '').trim())) return;
    if (String(z.color || '').toLowerCase() === color.toLowerCase()) return;
    try {
      const res = await apiClient.put(`/wms/zone-types/${z.code}`, { color });
      showToast.success(res.message);
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal memperbarui warna zona');
    }
  };

  const handleDeleteZone = async (z) => {
    if (!window.confirm(`Hapus tipe zona ${z.code} (${z.name})?`)) return;
    try {
      const res = await apiClient.delete(`/wms/zone-types/${z.code}`);
      showToast.success(res.message);
      if (editingZoneCode === z.code) resetZoneForm();
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menghapus tipe zona');
    }
  };

  const resetProductForm = () => {
    setEditingProductCode(null);
    setProductForm({ code: '', name: '', brandName: '' });
  };

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    try {
      if (editingProductCode) {
        const res = await apiClient.put(`/wms/products/${editingProductCode}`, productForm);
        showToast.success(res.message);
      } else {
        const res = await apiClient.post('/wms/products', productForm);
        showToast.success(res.message);
      }
      resetProductForm();
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menyimpan produk');
    }
  };

  const handleDeleteProduct = async (p) => {
    if (!window.confirm(`Hapus produk ${p.code} (${p.brandName || p.name})?`)) return;
    try {
      const res = await apiClient.delete(`/wms/products/${p.code}`);
      showToast.success(res.message);
      if (editingProductCode === p.code) resetProductForm();
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menghapus produk');
    }
  };

  const activeZoneTypes = (master.zoneTypes || []).filter((z) => z.isActive);
  const productList = master.products || [];
  const locationList = master.locations || [];
  const cabinetLocations = locationList.filter((l) => l.type !== 'VIRTUAL_TRANSIT');

  const resetLocationForm = () => {
    setEditingLocationId(null);
    setEditingLocationWh('');
    setLocationForm({ code: '', warehouseCode: '', name: '', type: 'HUB', address: '' });
  };

  const handleSaveLocation = async (e) => {
    e.preventDefault();
    try {
      if (editingLocationId) {
        const res = await apiClient.put(`/wms/locations/${editingLocationId}`, locationForm);
        showToast.success(res.message);
      } else {
        const res = await apiClient.post('/wms/locations', locationForm);
        showToast.success(res.message);
      }
      resetLocationForm();
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menyimpan data gudang');
    }
  };

  const handleDeleteLocation = async (loc) => {
    if (!window.confirm(`Hapus gudang WH ${loc.warehouseCode} (${loc.name})?`)) return;
    try {
      const res = await apiClient.delete(`/wms/locations/${loc.id}`);
      showToast.success(res.message);
      if (editingLocationId === loc.id) resetLocationForm();
      if (detailLocation?.id === loc.id) setDetailLocation(null);
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menghapus gudang');
    }
  };

  const resetSupplierForm = () => {
    setEditingSupplierId(null);
    setSupplierForm({ code: '', name: '', contact: '', productCodes: [] });
  };

  const handleSaveSupplier = async (e) => {
    e.preventDefault();
    try {
      if (editingSupplierId) {
        const res = await apiClient.put(`/wms/suppliers/${editingSupplierId}`, supplierForm);
        showToast.success(res.message);
      } else {
        const res = await apiClient.post('/wms/suppliers', supplierForm);
        showToast.success(res.message);
      }
      resetSupplierForm();
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menyimpan data produsen');
    }
  };

  const handleDeleteSupplier = async (s) => {
    if (!window.confirm(`Hapus produsen ${s.name} (${s.code})?`)) return;
    try {
      const res = await apiClient.delete(`/wms/suppliers/${s.id}`);
      showToast.success(res.message);
      if (editingSupplierId === s.id) resetSupplierForm();
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menghapus produsen');
    }
  };

  const resetMasterCabForm = () => {
    setEditingMasterCabId(null);
    setMasterCabForm({
      code: '',
      name: '',
      levels: 4,
      binCols: ['A', 'B', 'C', 'D'],
      binRows: [1, 2],
      maxBoxPerLevel: 8,
      sizeCategory: 'SEDANG',
      levelConfigs: buildDefaultLevelConfigs(4, [], 8, 'SEDANG'),
      allowedRules: [],
      description: '',
    });
  };

  const handleSaveMasterCabinet = async (e) => {
    e.preventDefault();
    try {
      if (!masterCabForm.code.trim() || !masterCabForm.name.trim()) {
        return showToast.error('Kode dan nama master lemari wajib diisi');
      }
      if (!masterCabForm.binCols?.length || !masterCabForm.binRows?.length) {
        return showToast.error('Minimal pilih 1 Axis X dan 1 Axis Y');
      }
      const payload = {
        ...masterCabForm,
        code: masterCabForm.code.trim().toUpperCase(),
        name: masterCabForm.name.trim(),
        levels: Number(masterCabForm.levels) || 4,
        maxBoxPerLevel: Number(masterCabForm.maxBoxPerLevel) || 8,
      };
      if (editingMasterCabId) {
        const res = await apiClient.put(`/wms/master-cabinets/${editingMasterCabId}`, payload);
        showToast.success(res.message);
      } else {
        const res = await apiClient.post('/wms/master-cabinets', payload);
        showToast.success(res.message);
      }
      resetMasterCabForm();
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menyimpan master lemari');
    }
  };

  const handleEditMasterCabinet = (mc) => {
    setEditingMasterCabId(mc.id);
    const lvls = Number(mc.levels) || 4;
    const cap = Number(mc.maxBoxPerLevel) || 8;
    const defSize = mc.sizeCategory || 'SEDANG';
    setMasterCabForm({
      code: mc.code || '',
      name: mc.name || '',
      levels: lvls,
      binCols: Array.isArray(mc.binCols) && mc.binCols.length ? mc.binCols : ['A', 'B', 'C', 'D'],
      binRows: Array.isArray(mc.binRows) && mc.binRows.length ? mc.binRows.map(Number) : [1, 2],
      maxBoxPerLevel: cap,
      sizeCategory: defSize,
      levelConfigs: buildDefaultLevelConfigs(lvls, mc.levelConfigs, cap, defSize),
      allowedRules: Array.isArray(mc.allowedRules) ? mc.allowedRules : [],
      description: mc.description || '',
    });
  };

  const handleDeleteMasterCabinet = async (mc) => {
    if (!window.confirm(`Hapus master lemari ${mc.code} (${mc.name})?`)) return;
    try {
      const res = await apiClient.delete(`/wms/master-cabinets/${mc.id}`);
      showToast.success(res.message);
      if (editingMasterCabId === mc.id) resetMasterCabForm();
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menghapus master lemari');
    }
  };

  const toggleMasterBinCol = (col) => {
    setMasterCabForm((prev) => {
      const exists = prev.binCols.includes(col);
      const next = exists ? prev.binCols.filter((c) => c !== col) : [...prev.binCols, col];
      next.sort((a, b) => ALL_AXIS_X.indexOf(a) - ALL_AXIS_X.indexOf(b));
      return { ...prev, binCols: next };
    });
  };

  const toggleMasterBinRow = (row) => {
    setMasterCabForm((prev) => {
      const exists = prev.binRows.includes(row);
      const next = exists ? prev.binRows.filter((r) => r !== row) : [...prev.binRows, row];
      next.sort((a, b) => a - b);
      return { ...prev, binRows: next };
    });
  };

  const toggleMasterRule = (brand, weight) => {
    setMasterCabForm((prev) => {
      const cur = [...(prev.allowedRules || [])];
      const idx = cur.findIndex((r) => r.brand === brand);
      if (idx === -1) cur.push({ brand, weights: [weight] });
      else {
        const s = new Set(cur[idx].weights || []);
        if (s.has(weight)) s.delete(weight);
        else s.add(weight);
        const w = [...s].sort((a, b) => a - b);
        if (w.length === 0) cur.splice(idx, 1);
        else cur[idx] = { brand, weights: w };
      }
      return { ...prev, allowedRules: cur };
    });
  };

  const isMasterRuleChecked = (brand, weight) => {
    const found = (masterCabForm.allowedRules || []).find((r) => r.brand === brand);
    return found ? (found.weights || []).includes(weight) : false;
  };

  const availableMasterCabinets = (master.masterCabinets || []).filter((mc) => !mc.placedCabinetId);

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Settings className="w-6 h-6 text-emerald-700" />
              Master Data
            </h1>
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                setLoading(true);
                loadData();
              }}
              className="px-3.5 py-2 rounded-xl border bg-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              {loading ? 'Memuat...' : 'Muat Ulang'}
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'CABINETS', label: 'Penempatan Lemari' },
              { id: 'MASTER_CABINETS', label: 'Master Lemari' },
              { id: 'WAREHOUSES', label: 'Cabang & Gudang' },
              { id: 'ZONES', label: 'Tipe Zona' },
              { id: 'PRODUCTS', label: 'Produk & Merek' },
              { id: 'DENOMINATIONS', label: 'Denominasi Emas' },
              { id: 'BOXES', label: 'Box Bawaan Lemari' },
              { id: 'SEALS', label: 'Segel QR' },
              { id: 'RFID_TAGS', label: 'Tag RFID' },
              { id: 'SUPPLIERS', label: 'Produsen' },
              { id: 'CUSTOMERS', label: 'Nasabah' },
              { id: 'USERS', label: 'Pengguna & Akses Cabang' },
              { id: 'SCANNERS', label: 'Perangkat Scanner' },
              { id: 'IMPORT', label: 'Migrasi / Import' },
            ].map((t) => (
              <button key={t.id} onClick={() => setTab(t.id)} className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${tab === t.id ? 'bg-emerald-700 text-white' : 'bg-white border'}`}>
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {tab === 'MASTER_CABINETS' && (
          <div className="space-y-4">
            <form onSubmit={handleSaveMasterCabinet} className="bg-white p-4 rounded-2xl border space-y-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-slate-800">
                    {editingMasterCabId ? `Edit Master Lemari (${masterCabForm.code})` : 'Tambah Master Lemari Baru'}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Daftarkan unit fisik lemari beserta jumlah rak, susunan kolom &amp; baris sekat (A–J × 1–10), serta ukuran slot per rak.
                  </div>
                </div>
                {editingMasterCabId && (
                  <button type="button" onClick={resetMasterCabForm} className="px-3 py-1.5 rounded-lg border text-slate-600 hover:bg-slate-50 flex items-center gap-1">
                    <X className="w-3.5 h-3.5" /> Batal Edit
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 md:grid-cols-7 gap-3 items-end">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Kode Unit</label>
                  <input
                    required
                    disabled={Boolean(editingMasterCabId)}
                    value={masterCabForm.code}
                    onChange={(e) => setMasterCabForm({ ...masterCabForm, code: e.target.value.toUpperCase() })}
                    placeholder="LEMARI-11"
                    className="w-full px-3 py-2 rounded-xl border font-mono disabled:bg-slate-100"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block font-medium text-slate-600 mb-1">Nama Lemari</label>
                  <input
                    required
                    value={masterCabForm.name}
                    onChange={(e) => setMasterCabForm({ ...masterCabForm, name: e.target.value })}
                    placeholder="Lemari Fisik 11"
                    className="w-full px-3 py-2 rounded-xl border"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Kategori Ukuran</label>
                  <AppSelect
                    value={masterCabForm.sizeCategory || 'SEDANG'}
                    onValueChange={(val) =>
                      setMasterCabForm((prev) => ({
                        ...prev,
                        sizeCategory: val,
                        levelConfigs: (prev.levelConfigs || []).map((lc) =>
                          lc.sizeCategory === prev.sizeCategory ? { ...lc, sizeCategory: val } : lc
                        ),
                      }))
                    }
                    options={SIZE_CATEGORY_OPTIONS}
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Lantai / Rak (1–10)</label>
                  <NumericInput
                    min={1}
                    max={10}
                    value={masterCabForm.levels}
                    onValueChange={(val) => {
                      const lvls = Math.max(1, Math.min(10, Number(val) || 1));
                      setMasterCabForm((prev) => ({
                        ...prev,
                        levels: lvls,
                        levelConfigs: buildDefaultLevelConfigs(lvls, prev.levelConfigs, prev.maxBoxPerLevel, prev.sizeCategory),
                      }));
                    }}
                    placeholder="4"
                    className="w-full px-3 py-2 rounded-xl border font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Kolom Sekat (1–10)</label>
                  <NumericInput
                    min={1}
                    max={10}
                    value={(masterCabForm.binCols || []).length || 4}
                    onValueChange={(val) => {
                      const colCount = Math.max(1, Math.min(10, Number(val) || 1));
                      const nextCols = ALL_AXIS_X.slice(0, colCount);
                      setMasterCabForm((prev) => {
                        const rowCount = (prev.binRows || []).length || 2;
                        const cap = colCount * rowCount;
                        return {
                          ...prev,
                          binCols: nextCols,
                          maxBoxPerLevel: cap,
                          levelConfigs: (prev.levelConfigs || []).map((lc) => ({ ...lc, capacity: cap })),
                        };
                      });
                    }}
                    placeholder="4"
                    className="w-full px-3 py-2 rounded-xl border font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Baris Sekat (1–9)</label>
                  <NumericInput
                    min={1}
                    max={9}
                    value={(masterCabForm.binRows || []).length || 2}
                    onValueChange={(val) => {
                      const rowCount = Math.max(1, Math.min(9, Number(val) || 1));
                      const nextRows = Array.from({ length: rowCount }, (_, i) => i + 1);
                      setMasterCabForm((prev) => {
                        const colCount = (prev.binCols || []).length || 4;
                        const cap = colCount * rowCount;
                        return {
                          ...prev,
                          binRows: nextRows,
                          maxBoxPerLevel: cap,
                          levelConfigs: (prev.levelConfigs || []).map((lc) => ({ ...lc, capacity: cap })),
                        };
                      });
                    }}
                    placeholder="2"
                    className="w-full px-3 py-2 rounded-xl border font-mono"
                  />
                </div>
              </div>

              <div className="px-3 py-2 rounded-xl bg-emerald-50/60 border border-emerald-200 text-[11px] text-emerald-900 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Susunan otomatis per lantai:{' '}
                  <b className="font-mono">
                    {(masterCabForm.binCols || [])[0] || 'A'}–{(masterCabForm.binCols || [])[(masterCabForm.binCols || []).length - 1] || 'D'}
                  </b>{' '}
                  ({(masterCabForm.binCols || []).length} kesamping) ×{' '}
                  <b className="font-mono">1–{(masterCabForm.binRows || []).length || 2}</b>{' '}
                  ({(masterCabForm.binRows || []).length || 2} kedalam)
                </span>
                <span className="font-mono font-bold">
                  {(masterCabForm.binCols || []).length * ((masterCabForm.binRows || []).length || 2)} box / rak • Total{' '}
                  {(masterCabForm.levels || 4) * (masterCabForm.binCols || []).length * ((masterCabForm.binRows || []).length || 2)} box bawaan
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border space-y-2">
                <div className="font-semibold text-slate-700">Ukuran Sekat &amp; Kapasitas per Rak</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {(masterCabForm.levelConfigs || []).map((lc) => (
                    <div key={lc.level} className="p-2.5 rounded-xl bg-white border space-y-1.5">
                      <div className="font-bold text-slate-800">Rak {lc.level}</div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">Kategori Ukuran</label>
                        <AppSelect
                          value={lc.sizeCategory || masterCabForm.sizeCategory || 'SEDANG'}
                          onValueChange={(val) =>
                            setMasterCabForm((prev) => ({
                              ...prev,
                              levelConfigs: prev.levelConfigs.map((item) => (item.level === lc.level ? { ...item, sizeCategory: val } : item)),
                            }))
                          }
                          options={SIZE_CATEGORY_OPTIONS}
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">Ukuran Sekat</label>
                        <AppSelect
                          value={lc.widthType}
                          onValueChange={(val) =>
                            setMasterCabForm((prev) => ({
                              ...prev,
                              levelConfigs: prev.levelConfigs.map((item) => (item.level === lc.level ? { ...item, widthType: val } : item)),
                            }))
                          }
                          options={[
                            { value: 'SINGLE', label: 'Standar (1x Lebar)' },
                            { value: 'DOUBLE', label: 'Lebar Ganda (2x Lebar)' },
                          ]}
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">Kapasitas Maks. Box</label>
                        <NumericInput
                          value={lc.capacity}
                          onValueChange={(val) =>
                            setMasterCabForm((prev) => ({
                              ...prev,
                              levelConfigs: prev.levelConfigs.map((item) => (item.level === lc.level ? { ...item, capacity: Number(val) || 1 } : item)),
                            }))
                          }
                          className="w-full px-2 py-1.5 rounded-lg border font-mono text-xs"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-slate-700">
                    Aturan Merek Emas (Opsional — 1 Merek atau Multi-Merek)
                  </div>
                  <span className="text-[10px] text-slate-500">
                    Gramasi otomatis mengikuti Kategori Ukuran tiap Rak; kosongkan centang jika semua merek diizinkan
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {productList.length > 0 ? productList.map((p) => {
                    const checked = (masterCabForm.allowedRules || []).some((r) => r.brand === p.code);
                    return (
                      <label
                        key={p.code}
                        className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border cursor-pointer transition ${
                          checked
                            ? 'bg-emerald-50 border-emerald-500 text-emerald-900 font-semibold'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            setMasterCabForm((prev) => {
                              const cur = [...(prev.allowedRules || [])];
                              const exists = cur.some((r) => r.brand === p.code);
                              const next = exists
                                ? cur.filter((r) => r.brand !== p.code)
                                : [...cur, { brand: p.code, weights: [] }];
                              return { ...prev, allowedRules: next };
                            });
                          }}
                        />
                        <span>Merk {p.code}</span>
                        <span className="text-[11px] font-normal text-slate-500">({p.brandName || p.name})</span>
                      </label>
                    );
                  }) : (
                    <div className="text-slate-400 italic p-2">Belum ada master produk</div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  value={masterCabForm.description}
                  onChange={(e) => setMasterCabForm({ ...masterCabForm, description: e.target.value })}
                  placeholder="Catatan spesifikasi fisik lemari (opsional)"
                  className="flex-1 min-w-55 px-3 py-2 rounded-xl border"
                />
                <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-700 text-white font-semibold flex items-center gap-1.5">
                  <Save className="w-3.5 h-3.5" /> {editingMasterCabId ? 'Simpan Perubahan' : 'Simpan Master Lemari'}
                </button>
              </div>
            </form>

            <div className="bg-white rounded-2xl border overflow-x-auto text-xs">
              <table className="w-full text-left">
                <thead className="bg-slate-50 border-b text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="p-3">Kode</th>
                    <th className="p-3">Nama Lemari</th>
                    <th className="p-3">Jumlah Rak</th>
                    <th className="p-3">Susunan Sekat (Kolom × Baris)</th>
                    <th className="p-3">Pengaturan per Rak</th>
                    <th className="p-3">Status Penempatan</th>
                    <th className="p-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {(master.masterCabinets || []).map((mc) => {
                    const cols = Array.isArray(mc.binCols) ? mc.binCols : [];
                    const rows = Array.isArray(mc.binRows) ? mc.binRows : [];
                    const configs = Array.isArray(mc.levelConfigs) ? mc.levelConfigs : [];
                    return (
                      <tr key={mc.id} className="hover:bg-slate-50/70">
                        <td className="p-3 font-mono font-bold text-emerald-800">{mc.code}</td>
                        <td className="p-3">
                          <div className="font-semibold text-slate-800">{mc.name}</div>
                          {mc.description && <div className="text-[11px] text-slate-500">{mc.description}</div>}
                          <div className="text-[10px] text-emerald-700 font-mono mt-0.5">
                            {Array.isArray(mc.allowedRules) && mc.allowedRules.length > 0
                              ? mc.allowedRules.map((r) => (r.weights?.length ? `Merk ${r.brand} (${r.weights.join(',')}g)` : `Merk ${r.brand}`)).join(' • ')
                              : 'Semua merek diizinkan'}
                          </div>
                        </td>
                        <td className="p-3 font-mono">{mc.levels} rak (maks {mc.maxBoxPerLevel} box/rak)</td>
                        <td className="p-3 font-mono">
                          {cols[0] || '-'}-{cols[cols.length - 1] || '-'} × {rows[0] || '-'}-{rows[rows.length - 1] || '-'} ({cols.length * rows.length} sekat/rak)
                        </td>
                        <td className="p-3">
                          <div className="flex flex-wrap gap-1">
                            {configs.map((c) => (
                              <span key={c.level} className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${c.widthType === 'DOUBLE' ? 'bg-indigo-100 text-indigo-800' : 'bg-slate-100 text-slate-700'}`}>
                                Rak {c.level}: {c.sizeCategory || mc.sizeCategory || 'SEDANG'} • {c.widthType === 'DOUBLE' ? '2x' : '1x'} ({c.capacity})
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="p-3">
                          {mc.placedCabinetCode ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-mono font-semibold text-[11px]">
                              Terpasang di: {mc.placedCabinetCode}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-semibold text-[11px]">
                              Belum Ditempatkan
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-right">
                          <div className="inline-flex gap-1.5">
                            <button type="button" onClick={() => handleEditMasterCabinet(mc)} className="px-2.5 py-1 rounded-lg border text-slate-700 hover:bg-slate-100 flex items-center gap-1">
                              <Pencil className="w-3 h-3" /> Edit
                            </button>
                            {!mc.placedCabinetId && (
                              <button type="button" onClick={() => handleDeleteMasterCabinet(mc)} className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 flex items-center gap-1">
                                <Trash2 className="w-3 h-3" /> Hapus
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'CABINETS' && (
          <div className="space-y-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!cabForm.masterCabinetId) {
                  return showToast.error('Pilih unit Master Lemari yang akan ditempatkan');
                }
                try {
                  const res = await apiClient.post('/wms/cabinets', cabForm);
                  showToast.success(res.message);
                  setCabForm((prev) => ({ ...prev, masterCabinetId: '', name: '' }));
                  loadData();
                } catch (err) {
                  showToast.error(err.response?.data?.message || 'Gagal menempatkan lemari');
                }
              }}
              className="bg-white p-4 rounded-2xl border space-y-3 text-xs"
            >
              <div>
                <div className="font-bold text-slate-800">Tempatkan Unit Lemari ke Cabang &amp; Zona</div>
                <div className="text-[11px] text-slate-500">
                  Pilih unit lemari dari Master Lemari lalu tentukan cabang, zona penyimpanan, nomor urut, serta aturan isi pada kartu di bawah.
                </div>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-7 gap-2 items-end">
                <div className="col-span-2">
                  <label className="block font-medium text-slate-600 mb-1">Unit Lemari (dari Master)</label>
                  <AppSelect
                    value={cabForm.masterCabinetId}
                    onValueChange={(val) => {
                      const picked = availableMasterCabinets.find((mc) => mc.id === val);
                      setCabForm({
                        ...cabForm,
                        masterCabinetId: val,
                        name: cabForm.name || picked?.name || '',
                      });
                    }}
                    options={availableMasterCabinets.map((mc) => ({
                      value: mc.id,
                      label: `${mc.code} — ${mc.name} (${mc.levels} Rak, Kolom ${(mc.binCols || []).join('')})`,
                    }))}
                    placeholder={availableMasterCabinets.length ? '-- Pilih Unit Belum Ditempatkan --' : 'Semua unit lemari sudah ditempatkan'}
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Cabang / Gudang</label>
                  <AppSelect
                    value={cabForm.warehouseCode}
                    onValueChange={(val) => setCabForm({ ...cabForm, warehouseCode: val })}
                    options={cabinetLocations.map((l) => ({ value: l.warehouseCode, label: `WH ${l.warehouseCode} — ${l.name}` }))}
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Zona Penyimpanan</label>
                  <AppSelect
                    value={cabForm.zoneType}
                    onValueChange={(val) => setCabForm({ ...cabForm, zoneType: val })}
                    options={activeZoneTypes.map((z) => ({ value: z.code, label: `${z.code} — ${z.name}` }))}
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Sub-Zona / Lorong (1–9)</label>
                  <input value={cabForm.subZone} onChange={(e) => setCabForm({ ...cabForm, subZone: e.target.value })} placeholder="1" className="w-full px-2 py-2 rounded-xl border font-mono" />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">No. Urut Lemari (2 digit)</label>
                  <input value={cabForm.cabinetNumber} onChange={(e) => setCabForm({ ...cabForm, cabinetNumber: e.target.value })} placeholder="01" className="w-full px-2 py-2 rounded-xl border font-mono" />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Nama Tampilan Lemari</label>
                  <input value={cabForm.name} onChange={(e) => setCabForm({ ...cabForm, name: e.target.value })} placeholder="Lemari Vault 01" className="w-full px-2 py-2 rounded-xl border" />
                </div>
                <button type="submit" disabled={!availableMasterCabinets.length} className="col-span-2 md:col-span-7 lg:col-span-1 px-3 py-2 rounded-xl bg-emerald-700 text-white font-semibold flex items-center justify-center gap-1 disabled:opacity-50"><Plus className="w-3.5 h-3.5" /> Tempatkan</button>
              </div>
            </form>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs items-start">
              {(master.cabinets || []).map((cab) => {
                const zoneMeta = (master.zoneTypes || []).find((z) => z.code === cab.zoneType);
                const style = getZoneCardStyle(cab.zoneType, zoneMeta?.color);
                const isExpanded = Boolean(expandedCabinets[cab.id]);
                const rules = editingRules[cab.id] || [];
                const activeSummary =
                  rules.length > 0
                    ? rules.map((r) => `Merk ${r.brand} (${(r.weights || []).length} pecahan)`).join(', ')
                    : 'Semua merek & pecahan diizinkan';

                return (
                  <div key={cab.id} style={style.cardStyle} className={`p-4 rounded-2xl border space-y-2.5 ${style.card}`}>
                    <div className="flex justify-between items-start gap-2 border-b border-slate-200/80 pb-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span style={style.titleStyle} className={`font-bold text-sm ${style.title}`}>
                            {cab.name}
                          </span>
                          <span style={style.badgeStyle} className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${style.badge}`}>
                            Zona {cab.zoneType}{zoneMeta ? ` • ${zoneMeta.name}` : ''}
                          </span>
                        </div>
                        <div className="text-slate-600 font-mono mt-0.5">{cab.code} ({cab.locationCode10}) • QR: {cab.qrCode}</div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          title="Lepas / Hapus Penempatan Lemari"
                          onClick={async () => {
                            if (!window.confirm(`Hapus penempatan lemari ${cab.code} (${cab.name})? Unit Master Lemari akan tersedia kembali untuk dipindahkan ke cabang/zona lain.`)) return;
                            try {
                              const res = await apiClient.delete(`/wms/cabinets/${cab.id}`);
                              showToast.success(res.message);
                              loadData();
                            } catch (err) {
                              showToast.error(err.response?.data?.message || 'Gagal menghapus penempatan lemari');
                            }
                          }}
                          className="px-2.5 py-1.5 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 font-semibold inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3 h-3" /> Hapus
                        </button>
                      </div>
                    </div>

                    <div className="px-3 py-2 rounded-xl bg-white/80 border border-slate-200 text-[11px] text-slate-700 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-slate-900">Aturan Merek (dari Master): </span>
                        <span>
                          {rules.length > 0
                            ? rules.map((r) => (r.weights?.length ? `Merk ${r.brand} (${r.weights.map((w) => `${w}g`).join(', ')})` : `Merk ${r.brand}`)).join(' • ')
                            : 'Semua merek diizinkan'}
                        </span>
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${SIZE_CATEGORY_BADGE[cab.sizeCategory] || 'bg-slate-100 text-slate-700'}`}>
                        {cab.sizeCategory || 'SEDANG'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'WAREHOUSES' && (
          <div className="space-y-6 text-xs">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
              <form onSubmit={handleSaveLocation} className="bg-white p-5 rounded-2xl border space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold">{editingLocationId ? 'Edit Gudang (WH)' : 'Tambah Gudang Baru'}</h2>
                  {editingLocationId && (
                    <button type="button" onClick={resetLocationForm} className="text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 text-[11px]">
                      <X className="w-3.5 h-3.5" /> Batal
                    </button>
                  )}
                </div>
                {editingLocationWh === '10' && (
                  <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px]">
                    Gudang Vault Utama (WH 10) adalah master default wajib. Anda dapat memperbarui nama lokasi dan alamatnya.
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Kode WH</label>
                    <input
                      required
                      disabled={editingLocationWh === '10'}
                      value={locationForm.warehouseCode}
                      onChange={(e) => setLocationForm({ ...locationForm, warehouseCode: e.target.value })}
                      placeholder="Contoh: 20"
                      className="w-full px-3 py-2 rounded-xl border font-mono disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Tipe Gudang</label>
                    <AppSelect
                      isDisabled={editingLocationWh === '10'}
                      isSearchable={false}
                      value={locationForm.type}
                      onValueChange={(val) => setLocationForm({ ...locationForm, type: val })}
                      options={[
                        { value: 'VAULT', label: 'VAULT' },
                        { value: 'HUB', label: 'HUB' },
                        { value: 'VIRTUAL_TRANSIT', label: 'VIRTUAL_TRANSIT' },
                      ]}
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Kode Lokasi / Cabang</label>
                  <input
                    required
                    disabled={editingLocationWh === '10'}
                    value={locationForm.code}
                    onChange={(e) => setLocationForm({ ...locationForm, code: e.target.value.toUpperCase() })}
                    placeholder="Contoh: JKT-HUB"
                    className="w-full px-3 py-2 rounded-xl border font-mono disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Nama Lokasi</label>
                  <input
                    required
                    value={locationForm.name}
                    onChange={(e) => setLocationForm({ ...locationForm, name: e.target.value })}
                    placeholder="Contoh: Warehouse 20 — Hub Jakarta"
                    className="w-full px-3 py-2 rounded-xl border"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Alamat Lengkap</label>
                  <textarea
                    rows={3}
                    value={locationForm.address}
                    onChange={(e) => setLocationForm({ ...locationForm, address: e.target.value })}
                    placeholder="Alamat lengkap lokasi gudang"
                    className="w-full px-3 py-2 rounded-xl border"
                  />
                </div>
                <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold inline-flex items-center justify-center gap-1.5">
                  <Save className="w-3.5 h-3.5" />
                  {editingLocationId ? 'Simpan Perubahan' : 'Tambah Gudang'}
                </button>
              </form>

              <div className="lg:col-span-2 space-y-4">
                <div className="bg-white rounded-2xl border overflow-hidden">
                  <table className="w-full text-left">
                    <thead className="bg-slate-50 text-slate-500 uppercase text-[11px]">
                      <tr>
                        <th className="px-4 py-3">Kode WH</th>
                        <th className="px-4 py-3">Nama Lokasi</th>
                        <th className="px-4 py-3">Tipe</th>
                        <th className="px-4 py-3">Alamat</th>
                        <th className="px-4 py-3 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {locationList.map((loc) => {
                        const isDefault = loc.warehouseCode === '10';
                        return (
                          <tr key={loc.id} className={detailLocation?.id === loc.id ? 'bg-emerald-50/50' : ''}>
                            <td className="px-4 py-3 font-mono font-bold text-emerald-700">
                              WH {loc.warehouseCode}
                              <div className="text-[10px] font-normal text-slate-500">{loc.code}</div>
                            </td>
                            <td className="px-4 py-3 font-semibold text-slate-800">
                              {loc.name}
                              {isDefault && (
                                <span className="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">Default</span>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <span className="px-2 py-0.5 rounded bg-slate-100 font-bold text-[10px]">{loc.type}</span>
                            </td>
                            <td className="px-4 py-3 text-slate-600 max-w-50 truncate">{loc.address || '-'}</td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setDetailLocation(loc)}
                                  className="px-2.5 py-1 rounded-lg border text-emerald-700 border-emerald-200 hover:bg-emerald-50 inline-flex items-center gap-1"
                                >
                                  <Eye className="w-3 h-3" /> Detail
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingLocationId(loc.id);
                                    setEditingLocationWh(loc.warehouseCode);
                                    setLocationForm({
                                      code: loc.code,
                                      warehouseCode: loc.warehouseCode,
                                      name: loc.name,
                                      type: loc.type,
                                      address: loc.address || '',
                                    });
                                  }}
                                  className="px-2.5 py-1 rounded-lg border text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
                                >
                                  <Pencil className="w-3 h-3" /> Edit
                                </button>
                                {!isDefault && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteLocation(loc)}
                                    className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 inline-flex items-center gap-1"
                                  >
                                    <Trash2 className="w-3 h-3" /> Hapus
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {detailLocation && (
                  <div className="bg-white p-5 rounded-2xl border space-y-3">
                    <div className="flex items-center justify-between border-b pb-2.5">
                      <div className="flex items-center gap-2">
                        <MapPin className="w-4 h-4 text-emerald-700" />
                        <h3 className="text-sm font-bold text-slate-900">Detail Gudang WH {detailLocation.warehouseCode}</h3>
                      </div>
                      <button type="button" onClick={() => setDetailLocation(null)} className="text-slate-400 hover:text-slate-700">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="p-3 rounded-xl bg-slate-50 border">
                        <div className="text-[10px] text-slate-500">Kode Lokasi &amp; WH</div>
                        <div className="font-mono font-bold text-emerald-700 mt-0.5">{detailLocation.code} (WH {detailLocation.warehouseCode})</div>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 border">
                        <div className="text-[10px] text-slate-500">Nama Lokasi</div>
                        <div className="font-semibold text-slate-900 mt-0.5">{detailLocation.name}</div>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 border">
                        <div className="text-[10px] text-slate-500">Tipe Gudang</div>
                        <div className="font-semibold text-slate-900 mt-0.5">{detailLocation.type}</div>
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50 border">
                      <div className="text-[10px] text-slate-500">Alamat Lokasi</div>
                      <div className="text-slate-800 mt-0.5">{detailLocation.address || 'Belum ada alamat tercatat.'}</div>
                    </div>
                    <div className="grid grid-cols-3 gap-3 text-center">
                      <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                        <div className="text-[10px] text-emerald-700">Jumlah Lemari</div>
                        <div className="font-mono font-bold text-sm text-emerald-900">{detailLocation._count?.cabinets ?? 0}</div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-200">
                        <div className="text-[10px] text-sky-700">Jumlah Pengguna</div>
                        <div className="font-mono font-bold text-sm text-sky-900">{detailLocation._count?.users ?? 0}</div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200">
                        <div className="text-[10px] text-indigo-700">Pool Tag RFID</div>
                        <div className="font-mono font-bold text-sm text-indigo-900">{detailLocation._count?.rfidTags ?? 0}</div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {tab === 'ZONES' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 text-xs">
            <form onSubmit={handleSaveZone} className="bg-white p-5 rounded-2xl border space-y-3 h-fit">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold">{editingZoneCode ? 'Edit Tipe Zona' : 'Tambah Tipe Zona'}</h2>
                {editingZoneCode && (
                  <button type="button" onClick={resetZoneForm} className="text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 text-[11px]">
                    <X className="w-3.5 h-3.5" /> Batal
                  </button>
                )}
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Kode Zona</label>
                <input
                  required
                  disabled={Boolean(editingZoneCode)}
                  maxLength={5}
                  value={zoneForm.code}
                  onChange={(e) => setZoneForm({ ...zoneForm, code: e.target.value.toUpperCase() })}
                  placeholder="Contoh: V, Q, H, S"
                  className="w-full px-3 py-2 rounded-xl border font-mono disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Nama Tipe Zona</label>
                <input
                  required
                  value={zoneForm.name}
                  onChange={(e) => setZoneForm({ ...zoneForm, name: e.target.value })}
                  placeholder="Contoh: Vault Utama"
                  className="w-full px-3 py-2 rounded-xl border"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Keterangan (Opsional)</label>
                <input
                  value={zoneForm.description}
                  onChange={(e) => setZoneForm({ ...zoneForm, description: e.target.value })}
                  placeholder="Deskripsi fungsi zona"
                  className="w-full px-3 py-2 rounded-xl border"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Warna Identitas Zona</label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="color"
                    value={zoneForm.color || '#047857'}
                    onChange={(e) => setZoneForm({ ...zoneForm, color: e.target.value })}
                    className="w-10 h-9 p-0.5 rounded-xl border bg-white cursor-pointer"
                  />
                  <span className="font-mono text-[11px] px-2 py-1 rounded-lg bg-slate-100 text-slate-700">
                    {(zoneForm.color || '#047857').toUpperCase()}
                  </span>
                  <div className="flex items-center gap-1">
                    {ZONE_COLOR_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setZoneForm({ ...zoneForm, color: preset })}
                        title={preset}
                        style={{ backgroundColor: preset }}
                        className={`w-5 h-5 rounded-full border-2 ${
                          (zoneForm.color || '').toLowerCase() === preset ? 'border-slate-900 scale-110' : 'border-white'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>
              <label className="flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={zoneForm.isActive}
                  onChange={(e) => setZoneForm({ ...zoneForm, isActive: e.target.checked })}
                />
                Aktif (Tampilkan di pilihan lemari)
              </label>
              <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold inline-flex items-center justify-center gap-1.5">
                <Save className="w-3.5 h-3.5" />
                {editingZoneCode ? 'Simpan Perubahan' : 'Tambah Tipe Zona'}
              </button>
            </form>

            <div className="lg:col-span-2 bg-white rounded-2xl border overflow-hidden">
              <table className="w-full text-left">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[11px]">
                  <tr>
                    <th className="px-4 py-3">Kode</th>
                    <th className="px-4 py-3">Nama Zona</th>
                    <th className="px-4 py-3">Keterangan</th>
                    <th className="px-4 py-3">Warna</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(master.zoneTypes || []).map((z) => {
                    const zoneColor = z.color || '#047857';
                    return (
                    <tr key={z.code}>
                      <td className="px-4 py-3 font-mono font-bold" style={{ color: zoneColor }}>{z.code}</td>
                      <td className="px-4 py-3 font-semibold text-slate-800">{z.name}</td>
                      <td className="px-4 py-3 text-slate-600">{z.description || '-'}</td>
                      <td className="px-4 py-3">
                        <div className="inline-flex items-center gap-2">
                          <input
                            type="color"
                            defaultValue={zoneColor}
                            key={`${z.code}-${zoneColor}`}
                            onBlur={(e) => handleUpdateZoneColor(z, e.target.value)}
                            title="Klik untuk ubah warna zona"
                            className="w-7 h-7 p-0.5 rounded-lg border bg-white cursor-pointer"
                          />
                          <span
                            className="px-2 py-0.5 rounded-full font-mono text-[10px] font-bold"
                            style={{ backgroundColor: `${zoneColor}22`, color: zoneColor }}
                          >
                            {zoneColor.toUpperCase()}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => handleToggleZoneActive(z)}
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${z.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}
                        >
                          {z.isActive ? 'AKTIF' : 'NONAKTIF'}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingZoneCode(z.code);
                              setZoneForm({ code: z.code, name: z.name, description: z.description || '', color: zoneColor, isActive: Boolean(z.isActive) });
                            }}
                            className="px-2.5 py-1 rounded-lg border text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
                          >
                            <Pencil className="w-3 h-3" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteZone(z)}
                            className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3 h-3" /> Hapus
                          </button>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                  {(master.zoneTypes || []).length === 0 && (
                    <tr><td colSpan={6} className="px-4 py-6 text-center text-slate-400">Belum ada tipe zona.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'PRODUCTS' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 text-xs">
            <form onSubmit={handleSaveProduct} className="bg-white p-5 rounded-2xl border space-y-3 h-fit">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold">{editingProductCode ? 'Edit Produk & Merek' : 'Tambah Produk Baru'}</h2>
                {editingProductCode && (
                  <button type="button" onClick={resetProductForm} className="text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 text-[11px]">
                    <X className="w-3.5 h-3.5" /> Batal
                  </button>
                )}
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Kode Produk</label>
                <input
                  required
                  disabled={Boolean(editingProductCode)}
                  maxLength={5}
                  value={productForm.code}
                  onChange={(e) => setProductForm({ ...productForm, code: e.target.value.toUpperCase() })}
                  placeholder="Contoh: A, B, C, D"
                  className="w-full px-3 py-2 rounded-xl border font-mono disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Nama Produk</label>
                <input
                  required
                  value={productForm.name}
                  onChange={(e) => setProductForm({ ...productForm, name: e.target.value })}
                  placeholder="Contoh: Merk A - Logam Mulia ANTAM"
                  className="w-full px-3 py-2 rounded-xl border"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Nama Merek</label>
                <input
                  required
                  value={productForm.brandName}
                  onChange={(e) => setProductForm({ ...productForm, brandName: e.target.value })}
                  placeholder="Contoh: Merk A (ANTAM)"
                  className="w-full px-3 py-2 rounded-xl border"
                />
              </div>
              <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold inline-flex items-center justify-center gap-1.5">
                <Save className="w-3.5 h-3.5" />
                {editingProductCode ? 'Simpan Perubahan' : 'Tambah Produk'}
              </button>
            </form>

            <div className="lg:col-span-2 bg-white rounded-2xl border overflow-hidden">
              <table className="w-full text-left">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[11px]">
                  <tr>
                    <th className="px-4 py-3">Kode</th>
                    <th className="px-4 py-3">Nama Produk</th>
                    <th className="px-4 py-3">Merek</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {productList.map((p) => (
                    <tr key={p.code}>
                      <td className="px-4 py-3 font-mono font-bold text-emerald-700">{p.code}</td>
                      <td className="px-4 py-3 text-slate-800">{p.name}</td>
                      <td className="px-4 py-3 font-semibold text-slate-700">{p.brandName}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingProductCode(p.code);
                              setProductForm({ code: p.code, name: p.name, brandName: p.brandName });
                            }}
                            className="px-2.5 py-1 rounded-lg border text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
                          >
                            <Pencil className="w-3 h-3" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteProduct(p)}
                            className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3 h-3" /> Hapus
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {productList.length === 0 && (
                    <tr><td colSpan={4} className="px-4 py-6 text-center text-slate-400">Belum ada data produk.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'BOXES' && (() => {
          const allBoxes = master.boxes || [];
          const filteredBoxes = boxSizeFilter
            ? allBoxes.filter((b) => String(b.sizeCategory || 'SEDANG').toUpperCase() === boxSizeFilter)
            : allBoxes;
          return (
          <div className="space-y-4 text-xs">
            <div className="bg-white p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Daftar Box Bawaan Lemari (Otomatis dari Lantai × Sekat)</h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Box otomatis terbentuk saat Master Lemari ditempatkan ke Gudang &amp; Zona. Kategori ukuran: <b>KECIL</b> (0,5–10g), <b>SEDANG</b> (25–100g), <b>BESAR</b> (250–1.000g).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-1 rounded-full bg-slate-100 font-semibold">Total: {allBoxes.length}</span>
                <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-semibold">
                  Kosong: {allBoxes.filter((b) => b.status === 'EMPTY').length}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 font-semibold">
                  Terisi: {allBoxes.filter((b) => b.status !== 'EMPTY').length}
                </span>
                <div className="min-w-44">
                  <AppSelect
                    isClearable
                    value={boxSizeFilter}
                    onValueChange={(val) => setBoxSizeFilter(val || '')}
                    options={SIZE_CATEGORY_OPTIONS}
                    placeholder="Semua Kategori..."
                  />
                </div>
              </div>
            </div>

            <div className="bg-white rounded-2xl border overflow-hidden">
              <div className="max-h-135 overflow-y-auto">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 text-slate-500 uppercase text-[11px] sticky top-0">
                    <tr>
                      <th className="px-4 py-3">Kode Box</th>
                      <th className="px-4 py-3">Kategori Ukuran</th>
                      <th className="px-4 py-3">Lokasi Lemari &amp; Sekat</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Segel &amp; Isi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredBoxes.map((b) => (
                      <tr key={b.id}>
                        <td className="px-4 py-2.5 font-mono font-bold text-emerald-700">{b.boxCode}</td>
                        <td className="px-4 py-2.5">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${SIZE_CATEGORY_BADGE[b.sizeCategory] || 'bg-slate-100 text-slate-700'}`}>
                            {b.sizeCategory || 'SEDANG'}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px]">
                          {b.homeCabinetCode || b.cabinet?.code || '-'}
                          {b.level || b.binCode ? ` • Rak ${b.level || '-'} (${b.binCode || '-'})` : ''}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${b.status === 'EMPTY' ? 'bg-slate-100 text-slate-700' : 'bg-emerald-100 text-emerald-800'}`}>
                            {b.status}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px]">
                          {b.seals?.[0]?.sealCode ? `${b.seals[0].sealCode} • ` : ''}
                          {b._count?.items || 0} pcs
                        </td>
                      </tr>
                    ))}
                    {filteredBoxes.length === 0 && (
                      <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-400">Belum ada box bawaan lemari.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          );
        })()}

        {tab === 'SEALS' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 text-xs">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const res = await apiClient.post('/wms/seals/generate', sealGenForm);
                  showToast.success(res.message);
                  loadData();
                } catch (err) {
                  showToast.error(err.response?.data?.message || 'Gagal membuat segel QR');
                }
              }}
              className="bg-white p-5 rounded-2xl border space-y-3 h-fit"
            >
              <h2 className="text-sm font-bold">Buat Segel QR Baru</h2>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Jumlah Segel Tambahan</label>
                <NumericInput min={1} max={500} required value={sealGenForm.count} onValueChange={(val) => setSealGenForm({ ...sealGenForm, count: val })} className="w-full px-3 py-2 rounded-xl border" />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Awalan Kode Segel</label>
                <input required value={sealGenForm.prefix} onChange={(e) => setSealGenForm({ ...sealGenForm, prefix: e.target.value.toUpperCase() })} placeholder="SEAL-" className="w-full px-3 py-2 rounded-xl border font-mono" />
              </div>
              <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold inline-flex items-center justify-center gap-1.5">
                <Plus className="w-3.5 h-3.5" /> Buat Segel QR
              </button>
              <div className="p-3 rounded-xl bg-slate-50 border space-y-1 text-[11px]">
                <div>Total Segel: <b>{(master.seals || []).length}</b></div>
                <div>Tersedia: <b className="text-emerald-700">{(master.seals || []).filter((s) => s.status === 'UNUSED').length}</b></div>
                <div>Terpasang / Hold: <b className="text-amber-700">{(master.seals || []).filter((s) => ['ACTIVE', 'HOLD_ACTIVE'].includes(s.status)).length}</b></div>
                <div>Batal / Rusak: <b className="text-rose-700">{(master.seals || []).filter((s) => s.status === 'VOID').length}</b></div>
              </div>
            </form>

            <div className="lg:col-span-2 bg-white rounded-2xl border overflow-hidden">
              <div className="max-h-130 overflow-y-auto">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 text-slate-500 uppercase text-[11px] sticky top-0">
                    <tr>
                      <th className="px-4 py-3">Kode Segel</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">No. WO</th>
                      <th className="px-4 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(master.seals || []).map((s) => (
                      <tr key={s.id}>
                        <td className="px-4 py-2.5 font-mono font-bold text-emerald-700">{s.sealCode}</td>
                        <td className="px-4 py-2.5">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${s.status === 'UNUSED'
                            ? 'bg-slate-100 text-slate-700'
                            : s.status === 'VOID'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-emerald-100 text-emerald-800'
                            }`}>
                            {s.status}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px]">{s.woNumber || '-'}</td>
                        <td className="px-4 py-2.5 text-right">
                          {s.status === 'UNUSED' && (
                            <button
                              type="button"
                              onClick={async () => {
                                if (!window.confirm(`Hapus ${s.sealCode}?`)) return;
                                try {
                                  const res = await apiClient.delete(`/wms/seals/${s.id}`);
                                  showToast.success(res.message);
                                  loadData();
                                } catch (err) {
                                  showToast.error(err.response?.data?.message || 'Gagal menghapus segel');
                                }
                              }}
                              className="px-2 py-1 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" /> Hapus
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {tab === 'RFID_TAGS' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 text-xs">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const res = await apiClient.post('/wms/rfid-tags/generate', rfidGenForm);
                  showToast.success(res.message);
                  loadData();
                } catch (err) {
                  showToast.error(err.response?.data?.message || 'Gagal mendaftarkan tag RFID');
                }
              }}
              className="bg-white p-5 rounded-2xl border space-y-3 h-fit"
            >
              <h2 className="text-sm font-bold">Daftarkan Batch Tag RFID</h2>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Jumlah Tag Tambahan</label>
                <NumericInput min={1} max={1000} required value={rfidGenForm.count} onValueChange={(val) => setRfidGenForm({ ...rfidGenForm, count: val })} className="w-full px-3 py-2 rounded-xl border" />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Kode Batch</label>
                <input required value={rfidGenForm.batchCode} onChange={(e) => setRfidGenForm({ ...rfidGenForm, batchCode: e.target.value.toUpperCase() })} placeholder="BATCH-MASTER-01" className="w-full px-3 py-2 rounded-xl border font-mono" />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Lokasi Gudang</label>
                <AppSelect
                  value={rfidGenForm.locationId}
                  onValueChange={(val) => setRfidGenForm({ ...rfidGenForm, locationId: val })}
                  options={locationList.map((l) => ({ value: l.id, label: `WH ${l.warehouseCode} — ${l.name}` }))}
                  placeholder="Default Hub (WH 20)"
                />
              </div>
              <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold inline-flex items-center justify-center gap-1.5">
                <Plus className="w-3.5 h-3.5" /> Daftarkan Tag RFID
              </button>
              <div className="p-3 rounded-xl bg-slate-50 border space-y-1 text-[11px]">
                <div>Total Tag: <b>{(master.rfidTags || []).length}</b></div>
                <div>Tersedia: <b className="text-emerald-700">{(master.rfidTags || []).filter((t) => t.status === 'AVAILABLE').length}</b></div>
                <div>Terpasang: <b className="text-indigo-700">{(master.rfidTags || []).filter((t) => t.status === 'ASSIGNED').length}</b></div>
              </div>
            </form>

            <div className="lg:col-span-2 bg-white rounded-2xl border overflow-hidden">
              <div className="max-h-130 overflow-y-auto">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 text-slate-500 uppercase text-[11px] sticky top-0">
                    <tr>
                      <th className="px-4 py-3">EPC Tag RFID</th>
                      <th className="px-4 py-3">Batch</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Keping Terpasang</th>
                      <th className="px-4 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(master.rfidTags || []).slice(0, 100).map((t) => (
                      <tr key={t.id}>
                        <td className="px-4 py-2 font-mono font-bold text-indigo-700">{t.epc}</td>
                        <td className="px-4 py-2 font-mono text-[11px]">{t.batchCode}</td>
                        <td className="px-4 py-2">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${t.status === 'AVAILABLE' ? 'bg-slate-100 text-slate-700' : 'bg-indigo-100 text-indigo-800'}`}>
                            {t.status}
                          </span>
                        </td>
                        <td className="px-4 py-2 font-mono text-[11px]">{t.assignedItemId || '-'}</td>
                        <td className="px-4 py-2 text-right">
                          {t.status === 'AVAILABLE' && (
                            <button
                              type="button"
                              onClick={async () => {
                                if (!window.confirm(`Hapus tag ${t.epc}?`)) return;
                                try {
                                  const res = await apiClient.delete(`/wms/rfid-tags/${t.id}`);
                                  showToast.success(res.message);
                                  loadData();
                                } catch (err) {
                                  showToast.error(err.response?.data?.message || 'Gagal menghapus tag');
                                }
                              }}
                              className="px-2 py-1 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" /> Hapus
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {(master.rfidTags || []).length > 100 && (
                      <tr>
                        <td colSpan={5} className="px-4 py-2.5 text-center text-slate-500 bg-slate-50">
                          Menampilkan 100 dari {(master.rfidTags || []).length} Tag RFID.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {tab === 'SUPPLIERS' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 text-xs">
            <form onSubmit={handleSaveSupplier} className="bg-white p-5 rounded-2xl border space-y-3 h-fit">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold">{editingSupplierId ? 'Edit Produsen Emas' : 'Tambah Produsen Baru'}</h2>
                {editingSupplierId && (
                  <button type="button" onClick={resetSupplierForm} className="text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 text-[11px]">
                    <X className="w-3.5 h-3.5" /> Batal
                  </button>
                )}
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Kode Produsen</label>
                <input
                  required
                  value={supplierForm.code}
                  onChange={(e) => setSupplierForm({ ...supplierForm, code: e.target.value.toUpperCase() })}
                  placeholder="Contoh: SUP-ANTAM"
                  className="w-full px-3 py-2 rounded-xl border font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Nama Produsen / Supplier</label>
                <input
                  required
                  value={supplierForm.name}
                  onChange={(e) => setSupplierForm({ ...supplierForm, name: e.target.value })}
                  placeholder="Contoh: PT Aneka Tambang Tbk (ANTAM)"
                  className="w-full px-3 py-2 rounded-xl border"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Kontak / Telepon (Opsional)</label>
                <input
                  value={supplierForm.contact}
                  onChange={(e) => setSupplierForm({ ...supplierForm, contact: e.target.value })}
                  placeholder="021-xxxxxxx / email"
                  className="w-full px-3 py-2 rounded-xl border"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Merek Produk yang Disediakan</label>
                <AppSelect
                  isMulti
                  value={supplierForm.productCodes}
                  onValueChange={(vals) => setSupplierForm({ ...supplierForm, productCodes: vals })}
                  options={productList.map((p) => ({ value: p.code, label: `${p.code} — ${p.brandName || p.name}` }))}
                  placeholder="Pilih merek produk..."
                />
              </div>
              <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold inline-flex items-center justify-center gap-1.5">
                <Save className="w-3.5 h-3.5" />
                {editingSupplierId ? 'Simpan Perubahan' : 'Tambah Produsen'}
              </button>
            </form>

            <div className="lg:col-span-2 bg-white rounded-2xl border overflow-hidden">
              <table className="w-full text-left">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[11px]">
                  <tr>
                    <th className="px-4 py-3">Kode</th>
                    <th className="px-4 py-3">Nama Produsen</th>
                    <th className="px-4 py-3">Merek Terikat</th>
                    <th className="px-4 py-3">Kontak</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(master.suppliers || []).map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3 font-mono font-bold text-emerald-700">{s.code}</td>
                      <td className="px-4 py-3 font-semibold text-slate-800">{s.name}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {(s.productCodes || []).length > 0 ? (s.productCodes || []).map((code) => (
                            <span key={code} className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-mono text-[10px] font-bold">
                              {code}
                            </span>
                          )) : (
                            <span className="text-slate-400 italic text-[11px]">Semua merek</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{s.contact || '-'}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSupplierId(s.id);
                              setSupplierForm({ code: s.code, name: s.name, contact: s.contact || '', productCodes: s.productCodes || [] });
                            }}
                            className="px-2.5 py-1 rounded-lg border text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
                          >
                            <Pencil className="w-3 h-3" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSupplier(s)}
                            className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3 h-3" /> Hapus
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {(master.suppliers || []).length === 0 && (
                    <tr><td colSpan={4} className="px-4 py-6 text-center text-slate-400">Belum ada data produsen emas.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'DENOMINATIONS' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 text-xs">
            <form onSubmit={handleSaveDenom} className="bg-white p-5 rounded-2xl border space-y-3 h-fit">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold">{editingDenomId ? 'Edit Denominasi Emas' : 'Tambah Denominasi Baru'}</h2>
                {editingDenomId && (
                  <button type="button" onClick={resetDenomForm} className="text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 text-[11px]">
                    <X className="w-3.5 h-3.5" /> Batal
                  </button>
                )}
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Berat Denominasi (Gram)</label>
                <NumericInput
                  allowDecimal
                  min={0.001}
                  required
                  value={denomForm.weightGrams}
                  onValueChange={(val) => setDenomForm({ ...denomForm, weightGrams: val })}
                  placeholder="Contoh: 25 atau 1.000"
                  className="w-full px-3 py-2 rounded-xl border font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Label Tampilan (Opsional)</label>
                <input
                  value={denomForm.label}
                  onChange={(e) => setDenomForm({ ...denomForm, label: e.target.value })}
                  placeholder="Otomatis misal: 25 gram"
                  className="w-full px-3 py-2 rounded-xl border"
                />
              </div>
              <label className="flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={denomForm.isActive}
                  onChange={(e) => setDenomForm({ ...denomForm, isActive: e.target.checked })}
                />
                Aktif (Tampilkan di Filter Lemari)
              </label>
              <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold inline-flex items-center justify-center gap-1.5">
                <Save className="w-3.5 h-3.5" />
                {editingDenomId ? 'Perbarui Denominasi' : 'Simpan Denominasi'}
              </button>
            </form>

            <div className="lg:col-span-2 bg-white rounded-2xl border overflow-hidden">
              <table className="w-full text-left">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[11px]">
                  <tr>
                    <th className="px-4 py-3">Berat (Gram)</th>
                    <th className="px-4 py-3">Label</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(master.denominations || []).map((d) => {
                    const weightNum = Number(d.weightGrams);
                    return (
                      <tr key={d.id}>
                        <td className="px-4 py-3 font-mono font-bold text-emerald-700">
                          {weightNum.toLocaleString('id-ID')} g
                        </td>
                        <td className="px-4 py-3 text-slate-700">{d.label || `${weightNum.toLocaleString('id-ID')} gram`}</td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => handleToggleDenomActive(d)}
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${d.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}
                          >
                            {d.isActive ? 'AKTIF' : 'NONAKTIF'}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingDenomId(d.id);
                                setDenomForm({
                                  weightGrams: weightNum,
                                  label: d.label || '',
                                  isActive: Boolean(d.isActive),
                                });
                              }}
                              className="px-2.5 py-1 rounded-lg border text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
                            >
                              <Pencil className="w-3 h-3" /> Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteDenom(d)}
                              className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" /> Hapus
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {(master.denominations || []).length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-slate-400">
                        Belum ada data denominasi emas.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'CUSTOMERS' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 text-xs">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const res = await apiClient.post('/wms/customers', custForm);
                  showToast.success(res.message);
                  setCustForm({ code: '', name: '', idNumber: '', phone: '' });
                  loadData();
                } catch (err) {
                  showToast.error(err.response?.data?.message || 'Gagal menambahkan nasabah');
                }
              }}
              className="bg-white p-5 rounded-2xl border space-y-3"
            >
              <h2 className="text-sm font-bold">Tambah Nasabah Baru</h2>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Kode Nasabah</label>
                <input required value={custForm.code} onChange={(e) => setCustForm({ ...custForm, code: e.target.value.toUpperCase() })} placeholder="CUST-003" className="w-full px-3 py-2 rounded-xl border font-mono" />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Nama Lengkap Nasabah</label>
                <input required value={custForm.name} onChange={(e) => setCustForm({ ...custForm, name: e.target.value })} placeholder="Nama Lengkap" className="w-full px-3 py-2 rounded-xl border" />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">NIK / Nomor Identitas</label>
                <input value={custForm.idNumber} onChange={(e) => setCustForm({ ...custForm, idNumber: e.target.value })} placeholder="NIK / KTP" className="w-full px-3 py-2 rounded-xl border" />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Nomor HP / Telepon</label>
                <input value={custForm.phone} onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })} placeholder="0812xxxxxxxx" className="w-full px-3 py-2 rounded-xl border" />
              </div>
              <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold">Simpan Nasabah</button>
            </form>
            <div className="lg:col-span-2 bg-white rounded-2xl border overflow-hidden">
              <table className="w-full text-left">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[11px]">
                  <tr><th className="px-4 py-3">Kode</th><th className="px-4 py-3">Nama</th><th className="px-4 py-3">NIK</th><th className="px-4 py-3">HP</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(master.customers || []).map((c) => (
                    <tr key={c.id}><td className="px-4 py-3 font-mono font-bold">{c.code}</td><td className="px-4 py-3">{c.name}</td><td className="px-4 py-3 font-mono">{c.idNumber || '-'}</td><td className="px-4 py-3">{c.phone || '-'}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'USERS' && (
          <div className="space-y-4">
            <form onSubmit={handleSaveUser} className="bg-white p-4 rounded-2xl border space-y-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-emerald-700" />
                  <div>
                    <div className="font-bold text-slate-800">
                      {editingUserId ? `Edit User (${userForm.username})` : 'Tambah Pengguna & Assign Multi-Outlet'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Satu akun petugas dapat ditugaskan ke lebih dari satu outlet (Vault/Hub) sekaligus menentukan outlet utama.
                    </div>
                  </div>
                </div>
                {editingUserId && (
                  <button type="button" onClick={resetUserForm} className="px-3 py-1.5 rounded-lg border text-slate-600 hover:bg-slate-50 flex items-center gap-1">
                    <X className="w-3.5 h-3.5" /> Batal Edit
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Kode Pegawai (Opsional)</label>
                  <input
                    value={userForm.userCode}
                    onChange={(e) => setUserForm({ ...userForm, userCode: e.target.value.toUpperCase() })}
                    placeholder="USR-008"
                    className="w-full px-3 py-2 border rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Username</label>
                  <input
                    required
                    disabled={Boolean(editingUserId)}
                    value={userForm.username}
                    onChange={(e) => setUserForm({ ...userForm, username: e.target.value })}
                    placeholder="cst_multi_hub"
                    className="w-full px-3 py-2 border rounded-xl font-mono disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Nama Lengkap</label>
                  <input
                    required
                    value={userForm.fullName}
                    onChange={(e) => setUserForm({ ...userForm, fullName: e.target.value })}
                    placeholder="Budi Santoso"
                    className="w-full px-3 py-2 border rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">
                    {editingUserId ? 'Password Baru (Opsional)' : 'Password (Default: Password123!)'}
                  </label>
                  <input
                    type="password"
                    value={userForm.password}
                    onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                    placeholder={editingUserId ? 'Kosongkan jika tetap' : 'Password123!'}
                    className="w-full px-3 py-2 border rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-start">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Role / Wewenang</label>
                  <AppSelect
                    value={userForm.role}
                    onValueChange={(val) => setUserForm({ ...userForm, role: val })}
                    options={ROLE_OPTIONS}
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Outlet Tugas (Bisa Pilih Lebih dari 1)</label>
                  <AppSelect
                    isMulti
                    value={userForm.locationIds}
                    onValueChange={(vals) => {
                      const nextIds = Array.isArray(vals) ? vals : [];
                      const nextDef = nextIds.includes(userForm.defaultLocationId)
                        ? userForm.defaultLocationId
                        : (nextIds[0] || '');
                      setUserForm({ ...userForm, locationIds: nextIds, defaultLocationId: nextDef });
                    }}
                    options={nonVirtualLocations.map((l) => ({
                      value: l.id,
                      label: `${l.code} (WH ${l.warehouseCode}) — ${l.type}`,
                    }))}
                    placeholder="Pilih outlet tugas..."
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Outlet Utama (Default Login)</label>
                  <AppSelect
                    value={userForm.defaultLocationId}
                    onValueChange={(val) => setUserForm({ ...userForm, defaultLocationId: val })}
                    options={nonVirtualLocations
                      .filter((l) => userForm.locationIds.includes(l.id))
                      .map((l) => ({
                        value: l.id,
                        label: `${l.code} (WH ${l.warehouseCode})`,
                      }))}
                    placeholder="Pilih outlet utama..."
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <label className="inline-flex items-center gap-2 text-slate-700 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={userForm.isActive}
                    onChange={(e) => setUserForm({ ...userForm, isActive: e.target.checked })}
                    className="rounded border-slate-300"
                  />
                  Akun Aktif (diizinkan login)
                </label>
                <button type="submit" disabled={Boolean(busyKey)} className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold flex items-center gap-1.5 disabled:opacity-60">
                  {busyKey === 'SAVE_USER' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  {busyKey === 'SAVE_USER' ? 'Menyimpan...' : (editingUserId ? 'Simpan Perubahan User' : 'Simpan User Baru')}
                </button>
              </div>
            </form>

            <div className="bg-white rounded-2xl border overflow-hidden text-xs">
              <table className="w-full text-left">
                <thead className="bg-slate-50 border-b text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Kode</th>
                    <th className="px-4 py-3">Username</th>
                    <th className="px-4 py-3">Nama Lengkap</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Outlet Tugas (Multi-Outlet)</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => {
                    const outlets = u.assignedOutlets?.length ? u.assignedOutlets : (u.location ? [{ ...u.location, isDefault: true }] : []);
                    return (
                      <tr key={u.id} className={!u.isActive ? 'bg-slate-50/80 opacity-70' : ''}>
                        <td className="px-4 py-3 font-mono font-bold">{u.userCode || '-'}</td>
                        <td className="px-4 py-3 font-mono text-emerald-700 font-semibold">{u.username}</td>
                        <td className="px-4 py-3 font-semibold">{u.fullName}</td>
                        <td className="px-4 py-3">
                          <span className="px-2 py-0.5 rounded bg-slate-100 font-bold text-[10px]">{u.role}</span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {outlets.map((o) => (
                              <span
                                key={o.id}
                                className={`px-2 py-0.5 rounded font-mono text-[10px] font-semibold ${
                                  o.isDefault
                                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                    : 'bg-sky-50 text-sky-800 border border-sky-200'
                                }`}
                              >
                                {o.code} (WH {o.warehouseCode}){o.isDefault ? ' ★' : ''}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${u.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-700'}`}>
                            {u.isActive ? 'AKTIF' : 'NONAKTIF'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingUserId(u.id);
                                const ids = outlets.map((o) => o.id);
                                const def = outlets.find((o) => o.isDefault)?.id || u.locationId || ids[0] || '';
                                setUserForm({
                                  userCode: u.userCode || '',
                                  username: u.username,
                                  fullName: u.fullName,
                                  password: '',
                                  role: u.role,
                                  locationIds: ids,
                                  defaultLocationId: def,
                                  isActive: u.isActive,
                                });
                              }}
                              className="px-2.5 py-1 rounded-lg border hover:bg-slate-50 flex items-center gap-1"
                            >
                              <Pencil className="w-3 h-3" /> Edit
                            </button>
                            {u.username !== 'admin' && (
                              <button
                                type="button"
                                onClick={() => handleToggleUserActive(u)}
                                className={`px-2.5 py-1 rounded-lg border ${
                                  u.isActive
                                    ? 'border-rose-200 text-rose-700 hover:bg-rose-50'
                                    : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                                }`}
                              >
                                {u.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {Array.isArray(master.roles) && master.roles.length > 0 && (
              <div className="bg-white rounded-2xl border p-4 space-y-3 text-xs">
                <div className="flex items-center gap-2 font-bold text-slate-800">
                  <Shield className="w-4 h-4 text-emerald-700" />
                  <span>Daftar Peran &amp; Hak Akses</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {master.roles.map((r) => (
                    <div key={r.code} className="p-3 rounded-xl border bg-slate-50/70 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-emerald-800">{r.code}</span>
                        <span className="text-[11px] font-semibold text-slate-700">{r.name}</span>
                      </div>
                      <p className="text-[11px] text-slate-600">{r.description}</p>
                      <div className="flex flex-wrap gap-1 pt-1">
                        {(r.permissions || []).map((perm) => (
                          <span key={perm} className="px-1.5 py-0.5 rounded bg-white border text-[10px] font-mono text-slate-700">
                            {perm}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'SCANNERS' && (
          <div className="space-y-4">
            <form onSubmit={handleSaveScanner} className="bg-white p-4 rounded-2xl border space-y-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ScanLine className="w-4 h-4 text-emerald-700" />
                  <div>
                    <div className="font-bold text-slate-800">
                      {editingScannerId ? `Edit Perangkat Scanner (${scannerForm.scannerCode})` : 'Daftarkan Perangkat Scanner Baru'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Kunci setiap perangkat scanner ke Outlet dan Role tertentu. Scanner yang tidak terdaftar atau beda role/outlet akan ditolak (403) oleh API.
                    </div>
                  </div>
                </div>
                {editingScannerId && (
                  <button type="button" onClick={resetScannerForm} className="px-3 py-1.5 rounded-lg border text-slate-600 hover:bg-slate-50 flex items-center gap-1">
                    <X className="w-3.5 h-3.5" /> Batal Edit
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Kode Scanner</label>
                  <input
                    required
                    disabled={Boolean(editingScannerId)}
                    value={scannerForm.scannerCode}
                    onChange={(e) => setScannerForm({ ...scannerForm, scannerCode: e.target.value.toUpperCase() })}
                    placeholder="SCN-RCV-02"
                    className="w-full px-3 py-2 border rounded-xl font-mono disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Nama Perangkat</label>
                  <input
                    required
                    value={scannerForm.name}
                    onChange={(e) => setScannerForm({ ...scannerForm, name: e.target.value })}
                    placeholder="Mobile QR Scanner Receiving #2"
                    className="w-full px-3 py-2 border rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Teknologi Scanner</label>
                  <AppSelect
                    value={scannerForm.techType}
                    onValueChange={(val) =>
                      setScannerForm({
                        ...scannerForm,
                        techType: val,
                        locationId: val === 'WEB_BROWSER' ? '' : (scannerForm.locationId || nonVirtualLocations[0]?.id || ''),
                      })
                    }
                    options={SCANNER_TECH_OPTIONS}
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Kunci Outlet</label>
                  <AppSelect
                    value={scannerForm.locationId}
                    onValueChange={(val) => setScannerForm({ ...scannerForm, locationId: val })}
                    options={[
                      ...(scannerForm.techType === 'WEB_BROWSER'
                        ? [{ value: '', label: 'Semua Outlet (Lintas Cabang Web)' }]
                        : []),
                      ...nonVirtualLocations.map((l) => ({
                        value: l.id,
                        label: `${l.code} (WH ${l.warehouseCode}) — ${l.type}`,
                      })),
                    ]}
                    placeholder="Pilih outlet..."
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Role yang Diizinkan Menggunakan Scanner Ini</label>
                  <AppSelect
                    isMulti
                    value={scannerForm.allowedRoles}
                    onValueChange={(vals) => setScannerForm({ ...scannerForm, allowedRoles: Array.isArray(vals) ? vals : [] })}
                    options={ROLE_OPTIONS}
                    placeholder="Pilih role yang diizinkan..."
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Catatan Lokasi / Station</label>
                  <input
                    value={scannerForm.notes}
                    onChange={(e) => setScannerForm({ ...scannerForm, notes: e.target.value })}
                    placeholder="Meja Receiving Vault Lantai 1"
                    className="w-full px-3 py-2 border rounded-xl"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <label className="inline-flex items-center gap-2 text-slate-700 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={scannerForm.isActive}
                    onChange={(e) => setScannerForm({ ...scannerForm, isActive: e.target.checked })}
                    className="rounded border-slate-300"
                  />
                  Perangkat Aktif (diizinkan scan &amp; login)
                </label>
                <button type="submit" disabled={Boolean(busyKey)} className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold flex items-center gap-1.5 disabled:opacity-60">
                  {busyKey === 'SAVE_SCANNER' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  {busyKey === 'SAVE_SCANNER' ? 'Menyimpan...' : (editingScannerId ? 'Simpan Perubahan Scanner' : 'Daftarkan Scanner')}
                </button>
              </div>
            </form>

            <div className="bg-white rounded-2xl border overflow-hidden text-xs">
              <table className="w-full text-left">
                <thead className="bg-slate-50 border-b text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Kode Scanner</th>
                    <th className="px-4 py-3">Nama &amp; Catatan</th>
                    <th className="px-4 py-3">Teknologi</th>
                    <th className="px-4 py-3">Outlet Terkunci</th>
                    <th className="px-4 py-3">Role Diizinkan</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {(master.scanners || []).map((sc) => (
                    <tr key={sc.id} className={!sc.isActive ? 'bg-slate-50/80 opacity-70' : ''}>
                      <td className="px-4 py-3 font-mono font-bold text-slate-900">{sc.scannerCode}</td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{sc.name}</div>
                        {sc.notes && <div className="text-[11px] text-slate-500">{sc.notes}</div>}
                      </td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 font-mono text-[10px] font-bold">
                          {sc.techType}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono">
                        {sc.location ? `${sc.location.code} (WH ${sc.location.warehouseCode})` : 'Semua Outlet (Web)'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {(sc.allowedRoles || []).map((r) => (
                            <span key={r} className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-mono text-[10px] font-semibold">
                              {r}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${sc.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-700'}`}>
                          {sc.isActive ? 'AKTIF' : 'NONAKTIF'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingScannerId(sc.id);
                              setScannerForm({
                                scannerCode: sc.scannerCode,
                                name: sc.name,
                                techType: sc.techType,
                                locationId: sc.locationId || '',
                                allowedRoles: sc.allowedRoles || [],
                                notes: sc.notes || '',
                                isActive: sc.isActive,
                              });
                            }}
                            className="px-2.5 py-1 rounded-lg border hover:bg-slate-50 flex items-center gap-1"
                          >
                            <Pencil className="w-3 h-3" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleScannerActive(sc)}
                            className={`px-2.5 py-1 rounded-lg border ${
                              sc.isActive
                                ? 'border-amber-200 text-amber-700 hover:bg-amber-50'
                                : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                            }`}
                          >
                            {sc.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                          </button>
                          {sc.scannerCode !== 'WEB-OFFICE-01' && (
                            <button
                              type="button"
                              onClick={() => handleDeleteScanner(sc)}
                              className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" /> Hapus
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'IMPORT' && <WmsImportTab onImported={loadData} />}
      </div>
    </DashboardLayout>
  );
}
