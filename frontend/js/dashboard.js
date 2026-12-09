'use strict';

const DASH = { period: pref.get('period', 'fy'), hidden: pref.get('hidden', []), custom: pref.get('custom', null), branch: pref.get('branch', ''), charts: {} };
const WID = [['kpi', 'KPI cards'], ['receivables', 'Receivables'], ['payables', 'Payables'], ['cash', 'Cash flow'], ['cashbank', 'Cash and bank balance'], ['gst', 'GST payable'], ['mix', 'Revenue by category'], ['revexp', 'Revenue vs expenses'], ['aging', 'Aging'], ['sales', 'Sales performance'], ['inv', 'Inventory overview'], ['top', 'Top customers'], ['act', 'Recent activity']];
const PERIODS = [['today', 'Today'], ['week', 'This Week'], ['month', 'This Month'], ['lastm', 'Last Month'], ['quarter', 'This Quarter'], ['fy', 'This Financial Year'], ['pfy', 'Previous Financial Year'], ['custom', 'Custom Range']];
const KP = [
  ['revenue', 'Total Revenue', inr, 'sales/invoices', 'Taxable value of sent invoices dated in the period (excl. GST)', 0, 1],
  ['expenses', 'Total Expenses', inr, 'purchases/bills', 'Taxable value of approved bills dated in the period (excl. GST)', 1, 1],
  ['profit', 'Net Profit', inr, 'purchases/bills', 'Revenue minus expenses for the period', 0, 1],
  ['cash', 'Cash and Bank Balance', inr, 'sales/payments-received', 'Opening balance + payments received − payments made', 0, 0],
  ['sales_growth', 'Sales Growth', v => v == null ? '—' : v.toFixed(1) + '%', 'sales/invoices', 'Revenue change vs the previous period of equal length', 0, 0],
  ['inventory_value', 'Inventory Value', inr, 'inventory/inventory-summary', 'Stock on hand × purchase price for tracked goods', 0, 0],
  ['gst_payable', 'GST Payable (est.)', inr, 'filing/gst-filing', 'Output GST on invoices less input GST on bills in the period. Estimate only.', 1, 1],
];
const pct = (c, p) => (p == null || num(p) === 0) ? null : (num(c) - num(p)) / Math.abs(num(p)) * 100;

function rangeFor(k) {
  const t = APP.today, [y, m, d] = t.split('-').map(Number), D = (yy, mm, dd) => iso(new Date(yy, mm, dd)), fy = m >= 4 ? y : y - 1;
  switch (k) {
    case 'today': return [t, t];
    case 'week': return [D(y, m - 1, d - new Date(y, m - 1, d).getDay()), t];
    case 'month': return [D(y, m - 1, 1), t];
    case 'lastm': return [D(y, m - 2, 1), D(y, m - 1, 0)];
    case 'quarter': return [D(y, Math.floor((m - 1) / 3) * 3, 1), t];
    case 'pfy': return [D(fy - 1, 3, 1), D(fy, 2, 31)];
    case 'custom': return DASH.custom ? [DASH.custom.s, DASH.custom.e] : rangeFor('fy');
    default: return [D(fy, 3, 1), t];
  }
}
function destroyCharts() {
  try {
    if (DASH._ro) {
      DASH._ro.disconnect();
      DASH._ro = null;
    }
    Object.values(DASH.charts).forEach(c => { if (c && c.destroy) c.destroy(); });
  } catch(e) {}
  DASH.charts = {};
}

