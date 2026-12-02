const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const { getSupabase, mapRow } = require('../config/supabase');

const ORDERS_FILE = path.join(__dirname, '..', 'data', 'orders.json');

const loadOrdersFromFile = () => {
  try {
    if (fs.existsSync(ORDERS_FILE)) {
      const content = fs.readFileSync(ORDERS_FILE, 'utf-8');
      return JSON.parse(content || '[]');
    }
  } catch (e) {
    console.warn('[Orders File] Read error:', e.message);
  }
  return [];
};

const saveOrdersToFile = (orders) => {
  try {
    const dir = path.dirname(ORDERS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(ORDERS_FILE, JSON.stringify(orders, null, 2), 'utf-8');
  } catch (e) {
    console.warn('[Orders File] Write error:', e.message);
  }
};

// GET / - List all orders
router.get('/', async (req, res) => {
  const { status, search, page = 1, limit = 50 } = req.query;
  const supabase = getSupabase();

  if (supabase) {
    try {
      let query = supabase
        .from('orders')
        .select('*')
        .order('createdAt', { ascending: false });

      if (status && status !== 'Semua') query = query.eq('status', status);

      const { data, error } = await query;
      if (error) throw error;

      let mapped = (data || []).map(mapRow);
      if (search) {
        const q = search.toLowerCase();
        mapped = mapped.filter(
          (o) =>
            (o.orderId && o.orderId.toLowerCase().includes(q)) ||
            (o.customer?.name && o.customer.name.toLowerCase().includes(q))
        );
      }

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
      console.warn('[Orders Supabase] Query error, fallback to file:', err.message);
    }
  }

  let list = loadOrdersFromFile();
  if (status && status !== 'Semua') list = list.filter((o) => o.status === status);
  if (search) {
    const q = search.toLowerCase();
    list = list.filter(
      (o) =>
        (o.orderId && o.orderId.toLowerCase().includes(q)) ||
        (o.customer?.name && o.customer.name.toLowerCase().includes(q))
    );
  }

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

// GET /:id - Single order
router.get('/:id', async (req, res) => {
  const supabase = getSupabase();
  if (supabase) {
    try {
      const { data } = await supabase
        .from('orders')
        .select('*')
        .or(`id.eq.${req.params.id},orderId.eq.${req.params.id}`)
        .limit(1)
        .single();

      if (data) return res.json({ success: true, data: mapRow(data) });
    } catch (err) {}
  }

  const list = loadOrdersFromFile();
  const found = list.find((o) => o._id === req.params.id || o.orderId === req.params.id);
  if (found) return res.json({ success: true, data: found });
  res.status(404).json({ success: false, message: 'Pesanan tidak ditemukan' });
});

// POST / - Create order
router.post('/', async (req, res) => {
  try {
    const randomNum = Math.floor(10000 + Math.random() * 90000);
    const id = 'ord_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    const orderId = req.body.orderId || '#CLD' + randomNum;

    const newRow = {
      id,
      orderId,
      customer: req.body.customer || {},
      items: req.body.items || [],
      totalAmount: Number(req.body.totalAmount) || 0,
      shippingCost: Number(req.body.shippingCost) || 0,
      paymentMethod: req.body.paymentMethod || 'WhatsApp',
      status: req.body.status || 'Diproses',
      createdAt: req.body.createdAt || new Date().toISOString(),
    };

    const supabase = getSupabase();
    if (supabase) {
      const { data, error } = await supabase
        .from('orders')
        .insert([newRow])
        .select()
        .single();

      if (error) throw new Error(error.message);

      // Sinkronkan pelanggan ke tabel customers di Supabase
      try {
        const cust = newRow.customer || {};
        if (cust.name) {
          const { data: existingCusts } = await supabase
            .from('customers')
            .select('*')
            .eq('phone', cust.phone || '-')
            .limit(1);

          if (existingCusts && existingCusts.length > 0) {
            const c = existingCusts[0];
            await supabase
              .from('customers')
              .update({
                totalOrders: (c.totalOrders || 0) + 1,
                totalSpent: Number(c.totalSpent || 0) + newRow.totalAmount,
              })
              .eq('id', c.id);
          } else {
            await supabase.from('customers').insert([
              {
                id: 'cust_' + Date.now(),
                name: cust.name,
                email: cust.email || '-',
                phone: cust.phone || '-',
                totalOrders: 1,
                totalSpent: newRow.totalAmount,
                status: 'Aktif',
                createdAt: new Date().toISOString(),
              },
            ]);
          }
        }
      } catch (custErr) {}

      return res.status(201).json({ success: true, data: mapRow(data) });
    }

    const newOrder = mapRow(newRow);
    const list = loadOrdersFromFile();
    saveOrdersToFile([newOrder, ...list.filter((o) => o.orderId !== newOrder.orderId)]);
    res.status(201).json({ success: true, data: newOrder });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// PUT /:id/status - Update order status
router.put('/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    const supabase = getSupabase();

    if (supabase) {
      const { data, error } = await supabase
        .from('orders')
        .update({ status })
        .or(`id.eq.${req.params.id},orderId.eq.${req.params.id}`)
        .select()
        .single();

      if (!error && data) {
        return res.json({ success: true, data: mapRow(data) });
      }
    }

    const list = loadOrdersFromFile();
    const idx = list.findIndex(
      (o) => o._id === req.params.id || o.orderId === req.params.id
    );
    if (idx !== -1) {
      list[idx].status = status;
      saveOrdersToFile(list);
      return res.json({ success: true, data: list[idx] });
    }

    res.status(404).json({ success: false, message: 'Pesanan tidak ditemukan' });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// DELETE /:id - Delete order
router.delete('/:id', async (req, res) => {
  try {
    const supabase = getSupabase();
    if (supabase) {
      await supabase
        .from('orders')
        .delete()
        .or(`id.eq.${req.params.id},orderId.eq.${req.params.id}`);
    }

    const list = loadOrdersFromFile();
    const filtered = list.filter(
      (o) => o._id !== req.params.id && o.orderId !== req.params.id
    );
    saveOrdersToFile(filtered);

    res.json({ success: true, message: 'Pesanan berhasil dihapus' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
