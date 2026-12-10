'use strict';

const DASH = { period: 'fy', hidden: [], custom: null, previousPeriod: null, charts: {}, requestId: 0, refreshInFlight: false, preferencesLoaded: false, preferenceSave: Promise.resolve(), preferencesPromise: null };
const WID = [['kpi', 'KPI cards'], ['receivables', 'Receivables'], ['payables', 'Payables'], ['cash', 'Cash flow'], ['cash_bank', 'Cash and bank'], ['gst', 'GST payable'], ['mix', 'Revenue by category'], ['revexp', 'Revenue vs expenses'], ['aging', 'Aging'], ['sales', 'Sales performance'], ['inv', 'Inventory overview'], ['top', 'Top customers'], ['act', 'Recent activity']];
const PERIODS = [['today', 'Today'], ['week', 'This Week'], ['month', 'This Month'], ['lastm', 'Last Month'], ['quarter', 'This Quarter'], ['fy', 'This Financial Year'], ['pfy', 'Previous Financial Year'], ['custom', 'Custom Range']];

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
  if (DASH._ro) { DASH._ro.disconnect(); DASH._ro = null; }
  Object.values(DASH.charts).forEach(chart => { if (chart?.destroy) chart.destroy(); });
  DASH.charts = {};
}

function chartDefaults() {
  if (typeof Chart === 'undefined') return;
  Chart.defaults.font.family = "'Inter', system-ui, -apple-system, sans-serif";
  Chart.defaults.color = '#64748b';
  Chart.defaults.plugins.tooltip.backgroundColor = '#0f172a';
  Chart.defaults.plugins.tooltip.titleColor = '#f8fafc';
  Chart.defaults.plugins.tooltip.bodyColor = '#e2e8f0';
  Chart.defaults.plugins.tooltip.padding = 10;
  Chart.defaults.plugins.tooltip.cornerRadius = 8;
  Chart.defaults.plugins.tooltip.displayColors = true;
}

function makeChart(id, config, mount) {
  if (typeof Chart === 'undefined') return;
  const canvas = document.getElementById(id);
  if (!canvas) return;
  if (typeof mount === 'boolean' && !mount) return;
  const chart = new Chart(canvas, config);
  DASH.charts[id] = chart;
}

function dashboardPreferenceKey() {
  return `dashboard_layout:${APP.org?.id || APP.org?.name || 'default'}:${APP.user?.id || APP.user?.username || 'user'}`;
}

function dashboardPeriodPreferenceKey() {
  return `dashboard_period:${APP.org?.id || APP.org?.name || 'default'}:${APP.user?.id || APP.user?.username || 'user'}`;
}

async function loadDashboardPreferences() {
  const orgKey = String(APP.org?.id || APP.org?.name || 'default');
  const userKey = String(APP.user?.id || APP.user?.username || 'user');
  const preferenceScope = `${orgKey}:${userKey}`;
  if (DASH.preferencesLoaded && DASH.preferenceScope === preferenceScope) return DASH.preferencesPromise;
  DASH.preferencesLoaded = true;
  DASH.preferenceScope = preferenceScope;
  DASH.period = 'fy';
  DASH.custom = null;
  DASH.hidden = [];
  try {
    const savedPeriod = pref.get(dashboardPeriodPreferenceKey(), null);
    const savedLayout = pref.get(dashboardPreferenceKey(), null);
    if (savedPeriod && PERIODS.some(option => option[0] === savedPeriod)) DASH.period = savedPeriod;
    if (savedLayout?.custom && typeof savedLayout.custom === 'object') DASH.custom = savedLayout.custom;
    if (savedLayout && Array.isArray(savedLayout.hidden)) DASH.hidden = savedLayout.hidden.filter(key => WID.some(option => option[0] === key));
  } catch (error) {
    console.warn('Could not load local dashboard preferences.', error);
  }
  DASH.preferencesPromise = (async () => {
    try {
      const remote = await api('/settings/me/field-preferences/');
      if (DASH.preferenceScope !== preferenceScope) return;
      const stored = remote?.field_preferences?.dashboard_preferences;
      const server = stored && typeof stored === 'object' ? stored[orgKey] : null;
      if (server && typeof server === 'object') {
        if (PERIODS.some(option => option[0] === server.period)) DASH.period = server.period;
        if (server.custom && typeof server.custom === 'object') DASH.custom = server.custom;
        if (Array.isArray(server.hidden)) DASH.hidden = server.hidden.filter(key => WID.some(option => option[0] === key));
        pref.set(dashboardPeriodPreferenceKey(), DASH.period);
        pref.set(dashboardPreferenceKey(), { custom: DASH.custom, hidden: DASH.hidden });
      }
    } catch (error) {
      console.warn('Could not load dashboard preferences from the account.', error);
    }
  })();
  return DASH.preferencesPromise;
}

async function saveDashboardPreferences() {
  const orgKey = String(APP.org?.id || APP.org?.name || 'default');
  const preferenceScope = `${orgKey}:${APP.user?.id || APP.user?.username || 'user'}`;
  const snapshot = { period: DASH.period, custom: DASH.custom, hidden: [...DASH.hidden] };
  pref.set(dashboardPeriodPreferenceKey(), DASH.period);
  pref.set(dashboardPreferenceKey(), { custom: snapshot.custom, hidden: snapshot.hidden });
  const save = async () => {
    if (DASH.preferenceScope && DASH.preferenceScope !== preferenceScope) return;
    const remote = await api('/settings/me/field-preferences/');
    const preferences = remote?.field_preferences && typeof remote.field_preferences === 'object'
      ? JSON.parse(JSON.stringify(remote.field_preferences))
      : {};
    const dashboardPreferences = preferences.dashboard_preferences && typeof preferences.dashboard_preferences === 'object'
      ? preferences.dashboard_preferences
      : {};
    dashboardPreferences[orgKey] = snapshot;
    preferences.dashboard_preferences = dashboardPreferences;
    await api('/settings/me/field-preferences/', {
      method: 'PUT',
      body: { field_preferences: preferences },
    });
  };
  DASH.preferenceSave = DASH.preferenceSave.catch(() => {}).then(save).catch(error => {
    console.warn('Could not save dashboard preferences to the account.', error);
  });
  await DASH.preferenceSave;
}

