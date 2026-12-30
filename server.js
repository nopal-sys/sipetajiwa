const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ---------- Konfigurasi Multer & Folder Gambar Katalog ----------
const uploadDir = path.join(__dirname, 'catalog', 'imagesmenu');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}  

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});
const upload = multer({ storage: storage });

// Agar folder gambar bisa diakses publik oleh frontend
app.use('/catalog/imagesmenu', express.static(uploadDir));

// ---------- "Database" sederhana (file JSON) ----------
const FILE = path.join(__dirname, 'data.json');
const CATALOG_FILE = path.join(__dirname, 'catalog.json');

const hash = (pw, salt = crypto.randomBytes(8).toString('hex')) =>
  salt + ':' + crypto.scryptSync(pw, salt, 32).toString('hex');
const check = (pw, h) => hash(pw, h.split(':')[0]) === h;
const uid = () => crypto.randomBytes(6).toString('hex');

let db = fs.existsSync(FILE)
  ? JSON.parse(fs.readFileSync(FILE, 'utf8'))
  : { users: [{ username: 'admin', pass: hash('admin123'), role: 'admin' }], carts: [] };
const save = () => fs.writeFileSync(FILE, JSON.stringify(db, null, 2));
save();

// ---------- Inisialisasi Master Katalog (Admin Only) ----------
let catalog = fs.existsSync(CATALOG_FILE)
  ? JSON.parse(fs.readFileSync(CATALOG_FILE, 'utf8'))
  : { products: [] };
const saveCatalog = () => {
  fs.writeFileSync(CATALOG_FILE, JSON.stringify(catalog, null, 2));
  console.log('📁 Katalog berhasil diperbarui.');
};
saveCatalog();

// ---------- Database Customer (file terpisah: customers.json) ----------
const CUSTOMER_FILE = path.join(__dirname, 'customers.json');
let customerDb = fs.existsSync(CUSTOMER_FILE)
  ? JSON.parse(fs.readFileSync(CUSTOMER_FILE, 'utf8'))
  : { customers: [] };
if (!Array.isArray(customerDb.customers)) customerDb.customers = [];
const saveCustomers = () => fs.writeFileSync(CUSTOMER_FILE, JSON.stringify(customerDb, null, 2));
saveCustomers();

// ---------- Database Pesanan & Struk (file terpisah: struk.json) ----------
const STRUK_FILE = path.join(__dirname, 'struk.json');
let strukDb = fs.existsSync(STRUK_FILE)
  ? JSON.parse(fs.readFileSync(STRUK_FILE, 'utf8'))
  : { orders: [], receipts: [] };
if (!Array.isArray(strukDb.orders)) strukDb.orders = [];
if (!Array.isArray(strukDb.receipts)) strukDb.receipts = [];
const saveStruk = () => fs.writeFileSync(STRUK_FILE, JSON.stringify(strukDb, null, 2));
saveStruk();

const ORDER_STATUSES = ['verifikasi', 'sedang_dibuat', 'siap_diambil', 'selesai'];
const ORDER_NEXT_STATUS = {
  verifikasi: 'sedang_dibuat',
  sedang_dibuat: 'siap_diambil',
  siap_diambil: 'selesai',
  selesai: null
};
const normalizeOrderStatus = st => (st === 'baru' ? 'verifikasi' : st);
const serializeOrder = o => ({
  ...o,
  status: ORDER_STATUSES.includes(normalizeOrderStatus(o.status))
    ? normalizeOrderStatus(o.status)
    : 'verifikasi'
});

// ---------- Info Pembayaran (1 QRIS + 1 rekening untuk semua abang gerobak) ----------
const PAYMENT_FILE = path.join(__dirname, 'payment.json');
const PAYMENT_DEFAULT = {
  bank: 'BCA',
  accountName: 'Muhammad Naufal Arrafif',
  accountNumber: '123456789',
  qrisFile: null,
  updatedAt: 0
};
let paymentDb = Object.assign({}, PAYMENT_DEFAULT);
if (fs.existsSync(PAYMENT_FILE)) {
  try { Object.assign(paymentDb, JSON.parse(fs.readFileSync(PAYMENT_FILE, 'utf8'))); }
  catch (e) { console.error('payment.json rusak, pakai nilai default'); }
}
paymentDb.bank = 'BCA';
const savePayment = () => fs.writeFileSync(PAYMENT_FILE, JSON.stringify(paymentDb, null, 2));
const paymentInfo = () => {
  const adaQris = paymentDb.qrisFile && fs.existsSync(path.join(__dirname, paymentDb.qrisFile));
  return {
    bank: paymentDb.bank,
    accountName: paymentDb.accountName,
    accountNumber: paymentDb.accountNumber,
    qrisImage: adaQris ? paymentDb.qrisFile + '?v=' + paymentDb.updatedAt : '/qris.jpg'
  };
};

