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
  showPricing: localStorage.getItem('composite_items_show_pricing') !== 'false',
};

function compositeNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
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
    <section class="composite-page">
      <header class="composite-head">
        <div><div class="sub">Items</div><h1>Composite Items</h1></div>
        <div class="composite-head-actions">
          <details class="composite-more">
            <summary class="btn">More</summary>
            <div class="composite-menu">
              <button type="button" data-composite-action="sort">Sort By</button>
              <button type="button" data-composite-action="import">Import</button>
              <a href="/api/composite-items/?export=csv" download="composite-items.csv">Export</a>
              <button type="button" data-composite-action="preferences">Preferences</button>
              <button type="button" data-composite-action="refresh">Refresh List</button>
            </div>
          </details>
          <button type="button" class="btn primary" data-composite-action="new">New</button>
        </div>
      </header>
      <nav class="composite-views" aria-label="Composite item views">
        ${COMPOSITE_VIEWS.map(([key, label]) => `<button type="button" class="composite-view" data-view="${key}">${label}</button>`).join('')}
        ${customViews.map((view, index) => `<button type="button" class="composite-view" data-view="${esc(view.filter)}" title="Saved custom view">${esc(view.name)}</button>`).join('')}
        <button type="button" class="composite-view composite-new-view" data-composite-action="new-view">+ New View</button>
      </nav>
      <div class="composite-toolbar">
        <label class="composite-search"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input id="composite-search" type="search" placeholder="Search composite items" aria-label="Search composite items"></label>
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
      .composite-head { margin:0 0 16px; }
      .composite-head h1 { margin:3px 0 0;font-size:22px; }
      .composite-head-actions { justify-content:flex-end; }
      .composite-more { position:relative; }
      .composite-more summary { cursor:pointer;list-style:none; }
      .composite-menu { position:absolute;right:0;top:calc(100% + 5px);z-index:10;min-width:170px;padding:5px;border:1px solid var(--bd-glass);border-radius:9px;background:var(--surface-glass-solid);box-shadow:var(--shadow-glass-lg); }
      .composite-menu button,.composite-menu a { display:block;width:100%;padding:8px 10px;border:0;border-radius:6px;background:transparent;color:var(--tx);text-align:left;text-decoration:none;font:inherit;font-size:12px;cursor:pointer; }
      .composite-menu button:hover,.composite-menu a:hover { background:var(--surface-glass-subtle); }
      .composite-views { display:flex;gap:5px;overflow-x:auto;border-bottom:1px solid var(--bd-glass);margin-bottom:14px; }
      .composite-view { flex:0 0 auto;padding:9px 11px;border:0;border-bottom:2px solid transparent;background:transparent;color:var(--tx2);font:inherit;font-size:12px;cursor:pointer; }
      .composite-view.active { border-color:var(--accent);color:var(--accent);font-weight:650; }
      .composite-new-view { color:var(--accent); }
      .composite-toolbar { margin:10px 0 12px; }
      .composite-search { display:flex;align-items:center;gap:8px;width:min(380px,100%);padding:0 11px;border:1px solid var(--bd-glass);border-radius:7px;background:var(--surface-glass-subtle);color:var(--tx2); }
      .composite-search input { width:100%;height:36px;border:0;outline:0;background:transparent;color:var(--tx);font:inherit; }
      .composite-sort-label { display:flex;align-items:center;gap:8px;color:var(--tx2);font-size:12px; }
      .composite-sort-label select { min-width:155px; }
      .composite-table-wrap { overflow:auto;border:1px solid var(--bd-glass);border-radius:10px;background:var(--surface-glass); }
      .composite-table { width:100%;min-width:780px;border-collapse:collapse; }
      .composite-table th,.composite-table td { padding:11px 12px;border-bottom:1px solid var(--bd-glass-subtle);text-align:left;font-size:12px; }
      .composite-table th { color:var(--tx2);font-weight:650;white-space:nowrap; }
      .composite-table .num { text-align:right; }
      .composite-name { padding:0;border:0;background:transparent;color:var(--accent);font:inherit;font-weight:650;text-align:left;cursor:pointer; }
      .composite-pagination { justify-content:flex-end;margin-top:12px;font-size:12px;color:var(--tx2); }
      .composite-pagination button { min-width:32px; }
      @media(max-width:700px) { .composite-head,.composite-toolbar { align-items:flex-start;flex-direction:column; }.composite-head-actions { width:100%;justify-content:flex-start; }.composite-toolbar { gap:8px; }.composite-search { width:100%;box-sizing:border-box; }.composite-sort-label { align-self:flex-end; } }
    </style>`;
  root.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => {
    compositeUi.view = button.dataset.view;
    compositeUi.page = 1;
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
  root.onclick = compositePageClick;
}

async function compositeLoad() {
  try {
    const response = await api('composite-items/?page_size=100');
    compositeUi.rows = response.results || [];
    compositeRenderRows();
  } catch (error) {
    const target = document.querySelector('#composite-table-wrap');
    if (target) target.innerHTML = `<div class="empty">${esc(error.message || 'Could not load composite items.')}</div>`;
    toast(error.message || 'Could not load composite items.', 'err');
  }
}

function compositeRenderRows() {
  const root = document.querySelector('#pg');
  if (!root || !root.querySelector('.composite-page')) return;
  root.querySelectorAll('[data-view]').forEach(button => button.classList.toggle('active', button.dataset.view === compositeUi.view));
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
      <th>Item Details</th><th>SKU</th><th>Type</th><th>Unit</th>
      ${compositeUi.showPricing ? '<th class="num">Selling Price</th><th class="num">Cost Price</th>' : ''}
      <th class="num">Stock on Hand</th><th>Status</th><th>Actions</th>
    </tr></thead><tbody>${rows.map(row => `<tr>
      <td><button type="button" class="composite-name" data-composite-action="detail" data-id="${row.id}">${esc(row.name)}</button><div class="sub">${esc(row.hsn_sac ? `HSN ${row.hsn_sac}` : row.composition_label)}</div></td>
      <td>${esc(row.sku || '—')}</td><td>${esc(row.composition_label || row.composition_type)}</td><td>${esc(row.unit || '—')}</td>
      ${compositeUi.showPricing ? `<td class="num">${inr(row.selling_price)}</td><td class="num">${inr(row.purchase_price)}</td>` : ''}
      <td class="num">${qty(row.stock)} ${esc(row.unit || '')}</td><td>${badge(row.status || (row.active ? 'Active' : 'Inactive'))}</td>
      <td><button type="button" class="btn btn-sm" data-composite-action="edit" data-id="${row.id}">Edit</button></td>
    </tr>`).join('')}</tbody></table>` : `<div class="empty">${compositeUi.rows.length ? 'No matching composite items.' : 'No composite items yet. Select New to create one.'}</div>`;
  const pagination = root.querySelector('#composite-pagination');
  pagination.innerHTML = `<span>${filtered.length ? `${start + 1}–${Math.min(start + compositeUi.pageSize, filtered.length)} of ${filtered.length}` : '0 items'}</span>
    <button type="button" class="btn btn-sm" data-composite-action="page-prev" ${compositeUi.page <= 1 ? 'disabled' : ''}>Previous</button>
    <span>Page ${compositeUi.page} of ${totalPages}</span>
    <button type="button" class="btn btn-sm" data-composite-action="page-next" ${compositeUi.page >= totalPages ? 'disabled' : ''}>Next</button>`;
}

