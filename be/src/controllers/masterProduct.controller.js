const prisma = require('../config/prisma');
const { sendSuccess, sendError } = require('../utils/response');

/**
 * GET /api/master/products — Daftar Master Produk (A/B/C) beserta SkuMaster
 */
const getAllProducts = async (req, res) => {
  try {
    const products = await prisma.product.findMany({
      include: {
        skus: {
          orderBy: { nominalWeight: 'asc' },
        },
        _count: {
          select: { items: true, cabinets: true },
        },
      },
      orderBy: { code: 'asc' },
    });

    return sendSuccess(
      res,
      { products },
      'Daftar Master Produk & SKU berhasil diambil'
    );
  } catch (err) {
    console.error('getAllProducts error:', err);
    return sendError(res, 'Gagal mengambil Master Produk & SKU', 500);
  }
};

/**
 * POST /api/master/products
 */
const createProduct = async (req, res) => {
  try {
    const { code, name, brandName = '', vendorName, vendorCode, authorizedPickers } = req.body;
    if (!code || !name || !vendorName) {
      return sendError(res, 'code, name, dan vendorName wajib diisi', 400);
    }

    const prodCode = String(code).trim().toUpperCase();
    const existing = await prisma.product.findUnique({ where: { code: prodCode } });
    if (existing) {
      return sendError(res, `Produk ${prodCode} sudah terdaftar`, 409);
    }

    const created = await prisma.product.create({
      data: {
        code: prodCode,
        name: name.trim(),
        brandName: String(brandName || '').trim().toUpperCase(),
        vendorName: vendorName.trim(),
        vendorCode: vendorCode || null,
        authorizedPickers: authorizedPickers || null,
      },
    });

    return sendSuccess(res, created, `Master Produk ${prodCode} berhasil dibuat`, 201);
  } catch (err) {
    return sendError(res, 'Gagal membuat Master Produk', 500);
  }
};

/**
 * PUT /api/master/products/:code
 */
const updateProduct = async (req, res) => {
  try {
    const { code } = req.params;
    const { name, brandName, vendorName, vendorCode, authorizedPickers, isActive } = req.body;
    const prodCode = String(code).trim().toUpperCase();

    const existing = await prisma.product.findUnique({ where: { code: prodCode } });
    if (!existing) return sendError(res, `Produk ${prodCode} tidak ditemukan`, 404);

    const updated = await prisma.product.update({
      where: { code: prodCode },
      data: {
        ...(name !== undefined ? { name: name.trim() } : {}),
        ...(brandName !== undefined ? { brandName: String(brandName).trim().toUpperCase() } : {}),
        ...(vendorName !== undefined ? { vendorName: vendorName.trim() } : {}),
        ...(vendorCode !== undefined ? { vendorCode } : {}),
        ...(authorizedPickers !== undefined ? { authorizedPickers } : {}),
        ...(isActive !== undefined ? { isActive: Boolean(isActive) } : {}),
      },
    });

    return sendSuccess(res, updated, `Master Produk ${prodCode} diperbarui`);
  } catch (err) {
    return sendError(res, 'Gagal memperbarui Master Produk', 500);
  }
};

/**
 * DELETE /api/master/products/:code
 */
const deleteProduct = async (req, res) => {
  try {
    const prodCode = String(req.params.code).trim().toUpperCase();
    const existing = await prisma.product.findUnique({
      where: { code: prodCode },
      include: { _count: { select: { skus: true, items: true, cabinets: true } } },
    });
    if (!existing) return sendError(res, `Produk ${prodCode} tidak ditemukan`, 404);
    if (existing._count.skus > 0 || existing._count.items > 0 || existing._count.cabinets > 0) {
      return sendError(res, `Produk ${prodCode} masih terhubung ke SKU/Lemari/Stok dan tidak dapat dihapus`, 400);
    }
    await prisma.product.delete({ where: { code: prodCode } });
    return sendSuccess(res, null, `Produk ${prodCode} berhasil dihapus`);
  } catch (err) {
    return sendError(res, 'Gagal menghapus Produk', 500);
  }
};

/**
 * POST /api/master/skus (MD-004 & MD-005)
 */
