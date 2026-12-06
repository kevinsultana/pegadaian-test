const express = require('express');
const authRoutes = require('./auth.routes');
const pocRoutes = require('./poc.routes');

const router = express.Router();

// Health Check
router.get('/health', (req, res) => {
  res.json({
    status: 'ONLINE',
    service: 'Pegadaian PoC Digital Storage Vault API (Vault QR & Hub RFID)',
    version: 'PoC-1.0',
    timestamp: new Date().toISOString(),
  });
});

// Authentication (UC-01)
router.use('/auth', authRoutes);

// End-to-End PoC Endpoints (UC-01 s.d. UC-12)
router.use('/poc', pocRoutes);

module.exports = router;
