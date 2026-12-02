const express = require('express');
const router = express.Router();
const { getSupabase, mapRow } = require('../config/supabase');

let inMemoryCustomers = [];

// GET / - List all customers
router.get('/', async (req, res) => {
  const { search, page = 1, limit = 50 } = req.query;
  const supabase = getSupabase();

  if (supabase) {
    try {
      const [{ data: custRows }, { data: userRows }] = await Promise.all([
        supabase.from('customers').select('*').order('createdAt', { ascending: false }),
        supabase.from('users').select('*').eq('role', 'user').order('createdAt', { ascending: false }),
      ]);

      const customerMap = new Map();
      (custRows || []).forEach((c) => {
        const key = (c.email && c.email !== '-' ? c.email : c.phone || c.id).toLowerCase();
        customerMap.set(key, mapRow(c));
      });

      (userRows || []).forEach((u) => {
        const key = (u.email || u.id).toLowerCase();
        if (!customerMap.has(key)) {
          customerMap.set(key, {
            _id: u.id,
            name: u.name,
            email: u.email,
            phone: u.phone || '-',
            totalOrders: 0,
            totalSpent: 0,
            status: 'Aktif',
            createdAt: u.createdAt,
          });
        }
      });

      const merged = Array.from(customerMap.values());
      const filtered = search
        ? merged.filter(
            (c) =>
              c.name.toLowerCase().includes(search.toLowerCase()) ||
              c.email.toLowerCase().includes(search.toLowerCase()) ||
              (c.phone && c.phone.includes(search))
          )
        : merged;

      return res.json({
        success: true,
        data: filtered,
        pagination: {
          total: filtered.length,
          page: parseInt(page),
          limit: parseInt(limit),
          totalPages: Math.ceil(filtered.length / parseInt(limit)) || 1,
        },
      });
    } catch (err) {
      console.warn('[Customers Supabase] Using fallback:', err.message);
    }
  }

  let list = [...inMemoryCustomers];
  if (search) {
    list = list.filter(
      (c) =>
        c.name.toLowerCase().includes(search.toLowerCase()) ||
        c.email.toLowerCase().includes(search.toLowerCase()) ||
        c.phone.includes(search)
    );
  }

  res.json({
    success: true,
    data: list,
    pagination: {
      total: list.length,
      page: 1,
      limit: 10,
      totalPages: 1,
    },
  });
});

// GET /:id - Single customer
router.get('/:id', async (req, res) => {
  const supabase = getSupabase();
  if (supabase) {
    try {
      const { data } = await supabase
        .from('customers')
        .select('*')
        .eq('id', req.params.id)
        .single();
      if (data) return res.json({ success: true, data: mapRow(data) });
    } catch (err) {}
  }

  const found = inMemoryCustomers.find((c) => c._id === req.params.id);
  if (found) return res.json({ success: true, data: found });
  res.status(404).json({ success: false, message: 'Pelanggan tidak ditemukan' });
});

// POST / - Create customer
router.post('/', async (req, res) => {
  try {
    const id = 'cust_' + Date.now();
    const newRow = {
      id,
      name: req.body.name || 'Pelanggan',
      email: req.body.email || '-',
      phone: req.body.phone || '-',
      totalOrders: Number(req.body.totalOrders) || 0,
      totalSpent: Number(req.body.totalSpent) || 0,
      status: req.body.status || 'Aktif',
      createdAt: new Date().toISOString(),
    };

    const supabase = getSupabase();
    if (supabase) {
      const { data, error } = await supabase
        .from('customers')
        .insert([newRow])
        .select()
        .single();
      if (error) throw new Error(error.message);
      return res.status(201).json({ success: true, data: mapRow(data) });
    }

    const created = mapRow(newRow);
    inMemoryCustomers.unshift(created);
    res.status(201).json({ success: true, data: created });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// PUT /:id/status - Toggle status
router.put('/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    const supabase = getSupabase();
    if (supabase) {
      const { data } = await supabase
        .from('customers')
        .update({ status })
        .eq('id', req.params.id)
        .select()
        .single();
      if (data) return res.json({ success: true, data: mapRow(data) });
    }

    const found = inMemoryCustomers.find((c) => c._id === req.params.id);
    if (found) {
      found.status = status;
      return res.json({ success: true, data: found });
    }
    res.status(404).json({ success: false, message: 'Pelanggan tidak ditemukan' });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

module.exports = router;
