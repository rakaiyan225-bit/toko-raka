const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '.env') });
require('dotenv').config(); // fallback root .env if any

const { isSupabaseConfigured } = require('./config/supabase');

const app = express();

// Middleware
app.use(
  cors({
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);
app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ extended: true, limit: '20mb' }));
app.use(morgan('dev'));

// Static uploads directory
const uploadsDir = process.env.VERCEL
  ? path.join('/tmp', 'uploads')
  : path.join(__dirname, 'uploads');

if (!fs.existsSync(uploadsDir)) {
  try {
    fs.mkdirSync(uploadsDir, { recursive: true });
  } catch (e) {}
}

app.use('/uploads', express.static(uploadsDir));

// Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/products', require('./routes/products'));
app.use('/api/orders', require('./routes/orders'));
app.use('/api/customers', require('./routes/customers'));
app.use('/api/dashboard', require('./routes/dashboard'));

// Root route
app.get('/api', (req, res) => {
  res.json({
    success: true,
    database: isSupabaseConfigured() ? 'Supabase (PostgreSQL)' : 'Local JSON Fallback',
    message: 'CLOVER LADSCLUB API is running',
  });
});

app.get('/', (req, res) => {
  res.json({
    success: true,
    database: isSupabaseConfigured() ? 'Supabase (PostgreSQL)' : 'Local JSON Fallback',
    message: 'CLOVER LADSCLUB API is running',
  });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ success: false, message: err.message || 'Internal Server Error' });
});

// Start server if run directly (not as serverless function)
if (require.main === module || !process.env.VERCEL) {
  const PORT = process.env.PORT || 5000;
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
    if (isSupabaseConfigured()) {
      console.log('✅ [Supabase] Database siap digunakan via HTTPS');
    } else {
      console.warn('⚠️  [Supabase] SUPABASE_URL / SUPABASE_KEY belum diatur di backend/.env (menggunakan fallback lokal)');
    }
  });
}

module.exports = app;