function mkChart(root, id, cfg, has) {
  const cv = $('#' + id, root);
  if (!cv) return;
  if (!has) { cv.parentElement.innerHTML = '<div class="empty">No data for the selected period</div>'; return; }
  if (typeof Chart === 'undefined') {
    cv.parentElement.innerHTML = '<div class="empty" style="font-size:12px;color:var(--tx-muted);padding:20px 0;">Visual chart unavailable offline</div>';
    return;
  }
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const textColor = isDark ? '#cbd5e1' : '#bdc4cdff';
  const gridColor = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)';
  const ticks = v => '₹' + (Math.abs(v) >= 1e5 ? (v / 1e5).toFixed(1) + 'L' : Math.abs(v) >= 1e3 ? (v / 1e3) + 'K' : v);
  try {
    const chart = new Chart(cv, {
      ...cfg,
      options: {
        ...(cfg.options || {}),
        responsive: true, maintainAspectRatio: false, resizeDelay: 0, interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { position: 'bottom', labels: { boxWidth: 10, color: textColor } },
          tooltip: { callbacks: { label: c => ' ' + (c.dataset.label || c.label) + ': ' + inr(c.parsed.y != null ? c.parsed.y : c.parsed) } }
        },
        scales: cfg.type === 'doughnut' ? {} : {
          y: { ticks: { callback: ticks, color: textColor }, grid: { color: gridColor } },
          x: { ticks: { color: textColor }, grid: { display: false } }
        },
      },
    });
    DASH.charts[id] = chart;
    if (window.ResizeObserver && cv.parentElement) {
      if (!DASH._ro) {
        DASH._ro = new ResizeObserver(() => {
          Object.values(DASH.charts).forEach(c => { if (c && c.resize) c.resize(); });
        });
      }
      DASH._ro.observe(cv.parentElement);
    }
  } catch(err) {
    if (cv.parentElement) cv.parentElement.innerHTML = '<div class="empty" style="font-size:12px;color:var(--tx-muted);padding:20px 0;">Chart rendering error</div>';
  }
}

async function renderDashboard(root) {
  destroyCharts();
  const load = () => renderDashboard(root);
  PAGE.reload = load;
  const [s, e] = rangeFor(DASH.period);
  const head = `<div class="hd"><div><h1>Hello, ${esc(APP.user.name || 'admin')}</h1><div class="sub">${esc(APP.org.name)} · ${fd(s)} – ${fd(e)}</div></div></div>
<div class="tabs"><a class="on" href="#/home/dashboard">Dashboard</a><a href="#/home/getting-started">Getting Started</a><a href="#/home/recent-updates">Recent Updates</a></div>
<div class="dashboard-control-bar" aria-label="Dashboard controls">
  <select class="btn" id="per" aria-label="Date range">${(typeof opts === "function" ? opts : (list, sel) => (list || []).map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}"${String(v) === String(sel == null ? '' : sel) ? ' selected' : ''}>${esc(l)}</option>`; }).join(''))(PERIODS, DASH.period)}</select>
  <select class="btn" id="dashboard-branch" aria-label="Branch"><option value="">All branches</option></select>
  ${DASH.period === 'custom' ? `<input class="btn" type="date" id="d1" aria-label="From" value="${esc(s)}"><input class="btn" type="date" id="d2" aria-label="To" value="${esc(e)}">` : ''}
  <button class="btn" id="rf" type="button">Refresh</button><button class="btn" id="ex" type="button">Export</button><button class="btn" id="cu" type="button" aria-haspopup="true" aria-expanded="false">Customize</button>
  <div class="pop right" id="cum">${WID.map(w => `<label class="ck" style="padding:6px 10px"><input type="checkbox" data-w="${w[0]}" ${DASH.hidden.includes(w[0]) ? '' : 'checked'}> ${esc(w[1])}</label>`).join('')}<button class="mi" data-rl type="button">Reset layout</button></div>
