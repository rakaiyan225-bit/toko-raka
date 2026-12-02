const express = require('express');
const router = express.Router();
const { getSupabase } = require('../config/supabase');

const fallbackUsers = [
  {
    id: 'u1',
    name: 'Ahmad Ramadhan',
    email: 'ahmad.ramadhan@email.com',
    phone: '0812-3456-7890',
    role: 'user',
  },
];

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Email dan password wajib diisi' });
    }

    const supabase = getSupabase();
    if (supabase) {
      const { data: user } = await supabase
        .from('users')
        .select('*')
        .eq('email', email.toLowerCase())
        .single();

      if (user && user.password === password) {
        return res.json({
          success: true,
          message: 'Login berhasil',
          user: {
            id: user.id,
            name: user.name,
            email: user.email,
            phone: user.phone,
            role: user.role,
          },
        });
      }
    }

    const found = fallbackUsers.find((u) => u.email.toLowerCase() === email.toLowerCase());
    if (found || email.includes('@')) {
      const userProfile = found || {
        id: 'u_' + Date.now(),
        name: email.split('@')[0],
        email: email,
        phone: '0812-0000-0000',
        role: 'user',
      };
      return res.json({
        success: true,
        message: 'Login berhasil (Akun Pengguna)',
        user: userProfile,
      });
    }

    return res.status(401).json({ success: false, message: 'Email atau password salah' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const { name, email, phone, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ success: false, message: 'Nama, email, dan password wajib diisi' });
    }

    const supabase = getSupabase();
    if (supabase) {
      const { data: existing } = await supabase
        .from('users')
        .select('id')
        .eq('email', email.toLowerCase())
        .single();

      if (existing) {
        return res.status(400).json({ success: false, message: 'Email sudah terdaftar' });
      }

      const id = 'user_' + Date.now();
      const { data: newUser, error } = await supabase
        .from('users')
        .insert([
          {
            id,
            name,
            email: email.toLowerCase(),
            phone: phone || '-',
            password,
            role: 'user',
            createdAt: new Date().toISOString(),
          },
        ])
        .select()
        .single();

      if (error) throw new Error(error.message);

      try {
        await supabase.from('customers').insert([
          {
            id: 'cust_' + Date.now(),
            name,
            email: email.toLowerCase(),
            phone: phone || '-',
            status: 'Aktif',
            totalOrders: 0,
            totalSpent: 0,
            createdAt: new Date().toISOString(),
          },
        ]);
      } catch (e) {}

      return res.status(201).json({
        success: true,
        message: 'Registrasi berhasil!',
        user: {
          id: newUser.id,
          name: newUser.name,
          email: newUser.email,
          phone: newUser.phone,
          role: newUser.role,
        },
      });
    }

    const newUser = {
      id: 'u_' + Date.now(),
      name,
      email: email.toLowerCase(),
      phone: phone || '-',
      role: 'user',
    };

    res.status(201).json({
      success: true,
      message: 'Registrasi berhasil!',
      user: newUser,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
