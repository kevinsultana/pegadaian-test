require('dotenv').config();
const assert = require('assert');
const http = require('http');
const app = require('../src/app');

function req(baseUrl, method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(`${baseUrl}${path}`);
    const payload = body ? JSON.stringify(body) : null;
    const opts = {
      method,
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    };
    const r = http.request(opts, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, json: JSON.parse(data) });
        } catch {
          resolve({ status: res.statusCode, raw: data });
        }
      });
    });
    r.on('error', reject);
    if (payload) r.write(payload);
    r.end();
  });
}

async function loginAs(baseUrl, username, outletCode, scannerId) {
  const res = await req(baseUrl, 'POST', '/auth/login', { username, password: 'Password123!', outletCode, scannerId });
  assert.strictEqual(res.status, 200, `Login ${username} gagal: ${JSON.stringify(res.json)}`);
  return res.json.data.token;
}

async function runTests() {
  const server = app.listen(0);
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api`;

  try {
    console.log('=== UJI E2E BRD WMS-PGD v4.0 (MVP) ===');

    // 0a. Uji Endpoint Publik Opsi Login & Penguncian Multi-Outlet + Scanner Terdaftar
    const optsRes = await req(baseUrl, 'GET', '/auth/login-options');
    assert.strictEqual(optsRes.status, 200, 'Endpoint /auth/login-options wajib publik');
    assert((optsRes.json.data.locations || []).length >= 3, 'Minimal 3 outlet aktif tersedia');
    assert((optsRes.json.data.scanners || []).length >= 6, 'Minimal 6 perangkat scanner terdaftar');

    // Negative test: User Vault login ke JKT-HUB harus ditolak 403
    const badOutletLogin = await req(baseUrl, 'POST', '/auth/login', {
      username: 'cst_vault',
      password: 'Password123!',
      outletCode: 'JKT-HUB',
      scannerId: 'SCN-HUB-01',
    });
    assert.strictEqual(badOutletLogin.status, 403, 'cst_vault tidak boleh login di JKT-HUB');

    // Negative test: Role CST pakai scanner milik RCV (SCN-RCV-01) harus ditolak 403
    const badRoleScannerLogin = await req(baseUrl, 'POST', '/auth/login', {
      username: 'cst_vault',
      password: 'Password123!',
      outletCode: 'OUTLET-VAULT',
      scannerId: 'SCN-RCV-01',
    });
    assert.strictEqual(badRoleScannerLogin.status, 403, 'ROLE_CST wajib ditolak memakai SCN-RCV-01');

    // Negative test: Scanner tidak terdaftar harus ditolak 403
    const fakeScannerLogin = await req(baseUrl, 'POST', '/auth/login', {
      username: 'rcv_vault',
      password: 'Password123!',
      outletCode: 'OUTLET-VAULT',
      scannerId: 'SCANNER-LIAR-99',
    });
    assert.strictEqual(fakeScannerLogin.status, 403, 'Scanner tidak terdaftar wajib ditolak');

    // Multi-outlet positif: spv_ops & cst_hub bisa login di multi outlet
    const spvHubToken = await loginAs(baseUrl, 'spv_ops', 'JKT-HUB', 'WEB-OFFICE-01');
    assert(Boolean(spvHubToken), 'spv_ops wajib bisa akses JKT-HUB');
    const cstSbyToken = await loginAs(baseUrl, 'cst_hub', 'SBY-HUB', 'SCN-SBY-01');
    assert(Boolean(cstSbyToken), 'cst_hub wajib bisa akses SBY-HUB via SCN-SBY-01');

    const spvToken = await loginAs(baseUrl, 'spv_ops', 'OUTLET-VAULT', 'WEB-OFFICE-01');
    const admToken = await loginAs(baseUrl, 'adm_vault', 'OUTLET-VAULT', 'WEB-OFFICE-01');
    const rcvToken = await loginAs(baseUrl, 'rcv_vault', 'OUTLET-VAULT', 'SCN-RCV-01');
    const cstVaultToken = await loginAs(baseUrl, 'cst_vault', 'OUTLET-VAULT', 'SCN-CST-01');
    const cstHubToken = await loginAs(baseUrl, 'cst_hub', 'JKT-HUB', 'SCN-HUB-01');
    const audToken = await loginAs(baseUrl, 'auditor', 'OUTLET-VAULT', 'WEB-OFFICE-01');

    // 0b. Uji Teknologi Scanner Mismatch (QR_OFFLINE dilarang eksekusi Hub RFID)
    const techMismatch = await req(baseUrl, 'POST', '/wms/exec/hub-receive', { woNumber: 'WO-X', epcList: ['E1'] }, rcvToken);
    assert.strictEqual(techMismatch.status, 403, 'QR_OFFLINE wajib ditolak di endpoint RFID Hub');

    // 0c. Uji Read-Only Auditor, Dual Control, & No WO No Movement
    const audMut = await req(baseUrl, 'POST', '/wms/customers', { code: 'C-X', name: 'X' }, audToken);
    assert.strictEqual(audMut.status, 403, 'ROLE_AUD harus Read-Only');
    const noWo = await req(baseUrl, 'POST', '/wms/exec/receive', { serialNumbers: ['SN-X'] }, rcvToken);
    assert.strictEqual(noWo.status, 400, 'Tanpa WO harus ditolak (No WO, No Movement)');
    const rcvPut = await req(baseUrl, 'POST', '/wms/exec/putaway', { woNumber: 'WO-X', cabinetQrOrCode: '10V3A01', sealCode: 'SEAL-0001' }, rcvToken);
    assert.strictEqual(rcvPut.status, 403, 'ROLE_RCV tidak boleh Put-Away');
    console.log('[PASS] Multi-Outlet Auth, Scanner Lock, Tech Match, RBAC Dual Control & No WO No Movement');

    // Master bundle
    const mRes = await req(baseUrl, 'GET', '/wms/master', null, spvToken);
    const { suppliers, customers } = mRes.json.data;

    // FLOW 1: PO-GLD -> WO-RCV -> WO-HLD -> WO-RSM -> WO-TQC (Pass & Defect) -> WO-QRT & WO-STG -> WO-PTW -> WO-TOP -> WO-MOV
    const poRes = await req(baseUrl, 'POST', '/wms/procurement', { supplierId: suppliers[0].id, brandCode: 'A', weightGrams: 500, qtyOrdered: 4 }, spvToken);
    assert.strictEqual(poRes.status, 201);
    const appPo = await req(baseUrl, 'POST', `/wms/procurement/${poRes.json.data.id}/approve`, {}, admToken);
    assert.strictEqual(appPo.status, 200);
    const woRcv10 = appPo.json.data.spawnedWo.woNumber;

    // Receive dengan Cut-Off Hold
    const rcv1 = await req(baseUrl, 'POST', '/wms/exec/receive', { woNumber: woRcv10, serialNumbers: ['SN-A500-0001', 'SN-A500-0002', 'SN-A500-0003', 'SN-A500-0004'], isCutOffHold: true }, rcvToken);
    assert.strictEqual(rcv1.status, 200);
    const woHld = rcv1.json.data.spawnedWo.woNumber;

    const hldRes = await req(baseUrl, 'POST', '/wms/exec/hold', { woNumber: woHld, boxCode: 'HLD-01', sealCode: 'SEAL-0049', serialNumbers: ['SN-A500-0001', 'SN-A500-0002', 'SN-A500-0003', 'SN-A500-0004'] }, rcvToken);
    assert.strictEqual(hldRes.status, 200);
    const woRsm = hldRes.json.data.spawnedWo.woNumber;

    const rsmRes = await req(baseUrl, 'POST', '/wms/exec/resume', { woNumber: woRsm, holdSealCode: 'SEAL-0049' }, rcvToken);
    assert.strictEqual(rsmRes.status, 200);
    const woTqc = rsmRes.json.data.spawnedWo.woNumber;

    // QC: 3 Pass -> BOX-01/SEAL-0001, 1 Defect -> WO-QRT
    const tqcRes = await req(baseUrl, 'POST', '/wms/exec/tag-qc', {
      woNumber: woTqc,
      passedSerials: ['SN-A500-0001', 'SN-A500-0002', 'SN-A500-0003'],
      boxCode: 'BOX-01',
      sealCode: 'SEAL-0001',
      defectSerials: ['SN-A500-0004'],
      defectReason: 'Goresan fisik',
      defectPhoto: '/uploads/defect.jpg',
    }, rcvToken);
    assert.strictEqual(tqcRes.status, 200);
    const woStg = tqcRes.json.data.spawnedWos.find((w) => w.woType === 'WO_STG').woNumber;
    const woQrt = tqcRes.json.data.spawnedWos.find((w) => w.woType === 'WO_QRT').woNumber;

    // Retur Defect (SJ-RTR)
    const blockedAdmQrt = await req(baseUrl, 'POST', '/wms/exec/quarantine', { woNumber: woQrt, action: 'RETURN_VENDOR', serialNumbers: ['SN-A500-0004'] }, admToken);
    assert(blockedAdmQrt.status === 403, `Dual Control: ROLE_ADM wajib ditolak di /exec/quarantine (dapat ${blockedAdmQrt.status})`);
    const qrtRes = await req(baseUrl, 'POST', '/wms/exec/quarantine', { woNumber: woQrt, action: 'RETURN_VENDOR', serialNumbers: ['SN-A500-0004'] }, rcvToken);
    assert.strictEqual(qrtRes.status, 200);
    assert(qrtRes.json.data.deliveryNote.sjNumber.startsWith('SJ-RTR'));

    // Staging -> Put-Away
    const stgRes = await req(baseUrl, 'POST', '/wms/exec/staging', { woNumber: woStg, sealCode: 'SEAL-0001' }, rcvToken);
    assert.strictEqual(stgRes.status, 200);
    const woPtw10 = stgRes.json.data.spawnedWo.woNumber;

    // Uji tolak filter lemari 10V3B03 (khusus Merk B)
    const badPtw = await req(baseUrl, 'POST', '/wms/exec/putaway', { woNumber: woPtw10, cabinetQrOrCode: '10V3B03', sealCode: 'SEAL-0001' }, cstVaultToken);
    assert.strictEqual(badPtw.status, 400);
    const okPtw = await req(baseUrl, 'POST', '/wms/exec/putaway', { woNumber: woPtw10, cabinetQrOrCode: 'QR-10V3A01', sealCode: 'SEAL-0001' }, cstVaultToken);
    assert.strictEqual(okPtw.status, 200);

    // Top-Up BOX-01 (+1 SN -> SEAL-0002)
    const topWo = await req(baseUrl, 'POST', '/wms/work-orders', { woType: 'WO_TOP', whCode: '10', ownershipType: 'COMPANY', brandCode: 'A', weightGrams: 500, qtyTarget: 1 }, spvToken);
    const topExec = await req(baseUrl, 'POST', '/wms/exec/topup', { woNumber: topWo.json.data.woNumber, oldSealCode: 'SEAL-0001', newSealCode: 'SEAL-0002', addedSerialNumbers: ['SN-A500-0005'] }, rcvToken);
    assert.strictEqual(topExec.status, 200);
    assert.strictEqual(topExec.json.data.totalItems, 4);

    // Mutasi Penuh 10V3A01 -> 10V3A02
    const movWo = await req(baseUrl, 'POST', '/wms/work-orders', { woType: 'WO_MOV', whCode: '10', ownershipType: 'COMPANY' }, spvToken);
    const movExec = await req(baseUrl, 'POST', '/wms/exec/move', { woNumber: movWo.json.data.woNumber, mode: 'FULL', sealCode: 'SEAL-0002', destCabinetQrOrCode: '10V3A02' }, cstVaultToken);
    assert.strictEqual(movExec.status, 200);
    console.log('[PASS] Flow 1: PO-GLD -> RCV -> HLD -> RSM -> TQC -> QRT(SJ-RTR) -> STG -> PTW -> TOP -> MOV');

    // FLOW 2: Transfer Vault -> Hub (WO-TRF -> SJ-TRF -> Virtual 90 -> WO-RCV-20 -> WO-PTW-20 -> WO-OUT-20)
    const trfWo = await req(baseUrl, 'POST', '/wms/work-orders', { woType: 'WO_TRF', whCode: '10', ownershipType: 'COMPANY', brandCode: 'A', weightGrams: 500, qtyTarget: 2 }, spvToken);
    const trfExec = await req(baseUrl, 'POST', '/wms/exec/transfer-hub', {
      woNumber: trfWo.json.data.woNumber,
      bindings: [
        { serialNumber: 'SN-A500-0001', rfidEpc: 'E28011606000020A1B000001' },
        { serialNumber: 'SN-A500-0002', rfidEpc: 'E28011606000020A1B000002' },
      ],
    }, rcvToken);
    assert.strictEqual(trfExec.status, 200);
    const woRcv20 = trfExec.json.data.spawnedWo.woNumber;

    const hubRcv = await req(baseUrl, 'POST', '/wms/exec/hub-receive', { woNumber: woRcv20, epcList: ['E28011606000020A1B000001', 'E28011606000020A1B000002'] }, cstHubToken);
    assert.strictEqual(hubRcv.status, 200);
    const woPtw20 = hubRcv.json.data.spawnedWo.woNumber;

    const hubPtw = await req(baseUrl, 'POST', '/wms/exec/putaway', { woNumber: woPtw20, cabinetQrOrCode: '20H1A01', epcList: ['E28011606000020A1B000001', 'E28011606000020A1B000002'] }, cstHubToken);
    assert.strictEqual(hubPtw.status, 200);

    const outWo = await req(baseUrl, 'POST', '/wms/work-orders', { woType: 'WO_OUT', whCode: '20', ownershipType: 'COMPANY' }, spvToken);
    const hubOut = await req(baseUrl, 'POST', '/wms/exec/hub-outbound', { woNumber: outWo.json.data.woNumber, epcList: ['E28011606000020A1B000001'] }, cstHubToken);
    assert.strictEqual(hubOut.status, 200);
    assert(hubOut.json.data.deliveryNote.sjNumber.startsWith('SJ-OUT'));
    console.log('[PASS] Flow 2: WO-TRF-10 -> Virtual 90 -> WO-RCV-20 -> WO-PTW-20 -> WO-OUT-20 (SJ-OUT)');

    // FLOW 3: Customer Simpan (DEP-CST) & Ambil (WDR-CST) + Blokir Segregasi Penjualan
    const depRes = await req(baseUrl, 'POST', '/wms/customer-orders', { orderType: 'DEPOSIT', customerId: customers[0].id, whCode: '10', brandCode: 'A', weightGrams: 500, qty: 1 }, spvToken);
    assert.strictEqual(depRes.status, 201);
    const cRcv = await req(baseUrl, 'POST', '/wms/exec/receive', { woNumber: depRes.json.data.spawnedWo.woNumber, serialNumbers: ['SN-CUST-0001'] }, rcvToken);
    const cTqc = await req(baseUrl, 'POST', '/wms/exec/tag-qc', { woNumber: cRcv.json.data.spawnedWo.woNumber, passedSerials: ['SN-CUST-0001'], boxCode: 'BOX-CUST-01', sealCode: 'SEAL-0010' }, rcvToken);
    const cStg = await req(baseUrl, 'POST', '/wms/exec/staging', { woNumber: cTqc.json.data.spawnedWos[0].woNumber, sealCode: 'SEAL-0010' }, rcvToken);
    const cPtw = await req(baseUrl, 'POST', '/wms/exec/putaway', { woNumber: cStg.json.data.spawnedWo.woNumber, cabinetQrOrCode: '10V3A01', sealCode: 'SEAL-0010' }, cstVaultToken);
    assert.strictEqual(cPtw.status, 200);

    // Uji blokir jual stok CUSTOMER
    const badSale = await req(baseUrl, 'POST', '/wms/vault-sales', { customerId: customers[1].id, serialNumbers: ['SN-CUST-0001'] }, spvToken);
    assert.strictEqual(badSale.status, 403, 'Stok CUSTOMER wajib diblokir dari SO-VLT');

    const wdrRes = await req(baseUrl, 'POST', '/wms/customer-orders', { orderType: 'WITHDRAWAL', customerId: customers[0].id, whCode: '10', brandCode: 'A', weightGrams: 500, qty: 1 }, spvToken);
    const wdrExec = await req(baseUrl, 'POST', '/wms/exec/customer-withdraw', { woNumber: wdrRes.json.data.spawnedWo.woNumber, oldSealCode: 'SEAL-0010', releaseSerialNumbers: ['SN-CUST-0001'] }, rcvToken);
    assert.strictEqual(wdrExec.status, 200);
    assert(wdrExec.json.data.deliveryNote.sjNumber.startsWith('SJ-WDR'));
    console.log('[PASS] Flow 3: DEP-CST -> PTW -> Blokir SO-VLT CUSTOMER -> WDR-CST (SJ-WDR)');

    // FLOW 4: Penjualan Langsung Vault (SO-VLT -> PAID -> WO-SLS -> SJ-SLS)
    const soRes = await req(baseUrl, 'POST', '/wms/vault-sales', { customerId: customers[1].id, serialNumbers: ['SN-A500-0003'] }, spvToken);
    assert.strictEqual(soRes.status, 201);
    const payRes = await req(baseUrl, 'POST', `/wms/vault-sales/${soRes.json.data.id}/pay`, {}, spvToken);
    assert.strictEqual(payRes.status, 200);
    const slsExec = await req(baseUrl, 'POST', '/wms/exec/vault-sale', {
      woNumber: payRes.json.data.spawnedWo.woNumber,
      oldSealCode: 'SEAL-0002',
      releaseSerialNumbers: ['SN-A500-0003'],
      remainingNewSealCode: 'SEAL-0003',
    }, rcvToken);
    assert.strictEqual(slsExec.status, 200);
    assert(slsExec.json.data.deliveryNote.sjNumber.startsWith('SJ-SLS'));
    console.log('[PASS] Flow 4: SO-VLT -> PAID -> WO-SLS-10 (Re-Seal sisa) -> SJ-SLS');

    // Stock Opname & Offline Sync FIFO & Stock Card
    const opWo = await req(baseUrl, 'POST', '/wms/work-orders', { woType: 'WO_OPN', whCode: '20', ownershipType: 'COMPANY' }, spvToken);
    const syncRes = await req(baseUrl, 'POST', '/wms/sync/offline-queue', {
      queue: [{ clientTxId: 'OFF-1', actionType: 'OPNAME', payload: { woNumber: opWo.json.data.woNumber, cabinetQrOrCode: '20H1A01', mode: 'HUB_RFID', scannedCodes: ['E28011606000020A1B000002'] } }],
    }, cstHubToken);
    assert.strictEqual(syncRes.status, 200);
    assert.strictEqual(syncRes.json.data.synced, 1);

    const scRes = await req(baseUrl, 'GET', '/wms/stock-card', null, audToken);
    assert.strictEqual(scRes.status, 200);
    assert(scRes.json.data.length >= 6, 'StockCardLedger harus mencatat seluruh mutasi');
    console.log('[PASS] Stock Opname, Offline FIFO Sync, & Report Stock Card Dual-Unit');
    console.log('=== SEMUA PENGUJIAN BRD WMS-PGD v4.0 BERHASIL 100%! ===');
  } finally {
    server.close();
  }
}

runTests().catch((err) => {
  console.error('TEST BRD v4.0 GAGAL:', err);
  process.exit(1);
});
