const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const path = require('path');
const fs = require('fs');
const Product = require('../models/Product');
const upload = require('../middleware/upload');

const DATA_FILE = path.join(__dirname, '..', 'data', 'products.json');

// Helper untuk membaca dari file JSON permanen
const loadProductsFromFile = () => {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const content = fs.readFileSync(DATA_FILE, 'utf-8');
      return JSON.parse(content || '[]');
    }
  } catch (e) {
    console.warn('[Products File] Read error:', e.message);
  }
  return [];
};

// Helper untuk menyimpan ke file JSON permanen
const saveProductsToFile = (products) => {
  try {
    const dir = path.dirname(DATA_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(products, null, 2), 'utf-8');
  } catch (e) {
    console.warn('[Products File] Write error:', e.message);
  }
};

// GET / - List all products
router.get('/', async (req, res) => {
  const { category, search, page = 1, limit = 50 } = req.query;

  // 1. Coba dari MongoDB jika koneksi aktif
  if (mongoose.connection.readyState === 1) {
    try {
      const query = {};
      if (category && category !== 'Semua') query.category = category;
      if (search) query.name = { $regex: search, $options: 'i' };

      const skip = (parseInt(page) - 1) * parseInt(limit);
      const total = await Product.countDocuments(query);
      const products = await Product.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit));

      // Jika MongoDB ada isinya, kembalikan data MongoDB
      if (products.length > 0) {
        return res.json({
          success: true,
          data: products,
          pagination: {
            total,
            page: parseInt(page),
            limit: parseInt(limit),
            totalPages: Math.ceil(total / parseInt(limit)),
          },
        });
      }
    } catch (err) {
      console.warn('[Products] DB query error, fallback to file:', err.message);
    }
  }

  // 2. Fallback ke File JSON permanen (Data tidak akan pernah hilang meski refresh/server restart/buka di HP!)
  let list = loadProductsFromFile();

  // Sinkronkan ke MongoDB di background jika MongoDB terkoneksi
  if (mongoose.connection.readyState === 1 && list.length > 0) {
    Product.countDocuments().then(async (count) => {
      if (count === 0) {
        try {
          await Product.insertMany(list);
          console.log(`✅ [MongoDB Auto-Sync] ${list.length} produk disinkronkan ke MongoDB Atlas`);
        } catch (e) {}
      }
    }).catch(() => {});
  }

  if (category && category !== 'Semua') list = list.filter((p) => p.category === category);
  if (search) list = list.filter((p) => p.name.toLowerCase().includes(search.toLowerCase()));

  res.json({
    success: true,
    data: list,
    pagination: {
      total: list.length,
      page: 1,
      limit: parseInt(limit),
      totalPages: 1,
    },
  });
});

// GET /:id - Single product
router.get('/:id', async (req, res) => {
  if (mongoose.connection.readyState === 1) {
    try {
      const product = await Product.findById(req.params.id);
      if (product) return res.json({ success: true, data: product });
    } catch (err) {}
  }

  const list = loadProductsFromFile();
  const found = list.find((p) => p._id === req.params.id);
  if (found) return res.json({ success: true, data: found });

  res.status(404).json({ success: false, message: 'Produk tidak ditemukan' });
});

// POST / - Create product
router.post('/', upload.single('image'), async (req, res) => {
  try {
    const productData = { ...req.body };
    if (req.file) {
      productData.image = `/uploads/${req.file.filename}`;
    } else if (req.body.image) {
      productData.image = req.body.image;
    }
    if (productData.sizes && typeof productData.sizes === 'string') {
      productData.sizes = productData.sizes.split(',').map((s) => s.trim());
    }

    const isProductActive = !(
      productData.isActive === false ||
      productData.isActive === 'false' ||
      productData.isActive === 0 ||
      productData.isActive === '0' ||
      productData.isActive === 'off'
    );
    productData.isActive = isProductActive;

    let createdProduct = null;

    if (mongoose.connection.readyState === 1) {
      try {
        createdProduct = await Product.create(productData);
      } catch (dbErr) {
        console.warn('[Products DB Create error]:', dbErr.message);
      }
    }

    const newProd = createdProduct
      ? createdProduct.toObject()
      : {
          _id: 'prod_' + Date.now(),
          ...productData,
          rating: 5.0,
          sold: 0,
          isActive: isProductActive,
          createdAt: new Date().toISOString(),
        };

    // Selalu simpan ke File JSON permanen agar tidak hilang di perangkat lain
    const list = loadProductsFromFile();
    const updated = [newProd, ...list.filter((p) => p._id !== newProd._id)];
    saveProductsToFile(updated);

    res.status(201).json({ success: true, data: newProd });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// PUT /:id - Update product
router.put('/:id', upload.single('image'), async (req, res) => {
  try {
    const updateData = { ...req.body };
    if (req.file) {
      updateData.image = `/uploads/${req.file.filename}`;
    } else if (req.body.image) {
      updateData.image = req.body.image;
    }
    if (updateData.sizes && typeof updateData.sizes === 'string') {
      updateData.sizes = updateData.sizes.split(',').map((s) => s.trim());
    }

    if (updateData.isActive !== undefined) {
      updateData.isActive = !(
        updateData.isActive === false ||
        updateData.isActive === 'false' ||
        updateData.isActive === 0 ||
        updateData.isActive === '0' ||
        updateData.isActive === 'off'
      );
    }

    let updatedDoc = null;
    if (mongoose.connection.readyState === 1) {
      try {
        updatedDoc = await Product.findByIdAndUpdate(req.params.id, updateData, { new: true });
      } catch (e) {}
    }

    const list = loadProductsFromFile();
    const idx = list.findIndex((p) => String(p._id) === String(req.params.id));
    if (idx !== -1) {
      list[idx] = { ...list[idx], ...updateData };
      saveProductsToFile(list);
      return res.json({ success: true, data: updatedDoc || list[idx] });
    }

    if (updatedDoc) {
      return res.json({ success: true, data: updatedDoc });
    }

    res.status(404).json({ success: false, message: 'Produk tidak ditemukan' });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// DELETE /:id - Delete product
router.delete('/:id', async (req, res) => {
  try {
    if (mongoose.connection.readyState === 1) {
      try {
        await Product.findByIdAndDelete(req.params.id);
      } catch (e) {}
    }

    const list = loadProductsFromFile();
    const filtered = list.filter((p) => p._id !== req.params.id);
    saveProductsToFile(filtered);

    res.json({ success: true, message: 'Produk berhasil dihapus' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