</div>
<div id="dbody">${spinner}</div>`;
  root.innerHTML = head;
  const wire = D => {
    $('#per', root).onchange = ev => { DASH.period = ev.target.value; pref.set('period', DASH.period); if (DASH.period === 'custom' && !DASH.custom) DASH.custom = { s, e }; load(); };
    ['d1', 'd2'].forEach(i => { const el = $('#' + i, root); if (el) el.onchange = () => { const a = $('#d1', root).value, b = $('#d2', root).value; if (a && b) { DASH.custom = { s: a, e: b }; pref.set('custom', DASH.custom); load(); } }; });
    const branchSelect = $('#dashboard-branch', root);
    if (branchSelect) {
      branchSelect.value = DASH.branch || '';
      branchSelect.onchange = ev => { DASH.branch = ev.target.value; pref.set('branch', DASH.branch); load(); };
      api('lookup/branches/').then(branches => {
        if (!root.isConnected) return;
        branchSelect.innerHTML = '<option value="">All branches</option>' + (branches || []).map(branch =>
          `<option value="${esc(branch.id)}" ${String(DASH.branch) === String(branch.id) ? 'selected' : ''}>${esc(branch.name)}</option>`
        ).join('');
      }).catch(() => {});
    }
    $('#rf', root).onclick = () => { load(); toast('Dashboard refreshed'); };
    $('#cu', root).onclick = ev => { ev.stopPropagation(); const open = $('#cum', root).classList.toggle('on'); ev.currentTarget.setAttribute('aria-expanded', open ? 'true' : 'false'); };
    $('#cum', root).onclick = ev => {
      ev.stopPropagation();
      const w = ev.target.dataset.w;
      if (w) { DASH.hidden = ev.target.checked ? DASH.hidden.filter(x => x !== w) : [...DASH.hidden, w]; pref.set('hidden', DASH.hidden); applyHidden(root); }
      if (ev.target.hasAttribute('data-rl')) { DASH.hidden = []; pref.set('hidden', []); load(); }
    };
    $('#ex', root).onclick = () => { if (!D) { toast('Nothing to export yet.', 'err'); return; } exportCsv('dashboard-kpis', ['Metric', 'Value', 'Previous period'], KP.map(k => [k[1], D.kpis[k[0]].value == null ? '' : D.kpis[k[0]].value, D.kpis[k[0]].prev == null ? '' : D.kpis[k[0]].prev])); };
  };
  wire(null);
  let D;
  try {
    const dashboardParams = { start: s, end: e };
    if (DASH.branch) dashboardParams.branch_id = DASH.branch;
    D = await api('dashboard/?' + qs(dashboardParams));
  }
  catch (err) { if (!root.isConnected) return; $('#dbody', root).innerHTML = errBox(err.message, true); wire(null); return; }
  if (!root.isConnected) return;
  wire(D);
  const H = id => DASH.hidden.includes(id) ? ' hidden' : '';
  const total = APP.counts.customers + APP.counts.invoices + APP.counts.bills + APP.counts.items;
  const dl = (k, c) => {
    if (k[0] === 'sales_growth') return '<span class="nu">vs previous period</span>';
    if (!k[6]) return '<span class="nu">as of today</span>';
    const p = pct(c.value, c.prev);
    if (p == null) return num(c.value) === 0 ? '<span class="nu">no change</span>' : '<span class="nu">no previous data</span>';
    const good = (p >= 0) !== !!k[5];
    return `<span class="${good ? 'up' : 'dn'}">${p >= 0 ? '▲' : '▼'} ${Math.abs(p).toFixed(1)}%</span> <span class="nu">vs previous period</span>`;
  };
  const topMax = D.top_customers.length ? Math.max(...D.top_customers.map(c => num(c.value) + num(c.gst))) : 0;
  const AB = ['Current', '1–30 days', '31–60 days', '61–90 days', '90+ days'];
  const kpiIds = new Set(['revenue', 'expenses', 'profit', 'sales_growth', 'inventory_value']);
  const inventoryPct = D.inventory.percent || {};
  $('#dbody', root).innerHTML = `${total === 0 ? '<div class="note">No records yet. Open <a href="#/home/getting-started">Getting Started</a> to add your customers, items and first invoice.</div>' : ''}
