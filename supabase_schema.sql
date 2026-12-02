-- Jalankan SQL ini di Supabase Dashboard -> SQL Editor -> New Query -> Run

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  price NUMERIC NOT NULL DEFAULT 0,
  category TEXT DEFAULT 'Kaos',
  image TEXT DEFAULT '',
  stock INTEGER DEFAULT 0,
  sizes JSONB DEFAULT '["S","M","L","XL"]'::jsonb,
  rating NUMERIC DEFAULT 5,
  sold INTEGER DEFAULT 0,
  "isActive" BOOLEAN DEFAULT true,
  "createdAt" TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  "orderId" TEXT UNIQUE NOT NULL,
  customer JSONB NOT NULL,
  items JSONB NOT NULL,
  "totalAmount" NUMERIC NOT NULL DEFAULT 0,
  "shippingCost" NUMERIC DEFAULT 0,
  "paymentMethod" TEXT DEFAULT 'WhatsApp',
  status TEXT DEFAULT 'Diproses',
  "createdAt" TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT DEFAULT '-',
  phone TEXT DEFAULT '-',
  "totalOrders" INTEGER DEFAULT 0,
  "totalSpent" NUMERIC DEFAULT 0,
  status TEXT DEFAULT 'Aktif',
  "createdAt" TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  phone TEXT DEFAULT '-',
  password TEXT NOT NULL,
  role TEXT DEFAULT 'user',
  "createdAt" TIMESTAMPTZ DEFAULT now()
);

-- Nonaktifkan RLS agar backend (anon key / service role) bisa membaca & menulis data
ALTER TABLE products DISABLE ROW LEVEL SECURITY;
ALTER TABLE orders DISABLE ROW LEVEL SECURITY;
ALTER TABLE customers DISABLE ROW LEVEL SECURITY;
ALTER TABLE users DISABLE ROW LEVEL SECURITY;