// Upload gambar QRIS (khusus admin, hanya gambar, maks 5 MB)
const qrisDir = path.join(__dirname, 'payment_qris');
if (!fs.existsSync(qrisDir)) fs.mkdirSync(qrisDir, { recursive: true });
const QRIS_EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };
const qrisUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, qrisDir),
    filename: (req, file, cb) => cb(null, 'qris-' + Date.now() + QRIS_EXT[file.mimetype])
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) =>
    QRIS_EXT[file.mimetype] ? cb(null, true) : cb(new Error('Gambar QRIS harus berupa file foto/gambar (JPG, PNG, WEBP)'))
});
app.use('/payment_qris', express.static(qrisDir));

// ---------- Upload Bukti Pembayaran (hanya gambar) ----------
const proofDir = path.join(__dirname, 'bukti_pembayaran');
if (!fs.existsSync(proofDir)) fs.mkdirSync(proofDir, { recursive: true });
const PROOF_EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };
const proofUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, proofDir),
    filename: (req, file, cb) =>
      cb(null, Date.now() + '-' + Math.round(Math.random() * 1E9) + PROOF_EXT[file.mimetype])
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) =>
    PROOF_EXT[file.mimetype] ? cb(null, true) : cb(new Error('Bukti pembayaran harus berupa file foto/gambar'))
});
app.use('/bukti_pembayaran', express.static(proofDir));

// ---------- Auth ----------
const sessions = {}; // token -> { username, role, cartId }
function auth(req, res, next) {
  const u = sessions[(req.headers.authorization || '').replace('Bearer ', '')];
  if (!u) return res.status(401).json({ error: 'Belum login' });
  req.user = u;
  next();
}
const onlyAdmin = (req, res, next) =>
  req.user.role === 'admin' ? next() : res.status(403).json({ error: 'Khusus admin' });

// admin boleh semua gerobak, abang hanya gerobaknya sendiri
function canCart(req, res, next) {
  const c = db.carts.find(x => x.id === req.params.id);
  if (!c) return res.status(404).json({ error: 'Gerobak tidak ditemukan' });
  if (req.user.role !== 'admin' && req.user.cartId !== c.id)
    return res.status(403).json({ error: 'Bukan gerobak kamu' });
  req.cart = c;
  next();
}

app.post('/api/login', (req, res) => {
  const { username, password } = req.body || {};
  const u = db.users.find(x => x.username === username);
  if (!u || !check(String(password || ''), u.pass))
    return res.status(401).json({ error: 'Username atau password salah' });
  const token = uid() + uid();
  sessions[token] = { username: u.username, role: u.role, cartId: u.cartId };
  res.json({ token, ...sessions[token] });
});
app.get('/api/me', auth, (req, res) => res.json(req.user));

// ---------- Gerobak ----------
app.get('/api/carts', (req, res) => res.json(db.carts)); // publik (customer)

app.post('/api/carts', auth, onlyAdmin, (req, res) => {
  const { name, username, password } = req.body || {};
  if (!name || !username || !password) return res.status(400).json({ error: 'Nama, username, password wajib diisi' });
  if (db.users.some(u => u.username === username)) return res.status(400).json({ error: 'Username sudah dipakai' });
  const cart = { id: uid(), name, abang: username, lat: -6.2088, lng: 106.8456,
                 online: false, updated: Date.now(), menu: [] };
  db.carts.push(cart);
  db.users.push({ username, pass: hash(password), role: 'abang', cartId: cart.id });
  save();
  res.json(cart);
});

