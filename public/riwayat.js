/* ==========================================================================
   RIWAYAT PEMESANAN  (khusus dashboard abang gerobak - dipakai oleh vendor.html)
   --------------------------------------------------------------------------
   File ini berdiri sendiri. Isinya:
1. CSS kalender & popup       -> fungsi injectStyle()
2. Menu sidebar + panel       -> fungsi injectView()
3. Ambil data transaksi       -> fungsi load()   (dari /api/carts/:id/orders)
4. Kalender bulan ini         -> fungsi renderCalendar()
5. Popup riwayat              -> fungsi renderPopup()
6. Diagram popularitas menu   -> fungsi renderPopularity() (keseluruhan & realtime)
   Kalau ada error / mau ubah tampilan, cukup edit file ini saja.
   ========================================================================== */
(function () {
  'use strict';

  const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli',
                 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const HARI = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
  const PALETTE = ['#4A2511', '#D4A373', '#9C5A2B', '#F5DEC8', '#C87D32', '#6E3B1E', '#E6B88A'];

  let orders = [];   // semua pesanan gerobak ini
  let sel = null;    // { type: 'day', day: 12 }  atau  { type: 'month' }

  const TAHUN = 2026;   // tahun kalender yang ditampilkan
  const _now = new Date();
  let viewMonth = _now.getFullYear() === TAHUN ? _now.getMonth() : 0; // 0 = Januari ... 11 = Desember

  // ---------- helper ----------
  const el = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rupiah = n => 'Rp' + Number(n).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pad = n => String(n).padStart(2, '0');
  const cups = o => o.items.reduce((s, i) => s + i.qty, 0);
  const payLabel = m => m === 'qris' ? 'QRIS' : (m === 'cash' ? 'Tunai' : 'Transfer Bank BCA');
  const timeOf = o => new Date(o.orderedAt || o.createdAt);

  // ---------- 1. CSS ----------
  function injectStyle() {
    const css = `
      .rw-top { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 14px; }
      .rw-top h3 { margin: 0; }
      .rw-top { justify-content: space-between; }
      .rw-top h3 { flex: 1; justify-content: center; text-align: center; }
      .rw-nav { flex: none; width: 40px; height: 40px; border: 1px solid var(--line); border-radius: 50%; background: #fff; color: var(--navy);
                font: 800 22px/1 var(--font); cursor: pointer; display: grid; place-items: center; padding: 0 0 3px; transition: border-color .15s, background .15s; }
      .rw-nav:hover:not(:disabled) { border-color: var(--red); background: var(--red-l); }
      .rw-nav:disabled { opacity: .35; cursor: not-allowed; }
      .rw-note { font-size: 13px; color: var(--mut); margin: 0 0 14px; }
      .rw-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin-bottom: 16px; }
      .rw-stat { padding: 12px 14px; border-radius: 16px; background: var(--cream); border: 1px solid var(--line); }
      .rw-stat span { display: block; font-size: 12px; font-weight: 700; color: var(--mut); }
      .rw-stat b { display: block; margin-top: 2px; font-size: 16px; font-weight: 800; color: var(--navy); word-break: break-word; }
      .rw-month-btn { width: 100%; margin-bottom: 16px; }
      .rw-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; max-width: 640px; margin: 0 auto; }
      .rw-dow { text-align: center; padding: 4px 0; font-size: 11.5px; font-weight: 800; color: var(--mut); }
      .rw-blank { visibility: hidden; }
      .rw-day { aspect-ratio: 1 / 1; min-height: 44px; padding: 2px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px;
                border: 1px solid var(--line); border-radius: 12px; background: #fff; color: var(--ink);
                font: 700 14px var(--font); cursor: pointer; transition: border-color .15s, transform .15s; }
      .rw-day:hover { border-color: var(--red); transform: translateY(-1px); }
      .rw-day.today { background: var(--navy); border-color: var(--navy); color: #fff; }
      .rw-badge { display: none; min-width: 18px; padding: 0 6px; border-radius: 999px; background: var(--red); color: #fff; font-size: 10.5px; font-weight: 800; line-height: 17px; }
      .rw-day.has .rw-badge { display: inline-block; }
      .rw-day.has:not(.today) { background: var(--red-l); border-color: #F7C5C1; }
      .rw-day.today .rw-badge { background: var(--yellow); color: var(--navy); }
      .rw-legend { margin: 14px 0 0; text-align: center; font-size: 12px; color: var(--mut); }

      .rw-pop-card { margin-top: 16px; }
      .rw-pop-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 4px; }
      .rw-pop-head h3 { margin: 0; }
      .rw-pop-live { font-size: 11px; font-weight: 800; color: var(--ok); background: var(--ok-bg); padding: 5px 12px; border-radius: 999px; }
      .rw-pop-body { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 20px; align-items: center; margin-top: 14px; }
      .rw-pie-col { display: flex; flex-direction: column; align-items: center; gap: 14px; }
      .rw-pie { position: relative; width: 210px; height: 210px; border-radius: 50%; box-shadow: 0 10px 24px rgba(27,31,107,.12); }
      .rw-pie-lbl { position: absolute; transform: translate(-50%, -50%); color: #fff; font-weight: 800; font-size: 13px; text-shadow: 0 1px 4px rgba(0,0,0,.55); pointer-events: none; }
      .rw-top-box { width: 100%; display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 16px; background: #FDEEE2; border: 1px solid #F5D7BE; }
      .rw-top-ic { width: 36px; height: 36px; border-radius: 10px; background: #5C2C16; color: #fff; display: grid; place-items: center; flex: none; font-weight: 800; }
      .rw-top-name { font-weight: 800; color: var(--ink); font-size: 14px; }
      .rw-top-sub { font-size: 12px; color: var(--mut); font-weight: 600; }
      .rw-leg-col { display: flex; flex-direction: column; gap: 8px; }
      .rw-leg-item { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 14px; border-radius: 14px; background: var(--cream); border: 1px solid var(--line); }
      .rw-leg-left { display: flex; align-items: center; gap: 10px; font-weight: 700; color: var(--ink); }
      .rw-leg-dot { width: 14px; height: 14px; border-radius: 50%; flex: none; display: inline-block; }
      .rw-leg-val { font-size: 16px; font-weight: 800; color: var(--navy); }

      .rw-ov { position: fixed; inset: 0; z-index: 9000; display: grid; place-items: center; padding: 16px;
               background: rgba(15, 18, 68, .55); backdrop-filter: blur(3px); }
      .rw-ov[hidden] { display: none; }
      .rw-box { width: min(480px, 100%); max-height: 90vh; display: flex; flex-direction: column; overflow: hidden;
                background: #fff; border-radius: 22px; box-shadow: 0 30px 80px rgba(15, 18, 68, .45); }
      .rw-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; padding: 16px 18px; color: #fff;
                 background: radial-gradient(circle at 1px 1px, rgba(255,255,255,.16) 1.4px, transparent 0) 0 0 / 12px 12px,
                             linear-gradient(135deg, var(--red), var(--red-d)); }
      .rw-head h4 { margin: 0; font-size: 16.5px; font-weight: 800; }
      .rw-head p { margin: 2px 0 0; font-size: 12.5px; color: rgba(255,255,255,.9); }
      .rw-x { flex: none; width: 32px; height: 32px; border: 0; border-radius: 50%; background: rgba(0,0,0,.22); color: #fff; font-size: 20px; line-height: 1; cursor: pointer; }
      .rw-list { flex: 1; overflow-y: auto; padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; }
      .rw-empty { padding: 30px 10px; text-align: center; color: var(--mut); font-size: 14px; }
      .rw-tx { padding: 12px 14px; border: 1px solid var(--line); border-radius: 16px; background: var(--cream); }
      .rw-tx-top { display: flex; justify-content: space-between; gap: 10px; font-size: 12.5px; color: var(--mut); font-weight: 700; }
      .rw-tx-top b { color: var(--navy); }
      .rw-tx-cust { margin: 4px 0; font-size: 14px; font-weight: 800; color: var(--ink); }
      .rw-tx ul { margin: 0 0 6px; padding: 0; list-style: none; font-size: 13px; color: var(--ink); }
      .rw-tx-bot { display: flex; justify-content: space-between; align-items: center; gap: 10px; font-size: 12.5px; color: var(--mut); font-weight: 700; }
      .rw-tx-bot b { font-size: 14px; color: var(--red-d); }
      .rw-foot { padding: 14px 18px 18px; border-top: 2px dashed var(--line); display: flex; flex-direction: column; gap: 8px; }
      .rw-foot div { display: flex; justify-content: space-between; align-items: center; gap: 12px; font-size: 14px; font-weight: 700; color: var(--mut); }
      .rw-foot b { font-size: 16px; font-weight: 800; color: var(--navy); }
      .rw-foot .rw-total b { font-size: 18px; color: var(--red-d); }

      @media (max-width: 560px) {
        .rw-stats { grid-template-columns: 1fr; }
        .rw-grid { gap: 4px; }
        .rw-day { min-height: 40px; border-radius: 10px; font-size: 13px; }
      }
    `;
    const s = document.createElement('style');
    s.textContent = css;
    document.head.appendChild(s);
  }

  // ---------- 2. Menu sidebar + panel ----------
  function injectView() {
    // menu di sidebar (di bawah menu "Pesanan")
    const nav = document.createElement('li');
    nav.className = 'nav-item';
    nav.id = 'nav-riwayat';
    nav.innerHTML = `
      <a href="#" onclick="switchView('riwayat', event)">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>
        Riwayat Pemesanan
      </a>`;
    const navOrders = el('nav-orders');
    if (navOrders) navOrders.insertAdjacentElement('afterend', nav);
    else document.querySelector('#sidebar .nav-list, #sidebar ul').appendChild(nav);
    nav.querySelector('a').addEventListener('click', load);

    // panel (halaman) kalender + diagram popularitas menu keseluruhan
    const view = document.createElement('div');
    view.id = 'view-riwayat';
    view.className = 'view-section';
    view.innerHTML = `
      <div class="table-container">
        <div class="rw-top">
          <button class="rw-nav" id="rwPrev" type="button" aria-label="Bulan sebelumnya">‹</button>
          <h3 id="rwTitle">Riwayat Pemesanan</h3>
          <button class="rw-nav" id="rwNext" type="button" aria-label="Bulan berikutnya">›</button>
        </div>
        <p class="rw-note">Klik tanggal untuk melihat riwayat transaksi pada hari itu.</p>
        <div class="rw-stats" id="rwStats"></div>
        <button class="btn rw-month-btn" id="rwMonthBtn" type="button"></button>
        <div class="rw-grid" id="rwGrid"></div>
        <p class="rw-legend">Angka merah = jumlah transaksi pada tanggal tersebut.</p>
      </div>
      <div class="table-container rw-pop-card" id="rwPopCard">
        <div class="rw-pop-head">
          <div>
            <h3>Statistik Popularitas Menu</h3>
            <p class="rw-note" id="rwPopPeriode" style="margin:2px 0 0">Periode: Keseluruhan</p>
          </div>
          <span class="rw-pop-live">REALTIME</span>
        </div>
        <div class="rw-pop-body" id="rwPopBody"></div>
      </div>`;
    const viewOrders = el('view-orders');
    if (viewOrders) viewOrders.insertAdjacentElement('afterend', view);
    else el('main-content').appendChild(view);

    // popup riwayat
    const ov = document.createElement('div');
    ov.id = 'rwOv';
    ov.className = 'rw-ov';
    ov.hidden = true;
    ov.innerHTML = `
      <div class="rw-box" role="dialog" aria-modal="true">
        <div class="rw-head">
          <div><h4 id="rwPopTitle"></h4><p id="rwPopSub"></p></div>
          <button class="rw-x" type="button" id="rwClose" aria-label="Tutup">×</button>
        </div>
        <div class="rw-list" id="rwList"></div>
        <div class="rw-foot">
          <div><span>Jumlah kopi terjual</span><b id="rwCups"></b></div>
          <div class="rw-total"><span>Total transaksi</span><b id="rwSum"></b></div>
        </div>
      </div>`;
    document.body.appendChild(ov);

    // interaksi
    el('rwGrid').addEventListener('click', e => {
      const b = e.target.closest('.rw-day');
      if (b) openPopup({ type: 'day', day: Number(b.dataset.day) });
    });
    el('rwMonthBtn').addEventListener('click', () => openPopup({ type: 'month' }));
    el('rwClose').addEventListener('click', closePopup);
    el('rwPrev').addEventListener('click', () => changeMonth(-1));
    el('rwNext').addEventListener('click', () => changeMonth(1));
    ov.addEventListener('click', e => { if (e.target === ov) closePopup(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closePopup(); });
  }

  // ---------- 3. Ambil data ----------
  async function load() {
    renderCalendar();
    renderPopularity();
    if (typeof myCart === 'undefined' || !myCart) return;
    try {
      const r = await fetch('/api/carts/' + myCart.id + '/orders', {
        headers: { Authorization: 'Bearer ' + token }
      });
      if (!r.ok) return;
      orders = await r.json();
      renderCalendar();
      renderPopularity();
      renderPopup();
    } catch (e) {
      console.error('Gagal memuat riwayat pemesanan', e);
    }
  }

  // transaksi pada bulan yang sedang dilihat (tahun TAHUN)
  function monthOrders() {
    return orders.filter(o => {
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

    el('rwTitle').textContent = BULAN[m] + ' ' + y;
    el('rwPrev').disabled = m === 0;
    el('rwNext').disabled = m === 11;

    el('rwStats').innerHTML = `
      <div class="rw-stat"><span>Transaksi ${BULAN[m]}</span><b>${mo.length}</b></div>
      <div class="rw-stat"><span>Kopi terjual</span><b>${mo.reduce((s, o) => s + cups(o), 0)}</b></div>
      <div class="rw-stat"><span>Total transaksi</span><b>${rupiah(mo.reduce((s, o) => s + o.total, 0))}</b></div>`;

    el('rwMonthBtn').textContent = 'Lihat riwayat 1–' + days + ' ' + BULAN[m] + ' ' + y;

    let h = HARI.map(d => `<div class="rw-dow">${d}</div>`).join('');
    for (let i = 0; i < offset; i++) h += '<div class="rw-blank"></div>';
    for (let d = 1; d <= days; d++) {
      const cls = (isCur && d === now.getDate() ? ' today' : '') + (perDay[d] ? ' has' : '');
      h += `<button type="button" class="rw-day${cls}" data-day="${d}">
              ${d}<span class="rw-badge">${perDay[d] || ''}</span>
            </button>`;
    }
    el('rwGrid').innerHTML = h;
  }

  // ---------- 5. Popup riwayat ----------
  function openPopup(s) {
    sel = s;
    renderPopup();
    el('rwOv').hidden = false;
  }

  function closePopup() {
    sel = null;
    el('rwOv').hidden = true;
  }

  function renderPopup() {
    if (!sel) return;

    const y = TAHUN, m = viewMonth;
    const days = new Date(y, m + 1, 0).getDate();

    let list = monthOrders();
    let title, sub;

    if (sel.type === 'day') {
      list = list.filter(o => timeOf(o).getDate() === sel.day);
      title = 'Riwayat ' + sel.day + ' ' + BULAN[m] + ' ' + y;
      sub = list.length + ' transaksi';
    } else {
      title = 'Riwayat 1–' + days + ' ' + BULAN[m] + ' ' + y;
      sub = list.length + ' transaksi sebulan penuh';
    }

    list = list.slice().sort((a, b) => timeOf(a) - timeOf(b));

    el('rwPopTitle').textContent = title;
    el('rwPopSub').textContent = sub;

    el('rwList').innerHTML = list.length
      ? list.map(o => {
          const t = timeOf(o);
          const stamp = (sel.type === 'month' ? t.getDate() + ' ' + BULAN[m] + ' · ' : '') + pad(t.getHours()) + '.' + pad(t.getMinutes());
          return `<div class="rw-tx">
            <div class="rw-tx-top"><span>${stamp}</span><b>${esc(o.code)}</b></div>
            <div class="rw-tx-cust">${esc(o.customerName)} · ${esc(o.customerPhone)}</div>
            <ul>${o.items.map(i => `<li>${i.qty}× ${esc(i.name)}</li>`).join('')}</ul>
            <div class="rw-tx-bot"><span>${payLabel(o.method)}</span><b>${rupiah(o.total)}</b></div>
          </div>`;
        }).join('')
      : '<div class="rw-empty">Belum ada transaksi pada periode ini.</div>';

    el('rwCups').textContent = list.reduce((s, o) => s + cups(o), 0) + ' kopi';
    el('rwSum').textContent = rupiah(list.reduce((s, o) => s + o.total, 0));
  }

  // ---------- 6. Diagram Popularitas Menu (Keseluruhan & Realtime) ----------
  function renderPopularity() {
    const body = el('rwPopBody');
    const periode = el('rwPopPeriode');
    if (!body || !periode) return;

    periode.textContent = 'Periode: Keseluruhan (' + orders.length + ' transaksi)';

    const counts = {};
    let totalQty = 0;

    orders.forEach(o => {
      (o.items || []).forEach(it => {
        const name = String(it.name || 'Menu');
        const q = Number(it.qty) || 0;
        counts[name] = (counts[name] || 0) + q;
        totalQty += q;
      });
    });

    const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);

    if (!entries.length || totalQty === 0) {
      body.innerHTML = '<div class="rw-empty" style="grid-column:1/-1">Belum ada data penjualan menu secara keseluruhan.</div>';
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
        return `<span class="rw-pie-lbl" style="left:${left.toFixed(1)}%;top:${top.toFixed(1)}%">${s.pct}%</span>`;
      })
      .join('');

    const legendRows = slices
      .map(s => `
        <div class="rw-leg-item">
          <span class="rw-leg-left">
            <i class="rw-leg-dot" style="background:${s.color}"></i>
            ${esc(s.name)}
          </span>
          <b class="rw-leg-val">${s.pct}%</b>
        </div>
      `)
      .join('');

    const topMenu = slices[0];

    body.innerHTML = `
      <div class="rw-pie-col">
        <div class="rw-pie" style="background:conic-gradient(${grad})">
          ${labelsOnPie}
        </div>
        <div class="rw-top-box">
          <div class="rw-top-ic">↗</div>
          <div>
            <div class="rw-top-name">${esc(topMenu.name)}</div>
            <div class="rw-top-sub">Menjadi menu paling populer keseluruhan! (${topMenu.qty} terjual)</div>
          </div>
        </div>
      </div>
      <div class="rw-leg-col">
        ${legendRows}
      </div>
    `;
  }

  // ---------- Mulai ----------
  injectStyle();
  injectView();
  renderCalendar();
  renderPopularity();
  load();

  // realtime: segarkan tiap 5 detik saat panel / popup sedang dibuka
  setInterval(() => {
    const v = el('view-riwayat');
    if ((v && v.classList.contains('active')) || sel) load();
  }, 5000);
})();
