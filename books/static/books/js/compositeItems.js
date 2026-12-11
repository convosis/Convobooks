'use strict';

const COMPOSITE_VIEWS = [
  ['all', 'All Composite Items'],
  ['ungrouped', 'Ungrouped Items'],
  ['active', 'Active Items'],
  ['low', 'Low Stock Items'],
  ['inactive', 'Inactive Items'],
  ['assembly', 'Assembly'],
  ['kit', 'Kit'],
];

const compositeUi = {
  view: 'all',
  query: '',
  sort: 'name',
  rows: [],
  page: 1,
  pageSize: 20,
  showPricing: localStorage.getItem('composite_items_show_pricing') === 'true',
};

function compositeNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function compositeDateTime(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value || '') : formatDateTime(date);
}

async function compositeFetchAll(path) {
  const first = await api(`${path}?page_size=100&page=1`);
  if (Array.isArray(first)) return first;
  const results = [...(first.results || [])];
  const pages = Math.max(1, Number(first.pages) || 1);
  for (let page = 2; page <= pages; page += 1) {
    const response = await api(`${path}?page_size=100&page=${page}`);
    results.push(...(response.results || []));
  }
  return results;
}

function compositeItemsPage() {
  compositeUi.view = 'all';
  compositeUi.query = '';
  compositeUi.page = 1;
  compositeRenderShell();
  return compositeLoad();
}

function compositeGoToList() {
  if (location.hash !== '#/items/composite-items') {
    location.hash = '#/items/composite-items';
    return;
  }
  compositeItemsPage();
}

function compositeRenderShell() {
  const root = document.querySelector('#pg');
  if (!root) return;
  let customViews = [];
  try { customViews = JSON.parse(localStorage.getItem('composite_items_custom_views') || '[]'); } catch (error) {}
  root.innerHTML = `
    <input id="composite-import-file" type="file" accept=".csv,.tsv,.txt,.json,.xlsx,.xls" hidden>
    <section class="composite-page">
      <header class="composite-head">
        <details class="composite-view-picker">
          <summary><span>${esc((COMPOSITE_VIEWS.find(([key]) => key === compositeUi.view) || [null, 'All Composite Items'])[1])}</span><i class="fa-solid fa-chevron-down" aria-hidden="true"></i></summary>
          <div class="composite-menu">
            ${COMPOSITE_VIEWS.map(([key, label]) => `<button type="button" data-view="${key}">${esc(label)}</button>`).join('')}
            ${customViews.map((view, index) => `<button type="button" data-custom-view="${index}">${esc(view.name)}</button>`).join('')}
            <button type="button" data-composite-action="new-view">+ New View</button>
          </div>
        </details>
        <div class="composite-head-actions">
          <details class="composite-more">
            <summary class="btn" aria-label="More list actions">•••</summary>
            <div class="composite-menu">
              <button type="button" data-composite-action="sort">Sort By</button>
              <button type="button" data-composite-action="import">Import</button>
              <a href="/api/composite-items/?export=xlsx" download="composite-items.xlsx">Export XLSX</a>
              <a href="/api/composite-items/?export=xls" download="composite-items.xls">Export XLS</a>
              <a href="/api/composite-items/?export=csv" download="composite-items.csv">Export CSV</a>
              <button type="button" data-composite-action="preferences">Preferences</button>
              <button type="button" data-composite-action="refresh">Refresh List</button>
            </div>
          </details>
          <button type="button" class="btn primary" data-composite-action="new">＋ New</button>
        </div>
      </header>
      <div class="composite-toolbar">
        <div class="composite-list-filters">
          <button type="button" class="btn btn-sm" data-composite-action="filters"><i class="fa-solid fa-sliders" aria-hidden="true"></i> Filters</button>
          <label class="composite-search"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input id="composite-search" type="search" placeholder="Search Composite Items" aria-label="Search composite items"></label>
        </div>
        <label class="composite-sort-label">Sort by
          <select class="in" id="composite-sort">
            <option value="name">Name</option><option value="-name">Name (Z-A)</option>
            <option value="sku">SKU</option><option value="-stock">Stock (high to low)</option>
          </select>
        </label>
      </div>
      <div class="composite-table-wrap" id="composite-table-wrap"><div class="empty">Loading composite items…</div></div>
      <div class="composite-pagination" id="composite-pagination"></div>
    </section>
    <style>
      .composite-page,.composite-form-page,.composite-detail { color:var(--tx); }
      .composite-head,.composite-head-actions,.composite-toolbar,.composite-pagination { display:flex;align-items:center;justify-content:space-between;gap:12px; }
      .composite-head { min-height:54px;margin:0;padding:0 6px 12px;border-bottom:1px solid var(--bd-glass); }
      .composite-view-picker { position:relative; }
      .composite-view-picker summary { display:flex;align-items:center;gap:8px;list-style:none;cursor:pointer;font-size:18px;font-weight:650; }
      .composite-view-picker summary::-webkit-details-marker,.composite-more summary::-webkit-details-marker { display:none; }
      .composite-head-actions { justify-content:flex-end; }
      .composite-more { position:relative; }
      .composite-more summary { cursor:pointer;list-style:none; }
      .composite-menu { position:absolute;right:0;top:calc(100% + 5px);z-index:10;min-width:170px;padding:5px;border:1px solid var(--bd-glass);border-radius:9px;background:var(--surface-glass-solid);box-shadow:var(--shadow-glass-lg); }
      .composite-view-picker .composite-menu { left:0;right:auto;max-height:360px;overflow:auto; }
      .composite-menu button,.composite-menu a { display:block;width:100%;padding:8px 10px;border:0;border-radius:6px;background:transparent;color:var(--tx);text-align:left;text-decoration:none;font:inherit;font-size:12px;cursor:pointer; }
      .composite-menu button:hover,.composite-menu a:hover { background:var(--surface-glass-subtle); }
      .composite-toolbar { margin:12px 0; }
      .composite-list-filters { display:flex;align-items:center;gap:10px;min-width:0; }
      .composite-search { display:flex;align-items:center;gap:8px;width:min(380px,100%);padding:0 11px;border:1px solid var(--bd-glass);border-radius:7px;background:var(--surface-glass-subtle);color:var(--tx2); }
      .composite-search input { width:100%;height:36px;border:0;outline:0;background:transparent;color:var(--tx);font:inherit; }
      .composite-sort-label { display:flex;align-items:center;gap:8px;color:var(--tx2);font-size:12px; }
      .composite-sort-label select { min-width:155px; }
      .composite-table-wrap { overflow:auto;border:1px solid var(--bd-glass);border-radius:10px;background:var(--surface-glass); }
      .composite-table { width:100%;min-width:780px;border-collapse:collapse; }
      .composite-table th,.composite-table td { padding:11px 12px;border-bottom:1px solid var(--bd-glass-subtle);text-align:left;font-size:12px; }
      .composite-table th { color:var(--tx2);font-weight:650;white-space:nowrap; }
      .composite-table .num { text-align:right; }
      .composite-name { padding:0;border:0;background:transparent;color:var(--accent);font:inherit;font-weight:650;text-align:left;white-space:nowrap;cursor:pointer; }
      .composite-table tbody tr:hover { background:var(--surface-glass-subtle); }
      .composite-select-col { width:35px; }
      .composite-folder { color:var(--accent); }
      .composite-pagination { justify-content:flex-end;margin-top:12px;font-size:12px;color:var(--tx2); }
      .composite-pagination button { min-width:32px; }
      @media(max-width:700px) { .composite-head { align-items:flex-start; }.composite-toolbar { align-items:stretch;flex-direction:column; }.composite-list-filters { align-items:stretch;flex-direction:column; }.composite-search { width:100%;box-sizing:border-box; }.composite-sort-label { align-self:flex-end; } }
    </style>`;
  root.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => {
    compositeUi.view = button.dataset.view;
    compositeUi.page = 1;
    root.querySelector('.composite-view-picker summary span').textContent =
      (COMPOSITE_VIEWS.find(([key]) => key === compositeUi.view) || [null, 'All Composite Items'])[1];
    root.querySelector('.composite-view-picker').open = false;
    compositeRenderRows();
  }));
  root.querySelector('#composite-search').addEventListener('input', event => {
    compositeUi.query = event.target.value.trim().toLowerCase();
    compositeUi.page = 1;
    compositeRenderRows();
  });
  root.querySelector('#composite-sort').addEventListener('change', event => {
    compositeUi.sort = event.target.value;
    compositeUi.page = 1;
    compositeRenderRows();
  });
  root.querySelector('#composite-import-file').addEventListener('change', compositeImportFile);
  root.querySelectorAll('[data-custom-view]').forEach(button => button.addEventListener('click', () => {
    try {
      const saved = JSON.parse(localStorage.getItem('composite_items_custom_views') || '[]');
      const view = saved[Number(button.dataset.customView)];
      if (view) compositeUi.view = view.filter;
    } catch (error) {}
    compositeUi.page = 1;
    compositeRenderShell();
    compositeRenderRows();
  }));
  root.onclick = compositePageClick;
}

async function compositeLoad() {
  try {
    compositeUi.rows = await compositeFetchAll('composite-items/');
    compositeRenderRows();
  } catch (error) {
    const target = document.querySelector('#composite-table-wrap');
    if (target) target.innerHTML = `<div class="empty">${esc(error.message || 'Could not load composite items.')}</div>`;
    toast(error.message || 'Could not load composite items.', 'err');
  }
}

async function compositeImportFile(event) {
  const input = event.currentTarget;
  const file = input.files && input.files[0];
  if (!file) return;
  const formData = new FormData();
  formData.append('file', file);
  formData.append('duplicate_mode', 'skip');
  input.disabled = true;
  toast('Importing Composite Items…');
  try {
    const result = await api('composite-items/', { method: 'POST', body: formData });
    const firstError = (result.errors || []).slice(0, 2)
      .map(error => `Row ${error.row}: ${error.error}`).join(' ');
    toast([result.message, firstError].filter(Boolean).join(' '), result.status === 'ok' ? 'ok' : 'err');
    if (result.imported || result.updated) await compositeLoad();
  } catch (error) {
    toast(error.message || 'Composite item import failed.', 'err');
  } finally {
    input.disabled = false;
    input.value = '';
  }
}

function compositeRenderRows() {
  const root = document.querySelector('#pg');
  if (!root || !root.querySelector('.composite-page')) return;
  const filtered = compositeUi.rows.filter(row => {
    const queryMatch = !compositeUi.query || [row.name, row.sku, row.hsn_sac, row.composition_label]
      .some(value => String(value || '').toLowerCase().includes(compositeUi.query));
    if (!queryMatch) return false;
    if (compositeUi.view === 'ungrouped') return !row.category;
    if (compositeUi.view === 'active') return row.active;
    if (compositeUi.view === 'inactive') return !row.active;
    if (compositeUi.view === 'low') return row.track_inventory && compositeNumber(row.reorder_level) > 0 && compositeNumber(row.stock) <= compositeNumber(row.reorder_level);
    if (compositeUi.view === 'assembly' || compositeUi.view === 'kit') return row.composition_type === compositeUi.view;
    return true;
  });
  const desc = compositeUi.sort.startsWith('-');
  const key = desc ? compositeUi.sort.slice(1) : compositeUi.sort;
  filtered.sort((a, b) => {
    const left = key === 'stock' ? compositeNumber(a.stock) : String(a[key] || '').toLowerCase();
    const right = key === 'stock' ? compositeNumber(b.stock) : String(b[key] || '').toLowerCase();
    return (left < right ? -1 : left > right ? 1 : 0) * (desc ? -1 : 1);
  });
  const totalPages = Math.max(1, Math.ceil(filtered.length / compositeUi.pageSize));
  compositeUi.page = Math.min(compositeUi.page, totalPages);
  const start = (compositeUi.page - 1) * compositeUi.pageSize;
  const rows = filtered.slice(start, start + compositeUi.pageSize);
  const table = root.querySelector('#composite-table-wrap');
  table.innerHTML = rows.length ? `
    <table class="composite-table"><thead><tr>
      <th class="composite-select-col"><input type="checkbox" aria-label="Select all items"></th><th>Name</th><th>Composition Type</th><th>SKU</th>
      <th class="num">Stock on Hand</th><th class="num">Reorder Level</th>
      ${compositeUi.showPricing ? '<th class="num">Selling Price</th><th class="num">Cost Price</th>' : ''}
    </tr></thead><tbody>${rows.map(row => `<tr>
      <td><input type="checkbox" aria-label="Select ${esc(row.name)}"></td>
      <td><i class="fa-regular fa-folder composite-folder" aria-hidden="true"></i> <button type="button" class="composite-name" data-composite-action="detail" data-id="${row.id}">${esc(row.name)}</button></td>
      <td>${esc(row.composition_label || row.composition_type)}</td><td>${esc(row.sku || '—')}</td>
      <td class="num">${qty(row.stock)}</td><td class="num">${qty(row.reorder_level)}</td>
      ${compositeUi.showPricing ? `<td class="num">${inr(row.selling_price)}</td><td class="num">${inr(row.purchase_price)}</td>` : ''}
    </tr>`).join('')}</tbody></table>` : `<div class="empty">${compositeUi.rows.length ? 'No matching composite items.' : 'No composite items yet. Select New to create one.'}</div>`;
  const pagination = root.querySelector('#composite-pagination');
  pagination.innerHTML = `<span>${filtered.length ? `${start + 1}–${Math.min(start + compositeUi.pageSize, filtered.length)} of ${filtered.length}` : '0 items'}</span>
    <button type="button" class="btn btn-sm" data-composite-action="page-prev" ${compositeUi.page <= 1 ? 'disabled' : ''}>Previous</button>
    <span>Page ${compositeUi.page} of ${totalPages}</span>
    <button type="button" class="btn btn-sm" data-composite-action="page-next" ${compositeUi.page >= totalPages ? 'disabled' : ''}>Next</button>`;
}

