const express = require('express');
const authRoutes = require('./auth.routes');
const wmsRoutes = require('./wms.routes');

const router = express.Router();

router.get('/health', (req, res) => {
  res.json({
    status: 'ONLINE',
    service: 'Pegadaian WMS-PGD MVP v4.0 API',
    version: 'v4.0-MVP',
    timestamp: new Date().toISOString(),
  });
});

router.use('/auth', authRoutes);
router.use('/wms', wmsRoutes);

module.exports = router;
