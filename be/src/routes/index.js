const express = require('express');
const authRoutes = require('./auth.routes');
const hoCabinetRoutes = require('./hoCabinet.routes');
const hoInventoryRoutes = require('./hoInventory.routes');
const hoOrderRoutes = require('./hoOrder.routes');
const hoInboundRoutes = require('./hoInbound.routes');
const outletOrderRoutes = require('./outletOrder.routes');
const outletDashboardRoutes = require('./outletDashboard.routes');
const outletCabinetRoutes = require('./outletCabinet.routes');
const outletInventoryRoutes = require('./outletInventory.routes');
const outletOutboundRoutes = require('./outletOutbound.routes');
const auditRoutes = require('./audit.routes');
const masterRoutes = require('./master.routes');
const traceabilityRoutes = require('./traceability.routes');
const workOrderRoutes = require('./workOrder.routes');
const stockOpnameRoutes = require('./stockOpname.routes');
const reportRoutes = require('./report.routes');
const dashboardRoutes = require('./dashboard.routes');

const router = express.Router();

// Health Check
router.get('/health', (req, res) => {
  res.json({
    status: 'ONLINE',
    service: 'Pegadaian Smart Vault Enterprise API',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
  });
});

// Authentication
router.use('/auth', authRoutes);

// Master Data Management (Users & Locations)
router.use('/master', masterRoutes);

// Head Office (HO) Management
router.use('/ho', hoCabinetRoutes);
router.use('/ho', hoInventoryRoutes);
router.use('/ho/orders', hoOrderRoutes);
router.use('/ho/inbound', hoInboundRoutes);

// Outlet Management
router.use('/outlet/orders', outletOrderRoutes);
router.use('/outlet/dashboard', outletDashboardRoutes);
router.use('/outlet/cabinets', outletCabinetRoutes);
router.use('/outlet/inventory', outletInventoryRoutes);
router.use('/outlet/outbound', outletOutboundRoutes);

// Audit Trail & Logs
router.use('/audit', auditRoutes);

// Traceability & Gold Lifecycle History
router.use('/traceability', traceabilityRoutes);

// Work Order Engine & Emergency Mode (V2.1)
router.use('/work-orders', workOrderRoutes);

// Stock Opname, Reporting & Dashboard Analytics (V2.1)
router.use('/stock-opname', stockOpnameRoutes);
router.use('/reports', reportRoutes);
router.use('/dashboard', dashboardRoutes);

module.exports = router;