app.delete('/api/carts/:id', auth, onlyAdmin, (req, res) => {
  db.carts = db.carts.filter(c => c.id !== req.params.id);
  db.users = db.users.filter(u => u.cartId !== req.params.id);
  save();
  res.json({ ok: true });
});

app.put('/api/carts/:id/location', auth, canCart, (req, res) => {
  const lat = Number(req.body.lat), lng = Number(req.body.lng);
  if (!isFinite(lat) || !isFinite(lng)) return res.status(400).json({ error: 'Koordinat tidak valid' });
  Object.assign(req.cart, { lat, lng, updated: Date.now() });
  save();
  res.json(req.cart);
});

app.put('/api/carts/:id/online', auth, canCart, (req, res) => {
  req.cart.online = !!req.body.online;
  req.cart.updated = Date.now();
  save();
  res.json(req.cart);
});

// ---------- Master Katalog (Admin: Tambah/Hapus Produk & Upload Gambar) ----------
app.get('/api/catalog', (req, res) => {
  res.json(catalog.products);
});

app.post('/api/admin/catalog', auth, onlyAdmin, upload.single('image'), (req, res) => {
  const { name, price } = req.body || {};
  if (!name || !price) {
    return res.status(400).json({ error: 'Nama dan harga produk wajib diisi' });
  }

  const imagePath = req.file ? `/catalog/imagesmenu/${req.file.filename}` : null;

  const newProduct = {
    id: uid(),
    name: String(name),
    price: Number(price) || 0,
    image: imagePath
  };

  catalog.products.push(newProduct);
  saveCatalog();
  res.json(newProduct);
});

app.delete('/api/admin/catalog/:productId', auth, onlyAdmin, (req, res) => {
  const product = catalog.products.find(p => p.id === req.params.productId);
  if (product && product.image) {
    const absolutePath = path.join(__dirname, product.image);
    if (fs.existsSync(absolutePath)) fs.unlinkSync(absolutePath);
  }
  catalog.products = catalog.products.filter(p => p.id !== req.params.productId);
  saveCatalog();
  res.json({ ok: true });
});

// ---------- Menu Gerobak (Abang Memilih dari Katalog Master & Kelola Stok) ----------
app.post('/api/carts/:id/menu', auth, canCart, (req, res) => {
  const { productId } = req.body || {};
  if (!productId) return res.status(400).json({ error: 'ID produk katalog wajib dipilih' });

  const product = catalog.products.find(p => p.id === productId);
  if (!product) return res.status(404).json({ error: 'Produk master tidak ditemukan di katalog' });

  const alreadyExists = req.cart.menu.some(m => m.productId === productId);
  if (alreadyExists) {
    return res.status(400).json({ error: 'Menu ini sudah ada di gerobak Anda' });
  }

  const cartItem = {
    id: uid(),
    productId: product.id,
    name: product.name,
    price: product.price,
    image: product.image,
    available: true,
    stock: 10
  };

  req.cart.menu.push(cartItem);
  save();
  res.json(req.cart);
});

app.patch('/api/carts/:id/menu/:itemId', auth, canCart, (req, res) => {
  const item = req.cart.menu.find(m => m.id === req.params.itemId);
  if (!item) return res.status(404).json({ error: 'Menu tidak ditemukan' });

  if (req.body.available !== undefined) {
    item.available = !!req.body.available;
  }

  save();
  res.json(req.cart);
});

app.delete('/api/carts/:id/menu/:itemId', auth, canCart, (req, res) => {
  req.cart.menu = req.cart.menu.filter(m => m.id !== req.params.itemId);
  save();
  res.json(req.cart);
});

// ---------- Customer: Daftar, Masuk, Profil ----------
const NAME_RE = /^[A-Za-z0-9]+-[A-Za-z]{3}$/; // contoh: nopal-sys, yono-tbt, roy-bty
const cleanPhone = s => String(s || '').replace(/[\s-]/g, '');

function custAuth(req, res, next) {
  const t = (req.headers.authorization || '').replace('Bearer ', '');
  const c = t && customerDb.customers.find(x => x.token === t);
  if (!c) return res.status(401).json({ error: 'Customer belum login' });
  req.customer = c;
  next();
}

