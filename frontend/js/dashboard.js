'use strict';

const DASH = { period: pref.get('period', 'fy'), hidden: pref.get('hidden', []), custom: pref.get('custom', null), charts: {} };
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

async function renderDashboard(root) {
  destroyCharts();
  const [start, end] = rangeFor(DASH.period);
  root.innerHTML = `
    <div class="hd dashboard-reference-header">
      <div><h1>Hello, ${esc(APP.user.name || 'admin')}</h1><div class="sub">${esc(APP.org.name)} · ${fd(start)} – ${fd(end)}</div></div>
      <div class="act dashboard-header-controls" aria-hidden="true" hidden>
        <select class="btn" id="per" aria-label="Date range">${opts(PERIODS, DASH.period)}</select>
        ${DASH.period === 'custom' ? `<input class="btn" type="date" id="d1" aria-label="From" value="${esc(start)}"><input class="btn" type="date" id="d2" aria-label="To" value="${esc(end)}">` : ''}
        <button class="btn" id="rf" type="button">Refresh</button><button class="btn" id="ex" type="button">Export</button><button class="btn" id="cu" type="button" aria-haspopup="true">Customize</button>
        <div class="pop right dashboard-header-controls" id="cum" aria-hidden="true">${WID.map(w => `<label class="ck"><input type="checkbox" data-w="${w[0]}" ${DASH.hidden.includes(w[0]) ? '' : 'checked'}>${esc(w[1])}</label>`).join('')}</div>
      </div>
    </div>
    <div class="tabs"><a class="on" href="#/home/dashboard">Dashboard</a><a href="#/home/getting-started">Getting Started</a><a href="#/home/recent-updates">Recent Updates</a></div>
    <div id="dbody">${spinner}</div>`;

    let exportedData = null;
    const reload = () => renderDashboard(root);
    const periodSelect = $('#per', root);
    if (periodSelect) periodSelect.onchange = event => {
      DASH.period = event.target.value;
      pref.set('period', DASH.period);
      if (DASH.period === 'custom' && !DASH.custom) DASH.custom = { s: start, e: end };
      reload();
    };
    ['d1', 'd2'].forEach(id => {
      const input = $('#' + id, root);
      if (input) input.onchange = () => {
        const from = $('#d1', root)?.value;
        const to = $('#d2', root)?.value;
        if (from && to) {
          DASH.custom = { s: from, e: to };
          pref.set('custom', DASH.custom);
          reload();
        }
      };
    });
    $('#rf', root).onclick = () => { reload(); toast('Dashboard refreshed'); };
    $('#ex', root).onclick = () => {
      if (!exportedData) { toast('Nothing to export yet.', 'err'); return; }
      exportDashboardCsv(exportedData, start, end);
    };
    const customize = $('#cu', root);
    const customizeMenu = $('#cum', root);
    if (customize && customizeMenu) customize.onclick = event => {
      event.stopPropagation();
      customizeMenu.classList.toggle('on');
    };
    if (customizeMenu) customizeMenu.onclick = event => {
      event.stopPropagation();
      const widget = event.target.dataset.w;
      if (widget) {
        DASH.hidden = event.target.checked ? DASH.hidden.filter(key => key !== widget) : [...DASH.hidden, widget];
        pref.set('hidden', DASH.hidden);
        applyHidden(root);
      }
    };

  let data;
  try {
    data = await api('dashboard/?' + qs({ start, end }));
  } catch (error) {
    if (root.isConnected) $('#dbody', root).innerHTML = errBox(error.message, true);
    return;
  }
  if (!root.isConnected) return;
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
    <section class="dashboard-reference-grid dashboard-kpi-grid" aria-label="Financial KPIs">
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
        <div class="dashboard-card-heading"><h3>Cash Flow</h3><span class="dashboard-muted">${esc(monthly.labels.join(' – ') || 'Selected period')}</span></div>
        <div class="dashboard-cash-metrics">
          <div><span>Cash as on ${fd(addDays(start, -1))}</span><b>${inr(num(data.cash?.opening))}</b></div>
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

  const labels = monthly.labels || [];
  const incoming = (data.cash?.in || []).map(num);
  const outgoing = (data.cash?.out || []).map(num);
  let running = num(data.cash?.opening);
  const netCash = incoming.map((value, index) => { running += value - (outgoing[index] || 0); return running; });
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
}

function applyHidden(root) {
  $$('[data-w]', root).forEach(element => {
    if (element.tagName !== 'INPUT') element.classList.toggle('hidden', DASH.hidden.includes(element.dataset.w));
  });
}

function exportDashboardCsv(data, start, end) {
  const kpis = data.kpis || {};
  const rows = [
    ['Section','Metric','Value','Period'],
    ['KPI','Total Revenue',num(kpis.revenue?.value),`${start} to ${end}`],
    ['KPI','Total Expenses',num(kpis.expenses?.value),`${start} to ${end}`],
    ['KPI','Net Profit',num(kpis.profit?.value),`${start} to ${end}`],
    ['KPI','Sales Growth',kpis.sales_growth?.value == null ? '' : num(kpis.sales_growth?.value),`${start} to ${end}`],
    ['KPI','Inventory Value',num(kpis.inventory_value?.value),`As of ${end}`],
    ['Receivables','Total',num(data.receivables?.total),`As of ${end}`],
    ['Receivables','Overdue',num(data.receivables?.overdue),`As of ${end}`],
    ['Payables','Total',num(data.payables?.total),`As of ${end}`],
    ['Payables','Overdue',num(data.payables?.overdue),`As of ${end}`],
  ];
  const quote = value => '"' + String(value).replace(/"/g, '""') + '"';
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

window.addEventListener('convosis:appearance', () => {
  if (PAGE.reload && (location.hash.includes('dashboard') || !location.hash.slice(2))) PAGE.reload();
});
if (typeof window !== 'undefined') window.renderDashboard = renderDashboard;