const createSku = async (req, res) => {
  try {
    const {
      code,
      name,
      productCode,
      nominalWeight,
      weightTolerance,
      purity = '999.9',
      purityTolerance = 0.0,
      abcClass = 'B',
    } = req.body;

    if (!code || !name || !productCode || !nominalWeight || Number(nominalWeight) <= 0 || !purity) {
      return sendError(
        res,
        'Field wajib SKU (MD-005): code, name, productCode, nominalWeight (> 0), dan purity wajib diisi',
        400
      );
    }

    const skuCode = String(code).trim().toUpperCase();
    const prodCode = String(productCode).trim().toUpperCase();

    const [existingSku, product] = await Promise.all([
      prisma.skuMaster.findUnique({ where: { code: skuCode } }),
      prisma.product.findUnique({ where: { code: prodCode } }),
    ]);

    if (existingSku) return sendError(res, `SKU ${skuCode} sudah terdaftar`, 409);
    if (!product) return sendError(res, `Produk ${prodCode} tidak ditemukan`, 404);

    const weightNum = Number(nominalWeight);
    const defaultTol = weightNum <= 100 ? 0.01 : 0.05;

    const created = await prisma.skuMaster.create({
      data: {
        code: skuCode,
        name: name.trim(),
        productCode: prodCode,
        nominalWeight: weightNum,
        weightTolerance: weightTolerance !== undefined ? Number(weightTolerance) : defaultTol,
        purity: String(purity),
        purityTolerance: Number(purityTolerance),
        abcClass: String(abcClass).toUpperCase(),
      },
    });

    return sendSuccess(res, created, `SKU ${skuCode} berhasil dibuat`, 201);
  } catch (err) {
    return sendError(res, 'Gagal membuat SKU', 500);
  }
};

/**
 * PUT /api/master/skus/:code (MD-004: blokir ubah productCode jika SKU sudah memiliki stok)
 */
const updateSku = async (req, res) => {
  try {
    const { code } = req.params;
    const { name, productCode, nominalWeight, weightTolerance, purity, abcClass, isActive } = req.body;
    const skuCode = String(code).trim().toUpperCase();

    const existing = await prisma.skuMaster.findUnique({
      where: { code: skuCode },
      include: { _count: { select: { items: true } } },
    });
    if (!existing) return sendError(res, `SKU ${skuCode} tidak ditemukan`, 404);

    if (productCode && String(productCode).trim().toUpperCase() !== existing.productCode && existing._count.items > 0) {
      return sendError(
        res,
        `Perubahan produk ditolak (MD-004): SKU ${skuCode} sudah memiliki ${existing._count.items} keping stok terdaftar`,
        400
      );
    }

    const updated = await prisma.skuMaster.update({
      where: { code: skuCode },
      data: {
        ...(name !== undefined ? { name: name.trim() } : {}),
        ...(productCode !== undefined ? { productCode: String(productCode).trim().toUpperCase() } : {}),
        ...(nominalWeight !== undefined ? { nominalWeight: Number(nominalWeight) } : {}),
        ...(weightTolerance !== undefined ? { weightTolerance: Number(weightTolerance) } : {}),
        ...(purity !== undefined ? { purity: String(purity) } : {}),
        ...(abcClass !== undefined ? { abcClass: String(abcClass).toUpperCase() } : {}),
        ...(isActive !== undefined ? { isActive: Boolean(isActive) } : {}),
      },
    });

    return sendSuccess(res, updated, `SKU ${skuCode} berhasil diperbarui`);
  } catch (err) {
    return sendError(res, 'Gagal memperbarui SKU', 500);
  }
};

const deleteSku = async (req, res) => {
  try {
    const skuCode = String(req.params.code).trim().toUpperCase();
    const existing = await prisma.skuMaster.findUnique({
      where: { code: skuCode },
      include: { _count: { select: { items: true } } },
    });
    if (!existing) return sendError(res, `SKU ${skuCode} tidak ditemukan`, 404);
    if (existing._count.items > 0) {
      return sendError(res, `SKU ${skuCode} sudah memiliki stok terdaftar dan tidak dapat dihapus`, 400);
    }
    await prisma.skuMaster.delete({ where: { code: skuCode } });
    return sendSuccess(res, null, `SKU ${skuCode} berhasil dihapus`);
  } catch (err) {
    return sendError(res, 'Gagal menghapus SKU', 500);
  }
};

module.exports = {
  getAllProducts,
  createProduct,
  updateProduct,
  deleteProduct,
  createSku,
  updateSku,
  deleteSku,
};