app.post('/api/customer/register', (req, res) => {
  const name = String((req.body || {}).name || '').trim();
  const password = String((req.body || {}).password || '');
  const phone = cleanPhone((req.body || {}).phone);
  if (!NAME_RE.test(name))
    return res.status(400).json({ error: 'Format nama harus ada tanda "-" lalu 3 huruf, contoh: nopal-sys' });
  if (password.length < 4) return res.status(400).json({ error: 'Password minimal 4 karakter' });
  if (!/^\+?[0-9]{9,15}$/.test(phone)) return res.status(400).json({ error: 'Nomor telepon tidak valid' });
  if (customerDb.customers.some(c => c.name.toLowerCase() === name.toLowerCase()))
    return res.status(400).json({ error: 'Nama sudah dipakai, coba 3 huruf lain setelah tanda "-"' });

  const c = { id: uid(), name, pass: hash(password), phone, token: uid() + uid(), createdAt: Date.now() };
  customerDb.customers.push(c);
  saveCustomers();
  res.json({ token: c.token, name: c.name, phone: c.phone });
});

app.post('/api/customer/login', (req, res) => {
  const name = String((req.body || {}).name || '').trim().toLowerCase();
  const password = String((req.body || {}).password || '');
  const c = customerDb.customers.find(x => x.name.toLowerCase() === name);
  if (!c || !check(password, c.pass)) return res.status(401).json({ error: 'Nama atau password salah' });
  if (!c.token) { c.token = uid() + uid(); saveCustomers(); }
  res.json({ token: c.token, name: c.name, phone: c.phone });
});

app.get('/api/customer/me', custAuth, (req, res) =>
  res.json({ name: req.customer.name, phone: req.customer.phone }));

app.get('/api/payment-info', (req, res) => res.json(paymentInfo())); // publik (customer)

// Admin: ubah gambar QRIS + nama & nomor rekening
app.put('/api/admin/payment-info', auth, onlyAdmin, (req, res) => {
  qrisUpload.single('qris')(req, res, err => {
    const fail = (code, msg) => {
      if (req.file) fs.unlink(req.file.path, () => {});
      return res.status(code).json({ error: msg });
    };
    if (err) return fail(400, err.code === 'LIMIT_FILE_SIZE' ? 'Ukuran gambar QRIS maksimal 5 MB' : err.message);

    const name = String((req.body || {}).accountName || '').trim();
    const number = String((req.body || {}).accountNumber || '').replace(/[\s-]/g, '');
    if (!name) return fail(400, 'Nama pemilik rekening wajib diisi');
    if (name.length > 60) return fail(400, 'Nama pemilik rekening maksimal 60 karakter');
    if (!/^[0-9]{5,25}$/.test(number)) return fail(400, 'Nomor rekening harus berupa angka (5-25 digit)');

    if (req.file) {
      const lama = paymentDb.qrisFile;
      paymentDb.qrisFile = '/payment_qris/' + req.file.filename;
      if (lama && lama.startsWith('/payment_qris/')) fs.unlink(path.join(__dirname, lama), () => {});
    }
    paymentDb.accountName = name;
    paymentDb.accountNumber = number;
    paymentDb.updatedAt = Date.now();
    savePayment();
    res.json(paymentInfo());
  });
});

