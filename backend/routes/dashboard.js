const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const path = require('path');
const fs = require('fs');
const Product = require('../models/Product');
const Order = require('../models/Order');
const Customer = require('../models/Customer');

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
  let totalProducts = 0;
  let totalOrders = 0;
  let totalCustomers = 0;
  let diprosesCount = 0;
  let dikirimCount = 0;
  let selesaiCount = 0;
  let totalSales = 0;

  if (mongoose.connection.readyState === 1) {
    try {
      totalProducts = await Product.countDocuments();
      totalOrders = await Order.countDocuments();
      totalCustomers = await Customer.countDocuments();

      diprosesCount = await Order.countDocuments({ status: 'Diproses' });
      dikirimCount = await Order.countDocuments({ status: 'Dikirim' });
      selesaiCount = await Order.countDocuments({ status: 'Selesai' });

      const salesAgg = await Order.aggregate([
        { $match: { status: { $ne: 'Dibatalkan' } } },
        { $group: { _id: null, totalSales: { $sum: '$totalAmount' } } },
      ]);
      totalSales = salesAgg.length > 0 ? salesAgg[0].totalSales : 0;

      if (totalOrders > 0 || totalProducts > 0) {
        return res.json({
          success: true,
          data: {
            totalSales,
            totalOrders,
            totalProducts,
            totalCustomers,
            orderCounts: {
              diproses: diprosesCount,
              dikirim: dikirimCount,
              selesai: selesaiCount,
            },
          },
        });
      }
    } catch (error) {
      console.warn('[Dashboard Stats DB Warning]:', error.message);
    }
  }

  // Fallback ke penyimpanan file permanen
  const fileProducts = loadProductsFromFile();
  const fileOrders = loadOrdersFromFile();

  totalProducts = fileProducts.length;
  totalOrders = fileOrders.length;
  diprosesCount = fileOrders.filter((o) => !o.status || o.status === 'Diproses').length;
  dikirimCount = fileOrders.filter((o) => o.status === 'Dikirim').length;
  selesaiCount = fileOrders.filter((o) => o.status === 'Selesai').length;
  totalSales = fileOrders
    .filter((o) => o.status !== 'Dibatalkan')
    .reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);

  const customerPhones = new Set();
  fileOrders.forEach((o) => {
    if (o.customer?.phone) customerPhones.add(o.customer.phone);
    else if (o.customer?.name) customerPhones.add(o.customer.name);
  });
  totalCustomers = customerPhones.size || 0;

  res.json({
    success: true,
    data: {
      totalSales,
      totalOrders,
      totalProducts,
      totalCustomers,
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

  if (mongoose.connection.readyState === 1) {
    try {
      const currentYear = new Date().getFullYear();
      const salesData = await Order.aggregate([
        {
          $match: {
            status: { $ne: 'Dibatalkan' },
            createdAt: {
              $gte: new Date(`${currentYear}-01-01`),
              $lte: new Date(`${currentYear}-12-31`),
            },
          },
        },
        {
          $group: {
            _id: { $month: '$createdAt' },
            total: { $sum: '$totalAmount' },
          },
        },
        { $sort: { _id: 1 } },
      ]);

      if (salesData.length > 0) {
        const chartData = months.map((month, index) => {
          const found = salesData.find((s) => s._id === index + 1);
          return {
            month,
            sales: found ? found.total : 0,
          };
        });
        return res.json({ success: true, data: chartData });
      }
    } catch (error) {
      console.warn('[Dashboard Chart DB Warning]:', error.message);
    }
  }

  // Fallback calculate from file orders
  const fileOrders = loadOrdersFromFile();
  const monthlyTotals = new Array(months.length).fill(0);

  fileOrders.forEach((order) => {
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
  if (mongoose.connection.readyState === 1) {
    try {
      const orders = await Order.find()
        .populate('items.product', 'name image price')
        .sort({ createdAt: -1 })
        .limit(10);

      if (orders.length > 0) {
        return res.json({ success: true, data: orders });
      }
    } catch (error) {
      console.warn('[Recent Orders DB Warning]:', error.message);
    }
  }

  // Fallback from file
  const fileOrders = loadOrdersFromFile();
  const sorted = [...fileOrders].sort(
    (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
  );

  res.json({ success: true, data: sorted.slice(0, 10) });
});

module.exports = router;
