const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const upload = require('../middleware/upload');
const { getSupabase, mapRow } = require('../config/supabase');

const DATA_FILE = path.join(__dirname, '..', 'data', 'products.json');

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

const saveProductsToFile = (products) => {
  try {
    const dir = path.dirname(DATA_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(products, null, 2), 'utf-8');
  } catch (e) {
    console.warn('[Products File] Write error:', e.message);
  }
};

const parseActiveFlag = (val, defaultVal = true) => {
  if (val === undefined || val === null) return defaultVal;
  return !(
    val === false ||
    val === 'false' ||
    val === 0 ||
    val === '0' ||
    val === 'off'
  );
};

// GET / - List all products
router.get('/', async (req, res) => {
  const { category, search, page = 1, limit = 50 } = req.query;
  const supabase = getSupabase();

  if (supabase) {
    try {
      let query = supabase
        .from('products')
        .select('*')
        .order('createdAt', { ascending: false });

      if (category && category !== 'Semua') query = query.eq('category', category);
      if (search) query = query.ilike('name', `%${search}%`);

      const { data, error } = await query;
      if (error) throw error;

      const mapped = (data || []).map(mapRow);
      return res.json({
        success: true,
        data: mapped,
        pagination: {
          total: mapped.length,
          page: parseInt(page),
          limit: parseInt(limit),
          totalPages: Math.ceil(mapped.length / parseInt(limit)) || 1,
        },
      });
    } catch (err) {
      console.warn('[Products Supabase] Query error, fallback to file:', err.message);
    }
  }

  let list = loadProductsFromFile();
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
  const supabase = getSupabase();
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('products')
        .select('*')
        .eq('id', req.params.id)
        .single();

      if (!error && data) {
        return res.json({ success: true, data: mapRow(data) });
      }
    } catch (err) {}
  }

  const list = loadProductsFromFile();
  const found = list.find((p) => String(p._id) === String(req.params.id));
  if (found) return res.json({ success: true, data: found });

  res.status(404).json({ success: false, message: 'Produk tidak ditemukan' });
});

// POST / - Create product
router.post('/', upload.single('image'), async (req, res) => {
  try {
    const body = { ...req.body };
    let image = body.image || '';
    if (req.file) {
      image = `/uploads/${req.file.filename}`;
    }

    let sizes = ['S', 'M', 'L', 'XL'];
    if (Array.isArray(body.sizes)) {
      sizes = body.sizes;
    } else if (typeof body.sizes === 'string' && body.sizes.trim()) {
      sizes = body.sizes.split(',').map((s) => s.trim());
    }

    const id = 'prod_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    const newRow = {
      id,
      name: body.name || 'Produk Baru',
      description: body.description || '',
      price: Number(body.price) || 0,
      category: body.category || 'Kaos',
      image,
      stock: Number(body.stock) || 0,
      sizes,
      rating: Number(body.rating) || 5.0,
      sold: Number(body.sold) || 0,
      isActive: parseActiveFlag(body.isActive, true),
      createdAt: new Date().toISOString(),
    };

    const supabase = getSupabase();
    if (supabase) {
      const { data, error } = await supabase
        .from('products')
        .insert([newRow])
        .select()
        .single();

      if (error) throw new Error(error.message);
      const saved = mapRow(data);
      return res.status(201).json({ success: true, data: saved });
    }

    const newProd = mapRow(newRow);
    const list = loadProductsFromFile();
    saveProductsToFile([newProd, ...list]);
    res.status(201).json({ success: true, data: newProd });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// PUT /:id - Update product
router.put('/:id', upload.single('image'), async (req, res) => {
  try {
    const body = { ...req.body };
    const updateData = {};

    if (body.name !== undefined) updateData.name = body.name;
    if (body.description !== undefined) updateData.description = body.description;
    if (body.price !== undefined) updateData.price = Number(body.price);
    if (body.category !== undefined) updateData.category = body.category;
    if (body.stock !== undefined) updateData.stock = Number(body.stock);
    if (req.file) {
      updateData.image = `/uploads/${req.file.filename}`;
    } else if (body.image !== undefined) {
      updateData.image = body.image;
    }
    if (body.sizes !== undefined) {
      updateData.sizes = Array.isArray(body.sizes)
        ? body.sizes
        : String(body.sizes).split(',').map((s) => s.trim());
    }
    if (body.isActive !== undefined) {
      updateData.isActive = parseActiveFlag(body.isActive, true);
    }

    const supabase = getSupabase();
    if (supabase) {
      const { data, error } = await supabase
        .from('products')
        .update(updateData)
        .eq('id', req.params.id)
        .select()
        .single();

      if (!error && data) {
        return res.json({ success: true, data: mapRow(data) });
      }
    }

    const list = loadProductsFromFile();
    const idx = list.findIndex((p) => String(p._id) === String(req.params.id));
    if (idx !== -1) {
      list[idx] = { ...list[idx], ...updateData };
      saveProductsToFile(list);
      return res.json({ success: true, data: list[idx] });
    }

    res.status(404).json({ success: false, message: 'Produk tidak ditemukan' });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// DELETE /:id - Delete product
router.delete('/:id', async (req, res) => {
  try {
    const supabase = getSupabase();
    if (supabase) {
      const { error } = await supabase
        .from('products')
        .delete()
        .eq('id', req.params.id);

      if (error) throw new Error(error.message);
    }

    const list = loadProductsFromFile();
    const filtered = list.filter((p) => String(p._id) !== String(req.params.id));
    saveProductsToFile(filtered);

    res.json({ success: true, message: 'Produk berhasil dihapus' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