<div class="financial-dashboard-grid">
  <section class="financial-kpi-row${H('kpi')}" data-w="kpi">
    ${KP.filter(k => kpiIds.has(k[0])).map(k => { const c = D.kpis[k[0]]; return `<a class="financial-kpi-card" href="#/${k[3]}" title="${esc(k[4])}"><div class="financial-kpi-label">${esc(k[1])}</div><div class="financial-kpi-value">${k[0] === 'sales_growth' ? k[2](c.value) : k[2](k[2] === inr ? c.value : num(c.value))}</div><div class="financial-kpi-detail">${dl(k, c)}</div></a>`; }).join('')}
  </section>
  <section class="financial-two-col" aria-label="Outstanding balances">
    <article class="financial-dashboard-card${H('receivables')}" data-w="receivables"><div class="financial-card-head"><div><h3>Total Receivables</h3><p>Outstanding customer balances</p></div><span class="financial-chip">${D.receivables.count} unpaid invoices</span></div><div class="financial-card-total">${inr(D.receivables.total)}</div><div class="financial-chart-sm"><canvas id="c5"></canvas></div><div class="financial-chart-legend"><span><i class="dot blue"></i>Current: <b>${inr(D.receivables.current)}</b></span><span><i class="dot amber"></i>Overdue: <b>${inr(D.receivables.overdue)}</b></span></div></article>
    <article class="financial-dashboard-card${H('payables')}" data-w="payables"><div class="financial-card-head"><div><h3>Total Payables</h3><p>Outstanding vendor balances</p></div><span class="financial-chip">${D.payables.count} unpaid bills</span></div><div class="financial-card-total">${inr(D.payables.total)}</div><div class="financial-chart-sm"><canvas id="c6"></canvas></div><div class="financial-chart-legend"><span><i class="dot blue"></i>Current: <b>${inr(D.payables.current)}</b></span><span><i class="dot amber"></i>Overdue: <b>${inr(D.payables.overdue)}</b></span></div></article>
  </section>
  <section class="financial-cash-grid" aria-label="Cash flow and balances">
    <article class="financial-dashboard-card${H('cash')}" data-w="cash"><div class="financial-card-head"><div><h3>Cash Flow</h3></div><p>${fd(s)} – ${fd(e)}</p></div><div class="financial-cash-metrics"><div><span>Opening</span><b>${inr(D.cash.opening)}</b></div><div><span>Incoming</span><b class="up">${inr(D.cash.incoming)}</b></div><div><span>Outgoing</span><b class="dn">${inr(D.cash.outgoing)}</b></div><div><span>Closing</span><b>${inr(D.cash.closing)}</b></div></div><div class="financial-chart-lg"><canvas id="c1"></canvas></div></article>
    <div class="financial-right-stack">
      <article class="financial-dashboard-card${H('cashbank')}" data-w="cashbank"><div class="financial-card-head"><div><h3>Cash and Bank Balance</h3></div><p>As of ${fd(e)}</p></div><div class="financial-card-total">${inr(D.cash_and_bank.total)}</div><div class="financial-chart-sm"><canvas id="c7"></canvas></div><div class="financial-chart-legend"><span><i class="dot rose"></i>Bank: <b>${inr(D.cash_and_bank.bank)}</b></span><span><i class="dot sky"></i>Cash: <b>${inr(D.cash_and_bank.cash)}</b></span></div></article>
      <article class="financial-dashboard-card${H('gst')}" data-w="gst"><div class="financial-card-head"><div><h3>GST Payable (est.)</h3></div><p>CGST, SGST and IGST</p></div><div class="financial-card-total">${inr(D.gst.net)}</div><div class="financial-chart-sm"><canvas id="c8"></canvas></div><div class="financial-chart-legend"><span><i class="dot indigo"></i>CGST: <b>${inr(D.gst.cgst)}</b></span><span><i class="dot violet"></i>SGST: <b>${inr(D.gst.sgst)}</b></span><span><i class="dot sky"></i>IGST: <b>${inr(D.gst.igst)}</b></span></div></article>
    </div>
  </section>
  <section class="financial-two-col" aria-label="Revenue analysis">
    <article class="financial-dashboard-card${H('mix')}" data-w="mix"><div class="financial-card-head"><div><h3>Revenue by Category</h3><p>Share of recognised revenue</p></div></div><div class="financial-donut-wrap"><div class="financial-donut"><canvas id="c3"></canvas><div class="financial-donut-center"><span>Total Revenue</span><b>${inr(D.kpis.revenue.value)}</b></div></div><div class="financial-category-list">${D.mix.length ? D.mix.map((m, i) => { const colors=['#2563eb','#7c3aed','#10b981','#f59e0b','#64748b','#ef4444','#6366f1']; const pctVal=D.kpis.revenue.value ? num(m.value)/num(D.kpis.revenue.value)*100 : 0; return `<div><i style="background:${colors[i%colors.length]}"></i><span>${esc(m.label)}</span><b>${inr(m.value)} <small>${pctVal.toFixed(1)}%</small></b></div>`; }).join('') : '<div class="empty">No category data</div>'}</div></div></article>
    <article class="financial-dashboard-card${H('revexp')}" data-w="revexp"><div class="financial-card-head"><div><h3>Revenue vs Expenses</h3><p>Monthly comparison</p></div><span class="financial-chip green">Net: ${inr(D.kpis.profit.value)}</span></div><div class="financial-chart-lg"><canvas id="c2"></canvas></div></article>
  </section>
  <section class="financial-two-col" aria-label="Aging and sales analysis">
    <article class="financial-dashboard-card${H('aging')}" data-w="aging"><div class="financial-card-head"><div><h3>Receivables &amp; Payables Aging</h3><p>Bucket distribution as of ${fd(e)}</p></div></div><div class="financial-chart-lg"><canvas id="c4"></canvas></div><div class="financial-chart-legend"><span><i class="dot blue"></i>Receivables: <b>${inr(D.receivables.total)}</b></span><span><i class="dot amber"></i>Payables: <b>${inr(D.payables.total)}</b></span></div></article>
    <article class="financial-dashboard-card${H('sales')}" data-w="sales"><div class="financial-card-head"><div><h3>Sales Performance</h3><p>Monthly invoiced and revenue trend</p></div></div><div class="financial-sales-pills"><div><span>Invoices</span><b>${D.sales.count}</b></div><div><span>Average invoice</span><b>${inr(D.sales.average)}</b></div><div><span>Paid</span><b class="up">${D.sales.paid}</b></div><div><span>Unpaid</span><b class="dn">${D.sales.unpaid}</b></div></div><div class="financial-chart-md"><canvas id="c9"></canvas></div></article>
  </section>
  <section class="financial-dashboard-card financial-inventory${H('inv')}" data-w="inv"><div class="financial-card-head"><div><h3>Inventory Overview</h3><p>Catalog health and valuation summary</p></div></div><div class="financial-inventory-grid">
    <div><span>Stock Value</span><b>${inr(D.inventory.value)}</b><div class="financial-progress"><i style="width:${D.inventory.value ? 100 : 0}%"></i></div></div>
    <div><span>Active Items</span><b>${D.inventory.active_items}</b><div class="financial-progress blue"><i style="width:${inventoryPct.active || 0}%"></i></div><small>${inventoryPct.active || 0}% catalog</small></div>
    <div><span>Low Stock</span><b>${D.inventory.low}</b><div class="financial-progress amber"><i style="width:${inventoryPct.low || 0}%"></i></div><small>${inventoryPct.low || 0}% of active items</small></div>
    <div><span>Out of Stock</span><b class="dn">${D.inventory.out}</b><div class="financial-progress rose"><i style="width:${inventoryPct.out || 0}%"></i></div><small>${inventoryPct.out || 0}% of active items</small></div>
  </div></section>
  <section class="financial-two-col" aria-label="Customers and activity">
    <article class="financial-dashboard-card${H('top')}" data-w="top"><div class="financial-card-head"><div><h3>Top Customers</h3><p>Taxable revenue and actual GST</p></div></div><div class="financial-chart-md"><canvas id="c10"></canvas></div></article>
    <article class="financial-dashboard-card${H('act')}" data-w="act"><div class="financial-card-head"><div><h3>Recent Activity</h3><p>Latest authorised transactions</p></div></div><div class="financial-activity-table">${activityList(D.activity)}</div></article>
  </section>