async function compositePageClick(event) {
  const actionElement = event.target.closest('[data-composite-action]');
  if (event.target.matches('.composite-table thead input[type="checkbox"]')) {
    const checked = event.target.checked;
    document.querySelectorAll('.composite-table tbody input[type="checkbox"]').forEach(input => { input.checked = checked; });
    return;
  }
  if (!actionElement) return;
  const action = actionElement.dataset.compositeAction;
  if (action === 'new') return compositeItemForm();
  if (action === 'detail') return compositeItemDetail(actionElement.dataset.id);
  if (action === 'edit') return compositeItemForm(actionElement.dataset.id);
  if (action === 'refresh') return compositeLoad();
  if (action === 'sort') return document.querySelector('#composite-sort')?.focus();
  if (action === 'filters') return document.querySelector('#composite-search')?.focus();
  if (action === 'import') return document.querySelector('#composite-import-file')?.click();
  if (action === 'preferences') {
    compositeUi.showPricing = !compositeUi.showPricing;
    localStorage.setItem('composite_items_show_pricing', String(compositeUi.showPricing));
    compositeRenderRows();
    toast(`Price columns ${compositeUi.showPricing ? 'shown' : 'hidden'}.`, 'ok');
    return;
  }
  if (action === 'new-view') {
    const name = window.prompt('Name this view');
    if (name && name.trim()) {
      let views = [];
      try { views = JSON.parse(localStorage.getItem('composite_items_custom_views') || '[]'); } catch (error) {}
      views.push({ name: name.trim(), filter: compositeUi.view });
      localStorage.setItem('composite_items_custom_views', JSON.stringify(views));
      compositeRenderShell();
      compositeRenderRows();
      toast(`View "${name.trim()}" saved for this browser.`, 'ok');
    }
    return;
  }
  if (action === 'page-prev') compositeUi.page = Math.max(1, compositeUi.page - 1);
  if (action === 'page-next') compositeUi.page += 1;
  compositeRenderRows();
}

function compositeFormInput(label, name, value = '', type = 'text', attrs = '') {
  return `<label class="composite-field"><span>${label}</span><input class="in" name="${name}" type="${type}" value="${esc(value ?? '')}" ${attrs}></label>`;
}

function compositeTaxOptions(current) {
  const configuredRates = typeof GST_SLABS !== 'undefined' ? GST_SLABS : [0, 5, 12, 18, 28];
  const rates = Array.from(new Set([...configuredRates, compositeNumber(current)]))
    .sort((a, b) => a - b);
  return rates.map(rate => `<option value="${rate}" ${compositeNumber(current) === rate ? 'selected' : ''}>GST${rate} (${rate}%)</option>`).join('');
}

function compositeComponentTotals(componentRows, catalog) {
  return componentRows.reduce((totals, entry) => {
    const component = catalog.find(row => String(row.id) === String(entry.item_id));
    const quantity = compositeNumber(entry.quantity);
    totals.sellingTotal += compositeNumber(component?.selling_price) * quantity;
    totals.costTotal += compositeNumber(component?.purchase_price) * quantity;
    return totals;
  }, { sellingTotal: 0, costTotal: 0 });
}

function compositeAccountOptions(accounts, type, current, fallback) {
  const choices = accounts
    .filter(account => account.account_type === type && account.active !== false)
    .map(account => ({ value: account.name, label: `${account.code} · ${account.name}` }));
  [fallback, current].filter(Boolean).forEach(value => {
    if (!choices.some(option => option.value === value)) choices.push({ value, label: value });
  });
  return choices.map(option => `<option value="${esc(option.value)}" ${String(current || fallback) === String(option.value) ? 'selected' : ''}>${esc(option.label)}</option>`).join('');
}

async function compositeItemForm(id) {
  const root = document.querySelector('#pg');
  if (!root) return;
  let item;
  let catalog;
  let manufacturers;
  let brands;
  let warehouses;
  let vendors;
  let accounts;
  try {
    [item, catalog, manufacturers, brands, warehouses, vendors, accounts] = await Promise.all([
      id ? api(`composite-items/${id}/`) : Promise.resolve({ composition_type: 'assembly', unit: 'pcs', selling_price: '', purchase_price: '', gst_rate: 18, inter_state_gst_rate: 18, tax_preference: 'taxable', active: true, track_inventory: true, sales_account: 'Sales', purchase_account: 'Cost of Goods Sold', inventory_account: 'Inventory Asset', components: [] }),
      compositeFetchAll('items/'), compositeFetchAll('manufacturers/'),
      compositeFetchAll('brands/'), api('lookup/warehouses/'), compositeFetchAll('vendors/').catch(() => []),
      compositeFetchAll('accounts/').catch(() => []),
    ]);
  } catch (error) {
    toast(error.message || 'Could not load composite item form data.', 'err');
    return;
  }
  catalog = catalog.results || catalog || [];
  manufacturers = manufacturers.results || manufacturers || [];
  brands = brands.results || brands || [];
  warehouses = warehouses.results || warehouses || [];
  vendors = vendors.results || vendors || [];
  accounts = accounts.results || accounts || [];
  compositeRenderForm(root, id, item, catalog, manufacturers, brands, warehouses, vendors, accounts);
}

