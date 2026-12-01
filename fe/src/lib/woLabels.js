export const WO_TYPE_LABELS = {
  WO_RCV: 'Penerimaan Barang dari Produsen (WO-RCV)',
  WO_PTW: 'Penyimpanan / Putaway ke Lemari (WO-PTW)',
  WO_INT: 'Perpindahan Internal / Display / Karantina (WO-INT)',
  WO_TRF: 'Transfer Stok Vault ke Hub (WO-TRF)',
  WO_RTV: 'Retur Stok Hub ke Vault (WO-RTV)',
  WO_DFR: 'Pengambilan Barang Defect oleh Produsen (WO-DFR)',
  WO_RCH: 'Penerimaan dari Nasabah — Buyback / Gadai / Titipan (WO-RCH)',
  WO_ISH: 'Penyerahan ke Nasabah — Penjualan / Tebus Gadai / Ambil Titipan (WO-ISH)',
};

export const WO_TYPES = Object.keys(WO_TYPE_LABELS);

export function getWoTypeLabel(woType) {
  return WO_TYPE_LABELS[woType] || woType;
}