// ---------- Pesanan Customer (Simpan -> stok otomatis berkurang) ----------
app.post('/api/orders', custAuth, (req, res) => {
  proofUpload.single('proof')(req, res, err => {
    const fail = (code, msg) => {
      if (req.file) fs.unlink(req.file.path, () => {});
      return res.status(code).json({ error: msg });
    };
    if (err) return fail(400, err.code === 'LIMIT_FILE_SIZE' ? 'Ukuran foto maksimal 5 MB' : err.message);
    if (!req.file) return fail(400, 'Bukti pembayaran wajib dikirim (file foto/gambar)');

    const { cartId, method } = req.body || {};
    const cart = db.carts.find(c => c.id === cartId);
    if (!cart) return fail(404, 'Gerobak tidak ditemukan');
    if (!cart.online) return fail(400, 'Gerobak sedang tutup');
    if (!['qris', 'bank'].includes(method)) return fail(400, 'Metode pembayaran tidak valid');

    let raw;
    try { raw = JSON.parse(req.body.items); } catch (e) { raw = null; }
    if (!Array.isArray(raw) || !raw.length) return fail(400, 'Pesanan kosong');

    // gabungkan item yang sama, lalu validasi terhadap stok terbaru
    const want = {};
    for (const it of raw) {
      const q = Number(it.qty);
      if (!Number.isInteger(q) || q < 1) return fail(400, 'Jumlah pesanan tidak valid');
      want[it.id] = (want[it.id] || 0) + q;
    }
    const lines = [];
    for (const id of Object.keys(want)) {
      const m = cart.menu.find(x => x.id === id);
      if (!m) return fail(400, 'Ada menu yang sudah tidak tersedia di gerobak ini');
      const stock = Number.isFinite(m.stock) ? m.stock : 0;
      if (m.available === false || stock < 1) return fail(400, m.name + ' sudah habis');
      if (want[id] > stock) return fail(400, 'Stok ' + m.name + ' tinggal ' + stock);
      lines.push({ menuId: m.id, name: m.name, price: m.price, qty: want[id], subtotal: m.price * want[id] });
    }

    // kurangi stok otomatis (real-time ke dashboard abang & menu customer)
    for (const l of lines) {
      const m = cart.menu.find(x => x.id === l.menuId);
      m.stock -= l.qty;
      if (m.stock <= 0) { m.stock = 0; m.available = false; }
    }
    cart.updated = Date.now();
    save();

    const t = new Date(req.body.orderedAt);
    const now = Date.now();
    const order = {
      id: uid(),
      code: 'SJ-' + uid().slice(0, 6).toUpperCase(),
      cartId: cart.id, cartName: cart.name, abang: cart.abang,
      customerName: req.customer.name, customerPhone: req.customer.phone,
      items: lines,
      total: lines.reduce((s, l) => s + l.subtotal, 0),
      method,
      proof: '/bukti_pembayaran/' + req.file.filename,
      orderedAt: isNaN(t) || Math.abs(now - t) > 6 * 3600 * 1000 ? now : t.getTime(),
      createdAt: now,
      updatedAt: now,
      status: 'verifikasi',
      printedAt: null,
      completedAt: null,
      receiptId: null
    };
    strukDb.orders.push(order);
    saveStruk();
    res.json(serializeOrder(order));
  });
});

app.get('/api/customer/orders', custAuth, (req, res) =>
  res.json(strukDb.orders
    .filter(o => o.customerName === req.customer.name)
    .map(serializeOrder)
    .sort((a, b) => b.createdAt - a.createdAt)));

// ---------- Transaksi Cash Walk-In (Kasir Abang) ----------
app.post('/api/carts/:id/orders/cash', auth, canCart, (req, res) => {
  const raw = (req.body || {}).items;
  if (!Array.isArray(raw) || !raw.length) {
    return res.status(400).json({ error: 'Pesanan kosong' });
  }

  const want = {};
  for (const it of raw) {
    const q = Number(it && it.qty);
    if (!it || !it.id || !Number.isInteger(q) || q < 1) {
      return res.status(400).json({ error: 'Jumlah pesanan tidak valid' });
    }
    want[it.id] = (want[it.id] || 0) + q;
  }

  const lines = [];
  for (const id of Object.keys(want)) {
    const m = req.cart.menu.find(x => x.id === id);
    if (!m) return res.status(400).json({ error: 'Ada menu yang sudah tidak tersedia di gerobak ini' });
    const stock = Number.isFinite(m.stock) ? m.stock : 0;
    if (m.available === false || stock < 1) return res.status(400).json({ error: m.name + ' sudah habis' });
    if (want[id] > stock) return res.status(400).json({ error: 'Stok ' + m.name + ' tinggal ' + stock });
    lines.push({ menuId: m.id, name: m.name, price: m.price, qty: want[id], subtotal: m.price * want[id] });
  }

  for (const l of lines) {
    const m = req.cart.menu.find(x => x.id === l.menuId);
    m.stock -= l.qty;
    if (m.stock <= 0) { m.stock = 0; m.available = false; }
  }
  req.cart.updated = Date.now();
  save();

  const now = Date.now();
  const orderId = uid();
  const code = 'SJ-' + uid().slice(0, 6).toUpperCase();
  const total = lines.reduce((s, l) => s + l.subtotal, 0);

  const receipt = {
    id: uid(),
    no: 'STR-' + String(strukDb.receipts.length + 1).padStart(5, '0'),
    orderId,
    orderCode: code,
    cartId: req.cart.id,
    cartName: req.cart.name,
    abang: req.cart.abang,
    customerName: 'Pembeli Langsung',
    customerPhone: '-',
    items: lines,
    total,
    method: 'cash',
    orderedAt: now,
    printedAt: now
  };
  strukDb.receipts.push(receipt);

  const order = {
    id: orderId,
    code,
    cartId: req.cart.id,
    cartName: req.cart.name,
    abang: req.cart.abang,
    customerName: 'Pembeli Langsung',
    customerPhone: '-',
    items: lines,
    total,
    method: 'cash',
    proof: null,
    orderedAt: now,
    createdAt: now,
    updatedAt: now,
    status: 'selesai',
    printedAt: now,
    completedAt: now,
    receiptId: receipt.id
  };
  strukDb.orders.push(order);
  saveStruk();

  res.json({ order: serializeOrder(order), receipt });
});

