/* ==========================================================================
   PENGATURAN PEMBAYARAN  (khusus dashboard ADMIN - dipakai oleh admin.html)
   --------------------------------------------------------------------------
   Admin bisa mengubah:
     - gambar QRIS
     - nama pemilik rekening
     - nomor rekening
   Perubahan langsung dipakai customer di halaman pembayaran (index.html).
   File ini berdiri sendiri. Isinya:
     1. CSS panel (+ perbaikan sidebar supaya bisa di-scroll) -> injectStyle()
     2. Menu sidebar + panel form                             -> injectView()
     3. Ambil data pembayaran saat ini                        -> load()
          - GET /api/payment-info
     4. Simpan perubahan                                      -> save()
          - PUT /api/admin/payment-info  (FormData: qris, accountName, accountNumber)
   Kalau ada error / mau ubah tampilan, cukup edit file ini saja.
   ========================================================================== */
(function () {
  'use strict';

  const MAX_MB = 5;
  const el = id => document.getElementById(id);
  const authHeader = () => ({ Authorization: 'Bearer ' + localStorage.getItem('token') });
  const notify = m => { if (typeof window.alert === 'function') window.alert(m); };

  let previewUrl = null; // object URL untuk preview gambar yang baru dipilih

  // ---------- 1. CSS ----------
  function injectStyle() {
    const css = `
      /* Sidebar: kalau menu kebanyakan, daftar menu bisa di-scroll (tombol Keluar tetap kelihatan) */
      @media (min-width: 861px) {
        #sidebar { overflow: hidden; }
        #sidebar > div:first-child { flex: 1 1 auto; min-height: 0; overflow-y: auto; margin-bottom: 12px; padding-right: 2px; }
        #sidebar > div:first-child::-webkit-scrollbar { width: 6px; }
        #sidebar > div:first-child::-webkit-scrollbar-thumb { background: rgba(255,255,255,.25); border-radius: 99px; }
        #sidebar .user-info { flex: none; }
      }

      .pa-note { font-size: 13px; color: var(--mut); margin: -4px 0 18px; }
      .pa-grid { display: grid; grid-template-columns: minmax(0, 340px) minmax(0, 1fr); gap: 26px; align-items: start; }
      .pa-prev { display: grid; place-items: center; min-height: 260px; margin-bottom: 12px; padding: 14px; border-radius: 18px;
                 border: 1.5px dashed #E4DAD2; background: var(--cream); text-align: center; }
      .pa-prev img { display: block; width: 100%; max-width: 300px; border-radius: 14px; border: 1px solid var(--line); background: #fff; }
      .pa-prev span { font-size: 13px; font-weight: 600; color: var(--mut); }
      .pa-prev img[hidden], .pa-prev span[hidden] { display: none; }
      .pa-tag { display: inline-block; margin-bottom: 10px; padding: 4px 11px; border-radius: 999px; background: var(--navy-l); color: var(--navy);
                font-size: 11.5px; font-weight: 800; }
      .pa-tag.new { background: var(--ok-bg); color: var(--ok); }
      .pa-hint { display: block; margin: -6px 0 0; font-size: 12px; color: var(--mut); }
      .pa-form input[readonly] { background: #F4EEE9; color: var(--mut); cursor: not-allowed; }
      .pa-form button.btn:disabled { opacity: .6; cursor: wait; transform: none; }
      @media (max-width: 760px) { .pa-grid { grid-template-columns: 1fr; } }
    `;
    const s = document.createElement('style');
    s.textContent = css;
    document.head.appendChild(s);
  }

  // ---------- 2. Menu sidebar + panel ----------
  function injectView() {
    // menu di sidebar (setelah "Riwayat Pemesanan" kalau ada)
    const nav = document.createElement('li');
    nav.className = 'nav-item';
    nav.id = 'nav-pembayaran';
    nav.innerHTML = `
      <a href="#" onclick="switchView('pembayaran', event)">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20M6 15h4"/></svg>
        Pengaturan Pembayaran
      </a>`;
    const navAnchor = el('nav-riwayat-admin') || el('nav-cart-list');
    if (navAnchor) navAnchor.insertAdjacentElement('afterend', nav);
    else document.querySelector('#sidebar .nav-list').appendChild(nav);
    nav.querySelector('a').addEventListener('click', load);

    // panel (halaman) form
    const view = document.createElement('div');
    view.id = 'view-pembayaran';
    view.className = 'view-section';
    view.innerHTML = `
      <div class="form-box">
        <h3>Pengaturan Pembayaran</h3>
        <p class="pa-note">Perubahan langsung dipakai customer saat memilih pembayaran QRIS atau Transfer Bank.</p>
        <form id="paForm" class="pa-form">
          <div class="pa-grid">
            <div>
              <label>Gambar QRIS</label>
              <div class="pa-prev">
                <img id="paImg" alt="QRIS" hidden>
                <span id="paNoImg">Memuat gambar QRIS...</span>
              </div>
              <span class="pa-tag" id="paTag">QRIS saat ini</span>
              <input id="paFile" type="file" accept="image/jpeg,image/png,image/webp,image/gif">
              <small class="pa-hint">JPG / PNG / WEBP, maksimal ${MAX_MB} MB. Kosongkan kalau QRIS tidak diganti.</small>
            </div>
            <div>
              <label for="paBank">Bank</label>
              <input id="paBank" value="BCA" readonly>
              <label for="paName">Nama Pemilik Rekening</label>
              <input id="paName" maxlength="60" placeholder="Contoh: Muhammad Naufal Arrafif" required>
              <label for="paNumber">Nomor Rekening</label>
              <input id="paNumber" inputmode="numeric" autocomplete="off" placeholder="Contoh: 1234567890" required>
              <button class="btn" type="submit" id="paSave">Simpan Pengaturan</button>
            </div>
          </div>
        </form>
      </div>`;
    const viewAnchor = el('view-riwayat-admin') || el('view-cart-list');
    if (viewAnchor) viewAnchor.insertAdjacentElement('afterend', view);
    else el('main-content').appendChild(view);

    // interaksi
    el('paFile').addEventListener('change', onPickFile);
    el('paNumber').addEventListener('input', e => {
      e.target.value = e.target.value.replace(/[^0-9\s-]/g, '');
    });
    el('paForm').addEventListener('submit', save);
  }

  // ---------- helper tampilan ----------
  function showImage(src, isNew) {
    const img = el('paImg'), none = el('paNoImg'), tag = el('paTag');
    img.onerror = () => { img.hidden = true; none.hidden = false; none.textContent = 'Gambar QRIS belum tersedia'; };
    img.onload = () => { img.hidden = false; none.hidden = true; };
    img.src = src;
    tag.textContent = isNew ? 'Preview QRIS baru (belum disimpan)' : 'QRIS saat ini';
    tag.classList.toggle('new', !!isNew);
  }

  function fillForm(info) {
    el('paBank').value = info.bank || 'BCA';
    el('paName').value = info.accountName || '';
    el('paNumber').value = info.accountNumber || '';
    showImage(info.qrisImage, false);
  }

  function onPickFile() {
    const f = el('paFile').files[0];
    if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
    if (!f) { load(); return; }
    if (!/^image\/(jpeg|png|webp|gif)$/.test(f.type)) {
      el('paFile').value = '';
      return notify('Gambar QRIS harus berupa file foto (JPG, PNG, atau WEBP).');
    }
    if (f.size > MAX_MB * 1024 * 1024) {
      el('paFile').value = '';
      return notify('Ukuran gambar QRIS maksimal ' + MAX_MB + ' MB.');
    }
    previewUrl = URL.createObjectURL(f);
    showImage(previewUrl, true);
  }

  // ---------- 3. Ambil data pembayaran ----------
  async function load() {
    try {
      const r = await fetch('/api/payment-info', { cache: 'no-store' });
      const info = await r.json();
      if (!r.ok) throw new Error(info.error || 'Gagal memuat pengaturan pembayaran');
      fillForm(info);
    } catch (e) {
      console.error('Gagal memuat pengaturan pembayaran', e);
      el('paNoImg').hidden = false;
      el('paNoImg').textContent = 'Gagal memuat data pembayaran';
    }
  }

  // ---------- 4. Simpan perubahan ----------
  async function save(e) {
    e.preventDefault();
    const name = el('paName').value.trim();
    const number = el('paNumber').value.replace(/[\s-]/g, '');
    if (!name) return notify('Nama pemilik rekening wajib diisi.');
    if (!/^[0-9]{5,25}$/.test(number)) return notify('Nomor rekening harus berupa angka (5-25 digit).');

    const fd = new FormData();
    fd.append('accountName', name);
    fd.append('accountNumber', number);
    const f = el('paFile').files[0];
    if (f) fd.append('qris', f);

    const btn = el('paSave');
    btn.disabled = true;
    btn.textContent = 'Menyimpan...';
    try {
      const r = await fetch('/api/admin/payment-info', { method: 'PUT', headers: authHeader(), body: fd });
      const res = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(res.error || 'Gagal menyimpan pengaturan pembayaran');

      el('paFile').value = '';
      if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
      fillForm(res);
      notify('Pengaturan pembayaran berhasil disimpan!');
    } catch (err) {
      notify(err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Simpan Pengaturan';
    }
  }

  injectStyle();
  injectView();
})();