async function renderDashboard(root) {
  destroyCharts();
  const requestId = ++DASH.requestId;
  await loadDashboardPreferences();
  if (requestId !== DASH.requestId || !root.isConnected) return false;
  const [start, end] = rangeFor(DASH.period);
  root.innerHTML = `
    <div class="hd dashboard-reference-header">
      <div><h1>Hello, ${esc(APP.user.name || 'admin')}</h1><div class="sub">${esc(APP.org.name)} · ${fd(start)} – ${fd(end)}</div></div>
      <div class="act dashboard-header-controls">
        <select class="btn dashboard-period-select" id="per" aria-label="Financial period">${opts(PERIODS, DASH.period)}</select>
        <button class="btn dashboard-control-btn" id="rf" type="button" title="Refresh dashboard"><i class="fa-solid fa-rotate-right"></i><span>Refresh</span></button>
        <div class="dashboard-control-wrap">
          <button class="btn dashboard-control-btn" id="ex" type="button" aria-haspopup="menu" aria-expanded="false"><i class="fa-solid fa-download"></i><span>Export</span></button>
          <div class="dashboard-export-menu" id="exm" role="menu" aria-hidden="true">
            <button type="button" role="menuitem" data-dashboard-export="csv">Export as CSV</button>
            <button type="button" role="menuitem" data-dashboard-export="pdf">Export as PDF</button>
          </div>
        </div>
        <div class="dashboard-control-wrap">
          <button class="btn dashboard-control-btn" id="cu" type="button" aria-haspopup="menu" aria-expanded="false">Customize</button>
          <div class="dashboard-customize-menu" id="cum" role="menu" aria-hidden="true">
            ${WID.map(w => `<label><input type="checkbox" data-w="${w[0]}" ${DASH.hidden.includes(w[0]) ? '' : 'checked'}><span>${esc(w[1])}</span></label>`).join('')}
            <button type="button" data-dashboard-reset>Reset layout</button>
          </div>
        </div>
      </div>
    </div>
    ${DASH.period === 'custom' ? `
      <div class="dashboard-custom-range" id="dashboard-custom-range">
        <label>From Date<input class="btn" type="date" id="d1" value="${esc(DASH.custom?.s || start)}"></label>
        <label>To Date<input class="btn" type="date" id="d2" value="${esc(DASH.custom?.e || end)}"></label>
        <div class="dashboard-custom-range-actions"><button class="btn p" type="button" id="custom-apply">Apply</button><button class="btn" type="button" id="custom-cancel">Cancel</button></div>
      </div>` : ''}
    <div class="tabs"><a class="on" href="#/home/dashboard">Dashboard</a><a href="#/home/getting-started">Getting Started</a><a href="#/home/recent-updates">Recent Updates</a></div>
    <div id="dbody">${spinner}</div>`;

    let exportedData = null;
    const reload = () => renderDashboard(root);
    const periodSelect = $('#per', root);
    if (periodSelect) periodSelect.onchange = event => {
      if (event.target.value === 'custom' && DASH.period !== 'custom') DASH.previousPeriod = DASH.period;
      DASH.period = event.target.value;
      if (DASH.period === 'custom' && !DASH.custom) DASH.custom = { s: start, e: end };
      if (DASH.period !== 'custom') {
        DASH.custom = null;
        DASH.previousPeriod = null;
      }
      saveDashboardPreferences();
      reload();
    };
    $('#custom-apply', root)?.addEventListener('click', () => {
      const from = $('#d1', root)?.value;
      const to = $('#d2', root)?.value;
      if (!from || !to) {
        toast('Select both From Date and To Date.', 'err');
        return;
      }
      if (from > to) {
        toast('From Date must not be after To Date.', 'err');
        return;
      }
      DASH.custom = { s: from, e: to };
      saveDashboardPreferences();
      reload();
    });
    $('#custom-cancel', root)?.addEventListener('click', () => {
      DASH.period = DASH.previousPeriod && DASH.previousPeriod !== 'custom' ? DASH.previousPeriod : 'fy';
      DASH.custom = null;
      DASH.previousPeriod = null;
      saveDashboardPreferences();
      reload();
    });
    $('#rf', root).onclick = async () => {
      if (DASH.refreshInFlight) return;
      DASH.refreshInFlight = true;
      const button = $('#rf', root);
      if (button) {
        button.disabled = true;
        button.classList.add('dashboard-refreshing');
      }
      try {
        if (await reload()) toast('Dashboard refreshed');
      } finally {
        DASH.refreshInFlight = false;
        if (button?.isConnected) {
          button.disabled = false;
          button.classList.remove('dashboard-refreshing');
        }
      }
    };
    const exportButton = $('#ex', root);
    const exportMenu = $('#exm', root);
    if (exportButton && exportMenu) exportButton.onclick = event => {
      event.stopPropagation();
      const open = exportMenu.classList.toggle('open');
      exportButton.setAttribute('aria-expanded', open ? 'true' : 'false');
      exportMenu.setAttribute('aria-hidden', open ? 'false' : 'true');
      closeDashboardMenu($('#cum', root), $('#cu', root));
    };
    exportMenu?.addEventListener('click', event => {
      const action = event.target.closest('[data-dashboard-export]');
      if (!action) return;
      event.stopPropagation();
      closeDashboardMenu(exportMenu, exportButton);
      if (!exportedData) {
        toast('Nothing to export yet.', 'err');
        return;
      }
      if (action.dataset.dashboardExport === 'csv') exportDashboardCsv(root, exportedData, start, end);
      else exportDashboardPdf(root, start, end);
    });
    const customize = $('#cu', root);
    const customizeMenu = $('#cum', root);
    if (customize && customizeMenu) customize.onclick = event => {
      event.stopPropagation();
      const open = customizeMenu.classList.toggle('open');
      customize.setAttribute('aria-expanded', open ? 'true' : 'false');
      customizeMenu.setAttribute('aria-hidden', open ? 'false' : 'true');
      closeDashboardMenu(exportMenu, exportButton);
    };
    if (customizeMenu) customizeMenu.onclick = event => {
      const reset = event.target.closest('[data-dashboard-reset]');
      if (reset) {
        event.stopPropagation();
        DASH.hidden = [];
        customizeMenu.querySelectorAll('input[data-w]').forEach(input => { input.checked = true; });
        saveDashboardPreferences();
        applyHidden(root);
        closeDashboardMenu(customizeMenu, customize);
        return;
      }
      const checkbox = event.target.closest('input[data-w]');
      if (checkbox) {
        const widget = checkbox.dataset.w;
        DASH.hidden = checkbox.checked ? DASH.hidden.filter(key => key !== widget) : [...DASH.hidden, widget];
        saveDashboardPreferences();
        applyHidden(root);
      }
    };
    const closeMenus = event => {
      if (exportMenu && !exportMenu.contains(event.target) && !exportButton?.contains(event.target)) closeDashboardMenu(exportMenu, exportButton);
      if (customizeMenu && !customizeMenu.contains(event.target) && !customize?.contains(event.target)) closeDashboardMenu(customizeMenu, customize);
    };
    const escapeMenus = event => {
      if (event.key !== 'Escape') return;
      closeDashboardMenu(exportMenu, exportButton);
      closeDashboardMenu(customizeMenu, customize);
      (exportMenu?.classList.contains('open') ? exportButton : customize)?.focus();
    };
    if (root._dashboardMenuCleanup) root._dashboardMenuCleanup();
    root._dashboardMenuCleanup = () => {
      document.removeEventListener('pointerdown', closeMenus, true);
      document.removeEventListener('keydown', escapeMenus, true);
    };
    document.addEventListener('pointerdown', closeMenus, true);
    document.addEventListener('keydown', escapeMenus, true);

  let data;
  try {
    data = await api('dashboard/?' + qs({ start, end }));
  } catch (error) {
    if (requestId !== DASH.requestId) return;
    if (root.isConnected) $('#dbody', root).innerHTML = errBox(error.message, true);
    return false;
  }
  if (requestId !== DASH.requestId || !root.isConnected) return false;
  exportedData = data;

  chartDefaults();
  const kpis = data.kpis || {};
  const revenue = num(kpis.revenue?.value);
  const expenses = num(kpis.expenses?.value);
  const profit = num(kpis.profit?.value);
  const inventoryValue = num(kpis.inventory_value?.value);
  const growth = kpis.sales_growth?.value;
  const receivable = data.receivables?.total != null ? num(data.receivables.total) : num(kpis.receivables?.value);
  const receivableOverdue = data.receivables?.overdue != null ? num(data.receivables.overdue) : num(kpis.overdue_receivables?.value);
  const payable = data.payables?.total != null ? num(data.payables.total) : num(kpis.payables?.value);
  const payableOverdue = data.payables?.overdue != null ? num(data.payables.overdue) : 0;
  const receivableCurrent = Math.max(0, receivable - receivableOverdue);
  const payableCurrent = Math.max(0, payable - payableOverdue);
  const bank = data.cash_balance?.bank != null ? num(data.cash_balance.bank) : num(kpis.cash?.value);
  const cashOnHand = num(data.cash_balance?.cash);
  const netCashBalance = bank + cashOnHand;
  const gst = data.gst || { cgst: 0, sgst: 0, igst: 0, payable: num(kpis.gst_payable?.value) };
  const monthly = data.monthly || { labels: [], revenue: [], expenses: [], gross: [] };
  const mix = Array.isArray(data.mix) ? data.mix : [];
  const aging = data.aging || { receivable: [receivableCurrent, receivableOverdue, 0, 0, 0], payable: [payableCurrent, payableOverdue, 0, 0, 0] };
  const topCustomers = Array.isArray(data.top_customers) ? data.top_customers : [];
  const inventory = data.inventory || { value: inventoryValue, active_items: 0, low: 0, out: 0 };
  const sales = data.sales || { count: 0, average: 0, paid: 0, unpaid: 0 };
  const activity = Array.isArray(data.activity) ? data.activity : [];

  const growthText = growth == null ? '—%' : `${Number(growth).toFixed(1)}%`;
  const netMargin = revenue !== 0 ? profit / revenue * 100 : 0;
  const inventoryCatalog = num(inventory.active_items);
  const stockHealth = inventoryCatalog ? ((inventoryCatalog - num(inventory.out)) / inventoryCatalog * 100) : 0;

  $('#dbody', root).innerHTML = `
    ${APP.counts && APP.counts.customers + APP.counts.invoices + APP.counts.bills + APP.counts.items === 0
      ? '<div class="note">No records yet. Open <a href="#/home/getting-started">Getting Started</a> to add your customers, items and first invoice.</div>' : ''}
    <section class="dashboard-reference-grid dashboard-kpi-grid" data-w="kpi" aria-label="Financial KPIs">
      ${[
        ['Total Revenue', revenue, 'KPI Revenue', 'sales/invoices', 'blue'],
        ['Total Expenses', expenses, 'KPI Expenses', 'purchases/bills', 'rose'],
        ['Net Profit', profit, 'KPI Profit', 'purchases/bills', 'emerald'],
        ['Sales Growth', growth, 'KPI Growth', 'sales/invoices', 'indigo'],
        ['Inventory Value', inventoryValue, 'KPI Inventory', 'inventory/inventory-summary', 'cyan'],
      ].map(([label, value, title, route, tone]) => {
        const display = title === 'KPI Growth'
          ? (value == null ? '—%' : `${Number(value).toFixed(1)}%`)
          : inr(value);
        const caption = title === 'KPI Growth'
          ? (value == null ? 'Previous-period data unavailable' : 'vs previous period')
          : title === 'Net Profit'
            ? ''
            : title === 'KPI Inventory' ? 'As of today' : 'no previous data';
        return `<a class="dashboard-reference-card dashboard-kpi-card dashboard-tone-${tone}" href="#/${route}" title="${esc(title)}">
          <div class="dashboard-kpi-label">${esc(label)}</div>
          <div class="dashboard-kpi-value">${esc(display)}</div>
          ${title === 'KPI Profit'
            ? `<div class="dashboard-kpi-caption dashboard-positive">${esc(`${netMargin.toFixed(1)}% Net Margin`)}</div>`
            : `<div class="dashboard-kpi-caption">${esc(caption)}</div>`}
        </a>`;
      }).join('')}
    </section>

    <section class="dashboard-reference-grid dashboard-two-grid" aria-label="Receivables and Payables">
      <article class="dashboard-reference-card dashboard-balance-card" data-w="receivables">
        <div class="dashboard-card-heading"><h3>Total Receivables</h3><span class="dashboard-badge">${num(kpis.outstanding_invoices?.value)} Unpaid Invoices</span></div>
        <div class="dashboard-muted">Total unpaid invoices</div>
        <div class="dashboard-card-value">${inr(receivable)}</div>
        <div class="dashboard-compact-chart"><canvas id="receivablesStackedChart"></canvas></div>
        <div class="dashboard-card-footer"><span>Current: <b>${inr(receivableCurrent)}</b></span><span>Overdue: <b>${inr(receivableOverdue)}</b></span></div>
      </article>
      <article class="dashboard-reference-card dashboard-balance-card" data-w="payables">
        <div class="dashboard-card-heading"><h3>Total Payables</h3><span class="dashboard-badge neutral">${num(kpis.outstanding_bills?.value)} Unpaid Bills</span></div>
        <div class="dashboard-muted">Total unpaid bills</div>
        <div class="dashboard-card-value">${inr(payable)}</div>
        <div class="dashboard-compact-chart"><canvas id="payablesStackedChart"></canvas></div>
        <div class="dashboard-card-footer"><span>Current: <b>${inr(payableCurrent)}</b></span><span>Overdue: <b>${inr(payableOverdue)}</b></span></div>
      </article>
    </section>

    <section class="dashboard-reference-grid dashboard-cash-grid" aria-label="Cash Flow and Balances">
      <article class="dashboard-reference-card dashboard-cash-card" data-w="cash">
        <div class="dashboard-card-heading"><h3>Cash Flow</h3></div>
        <div class="dashboard-cash-metrics">
          <div><span>Cash as on ${fd(data.cash?.fy_start)}</span><b>${inr(num(data.cash?.opening))}</b></div>
          <div><span>Incoming</span><b class="dashboard-positive">${inr(num(data.cash?.incoming))}</b></div>
          <div><span>Outgoing</span><b class="dashboard-negative">${inr(num(data.cash?.outgoing))}</b></div>
          <div><span>Cash as on ${fd(end)}</span><b>${inr(num(data.cash?.closing))}</b></div>
        </div>
        <div class="dashboard-large-chart"><canvas id="cashFlowChart"></canvas></div>
        <div class="dashboard-chart-legend"><span><i class="dashboard-leg-blue"></i>Incoming (Bars)</span><span><i class="dashboard-leg-red"></i>Outgoing (Bars)</span><span><i class="dashboard-leg-orange"></i>Net Cash Position (Line)</span></div>
      </article>
      <div class="dashboard-cash-right">
        <article class="dashboard-reference-card dashboard-balance-card" data-w="cash_bank">
          <div class="dashboard-card-heading"><h3>Cash and Bank Balance</h3><span class="dashboard-badge ${netCashBalance < 0 ? 'negative' : 'neutral'}">${netCashBalance < 0 ? 'Overdrawn / Outflow' : 'Net Position'}</span></div>
          <div class="dashboard-card-value ${netCashBalance < 0 ? 'dashboard-negative' : ''}">${inr(netCashBalance)}</div>
          <div class="dashboard-muted">As of ${fd(end)} · Bank vs Cash Breakdown</div>
          <div class="dashboard-compact-chart"><canvas id="cashBankStackedChart"></canvas></div>
          <div class="dashboard-card-footer"><span>Bank Account: <b>${inr(bank)}</b></span><span>Cash on Hand: <b>${inr(cashOnHand)}</b></span></div>
        </article>
        <article class="dashboard-reference-card dashboard-balance-card" data-w="gst">
          <div class="dashboard-card-heading"><h3>GST Payable (est.)</h3><span class="dashboard-badge neutral">CGST / SGST / IGST</span></div>
          <div class="dashboard-card-value">${inr(num(gst.payable))}</div>
          <div class="dashboard-muted">Net output GST less applicable input GST</div>
          <div class="dashboard-compact-chart"><canvas id="gstPayableStackedChart"></canvas></div>
          <div class="dashboard-card-footer"><span>CGST: <b>${inr(num(gst.cgst))}</b></span><span>SGST: <b>${inr(num(gst.sgst))}</b></span><span>IGST: <b>${inr(num(gst.igst))}</b></span></div>
        </article>
      </div>
    </section>

    <section class="dashboard-reference-grid dashboard-two-grid" aria-label="Revenue Breakdown and Comparison">
      <article class="dashboard-reference-card dashboard-chart-card" data-w="mix">
        <div class="dashboard-card-heading"><div><h3>Revenue by Category</h3><div class="dashboard-muted">Share of total revenue (${inr(revenue)})</div></div><span class="dashboard-badge neutral">${mix.length} Categories</span></div>
        <div class="dashboard-donut-layout"><div class="dashboard-donut-chart"><canvas id="revenueCategoryDonut"></canvas><div class="dashboard-donut-center"><span>Total Revenue</span><b>${inr(revenue)}</b></div></div><ul class="dashboard-category-legend">${mix.map((m, i) => {
          const colours = ['#2563eb','#7c3aed','#0d9488','#f59e0b','#e11d48','#64748b','#98a2b8'];
          const pct = revenue ? num(m.value) / revenue * 100 : 0;
          return `<li><span><i style="background:${colours[i % colours.length]}"></i>${esc(m.label)}</span><b>${inr(num(m.value))} <small>${pct.toFixed(1)}%</small></b></li>`;
        }).join('')}</ul></div>
        <div class="dashboard-card-footer"><span>Top category: <b>${mix[0]?.label || 'No data'}</b></span><span>Total <b>${inr(revenue)}</b></span></div>
      </article>
      <article class="dashboard-reference-card dashboard-chart-card" data-w="revexp">
        <div class="dashboard-card-heading"><div><h3>Revenue vs Expenses</h3><div class="dashboard-muted">Monthly comparison with Net Profit area</div></div><span class="dashboard-badge neutral">Net: ${inr(profit)}</span></div>
        <div class="dashboard-medium-chart"><canvas id="revenueExpensesComboChart"></canvas></div>
        <div class="dashboard-chart-legend"><span><i class="dashboard-leg-blue"></i>Revenue</span><span><i class="dashboard-leg-yellow"></i>Expenses</span><span><i class="dashboard-leg-violet"></i>Net Profit</span></div>
      </article>
    </section>

    <section class="dashboard-reference-grid dashboard-two-grid" aria-label="Aging and Sales Performance">
      <article class="dashboard-reference-card dashboard-chart-card" data-w="aging">
        <div class="dashboard-card-heading"><div><h3>Receivables &amp; Payables Aging</h3><div class="dashboard-muted">Bucket distribution as of ${fd(end)}</div></div><span class="dashboard-badge neutral">${receivable ? 'Outstanding balances' : 'No outstanding balances'}</span></div>
        <div class="dashboard-medium-chart"><canvas id="agingClusteredChart"></canvas></div>
        <div class="dashboard-chart-legend"><span><i class="dashboard-leg-blue"></i>Receivables (${inr(receivable)})</span><span><i class="dashboard-leg-yellow"></i>Payables (${inr(payable)})</span></div>
      </article>
      <article class="dashboard-reference-card dashboard-chart-card" data-w="sales">
        <div class="dashboard-card-heading"><div><h3>Sales Performance</h3><div class="dashboard-muted">Monthly invoiced &amp; revenue trend</div></div><span class="dashboard-badge neutral">Invoices</span></div>
        <div class="dashboard-sales-pills">
          <div><span>Invoices</span><b>${sales.count}</b></div>
          <div><span>Average Invoice</span><b>${inr(num(sales.average))}</b></div>
          <div><span>Paid</span><b class="dashboard-positive">${sales.paid}</b></div>
          <div><span>Unpaid</span><b class="dashboard-negative">${sales.unpaid}</b></div>
        </div>
        <div class="dashboard-sales-chart"><canvas id="salesPerformanceAreaChart"></canvas></div>
      </article>
    </section>

    <section class="dashboard-reference-card dashboard-inventory" data-w="inv" aria-label="Inventory Overview">
      <div class="dashboard-inventory-heading"><div><h3>Inventory Overview</h3><div class="dashboard-muted">Real-time catalog health and valuation summary across ${inventoryCatalog} tracked items</div></div><span class="dashboard-badge neutral">Catalog Health: <b class="dashboard-positive">${stockHealth.toFixed(2)}% In Stock</b></span></div>
      <div class="dashboard-inventory-grid">
        ${[
          ['Stock Value', inr(num(inventory.value)), 'Valuation', '#94a3b8', inventoryValue ? 100 : 4],
          ['Active Items', String(inventoryCatalog), '100% Catalog', '#2563eb', inventoryCatalog ? 100 : 0],
          ['Low Stock', String(num(inventory.low)), num(inventory.low) ? 'Review' : 'Optimal', '#f59e0b', inventoryCatalog ? num(inventory.low) / inventoryCatalog * 100 : 0],
          ['Out of Stock', String(num(inventory.out)), inventoryCatalog ? `${(num(inventory.out) / inventoryCatalog * 100).toFixed(2)}% of items` : '0% of items', '#e11d48', inventoryCatalog ? num(inventory.out) / inventoryCatalog * 100 : 0],
        ].map(([label, value, note, colour, percent]) => `<div class="dashboard-inventory-metric"><div><span>${esc(label)}</span><small>${esc(note)}</small></div><b>${esc(value)}</b><div class="dashboard-progress"><i style="width:${Math.min(100, Math.max(0, percent))}%;background:${colour}"></i></div></div>`).join('')}
      </div>
    </section>

    <section class="dashboard-reference-grid dashboard-two-grid" aria-label="Top Customers and Recent Activity">
      <article class="dashboard-reference-card dashboard-chart-card" data-w="top">
        <div class="dashboard-card-heading"><div><h3>Top Customers</h3><p class="dashboard-muted">Base Revenue + GST</p></div></div>
        <div class="dashboard-top-chart"><canvas id="topCustomersStackedChart"></canvas></div>
        <div class="dashboard-top-list">${topCustomers.map((customer, i) => `<div><span>${i + 1}. ${esc(customer.name)}</span><b>Base: ${inr(num(customer.base ?? customer.value))} <small>+${inr(num(customer.gst))} GST</small></b></div>`).join('') || '<div class="empty">No sales in this period</div>'}</div>
      </article>
      <article class="dashboard-reference-card dashboard-chart-card" data-w="act">
        <div class="dashboard-card-heading"><div><h3>Recent Activity</h3><p class="dashboard-muted">Latest payments and issued invoices</p></div><span class="dashboard-badge neutral">${activity.length} Entries</span></div>
        <div class="dashboard-activity-table"><table><thead><tr><th>Type / Ref</th><th>Party</th><th>Amount</th><th>Date</th><th>Status</th></tr></thead><tbody>${activity.slice(0, 6).map(item => {
          const paid = String(item.type).startsWith('payment');
          return `<tr><td>${esc(item.title)}</td><td>${esc(item.detail || '—')}</td><td>${inr(num(item.amount))}</td><td>${fd(item.date)}</td><td><span class="${paid ? 'dashboard-status-paid' : 'dashboard-status-unpaid'}">${paid ? 'Payment' : 'Invoice'}</span></td></tr>`;
        }).join('') || '<tr><td colspan="5"><div class="empty">No activity yet</div></td></tr>'}</tbody></table></div>
      </article>
    </section>`;

  applyHidden(root);
  const labels = monthly.labels || [];
  const incoming = (data.cash?.in || []).map(num);
  const outgoing = (data.cash?.out || []).map(num);
  const netCash = Array.isArray(data.cash?.net_position)
    ? data.cash.net_position.map(num)
    : incoming.map((value, index, values) => values.slice(0, index + 1).reduce((total, amount, month) => total + amount - (outgoing[month] || 0), num(data.cash?.opening)));
  makeChart('receivablesStackedChart', { type:'bar', data:{labels:['Receivables'],datasets:[{label:'Current',data:[receivableCurrent],backgroundColor:'#2563eb',borderRadius:6,barThickness:18},{label:'Overdue',data:[receivableOverdue],backgroundColor:'#f59e0b',borderRadius:6,barThickness:18}]}, options:{indexAxis:'y',responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{x:{stacked:true,display:false,max:Math.max(receivable,1)},y:{stacked:true,display:false}}}}, receivable > 0);
  makeChart('payablesStackedChart', { type:'bar', data:{labels:['Payables'],datasets:[{label:'Current',data:[payableCurrent],backgroundColor:'#2563eb',borderRadius:6,barThickness:18},{label:'Overdue',data:[payableOverdue],backgroundColor:'#f59e0b',borderRadius:6,barThickness:18},{label:'No Unpaid Bills',data:[payable > 0 ? 0 : 100],backgroundColor:'#f1f5f9',borderRadius:6,barThickness:18}]}, options:{indexAxis:'y',responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{x:{stacked:true,display:false,max:payable > 0 ? Math.max(payable,1) : 100},y:{stacked:true,display:false}}}}, true);
  makeChart('cashFlowChart', { data:{labels,datasets:[{type:'bar',label:'Incoming',data:incoming,backgroundColor:'rgba(59,110,205,.92)',borderRadius:0,barPercentage:.78,categoryPercentage:.72,yAxisID:'y',order:3},{type:'bar',label:'Outgoing',data:outgoing,backgroundColor:'rgba(225,77,97,.88)',borderRadius:0,barPercentage:.78,categoryPercentage:.72,yAxisID:'y',order:3},{type:'line',label:'Net Cash Position',data:netCash,borderColor:'#f4772b',borderWidth:3,tension:0,fill:false,pointRadius:0,pointHoverRadius:4,yAxisID:'y1',order:1}]}, options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},plugins:{legend:{display:false}},scales:{x:{grid:{display:false},border:{display:false}},y:{beginAtZero:true,border:{display:false},grid:{color:'#e2e8f0'}},y1:{position:'right',beginAtZero:true,border:{display:false},grid:{drawOnChartArea:false}}}}}, incoming.concat(outgoing).some(Boolean));
  makeChart('cashBankStackedChart', { type:'bar',data:{labels:['Balance'],datasets:[{label:'Bank Account',data:[bank],backgroundColor:'#e11d48',borderRadius:4},{label:'Cash on Hand',data:[cashOnHand],backgroundColor:'#38bdf8',borderRadius:4}]},options:{indexAxis:'y',responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{x:{display:false,stacked:true},y:{display:false,stacked:true}}}}, netCashBalance !== 0 || bank !== 0 || cashOnHand !== 0);
  makeChart('gstPayableStackedChart', { type:'bar',data:{labels:['GST'],datasets:[{label:'CGST',data:[num(gst.cgst)],backgroundColor:'#4f46e5',borderRadius:4},{label:'SGST',data:[num(gst.sgst)],backgroundColor:'#a78bfa',borderRadius:4},{label:'IGST',data:[num(gst.igst)],backgroundColor:'#38bdf8',borderRadius:4}]},options:{indexAxis:'y',responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{x:{display:false,stacked:true},y:{display:false,stacked:true}}}}, num(gst.payable) > 0);
  const mixColours = ['#2563eb','#7c3aed','#0d9488','#f59e0b','#e11d48','#64748b','#98a2b8'];
  makeChart('revenueCategoryDonut', { type:'doughnut',data:{labels:mix.map(m=>m.label),datasets:[{data:mix.map(m=>num(m.value)),backgroundColor:mix.map((m,i)=>mixColours[i%mixColours.length]),borderColor:'#ffffff',borderWidth:3,hoverOffset:6}]},options:{responsive:true,maintainAspectRatio:false,cutout:'70%',plugins:{legend:{display:false}}}}, mix.length>0);
  const rev = (monthly.revenue || []).map(num), exp = (monthly.expenses || []).map(num), gross = (monthly.gross || []).map(num);
  makeChart('revenueExpensesComboChart', { data:{labels,datasets:[{type:'line',label:'Revenue',data:rev,borderColor:'#2563eb',backgroundColor:'rgba(37,99,235,.22)',borderWidth:2.5,fill:true,tension:.35,pointRadius:0,order:2},{type:'line',label:'Expenses',data:exp,borderColor:'#f59e0b',backgroundColor:'rgba(245,158,11,.22)',borderWidth:2.5,fill:true,tension:.35,pointRadius:0,order:2},{type:'line',label:'Net Profit',data:rev.map((v,i)=>v-(exp[i]||0)),borderColor:'#7c3aed',backgroundColor:'rgba(124,58,237,.18)',borderWidth:2.5,fill:true,tension:.35,pointRadius:0,order:1}]},options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},plugins:{legend:{display:false}},scales:{x:{grid:{display:false},border:{display:false}},y:{beginAtZero:true,border:{display:false},grid:{color:'#f1f5f9'}}}}}, rev.concat(exp).some(Boolean));
  makeChart('agingClusteredChart', { type:'bar',data:{labels:['Current','1–30 days','31–60 days','61–90 days','90+ days'],datasets:[{label:'Receivables',data:(aging.receivable||[0,0,0,0,0]).map(num),backgroundColor:'#2563eb',borderRadius:5,barPercentage:.7,categoryPercentage:.65},{label:'Payables',data:(aging.payable||[0,0,0,0,0]).map(num),backgroundColor:'#f59e0b',borderRadius:5,barPercentage:.7,categoryPercentage:.65}]},options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},plugins:{legend:{display:false}},scales:{x:{grid:{display:false},border:{display:false}},y:{beginAtZero:true,border:{display:false},grid:{color:'#f1f5f9'}}}}}, (aging.receivable||[]).concat(aging.payable||[]).map(num).some(Boolean));
  makeChart('salesPerformanceAreaChart', { type:'line',data:{labels,datasets:[{label:'Total Invoiced (incl. GST)',data:gross,borderColor:'#2563eb',backgroundColor:'rgba(37,99,235,.22)',borderWidth:2.5,fill:true,tension:.35,pointRadius:4},{label:'Net Sales Revenue',data:rev,borderColor:'#0ea5e9',borderWidth:2,fill:false,tension:.35,pointRadius:3}]},options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},plugins:{legend:{display:true,position:'bottom',labels:{boxWidth:10,font:{size:11},padding:12}}},scales:{x:{grid:{display:false},border:{display:false}},y:{beginAtZero:true,border:{display:false},grid:{color:'#f1f5f9'}}}}}, gross.concat(rev).some(Boolean));
  makeChart('topCustomersStackedChart', { type:'bar',data:{labels:topCustomers.map(c=>c.name),datasets:[{label:'Base Revenue',data:topCustomers.map(c=>num(c.base??c.value)),backgroundColor:'#2563eb',borderRadius:{topLeft:5,bottomLeft:5},barThickness:22},{label:'GST',data:topCustomers.map(c=>num(c.gst)),backgroundColor:'#93c5fd',borderRadius:{topRight:5,bottomRight:5},barThickness:22}]},options:{indexAxis:'y',responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},plugins:{legend:{display:true,position:'top',align:'end',labels:{boxWidth:10,font:{size:11}}}},scales:{x:{stacked:true,beginAtZero:true,grid:{color:'#f1f5f9'},border:{display:false}},y:{stacked:true,grid:{display:false},border:{display:false}}}}}, topCustomers.length>0);
  PAGE.reload = () => renderDashboard(root);
  if (window.ResizeObserver) {
    DASH._ro = new ResizeObserver(() => Object.values(DASH.charts).forEach(chart => chart?.resize()));
    DASH._ro.observe($('#dbody', root));
  }
  return true;
}