</div>`;
  const col = { b: '#2563eb', g: '#16865C', r: '#ef4444', o: '#f59e0b', sky: '#38bdf8', indigo: '#4f46e5', violet: '#a78bfa' }, N = a => a.map(num);
  const cin = N(D.cash.in), cout = N(D.cash.out), rv = N(D.monthly.revenue), ex = N(D.monthly.expenses), ar = N(D.aging.receivable), ap = N(D.aging.payable), mix = D.mix;
  let running = num(D.cash.opening);
  const cumulative = cin.map((v, i) => { running += v - cout[i]; return running; });
  mkChart(root, 'c1', { type: 'bar', data: { labels: D.cash.labels, datasets: [{ type: 'bar', label: 'Incoming', data: cin, backgroundColor: 'rgba(37,99,235,.92)', borderRadius: 5 }, { type: 'bar', label: 'Outgoing', data: cout, backgroundColor: 'rgba(239,68,68,.88)', borderRadius: 5 }, { type: 'line', label: 'Net Cash Position', data: cumulative, borderColor: '#f4772b', backgroundColor: '#f4772b', tension: .35, pointRadius: 3 }] } }, cin.concat(cout).some(Boolean));
  mkChart(root, 'c2', { type: 'line', data: { labels: D.monthly.labels, datasets: [{ label: 'Revenue', data: rv, borderColor: col.b, backgroundColor: 'rgba(37,99,235,.18)', fill: true, tension: .35 }, { label: 'Expenses', data: ex, borderColor: col.o, backgroundColor: 'rgba(245,158,11,.16)', fill: true, tension: .35 }, { label: 'Net Profit', data: rv.map((v,i) => v-ex[i]), borderColor: '#7c3aed', fill: false, tension: .35 }] } }, D.monthly.has_data);
  mkChart(root, 'c3', { type: 'doughnut', data: { labels: mix.map(m => m.label), datasets: [{ data: mix.map(m => num(m.value)), backgroundColor: ['#2563eb','#7c3aed','#10b981','#f59e0b','#64748b','#ef4444','#6366f1'], borderWidth: 3, borderColor: 'var(--surface-glass-solid, #fff)' }] } }, mix.length > 0);
  mkChart(root, 'c4', { type: 'bar', data: { labels: AB, datasets: [{ label: 'Receivables', data: ar, backgroundColor: col.b, borderRadius: 5 }, { label: 'Payables', data: ap, backgroundColor: col.o, borderRadius: 5 }] } }, ar.concat(ap).some(Boolean));
  mkChart(root, 'c5', { type: 'bar', options: { indexAxis: 'y' }, data: { labels: ['Receivables'], datasets: [{ label: 'Current', data: [num(D.receivables.current)], backgroundColor: col.b, borderRadius: 6, stack: 'receivables' }, { label: 'Overdue', data: [num(D.receivables.overdue)], backgroundColor: col.o, borderRadius: 6, stack: 'receivables' }] } }, num(D.receivables.total) > 0);
  mkChart(root, 'c6', { type: 'bar', options: { indexAxis: 'y' }, data: { labels: ['Payables'], datasets: [{ label: 'Current', data: [num(D.payables.current)], backgroundColor: col.b, borderRadius: 6, stack: 'payables' }, { label: 'Overdue', data: [num(D.payables.overdue)], backgroundColor: col.o, borderRadius: 6, stack: 'payables' }] } }, num(D.payables.total) > 0);
  mkChart(root, 'c7', { type: 'bar', options: { indexAxis: 'y' }, data: { labels: ['Balance'], datasets: [{ label: 'Bank Account', data: [num(D.cash_and_bank.bank)], backgroundColor: '#e11d48', borderRadius: 5 }, { label: 'Cash on Hand', data: [num(D.cash_and_bank.cash)], backgroundColor: col.sky, borderRadius: 5 }] } }, num(D.cash_and_bank.bank) !== 0 || num(D.cash_and_bank.cash) !== 0);
  mkChart(root, 'c8', { type: 'bar', options: { indexAxis: 'y' }, data: { labels: ['GST'], datasets: [{ label: 'CGST', data: [num(D.gst.cgst)], backgroundColor: col.indigo, borderRadius: 5 }, { label: 'SGST', data: [num(D.gst.sgst)], backgroundColor: col.violet, borderRadius: 5 }, { label: 'IGST', data: [num(D.gst.igst)], backgroundColor: col.sky, borderRadius: 5 }] } }, num(D.gst.net) > 0);
  const salesGross = N(D.sales.monthly_gross || []), salesCounts = (D.sales.monthly_counts || []);
  mkChart(root, 'c9', { type: 'line', data: { labels: D.monthly.labels, datasets: [{ label: 'Net Sales Revenue', data: rv, borderColor: col.b, backgroundColor: 'rgba(37,99,235,.22)', fill: true, tension: .35, pointRadius: 3 }, { label: 'Gross Invoiced', data: salesGross, borderColor: col.sky, borderDash: [4,4], fill: false, tension: .35, pointRadius: 3 }] } }, D.monthly.has_data || salesCounts.some(Boolean));
  const topCustomers = D.top_customers || [];
  mkChart(root, 'c10', { type: 'bar', options: { indexAxis: 'y' }, data: { labels: topCustomers.map(c => c.name), datasets: [{ label: 'Taxable Revenue', data: topCustomers.map(c => num(c.value)), backgroundColor: col.b, borderRadius: { topLeft: 5, bottomLeft: 5 } }, { label: 'Actual GST', data: topCustomers.map(c => num(c.gst)), backgroundColor: '#93c5fd', borderRadius: { topRight: 5, bottomRight: 5 } }] } }, topCustomers.length > 0);
}
function applyHidden(root) {
  $$('[data-w]', root).forEach(el => { if (el.tagName !== 'INPUT') el.classList.toggle('hidden', DASH.hidden.includes(el.dataset.w)); });
}
const ACT_ROUTE = { invoice: 'sales/invoices', payment_received: 'sales/payments-received', bill: 'purchases/bills', payment_made: 'purchases/payments-made', stock: 'inventory/stock-adjustments' };
function activityList(list) {
  if (!list.length) return '<div class="empty">No activity yet</div>';
  return `<table class="financial-activity-grid"><thead><tr><th>Reference</th><th>Party</th><th class="r">Amount</th><th>Date</th><th>Status</th></tr></thead><tbody>${list.map(a => `<tr><td><a href="#/${ACT_ROUTE[a.type] || 'home/dashboard'}">${esc(a.reference || a.title)}</a></td><td>${esc(a.party || a.detail || '—')}</td><td class="r">${a.amount != null ? inr(a.amount) : '—'}</td><td>${fd(a.date)}</td><td><span class="financial-status">${esc(a.status || 'posted')}</span></td></tr>`).join('')}</tbody></table>`;
}
function exportCsv(name, head, rows) {
  const q = v => { let s = String(v); if (/^[=+\-@\t\r]/.test(s) && isNaN(Number(s))) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const b = new Blob(['\ufeff' + [head, ...rows].map(r => r.map(q).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = slug(name) + '.csv'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 500);
}

window.addEventListener('convosis:appearance', () => {
  if (PAGE.reload && (location.hash.includes('dashboard') || !location.hash.slice(2))) {
    PAGE.reload();
  }
});

if (typeof window !== 'undefined') {
  window.renderDashboard = renderDashboard;
}