// ---------- Pesanan di Dashboard Abang, Update Status & Cetak Struk ----------
app.get('/api/carts/:id/orders', auth, canCart, (req, res) =>
  res.json(strukDb.orders
    .filter(o => o.cartId === req.cart.id)
    .map(serializeOrder)
    .sort((a, b) => b.createdAt - a.createdAt)));

app.patch('/api/carts/:id/orders/:orderId/status', auth, canCart, (req, res) => {
  const order = strukDb.orders.find(o => o.id === req.params.orderId && o.cartId === req.cart.id);
  if (!order) return res.status(404).json({ error: 'Pesanan tidak ditemukan' });

  const targetStatus = String((req.body || {}).status || '').trim();
  if (!ORDER_STATUSES.includes(targetStatus)) {
    return res.status(400).json({ error: 'Status pesanan tidak valid' });
  }

  const currentStatus = normalizeOrderStatus(order.status);
  if (currentStatus === 'selesai') {
    return res.status(400).json({ error: 'Pesanan sudah selesai' });
  }

  const expectedNext = ORDER_NEXT_STATUS[currentStatus];
  if (targetStatus !== expectedNext) {
    return res.status(400).json({ error: 'Perubahan status tidak sesuai urutan' });
  }

  const now = Date.now();
  order.status = targetStatus;
  order.updatedAt = now;
  if (targetStatus === 'selesai' && !order.completedAt) {
    order.completedAt = now;
  }
  saveStruk();
  res.json(serializeOrder(order));
});

app.post('/api/carts/:id/orders/:orderId/print', auth, canCart, (req, res) => {
  const order = strukDb.orders.find(o => o.id === req.params.orderId && o.cartId === req.cart.id);
  if (!order) return res.status(404).json({ error: 'Pesanan tidak ditemukan' });

  let receipt = strukDb.receipts.find(r => r.id === order.receiptId);
  if (!receipt) {
    const printedAt = Date.now();
    receipt = {
      id: uid(),
      no: 'STR-' + String(strukDb.receipts.length + 1).padStart(5, '0'),
      orderId: order.id, orderCode: order.code,
      cartId: order.cartId, cartName: order.cartName, abang: order.abang,
      customerName: order.customerName, customerPhone: order.customerPhone,
      items: order.items, total: order.total, method: order.method,
      orderedAt: order.orderedAt, printedAt
    };
    strukDb.receipts.push(receipt);
    order.status = 'selesai';
    order.printedAt = printedAt;
    order.completedAt = printedAt;
    order.updatedAt = printedAt;
    order.receiptId = receipt.id;
    saveStruk();
  } else if (normalizeOrderStatus(order.status) !== 'selesai') {
    order.status = 'selesai';
    order.completedAt = order.completedAt || receipt.printedAt || Date.now();
    order.updatedAt = Date.now();
    saveStruk();
  }
  res.json({ order: serializeOrder(order), receipt });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('Jalan di http://localhost:' + PORT));