async function compositePageClick(event) {
  const actionElement = event.target.closest('[data-composite-action]');
  if (!actionElement) return;
  const action = actionElement.dataset.compositeAction;
  if (action === 'new') return compositeItemForm();
  if (action === 'detail') return compositeItemDetail(actionElement.dataset.id);
  if (action === 'edit') return compositeItemForm(actionElement.dataset.id);
  if (action === 'refresh') return compositeLoad();
  if (action === 'sort') return document.querySelector('#composite-sort')?.focus();
  if (action === 'import') return toast('Composite item import is unavailable because the existing importer does not preserve component relationships.', 'err');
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
      api('items/?page_size=100'), api('manufacturers/?page_size=100'),
      api('brands/?page_size=100'), api('lookup/warehouses/'), api('lookup/vendors/').catch(() => []),
      api('accounts/?page_size=100').catch(() => ({ results: [] })),
    ]);
  } catch (error) {
    toast(error.message || 'Could not load composite item form data.', 'err');
    return;
  }
  catalog = catalog.results || [];
  manufacturers = manufacturers.results || manufacturers || [];
  brands = brands.results || brands || [];
  warehouses = warehouses.results || warehouses || [];
  vendors = vendors.results || vendors || [];
  accounts = accounts.results || accounts || [];
  compositeRenderForm(root, id, item, catalog, manufacturers, brands, warehouses, vendors, accounts);
}

function compositeRenderForm(root, id, item, catalog, manufacturers, brands, warehouses, vendors, accounts) {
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
            ${compositeFormInput('HSN Code', 'hsn_sac', item.hsn_sac, 'text', 'maxlength="10"')}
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
  const componentRows = rows.map(row => ({ item_id: row.item_id, quantity: row.quantity }));
  const tableBody = root.querySelector('#component-rows');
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
    if (action === 'back') return compositeGoToList();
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

async function compositeItemDetail(id) {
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

window.compositeItemsPage = compositeItemsPage;
window.compositeItemForm = compositeItemForm;
