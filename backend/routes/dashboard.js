const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const { getSupabase, mapRow } = require('../config/supabase');

const PRODUCTS_FILE = path.join(__dirname, '..', 'data', 'products.json');
const ORDERS_FILE = path.join(__dirname, '..', 'data', 'orders.json');

const loadProductsFromFile = () => {
  try {
    if (fs.existsSync(PRODUCTS_FILE)) {
      return JSON.parse(fs.readFileSync(PRODUCTS_FILE, 'utf-8') || '[]');
    }
  } catch (e) {}
  return [];
};

const loadOrdersFromFile = () => {
  try {
    if (fs.existsSync(ORDERS_FILE)) {
      return JSON.parse(fs.readFileSync(ORDERS_FILE, 'utf-8') || '[]');
    }
  } catch (e) {}
  return [];
};

// GET /stats - Dashboard statistics
router.get('/stats', async (req, res) => {
  const supabase = getSupabase();

  if (supabase) {
    try {
      const [{ data: prodRows }, { data: ordRows }, { data: custRows }] = await Promise.all([
        supabase.from('products').select('id'),
        supabase.from('orders').select('totalAmount, status, customer'),
        supabase.from('customers').select('id'),
      ]);

      const orders = ordRows || [];
      const diprosesCount = orders.filter((o) => !o.status || o.status === 'Diproses').length;
      const dikirimCount = orders.filter((o) => o.status === 'Dikirim').length;
      const selesaiCount = orders.filter((o) => o.status === 'Selesai').length;
      const totalSales = orders
        .filter((o) => o.status !== 'Dibatalkan')
        .reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);

      return res.json({
        success: true,
        data: {
          totalSales,
          totalOrders: orders.length,
          totalProducts: (prodRows || []).length,
          totalCustomers: (custRows || []).length,
          orderCounts: {
            diproses: diprosesCount,
            dikirim: dikirimCount,
            selesai: selesaiCount,
          },
        },
      });
    } catch (error) {
      console.warn('[Dashboard Stats Supabase Warning]:', error.message);
    }
  }

  // Fallback ke penyimpanan file permanen
  const fileProducts = loadProductsFromFile();
  const fileOrders = loadOrdersFromFile();

  const diprosesCount = fileOrders.filter((o) => !o.status || o.status === 'Diproses').length;
  const dikirimCount = fileOrders.filter((o) => o.status === 'Dikirim').length;
  const selesaiCount = fileOrders.filter((o) => o.status === 'Selesai').length;
  const totalSales = fileOrders
    .filter((o) => o.status !== 'Dibatalkan')
    .reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);

  const customerPhones = new Set();
  fileOrders.forEach((o) => {
    if (o.customer?.phone) customerPhones.add(o.customer.phone);
    else if (o.customer?.name) customerPhones.add(o.customer.name);
  });

  res.json({
    success: true,
    data: {
      totalSales,
      totalOrders: fileOrders.length,
      totalProducts: fileProducts.length,
      totalCustomers: customerPhones.size || 0,
      orderCounts: {
        diproses: diprosesCount,
        dikirim: dikirimCount,
        selesai: selesaiCount,
      },
    },
  });
});

// GET /sales-chart - Monthly sales data for chart (Jan-Sep)
router.get('/sales-chart', async (req, res) => {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep'];
  let orders = [];
  const supabase = getSupabase();

  if (supabase) {
    try {
      const { data } = await supabase.from('orders').select('totalAmount, status, createdAt');
      if (data) orders = data;
    } catch (error) {
      console.warn('[Dashboard Chart Supabase Warning]:', error.message);
    }
  } else {
    orders = loadOrdersFromFile();
  }

  const monthlyTotals = new Array(months.length).fill(0);
  orders.forEach((order) => {
    if (order.status !== 'Dibatalkan') {
      const d = order.createdAt ? new Date(order.createdAt) : new Date();
      const mIdx = d.getMonth();
      if (mIdx >= 0 && mIdx < months.length) {
        monthlyTotals[mIdx] += Number(order.totalAmount) || 0;
      }
    }
  });

  const chartData = months.map((month, index) => ({
    month,
    sales: monthlyTotals[index] || 0,
  }));

  res.json({ success: true, data: chartData });
});

// GET /recent-orders - Last 10 orders
router.get('/recent-orders', async (req, res) => {
  const supabase = getSupabase();

  if (supabase) {
    try {
      const { data } = await supabase
        .from('orders')
        .select('*')
        .order('createdAt', { ascending: false })
        .limit(10);

      if (data) {
        return res.json({ success: true, data: data.map(mapRow) });
      }
    } catch (error) {
      console.warn('[Recent Orders Supabase Warning]:', error.message);
    }
  }

  const fileOrders = loadOrdersFromFile();
  const sorted = [...fileOrders].sort(
    (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
  );

  res.json({ success: true, data: sorted.slice(0, 10) });
});

module.exports = router;
