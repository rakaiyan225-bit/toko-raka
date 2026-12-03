const mongoose = require('mongoose');
const dns = require('dns');

// Gunakan Google DNS & Cloudflare DNS untuk resolve mongodb+srv & host Atlas
try {
  dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1']);
} catch (e) {}

// Fallback dns.lookup untuk host mongodb.net jika DNS bawaan Windows/hotspot lambat atau timeout
const originalLookup = dns.lookup;
dns.lookup = (hostname, options, callback) => {
  if (typeof options === 'function') {
    callback = options;
    options = {};
  }
  const opts = typeof options === 'number' ? { family: options } : options || {};

  if (hostname && hostname.includes('mongodb.net')) {
    return dns.resolve4(hostname, (err, addresses) => {
      if (!err && addresses && addresses.length > 0) {
        if (opts.all) {
          return callback(null, addresses.map((addr) => ({ address: addr, family: 4 })));
        }
        return callback(null, addresses[0], 4);
      }
      return originalLookup.call(dns, hostname, options, callback);
    });
  }

  return originalLookup.call(dns, hostname, options, callback);
};

let connectionPromise = null;

const connectDB = async () => {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }
  if (connectionPromise) {
    return connectionPromise;
  }

  connectionPromise = (async () => {
    try {
    const uri = process.env.MONGODB_URI;

    // Validasi URI kosong
    if (!uri) {
      console.error('❌ [MongoDB] MONGODB_URI tidak ditemukan di file .env');
      console.info('ℹ️  Tambahkan MONGODB_URI di backend/.env');
      return;
    }

    // Validasi format URI yang tidak lengkap (hostname generik tanpa cluster ID)
    // Format salah: @cluster.mongodb.net  → seharusnya: @cluster0.xxxxx.mongodb.net
    const invalidHostPattern = /mongodb\+srv:\/\/[^@]+@cluster\.mongodb\.net/;
    if (invalidHostPattern.test(uri) || uri.includes('user:password@')) {
      console.error('❌ [MongoDB] MONGODB_URI di .env tidak lengkap!');
      console.error('');
      console.error('   URI saat ini:');
      console.error(`   ${uri}`);
      console.error('');
      console.error('   ⚠️  Hostname "@cluster.mongodb.net" SALAH — kurang Cluster ID unik.');
      console.error('   ✅  Format yang benar:');
      console.error('       mongodb+srv://USERNAME:PASSWORD@cluster0.XXXXX.mongodb.net/DB_NAME?retryWrites=true&w=majority');
      console.error('');
      console.error('   📋 Cara mendapatkan URI yang benar:');
      console.error('   1. Login ke https://cloud.mongodb.com');
      console.error('   2. Klik tombol [Connect] pada cluster Anda');
      console.error('   3. Pilih "Drivers" → Node.js');
      console.error('   4. Salin connection string (contoh: cluster0.ab12c.mongodb.net)');
      console.error('   5. Update MONGODB_URI di backend/.env');
      console.error('');
      return;
    }

    // Coba konek ke MongoDB Atlas
    console.log('🔄 [MongoDB] Menghubungkan ke MongoDB Atlas...');
    let targetUri = uri;
    if (uri.includes('cluster0.kommot5.mongodb.net')) {
      // Otomatis convert ke direct shard untuk mencegah error querySrv / host SRV pada ISP Windows
      targetUri = uri.replace(
        /mongodb(?:\+srv)?:\/\/([^@]+)@cluster0\.kommot5\.mongodb\.net\/?([^?]*)\??(.*)/,
        'mongodb://$1@ac-b7duazu-shard-00-00.kommot5.mongodb.net:27017,ac-b7duazu-shard-00-01.kommot5.mongodb.net:27017,ac-b7duazu-shard-00-02.kommot5.mongodb.net:27017/$2?ssl=true&authSource=admin&$3'
      );
    } else if (uri.includes('iyan.9lb84y9.mongodb.net')) {
      targetUri = uri.replace(
        /mongodb(?:\+srv)?:\/\/([^@]+)@iyan\.9lb84y9\.mongodb\.net\/?([^?]*)\??(.*)/,
        'mongodb://$1@ac-uayootc-shard-00-00.9lb84y9.mongodb.net:27017,ac-uayootc-shard-00-01.9lb84y9.mongodb.net:27017,ac-uayootc-shard-00-02.9lb84y9.mongodb.net:27017/$2?ssl=true&authSource=admin&$3'
      );
    }

    const conn = await mongoose.connect(targetUri, {
      serverSelectionTimeoutMS: 15000,
      socketTimeoutMS: 45000,
    });
    console.log(`✅ [MongoDB] Berhasil terhubung ke: ${conn.connection.host}`);
    console.log(`✅ [MongoDB] Database: ${conn.connection.name}`);
    return conn;
  } catch (error) {
    connectionPromise = null;
    console.error(`❌ [MongoDB] Koneksi gagal: ${error.message}`);
    console.error('');
    if (error.message.includes('ENOTFOUND') || error.message.includes('querySrv')) {
      console.error('   ⚠️  Hostname tidak ditemukan — cek kembali cluster ID di URI MongoDB Atlas Anda.');
    } else if (error.message.includes('Authentication failed') || error.message.includes('bad auth')) {
      console.error('   ⚠️  Username/password salah — cek kredensial di MongoDB Atlas → Database Access.');
    } else if (error.message.includes('IP') || error.message.includes('network')) {
      console.error('   ⚠️  IP tidak diizinkan — tambahkan 0.0.0.0/0 di MongoDB Atlas → Network Access.');
    }
    console.error('   Server tetap berjalan tanpa database.');
  }
  })();

  return connectionPromise;
};

module.exports = connectDB;