function applyHidden(root) {
  $$('[data-w]', root).forEach(element => {
    if (element.tagName !== 'INPUT') element.classList.toggle('hidden', DASH.hidden.includes(element.dataset.w));
  });
  Object.values(DASH.charts).forEach(chart => chart?.resize());
}

function closeDashboardMenu(menu, trigger) {
  if (!menu) return;
  menu.classList.remove('open');
  menu.setAttribute('aria-hidden', 'true');
  if (trigger) trigger.setAttribute('aria-expanded', 'false');
}

function visibleDashboardRows(root, data, start, end) {
  const kpis = data.kpis || {};
  const rows = [['Section','Metric','Value','Period']];
  if (!DASH.hidden.includes('kpi')) rows.push(
    ['KPI','Total Revenue',num(kpis.revenue?.value),`${start} to ${end}`],
    ['KPI','Total Expenses',num(kpis.expenses?.value),`${start} to ${end}`],
    ['KPI','Net Profit',num(kpis.profit?.value),`${start} to ${end}`],
    ['KPI','Sales Growth',kpis.sales_growth?.value == null ? '' : num(kpis.sales_growth?.value),`${start} to ${end}`],
    ['KPI','Inventory Value',num(kpis.inventory_value?.value),`As of ${end}`]
  );
  if (!DASH.hidden.includes('receivables')) rows.push(
    ['Receivables','Total',num(data.receivables?.total),`As of ${end}`],
    ['Receivables','Overdue',num(data.receivables?.overdue),`As of ${end}`]
  );
  if (!DASH.hidden.includes('payables')) rows.push(
    ['Payables','Total',num(data.payables?.total),`As of ${end}`],
    ['Payables','Overdue',num(data.payables?.overdue),`As of ${end}`]
  );
  if (!DASH.hidden.includes('cash') && data.cash) rows.push(
    ['Cash Flow','Opening',num(data.cash.opening),`As of ${fd(data.cash.fy_start)}`],
    ['Cash Flow','Incoming',num(data.cash.incoming),`${fd(data.cash.fy_start)} to ${fd(end)}`],
    ['Cash Flow','Outgoing',num(data.cash.outgoing),`${fd(data.cash.fy_start)} to ${fd(end)}`],
    ['Cash Flow','Closing',num(data.cash.closing),`As of ${fd(end)}`]
  );
  if (!DASH.hidden.includes('cash_bank')) rows.push(
    ['Cash and Bank','Bank Account',num(data.cash_balance?.bank),`As of ${end}`],
    ['Cash and Bank','Cash on Hand',num(data.cash_balance?.cash),`As of ${end}`]
  );
  if (!DASH.hidden.includes('gst') && data.gst) rows.push(
    ['GST','CGST',num(data.gst.cgst),`As of ${end}`],
    ['GST','SGST',num(data.gst.sgst),`As of ${end}`],
    ['GST','IGST',num(data.gst.igst),`As of ${end}`],
    ['GST','Payable',num(data.gst.payable),`As of ${end}`]
  );
  if (!DASH.hidden.includes('mix') && Array.isArray(data.mix)) data.mix.forEach(item => rows.push(['Revenue by Category',item.label,num(item.value),`${start} to ${end}`]));
  if (!DASH.hidden.includes('revexp') && data.monthly) {
    (data.monthly.labels || []).forEach((label, index) => {
      rows.push(
        ['Revenue vs Expenses',`${label} Revenue`,num(data.monthly.revenue?.[index]),`${start} to ${end}`],
        ['Revenue vs Expenses',`${label} Expenses`,num(data.monthly.expenses?.[index]),`${start} to ${end}`]
      );
    });
  }
  if (!DASH.hidden.includes('aging') && data.aging) {
    (data.aging.receivable || []).forEach((value, index) => rows.push(['Receivables Aging',['Current','1-30 days','31-60 days','61-90 days','90+ days'][index],num(value),`As of ${end}`]));
    (data.aging.payable || []).forEach((value, index) => rows.push(['Payables Aging',['Current','1-30 days','31-60 days','61-90 days','90+ days'][index],num(value),`As of ${end}`]));
  }
  if (!DASH.hidden.includes('sales') && data.sales) {
    rows.push(
      ['Sales Performance','Invoice Count',num(data.sales.count),`${start} to ${end}`],
      ['Sales Performance','Average Invoice',num(data.sales.average),`${start} to ${end}`],
      ['Sales Performance','Paid Count',num(data.sales.paid),`${start} to ${end}`],
      ['Sales Performance','Unpaid Count',num(data.sales.unpaid),`${start} to ${end}`]
    );
  }
  if (!DASH.hidden.includes('inv') && data.inventory) {
    rows.push(
      ['Inventory','Stock Value',num(data.inventory.value),`As of ${end}`],
      ['Inventory','Active Items',num(data.inventory.active_items),`As of ${end}`],
      ['Inventory','Low Stock',num(data.inventory.low),`As of ${end}`],
      ['Inventory','Out of Stock',num(data.inventory.out),`As of ${end}`]
    );
  }
  if (!DASH.hidden.includes('top') && Array.isArray(data.top_customers)) data.top_customers.forEach(item => rows.push(['Top Customer',item.name,num(item.base ?? item.value),`${start} to ${end}`]));
  if (!DASH.hidden.includes('act') && Array.isArray(data.activity)) data.activity.slice(0, 6).forEach(item => rows.push(['Recent Activity',item.title, num(item.amount),item.date]));
  return rows;
}

