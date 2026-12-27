/* ==========================================================================
   RIWAYAT PEMESANAN + STRUK  (khusus dashboard ADMIN - dipakai oleh admin.html)
   --------------------------------------------------------------------------
   Isi riwayat sama persis seperti di dashboard abang gerobak, tapi admin
   bisa memilih gerobak mana yang mau dilihat. Tiap transaksi punya tombol
   "Lihat Struk".
   File ini berdiri sendiri. Isinya:
1. CSS kalender, popup & struk -> fungsi injectStyle()
2. Menu sidebar + panel        -> fungsi injectView()
3. Ambil data transaksi        -> fungsi load()
  - /api/carts/:id/orders              (transaksi gerobak terpilih)
  - /api/admin/carts/:id/receipts      (struk yang sudah dicetak)
4. Kalender bulanan            -> fungsi renderCalendar()
5. Popup riwayat               -> fungsi renderPopup()
6. Tampilan struk              -> fungsi showStruk()
7. Diagram popularitas menu    -> fungsi renderPopularity() (keseluruhan & realtime)
   Kalau ada error / mau ubah tampilan, cukup edit file ini saja.
   ========================================================================== */
(function () {
  'use strict';

  const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli',
                 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const HARI = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
  const PALETTE = ['#4A2511', '#D4A373', '#9C5A2B', '#F5DEC8', '#C87D32', '#6E3B1E', '#E6B88A'];

  const TAHUN = 2026;   // tahun kalender yang ditampilkan
  const _now = new Date();
  let viewMonth = _now.getFullYear() === TAHUN ? _now.getMonth() : 0; // 0 = Januari ... 11 = Desember

  let mode = 'detail';   // 'detail' = Rincian Transaksi (per gerobak) | 'recap' = Rekapitulasi Semua Gerobak
  let selCartId = null;  // gerobak yang sedang dilihat admin
  let orders = [];       // transaksi gerobak terpilih
  let allOrders = [];    // gabungan transaksi seluruh gerobak
  let receipts = [];     // struk yang sudah dicetak abang untuk gerobak terpilih
  let sel = null;        // { type: 'day', day: 12 }  atau  { type: 'month' }

  // ---------- helper ----------
  const el = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rupiah = n => 'Rp' + Number(n).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const rpS = n => 'Rp ' + Number(n).toLocaleString('id-ID');
  const pad = n => String(n).padStart(2, '0');
  const cups = o => o.items.reduce((s, i) => s + i.qty, 0);
  const payLabel = m => m === 'qris' ? 'QRIS' : (m === 'cash' ? 'Tunai' : 'Transfer Bank BCA');
  const timeOf = o => new Date(o.orderedAt || o.createdAt);
  const fmtDT = t => new Date(t).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  // ---------- 1. CSS ----------
  function injectStyle() {
    const css = `
      .ra-tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding: 6px; margin-bottom: 16px;
                 background: var(--cream); border: 1px solid var(--line); border-radius: 16px; }
      .ra-tab { border: 0; border-radius: 12px; padding: 11px 14px; background: transparent; color: var(--mut);
                font: 800 13px var(--font); cursor: pointer; transition: background .15s, color .15s, box-shadow .15s; }
      .ra-tab.active { background: linear-gradient(135deg, var(--red), var(--red-d)); color: #fff;
                       box-shadow: 0 6px 16px rgba(227,30,36,.28); }
      .ra-tab:not(.active):hover { color: var(--navy); background: rgba(255,255,255,.7); }
      .ra-top { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 14px; }
      .ra-top h3 { flex: 1; margin: 0; justify-content: center; text-align: center; }
      .ra-top h3::before { display: none; }
      .ra-nav { flex: none; width: 40px; height: 40px; border: 1px solid var(--line); border-radius: 50%; background: #fff; color: var(--navy);
                font: 800 22px/1 var(--font); cursor: pointer; display: grid; place-items: center; padding: 0 0 3px; transition: border-color .15s, background .15s; }
      .ra-nav:hover:not(:disabled) { border-color: var(--red); background: var(--red-l); }
      .ra-nav:disabled { opacity: .35; cursor: not-allowed; }
      .ra-label { display: block; margin-bottom: 5px; font-size: 12px; font-weight: 700; color: var(--navy); }
      .ra-select { width: 100%; margin-bottom: 14px; padding: 12px 14px; border: 1.5px solid #E4DAD2; border-radius: 14px; background: #fff;
                   color: var(--ink); font: 600 14px var(--font); }
      .ra-select:focus { outline: 0; border-color: var(--red); box-shadow: 0 0 0 4px rgba(227,30,36,.12); }
      .ra-note { font-size: 13px; color: var(--mut); margin: 0 0 14px; }
      .ra-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin-bottom: 16px; }
      .ra-stat { padding: 12px 14px; border-radius: 16px; background: var(--cream); border: 1px solid var(--line); }
      .ra-stat span { display: block; font-size: 12px; font-weight: 700; color: var(--mut); }
      .ra-stat b { display: block; margin-top: 2px; font-size: 16px; font-weight: 800; color: var(--navy); word-break: break-word; }
      .ra-month-btn { width: 100%; margin-bottom: 16px; }
      .ra-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; max-width: 640px; margin: 0 auto; }
      .ra-dow { text-align: center; padding: 4px 0; font-size: 11.5px; font-weight: 800; color: var(--mut); }
      .ra-blank { visibility: hidden; }
      .ra-day { aspect-ratio: 1 / 1; min-height: 44px; padding: 2px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px;
                border: 1px solid var(--line); border-radius: 12px; background: #fff; color: var(--ink);
                font: 700 14px var(--font); cursor: pointer; transition: border-color .15s, transform .15s; }
      .ra-day:hover { border-color: var(--red); transform: translateY(-1px); }
      .ra-day.today { background: var(--navy); border-color: var(--navy); color: #fff; }
      .ra-badge { display: none; min-width: 18px; padding: 0 6px; border-radius: 999px; background: var(--red); color: #fff; font-size: 10.5px; font-weight: 800; line-height: 17px; }
      .ra-day.has .ra-badge { display: inline-block; }
      .ra-day.has:not(.today) { background: var(--red-l); border-color: #F7C5C1; }
      .ra-day.today .ra-badge { background: var(--yellow); color: var(--navy); }
      .ra-legend { margin: 14px 0 0; text-align: center; font-size: 12px; color: var(--mut); }

      .ra-pop-card { margin-top: 16px; }
      .ra-pop-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 4px; }
      .ra-pop-head h3 { margin: 0; }
      .ra-pop-body { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 20px; align-items: center; margin-top: 14px; }
      .ra-pie-col { display: flex; flex-direction: column; align-items: center; gap: 14px; }
      .ra-pie { position: relative; width: 210px; height: 210px; border-radius: 50%; box-shadow: 0 10px 24px rgba(27,31,107,.12); }
      .ra-pie-lbl { position: absolute; transform: translate(-50%, -50%); color: #fff; font-weight: 800; font-size: 13px; text-shadow: 0 1px 4px rgba(0,0,0,.55); pointer-events: none; }
      .ra-top-box { width: 100%; display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 16px; background: #FDEEE2; border: 1px solid #F5D7BE; }
      .ra-top-ic { width: 36px; height: 36px; border-radius: 10px; background: #5C2C16; color: #fff; display: grid; place-items: center; flex: none; font-weight: 800; }
      .ra-top-name { font-weight: 800; color: var(--ink); font-size: 14px; }
      .ra-top-sub { font-size: 12px; color: var(--mut); font-weight: 600; }
      .ra-leg-col { display: flex; flex-direction: column; gap: 8px; }
      .ra-leg-item { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 14px; border-radius: 14px; background: var(--cream); border: 1px solid var(--line); }
      .ra-leg-left { display: flex; align-items: center; gap: 10px; font-weight: 700; color: var(--ink); }
      .ra-leg-dot { width: 14px; height: 14px; border-radius: 50%; flex: none; display: inline-block; }
      .ra-leg-val { font-size: 16px; font-weight: 800; color: var(--navy); }

      .ra-ov { position: fixed; inset: 0; z-index: 9000; display: grid; place-items: center; padding: 16px;
               background: rgba(15, 18, 68, .55); backdrop-filter: blur(3px); }
      .ra-ov[hidden] { display: none; }
      #raStrukOv { z-index: 9100; }
      .ra-box { width: min(480px, 100%); max-height: 90vh; display: flex; flex-direction: column; overflow: hidden;
                background: #fff; border-radius: 22px; box-shadow: 0 30px 80px rgba(15, 18, 68, .45); }
      .ra-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; padding: 16px 18px; color: #fff;
                 background: radial-gradient(circle at 1px 1px, rgba(255,255,255,.16) 1.4px, transparent 0) 0 0 / 12px 12px,
                             linear-gradient(135deg, var(--red), var(--red-d)); }
      .ra-head h4 { margin: 0; font-size: 16.5px; font-weight: 800; }
      .ra-head p { margin: 2px 0 0; font-size: 12.5px; color: rgba(255,255,255,.9); }
      .ra-x { flex: none; width: 32px; height: 32px; border: 0; border-radius: 50%; background: rgba(0,0,0,.22); color: #fff; font-size: 20px; line-height: 1; cursor: pointer; }
      .ra-list { flex: 1; overflow-y: auto; padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; }
      .ra-empty { padding: 30px 10px; text-align: center; color: var(--mut); font-size: 14px; }
      .ra-tx { padding: 12px 14px; border: 1px solid var(--line); border-radius: 16px; background: var(--cream); }
      .ra-tx-top { display: flex; justify-content: space-between; gap: 10px; font-size: 12.5px; color: var(--mut); font-weight: 700; }
      .ra-tx-top b { color: var(--navy); }
      .ra-tx-cust { margin: 4px 0; font-size: 14px; font-weight: 800; color: var(--ink); }
      .ra-tx ul { margin: 0 0 6px; padding: 0; list-style: none; font-size: 13px; color: var(--ink); }
      .ra-tx-bot { display: flex; justify-content: space-between; align-items: center; gap: 10px; font-size: 12.5px; color: var(--mut); font-weight: 700; }
      .ra-tx-bot b { font-size: 14px; color: var(--red-d); }
      .ra-rcp-row { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 13px 15px;
                    border: 1px solid var(--line); border-radius: 16px; background: var(--cream); }
      .ra-rcp-info b { display: block; font-size: 14.5px; font-weight: 800; color: var(--navy); }
      .ra-rcp-info span { display: block; font-size: 12px; font-weight: 600; color: var(--mut); margin-top: 2px; }
      .ra-rcp-val { font-size: 15px; font-weight: 800; color: var(--red-d); white-space: nowrap; }
      .ra-strk-btn { margin-top: 10px; width: 100%; border: 0; border-radius: 12px; padding: 10px; cursor: pointer;
                     background: var(--navy-l); color: var(--navy); font: 800 13px var(--font); transition: background .15s, color .15s; }
      .ra-strk-btn:hover { background: var(--navy); color: #fff; }
      .ra-foot { padding: 14px 18px 18px; border-top: 2px dashed var(--line); display: flex; flex-direction: column; gap: 8px; }
      .ra-foot div { display: flex; justify-content: space-between; align-items: center; gap: 12px; font-size: 14px; font-weight: 700; color: var(--mut); }
      .ra-foot b { font-size: 16px; font-weight: 800; color: var(--navy); }
      .ra-foot .ra-total b { font-size: 18px; color: var(--red-d); }

      .ra-strk-wrap { width: min(360px, 100%); max-height: 92vh; overflow-y: auto; background: #fff; border-radius: 18px; padding: 24px 20px 18px;
                      box-shadow: 0 30px 80px rgba(15,18,68,.45); color: #111;
                      font-family: 'Courier New', ui-monospace, monospace; font-size: 12.5px; line-height: 1.5; }
      .ra-sh { text-align: center; }
      .ra-sh img { height: 44px; }
      .ra-sh h4 { margin: 4px 0 0; font: 800 17px 'Courier New', ui-monospace, monospace; letter-spacing: 1px; }
      .ra-sh p { margin: 0; font-size: 11.5px; }
      .ra-dash { border-top: 2px dashed #999; margin: 10px 0; }
      .ra-r { display: flex; justify-content: space-between; gap: 10px; }
      .ra-r span:last-child { text-align: right; }
      .ra-it { margin-bottom: 6px; }
      .ra-tot { font-weight: 800; font-size: 14px; }
      .ra-ty { text-align: center; font-size: 11.5px; }
      .ra-ty p { margin: 2px 0; }
      .ra-strk-actions { display: flex; gap: 10px; margin-top: 14px; font-family: var(--font); }
      .ra-b { flex: 1; border: 0; cursor: pointer; font: 800 14px var(--font); padding: 12px 14px; border-radius: 14px; color: #fff;
              background: linear-gradient(135deg, var(--red), var(--red-d)); }
      .ra-b.ghost { background: #F4EEE9; color: var(--ink); }

      @media (max-width: 560px) {
        .ra-tabs { grid-template-columns: 1fr; }
        .ra-stats { grid-template-columns: 1fr; }
        .ra-grid { gap: 4px; }
        .ra-day { min-height: 40px; border-radius: 10px; font-size: 13px; }
      }
      @media print {
        body { display: block; height: auto; overflow: visible; background: #fff; }
        body > *:not(#raStrukOv) { display: none !important; }
        #raStrukOv { position: static; display: block; padding: 0; background: none; backdrop-filter: none; }
        .ra-strk-wrap { box-shadow: none; max-height: none; overflow: visible; width: 80mm; margin: 0 auto; padding: 0; }
        .ra-strk-actions { display: none; }
      }
    `;
    const s = document.createElement('style');
    s.textContent = css;
    document.head.appendChild(s);
  }

  // ---------- 2. Menu sidebar + panel ----------
  function injectView() {
    // menu di sidebar (paling bawah daftar menu)
    const nav = document.createElement('li');
    nav.className = 'nav-item';
    nav.id = 'nav-riwayat-admin';
    nav.innerHTML = `
      <a href="#" onclick="switchView('riwayat-admin', event)">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>
        Riwayat Pemesanan
      </a>`;
    const navLast = el('nav-cart-list');
    if (navLast) navLast.insertAdjacentElement('afterend', nav);
    else document.querySelector('#sidebar .nav-list').appendChild(nav);
    nav.querySelector('a').addEventListener('click', load);

    // panel (halaman) kalender + diagram popularitas menu keseluruhan
    const view = document.createElement('div');
    view.id = 'view-riwayat-admin';
    view.className = 'view-section';
    view.innerHTML = `
      <div class="table-container">
        <div class="ra-tabs" role="tablist">
          <button type="button" class="ra-tab active" id="raTabDetail" data-mode="detail">Rincian Transaksi</button>
          <button type="button" class="ra-tab" id="raTabRecap" data-mode="recap">Rekapitulasi Semua Gerobak</button>
        </div>
        <div id="raCartWrap">
          <label class="ra-label" for="raCart">Pilih Gerobak</label>
          <select class="ra-select" id="raCart"></select>
        </div>
        <div class="ra-top">
          <button class="ra-nav" id="raPrev" type="button" aria-label="Bulan sebelumnya">‹</button>
          <h3 id="raTitle">Riwayat Pemesanan</h3>
          <button class="ra-nav" id="raNext" type="button" aria-label="Bulan berikutnya">›</button>
        </div>
        <p class="ra-note" id="raNote">Klik tanggal untuk melihat riwayat transaksi dan struk pada hari itu.</p>
        <div class="ra-stats" id="raStats"></div>
        <button class="btn ra-month-btn" id="raMonthBtn" type="button"></button>
        <div class="ra-grid" id="raGrid"></div>
        <p class="ra-legend">Angka merah = jumlah transaksi pada tanggal tersebut.</p>
      </div>
      <div class="table-container ra-pop-card" id="raPopCard">
        <div class="ra-pop-head">
          <div>
            <h3>Statistik Popularitas Menu</h3>
            <p class="ra-note" id="raPopPeriode" style="margin:2px 0 0">Periode: Keseluruhan</p>
          </div>
          <span class="live"><i></i> REALTIME</span>
        </div>
        <div class="ra-pop-body" id="raPopBody"></div>
      </div>`;
    const viewLast = el('view-cart-list');
    if (viewLast) viewLast.insertAdjacentElement('afterend', view);
    else el('main-content').appendChild(view);

    // popup riwayat
    const ov = document.createElement('div');
    ov.id = 'raOv';
    ov.className = 'ra-ov';
    ov.hidden = true;
    ov.innerHTML = `
      <div class="ra-box" role="dialog" aria-modal="true">
        <div class="ra-head">
          <div><h4 id="raPopTitle"></h4><p id="raPopSub"></p></div>
          <button class="ra-x" type="button" id="raClose" aria-label="Tutup">×</button>
        </div>
        <div class="ra-list" id="raList"></div>
        <div class="ra-foot">
          <div><span>Jumlah kopi terjual</span><b id="raCups"></b></div>
          <div class="ra-total"><span>Total transaksi</span><b id="raSum"></b></div>
        </div>
      </div>`;
    document.body.appendChild(ov);

    // popup struk
    const so = document.createElement('div');
    so.id = 'raStrukOv';
    so.className = 'ra-ov';
    so.hidden = true;
    so.innerHTML = `
      <div class="ra-strk-wrap">
        <div id="raStrukPaper"></div>
        <div class="ra-strk-actions">
          <button class="ra-b ghost" type="button" id="raStrukClose">Tutup</button>
          <button class="ra-b" type="button" id="raStrukPrint">Cetak / Simpan PDF</button>
        </div>
      </div>`;
    document.body.appendChild(so);

    // interaksi
    el('raTabDetail').addEventListener('click', () => setMode('detail'));
    el('raTabRecap').addEventListener('click', () => setMode('recap'));
    el('raCart').addEventListener('change', () => {
      selCartId = el('raCart').value;
      orders = [];
      receipts = [];
      load();
    });
    el('raGrid').addEventListener('click', e => {
      const b = e.target.closest('.ra-day');
      if (b) openPopup({ type: 'day', day: Number(b.dataset.day) });
    });
    el('raMonthBtn').addEventListener('click', () => openPopup({ type: 'month' }));
    el('raPrev').addEventListener('click', () => changeMonth(-1));
    el('raNext').addEventListener('click', () => changeMonth(1));
    el('raClose').addEventListener('click', closePopup);
    ov.addEventListener('click', e => { if (e.target === ov) closePopup(); });
    el('raList').addEventListener('click', e => {
      const b = e.target.closest('.ra-strk-btn');
      if (b) showStruk(b.dataset.id);
    });
    el('raStrukClose').addEventListener('click', closeStruk);
    el('raStrukPrint').addEventListener('click', () => window.print());
    so.addEventListener('click', e => { if (e.target === so) closeStruk(); });
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      if (!so.hidden) closeStruk(); else closePopup();
    });
  }

  function setMode(nextMode) {
    if (mode === nextMode) return;
    mode = nextMode;
    closePopup();
    el('raTabDetail').classList.toggle('active', mode === 'detail');
    el('raTabRecap').classList.toggle('active', mode === 'recap');
    el('raCartWrap').hidden = mode !== 'detail';
    el('raNote').textContent = mode === 'detail'
      ? 'Klik tanggal untuk melihat riwayat transaksi dan struk pada hari itu.'
      : 'Klik tanggal untuk melihat rekapitulasi total transaksi dari semua gerobak pada hari itu.';
    renderCalendar();
  }

  // ---------- 3. Pilih gerobak & ambil data ----------
  function cartList() {
    return typeof carts !== 'undefined' && Array.isArray(carts) ? carts : [];
  }

  // isi dropdown gerobak dari daftar gerobak admin (otomatis ikut berubah)
  function fillCarts() {
    const list = cartList();
    const s = el('raCart');
    const sig = list.map(c => c.id + '|' + c.name + '|' + c.abang).join(',');

    if (s.dataset.sig !== sig) {
      s.innerHTML = '';
      if (!list.length) {
        const o = document.createElement('option');
        o.textContent = 'Belum ada gerobak terdaftar';
        o.value = '';
        s.appendChild(o);
      }
      list.forEach(c => {
        const o = document.createElement('option');
        o.value = c.id;
        o.textContent = c.name + ' — Abang ' + c.abang;
        s.appendChild(o);
      });
      s.dataset.sig = sig;
    }

    if (!list.some(c => c.id === selCartId)) selCartId = list.length ? list[0].id : null;
    s.value = selCartId || '';
  }

  async function loadAllOrders() {
    const list = cartList();
    if (!list.length) { allOrders = []; return; }
    try {
      const h = { Authorization: 'Bearer ' + token };
      const results = await Promise.all(
        list.map(c => fetch('/api/carts/' + c.id + '/orders', { headers: h })
          .then(r => r.ok ? r.json() : [])
          .then(arr => Array.isArray(arr) ? arr.map(o => ({
            ...o,
            cartId: o.cartId || c.id,
            cartName: o.cartName || c.name,
            abang: o.abang || c.abang
          })) : [])
          .catch(() => []))
      );
      allOrders = results.flat();
    } catch (e) {
      console.error('Gagal memuat seluruh transaksi gerobak', e);
    }
  }

  async function load() {
    fillCarts();
    renderCalendar();
    await loadAllOrders();
    renderPopularity();
    if (mode === 'recap') {
      renderCalendar();
      renderPopup();
    }
    if (!selCartId) { orders = []; receipts = []; renderCalendar(); return; }

    const id = selCartId;
    try {
      const h = { Authorization: 'Bearer ' + token };
      const [ro, rr] = await Promise.all([
        fetch('/api/carts/' + id + '/orders', { headers: h }),
        fetch('/api/admin/carts/' + id + '/receipts', { headers: h })
      ]);
      if (id !== selCartId || !ro.ok) return;   // admin sudah pindah gerobak / gagal
      orders = await ro.json();
      receipts = rr.ok ? await rr.json() : [];
      renderCalendar();
      renderPopup();
    } catch (e) {
      console.error('Gagal memuat riwayat pemesanan', e);
    }
  }

  // transaksi pada bulan yang sedang dilihat (tahun TAHUN)
  function monthOrders() {
    const source = mode === 'recap' ? allOrders : orders;
    return source.filter(o => {
      const t = timeOf(o);
      return t.getFullYear() === TAHUN && t.getMonth() === viewMonth;
    });
  }

  // geser bulan: arah -1 = bulan sebelumnya, +1 = bulan berikutnya (Januari - Desember TAHUN)
  function changeMonth(dir) {
    const n = viewMonth + dir;
    if (n < 0 || n > 11) return;
    viewMonth = n;
    renderCalendar();
  }

  // ---------- 4. Kalender ----------
  function renderCalendar() {
    const now = new Date();
    const y = TAHUN, m = viewMonth;
    const isCur = now.getFullYear() === y && now.getMonth() === m;
    const days = new Date(y, m + 1, 0).getDate();
    const offset = (new Date(y, m, 1).getDay() + 6) % 7; // minggu mulai hari Senin
    const mo = monthOrders();

    const perDay = {};
    mo.forEach(o => { const d = timeOf(o).getDate(); perDay[d] = (perDay[d] || 0) + 1; });

    el('raTitle').textContent = BULAN[m] + ' ' + y;
    el('raPrev').disabled = m === 0;
    el('raNext').disabled = m === 11;

    el('raStats').innerHTML = `
      <div class="ra-stat"><span>Transaksi ${BULAN[m]}</span><b>${mo.length}</b></div>
      <div class="ra-stat"><span>Kopi terjual</span><b>${mo.reduce((s, o) => s + cups(o), 0)}</b></div>
      <div class="ra-stat"><span>Total transaksi</span><b>${rupiah(mo.reduce((s, o) => s + o.total, 0))}</b></div>`;

    el('raMonthBtn').textContent = (mode === 'recap' ? 'Lihat rekapitulasi 1–' : 'Lihat riwayat 1–') + days + ' ' + BULAN[m] + ' ' + y;

    let h = HARI.map(d => `<div class="ra-dow">${d}</div>`).join('');
    for (let i = 0; i < offset; i++) h += '<div class="rw-blank ra-blank"></div>';
    for (let d = 1; d <= days; d++) {
      const cls = (isCur && d === now.getDate() ? ' today' : '') + (perDay[d] ? ' has' : '');
      h += `<button type="button" class="ra-day${cls}" data-day="${d}">
              ${d}<span class="ra-badge">${perDay[d] || ''}</span>
            </button>`;
    }
    el('raGrid').innerHTML = h;
  }

  // ---------- 5. Popup riwayat ----------
  function openPopup(s) {
    sel = s;
    renderPopup();
    el('raOv').hidden = false;
  }

  function closePopup() {
    sel = null;
    el('raOv').hidden = true;
  }

  function renderPopup() {
    if (!sel) return;

    const y = TAHUN, m = viewMonth;
    const days = new Date(y, m + 1, 0).getDate();
    let list = monthOrders();
    let title, sub;

    if (mode === 'recap') {
      if (sel.type === 'day') {
        list = list.filter(o => timeOf(o).getDate() === sel.day);
        title = 'Rekap ' + sel.day + ' ' + BULAN[m] + ' ' + y;
        sub = 'Semua Gerobak · ' + list.length + ' transaksi';
      } else {
        title = 'Rekap 1–' + days + ' ' + BULAN[m] + ' ' + y;
        sub = 'Semua Gerobak · ' + list.length + ' transaksi sebulan penuh';
      }

      const grouped = new Map();
      cartList().forEach(c => {
        grouped.set(c.id, { cartName: c.name, abang: c.abang, count: 0, cups: 0, total: 0 });
      });
      list.forEach(o => {
        const key = o.cartId || o.cartName || 'unknown';
        const cart = cartList().find(c => c.id === o.cartId);
        if (!grouped.has(key)) {
          grouped.set(key, {
            cartName: cart ? cart.name : (o.cartName || 'Gerobak'),
            abang: cart ? cart.abang : (o.abang || '-'),
            count: 0,
            cups: 0,
            total: 0
          });
        }
        const g = grouped.get(key);
        g.count += 1;
        g.cups += cups(o);
        g.total += Number(o.total) || 0;
      });

      const rows = Array.from(grouped.values()).filter(g => g.count > 0 || cartList().length > 0);

      el('raPopTitle').textContent = title;
      el('raPopSub').textContent = sub;

      el('raList').innerHTML = list.length
        ? rows.map(g => `
            <div class="ra-rcp-row">
              <div class="ra-rcp-info">
                <b>${esc(g.cartName)}</b>
                <span>Abang ${esc(g.abang)} · ${g.count} transaksi · ${g.cups} kopi</span>
              </div>
              <div class="ra-rcp-val">${rupiah(g.total)}</div>
            </div>`).join('')
        : '<div class="ra-empty">Belum ada transaksi pada periode ini.</div>';

      el('raCups').textContent = list.reduce((s, o) => s + cups(o), 0) + ' kopi';
      el('raSum').textContent = rupiah(list.reduce((s, o) => s + o.total, 0));
      return;
    }

    const cart = cartList().find(c => c.id === selCartId);
    const cartName = cart ? cart.name : '';

    if (sel.type === 'day') {
      list = list.filter(o => timeOf(o).getDate() === sel.day);
      title = 'Riwayat ' + sel.day + ' ' + BULAN[m] + ' ' + y;
      sub = cartName + ' · ' + list.length + ' transaksi';
    } else {
      title = 'Riwayat 1–' + days + ' ' + BULAN[m] + ' ' + y;
      sub = cartName + ' · ' + list.length + ' transaksi sebulan penuh';
    }

    list = list.slice().sort((a, b) => timeOf(a) - timeOf(b));

    el('raPopTitle').textContent = title;
    el('raPopSub').textContent = sub;

    el('raList').innerHTML = list.length
      ? list.map(o => {
          const t = timeOf(o);
          const stamp = (sel.type === 'month' ? t.getDate() + ' ' + BULAN[m] + ' · ' : '') + pad(t.getHours()) + '.' + pad(t.getMinutes());
          return `<div class="ra-tx">
            <div class="ra-tx-top"><span>${stamp}</span><b>${esc(o.code)}</b></div>
            <div class="ra-tx-cust">${esc(o.customerName)} · ${esc(o.customerPhone)}</div>
            <ul>${o.items.map(i => `<li>${i.qty}× ${esc(i.name)}</li>`).join('')}</ul>
            <div class="ra-tx-bot"><span>${payLabel(o.method)}</span><b>${rupiah(o.total)}</b></div>
            <button type="button" class="ra-strk-btn" data-id="${esc(o.id)}">Lihat Struk</button>
          </div>`;
        }).join('')
      : '<div class="ra-empty">Belum ada transaksi pada periode ini.</div>';

    el('raCups').textContent = list.reduce((s, o) => s + cups(o), 0) + ' kopi';
    el('raSum').textContent = rupiah(list.reduce((s, o) => s + o.total, 0));
  }

  // ---------- 6. Struk ----------
  function showStruk(orderId) {
    const o = orders.find(x => x.id === orderId);
    if (!o) return;

    const rc = receipts.find(r => r.id === o.receiptId);
    const cart = cartList().find(c => c.id === o.cartId);
    const no = rc ? rc.no : 'Belum dicetak';
    const d = timeOf(o);
    const qty = cups(o);

    const items = o.items.map(i => `
      <div class="ra-it">
        <div>${esc(i.name)}</div>
        <div class="ra-r"><span>${i.qty} x ${rpS(i.price)}</span><span>${rpS(i.subtotal)}</span></div>
      </div>`).join('');

    el('raStrukPaper').innerHTML = `
      <div class="ra-sh">
        <img src="gerobak.png" alt="">
        <h4>KOPI SEJUTA JIWA</h4>
        <p>Gerobak ${esc(cart ? cart.name : o.cartName)}</p>
        <p>Abang: ${esc(cart ? cart.abang : o.abang)}</p>
      </div>
      <div class="ra-dash"></div>
      <div class="ra-r"><span>No. Struk</span><span>${esc(no)}</span></div>
      <div class="ra-r"><span>Kode Pesanan</span><span>${esc(o.code)}</span></div>
      <div class="ra-r"><span>Tanggal</span><span>${d.toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' })}</span></div>
      <div class="ra-r"><span>Jam</span><span>${d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</span></div>
      <div class="ra-r"><span>Customer</span><span>${esc(o.customerName)}</span></div>
      <div class="ra-r"><span>Telepon</span><span>${esc(o.customerPhone)}</span></div>
      <div class="ra-dash"></div>
      ${items}
      <div class="ra-dash"></div>
      <div class="ra-r"><span>Jumlah Item</span><span>${qty}</span></div>
      <div class="ra-r ra-tot"><span>TOTAL</span><span>${rpS(o.total)}</span></div>
      <div class="ra-r"><span>Metode Bayar</span><span>${payLabel(o.method)}</span></div>
      <div class="ra-r"><span>Status</span><span>LUNAS</span></div>
      <div class="ra-dash"></div>
      <div class="ra-ty">
        <p>Terima kasih sudah jajan di</p>
        <p><b>KOPI SEJUTA JIWA</b></p>
        <p>Selamat menikmati kopinya!</p>
        <p>Simpan struk ini sebagai bukti pembelian.</p>
        ${rc ? `<p>Dicetak: ${fmtDT(rc.printedAt)}</p>` : '<p>(Struk belum dicetak oleh abang gerobak)</p>'}
      </div>`;

    el('raStrukOv').hidden = false;
  }

  function closeStruk() {
    el('raStrukOv').hidden = true;
  }

  // ---------- 7. Diagram Popularitas Menu (Keseluruhan & Realtime) ----------
  function renderPopularity() {
    const body = el('raPopBody');
    const periode = el('raPopPeriode');
    if (!body || !periode) return;

    periode.textContent = 'Periode: Keseluruhan (' + allOrders.length + ' transaksi)';

    const counts = {};
    let totalQty = 0;

    allOrders.forEach(o => {
      (o.items || []).forEach(it => {
        const name = String(it.name || 'Menu');
        const q = Number(it.qty) || 0;
        counts[name] = (counts[name] || 0) + q;
        totalQty += q;
      });
    });

    const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);

    if (!entries.length || totalQty === 0) {
      body.innerHTML = '<div class="ra-empty" style="grid-column:1/-1">Belum ada data penjualan menu secara keseluruhan.</div>';
      return;
    }

    let acc = 0;
    const slices = entries.map(([name, qty], idx) => {
      const color = PALETTE[idx % PALETTE.length];
      const pct = Math.round((qty / totalQty) * 100);
      const startDeg = (acc / totalQty) * 360;
      acc += qty;
      const endDeg = (acc / totalQty) * 360;
      return { name, qty, pct, color, startDeg, endDeg };
    });

    const grad = slices
      .map(s => `${s.color} ${s.startDeg.toFixed(2)}deg ${s.endDeg.toFixed(2)}deg`)
      .join(', ');

    const labelsOnPie = slices
      .map(s => {
        const midRad = (((s.startDeg + s.endDeg) / 2) - 90) * (Math.PI / 180);
        const rPct = 28;
        const left = 50 + rPct * Math.cos(midRad);
        const top = 50 + rPct * Math.sin(midRad);
        return `<span class="ra-pie-lbl" style="left:${left.toFixed(1)}%;top:${top.toFixed(1)}%">${s.pct}%</span>`;
      })
      .join('');

    const legendRows = slices
      .map(s => `
        <div class="ra-leg-item">
          <span class="ra-leg-left">
            <i class="ra-leg-dot" style="background:${s.color}"></i>
            ${esc(s.name)}
          </span>
          <b class="ra-leg-val">${s.pct}%</b>
        </div>
      `)
      .join('');

    const topMenu = slices[0];

    body.innerHTML = `
      <div class="ra-pie-col">
        <div class="ra-pie" style="background:conic-gradient(${grad})">
          ${labelsOnPie}
        </div>
        <div class="ra-top-box">
          <div class="ra-top-ic">↗</div>
          <div>
            <div class="ra-top-name">${esc(topMenu.name)}</div>
            <div class="ra-top-sub">Menjadi menu paling populer keseluruhan! (${topMenu.qty} terjual)</div>
          </div>
        </div>
      </div>
      <div class="ra-leg-col">
        ${legendRows}
      </div>
    `;
  }

  // ---------- Mulai ----------
  injectStyle();
  injectView();
  load();

  // realtime: segarkan tiap 5 detik saat panel / popup sedang dibuka
  setInterval(() => {
    const v = el('view-riwayat-admin');
    if ((v && v.classList.contains('active')) || sel) load();
  }, 5000);
})();
