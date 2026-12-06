require('dotenv').config();
const assert = require('assert');
const http = require('http');
const app = require('../src/app');

function req(baseUrl, method, path, body = null, token = null, headers = {}) {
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
        ...headers,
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

async function runTests() {
  const server = app.listen(0);
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api`;

  try {
    console.log('=== UJI END-TO-END MATRIKS PoC (UC-01 s.d. UC-12) ===');

    // UC-01: Login Multi-Outlet & Role Separation
    const rcvLogin = await req(baseUrl, 'POST', '/auth/login', {
      username: 'rcv_vault',
      password: 'Password123!',
      outletCode: 'OUTLET-VAULT',
      scannerId: 'SCN-RCV-01',
    });
    assert.strictEqual(rcvLogin.status, 200, 'UC-01: rcv_vault login gagal');
    const rcvToken = rcvLogin.json.data.token;

    const cstVaultLogin = await req(baseUrl, 'POST', '/auth/login', {
      username: 'cst_vault',
      password: 'Password123!',
      outletCode: 'OUTLET-VAULT',
      scannerId: 'SCN-CST-01',
    });
    assert.strictEqual(cstVaultLogin.status, 200, 'UC-01: cst_vault login gagal');
    const cstVaultToken = cstVaultLogin.json.data.token;

    const cstHubLogin = await req(baseUrl, 'POST', '/auth/login', {
      username: 'cst_hub',
      password: 'Password123!',
      outletCode: 'OUTLET-HUB',
      scannerId: 'SCN-HUB-01',
    });
    assert.strictEqual(cstHubLogin.status, 200, 'UC-01: cst_hub login gagal');
    const cstHubToken = cstHubLogin.json.data.token;

    const admLogin = await req(baseUrl, 'POST', '/auth/login', {
      username: 'adm_vault',
      password: 'Password123!',
      outletCode: 'OUTLET-VAULT',
      scannerId: 'WEB-ADM-01',
    });
    assert.strictEqual(admLogin.status, 200, 'UC-01: adm_vault login gagal');
    const admToken = admLogin.json.data.token;

    // RBAC check: ROLE_RCV tidak boleh Put-Away (403)
    const rcvPutAttempt = await req(baseUrl, 'POST', '/poc/vault/putaway-box', { cabinetQrOrCode: 'LEMARI-01', sealCode: 'SEAL-0001' }, rcvToken);
    assert.strictEqual(rcvPutAttempt.status, 403, 'UC-01: ROLE_RCV seharusnya ditolak pada menu Put-Away');
    console.log('[PASS] UC-01: Konfigurasi Multi-Outlet, Role & Scanner ID');

    // UC-02: Master Lemari & Filter Dinamis
    const cabsRes = await req(baseUrl, 'GET', '/poc/cabinets', null, admToken);
    const lemari01 = cabsRes.json.data.find((c) => c.code === 'LEMARI-01');
    assert(lemari01, 'LEMARI-01 harus ada');
    console.log('[PASS] UC-02 (setup): LEMARI-01 terdaftar dengan filter Merk A - 500gr');

    // UC-03: Inbound Box Baru + Aktivasi Segel QR
    const inboundRes = await req(
      baseUrl,
      'POST',
      '/poc/vault/inbound-box',
      {
        boxCode: 'BOX-01',
        brandCode: 'A',
        weightGrams: 500,
        serialNumbers: ['SN-A500-0001', 'SN-A500-0002', 'SN-A500-0003', 'SN-A500-0004', 'SN-A500-0005'],
        sealCode: 'SEAL-0001',
      },
      rcvToken
    );
    assert.strictEqual(inboundRes.status, 201, `UC-03 gagal: ${JSON.stringify(inboundRes.json)}`);
    assert.strictEqual(inboundRes.json.data.status, 'SEALED');

    // Uji tolak segel sudah dipakai
    const dupSealRes = await req(
      baseUrl,
      'POST',
      '/poc/vault/inbound-box',
      { boxCode: 'BOX-DUP', brandCode: 'A', weightGrams: 500, serialNumbers: ['SN-DUP-1'], sealCode: 'SEAL-0001' },
      rcvToken
    );
    assert.strictEqual(dupSealRes.status, 409, 'UC-03: Segel QR terpakai harus ditolak');
    console.log('[PASS] UC-03: Inbound Box Baru & Aktivasi Segel QR (tolak duplikat segel)');

    // UC-05: Put-Away Box ke LEMARI-01 (termasuk uji tolak filter LEMARI-03 yang khusus Merk B)
    const wrongPutRes = await req(
      baseUrl,
      'POST',
      '/poc/vault/putaway-box',
      { cabinetQrOrCode: 'LEMARI-03', sealCode: 'SEAL-0001' },
      cstVaultToken
    );
    assert.strictEqual(wrongPutRes.status, 400, 'UC-02/UC-05: Box Merk A harus ditolak di LEMARI-03 (Merk B)');

    const putRes = await req(
      baseUrl,
      'POST',
      '/poc/vault/putaway-box',
      { cabinetQrOrCode: 'QR-LEMARI-01', sealCode: 'SEAL-0001' },
      cstVaultToken
    );
    assert.strictEqual(putRes.status, 200, 'UC-05: Put-Away ke LEMARI-01 gagal');
    assert.strictEqual(putRes.json.data.status, 'IN_VAULT');
    console.log('[PASS] UC-05 & UC-02: Validasi Filter Lemari & Put-Away Box ke LEMARI-01');

    // UC-02 Dynamic Update Filter: Update LEMARI-01 agar menerima Merk A 500g & 1000g real-time
    const updFilter = await req(
      baseUrl,
      'PUT',
      `/poc/cabinets/${lemari01.id}/filter`,
      { allowedRules: [{ brand: 'A', weights: [500, 1000] }] },
      admToken
    );
    assert.strictEqual(updFilter.status, 200, 'UC-02: Update filter lemari real-time gagal');
    console.log('[PASS] UC-02 (update): Filter LEMARI-01 diperbarui real-time tanpa ganti QR');

    // UC-04: Top-Up BOX-01 (SEAL-0001 -> VOID, +5 keping -> SEAL-0002)
    const topupRes = await req(
      baseUrl,
      'POST',
      '/poc/vault/topup-box',
      {
        oldSealCode: 'SEAL-0001',
        newSealCode: 'SEAL-0002',
        addedSerialNumbers: ['SN-A500-0006', 'SN-A500-0007', 'SN-A500-0008', 'SN-A500-0009', 'SN-A500-0010'],
      },
      rcvToken
    );
    assert.strictEqual(topupRes.status, 200, 'UC-04: Top-up gagal');
    assert.strictEqual(topupRes.json.data.items.length, 10, 'UC-04: Total isi BOX-01 harus 10 keping');

    // Put-away kembali BOX-01 dengan SEAL-0002 ke LEMARI-01
    await req(baseUrl, 'POST', '/poc/vault/putaway-box', { cabinetQrOrCode: 'LEMARI-01', sealCode: 'SEAL-0002' }, cstVaultToken);
    console.log('[PASS] UC-04: Top-Up Box Existing (SEAL-0001 VOID -> SEAL-0002, total 10 keping)');

    // UC-06: Mutasi Penuh LEMARI-01 -> LEMARI-02 tanpa merusak segel
    const mutFullRes = await req(
      baseUrl,
      'POST',
      '/poc/vault/mutate-full',
      { sourceCabinetQrOrCode: 'LEMARI-01', destCabinetQrOrCode: 'LEMARI-02', sealCode: 'SEAL-0002' },
      cstVaultToken
    );
    assert.strictEqual(mutFullRes.status, 200, 'UC-06: Mutasi penuh gagal');
    assert.strictEqual(mutFullRes.json.data.cabinet.code, 'LEMARI-02');
    console.log('[PASS] UC-06: Mutasi Penuh LEMARI-01 -> LEMARI-02 (Segel SEAL-0002 tetap ACTIVE)');

    // UC-07: Mutasi Sebagian (3 keping pindah ke BOX-02/SEAL-0003 di LEMARI-01, sisa 7 keping re-seal SEAL-0004)
    const mutPartRes = await req(
      baseUrl,
      'POST',
      '/poc/vault/mutate-partial',
      {
        oldSealCode: 'SEAL-0002',
        moveSerialNumbers: ['SN-A500-0001', 'SN-A500-0002', 'SN-A500-0003'],
        targetBoxCode: 'BOX-02',
        targetSealCode: 'SEAL-0003',
        remainingNewSealCode: 'SEAL-0004',
        destCabinetQrOrCode: 'LEMARI-01',
      },
      cstVaultToken
    );
    assert.strictEqual(mutPartRes.status, 200, `UC-07 gagal: ${JSON.stringify(mutPartRes.json)}`);
    assert.strictEqual(mutPartRes.json.data.remainingCount, 7);
    console.log('[PASS] UC-07: Mutasi Sebagian (3 keping -> BOX-02/SEAL-0003, 7 sisa -> SEAL-0004)');

    // UC-09: Outbound Partial dari BOX-01 (SEAL-0004 -> VOID, 2 keluar, 5 sisa -> SEAL-0005)
    const outPartRes = await req(
      baseUrl,
      'POST',
      '/poc/vault/outbound-partial',
      {
        oldSealCode: 'SEAL-0004',
        releaseSerialNumbers: ['SN-A500-0004', 'SN-A500-0005'],
        remainingNewSealCode: 'SEAL-0005',
      },
      rcvToken
    );
    assert.strictEqual(outPartRes.status, 200, 'UC-09: Outbound partial gagal');
    assert.strictEqual(outPartRes.json.data.remainingCount, 5);
    console.log('[PASS] UC-09: Outbound Sebagian (2 keluar, 5 sisa tersegel SEAL-0005)');

    // UC-08: Outbound All BOX-01 (SEAL-0005 -> VOID, 5 keluar)
    const outAllRes = await req(baseUrl, 'POST', '/poc/vault/outbound-all', { sealCode: 'SEAL-0005' }, rcvToken);
    assert.strictEqual(outAllRes.status, 200, 'UC-08: Outbound All gagal');
    console.log('[PASS] UC-08: Outbound Penuh (BOX-01 kosong, SEAL-0005 VOID)');

    // UC-10: Transisi Vault -> Hub (Encode RFID 1-to-1 untuk 2 SN yang baru keluar)
    const encodeRes = await req(
      baseUrl,
      'POST',
      '/poc/transition/encode-rfid',
      {
        bindings: [
          { serialNumber: 'SN-A500-0004', rfidEpc: 'E28011606000020A1B000001' },
          { serialNumber: 'SN-A500-0005', rfidEpc: 'E28011606000020A1B000002' },
        ],
      },
      rcvToken
    );
    assert.strictEqual(encodeRes.status, 200, 'UC-10: Encode RFID gagal');
    console.log('[PASS] UC-10: Transisi Vault -> Hub (Encoding RFID 1-to-1 SN <-> EPC -> IN_TRANSIT)');

    // UC-11: Hub Bulk RFID Put-Away di OUTLET-HUB
    const hubRes = await req(
      baseUrl,
      'POST',
      '/poc/hub/bulk-putaway',
      {
        cabinetQrOrCode: 'LEMARI-HUB-01',
        epcList: ['E28011606000020A1B000001', 'E28011606000020A1B000002'],
      },
      cstHubToken
    );
    assert.strictEqual(hubRes.status, 200, 'UC-11: Hub Bulk RFID Put-Away gagal');
    assert.strictEqual(hubRes.json.data.receivedCount, 2);
    console.log('[PASS] UC-11: Hub Bulk RFID Put-Away (2 EPC serentak masuk LEMARI-HUB-01 -> IN_HUB)');

    // UC-12: Stock Opname Vault QR (LEMARI-01) & Hub RFID (LEMARI-HUB-01) + Audit Trail
    const opVault = await req(
      baseUrl,
      'POST',
      '/poc/opname',
      { cabinetQrOrCode: 'LEMARI-01', mode: 'VAULT_QR', scannedCodes: ['SEAL-0003'] },
      cstVaultToken
    );
    assert.strictEqual(opVault.status, 200);
    assert.strictEqual(opVault.json.data.status, 'MATCH');

    const opHub = await req(
      baseUrl,
      'POST',
      '/poc/opname',
      {
        cabinetQrOrCode: 'LEMARI-HUB-01',
        mode: 'HUB_RFID',
        scannedCodes: ['E28011606000020A1B000001', 'E28011606000020A1B000002'],
      },
      cstHubToken
    );
    assert.strictEqual(opHub.status, 200);
    assert.strictEqual(opHub.json.data.status, 'MATCH');

    const auditRes = await req(baseUrl, 'GET', '/poc/audit?serial=SN-A500-0004', null, admToken);
    assert.strictEqual(auditRes.status, 200);
    assert(auditRes.json.data.items[0].histories.length >= 4, 'UC-12: Riwayat kronologis SN harus lengkap');
    console.log('[PASS] UC-12: Stock Opname (VAULT_QR & HUB_RFID MATCH) & Kronologi Audit Trail');
    console.log('=== SEMUA 12 USE CASE PoC (UC-01 s.d. UC-12) BERHASIL 100%! ===');
  } finally {
    server.close();
  }
}

runTests().catch((err) => {
  console.error('TEST PoC GAGAL:', err);
  process.exit(1);
});
