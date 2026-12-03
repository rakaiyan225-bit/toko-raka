const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const path = require('path');
const fs = require('fs');
const Order = require('../models/Order');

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

  // 1. Coba dari MongoDB jika terkoneksi
  if (mongoose.connection.readyState === 1) {
    try {
      const query = {};
      if (status && status !== 'Semua') query.status = status;
      if (search) {
        query.$or = [
          { orderId: { $regex: search, $options: 'i' } },
          { 'customer.name': { $regex: search, $options: 'i' } },
        ];
      }
      const skip = (parseInt(page) - 1) * parseInt(limit);
      const total = await Order.countDocuments(query);
      const orders = await Order.find(query)
        .populate('items.product', 'name image price')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit));

      if (orders.length > 0) {
        return res.json({
          success: true,
          data: orders,
          pagination: {
            total,
            page: parseInt(page),
            limit: parseInt(limit),
            totalPages: Math.ceil(total / parseInt(limit)),
          },
        });
      }
    } catch (err) {
      console.warn('[Orders] DB query error, fallback to file:', err.message);
    }
  }

  // 2. Fallback ke File JSON permanen
  let list = loadOrdersFromFile();
  if (status && status !== 'Semua') list = list.filter((o) => o.status === status);
  if (search) {
    list = list.filter(
      (o) =>
        (o.orderId && o.orderId.toLowerCase().includes(search.toLowerCase())) ||
        (o.customer?.name && o.customer.name.toLowerCase().includes(search.toLowerCase()))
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
  if (mongoose.connection.readyState === 1) {
    try {
      const order = await Order.findById(req.params.id).populate('items.product');
      if (order) return res.json({ success: true, data: order });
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
    let createdOrder = null;

    if (mongoose.connection.readyState === 1) {
      try {
        createdOrder = await Order.create(req.body);
      } catch (dbErr) {
        console.warn('[Orders DB Create error]:', dbErr.message);
      }
    }

    const randomNum = Math.floor(10000 + Math.random() * 90000);
    const newOrder = createdOrder
      ? createdOrder.toObject()
      : {
          _id: 'ord_' + Date.now(),
          orderId: req.body.orderId || ('#CLD' + randomNum),
          ...req.body,
          status: req.body.status || 'Diproses',
          createdAt: new Date().toISOString(),
        };

    // Selalu simpan ke File JSON permanen
    const list = loadOrdersFromFile();
    const updated = [newOrder, ...list.filter((o) => o.orderId !== newOrder.orderId)];
    saveOrdersToFile(updated);

    res.status(201).json({ success: true, data: newOrder });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// PUT /:id/status - Update order status
router.put('/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    if (mongoose.connection.readyState === 1) {
      try {
        await Order.findByIdAndUpdate(req.params.id, { status }, { new: true });
      } catch (e) {}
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
    if (mongoose.connection.readyState === 1) {
      try {
        await Order.findByIdAndDelete(req.params.id);
      } catch (e) {}
    }

    const list = loadOrdersFromFile();
    const filtered = list.filter((o) => o._id !== req.params.id && o.orderId !== req.params.id);
    saveOrdersToFile(filtered);

    res.json({ success: true, message: 'Pesanan berhasil dihapus' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