function compositeRenderFormLegacy(root, id, item, catalog, manufacturers, brands, warehouses, vendors, accounts) {
  const componentOptions = catalog.filter(row => String(row.id) !== String(id || '')).map(row =>
    `<option value="${row.id}">${esc(row.name)}${row.sku ? ` · ${esc(row.sku)}` : ''}${row.type === 'service' ? ' · Service' : ''}</option>`
  ).join('');
  const rows = item.components || [];
  root.innerHTML = `
    <section class="composite-form-page">
      <header class="composite-head"><div><button class="btn" type="button" data-form-action="back">← Composite Items</button><h1>${id ? 'Edit Composite Item' : 'New Composite Item'}</h1></div></header>
      <form id="composite-form" class="composite-form">
        <div class="composite-form-grid">
          <section class="composite-section"><h2>Primary Details</h2><div class="composite-fields">
            ${compositeFormInput('Item Name', 'name', item.name, 'text', 'required maxlength="200"')}
            ${compositeFormInput('SKU', 'sku', item.sku, 'text', 'required maxlength="60"')}
            <label class="composite-field"><span>Item Type</span><select class="in" name="composition_type"><option value="assembly" ${item.composition_type === 'assembly' ? 'selected' : ''}>Assembly Item</option><option value="kit" ${item.composition_type === 'kit' ? 'selected' : ''}>Kit Item</option></select></label>
            ${compositeFormInput('Unit', 'unit', item.unit || 'pcs', 'text', 'required maxlength="20"')}
            ${compositeFormInput('Unit Group', 'unit_group', item.unit_group)}
            ${compositeFormInput('Category', 'category', item.category)}
            ${compositeFormInput('HSN Code', 'hsn_sac', item.hsn_sac, 'text', 'inputmode="numeric" maxlength="8"')}
            <label class="composite-field"><span>Tax Preference</span><select class="in" name="tax_preference">${[['taxable','Taxable'],['non_taxable','Non-Taxable'],['out_of_scope','Out of Scope'],['non_gst_supply','Non-GST Supply']].map(([value,label]) => `<option value="${value}" ${item.tax_preference === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
            <label class="composite-field"><span>Intra-state GST</span><select class="in" name="gst_rate">${[0,5,12,18,28,40].map(value => `<option value="${value}" ${compositeNumber(item.gst_rate) === value ? 'selected' : ''}>${value}%</option>`).join('')}</select></label>
            <label class="composite-field"><span>Inter-state GST</span><select class="in" name="inter_state_gst_rate">${[0,5,12,18,28,40].map(value => `<option value="${value}" ${compositeNumber(item.inter_state_gst_rate ?? item.gst_rate) === value ? 'selected' : ''}>${value}%</option>`).join('')}</select></label>
            <label class="composite-check"><input name="returnable" type="checkbox" ${item.returnable !== false ? 'checked' : ''}> Returnable item</label>
            <label class="composite-check"><input name="active" type="checkbox" ${item.active !== false ? 'checked' : ''}> Active</label>
          </div></section>
          <section class="composite-section"><h2>Associated Items</h2>
            <div class="composite-component-toolbar"><select class="in" id="component-picker"><option value="">Select an item…</option>${componentOptions}</select><button class="btn" type="button" data-form-action="add-component">Add New Row</button><button class="btn" type="button" data-form-action="add-service">Add Services</button></div>
            <div class="composite-table-wrap"><table class="composite-table"><thead><tr><th>Item Details</th><th>Quantity</th><th class="num">Selling Price</th><th class="num">Cost Price</th><th class="num">Sell Total</th><th class="num">Cost Total</th><th></th></tr></thead><tbody id="component-rows"></tbody></table></div>
            <div class="composite-totals"><span>Component selling total: <b id="component-selling-total">₹0.00</b></span><span>Component cost total: <b id="component-cost-total">₹0.00</b></span><button class="btn btn-sm" type="button" data-form-action="copy-selling">Copy selling total</button><button class="btn btn-sm" type="button" data-form-action="copy-cost">Copy cost total</button></div>
          </section>
          <section class="composite-section"><h2>Sales and Purchase Information</h2><div class="composite-fields">
            ${compositeFormInput('Selling Price', 'selling_price', item.selling_price, 'number', 'min="0" step="0.01" required')}
            <label class="composite-field"><span>Sales Account</span><select class="in" name="sales_account">${compositeAccountOptions(accounts, 'income', item.sales_account, 'Sales')}</select></label>
            <label class="composite-field"><span>Sales Description</span><textarea class="in" name="description">${esc(item.description || '')}</textarea></label>
            ${compositeFormInput('Cost Price', 'purchase_price', item.purchase_price, 'number', 'min="0" step="0.01"')}
            <label class="composite-field"><span>Purchase Account</span><select class="in" name="purchase_account">${compositeAccountOptions(accounts, 'expense', item.purchase_account, 'Cost of Goods Sold')}</select></label>
            <label class="composite-field"><span>Purchase Description</span><textarea class="in" name="purchase_description">${esc(item.purchase_description || '')}</textarea></label>
            <label class="composite-field"><span>Inventory Account</span><select class="in" name="inventory_account">${compositeAccountOptions(accounts, 'asset', item.inventory_account, 'Inventory Asset')}</select></label>
            <label class="composite-field"><span>Preferred Vendor</span><select class="in" name="preferred_vendor_id"><option value="">None</option>${vendors.map(v => `<option value="${v.id}" ${String(item.preferred_vendor_id || '') === String(v.id) ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>
            <label class="composite-field"><span>Warehouse</span><select class="in" name="warehouse_id"><option value="">Default</option>${warehouses.map(w => `<option value="${w.id}" ${String(item.warehouse_id || '') === String(w.id) ? 'selected' : ''}>${esc(w.name)}${w.code ? ` (${esc(w.code)})` : ''}</option>`).join('')}</select></label>
            ${!id ? compositeFormInput('Opening Stock (Assembly only)', 'opening_stock', '', 'number', 'min="0" step="0.001"') : ''}
            ${compositeFormInput('Reorder Point', 'reorder_level', item.reorder_level, 'number', 'min="0" step="0.001"')}
          </div></section>
          <section class="composite-section"><h2>Additional Information</h2><div class="composite-fields">
            <label class="composite-field"><span>Manufacturer</span><div class="composite-inline"><select class="in" name="manufacturer_id"><option value="">None</option>${manufacturers.map(v => `<option value="${v.id}" ${String(item.manufacturer_id || '') === String(v.id) ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select><button type="button" class="btn btn-sm" data-form-action="new-manufacturer">New</button></div></label>
            <label class="composite-field"><span>Brand</span><div class="composite-inline"><select class="in" name="brand_id"><option value="">None</option>${brands.map(v => `<option value="${v.id}" ${String(item.brand_id || '') === String(v.id) ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select><button type="button" class="btn btn-sm" data-form-action="new-brand">New</button></div></label>
            ${compositeFormInput('UPC', 'upc', item.upc)}
            ${compositeFormInput('EAN', 'ean', item.ean)}
            ${compositeFormInput('MPN', 'mpn', item.mpn)}
            ${compositeFormInput('ISBN', 'isbn', item.isbn)}
            ${compositeFormInput('Salesman', 'salesman', item.salesman)}
            ${compositeFormInput('Length', 'length', item.length, 'number', 'min="0" step="0.001"')}
            ${compositeFormInput('Width', 'width', item.width, 'number', 'min="0" step="0.001"')}
            ${compositeFormInput('Height', 'height', item.height, 'number', 'min="0" step="0.001"')}
            ${compositeFormInput('Dimension Unit', 'dimension_unit', item.dimension_unit)}
            ${compositeFormInput('Weight', 'weight', item.weight, 'number', 'min="0" step="0.001"')}
            ${compositeFormInput('Weight Unit', 'weight_unit', item.weight_unit)}
            ${compositeFormInput('Bin Location', 'bin_location', item.bin_location)}
            <label class="composite-check"><input name="track_bin_location" type="checkbox" ${item.track_bin_location ? 'checked' : ''}> Track bin location</label>
            ${compositeFormInput('Image URL / Data', 'image_data', item.image_data)}
          </div></section>
          <section class="composite-section"><h2>Inventory Information</h2><div class="composite-fields">
            <label class="composite-field"><span>Inventory Valuation</span><select class="in" name="valuation_method"><option value="weighted_average" ${item.valuation_method !== 'fifo' ? 'selected' : ''}>Weighted Average Cost</option><option value="fifo" disabled ${item.valuation_method === 'fifo' ? 'selected' : ''}>FIFO (unsupported)</option></select></label>
            <label class="composite-field"><span>Tracking</span><select class="in" name="inventory_tracking"><option value="none" ${!item.inventory_tracking || item.inventory_tracking === 'none' ? 'selected' : ''}>None</option><option value="serial" disabled ${item.inventory_tracking === 'serial' ? 'selected' : ''}>Track Serial Number (unsupported)</option><option value="batch" disabled ${item.inventory_tracking === 'batch' ? 'selected' : ''}>Track Batches (unsupported)</option></select></label>
            <div class="composite-info">FIFO layers and serial/batch unit ledgers are not available in the current inventory engine. Assembly posting currently requires weighted-average valuation and no serial/batch tracking.</div>
          </div></section>
        </div>
        <div class="composite-form-actions"><button type="button" class="btn" data-form-action="back">Cancel</button><button type="submit" class="btn primary" id="composite-save">${id ? 'Save Changes' : 'Save'}</button></div>
      </form>
    </section>
    <style>
      .composite-form-page { max-width:1100px;margin:0 auto;color:var(--tx); }
      .composite-form-page .composite-head { display:flex;align-items:center;justify-content:space-between;gap:12px; }
      .composite-form-page h1 { margin:10px 0 16px;font-size:22px; }
      .composite-form-grid { display:grid;gap:14px; }
      .composite-section { padding:16px;border:1px solid var(--bd-glass);border-radius:10px;background:var(--surface-glass); }
      .composite-section h2 { margin:0 0 14px;font-size:15px; }
      .composite-fields { display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 16px; }
      .composite-field { display:flex;flex-direction:column;gap:5px;font-size:12px;color:var(--tx2); }
      .composite-field input,.composite-field select,.composite-field textarea { color:var(--tx); }
      .composite-field textarea { min-height:38px; }
      .composite-check { display:flex;align-items:center;gap:8px;font-size:12px; }
      .composite-component-toolbar,.composite-inline,.composite-totals,.composite-form-actions { display:flex;align-items:center;gap:8px;flex-wrap:wrap; }
      .composite-component-toolbar { margin-bottom:10px; }
      .composite-component-toolbar select { flex:1;min-width:180px; }
      .composite-totals { justify-content:flex-end;margin-top:10px;font-size:12px; }
      .composite-info { grid-column:1/-1;color:var(--tx2);font-size:12px; }
      .composite-form-actions { justify-content:flex-end;margin:16px 0; }
      @media(max-width:700px) { .composite-fields { grid-template-columns:1fr; }.composite-section { padding:12px; }.composite-form-actions { position:sticky;bottom:0;padding:10px;background:var(--surface-glass-solid); } }
    </style>`;
  const form = root.querySelector('#composite-form');
  form?.addEventListener('paste', event => {
    const input = event.target.closest('[name="hsn_sac"]');
    if (!input) return;
    const pasted = (event.clipboardData || window.clipboardData).getData('text');
    const start = input.selectionStart == null ? input.value.length : input.selectionStart;
    const end = input.selectionEnd == null ? start : input.selectionEnd;
    if (!/^\d+$/.test(pasted) || (input.value.slice(0, start) + pasted + input.value.slice(end)).length > 8) {
      event.preventDefault();
      window.toast?.('HSN code must contain a maximum of 8 digits.', 'err');
    }
  });
  form?.addEventListener('beforeinput', event => {
    const input = event.target.closest('[name="hsn_sac"]');
    if (!input || !event.data) return;
    const start = input.selectionStart == null ? input.value.length : input.selectionStart;
    const end = input.selectionEnd == null ? start : input.selectionEnd;
    if (!/^\d{0,8}$/.test(input.value.slice(0, start) + event.data + input.value.slice(end))) {
      event.preventDefault();
      window.toast?.('HSN code must contain a maximum of 8 digits.', 'err');
    }
  });
  const componentRows = rows.map(row => ({ item_id: row.item_id, quantity: row.quantity }));
  const tableBody = root.querySelector('#component-rows');
  form.addEventListener('input', () => { form.dataset.dirty = 'true'; });
  form.addEventListener('change', () => { form.dataset.dirty = 'true'; });
  function drawComponents() {
    tableBody.innerHTML = componentRows.length ? componentRows.map((entry, index) => {
      const selected = catalog.find(row => String(row.id) === String(entry.item_id));
      const q = compositeNumber(entry.quantity);
      return `<tr data-component-index="${index}"><td>${esc(selected?.name || 'Unknown item')}<div class="sub">${esc(selected?.sku || '')}</div></td>
        <td><input class="in component-quantity" aria-label="Component quantity" type="number" min="0.001" step="0.001" value="${esc(entry.quantity)}"></td>
        <td class="num">${inr(selected?.selling_price || 0)}</td><td class="num">${inr(selected?.purchase_price || 0)}</td>
        <td class="num">${inr(compositeNumber(selected?.selling_price) * q)}</td><td class="num">${inr(compositeNumber(selected?.purchase_price) * q)}</td>
        <td><button class="btn btn-sm" type="button" data-form-action="remove-component" data-index="${index}">Remove</button></td></tr>`;
    }).join('') : '<tr><td colspan="7" class="sub">Add associated items to define this composite item.</td></tr>';
    const sellingTotal = componentRows.reduce((total, entry) => {
      const selected = catalog.find(row => String(row.id) === String(entry.item_id));
      return total + compositeNumber(selected?.selling_price) * compositeNumber(entry.quantity);
    }, 0);
    const costTotal = componentRows.reduce((total, entry) => {
      const selected = catalog.find(row => String(row.id) === String(entry.item_id));
      return total + compositeNumber(selected?.purchase_price) * compositeNumber(entry.quantity);
    }, 0);
    root.querySelector('#component-selling-total').textContent = inr(sellingTotal);
    root.querySelector('#component-cost-total').textContent = inr(costTotal);
    return { sellingTotal, costTotal };
  }
  drawComponents();
  root.onclick = async event => {
    const button = event.target.closest('[data-form-action]');
    if (!button) return;
    const action = button.dataset.formAction;
    if (action === 'back') {
      if (form.dataset.dirty === 'true') {
        const discard = await confirmBox({ title:'Discard unsaved changes?', message:'Your composite item changes have not been saved.', okText:'Discard Changes', danger:true });
        if (!discard) return;
      }
      return compositeGoToList();
    }
    if (action === 'add-component' || action === 'add-service') {
      const picker = root.querySelector('#component-picker');
      const selected = catalog.find(row => String(row.id) === picker.value);
      if (!selected) return toast('Select an item first.', 'err');
      if (action === 'add-service' && selected.type !== 'service') return toast('Choose a service item for Add Services.', 'err');
      if (componentRows.some(row => String(row.item_id) === String(selected.id))) return toast('This item is already in the associated items list.', 'err');
      componentRows.push({ item_id: selected.id, quantity: '1' });
      picker.value = '';
      drawComponents();
    } else if (action === 'remove-component') {
      componentRows.splice(Number(button.dataset.index), 1);
      drawComponents();
    } else if (action === 'copy-selling' || action === 'copy-cost') {
      const totals = drawComponents();
      form.elements[action === 'copy-selling' ? 'selling_price' : 'purchase_price'].value = totals[action === 'copy-selling' ? 'sellingTotal' : 'costTotal'].toFixed(2);
    } else if (action === 'new-manufacturer' || action === 'new-brand') {
      const kind = action === 'new-manufacturer' ? 'manufacturer' : 'brand';
      const name = window.prompt(`New ${kind} name`);
      if (!name || !name.trim()) return;
      try {
        const saved = await api(`${kind === 'manufacturer' ? 'manufacturers' : 'brands'}/`, { method: 'POST', body: { name: name.trim() } });
        const select = form.elements[`${kind}_id`];
        select.add(new Option(saved.name, saved.id, true, true));
        toast(`${kind[0].toUpperCase() + kind.slice(1)} saved.`, 'ok');
      } catch (error) { toast(error.message || `Could not save ${kind}.`, 'err'); }
    }
  };
  root.oninput = event => {
    if (!event.target.classList.contains('component-quantity')) return;
    const index = Number(event.target.closest('[data-component-index]').dataset.componentIndex);
    componentRows[index].quantity = event.target.value;
    const selection = event.target.selectionStart;
    drawComponents();
    const replacement = root.querySelector(`[data-component-index="${index}"] .component-quantity`);
    replacement?.focus();
    if (replacement && selection != null) replacement.setSelectionRange(selection, selection);
  };
  form.elements.tax_preference.addEventListener('change', () => {
    if (form.elements.tax_preference.value !== 'taxable') {
      form.elements.gst_rate.value = '0';
      form.elements.inter_state_gst_rate.value = '0';
    }
  });
  form.elements.composition_type.addEventListener('change', () => {
    const openingStock = form.elements.opening_stock;
    if (!openingStock) return;
    openingStock.disabled = form.elements.composition_type.value === 'kit';
    if (openingStock.disabled) openingStock.value = '';
  });
  if (form.elements.opening_stock) {
    form.elements.opening_stock.disabled = form.elements.composition_type.value === 'kit';
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const save = root.querySelector('#composite-save');
    if (save.disabled) return;
    const data = Object.fromEntries(new FormData(form).entries());
    data.returnable = form.elements.returnable.checked;
    data.active = form.elements.active.checked;
    data.track_bin_location = form.elements.track_bin_location.checked;
    data.components = componentRows.map(row => ({ item_id: Number(row.item_id), quantity: row.quantity }));
    data.image_data = data.image_data || '';
    data.track_inventory = data.composition_type === 'assembly';
    data.preferred_vendor_id = data.preferred_vendor_id || null;
    data.warehouse_id = data.warehouse_id || null;
    if (id) delete data.opening_stock;
    save.disabled = true;
    save.textContent = 'Saving…';
    try {
      await api(id ? `composite-items/${id}/` : 'composite-items/', { method: id ? 'PUT' : 'POST', body: data });
      toast(id ? 'Composite item updated.' : 'Composite item created.', 'ok');
      compositeGoToList();
    } catch (error) {
      toast(error.message || 'Could not save composite item.', 'err');
      save.disabled = false;
      save.textContent = id ? 'Save Changes' : 'Save';
    }
  });
}

function compositeRenderForm(root, id, item, catalog, manufacturers, brands, warehouses, vendors, accounts) {
  const componentItems = catalog.filter(row => String(row.id) !== String(id || '') && row.active !== false);
  const componentRows = (item.components || []).map(row => ({ item_id: row.item_id, quantity: row.quantity }));
  const formRow = (label, name, value, type = 'text', attrs = '') =>
    `<div class="composite-form-row"><label for="ci-${name}">${label}</label><input class="in" id="ci-${name}" name="${name}" type="${type}" value="${esc(value ?? '')}" ${attrs}></div>`;
  const accountSelect = (label, name, accountType, current, fallback) =>
    `<div class="composite-form-row"><label for="ci-${name}">${label}</label><select class="in" id="ci-${name}" name="${name}">${compositeAccountOptions(accounts, accountType, current, fallback)}</select></div>`;
  const choice = (selectedId, serviceOnly) => `<option value="">Click to select an item</option>${componentItems
    .filter(row => !serviceOnly || row.type === 'service')
    .map(row => `<option value="${row.id}" ${String(row.id) === String(selectedId || '') ? 'selected' : ''}>${esc(row.name)}${row.sku ? ` · ${esc(row.sku)}` : ''}${row.type === 'service' ? ' · Service' : ''}</option>`).join('')}`;
  const taxPreference = item.tax_preference || 'taxable';
  const imageData = String(item.image_data || '');
  const imagePreview = /^data:image\//i.test(imageData) ? `<img src="${esc(imageData)}" alt="Item image preview">` : '';
  root.innerHTML = `
    <section class="composite-form-page">
      <header class="composite-form-header"><h1>${id ? 'Edit Composite Item' : 'New Composite Item'}</h1><button type="button" class="composite-close" aria-label="Close" data-form-action="back">×</button></header>
      <form id="composite-form">
        <div class="composite-form-scroll">
          <section class="composite-primary-details">
            ${formRow('Name*', 'name', item.name, 'text', 'required maxlength="200"')}
            <div class="composite-form-row"><span>Item Type*</span><div class="composite-type-choice">
              <label><input name="composition_type" type="radio" value="assembly" ${item.composition_type !== 'kit' ? 'checked' : ''}><b>Assembly Item</b><small>A group of items combined together to be tracked and managed as a single item.</small></label>
              <label><input name="composition_type" type="radio" value="kit" ${item.composition_type === 'kit' ? 'checked' : ''}><b>Kit Item</b><small>Individual items sold together as one kit.</small></label>
            </div></div>
            ${formRow('SKU', 'sku', item.sku, 'text', 'maxlength="60"')}
            <div class="composite-form-row"><label for="ci-unit">Unit*</label><div class="composite-unit-group"><span>Unit</span><input class="in" id="ci-unit" name="unit" value="${esc(item.unit || 'nos')}" maxlength="20" required><input class="in" name="unit_group" aria-label="Unit group" value="${esc(item.unit_group || '')}" placeholder="Unit group"></div></div>
            <div class="composite-form-row"><span></span><label class="composite-check"><input name="returnable" type="checkbox" ${item.returnable !== false ? 'checked' : ''}> Returnable Item</label></div>
            ${formRow('HSN Code', 'hsn_sac', item.hsn_sac, 'text', 'inputmode="numeric" maxlength="8"')}
            <div class="composite-form-row"><label for="ci-tax-preference">Tax Preference*</label><select class="in" id="ci-tax-preference" name="tax_preference">${[['taxable','Taxable'],['non_taxable','Non-Taxable'],['out_of_scope','Out of Scope'],['non_gst_supply','Non-GST Supply']].map(([value,label]) => `<option value="${value}" ${taxPreference === value ? 'selected' : ''}>${label}</option>`).join('')}</select></div>
            <div class="composite-form-row"><label>Item Image</label><div class="composite-image-picker">${imagePreview}<input class="in" id="ci-image-file" type="file" accept="image/*" aria-label="Choose item image"><input type="hidden" name="image_data" value="${esc(imageData)}"></div></div>
          </section>

          <section class="composite-associated-section">
            <h2>Associate Items<span class="required">*</span></h2>
            <div class="composite-table-wrap"><table class="composite-table composite-associated-table"><thead><tr><th>Item Details</th><th class="num">Quantity</th><th class="num">Selling Price</th><th class="num">Cost Price</th></tr></thead><tbody id="component-rows"></tbody><tfoot><tr><td colspan="2"></td><th class="num">Total (Rs.) : <span id="component-selling-total">0.00</span></th><th class="num"><span id="component-cost-total">0.00</span></th></tr></tfoot></table></div>
            <div class="composite-component-toolbar"><button class="composite-link-button" type="button" data-form-action="add-component">⊕ Add New Row</button><button class="composite-link-button" type="button" data-form-action="add-service">⊕ Add Services</button></div>
          </section>

          <section class="composite-info-columns">
            <div class="composite-info-column">
              <h2>Sales Information</h2>
              <div class="composite-form-row"><label for="ci-selling-price">Selling Price (INR)*</label><div class="composite-copy-field"><input class="in" id="ci-selling-price" name="selling_price" type="number" min="0" step="0.01" value="${esc(item.selling_price ?? '0')}" required><button type="button" data-form-action="copy-selling">Copy from total</button></div></div>
              ${accountSelect('Account*', 'sales_account', 'income', item.sales_account, 'Sales')}
              <div class="composite-form-row"><label for="ci-description">Description</label><textarea class="in" id="ci-description" name="description">${esc(item.description || '')}</textarea></div>
              <div class="composite-tax-rates"><h2>Default Tax Rates</h2>
                <div class="composite-form-row"><label for="ci-gst-rate">Intra State Tax Rate</label><select class="in" id="ci-gst-rate" name="gst_rate">${compositeTaxOptions(item.gst_rate ?? 18)}</select></div>
                <div class="composite-form-row"><label for="ci-inter-state-gst-rate">Inter State Tax Rate</label><select class="in" id="ci-inter-state-gst-rate" name="inter_state_gst_rate">${compositeTaxOptions(item.inter_state_gst_rate ?? item.gst_rate ?? 18)}</select></div>
              </div>
            </div>
            <div class="composite-info-column">
              <h2>Purchase Information</h2>
              <div class="composite-form-row"><label for="ci-purchase-price">Cost Price (INR)*</label><div class="composite-copy-field"><input class="in" id="ci-purchase-price" name="purchase_price" type="number" min="0" step="0.01" value="${esc(item.purchase_price ?? '0')}"><button type="button" data-form-action="copy-cost">Copy from total</button></div></div>
              ${accountSelect('Account*', 'purchase_account', 'expense', item.purchase_account, 'Cost of Goods Sold')}
              <div class="composite-form-row"><label for="ci-purchase-description">Description</label><textarea class="in" id="ci-purchase-description" name="purchase_description">${esc(item.purchase_description || '')}</textarea></div>
              <div class="composite-form-row"><label for="ci-preferred-vendor">Preferred Vendor</label><select class="in" id="ci-preferred-vendor" name="preferred_vendor_id"><option value="">None</option>${vendors.map(v => `<option value="${v.id}" ${String(item.preferred_vendor_id || '') === String(v.id) ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></div>
            </div>
          </section>

          <section class="composite-additional-section">
            <h2>Additional Information</h2>
            <div class="composite-additional-grid">
              <div class="composite-form-row composite-measure-row"><label>Dimensions</label><div><small>(Length × Width × Height)</small><div class="composite-dimensions">${['length','width','height'].map((key, index) => `<input class="in" name="${key}" type="number" min="0" step="0.001" value="${esc(item[key] ?? '')}" aria-label="${['Length','Width','Height'][index]}" placeholder="×">`).join('')}<select class="in" name="dimension_unit" aria-label="Dimension unit"><option ${item.dimension_unit === 'in' ? '' : 'selected'}>cm</option><option ${item.dimension_unit === 'in' ? 'selected' : ''}>in</option></select></div></div></div>
              <div class="composite-form-row composite-measure-row"><label for="ci-weight">Weight</label><div class="composite-weight"><input class="in" id="ci-weight" name="weight" type="number" min="0" step="0.001" value="${esc(item.weight ?? '')}"><select class="in" name="weight_unit" aria-label="Weight unit"><option ${item.weight_unit === 'g' ? '' : 'selected'}>kg</option><option ${item.weight_unit === 'g' ? 'selected' : ''}>g</option><option ${item.weight_unit === 'lb' ? 'selected' : ''}>lb</option></select></div></div>
              <div class="composite-form-row"><label for="ci-manufacturer">Manufacturer</label><div class="composite-manage-select"><select class="in" id="ci-manufacturer" name="manufacturer_id"><option value="">Select or Add Manufacturer</option>${manufacturers.map(v => `<option value="${v.id}" ${String(item.manufacturer_id || '') === String(v.id) ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select><button type="button" class="btn btn-sm" data-form-action="new-manufacturer">Manage Manufacturers</button></div></div>
              <div class="composite-form-row"><label for="ci-brand">Brand</label><div class="composite-manage-select"><select class="in" id="ci-brand" name="brand_id"><option value="">Select or Add Brand</option>${brands.map(v => `<option value="${v.id}" ${String(item.brand_id || '') === String(v.id) ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select><button type="button" class="btn btn-sm" data-form-action="new-brand">Manage Brands</button></div></div>
              ${formRow('UPC', 'upc', item.upc)}
              ${formRow('MPN', 'mpn', item.mpn)}
              ${formRow('EAN', 'ean', item.ean)}
              ${formRow('ISBN', 'isbn', item.isbn)}
              <div class="composite-form-row"><label for="ci-salesman">Sales Man</label><input class="in" id="ci-salesman" name="salesman" value="${esc(item.salesman || '')}"></div>
            </div>
            <div class="composite-extra-divider"></div>
            <label class="composite-check composite-bin-check"><input name="track_bin_location" type="checkbox" ${item.track_bin_location ? 'checked' : ''}> Track Bin location for this item <small>Enable to track the bin locations while creating transactions.</small></label>
            <div class="composite-form-row composite-bin-location"><label for="ci-bin-location">Bin Location</label><input class="in" id="ci-bin-location" name="bin_location" value="${esc(item.bin_location || '')}" ${item.track_bin_location ? '' : 'disabled'}></div>
          </section>

          <section class="composite-inventory-section">
            <h2>Advanced Inventory Tracking</h2>
            <div class="composite-tracking-options">
              <label><input type="radio" name="inventory_tracking" value="none" checked> None</label>
              <label title="Serial-number records are not available in the current inventory engine"><input type="radio" name="inventory_tracking" value="serial" disabled> Track Serial Number</label>
              <label title="Batch records are not available in the current inventory engine"><input type="radio" name="inventory_tracking" value="batch" disabled> Track Batches</label>
            </div>
            <div class="composite-inventory-grid">
              ${accountSelect('Inventory Account*', 'inventory_account', 'asset', item.inventory_account, 'Inventory Asset')}
              <div class="composite-form-row"><label for="ci-valuation-method">Inventory Valuation Method*</label><select class="in" id="ci-valuation-method" name="valuation_method"><option value="weighted_average" selected>Weighted Average Cost</option><option value="fifo" disabled>FIFO (First In, First Out)</option></select></div>
              ${formRow('Reorder Point', 'reorder_level', item.reorder_level, 'number', 'min="0" step="0.001"')}
              <div class="composite-form-row"><label for="ci-warehouse">Location</label><select class="in" id="ci-warehouse" name="warehouse_id"><option value="">None</option>${warehouses.map(w => `<option value="${w.id}" ${String(item.warehouse_id || '') === String(w.id) ? 'selected' : ''}>${esc(w.name)}${w.code ? ` (${esc(w.code)})` : ''}</option>`).join('')}</select></div>
              ${!id ? formRow('Opening Stock', 'opening_stock', '', 'number', 'min="0" step="0.001"') : ''}
            </div>
            <p class="composite-info">FIFO cost layers and serial/batch unit records are not supported by the current inventory ledger. Weighted Average Cost is available.</p>
          </section>
        </div>
        <div class="composite-form-actions"><button type="button" class="btn" data-form-action="back">Cancel</button><button type="submit" class="btn primary" id="composite-save">Save</button></div>
      </form>
    </section>
    <style>
      .composite-form-page { margin:-8px -12px 0;color:var(--tx); }
      .composite-form-header { display:flex;align-items:center;justify-content:space-between;padding:15px 20px;border-bottom:1px solid var(--bd-glass);background:var(--surface-glass); }
      .composite-form-header h1 { margin:0;font-size:22px;font-weight:550; }
      .composite-close { border:0;background:transparent;color:var(--tx2);font-size:28px;line-height:1;cursor:pointer; }
      .composite-form-scroll { max-height:calc(100vh - 150px);overflow:auto;padding:20px 24px 24px;background:var(--surface-glass-subtle); }
      .composite-form-row { display:grid;grid-template-columns:minmax(155px,210px) minmax(0,660px);align-items:center;gap:16px;margin:0 0 14px; }
      .composite-form-row > label,.composite-form-row > span { color:var(--tx);font-size:14px; }
      .composite-form-row > .in,.composite-form-row > div > .in { width:100%;min-width:0;box-sizing:border-box; }
      .composite-form-row textarea { min-height:92px;resize:vertical; }
      .composite-primary-details { padding:2px 0 14px; }
      .composite-primary-details > .composite-form-row { grid-template-columns:minmax(150px,160px) minmax(0,660px);gap:12px; }
      .composite-type-choice { display:grid;gap:22px; }
      .composite-type-choice label { display:grid;grid-template-columns:20px 1fr;align-items:start;gap:5px;color:var(--tx); }
      .composite-type-choice input { grid-row:span 2;margin:3px 0 0; }
      .composite-type-choice small { color:var(--tx2); }
      .composite-unit-group,.composite-copy-field,.composite-weight { display:flex;align-items:center;min-width:0; }
      .composite-unit-group > span { padding:10px;border:1px solid var(--bd-glass);border-radius:7px 0 0 7px;background:var(--surface-glass-subtle); }
      .composite-unit-group input:first-of-type { border-radius:0; }
      .composite-unit-group input:last-child { border-radius:0 7px 7px 0; }
      .composite-check { display:flex;align-items:center;gap:8px;font-size:14px; }
      .composite-check small { color:var(--tx2); }
      .composite-image-picker { display:flex;align-items:center;gap:14px; }
      .composite-image-picker img { width:52px;height:52px;object-fit:contain;border:1px solid var(--bd-glass);border-radius:5px; }
      .composite-associated-section { margin:10px -24px 20px;padding:24px;background:var(--surface-glass-subtle); }
      .composite-form-page h2 { margin:0 0 16px;font-size:17px;font-weight:550; }
      .composite-associated-section h2 { color:#d94848; }
      .composite-table-wrap { overflow:auto;border:1px solid var(--bd-glass);background:var(--surface-glass); }
      .composite-associated-table { min-width:720px; }
      .composite-associated-table th,.composite-associated-table td { border:1px solid var(--bd-glass);padding:10px 12px; }
      .composite-associated-table tfoot th { color:var(--tx2);font-weight:500; }
      .composite-associated-table .component-picker { width:100%;max-width:390px; }
      .composite-associated-table .component-quantity { width:92px;text-align:right; }
      .composite-associated-table .component-remove { margin-left:8px;border:0;background:transparent;color:var(--tx2);font-size:18px;cursor:pointer; }
      .composite-component-toolbar { display:flex;gap:14px;margin:12px 0 0; }
      .composite-link-button,.composite-copy-field button { border:0;background:transparent;color:var(--accent);font:inherit;cursor:pointer;white-space:nowrap; }
      .composite-copy-field { width:100%;border:1px solid var(--bd-glass);border-radius:7px;background:var(--surface-glass); }
      .composite-copy-field input { border:0;background:transparent; }
      .composite-copy-field button { padding:8px 10px; }
      .composite-info-columns { display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:30px;padding:10px 0 20px; }
      .composite-info-column { min-width:0; }
      .composite-info-column .composite-form-row { grid-template-columns:minmax(140px,210px) minmax(0,1fr); }
      .composite-tax-rates { border-top:1px solid var(--bd-glass);margin-top:24px;padding-top:20px; }
      .composite-additional-section,.composite-inventory-section { border-top:1px solid var(--bd-glass);padding:22px 0; }
      .composite-additional-grid,.composite-inventory-grid { display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 26px; }
      .composite-additional-grid .composite-form-row,.composite-inventory-grid .composite-form-row { grid-template-columns:minmax(120px,210px) minmax(0,1fr); }
      .composite-measure-row > div { min-width:0; }
      .composite-measure-row small { display:block;margin-bottom:5px;color:var(--tx2); }
      .composite-dimensions { display:flex;min-width:0; }
      .composite-dimensions input { width:25%;text-align:center; }
      .composite-dimensions select { width:62px; }
      .composite-weight input { border-radius:7px 0 0 7px; }
      .composite-weight select { width:64px;border-radius:0 7px 7px 0; }
      .composite-manage-select { display:flex;gap:6px;min-width:0; }
      .composite-manage-select select { min-width:0;flex:1; }
      .composite-manage-select button { white-space:nowrap; }
      .composite-extra-divider { border-top:1px solid var(--bd-glass);margin:18px 0; }
      .composite-bin-check { align-items:flex-start;flex-wrap:wrap; }
      .composite-bin-location { margin-top:12px; }
      .composite-bin-location input:disabled { opacity:.55; }
      .composite-tracking-options { display:grid;gap:10px;margin-bottom:18px; }
      .composite-tracking-options label { display:flex;align-items:center;gap:8px; }
      .composite-info { color:var(--tx2);font-size:12px; }
      .composite-form-actions { position:sticky;bottom:0;z-index:3;display:flex;gap:10px;padding:12px 18px;border-top:1px solid var(--bd-glass);background:var(--surface-glass-solid); }
      .composite-form-modal-backdrop { position:fixed;inset:0;z-index:1000;display:grid;place-items:center;padding:20px;background:rgba(15,23,42,.35);backdrop-filter:blur(4px); }
      .composite-form-modal { width:min(620px,100%);border:1px solid var(--bd-glass);border-radius:12px;background:var(--surface-glass-solid);box-shadow:var(--shadow-glass-lg); }
      .composite-form-modal header { display:flex;justify-content:space-between;padding:16px 20px;border-bottom:1px solid var(--bd-glass); }
      .composite-form-modal-body { padding:20px; }
      .composite-form-modal .composite-field { display:grid;gap:7px;margin-bottom:12px;color:var(--tx2);font-size:13px; }
      .composite-form-modal-body input { max-width:340px; }
      @media(max-width:900px) { .composite-info-columns { grid-template-columns:1fr; }.composite-additional-grid,.composite-inventory-grid { grid-template-columns:1fr; } }
      @media(max-width:600px) { .composite-form-page { margin:0 -8px; }.composite-form-header { padding:12px; }.composite-form-scroll { max-height:calc(100vh - 138px);padding:14px 12px; }.composite-form-row,.composite-info-column .composite-form-row,.composite-additional-grid .composite-form-row,.composite-inventory-grid .composite-form-row { grid-template-columns:1fr;gap:6px; }.composite-associated-section { margin:10px -12px 20px;padding:14px 12px; }.composite-manage-select { flex-wrap:wrap; }.composite-manage-select button { width:100%; } }
    </style>`;

  const form = root.querySelector('#composite-form');
  const tableBody = root.querySelector('#component-rows');
  form.addEventListener('paste', event => {
    const input = event.target.closest('[name="hsn_sac"]');
    if (!input) return;
    const pasted = (event.clipboardData || window.clipboardData).getData('text');
    const start = input.selectionStart == null ? input.value.length : input.selectionStart;
    const end = input.selectionEnd == null ? start : input.selectionEnd;
    if (!/^\d+$/.test(pasted) || (input.value.slice(0, start) + pasted + input.value.slice(end)).length > 8) {
      event.preventDefault();
      window.toast?.('HSN code must contain a maximum of 8 digits.', 'err');
    }
  });
  form.addEventListener('beforeinput', event => {
    const input = event.target.closest('[name="hsn_sac"]');
    if (!input || !event.data) return;
    const start = input.selectionStart == null ? input.value.length : input.selectionStart;
    const end = input.selectionEnd == null ? start : input.selectionEnd;
    if (!/^\d{0,8}$/.test(input.value.slice(0, start) + event.data + input.value.slice(end))) {
      event.preventDefault();
      window.toast?.('HSN code must contain a maximum of 8 digits.', 'err');
    }
  });
  form.addEventListener('input', () => { form.dataset.dirty = 'true'; });
  form.addEventListener('change', () => { form.dataset.dirty = 'true'; });
  function drawComponents() {
    tableBody.innerHTML = componentRows.length ? componentRows.map((entry, index) => {
      const selected = componentItems.find(row => String(row.id) === String(entry.item_id));
      return `<tr data-component-index="${index}"><td><select class="in component-picker" aria-label="Associated item">${choice(entry.item_id, entry.service_only)}</select>${selected ? `<div class="sub">${esc(selected.sku || '')}</div>` : ''}</td>
        <td class="num"><input class="in component-quantity" aria-label="Component quantity" type="number" min="0.001" step="0.001" value="${esc(entry.quantity)}"><button class="component-remove" type="button" data-form-action="remove-component" data-index="${index}" aria-label="Remove item">×</button></td>
        <td class="num">${inr(selected?.selling_price || 0)}</td><td class="num">${inr(selected?.purchase_price || 0)}</td></tr>`;
    }).join('') : '<tr><td colspan="4" class="sub">Add associated items to define this composite item.</td></tr>';
    const totals = compositeComponentTotals(componentRows, componentItems);
    root.querySelector('#component-selling-total').textContent = inr(totals.sellingTotal);
    root.querySelector('#component-cost-total').textContent = inr(totals.costTotal);
  }
  drawComponents();

  root.onclick = async event => {
    const button = event.target.closest('[data-form-action]');
    if (!button) return;
    const action = button.dataset.formAction;
    if (action === 'back') {
      if (form.dataset.dirty === 'true') {
        const discard = await confirmBox({ title:'Discard unsaved changes?', message:'Your composite item changes have not been saved.', okText:'Discard Changes', danger:true });
        if (!discard) return;
      }
      return compositeGoToList();
    }
    if (action === 'add-component' || action === 'add-service') {
      componentRows.push({ item_id: '', quantity: '1', service_only: action === 'add-service' });
      drawComponents();
      const selects = tableBody.querySelectorAll('.component-picker');
      selects[selects.length - 1]?.focus();
    } else if (action === 'remove-component') {
      componentRows.splice(Number(button.dataset.index), 1);
      drawComponents();
    } else if (action === 'copy-selling' || action === 'copy-cost') {
      const totals = compositeComponentTotals(componentRows, componentItems);
      form.elements[action === 'copy-selling' ? 'selling_price' : 'purchase_price'].value = totals[action === 'copy-selling' ? 'sellingTotal' : 'costTotal'].toFixed(2);
    } else if (action === 'new-manufacturer' || action === 'new-brand') {
      const kind = action === 'new-manufacturer' ? 'manufacturer' : 'brand';
      compositeOpenNameModal(root, kind, saved => {
        form.elements[`${kind}_id`].add(new Option(saved.name, saved.id, true, true));
      });
    }
  };
  root.onchange = event => {
    if (event.target.classList.contains('component-picker')) {
      const index = Number(event.target.closest('[data-component-index]').dataset.componentIndex);
      const selectedId = event.target.value;
      if (selectedId && componentRows.some((row, i) => i !== index && String(row.item_id) === String(selectedId))) {
        event.target.value = '';
        return toast('This item is already in the associated items list.', 'err');
      }
      componentRows[index].item_id = selectedId;
      drawComponents();
    } else if (event.target.id === 'ci-image-file' && event.target.files && event.target.files[0]) {
      const file = event.target.files[0];
      if (!file.type.startsWith('image/')) return toast('Choose an image file.', 'err');
      if (file.size > 1400000) return toast('Item images must be 1.4 MB or smaller.', 'err');
      const reader = new FileReader();
      reader.onload = () => {
        form.elements.image_data.value = String(reader.result || '');
        const preview = root.querySelector('.composite-image-picker img');
        if (preview) preview.src = form.elements.image_data.value;
        else root.querySelector('.composite-image-picker').insertAdjacentHTML('afterbegin', `<img src="${esc(form.elements.image_data.value)}" alt="Item image preview">`);
      };
      reader.onerror = () => toast('Could not read the selected image.', 'err');
      reader.readAsDataURL(file);
    } else if (event.target.name === 'gst_rate') {
      form.elements.inter_state_gst_rate.value = event.target.value;
    } else if (event.target.name === 'inter_state_gst_rate') {
      form.elements.gst_rate.value = event.target.value;
    } else if (event.target.name === 'tax_preference' && event.target.value !== 'taxable') {
      form.elements.gst_rate.value = '0';
      form.elements.inter_state_gst_rate.value = '0';
    } else if (event.target.name === 'track_bin_location') {
      form.elements.bin_location.disabled = !event.target.checked;
      if (!event.target.checked) form.elements.bin_location.value = '';
    } else if (event.target.name === 'composition_type' && form.elements.opening_stock) {
      form.elements.opening_stock.disabled = event.target.value === 'kit';
      if (form.elements.opening_stock.disabled) form.elements.opening_stock.value = '';
    }
  };
  root.oninput = event => {
    if (!event.target.classList.contains('component-quantity')) return;
    const index = Number(event.target.closest('[data-component-index]').dataset.componentIndex);
    componentRows[index].quantity = event.target.value;
    const totals = compositeComponentTotals(componentRows, componentItems);
    root.querySelector('#component-selling-total').textContent = inr(totals.sellingTotal);
    root.querySelector('#component-cost-total').textContent = inr(totals.costTotal);
  };
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const save = root.querySelector('#composite-save');
    if (save.disabled) return;
    const data = Object.fromEntries(new FormData(form).entries());
    data.returnable = form.elements.returnable.checked;
    data.active = item.active !== false;
    data.track_bin_location = form.elements.track_bin_location.checked;
    data.components = componentRows.map(row => ({ item_id: Number(row.item_id), quantity: row.quantity }));
    data.image_data = form.elements.image_data.value || '';
    data.composition_type = form.querySelector('[name="composition_type"]:checked').value;
    data.inventory_tracking = form.querySelector('[name="inventory_tracking"]:checked').value;
    data.track_inventory = data.composition_type === 'assembly';
    data.preferred_vendor_id = data.preferred_vendor_id || null;
    data.warehouse_id = data.warehouse_id || null;
    if (id) delete data.opening_stock;
    if (!data.components.length || data.components.some(row => !Number.isInteger(row.item_id) || row.item_id <= 0)) {
      toast('Select an item in each associated-item row.', 'err');
      return;
    }
    save.disabled = true;
    save.textContent = 'Saving…';
    try {
      await api(id ? `composite-items/${id}/` : 'composite-items/', { method: id ? 'PUT' : 'POST', body: data });
      toast(id ? 'Composite item updated.' : 'Composite item created.', 'ok');
      compositeGoToList();
    } catch (error) {
      toast(error.message || 'Could not save composite item.', 'err');
      save.disabled = false;
      save.textContent = 'Save';
    }
  });
}

function compositeOpenNameModal(root, kind, onSaved) {
  const isManufacturer = kind === 'manufacturer';
  const title = isManufacturer ? 'Manage Manufacturers' : 'Manage Brands';
  const singular = isManufacturer ? 'Manufacturer' : 'Brand';
  const endpoint = isManufacturer ? 'manufacturers/' : 'brands/';
  root.querySelector('.composite-form-modal-backdrop')?.remove();
  root.insertAdjacentHTML('beforeend', `<div class="composite-form-modal-backdrop"><section class="composite-form-modal" role="dialog" aria-modal="true" aria-label="${title}">
    <header><strong>${title}</strong><button class="composite-close" type="button" data-modal-action="close" aria-label="Close">×</button></header>
    <div class="composite-form-modal-body"><label class="composite-field"><span>${singular} Name*</span><input class="in" name="new-name" maxlength="120" required></label>
      <div class="composite-component-toolbar"><button class="btn primary" type="button" data-modal-action="save">Save and Select</button><button class="btn" type="button" data-modal-action="close">Cancel</button></div>
      <div class="sub" data-modal-error role="alert"></div></div></section></div>`);
  const overlay = root.querySelector('.composite-form-modal-backdrop');
  const input = overlay.querySelector('[name="new-name"]');
  input.focus();
  overlay.addEventListener('click', async event => {
    const button = event.target.closest('[data-modal-action]');
    if (!button) return;
    if (button.dataset.modalAction === 'close') {
      overlay.remove();
      return;
    }
    const name = input.value.trim();
    const error = overlay.querySelector('[data-modal-error]');
    if (!name) {
      error.textContent = `${singular} name is required.`;
      input.focus();
      return;
    }
    button.disabled = true;
    try {
      const saved = await api(endpoint, { method: 'POST', body: { name } });
      onSaved(saved);
      overlay.remove();
      toast(`${singular} saved and selected.`, 'ok');
    } catch (exception) {
      error.textContent = exception.message || `Could not save ${singular.toLowerCase()}.`;
      button.disabled = false;
    }
  });
}

async function compositeItemDetailLegacy(id) {
  const root = document.querySelector('#pg');
  if (!root) return;
  try {
    const item = await api(`composite-items/${id}/`);
    const [warehouses, assemblyResponse] = await Promise.all([
      api('lookup/warehouses/').catch(() => []),
      api(`assemblies/?q=${encodeURIComponent(item.name || '')}&page_size=100`).catch(() => ({ results: [] })),
    ]);
    const assemblies = (assemblyResponse.results || assemblyResponse).filter(record => String(record.composite_item_id) === String(id));
    root.innerHTML = `
      <section class="composite-detail">
        <header class="composite-head"><div><button class="btn" type="button" data-detail-action="back">← Composite Items</button><h1>${esc(item.name)}</h1><div class="sub">${esc(item.sku || '')} · ${esc(item.composition_label || item.composition_type)}</div></div>
          <div class="composite-head-actions"><button class="btn" type="button" data-detail-action="edit">Edit</button>${item.composition_type === 'assembly' ? '<button class="btn primary" type="button" data-detail-action="assemble">Create Assemblies</button>' : ''}</div>
        </header>
        <div class="composite-detail-tabs"><button type="button" class="active" data-tab="overview">Overview</button><button type="button" data-tab="components">Associated Items</button><button type="button" data-tab="inventory">Inventory</button>${item.composition_type === 'assembly' ? '<button type="button" data-tab="assemblies">Assemblies</button>' : ''}</div>
        <div id="composite-detail-content"></div>
        ${item.composition_type === 'assembly' ? `<section class="composite-section composite-assembly-panel"><h2>Create Assembly</h2><div class="composite-fields">
          ${compositeFormInput('Quantity to assemble', 'assembly_quantity', '', 'number', 'min="0.001" step="0.001" required')}
          <label class="composite-field"><span>Warehouse</span><select class="in" name="assembly_warehouse"><option value="">Default</option>${warehouses.map(w => `<option value="${w.id}">${esc(w.name)}${w.code ? ` (${esc(w.code)})` : ''}</option>`).join('')}</select></label>
          ${compositeFormInput('Notes', 'assembly_notes')}
        </div><button type="button" class="btn primary" data-detail-action="post-assembly">Post Assembly</button><p class="sub">Assemblies consume available component stock. Kit definitions do not create stock.</p></section>` : ''}
      </section>
      <style>
        .composite-detail h1 { margin:10px 0 3px;font-size:22px; }
          .composite-detail .composite-head { display:flex;align-items:center;justify-content:space-between;gap:12px; }
        .composite-detail-tabs { display:flex;gap:4px;margin:16px 0 12px;border-bottom:1px solid var(--bd-glass); }
        .composite-detail-tabs button { padding:9px 12px;border:0;border-bottom:2px solid transparent;background:transparent;color:var(--tx2);cursor:pointer; }
        .composite-detail-tabs button.active { border-color:var(--accent);color:var(--accent); }
        .composite-overview { display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px; }
        .composite-overview > div { padding:14px;border:1px solid var(--bd-glass);border-radius:9px;background:var(--surface-glass); }
        .composite-assembly-panel { margin-top:14px; }
        .composite-assembly-panel > button { margin-top:12px; }
        @media(max-width:700px) { .composite-overview { grid-template-columns:1fr; } }
      </style>`;
    const content = root.querySelector('#composite-detail-content');
    function renderTab(tab) {
      root.querySelectorAll('[data-tab]').forEach(button => button.classList.toggle('active', button.dataset.tab === tab));
      if (tab === 'components') {
        content.innerHTML = `<section class="composite-section"><h2>Associated Items</h2><div class="composite-table-wrap"><table class="composite-table"><thead><tr><th>Item</th><th>SKU</th><th>Quantity per unit</th><th>Unit</th><th>Stock</th></tr></thead><tbody>${(item.components || []).map(row => `<tr><td>${esc(row.name)}</td><td>${esc(row.sku || '—')}</td><td>${qty(row.quantity)}</td><td>${esc(row.unit || '')}</td><td>${row.track_inventory ? qty(row.stock) : '—'}</td></tr>`).join('')}</tbody></table></div></section>`;
      } else if (tab === 'inventory') {
        content.innerHTML = `<section class="composite-overview"><div><span class="sub">Stock on Hand</span><h2>${qty(item.stock)} ${esc(item.unit || '')}</h2></div><div><span class="sub">Warehouse</span><h2>${esc(item.warehouse_name || item.warehouse_code || 'Default')}</h2></div><div><span class="sub">Valuation</span><h2>${esc(item.valuation_method || 'Weighted Average Cost')}</h2></div></section><p class="sub">Warehouse-level physical/accounting stock reconciliation depends on the existing stock movement ledger.</p>`;
      } else if (tab === 'assemblies') {
        content.innerHTML = `<section class="composite-section"><h2>Assembly History</h2><div class="composite-table-wrap"><table class="composite-table"><thead><tr><th>Date</th><th>Assembly #</th><th>Warehouse</th><th class="num">Quantity</th><th class="num">Cost</th><th>Status</th><th></th></tr></thead><tbody>${assemblies.length ? assemblies.map(record => `<tr><td>${fd(record.date)}</td><td>${esc(record.number)}</td><td>${esc(record.warehouse_name || 'Default')}</td><td class="num">${qty(record.quantity)}</td><td class="num">${inr(record.total_cost)}</td><td>${badge(record.status)}</td><td>${record.status === 'completed' ? `<button class="btn btn-sm" type="button" data-reverse-assembly="${record.id}">Reverse</button>` : ''}</td></tr>`).join('') : '<tr><td colspan="7" class="sub">No assemblies have been posted.</td></tr>'}</tbody></table></div></section>`;
      } else {
        content.innerHTML = `<section class="composite-overview"><div><span class="sub">Selling Price</span><h2>${inr(item.selling_price)}</h2></div><div><span class="sub">Cost Price</span><h2>${inr(item.purchase_price)}</h2></div><div><span class="sub">Available Stock</span><h2>${qty(item.stock)} ${esc(item.unit || '')}</h2></div><div><span class="sub">Tax</span><h2>${esc(item.tax_preference || 'Taxable')} · ${num(item.gst_rate)}%</h2></div><div><span class="sub">Manufacturer / Brand</span><h2>${esc(item.manufacturer_name || '—')} / ${esc(item.brand_name || '—')}</h2></div><div><span class="sub">Status</span><h2>${esc(item.status || (item.active ? 'Active' : 'Inactive'))}</h2></div></section>`;
      }
    }
    renderTab('overview');
    root.querySelectorAll('[data-tab]').forEach(button => button.addEventListener('click', () => renderTab(button.dataset.tab)));
    root.onclick = async event => {
      const reverseButton = event.target.closest('[data-reverse-assembly]');
      if (reverseButton) {
        const confirmed = await confirmBox({
          title: 'Reverse this assembly?',
          message: 'This will restore the component stock and reverse the assembly journal, if present.',
          okText: 'Reverse Assembly',
          danger: true,
        });
        if (!confirmed) return;
        try {
          await api(`assemblies/${reverseButton.dataset.reverseAssembly}/reverse/`, {
            method: 'POST',
            body: { reason: 'User-requested assembly reversal' },
          });
          toast('Assembly reversed and stock restored.', 'ok');
          await compositeItemDetail(id);
        } catch (error) {
          toast(error.message || 'Could not reverse assembly.', 'err');
        }
        return;
      }
      const button = event.target.closest('[data-detail-action]');
      if (!button) return;
      if (button.dataset.detailAction === 'back') return compositeGoToList();
      if (button.dataset.detailAction === 'edit') return compositeItemForm(id);
      if (button.dataset.detailAction === 'assemble') return root.querySelector('.composite-assembly-panel')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (button.dataset.detailAction === 'post-assembly') {
        if (button.disabled) return;
        const panel = root.querySelector('.composite-assembly-panel');
        const quantity = panel.querySelector('[name="assembly_quantity"]').value;
        const idempotencyKey = `asm-${id}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
        button.disabled = true;
        button.textContent = 'Posting…';
        try {
          const result = await api(`composite-items/${id}/assemble/`, { method: 'POST', body: {
            quantity, warehouse_id: panel.querySelector('[name="assembly_warehouse"]').value || null,
            notes: panel.querySelector('[name="assembly_notes"]').value, idempotency_key: idempotencyKey,
          } });
          toast(`Assembly ${result.assembly.number} posted.`, 'ok');
          await compositeItemDetail(id);
        } catch (error) {
          toast(error.message || 'Could not post assembly.', 'err');
          button.disabled = false;
          button.textContent = 'Post Assembly';
        }
      }
    };
  } catch (error) {
    toast(error.message || 'Could not load composite item.', 'err');
    compositeItemsPage();
  }
}

function compositeWarehouseStockRows(item, movements, warehouses) {
  const balances = new Map();
  const names = new Map(warehouses.map(warehouse => [String(warehouse.code || warehouse.id), warehouse.name]));
  const addBalance = (key, name, amount) => {
    if (!key) key = 'unassigned';
    const row = balances.get(key) || { key, name: name || names.get(key) || 'Unassigned location', stock: 0 };
    row.stock += amount;
    balances.set(key, row);
  };
  movements.forEach(movement => {
    const amount = Math.abs(compositeNumber(movement.change));
    const source = String(movement.warehouse_code || movement.warehouse_id || '');
    const destination = String(movement.to_warehouse_code || movement.to_warehouse_id || '');
    if (movement.kind === 'transfer') {
      addBalance(source, movement.warehouse_name || names.get(source), -amount);
      addBalance(destination, movement.to_warehouse_name || names.get(destination), amount);
    } else {
      addBalance(source, movement.warehouse_name || names.get(source), compositeNumber(movement.change));
    }
  });
  if (!movements.length && compositeNumber(item.stock) !== 0) {
    const key = String(item.warehouse_code || item.warehouse_id || 'unassigned');
    addBalance(key, item.warehouse_name, compositeNumber(item.stock));
  }
  return Array.from(balances.values()).sort((a, b) => a.name.localeCompare(b.name));
}

async function compositeItemDetail(id) {
  const root = document.querySelector('#pg');
  if (!root) return;
  try {
    const item = await api(`composite-items/${id}/`);
    const [warehouseResponse, assemblyResponse, movementResponse] = await Promise.all([
      api('lookup/warehouses/').catch(() => []),
      api(`assemblies/?q=${encodeURIComponent(item.name || '')}&page_size=100`).catch(() => ({ results: [] })),
      api(`stock-movements/?item=${encodeURIComponent(id)}&export=json`).catch(() => []),
    ]);
    let auditResponse;
    let auditError = null;
    try {
      auditResponse = await api(`audit-logs/?entity_type=CompositeItem&q=${encodeURIComponent(id)}&page_size=100`);
    } catch (error) {
      auditError = error;
      auditResponse = { results: [] };
    }
    const warehouses = warehouseResponse.results || warehouseResponse || [];
    const assemblies = (assemblyResponse.results || assemblyResponse).filter(record => String(record.composite_item_id) === String(id));
    const movements = Array.isArray(movementResponse) ? movementResponse : (movementResponse.results || []);
    const auditEvents = (auditResponse.results || auditResponse).filter(
      event => event.entity_type === 'CompositeItem' && String(event.entity_id) === String(id),
    );
    const locations = compositeWarehouseStockRows(item, movements, warehouses);
    root.innerHTML = `
      <section class="composite-detail">
        <header class="composite-detail-header">
          <div><button class="composite-back-link" type="button" data-detail-action="back">‹ Composite Items</button><h1>${esc(item.name)}</h1><div class="sub">${esc(item.sku || 'No SKU')} · ${esc(item.composition_label || item.composition_type)}</div></div>
          <div class="composite-detail-actions"><button class="btn" type="button" data-detail-action="edit">Edit</button>${item.composition_type === 'assembly' ? '<button class="btn primary" type="button" data-detail-action="assemble">Create Assemblies</button>' : ''}<details class="composite-more"><summary class="btn">More</summary><div class="composite-menu"><button type="button" data-detail-action="refresh">Refresh</button></div></details><button class="composite-close" type="button" aria-label="Close" data-detail-action="back">×</button></div>
        </header>
        <nav class="composite-detail-tabs" aria-label="Composite item details">
          <button type="button" class="active" data-tab="overview">Overview</button>
          <button type="button" data-tab="locations">Locations</button>
          <button type="button" data-tab="transactions">Transactions</button>
          <button type="button" data-tab="history">History</button>
          ${item.inventory_tracking && item.inventory_tracking !== 'none' ? '<button type="button" data-tab="serials">Serial Numbers</button>' : ''}
          ${item.composition_type === 'assembly' ? '<button type="button" data-tab="assemblies">Assemblies</button>' : ''}
        </nav>
        <div id="composite-detail-content"></div>
        ${item.composition_type === 'assembly' ? `<section class="composite-assembly-panel"><h2>New Assembly</h2><div class="composite-assembly-fields">
          <label>Assembly #<input class="in" name="assembly-number" value="Auto-generated" readonly></label>
          <label>Assembled Date<input class="in" name="assembly-date" type="date" value="${iso(new Date())}"></label>
          <label>Quantity to Assemble<input class="in" name="assembly_quantity" type="number" min="0.001" step="0.001" value="1"></label>
          <label>Location<select class="in" name="assembly_warehouse"><option value="">Default</option>${warehouses.map(w => `<option value="${w.id}">${esc(w.name)}${w.code ? ` (${esc(w.code)})` : ''}</option>`).join('')}</select></label>
          <label class="composite-assembly-description">Description<textarea class="in" name="assembly_notes"></textarea></label>
        </div><button type="button" class="btn primary" data-detail-action="post-assembly">Assemble</button><p class="sub">Assemblies consume available component stock. Kit definitions do not create stock.</p></section>` : ''}
      </section>
      <style>
        .composite-detail { color:var(--tx); }
        .composite-detail-header { display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 4px 18px;border-bottom:1px solid var(--bd-glass); }
        .composite-detail-header h1 { margin:6px 0 3px;font-size:23px; }
        .composite-back-link { padding:0;border:0;background:transparent;color:var(--accent);font:inherit;cursor:pointer; }
        .composite-detail-actions { display:flex;align-items:center;gap:8px; }
        .composite-detail-actions .composite-more { position:relative; }
        .composite-detail-tabs { display:flex;gap:4px;overflow-x:auto;border-bottom:1px solid var(--bd-glass);margin:0 0 18px; }
        .composite-detail-tabs button { flex:0 0 auto;padding:12px;border:0;border-bottom:2px solid transparent;background:transparent;color:var(--tx2);font:inherit;cursor:pointer; }
        .composite-detail-tabs button.active { border-color:var(--accent);color:var(--accent); }
        .composite-detail-grid { display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px; }
        .composite-detail-section { min-width:0;padding:16px;border:1px solid var(--bd-glass);border-radius:10px;background:var(--surface-glass); }
        .composite-detail-section h2,.composite-assembly-panel h2 { margin:0 0 14px;font-size:16px; }
        .composite-detail-kv { display:grid;grid-template-columns:minmax(120px,190px) 1fr;gap:10px 14px;margin:0;font-size:13px; }
        .composite-detail-kv dt { color:var(--tx2); }
        .composite-detail-kv dd { margin:0;overflow-wrap:anywhere; }
        .composite-detail .composite-overview { display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:16px; }
        .composite-detail .composite-overview > div { padding:13px;border:1px solid var(--bd-glass);border-radius:9px;background:var(--surface-glass); }
        .composite-detail .composite-overview h2 { margin:5px 0 0;font-size:17px; }
        .composite-stock-toggle { display:flex;justify-content:flex-end;gap:0;margin:6px 0 18px; }
        .composite-stock-toggle button { padding:8px 13px;border:1px solid var(--accent);background:transparent;color:var(--accent);cursor:pointer; }
        .composite-stock-toggle button:first-child { border-radius:6px 0 0 6px; }
        .composite-stock-toggle button:last-child { border-radius:0 6px 6px 0; }
        .composite-stock-toggle button.active { background:var(--accent);color:#fff; }
        .composite-detail-filters { display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px; }
        .composite-detail-filters select { min-width:170px; }
        .composite-assembly-panel { margin-top:20px;padding:16px;border:1px solid var(--bd-glass);border-radius:10px;background:var(--surface-glass); }
        .composite-assembly-fields { display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 20px;max-width:900px;margin-bottom:14px; }
        .composite-assembly-fields label { display:grid;gap:5px;color:var(--tx2);font-size:13px; }
        .composite-assembly-description { grid-column:1/-1; }
        .composite-assembly-description textarea { min-height:70px; }
        .composite-detail .composite-table { min-width:660px; }
        @media(max-width:800px) { .composite-detail .composite-overview { grid-template-columns:repeat(2,minmax(0,1fr)); }.composite-detail-grid { grid-template-columns:1fr; } }
        @media(max-width:600px) { .composite-detail-header { align-items:flex-start;flex-direction:column; }.composite-detail-actions { width:100%;flex-wrap:wrap; }.composite-detail .composite-overview { grid-template-columns:1fr 1fr; }.composite-assembly-fields { grid-template-columns:1fr; }.composite-assembly-description { grid-column:auto; }.composite-detail-kv { grid-template-columns:1fr;gap:4px; }.composite-detail-kv dd { margin-bottom:9px; } }
      </style>`;
    const content = root.querySelector('#composite-detail-content');
    let activeTab = 'overview';
    let stockMode = 'physical';
    let transactionFilter = 'all';
    let statusFilter = 'all';
    function renderTab(tab) {
      activeTab = tab;
      root.querySelectorAll('[data-tab]').forEach(button => button.classList.toggle('active', button.dataset.tab === tab));
      if (tab === 'overview') {
        content.innerHTML = `<div class="composite-overview">
          <div><span class="sub">Selling Price</span><h2>${inr(item.selling_price)}</h2></div>
          <div><span class="sub">Cost Price</span><h2>${inr(item.purchase_price)}</h2></div>
          <div><span class="sub">Stock on Hand</span><h2>${qty(item.stock)} ${esc(item.unit || '')}</h2></div>
          <div><span class="sub">Tax</span><h2>${esc(item.tax_preference || 'Taxable')} · ${num(item.gst_rate)}%</h2></div>
        </div><div class="composite-detail-grid">
          <section class="composite-detail-section"><h2>Primary Details</h2><dl class="composite-detail-kv"><dt>Item Name</dt><dd>${esc(item.name)}</dd><dt>SKU</dt><dd>${esc(item.sku || '—')}</dd><dt>Composition Type</dt><dd>${esc(item.composition_label || item.composition_type)}</dd><dt>Unit</dt><dd>${esc(item.unit || '—')}</dd><dt>HSN Code</dt><dd>${esc(item.hsn_sac || '—')}</dd><dt>Status</dt><dd>${esc(item.status || (item.active ? 'Active' : 'Inactive'))}</dd><dt>Returnable</dt><dd>${item.returnable ? 'Yes' : 'No'}</dd></dl></section>
          <section class="composite-detail-section"><h2>Sales Information</h2><dl class="composite-detail-kv"><dt>Selling Price</dt><dd>${inr(item.selling_price)}</dd><dt>Sales Account</dt><dd>${esc(item.sales_account || '—')}</dd><dt>Description</dt><dd>${esc(item.description || '—')}</dd><dt>Tax Preference</dt><dd>${esc(item.tax_preference || 'Taxable')}</dd></dl></section>
          <section class="composite-detail-section"><h2>Purchase Information</h2><dl class="composite-detail-kv"><dt>Cost Price</dt><dd>${inr(item.purchase_price)}</dd><dt>Purchase Account</dt><dd>${esc(item.purchase_account || '—')}</dd><dt>Preferred Vendor</dt><dd>${esc(item.preferred_vendor_name || '—')}</dd><dt>Description</dt><dd>${esc(item.purchase_description || '—')}</dd></dl></section>
          <section class="composite-detail-section"><h2>Additional Information</h2><dl class="composite-detail-kv"><dt>Manufacturer</dt><dd>${esc(item.manufacturer_name || '—')}</dd><dt>Brand</dt><dd>${esc(item.brand_name || '—')}</dd><dt>UPC / EAN</dt><dd>${esc(item.upc || '—')} / ${esc(item.ean || '—')}</dd><dt>MPN / ISBN</dt><dd>${esc(item.mpn || '—')} / ${esc(item.isbn || '—')}</dd><dt>Bin Location</dt><dd>${esc(item.bin_location || '—')}</dd></dl></section>
          <section class="composite-detail-section"><h2>Associated Items</h2><div class="composite-table-wrap"><table class="composite-table"><thead><tr><th>Item Details</th><th>SKU</th><th class="num">Quantity</th><th class="num">Selling Price</th><th class="num">Cost Price</th></tr></thead><tbody>${(item.components || []).map(row => `<tr><td>${esc(row.name)}</td><td>${esc(row.sku || '—')}</td><td class="num">${qty(row.quantity)} ${esc(row.unit || '')}</td><td class="num">${inr(row.selling_price)}</td><td class="num">${inr(row.cost_price)}</td></tr>`).join('')}</tbody></table></div></section>
          <section class="composite-detail-section"><h2>Inventory Information</h2><dl class="composite-detail-kv"><dt>Inventory Account</dt><dd>${esc(item.inventory_account || '—')}</dd><dt>Valuation Method</dt><dd>${esc(item.valuation_method || 'Weighted Average Cost')}</dd><dt>Reorder Point</dt><dd>${qty(item.reorder_level)} ${esc(item.unit || '')}</dd><dt>Warehouse</dt><dd>${esc(item.warehouse_name || item.warehouse_code || 'Default')}</dd></dl></section>
        </div>`;
      } else if (tab === 'locations') {
        if (item.composition_type === 'kit') {
          content.innerHTML = `<section class="composite-detail-section"><h2>Stock Locations</h2><p class="sub">Kit items do not hold independent inventory. Availability is calculated from the stock of associated components.</p><div class="composite-overview"><div><span class="sub">Available Kits</span><h2>${qty(item.stock)} ${esc(item.unit || '')}</h2></div></div><div class="composite-table-wrap"><table class="composite-table"><thead><tr><th>Component</th><th>Warehouse</th><th class="num">Stock</th><th class="num">Required per Kit</th></tr></thead><tbody>${(item.components || []).map(row => `<tr><td>${esc(row.name)}</td><td>${esc(row.warehouse_name || row.warehouse_code || 'Default')}</td><td class="num">${qty(row.stock)} ${esc(row.unit || '')}</td><td class="num">${qty(row.quantity)} ${esc(row.unit || '')}</td></tr>`).join('')}</tbody></table></div></section>`;
          return;
        }
        content.innerHTML = `<div class="composite-stock-toggle"><button type="button" class="${stockMode === 'accounting' ? 'active' : ''}" data-stock-mode="accounting">Accounting Stock</button><button type="button" class="${stockMode === 'physical' ? 'active' : ''}" data-stock-mode="physical">Physical Stock</button></div>
          <h2>Stock Locations</h2><p class="sub">This organization maintains a single stock ledger; accounting and physical quantities are not separately tracked. Committed stock is unavailable in the current inventory ledger.</p>
          <div class="composite-table-wrap"><table class="composite-table"><thead><tr><th>Location Name</th><th colspan="3">${stockMode === 'accounting' ? 'ACCOUNTING STOCK' : 'PHYSICAL STOCK'}</th></tr><tr><th></th><th class="num">Stock on Hand</th><th class="num">Committed Stock</th><th class="num">Available for Sale</th></tr></thead><tbody>${(locations.length ? locations : [{name:'No location movements',stock:compositeNumber(item.stock)}]).map(row => `<tr><td>${esc(row.name)}</td><td class="num">${qty(row.stock)}</td><td class="num">—</td><td class="num">—</td></tr>`).join('')}</tbody></table></div>`;
      } else if (tab === 'transactions') {
        const kinds = Array.from(new Set(movements.map(row => row.kind)));
        const filtered = movements.filter(row => (transactionFilter === 'all' || row.kind === transactionFilter) &&
          (statusFilter === 'all' || (statusFilter === 'reversed' ? String(row.kind).endsWith('_void') : !String(row.kind).endsWith('_void'))));
        content.innerHTML = `<div class="composite-detail-filters">        <label>Filter By: <select class="in" data-transaction-filter><option value="all">All Transactions</option>${kinds.map(kind => `<option value="${esc(kind)}" ${transactionFilter === kind ? 'selected' : ''}>${esc(kind.replace(/_/g,' ').replace(/\\b\\w/g, char => char.toUpperCase()))}</option>`).join('')}</select></label><label>Status: <select class="in" data-status-filter><option value="all">All</option><option value="posted" ${statusFilter === 'posted' ? 'selected' : ''}>Posted</option><option value="reversed" ${statusFilter === 'reversed' ? 'selected' : ''}>Reversed</option></select></label><a class="btn btn-sm" href="/api/stock-movements/?item=${encodeURIComponent(id)}&export=csv">Export CSV</a></div>
          <div class="composite-table-wrap"><table class="composite-table"><thead><tr><th>Date</th><th>Transaction Type</th><th>Reference</th><th>Location</th><th class="num">Quantity Change</th><th class="num">Balance After</th></tr></thead><tbody>${filtered.length ? filtered.map(row => `<tr><td>${fd(row.date)}</td><td>${esc(row.kind_label || row.kind)}</td><td>${esc(row.reference || '—')}</td><td>${esc(row.warehouse_name || row.warehouse_code || 'Default')}</td><td class="num">${qty(row.change)} ${esc(item.unit || '')}</td><td class="num">${qty(row.balance_after)} ${esc(item.unit || '')}</td></tr>`).join('') : '<tr><td colspan="6" class="sub">No matching stock transactions.</td></tr>'}</tbody></table></div>`;
      } else if (tab === 'history') {
        content.innerHTML = auditError
          ? `<p class="sub">Could not load item history: ${esc(auditError.message || 'Audit log request failed.')}</p>`
          : `<div class="composite-table-wrap"><table class="composite-table"><thead><tr><th>Date</th><th>User</th><th>Action</th><th>Details</th><th>Status</th></tr></thead><tbody>${auditEvents.length ? auditEvents.map(event => `<tr><td>${esc(compositeDateTime(event.timestamp))}</td><td>${esc(event.username || 'System')}</td><td>${esc(event.action)}</td><td>${esc(event.summary || '')}</td><td>${esc(event.status || 'success')}</td></tr>`).join('') : '<tr><td colspan="5" class="sub">No history has been recorded for this item.</td></tr>'}</tbody></table></div>`;
      } else if (tab === 'assemblies') {
        content.innerHTML = `<section class="composite-detail-section"><h2>Assembly History</h2><div class="composite-table-wrap"><table class="composite-table"><thead><tr><th>Date</th><th>Assembly #</th><th>Warehouse</th><th class="num">Quantity</th><th class="num">Cost</th><th>Status</th><th></th></tr></thead><tbody>${assemblies.length ? assemblies.map(record => `<tr><td>${fd(record.date)}</td><td>${esc(record.number)}</td><td>${esc(record.warehouse_name || 'Default')}</td><td class="num">${qty(record.quantity)}</td><td class="num">${inr(record.total_cost)}</td><td>${badge(record.status)}</td><td>${record.status === 'completed' ? `<button class="btn btn-sm" type="button" data-reverse-assembly="${record.id}">Reverse</button>` : ''}</td></tr>`).join('') : '<tr><td colspan="7" class="sub">No assemblies have been posted.</td></tr>'}</tbody></table></div></section>`;
      } else if (tab === 'serials') {
        content.innerHTML = '<section class="composite-detail-section"><h2>Serial Numbers</h2><p class="sub">Serial-number tracking is not available in the current inventory engine.</p></section>';
      }
    }
    renderTab(activeTab);
    root.onclick = async event => {
      const stockButton = event.target.closest('[data-stock-mode]');
      if (stockButton) {
        stockMode = stockButton.dataset.stockMode;
        return renderTab('locations');
      }
      const transactionSelect = event.target.closest('[data-transaction-filter]');
      if (transactionSelect) return;
      const reverseButton = event.target.closest('[data-reverse-assembly]');
      if (reverseButton) {
        const confirmed = await confirmBox({ title:'Reverse this assembly?', message:'This will restore the component stock and reverse the assembly journal, if present.', okText:'Reverse Assembly', danger:true });
        if (!confirmed) return;
        try {
          await api(`assemblies/${reverseButton.dataset.reverseAssembly}/reverse/`, { method:'POST', body:{ reason:'User-requested assembly reversal' } });
          toast('Assembly reversed and stock restored.', 'ok');
          await compositeItemDetail(id);
        } catch (error) { toast(error.message || 'Could not reverse assembly.', 'err'); }
        return;
      }
      const button = event.target.closest('[data-detail-action]');
      if (button) {
        const action = button.dataset.detailAction;
        if (action === 'back') return compositeGoToList();
        if (action === 'edit') return compositeItemForm(id);
        if (action === 'refresh') return compositeItemDetail(id);
        if (action === 'assemble') return root.querySelector('.composite-assembly-panel')?.scrollIntoView({ behavior:'smooth', block:'center' });
        if (action === 'post-assembly') {
          if (button.disabled) return;
          const panel = root.querySelector('.composite-assembly-panel');
          const quantity = panel.querySelector('[name="assembly_quantity"]').value;
          const idempotencyKey = `asm-${id}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
          button.disabled = true;
          button.textContent = 'Posting…';
          try {
            const result = await api(`composite-items/${id}/assemble/`, { method:'POST', body:{
              quantity, date:panel.querySelector('[name="assembly-date"]').value,
              warehouse_id:panel.querySelector('[name="assembly_warehouse"]').value || null,
              notes:panel.querySelector('[name="assembly_notes"]').value, idempotency_key:idempotencyKey,
            } });
            toast(`Assembly ${result.assembly.number} posted.`, 'ok');
            await compositeItemDetail(id);
          } catch (error) {
            toast(error.message || 'Could not post assembly.', 'err');
            button.disabled = false;
            button.textContent = 'Assemble';
          }
        }
      }
      if (event.target.matches('[data-tab]')) renderTab(event.target.dataset.tab);
    };
    root.onchange = event => {
      if (event.target.matches('[data-transaction-filter]')) transactionFilter = event.target.value;
      if (event.target.matches('[data-status-filter]')) statusFilter = event.target.value;
      if (event.target.matches('[data-transaction-filter],[data-status-filter]')) renderTab(activeTab);
    };
  } catch (error) {
    toast(error.message || 'Could not load composite item.', 'err');
    compositeItemsPage();
  }
}

window.compositeItemsPage = compositeItemsPage;
window.compositeItemForm = compositeItemForm;