function exportDashboardCsv(root, data, start, end) {
  const rows = visibleDashboardRows(root, data, start, end);
  const quote = value => {
    let text = String(value);
    if (/^[=+\-@\t\r]/.test(text) && isNaN(Number(text))) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  };
  const blob = new Blob(['\ufeff' + rows.map(row => row.map(quote).join(',')).join('\n')], { type:'text/csv;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `dashboard_${start}_${end}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 500);
  toast('Dashboard exported');
}

function exportDashboardPdf(root, start, end) {
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    toast('Allow pop-ups to export dashboard PDF.', 'err');
    return;
  }
  const clone = $('#dbody', root)?.cloneNode(true);
  if (!clone) {
    printWindow.close();
    toast('Nothing to export yet.', 'err');
    return;
  }
  clone.querySelectorAll('[data-w].hidden').forEach(element => element.remove());
  const canvases = Array.from(clone.querySelectorAll('canvas'));
  canvases.forEach(clonedCanvas => {
    const source = document.getElementById(clonedCanvas.id);
    if (!source) {
      clonedCanvas.remove();
      return;
    }
    const image = document.createElement('img');
    try {
      image.src = source.toDataURL('image/png');
    } catch (_) {
      image.removeAttribute('src');
    }
    image.alt = clonedCanvas.getAttribute('aria-label') || clonedCanvas.id;
    image.style.cssText = 'display:block;width:100%;height:100%;object-fit:contain;';
    clonedCanvas.replaceWith(image);
  });
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Dashboard ${esc(start)} - ${esc(end)}</title>
    <style>
      @page{size:landscape;margin:10mm}
      body{margin:0;background:#fff;color:#172033;font-family:Inter,Arial,sans-serif;font-size:11px}
      .print-title{padding:12px 18px 8px;border-bottom:1px solid #dbe2ea}
      .print-title h1{font-size:18px;margin:0 0 4px}
      .print-title p{margin:0;color:#64748b}
      #print-dashboard{padding:10px 18px}
      .dashboard-reference-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:10px}
      .dashboard-kpi-grid{grid-template-columns:repeat(5,minmax(0,1fr))}
      .dashboard-reference-card{border:1px solid #e2e8f0;border-radius:10px;background:#fff;padding:12px;break-inside:avoid}
      .dashboard-kpi-card{text-decoration:none;color:#172033}
      .dashboard-kpi-label,.dashboard-muted{color:#64748b;font-size:10px}
      .dashboard-kpi-value,.dashboard-card-value{font-size:18px;font-weight:700}
      .dashboard-card-heading,.dashboard-card-footer,.dashboard-inventory-heading{display:flex;justify-content:space-between;gap:8px}
      .dashboard-cash-grid{grid-template-columns:1.4fr 1fr}
      .dashboard-cash-right{display:grid;gap:10px}
      .dashboard-cash-metrics,.dashboard-sales-pills,.dashboard-inventory-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
      .dashboard-large-chart,.dashboard-medium-chart,.dashboard-sales-chart,.dashboard-top-chart{height:240px}
      .dashboard-compact-chart{height:56px}
      .dashboard-donut-layout{display:grid;grid-template-columns:210px 1fr;align-items:center}
      .dashboard-donut-chart{height:210px;width:210px;position:relative}
      .dashboard-category-legend{list-style:none;padding:0}
      .dashboard-activity-table{overflow:hidden}
      .dashboard-activity-table table{width:100%;border-collapse:collapse;font-size:9px}
      .dashboard-activity-table th,.dashboard-activity-table td{border-bottom:1px solid #e2e8f0;padding:5px;text-align:left}
      canvas,img{max-width:100%}
      .hidden{display:none!important}
    </style></head><body>
      <header class="print-title"><h1>${esc(APP.org?.name || 'Organization')} - Financial Dashboard</h1><p>Reporting period: ${esc(fd(start))} - ${esc(fd(end))}</p></header>
      <main id="print-dashboard">${clone.innerHTML}</main>
      <script>window.onload=()=>window.print();<\\/script></body></html>`;
  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
}

window.addEventListener('convosis:appearance', () => {
  if (PAGE.reload && (location.hash.includes('dashboard') || !location.hash.slice(2))) PAGE.reload();
});
if (typeof window !== 'undefined') window.renderDashboard = renderDashboard;
