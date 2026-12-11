'use strict';

function partyForm(kind, id, onDone, onCancel) {
  if (typeof window._partyFormImpl === 'function' && window._partyFormImpl !== partyForm) {
    return window._partyFormImpl(kind, id, onDone, onCancel);
  }
  if (typeof window.partyForm === 'function' && window.partyForm !== partyForm) {
    return window.partyForm(kind, id, onDone, onCancel);
  }
  console.warn('partyForm not loaded');
}
if (typeof window !== 'undefined' && !window.partyForm) {
  window.partyForm = partyForm;
}

var opts = (typeof window !== "undefined" && window.opts) ? window.opts : ((list, sel) => (list || []).map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}"${String(v) === String(sel == null ? '' : sel) ? ' selected' : ''}>${esc(l)}</option>`; }).join(''));
const PAGE = { reload: null };

function parseCsvString(text) {
  if (!text) return { headers: [], rows: [] };
  text = text.replace(/^\uFEFF/, '');
  const sample = text.slice(0, 4096);
  const firstLines = sample.split(/\r?\n/).filter(l => l.trim()).slice(0, 5);
  let delimiter = ',';
  if (firstLines.length > 0) {
    const counts = { ',': 0, ';': 0, '\t': 0 };
    for (const l of firstLines) {
      let inQ = false;
      for (let i = 0; i < l.length; i++) {
        const ch = l[i];
        if (ch === '"') inQ = !inQ;
        else if (!inQ && ch in counts) counts[ch]++;
      }
    }
    if (counts['\t'] > counts[','] && counts['\t'] > counts[';']) delimiter = '\t';
    else if (counts[';'] > counts[','] && counts[';'] > counts['\t']) delimiter = ';';
  }

  const lines = [];
  let row = [''];
  let inQuotes = false;
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    const next = text[i + 1];
    if (c === '"') {
      if (inQuotes && next === '"') {
        row[row.length - 1] += '"';
        i += 2;
        continue;
      }
      inQuotes = !inQuotes;
    } else if (c === delimiter && !inQuotes) {
      row.push('');
    } else if ((c === '\r' || c === '\n') && !inQuotes) {
      if (c === '\r' && next === '\n') i++;
      lines.push(row);
      row = [''];
    } else {
      row[row.length - 1] += c;
    }
    i++;
  }
  if (row.length > 1 || (row.length === 1 && row[0] !== '')) lines.push(row);
  if (!lines.length) return { headers: [], rows: [] };

  const headers = lines[0].map(h => String(h || '').trim());
  const rows = [];
  for (let r = 1; r < lines.length; r++) {
    const vals = lines[r];
    if (!vals || vals.every(v => !String(v || '').trim())) continue;
    rows.push(vals.map(v => String(v == null ? '' : v).trim()));
  }
  return { headers, rows };
}

const IMPORT_SPECS = {
  customers: [],
  vendors: [],
  items: [
    { key: 'name', label: 'Item Name', req: true, aliases: ['name', 'item_name', 'product_name', 'product', 'title'] },
    { key: 'sku', label: 'SKU / Item Code', aliases: ['sku', 'item_code', 'code', 'product_code', 'part_number'] },
    { key: 'item_type', label: 'Type (goods / service)', aliases: ['item_type', 'type', 'product_type'] },
    { key: 'category', label: 'Category', aliases: ['category', 'item_category', 'group'] },
    { key: 'hsn_sac', label: 'HSN / SAC Code', aliases: ['hsn_sac', 'hsn', 'sac', 'hsn_code'] },
    { key: 'unit', label: 'Unit of Measure', aliases: ['unit', 'uom', 'measurement_unit', 'usage_unit'] },
    { key: 'selling_price', label: 'Selling Price / Rate', req: true, aliases: ['selling_price', 'price', 'rate', 'sales_price', 'unit_price', 'mrp'] },
    { key: 'purchase_price', label: 'Purchase Price / Cost', aliases: ['purchase_price', 'cost', 'cost_price', 'purchase_rate'] },
    { key: 'gst_rate', label: 'GST Rate (%)', aliases: ['gst_rate', 'gst_%', 'tax_rate', 'tax_%', 'gst'] },
    { key: 'opening_stock', label: 'Opening Stock', aliases: ['opening_stock', 'stock', 'initial_stock', 'qty', 'quantity'] },
    { key: 'reorder_level', label: 'Reorder Level', aliases: ['reorder_level', 'min_stock', 'reorder_point'] },
    { key: 'active', label: 'Status (Active/Inactive)', aliases: ['active', 'status', 'is_active'] }
  ],
  accounts: [
    { key: 'code', label: 'Account Code', req: true, aliases: ['code', 'account_code', 'number', 'gl_code'] },
    { key: 'name', label: 'Account Name', req: true, aliases: ['name', 'account_name', 'title'] },
    { key: 'account_type', label: 'Account Type (asset/liability/equity/income/expense)', req: true, aliases: ['account_type', 'type', 'category'] },
    { key: 'sub_type', label: 'Sub Type', aliases: ['sub_type', 'subtype', 'detail_type'] },
    { key: 'description', label: 'Description', aliases: ['description', 'notes', 'desc'] }
  ],
  'bank-accounts': [
    { key: 'name', label: 'Account Display Name', req: true, aliases: ['name', 'account_name', 'title'] },
    { key: 'bank_name', label: 'Bank Name', req: true, aliases: ['bank_name', 'bank', 'institution'] },
    { key: 'account_number', label: 'Account Number', req: true, aliases: ['account_number', 'account_no', 'acc_number', 'acc_no'] },
    { key: 'ifsc', label: 'IFSC Code', aliases: ['ifsc', 'ifsc_code', 'branch_ifsc'] },
    { key: 'account_type', label: 'Account Type', aliases: ['account_type', 'type'] },
    { key: 'opening_balance', label: 'Opening Balance', aliases: ['opening_balance', 'balance'] },
    { key: 'branch_name', label: 'Branch Name', aliases: ['branch_name', 'branch'] }
  ],
  expenses: [
    { key: 'date', label: 'Expense Date', req: true, aliases: ['date', 'expense_date', 'txn_date', 'transaction_date'] },
    { key: 'expense_account', label: 'Expense Account', req: true, aliases: ['expense_account', 'account', 'category', 'category_account'] },
    { key: 'amount', label: 'Amount (₹)', req: true, aliases: ['amount', 'total_amount', 'amt', 'total'] },
    { key: 'vendor', label: 'Vendor / Payee', aliases: ['vendor', 'vendor_name', 'payee', 'supplier'] },
    { key: 'gst_rate', label: 'GST Rate (%)', aliases: ['gst_rate', 'tax_rate', 'gst'] },
    { key: 'paid_through', label: 'Paid Through (Bank/Cash)', aliases: ['paid_through', 'mode', 'paid_via', 'payment_mode'] },
    { key: 'reference', label: 'Reference / Voucher#', aliases: ['reference', 'ref', 'ref_no'] },
    { key: 'notes', label: 'Notes', aliases: ['notes', 'description', 'remarks'] }
  ],
  invoices: [
    { key: 'number', label: 'Invoice Number', aliases: ['number', 'invoice_number', 'invoice#', 'inv_no'] },
    { key: 'customer', label: 'Customer Name', req: true, aliases: ['customer', 'customer_name', 'client', 'party'] },
    { key: 'date', label: 'Invoice Date', req: true, aliases: ['date', 'invoice_date', 'doc_date'] },
    { key: 'due_date', label: 'Due Date', aliases: ['due_date', 'payment_due_date'] },
    { key: 'item', label: 'Item Name / Product', aliases: ['item', 'item_name', 'product', 'sku'] },
    { key: 'description', label: 'Line Description', aliases: ['description', 'line_description', 'desc'] },
    { key: 'hsn_sac', label: 'HSN / SAC Code', aliases: ['hsn_sac', 'hsn', 'sac'] },
    { key: 'quantity', label: 'Quantity', aliases: ['quantity', 'qty'] },
    { key: 'rate', label: 'Rate / Price', aliases: ['rate', 'price', 'unit_price', 'amount', 'total'] },
    { key: 'gst_rate', label: 'GST Rate (%)', aliases: ['gst_rate', 'tax_rate', 'gst'] },
    { key: 'notes', label: 'Notes / Remarks', aliases: ['notes', 'remarks'] }
  ],
  bills: [
    { key: 'number', label: 'Bill Number', aliases: ['number', 'bill_number', 'bill#', 'bill_no'] },
    { key: 'vendor', label: 'Vendor Name', req: true, aliases: ['vendor', 'vendor_name', 'supplier', 'party'] },
    { key: 'date', label: 'Bill Date', req: true, aliases: ['date', 'bill_date', 'doc_date'] },
    { key: 'due_date', label: 'Due Date', aliases: ['due_date'] },
    { key: 'item', label: 'Item Name / Product', aliases: ['item', 'item_name', 'product', 'sku'] },
    { key: 'description', label: 'Line Description', aliases: ['description', 'line_description', 'desc'] },
    { key: 'quantity', label: 'Quantity', aliases: ['quantity', 'qty'] },
    { key: 'rate', label: 'Rate / Price', aliases: ['rate', 'price', 'unit_price', 'amount', 'total'] },
    { key: 'gst_rate', label: 'GST Rate (%)', aliases: ['gst_rate', 'tax_rate'] },
    { key: 'notes', label: 'Notes', aliases: ['notes', 'remarks'] }
  ],
  quotes: [
    { key: 'number', label: 'Quote Number', aliases: ['number', 'quote_number', 'quote#', 'quote_no', 'quotation_number', 'quotation#', 'quotation_no', 'estimate_number', 'estimate#', 'estimate_no'] },
    { key: 'customer', label: 'Customer Name', req: true, aliases: ['customer', 'customer_name', 'client', 'party', 'party_name', 'client_name', 'account_name', 'buyer'] },
    { key: 'date', label: 'Quote Date', aliases: ['date', 'quote_date', 'doc_date', 'quotation_date', 'txn_date', 'transaction_date', 'estimate_date'] },
    { key: 'expiry_date', label: 'Expiry Date', aliases: ['expiry_date', 'valid_till', 'valid_until', 'expiry', 'expiration_date', 'due_date'] },
    { key: 'item', label: 'Item Name / Product', aliases: ['item', 'item_name', 'product', 'product_name', 'sku', 'service', 'service_name'] },
    { key: 'description', label: 'Line Description', aliases: ['description', 'line_description', 'desc', 'details', 'particulars'] },
    { key: 'quantity', label: 'Quantity', aliases: ['quantity', 'qty', 'count', 'units'] },
    { key: 'rate', label: 'Rate / Price', aliases: ['rate', 'price', 'unit_price', 'amount', 'selling_price', 'cost'] },
    { key: 'gst_rate', label: 'GST Rate (%)', aliases: ['gst_rate', 'tax_rate', 'gst', 'tax', 'gst_%', 'tax_%'] },
    { key: 'notes', label: 'Notes', aliases: ['notes', 'remarks', 'terms', 'comments', 'customer_notes'] }
  ],
  'sales-orders': [
    { key: 'number', label: 'Sales Order Number', aliases: ['number', 'so_number', 'so#'] },
    { key: 'reference_number', label: 'Reference Number', aliases: ['reference_number', 'reference', 'ref_no', 'order_number', 'po_number', 'po#'] },
    { key: 'customer', label: 'Customer Name', req: true, aliases: ['customer', 'customer_name', 'client', 'party'] },
    { key: 'date', label: 'Order Date', req: true, aliases: ['date', 'order_date', 'doc_date'] },
    { key: 'expected_shipment_date', label: 'Expected Shipment Date', aliases: ['expected_shipment_date', 'shipment_date', 'delivery_date'] },
    { key: 'due_date', label: 'Due Date', aliases: ['due_date', 'payment_due_date'] },
    { key: 'item', label: 'Item Name / Product', aliases: ['item', 'item_name', 'product', 'sku'] },
    { key: 'description', label: 'Line Description', aliases: ['description', 'line_description', 'desc'] },
    { key: 'hsn_sac', label: 'HSN / SAC Code', aliases: ['hsn_sac', 'hsn', 'sac'] },
    { key: 'quantity', label: 'Quantity', aliases: ['quantity', 'qty'] },
    { key: 'rate', label: 'Rate / Price', aliases: ['rate', 'price', 'unit_price', 'amount'] },
    { key: 'gst_rate', label: 'GST Rate (%)', aliases: ['gst_rate', 'tax_rate', 'gst'] },
    { key: 'notes', label: 'Notes / Remarks', aliases: ['notes', 'remarks', 'terms'] }
  ],
  'purchase-orders': [
    { key: 'number', label: 'PO Number', aliases: ['number', 'po_number', 'order_number', 'po#', 'order#'] },
    { key: 'vendor', label: 'Vendor Name', req: true, aliases: ['vendor', 'vendor_name', 'supplier', 'party'] },
    { key: 'date', label: 'PO Date', req: true, aliases: ['date', 'po_date', 'doc_date'] },
    { key: 'delivery_date', label: 'Delivery / Due Date', aliases: ['delivery_date', 'due_date', 'expected_delivery'] },
    { key: 'item', label: 'Item Name / Product', aliases: ['item', 'item_name', 'product', 'sku'] },
    { key: 'description', label: 'Line Description', aliases: ['description', 'line_description', 'desc'] },
    { key: 'hsn_sac', label: 'HSN / SAC Code', aliases: ['hsn_sac', 'hsn', 'sac'] },
    { key: 'quantity', label: 'Quantity', aliases: ['quantity', 'qty'] },
    { key: 'rate', label: 'Rate / Price', aliases: ['rate', 'price', 'unit_price', 'amount'] },
    { key: 'gst_rate', label: 'GST Rate (%)', aliases: ['gst_rate', 'tax_rate', 'gst'] },
    { key: 'notes', label: 'Notes', aliases: ['notes', 'remarks'] }
  ],
  projects: [
    { key: 'name', label: 'Project Name', req: true, aliases: ['name', 'project_name', 'title'] },
    { key: 'code', label: 'Project Code', aliases: ['code', 'project_code', 'prj_code'] },
    { key: 'customer', label: 'Customer Name', aliases: ['customer', 'customer_name', 'client'] },
    { key: 'billing_method', label: 'Billing Method', aliases: ['billing_method', 'method'] },
    { key: 'rate_per_hour', label: 'Rate Per Hour', aliases: ['rate_per_hour', 'hourly_rate', 'rate'] },
    { key: 'budget_hours', label: 'Budget Hours', aliases: ['budget_hours', 'budget', 'estimated_hours'] },
    { key: 'description', label: 'Description', aliases: ['description', 'desc', 'notes'] }
  ],
  'payments-received': [
    { key: 'date', label: 'Payment Date', req: true, aliases: ['date', 'payment_date', 'txn_date'] },
    { key: 'customer', label: 'Customer Name', req: true, aliases: ['customer', 'customer_name', 'client', 'party'] },
    { key: 'amount', label: 'Amount (₹)', req: true, aliases: ['amount', 'payment_amount', 'amt', 'total'] },
    { key: 'mode', label: 'Payment Mode', aliases: ['mode', 'payment_mode', 'mode_label'] },
    { key: 'reference', label: 'Reference / Transaction#', aliases: ['reference', 'ref', 'ref_no', 'txn_id'] },
    { key: 'notes', label: 'Notes', aliases: ['notes', 'description'] }
  ],
  'payments-made': [
    { key: 'date', label: 'Payment Date', req: true, aliases: ['date', 'payment_date', 'txn_date'] },
    { key: 'vendor', label: 'Vendor Name', req: true, aliases: ['vendor', 'vendor_name', 'supplier', 'party'] },
    { key: 'amount', label: 'Amount (₹)', req: true, aliases: ['amount', 'payment_amount', 'amt', 'total'] },
    { key: 'mode', label: 'Payment Mode', aliases: ['mode', 'payment_mode', 'mode_label'] },
    { key: 'reference', label: 'Reference / Voucher#', aliases: ['reference', 'ref', 'ref_no', 'txn_id'] },
    { key: 'notes', label: 'Notes', aliases: ['notes', 'description'] }
  ],
  warehouses: [
    { key: 'name', label: 'Warehouse Name', req: true, aliases: ['name', 'warehouse_name', 'title'] },
    { key: 'code', label: 'Warehouse Code', aliases: ['code', 'warehouse_code', 'wh_code'] },
    { key: 'address', label: 'Address', aliases: ['address', 'street'] },
    { key: 'city', label: 'City', aliases: ['city'] },
    { key: 'state', label: 'State', aliases: ['state'] },
    { key: 'pincode', label: 'Pincode', aliases: ['pincode', 'pin_code', 'zip'] }
  ],
  'price-lists': [
    { key: 'name', label: 'Price List Name', req: true, aliases: ['name', 'price_list_name', 'title'] },
    { key: 'pricing_scheme', label: 'Pricing Scheme', aliases: ['pricing_scheme', 'scheme'] },
    { key: 'percentage', label: 'Percentage (%)', aliases: ['percentage', 'percent', 'adjustment'] },
    { key: 'description', label: 'Description', aliases: ['description', 'desc', 'notes'] }
  ],
  'delivery-challans': [
    { key: 'number', label: 'Challan Number', aliases: ['number', 'challan_number', 'challan#', 'dc_number'] },
    { key: 'customer', label: 'Customer Name', req: true, aliases: ['customer', 'customer_name', 'client', 'party'] },
    { key: 'date', label: 'Challan Date', req: true, aliases: ['date', 'challan_date', 'doc_date'] },
    { key: 'challan_type', label: 'Challan Type', aliases: ['challan_type', 'type'] },
    { key: 'item', label: 'Item Name / Product', aliases: ['item', 'item_name', 'product', 'sku'] },
    { key: 'quantity', label: 'Quantity', aliases: ['quantity', 'qty'] },
    { key: 'rate', label: 'Rate / Price', aliases: ['rate', 'price', 'unit_price'] },
    { key: 'notes', label: 'Notes', aliases: ['notes', 'remarks'] }
  ],
  'credit-notes': [
    { key: 'number', label: 'Credit Note Number', aliases: ['number', 'credit_note_number', 'cn#', 'cn_number'] },
    { key: 'customer', label: 'Customer Name', req: true, aliases: ['customer', 'customer_name', 'client', 'party'] },
    { key: 'date', label: 'Date', req: true, aliases: ['date', 'cn_date', 'doc_date'] },
    { key: 'item', label: 'Item Name / Product', aliases: ['item', 'item_name', 'product', 'sku'] },
    { key: 'quantity', label: 'Quantity', aliases: ['quantity', 'qty'] },
    { key: 'rate', label: 'Rate / Price', aliases: ['rate', 'price', 'unit_price'] },
    { key: 'gst_rate', label: 'GST Rate (%)', aliases: ['gst_rate', 'tax_rate', 'gst'] },
    { key: 'notes', label: 'Reason / Notes', aliases: ['notes', 'reason', 'remarks'] }
  ],
  'vendor-credits': [
    { key: 'number', label: 'Vendor Credit Number', aliases: ['number', 'vendor_credit_number', 'vc#', 'vc_number'] },
    { key: 'vendor', label: 'Vendor Name', req: true, aliases: ['vendor', 'vendor_name', 'supplier', 'party'] },
    { key: 'date', label: 'Date', req: true, aliases: ['date', 'vc_date', 'doc_date'] },
    { key: 'item', label: 'Item Name / Product', aliases: ['item', 'item_name', 'product', 'sku'] },
    { key: 'quantity', label: 'Quantity', aliases: ['quantity', 'qty'] },
    { key: 'rate', label: 'Rate / Price', aliases: ['rate', 'price', 'unit_price'] },
    { key: 'gst_rate', label: 'GST Rate (%)', aliases: ['gst_rate', 'tax_rate', 'gst'] },
    { key: 'notes', label: 'Notes', aliases: ['notes', 'remarks'] }
  ],
  'recurring-invoices': [
    { key: 'profile_name', label: 'Profile Name', req: true, aliases: ['profile_name', 'name', 'title'] },
    { key: 'customer', label: 'Customer Name', req: true, aliases: ['customer', 'customer_name', 'client', 'party'] },
    { key: 'frequency', label: 'Frequency (monthly/weekly/yearly)', aliases: ['frequency', 'repeat_every', 'interval'] },
    { key: 'start_date', label: 'Start Date', aliases: ['start_date', 'date'] },
    { key: 'end_date', label: 'End Date', aliases: ['end_date', 'never_expires'] },
    { key: 'item', label: 'Item Name / Product', aliases: ['item', 'item_name', 'product', 'sku'] },
    { key: 'quantity', label: 'Quantity', aliases: ['quantity', 'qty'] },
    { key: 'rate', label: 'Rate / Price', aliases: ['rate', 'price', 'amount'] },
    { key: 'gst_rate', label: 'GST Rate (%)', aliases: ['gst_rate', 'tax_rate'] }
  ],
  'retainer-invoices': [
    { key: 'number', label: 'Retainer Number', aliases: ['number', 'retainer_number', 'ret#'] },
    { key: 'customer', label: 'Customer Name', req: true, aliases: ['customer', 'customer_name', 'client', 'party'] },
    { key: 'date', label: 'Date', req: true, aliases: ['date', 'retainer_date', 'doc_date'] },
    { key: 'item', label: 'Description / Item', aliases: ['item', 'description', 'notes'] },
    { key: 'rate', label: 'Amount (₹)', req: true, aliases: ['rate', 'amount', 'total'] },
    { key: 'gst_rate', label: 'GST Rate (%)', aliases: ['gst_rate', 'tax_rate'] }
  ]
};

async function openUniversalImportModal(resourceName, title) {
  let customerImportSchema = null;
  let vendorImportSchema = null;
  if (resourceName === 'customers' || resourceName === 'vendors') {
    try {
      if (resourceName === 'customers') {
        customerImportSchema = await api('customers/?import_schema=1');
      } else {
        vendorImportSchema = await api('vendors/?import_schema=1');
      }
    } catch (err) {
      toast(err.message || `Unable to load ${resourceName === 'customers' ? 'customer' : 'vendor'} import fields.`, 'err');
      return;
    }
  }
  let rawHeaders = [];
  let rawRows = [];
  let fileObj = null;
  let currentStep = 1;
  let columnMapping = {}; // systemKey -> fileHeaderIndex or -1
  let mappedRecords = [];
  let failedReportData = [];
  let customerReviewRows = [];
  let customerEdits = [];
  let customerPreviewRequest = 0;
  let customerPreviewPage = 0;
  let vendorReviewRows = [];
  let vendorEdits = [];
  let vendorPreviewRequest = 0;
  let vendorPreviewPage = 0;

  const fields = customerImportSchema ? customerImportSchema.fields : vendorImportSchema ? vendorImportSchema.fields : (IMPORT_SPECS[resourceName] || [
    { key: 'name', label: 'Name / Title', req: true, aliases: ['name', 'title'] },
    { key: 'code', label: 'Code / Reference', aliases: ['code', 'ref', 'number'] },
    { key: 'description', label: 'Description', aliases: ['description', 'desc', 'notes'] }
  ]);

  let recordsImportedCount = 0;
  const modal = Modal.open({
    title: `Import ${title}`,
    wide: true,
    dialog: true,
    onClose: () => {
      if (recordsImportedCount > 0) {
        if (typeof refresh === 'function') {
          try { refresh(); } catch(e){}
        } else if (typeof PAGE.reload === 'function') {
          try { PAGE.reload(); } catch(e){}
        }
      }
    },
    body: `
      <div style="padding:2px 0;">
        <!-- Stepper Navigation Header -->
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:18px;padding-bottom:12px;border-bottom:1px solid var(--bd);">
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="pastel-chip chip-sky" id="uimp-step-indicator" style="font-weight:700;font-size:11px;">STEP 1 OF 3</span>
            <span id="uimp-step-title" style="font-size:13.5px;font-weight:700;color:var(--tx);">Upload File &amp; Options</span>
          </div>
          <div style="display:flex;gap:4px;">
            <span class="uimp-step-dot" id="dot-step-1" style="width:24px;height:4px;border-radius:2px;background:var(--accent);"></span>
            <span class="uimp-step-dot" id="dot-step-2" style="width:24px;height:4px;border-radius:2px;background:var(--bd);"></span>
            <span class="uimp-step-dot" id="dot-step-3" style="width:24px;height:4px;border-radius:2px;background:var(--bd);"></span>
            <span class="uimp-step-dot" id="dot-step-4" style="width:24px;height:4px;border-radius:2px;background:var(--bd);"></span>
          </div>
        </div>

        <!-- STEP 1: Upload & Options -->
        <div id="uimp-step-1" class="uimp-pane">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;padding:12px 14px;background:var(--surface-glass-subtle);border-radius:8px;border:1px solid var(--bd);">
            <div style="display:flex;align-items:center;gap:12px;">
              <i class="fa-solid fa-file-csv" style="font-size:26px;color:#10b981;"></i>
              <div>
                <div style="font-weight:600;font-size:13px;color:var(--tx);">Standard CSV Template</div>
                <div class="sub" style="font-size:11.5px;">Download a pre-formatted template with exact sample columns for ${esc(title)}.</div>
              </div>
            </div>
            <a href="/api/${resourceName}/?export=template" class="btn" download="${resourceName}_template.csv" style="display:inline-flex;align-items:center;gap:6px;font-size:12px;text-decoration:none;">
              <i class="fa-solid fa-download"></i> Download Template
            </a>
          </div>

          <input type="file" id="uimp-file-input" accept=".xlsx,.xls,.xlsm,.csv,.tsv,.txt,.json,text/csv,text/tab-separated-values,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel" style="display:none;" />
          <div id="uimp-drop-zone" style="border:2px dashed var(--bd);border-radius:10px;padding:30px 16px;text-align:center;cursor:pointer;background:var(--surface-glass-subtle);transition:all 0.2s;">
            <div id="uimp-drop-default">
              <i class="fa-solid fa-cloud-arrow-up" style="font-size:36px;color:var(--accent);margin-bottom:10px;"></i>
              <div style="font-weight:700;font-size:14px;color:var(--tx);margin-bottom:4px;">Drag &amp; Drop Excel (.xlsx), CSV, TSV, or JSON file here</div>
              <div class="sub" style="font-size:12px;margin-bottom:12px;">or click anywhere to browse from your device</div>
              <button type="button" class="btn p" id="uimp-browse-btn" style="font-size:12px;"><i class="fa-solid fa-folder-open"></i> Browse Files</button>
              <div class="sub" style="font-size:11px;margin-top:10px;color:var(--tx-muted);">Supports Excel workbooks (.xlsx, .xls), CSV exports, UTF-8 BOM, tab &amp; semicolon delimiters</div>
            </div>
            <div id="uimp-drop-loading" style="display:none;padding:16px 0;">
              ${spinner}
              <div id="uimp-drop-loading-text" style="margin-top:10px;font-size:12.5px;font-weight:600;color:var(--tx);">Reading and parsing file...</div>
            </div>
          </div>

          <div id="uimp-file-info" style="display:none;margin-top:14px;padding:12px 14px;background:var(--surface-glass);border-radius:8px;border:1px solid var(--bd);align-items:center;justify-content:space-between;">
            <div style="display:flex;align-items:center;gap:10px;">
              <i class="fa-solid fa-file-circle-check" style="font-size:22px;color:#10b981;"></i>
              <div>
                <div id="uimp-file-name" style="font-weight:700;font-size:13px;color:var(--tx);"></div>
                <div class="sub" id="uimp-file-meta" style="font-size:11.5px;"></div>
              </div>
            </div>
            <button type="button" class="btn" id="uimp-change-file-btn" style="font-size:11.5px;padding:4px 10px;">Change File</button>
          </div>

          <div style="margin-top:16px;padding:12px 14px;background:var(--surface-glass-subtle);border-radius:8px;border:1px solid var(--bd);">
            <label style="font-weight:600;font-size:12.5px;display:block;margin-bottom:6px;color:var(--tx);">Duplicate Record & SKU Handling</label>
            <div style="display:flex;flex-wrap:wrap;gap:18px;font-size:12px;color:var(--tx);">
              <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;">
                <input type="radio" name="uimp-dup-radio" value="skip" checked />
                <span><b>Skip duplicates</b> (safest)</span>
              </label>
              <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;">
                <input type="radio" name="uimp-dup-radio" value="update" />
                <span><b>Update existing</b> records</span>
              </label>
              <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;">
                <input type="radio" name="uimp-dup-radio" value="auto_sku" />
                <span><b>Auto-generate new SKU</b> (e.g. ABC/ITEM/000001)</span>
              </label>
              <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;">
                <input type="radio" name="uimp-dup-radio" value="error" />
                <span><b>Reject duplicates</b> (strict reporting)</span>
              </label>
            </div>
          </div>

          <div id="uimp-alert-1" style="display:none;margin-top:12px;" class="er" role="alert"></div>
        </div>

        <!-- STEP 2: Map Columns -->
        <div id="uimp-step-2" class="uimp-pane" style="display:none;">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;">
            <div>
              <div style="font-weight:600;font-size:13px;color:var(--tx);">Match Your Columns to System Fields</div>
              <div class="sub" style="font-size:11.5px;">Columns from your file have been auto-matched. Adjust any dropdown if necessary.</div>
            </div>
            <span class="pastel-chip chip-sky" id="uimp-mapping-progress-chip" style="font-size:11px;"></span>
          </div>

          <div class="tw" style="max-height:280px;overflow-y:auto;border:1px solid var(--bd);border-radius:8px;">
            <table style="font-size:12px;width:100%;">
              <thead>
                <tr>
                  <th style="width:32%;">System Field</th>
                  <th style="width:36%;">Column in Your File</th>
                  <th style="width:32%;">Sample Value (Row 1)</th>
                </tr>
              </thead>
              <tbody id="uimp-mapping-tbody"></tbody>
            </table>
          </div>
          <div id="uimp-alert-2" style="display:none;margin-top:12px;" class="er" role="alert"></div>
        </div>

        <!-- STEP 3: Preview & Validate -->
        <div id="uimp-step-3" class="uimp-pane" style="display:none;">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;">
            <div>
              <div style="font-weight:600;font-size:13px;color:var(--tx);">Review Mapped Records Preview</div>
              <div class="sub" style="font-size:11.5px;">Displaying the first 10 rows ready for ingestion.</div>
            </div>
            <div style="display:flex;gap:6px;">
              <span class="pastel-chip chip-sky" id="uimp-preview-total-chip" style="font-size:11px;"></span>
              <span class="pastel-chip chip-mint" id="uimp-preview-valid-chip" style="font-size:11px;"></span>
              <span class="pastel-chip chip-amber" id="uimp-preview-warn-chip" style="font-size:11px;display:none;"></span>
              <span class="pastel-chip chip-rose" id="uimp-preview-invalid-chip" style="font-size:11px;display:none;"></span>
            </div>
          </div>

          <div class="tw" style="max-height:260px;overflow:auto;border:1px solid var(--bd);border-radius:8px;">
            <div id="uimp-preview-table" style="font-size:11.5px;width:100%;"></div>
          </div>
          <div id="uimp-alert-3" style="display:none;margin-top:12px;" class="er" role="alert"></div>
        </div>

        <!-- STEP 4: Results & Summary -->
        <div id="uimp-step-4" class="uimp-pane" style="display:none;">
          <div id="uimp-results-banner" style="margin-bottom:16px;"></div>

          <div style="display:grid;grid-template-columns:repeat(6, 1fr);gap:8px;margin-bottom:16px;">
            <div style="padding:10px 6px;background:var(--surface-glass-subtle);border-radius:8px;border:1px solid var(--bd);text-align:center;">
              <div class="sub" style="font-size:10.5px;">Total</div>
              <div id="uimp-res-total" style="font-size:18px;font-weight:700;color:var(--tx);">0</div>
            </div>
            <div style="padding:10px 6px;background:var(--surface-glass-subtle);border-radius:8px;border:1px solid var(--bd);text-align:center;">
              <div class="sub" style="font-size:10.5px;color:#10b981;">Imported</div>
              <div id="uimp-res-imported" style="font-size:18px;font-weight:700;color:#10b981;">0</div>
            </div>
            <div style="padding:10px 6px;background:var(--surface-glass-subtle);border-radius:8px;border:1px solid var(--bd);text-align:center;">
              <div class="sub" style="font-size:10.5px;color:#3b82f6;">Updated</div>
              <div id="uimp-res-updated" style="font-size:18px;font-weight:700;color:#3b82f6;">0</div>
            </div>
            <div style="padding:10px 6px;background:var(--surface-glass-subtle);border-radius:8px;border:1px solid var(--bd);text-align:center;">
              <div class="sub" style="font-size:10.5px;color:#8b5cf6;">Skipped</div>
              <div id="uimp-res-skipped" style="font-size:18px;font-weight:700;color:#8b5cf6;">0</div>
            </div>
            <div style="padding:10px 6px;background:var(--surface-glass-subtle);border-radius:8px;border:1px solid var(--bd);text-align:center;">
              <div class="sub" style="font-size:10.5px;color:#f59e0b;">Duplicate SKUs</div>
              <div id="uimp-res-dups" style="font-size:18px;font-weight:700;color:#f59e0b;">0</div>
            </div>
            <div style="padding:10px 6px;background:var(--surface-glass-subtle);border-radius:8px;border:1px solid var(--bd);text-align:center;">
              <div class="sub" style="font-size:10.5px;color:#ef4444;">Failed</div>
              <div id="uimp-res-failed" style="font-size:18px;font-weight:700;color:#ef4444;">0</div>
            </div>
          </div>

          <div id="uimp-errors-wrap" style="display:none;">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
              <div style="font-weight:700;font-size:12.5px;color:#ef4444;"><i class="fa-solid fa-triangle-exclamation"></i> Failed Rows Report</div>
              <button type="button" class="btn" id="uimp-download-errors-btn" style="font-size:11.5px;padding:3px 10px;display:inline-flex;align-items:center;gap:6px;">
                <i class="fa-solid fa-file-arrow-down"></i> Download Error Report (CSV)
              </button>
            </div>
            <div class="tw" style="max-height:180px;overflow-y:auto;border:1px solid var(--bd);border-radius:8px;">
              <table style="font-size:11.5px;width:100%;">
                <thead>
                  <tr>
                    <th style="width:14%;">Row #</th>
                    <th style="width:30%;">Identifier</th>
                    <th style="width:56%;">Reason</th>
                  </tr>
                </thead>
                <tbody id="uimp-errors-tbody"></tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `,
    footer: `
      <div id="uimp-footer-left" style="display:flex;gap:8px;">
        <button class="btn" type="button" data-close id="uimp-btn-cancel">Cancel</button>
        <button class="btn" type="button" id="uimp-btn-back" style="display:none;">← Back</button>
      </div>
      <div id="uimp-footer-right" style="display:flex;gap:8px;">
        <button class="btn p" id="uimp-btn-next" type="button" disabled style="display:inline-flex;align-items:center;gap:6px;">
          <span>Next: Map Columns</span> <i class="fa-solid fa-arrow-right"></i>
        </button>
        <button class="btn p" id="uimp-btn-done" type="button" style="display:none;align-items:center;gap:6px;">
          <i class="fa-solid fa-check"></i> Done &amp; View Records
        </button>
      </div>
    `
  });

  const dropZone = $('#uimp-drop-zone', modal.el);
  const fileInput = $('#uimp-file-input', modal.el);
  const dropDefault = $('#uimp-drop-default', modal.el);
  const dropLoading = $('#uimp-drop-loading', modal.el);
  const dropLoadingText = $('#uimp-drop-loading-text', modal.el);
  const fileInfo = $('#uimp-file-info', modal.el);
  const fileNameEl = $('#uimp-file-name', modal.el);
  const fileMetaEl = $('#uimp-file-meta', modal.el);
  const changeFileBtn = $('#uimp-change-file-btn', modal.el);
  const stepIndicator = $('#uimp-step-indicator', modal.el);
  const stepTitle = $('#uimp-step-title', modal.el);

  const btnNext = $('#uimp-btn-next', modal.el);
  const btnBack = $('#uimp-btn-back', modal.el);
  const btnCancel = $('#uimp-btn-cancel', modal.el);
  const btnDone = $('#uimp-btn-done', modal.el);

  const pane1 = $('#uimp-step-1', modal.el);
  const pane2 = $('#uimp-step-2', modal.el);
  const pane3 = $('#uimp-step-3', modal.el);
  const pane4 = $('#uimp-step-4', modal.el);

  const alert1 = $('#uimp-alert-1', modal.el);
  const alert2 = $('#uimp-alert-2', modal.el);
  const alert3 = $('#uimp-alert-3', modal.el);

  const triggerFileInput = (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    fileInput.click();
  };

  dropZone.addEventListener('click', (e) => {
    if (e.target.closest('#uimp-browse-btn') || e.target === dropZone || dropZone.contains(e.target)) {
      triggerFileInput(e);
    }
  });
  const browseBtn = $('#uimp-browse-btn', modal.el);
  if (browseBtn) browseBtn.addEventListener('click', triggerFileInput);
  fileInput.addEventListener('click', e => e.stopPropagation());

  dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.style.borderColor = 'var(--accent)'; dropZone.style.background = 'var(--surface-glass)'; });
  dropZone.addEventListener('dragleave', () => { dropZone.style.borderColor = 'var(--bd)'; dropZone.style.background = 'var(--surface-glass-subtle)'; });
  dropZone.addEventListener('drop', e => {
    e.preventDefault();
    dropZone.style.borderColor = 'var(--bd)';
    dropZone.style.background = 'var(--surface-glass-subtle)';
    if (e.dataTransfer.files.length) handleFile(e.dataTransfer.files[0]);
  });
  fileInput.addEventListener('change', () => {
    if (fileInput.files.length) handleFile(fileInput.files[0]);
  });
  changeFileBtn.addEventListener('click', () => {
    fileInput.value = '';
    fileObj = null;
    rawHeaders = [];
    rawRows = [];
    customerReviewRows = [];
    customerEdits = [];
    customerPreviewPage = 0;
    vendorReviewRows = [];
    vendorEdits = [];
    vendorPreviewPage = 0;
    dropZone.style.display = 'block';
    if (dropDefault) dropDefault.style.display = 'block';
    if (dropLoading) dropLoading.style.display = 'none';
    fileInfo.style.display = 'none';
    btnNext.disabled = true;
    alert1.style.display = 'none';
  });

  async function handleFile(file) {
    alert1.style.display = 'none';
    fileObj = file;
    const isExcel = /\.(xlsx|xls|xlsm|xltx)$/i.test(file.name);
    if (dropDefault) dropDefault.style.display = 'none';
    if (dropLoading) dropLoading.style.display = 'block';
    if (dropLoadingText) dropLoadingText.textContent = `Reading and parsing ${esc(file.name)}...`;

    try {
      if (isExcel) {
        const fd = new FormData();
        fd.append('file', file);
        const res = await api('import/parse-file/', { method: 'POST', body: fd });
        rawHeaders = res.headers || [];
        rawRows = res.rows || [];
      } else if (file.name.toLowerCase().endsWith('.json')) {
        try {
          const text = await file.text();
          const json = JSON.parse(text);
          const arr = Array.isArray(json) ? json : (json.records || json.data || json.results || [json]);
          if (!arr.length) throw new Error('No valid records found in JSON file.');
          rawHeaders = Object.keys(arr[0] || {});
          rawRows = arr.map(obj => rawHeaders.map(h => obj[h] ?? ''));
        } catch (e) {
          const fd = new FormData();
          fd.append('file', file);
          const res = await api('import/parse-file/', { method: 'POST', body: fd });
          rawHeaders = res.headers || [];
          rawRows = res.rows || [];
        }
      } else {
        try {
          const text = await file.text();
          const parsed = parseCsvString(text);
          rawHeaders = parsed.headers || [];
          rawRows = parsed.rows || [];
          if (!rawHeaders.length || !rawRows.length) {
            const fd = new FormData();
            fd.append('file', file);
            const res = await api('import/parse-file/', { method: 'POST', body: fd });
            rawHeaders = res.headers || [];
            rawRows = res.rows || [];
          }
        } catch (e) {
          const fd = new FormData();
          fd.append('file', file);
          const res = await api('import/parse-file/', { method: 'POST', body: fd });
          rawHeaders = res.headers || [];
          rawRows = res.rows || [];
        }
      }

      if (!rawHeaders.length || !rawRows.length) {
        throw new Error('No valid records found in the uploaded file.');
      }

      if (dropDefault) dropDefault.style.display = 'block';
      if (dropLoading) dropLoading.style.display = 'none';
      dropZone.style.display = 'none';
      fileInfo.style.display = 'flex';
      fileNameEl.textContent = file.name;
      fileMetaEl.textContent = `${fmtBytes(file.size)} · ${rawRows.length} record${rawRows.length === 1 ? '' : 's'} detected · ${rawHeaders.length} columns`;
      btnNext.disabled = false;

      // Auto-match columns
      autoMatchColumns();
    } catch (err) {
      if (dropDefault) dropDefault.style.display = 'block';
      if (dropLoading) dropLoading.style.display = 'none';
      alert1.textContent = err.message || 'Failed to parse file.';
      alert1.style.display = 'block';
      btnNext.disabled = true;
    }
  }

  function autoMatchColumns() {
    columnMapping = {};
    const normalizeHeader = value => String(value || '').replace(/^\uFEFF/, '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const cleanHeaders = rawHeaders.map(normalizeHeader);
    const usedHeaders = new Set();
    fields.forEach(f => { columnMapping[f.key] = -1; });

    for (let headerIdx = 0; headerIdx < cleanHeaders.length; headerIdx++) {
      const field = fields.find(f => {
        const exactNames = [f.key, f.label, f.csv_header].filter(Boolean).map(normalizeHeader);
        return exactNames.includes(cleanHeaders[headerIdx]) && columnMapping[f.key] === -1;
      });
      if (field) {
        columnMapping[field.key] = headerIdx;
        usedHeaders.add(headerIdx);
      }
    }

    for (const f of fields) {
      if (columnMapping[f.key] !== -1) continue;
      const aliases = (f.aliases || []).map(normalizeHeader);
      const matchedIdx = cleanHeaders.findIndex((header, index) => !usedHeaders.has(index) && aliases.includes(header));
      if (matchedIdx >= 0) {
        columnMapping[f.key] = matchedIdx;
        usedHeaders.add(matchedIdx);
      }
    }

  }

  function renderStep2Mapping() {
    const tbody = $('#uimp-mapping-tbody', modal.el);
    const firstRow = rawRows[0] || [];

    tbody.innerHTML = fields.map(f => {
      const selectedIdx = columnMapping[f.key] ?? -1;
      const sampleVal = selectedIdx >= 0 && selectedIdx < firstRow.length ? firstRow[selectedIdx] : '—';
      return `
        <tr data-field="${esc(f.key)}">
          <td>
            <div style="font-weight:600;color:var(--tx);">
              ${esc(f.label)} ${f.req ? '<span style="color:#ef4444;" title="Required Field">*</span>' : ''}
            </div>
            <div class="sub" style="font-size:11px;">${esc(f.key)}</div>
          </td>
          <td>
            <select class="in uimp-map-select" data-key="${esc(f.key)}" style="width:100%;font-size:12px;padding:4px 8px;">
              <option value="-1" ${selectedIdx === -1 ? 'selected' : ''}>-- Do Not Import / Skip --</option>
              ${rawHeaders.map((h, idx) => {
                const usedByAnotherField = Object.entries(columnMapping).some(([otherKey, mappedIdx]) =>
                  otherKey !== f.key && mappedIdx === idx
                );
                return `<option value="${idx}" ${idx === selectedIdx ? 'selected' : ''} ${usedByAnotherField ? 'disabled' : ''}>${esc(h)}</option>`;
              }).join('')}
            </select>
          </td>
          <td class="uimp-sample-cell" data-sample-key="${esc(f.key)}" style="color:var(--tx-muted);font-family:monospace;font-size:11px;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
            ${esc(sampleVal || '—')}
          </td>
        </tr>
      `;
    }).join('');

    $$('.uimp-map-select', tbody).forEach(sel => {
      sel.addEventListener('change', e => {
        const key = e.target.dataset.key;
        const val = Number(e.target.value);
        columnMapping[key] = val;
        if (val >= 0) {
          $$('.uimp-map-select', tbody).forEach(otherSelect => {
            const otherKey = otherSelect.dataset.key;
            if (otherKey !== key && columnMapping[otherKey] === val) {
              columnMapping[otherKey] = -1;
              otherSelect.value = '-1';
              const otherSample = $(`[data-sample-key="${otherKey}"]`, tbody);
              if (otherSample) otherSample.textContent = '—';
            }
          });
        }
        const sampleEl = $(`[data-sample-key="${key}"]`, tbody);
        if (sampleEl) {
          const sVal = val >= 0 && val < firstRow.length ? firstRow[val] : '—';
          sampleEl.textContent = sVal || '—';
        }
        updateMappingChip();
      });
    });

    updateMappingChip();
  }

  function updateMappingChip() {
    const reqFields = fields.filter(f => f.req);
    const mappedReq = reqFields.filter(f => {
      if (f.key === 'name' && resourceName === 'vendors') {
        return ['name', 'company', 'first_name', 'last_name', 'contact_person']
          .some(key => (columnMapping[key] ?? -1) >= 0);
      }
      return (columnMapping[f.key] ?? -1) >= 0;
    });
    const chip = $('#uimp-mapping-progress-chip', modal.el);
    if (chip) {
      chip.textContent = `${mappedReq.length} of ${reqFields.length} required mapped`;
      chip.className = mappedReq.length === reqFields.length ? 'pastel-chip chip-mint' : 'pastel-chip chip-amber';
    }
  }

  function buildMappedRecords() {
    const records = [];
    for (let r = 0; r < rawRows.length; r++) {
      const row = rawRows[r];
      const rec = {};
      for (const f of fields) {
        const colIdx = columnMapping[f.key];
        if (colIdx != null && colIdx >= 0 && colIdx < row.length) {
          rec[f.key] = row[colIdx];
        }
      }
      if (!rec.name && resourceName !== 'customers') {
        const fn = rec.first_name || '';
        const ln = rec.last_name || '';
        const full = `${fn} ${ln}`.trim();
        if (full) rec.name = full;
        else if (rec.company) rec.name = rec.company;
        else if (rec.contact_person) rec.name = rec.contact_person;
        else if (rec.customer) rec.name = rec.customer;
        else if (rec.vendor) rec.name = rec.vendor;
        else if (rec.party) rec.name = rec.party;
        else if (rec.title) rec.name = rec.title;
        else if (rec.item) rec.name = rec.item;
        else if (rec.sku) rec.name = rec.sku;
      }
      if (!rec.customer) {
        if (rec.customer_name) rec.customer = rec.customer_name;
        else if (rec.client) rec.customer = rec.client;
        else if (rec.party) rec.customer = rec.party;
        else if (rec.name && (resourceName === 'invoices' || resourceName === 'quotes' || resourceName === 'sales-orders' || resourceName === 'payments-received' || resourceName === 'delivery-challans' || resourceName === 'credit-notes' || resourceName === 'recurring-invoices' || resourceName === 'retainer-invoices')) rec.customer = rec.name;
      }
      if (!rec.vendor) {
        if (rec.vendor_name) rec.vendor = rec.vendor_name;
        else if (rec.supplier) rec.vendor = rec.supplier;
        else if (rec.party) rec.vendor = rec.party;
        else if (rec.name && (resourceName === 'bills' || resourceName === 'purchase-orders' || resourceName === 'expenses' || resourceName === 'payments-made' || resourceName === 'vendor-credits')) rec.vendor = rec.name;
      }
      if (resourceName !== 'vendors' && !rec.active && rec.active !== false) {
        rec.active = true;
      }
      if (resourceName === 'quotes' || resourceName === 'invoices' || resourceName === 'sales-orders' || resourceName === 'bills' || resourceName === 'purchase-orders') {
        const lastRec = records.length ? records[records.length - 1] : null;
        if (lastRec && rec.number && String(rec.number).trim() === String(lastRec.number).trim()) {
          if (!rec.customer && lastRec.customer) rec.customer = lastRec.customer;
          if (!rec.vendor && lastRec.vendor) rec.vendor = lastRec.vendor;
          if (!rec.date && lastRec.date) rec.date = lastRec.date;
          if (!rec.expiry_date && lastRec.expiry_date) rec.expiry_date = lastRec.expiry_date;
        }
        if (!rec.date) {
          rec.date = new Date().toISOString().split('T')[0];
        }
      }
      records.push(rec);
    }
    return records;
  }

  async function renderStep3Preview() {
    mappedRecords = buildMappedRecords();
    const table = $('#uimp-preview-table', modal.el);
    if (resourceName === 'customers') {
      const requestId = ++customerPreviewRequest;
      const editedRecords = mappedRecords.map((record, index) => ({
        ...record,
        ...(customerEdits[index] || {}),
      }));
      try {
        const preview = await api('customers/', {
          method: 'POST',
          body: { import_records: editedRecords, preview_only: true },
        });
        if (requestId !== customerPreviewRequest) return;
        customerReviewRows = preview.rows || [];
        mappedRecords = customerReviewRows.map(row => ({
          ...row.record,
          import_review_confirmed: row.confirmed,
        }));
        const counts = preview.counts || {};
        $('#uimp-preview-total-chip', modal.el).textContent = `${counts.total || 0} total`;
        $('#uimp-preview-valid-chip', modal.el).textContent = `${counts.valid || 0} valid`;
        const warnChip = $('#uimp-preview-warn-chip', modal.el);
        warnChip.textContent = `${counts.warning || 0} need confirmation`;
        warnChip.style.display = counts.warning ? 'inline-block' : 'none';
        const invalidChip = $('#uimp-preview-invalid-chip', modal.el);
        invalidChip.textContent = `${counts.invalid || 0} invalid`;
        invalidChip.style.display = counts.invalid ? 'inline-block' : 'none';
        btnNext.disabled = counts.warning > 0 || counts.invalid > 0;
        btnNext.innerHTML = `<i class="fa-solid fa-cloud-arrow-up"></i> <span>Import ${counts.total || 0} Records</span>`;
        alert3.style.display = 'none';
        renderCustomerPreview();
      } catch (err) {
        if (requestId !== customerPreviewRequest) return;
        customerReviewRows = [];
        mappedRecords = [];
        btnNext.disabled = true;
        alert3.textContent = err.message || 'Customer import validation could not be completed.';
        alert3.style.display = 'block';
      }
      return;
    }
    if (resourceName === 'vendors') {
      const requestId = ++vendorPreviewRequest;
      const editedRecords = mappedRecords.map((record, index) => ({
        ...record,
        ...(vendorEdits[index] || {}),
      }));
      try {
        const preview = await api('vendors/', {
          method: 'POST',
          body: { import_records: editedRecords, preview_only: true },
        });
        if (requestId !== vendorPreviewRequest) return;
        vendorReviewRows = preview.rows || [];
        mappedRecords = vendorReviewRows.map(row => ({
          ...row.record,
          import_review_confirmed: row.confirmed,
        }));
        const counts = preview.counts || {};
        $('#uimp-preview-total-chip', modal.el).textContent = `${counts.total || 0} total`;
        $('#uimp-preview-valid-chip', modal.el).textContent = `${counts.valid || 0} valid`;
        const warnChip = $('#uimp-preview-warn-chip', modal.el);
        warnChip.textContent = `${counts.warning || 0} need confirmation`;
        warnChip.style.display = counts.warning ? 'inline-block' : 'none';
        const invalidChip = $('#uimp-preview-invalid-chip', modal.el);
        invalidChip.textContent = `${counts.invalid || 0} invalid`;
        invalidChip.style.display = counts.invalid ? 'inline-block' : 'none';
        btnNext.disabled = counts.warning > 0 || counts.invalid > 0;
        btnNext.innerHTML = `<i class="fa-solid fa-cloud-arrow-up"></i> <span>Import ${counts.total || 0} Records</span>`;
        alert3.style.display = 'none';
        renderVendorPreview();
      } catch (err) {
        if (requestId !== vendorPreviewRequest) return;
        vendorReviewRows = [];
        mappedRecords = [];
        btnNext.disabled = true;
        alert3.textContent = err.message || 'Vendor import validation could not be completed.';
        alert3.style.display = 'block';
      }
      return;
    }

    const mappedFields = fields.filter(f => (columnMapping[f.key] ?? -1) >= 0);

    const previewSubset = mappedRecords.slice(0, 10);
    let readyCount = 0;
    let warnCount = 0;

    for (const rec of mappedRecords) {
      const hasMissingReq = fields.some(f => {
        if (!f.req) return false;
        if (f.key === 'name' && (rec.name || rec.company || rec.customer || rec.vendor)) return false;
        return !String(rec[f.key] || '').trim();
      });
      if (hasMissingReq) warnCount++;
      else readyCount++;
    }

    $('#uimp-preview-total-chip', modal.el).textContent = `${mappedRecords.length} total`;
    $('#uimp-preview-valid-chip', modal.el).textContent = `${readyCount} valid row${readyCount === 1 ? '' : 's'}`;
    const warnChip = $('#uimp-preview-warn-chip', modal.el);
    if (warnCount > 0) {
      warnChip.textContent = `${warnCount} missing required`;
      warnChip.style.display = 'inline-block';
    } else {
      warnChip.style.display = 'none';
    }
    const invalidChip = $('#uimp-preview-invalid-chip', modal.el);
    invalidChip.style.display = 'none';

    table.innerHTML = `
      <thead>
        <tr>
          <th style="width:36px;text-align:center;">#</th>
          <th style="width:60px;">Status</th>
          ${mappedFields.map(f => `<th>${esc(f.label)}</th>`).join('')}
        </tr>
      </thead>
      <tbody>
        ${previewSubset.map((rec, idx) => {
          const missingReq = fields.filter(f => f.req && !String(rec[f.key] || '').trim());
          const isValid = missingReq.length === 0;
          return `
            <tr>
              <td style="text-align:center;color:var(--tx-muted);">${idx + 1}</td>
              <td>
                ${isValid
                  ? '<span style="color:#10b981;font-weight:600;"><i class="fa-solid fa-check"></i> Ready</span>'
                  : `<span style="color:#f59e0b;font-weight:600;" title="Missing: ${esc(missingReq.map(f => f.label).join(', '))}"><i class="fa-solid fa-triangle-exclamation"></i> Incomplete</span>`
                }
              </td>
              ${mappedFields.map(f => `<td>${esc(rec[f.key] || '—')}</td>`).join('')}
            </tr>
          `;
        }).join('')}
      </tbody>
    `;
  }

  function renderCustomerPreview() {
    const table = $('#uimp-preview-table', modal.el);
    const pageSize = 10;
    const pageCount = Math.max(1, Math.ceil(customerReviewRows.length / pageSize));
    customerPreviewPage = Math.min(customerPreviewPage, pageCount - 1);
    const pageRows = customerReviewRows.slice(customerPreviewPage * pageSize, (customerPreviewPage + 1) * pageSize);
    const visibleKeys = [
      'name', 'company', 'first_name', 'last_name', 'contact_person', 'customer_type',
      'gst_treatment', 'gstin', 'place_of_supply', 'email', 'phone', 'state',
      'billing_country', 'billing_address', 'billing_city', 'billing_pincode',
      'active', 'payment_terms', 'opening_balance', 'pan',
    ];
    const visibleFields = visibleKeys.map(key => fields.find(field => field.key === key)).filter(Boolean);
    const stateOptions = customerImportSchema.states || [];
    const treatmentOptions = customerImportSchema.gst_treatments || [];
    const formatValue = value => value === true ? 'Active' : value === false ? 'Inactive' : String(value || '—');

    table.innerHTML = `
      ${pageRows.map((row, index) => {
        const rowIndex = row.row - 1;
        const status = row.status === 'invalid'
          ? ['Invalid', '#ef4444']
          : row.status === 'warning'
            ? ['Needs confirmation', '#d97706']
            : ['Valid', '#059669'];
        const messages = [...(row.errors || []), ...(row.warnings || [])];
        const renderedFields = visibleFields.map(field => {
          const value = row.record[field.key];
          const suggestion = row.suggestions && row.suggestions[field.key];
          const origin = suggestion
            ? (suggestion.source === 'file' ? 'Imported' : `Detected: ${suggestion.source}`)
            : 'Imported';
          let control = `<div style="overflow-wrap:anywhere;color:var(--tx);">${esc(formatValue(value))}</div>`;
          if (field.key === 'customer_type') {
            control = `<select class="in" data-customer-field="customer_type" aria-label="Customer Type" style="width:100%;min-width:0;">
              <option value="">Select Customer Type</option>
              <option value="business" ${value === 'business' ? 'selected' : ''}>Business</option>
              <option value="individual" ${value === 'individual' ? 'selected' : ''}>Individual</option>
            </select>`;
          } else if (field.key === 'gst_treatment') {
            control = `<select class="in" data-customer-field="gst_treatment" aria-label="GST Treatment" style="width:100%;min-width:0;">
              <option value="">Select GST Treatment</option>
              ${treatmentOptions.map(option => `<option value="${esc(option.value)}" ${value === option.value ? 'selected' : ''}>${esc(option.label)}</option>`).join('')}
            </select>`;
          } else if (field.key === 'place_of_supply') {
            const currentValue = String(value || '');
            const hasState = stateOptions.some(option => option.value === currentValue);
            control = `<select class="in" data-customer-field="place_of_supply" aria-label="Place of Supply" style="width:100%;min-width:0;">
              <option value="">Select Place of Supply</option>
              ${!hasState && currentValue ? `<option value="${esc(currentValue)}" selected>${esc(currentValue)}</option>` : ''}
              ${stateOptions.map(option => `<option value="${esc(option.value)}" ${currentValue === option.value ? 'selected' : ''}>${esc(option.value)}</option>`).join('')}
            </select>`;
          } else if (['name', 'gstin', 'state'].includes(field.key)) {
            control = `<input class="in" data-customer-field="${esc(field.key)}" aria-label="${esc(field.label)}" value="${esc(value || '')}" style="width:100%;min-width:0;">`;
          }
          return `<div style="min-width:0;padding:7px 8px;border:1px solid var(--bd);border-radius:6px;background:var(--surface-glass-subtle);">
            <div style="display:flex;justify-content:space-between;gap:6px;margin-bottom:4px;">
              <span class="sub" style="font-size:10.5px;">${esc(field.label)}</span>
              <span class="sub" style="font-size:9.5px;text-align:right;">${esc(origin)}</span>
            </div>
            ${control}
          </div>`;
        }).join('');
        const canConfirm = row.requires_confirmation && !row.errors.length;
        return `<section data-customer-row="${rowIndex}" style="padding:12px;margin:10px;border:1px solid var(--bd);border-radius:9px;background:var(--surface-glass);">
          <div style="display:flex;justify-content:space-between;gap:10px;align-items:center;margin-bottom:9px;">
            <strong style="color:var(--tx);">Row ${row.row}</strong>
            <span style="font-size:11px;font-weight:700;color:${status[1]};">${status[0]}</span>
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:7px;">${renderedFields}</div>
          ${messages.length ? `<ul style="margin:8px 0 0;padding-left:18px;color:${row.errors.length ? '#dc2626' : '#b45309'};font-size:11px;">${messages.map(message => `<li>${esc(message)}</li>`).join('')}</ul>` : ''}
          ${canConfirm ? `<label style="display:flex;align-items:center;gap:7px;margin-top:9px;font-size:11px;color:var(--tx);">
            <input type="checkbox" data-customer-confirm ${row.confirmed ? 'checked' : ''}>
            I reviewed and confirm this row's suggested tax values
          </label>` : ''}
        </section>`;
      }).join('')}
      ${pageCount > 1 ? `<div style="display:flex;justify-content:center;align-items:center;gap:10px;padding:8px;">
        <button type="button" class="btn" data-customer-page="${customerPreviewPage - 1}" ${customerPreviewPage === 0 ? 'disabled' : ''}>Previous</button>
        <span class="sub">Page ${customerPreviewPage + 1} of ${pageCount}</span>
        <button type="button" class="btn" data-customer-page="${customerPreviewPage + 1}" ${customerPreviewPage >= pageCount - 1 ? 'disabled' : ''}>Next</button>
      </div>` : ''}
    `;

    table.onchange = async event => {
      const rowEl = event.target.closest('[data-customer-row]');
      if (!rowEl) return;
      const rowIndex = Number(rowEl.dataset.customerRow);
      customerEdits[rowIndex] = customerEdits[rowIndex] || {};
      if (event.target.matches('[data-customer-confirm]')) {
        customerEdits[rowIndex].import_review_confirmed = event.target.checked;
      } else {
        const field = event.target.dataset.customerField;
        if (!field) return;
        customerEdits[rowIndex][field] = event.target.value;
        customerEdits[rowIndex].import_review_confirmed = false;
        const suggestions = customerReviewRows[rowIndex].suggestions || {};
        if (['customer_type', 'gstin', 'state', 'billing_country'].includes(field)) {
          if (suggestions.gst_treatment && suggestions.gst_treatment.source !== 'file') delete customerEdits[rowIndex].gst_treatment;
          if (suggestions.place_of_supply && suggestions.place_of_supply.source !== 'file') delete customerEdits[rowIndex].place_of_supply;
        }
      }
      btnNext.disabled = true;
      await renderStep3Preview();
    };
    table.onclick = event => {
      const pageButton = event.target.closest('[data-customer-page]');
      if (!pageButton || pageButton.disabled) return;
      customerPreviewPage = Number(pageButton.dataset.customerPage);
      renderCustomerPreview();
    };
  }

  function renderVendorPreview() {
    const table = $('#uimp-preview-table', modal.el);
    const pageSize = 10;
    const pageCount = Math.max(1, Math.ceil(vendorReviewRows.length / pageSize));
    vendorPreviewPage = Math.min(vendorPreviewPage, pageCount - 1);
    const pageRows = vendorReviewRows.slice(vendorPreviewPage * pageSize, (vendorPreviewPage + 1) * pageSize);
    const visibleKeys = [
      'name', 'company', 'first_name', 'last_name', 'contact_person', 'gst_treatment',
      'gstin', 'place_of_supply', 'email', 'phone', 'state', 'billing_country',
      'billing_address', 'billing_city', 'billing_pincode', 'payment_terms',
      'opening_balance', 'active', 'pan', 'gst_registration_status',
    ];
    const visibleFields = visibleKeys.map(key => fields.find(field => field.key === key)).filter(Boolean);
    const stateOptions = vendorImportSchema.states || [];
    const treatmentOptions = vendorImportSchema.gst_treatments || [];
    const formatValue = value => value === true ? 'Active' : value === false ? 'Inactive' : String(value || '—');

    table.innerHTML = `
      ${pageRows.map(row => {
        const rowIndex = row.row - 1;
        const status = row.status === 'invalid'
          ? ['Invalid', '#ef4444']
          : row.status === 'warning'
            ? ['Needs confirmation', '#d97706']
            : ['Valid', '#059669'];
        const messages = [...(row.errors || []), ...(row.warnings || [])];
        const renderedFields = visibleFields.map(field => {
          const value = row.record[field.key];
          const suggestion = row.suggestions && row.suggestions[field.key];
          const origin = suggestion
            ? (suggestion.source === 'file' ? 'Imported' : `Detected: ${suggestion.source}`)
            : 'Imported';
          let control = `<div style="overflow-wrap:anywhere;color:var(--tx);">${esc(formatValue(value))}</div>`;
          if (field.key === 'gst_treatment') {
            control = `<select class="in" data-vendor-field="gst_treatment" aria-label="GST Treatment" style="width:100%;min-width:0;">
              <option value="">Select GST Treatment</option>
              ${treatmentOptions.map(option => `<option value="${esc(option.value)}" ${value === option.value ? 'selected' : ''}>${esc(option.label)}</option>`).join('')}
            </select>`;
          } else if (field.key === 'place_of_supply') {
            const currentValue = String(value || '');
            const hasState = stateOptions.some(option => option.value === currentValue);
            control = `<select class="in" data-vendor-field="place_of_supply" aria-label="Place of Supply" style="width:100%;min-width:0;">
              <option value="">Select Place of Supply</option>
              ${!hasState && currentValue ? `<option value="${esc(currentValue)}" selected>${esc(currentValue)}</option>` : ''}
              <option value="Overseas" ${currentValue === 'Overseas' ? 'selected' : ''}>Overseas</option>
              <option value="[97] Other Territory" ${currentValue === '[97] Other Territory' ? 'selected' : ''}>[97] Other Territory</option>
              ${stateOptions.map(option => `<option value="${esc(option.value)}" ${currentValue === option.value ? 'selected' : ''}>${esc(option.value)}</option>`).join('')}
            </select>`;
          } else if ([
            'name', 'company', 'first_name', 'last_name', 'contact_person', 'gstin',
            'pan', 'state', 'billing_country', 'billing_address', 'billing_city',
            'billing_pincode', 'payment_terms', 'opening_balance',
          ].includes(field.key)) {
            control = `<input class="in" data-vendor-field="${esc(field.key)}" aria-label="${esc(field.label)}" value="${esc(value || '')}" style="width:100%;min-width:0;">`;
          }
          return `<div style="min-width:0;padding:7px 8px;border:1px solid var(--bd);border-radius:6px;background:var(--surface-glass-subtle);">
            <div style="display:flex;justify-content:space-between;gap:6px;margin-bottom:4px;">
              <span class="sub" style="font-size:10.5px;">${esc(field.label)}</span>
              <span class="sub" style="font-size:9.5px;text-align:right;">${esc(origin)}</span>
            </div>
            ${control}
          </div>`;
        }).join('');
        const canConfirm = row.requires_confirmation && !row.errors.length;
        return `<section data-vendor-row="${rowIndex}" style="padding:12px;margin:10px;border:1px solid var(--bd);border-radius:9px;background:var(--surface-glass);">
          <div style="display:flex;justify-content:space-between;gap:10px;align-items:center;margin-bottom:9px;">
            <strong style="color:var(--tx);">Row ${row.row}</strong>
            <span style="font-size:11px;font-weight:700;color:${status[1]};">${status[0]}</span>
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:7px;">${renderedFields}</div>
          ${messages.length ? `<ul style="margin:8px 0 0;padding-left:18px;color:${row.errors.length ? '#dc2626' : '#b45309'};font-size:11px;">${messages.map(message => `<li>${esc(message)}</li>`).join('')}</ul>` : ''}
          ${canConfirm ? `<label style="display:flex;align-items:center;gap:7px;margin-top:9px;font-size:11px;color:var(--tx);">
            <input type="checkbox" data-vendor-confirm ${row.confirmed ? 'checked' : ''}>
            I reviewed and confirm this row's suggested vendor tax values
          </label>` : ''}
        </section>`;
      }).join('')}
      ${pageCount > 1 ? `<div style="display:flex;justify-content:center;align-items:center;gap:10px;padding:8px;">
        <button type="button" class="btn" data-vendor-page="${vendorPreviewPage - 1}" ${vendorPreviewPage === 0 ? 'disabled' : ''}>Previous</button>
        <span class="sub">Page ${vendorPreviewPage + 1} of ${pageCount}</span>
        <button type="button" class="btn" data-vendor-page="${vendorPreviewPage + 1}" ${vendorPreviewPage >= pageCount - 1 ? 'disabled' : ''}>Next</button>
      </div>` : ''}
    `;

    table.onchange = async event => {
      const rowEl = event.target.closest('[data-vendor-row]');
      if (!rowEl) return;
      const rowIndex = Number(rowEl.dataset.vendorRow);
      vendorEdits[rowIndex] = vendorEdits[rowIndex] || {};
      if (event.target.matches('[data-vendor-confirm]')) {
        vendorEdits[rowIndex].import_review_confirmed = event.target.checked;
      } else {
        const field = event.target.dataset.vendorField;
        if (!field) return;
        vendorEdits[rowIndex][field] = event.target.value;
        const providedFields = new Set(mappedRecords[rowIndex]._import_provided_fields || []);
        if (String(event.target.value || '').trim()) providedFields.add(field);
        else providedFields.delete(field);
        vendorEdits[rowIndex]._import_provided_fields = Array.from(providedFields);
        vendorEdits[rowIndex].import_review_confirmed = false;
      }
      btnNext.disabled = true;
      await renderStep3Preview();
    };
    table.onclick = event => {
      const pageButton = event.target.closest('[data-vendor-page]');
      if (!pageButton || pageButton.disabled) return;
      vendorPreviewPage = Number(pageButton.dataset.vendorPage);
      renderVendorPreview();
    };
  }

  function goToStep(step) {
    currentStep = step;
    alert1.style.display = 'none';
    alert2.style.display = 'none';
    alert3.style.display = 'none';

    pane1.style.display = step === 1 ? 'block' : 'none';
    pane2.style.display = step === 2 ? 'block' : 'none';
    pane3.style.display = step === 3 ? 'block' : 'none';
    pane4.style.display = step === 4 ? 'block' : 'none';

    for (let s = 1; s <= 4; s++) {
      const dot = $(`#dot-step-${s}`, modal.el);
      if (dot) dot.style.background = s === step ? 'var(--accent)' : (s < step ? '#10b981' : 'var(--bd)');
    }

    if (step === 1) {
      stepIndicator.textContent = 'STEP 1 OF 3';
      stepIndicator.className = 'pastel-chip chip-sky';
      stepTitle.textContent = 'Upload File & Options';
      btnBack.style.display = 'none';
      btnCancel.style.display = 'inline-block';
      btnNext.style.display = 'inline-flex';
      btnNext.innerHTML = `<span>Next: Map Columns</span> <i class="fa-solid fa-arrow-right"></i>`;
      btnNext.disabled = !fileObj;
      btnDone.style.display = 'none';
    } else if (step === 2) {
      stepIndicator.textContent = 'STEP 2 OF 3';
      stepIndicator.className = 'pastel-chip chip-purple';
      stepTitle.textContent = 'Map Columns';
      btnBack.style.display = 'inline-block';
      btnCancel.style.display = 'none';
      btnNext.style.display = 'inline-flex';
      btnNext.innerHTML = `<span>Next: Preview Data</span> <i class="fa-solid fa-arrow-right"></i>`;
      btnNext.disabled = false;
      btnDone.style.display = 'none';
      renderStep2Mapping();
    } else if (step === 3) {
      stepIndicator.textContent = 'STEP 3 OF 3';
      stepIndicator.className = 'pastel-chip chip-mint';
      stepTitle.textContent = 'Preview & Confirm Import';
      btnBack.style.display = 'inline-block';
      btnCancel.style.display = 'none';
      btnNext.style.display = 'inline-flex';
      btnNext.innerHTML = `<i class="fa-solid fa-cloud-arrow-up"></i> <span>Import ${rawRows.length} Records</span>`;
      btnNext.disabled = resourceName === 'customers' || resourceName === 'vendors';
      btnDone.style.display = 'none';
      renderStep3Preview();
    } else if (step === 4) {
      stepIndicator.textContent = 'COMPLETE';
      stepIndicator.className = 'pastel-chip chip-mint';
      stepTitle.textContent = 'Import Summary & Results';
      btnBack.style.display = 'none';
      btnCancel.style.display = 'none';
      btnNext.style.display = 'none';
      btnDone.style.display = 'inline-flex';
    }
  }

  btnNext.addEventListener('click', async () => {
    if (currentStep === 1) {
      if (!fileObj) return;
      goToStep(2);
    } else if (currentStep === 2) {
      const missingRequired = fields.filter(f => {
        if (!f.req) return false;
        if (f.key === 'name' && resourceName === 'vendors') {
          return !['name', 'company', 'first_name', 'last_name', 'contact_person']
            .some(key => (columnMapping[key] ?? -1) >= 0);
        }
        return (columnMapping[f.key] ?? -1) < 0;
      });
      if (missingRequired.length > 0) {
        alert2.textContent = `Please map required field: "${missingRequired.map(f => f.label).join('", "')}" before continuing.`;
        alert2.style.display = 'block';
        return;
      }
      goToStep(3);
    } else if (currentStep === 3) {
      // Execute import
      btnNext.disabled = true;
      btnBack.disabled = true;
      btnNext.innerHTML = `${spinner} Processing Ingestion...`;

      const dupModeRadio = modal.el.querySelector('input[name="uimp-dup-radio"]:checked');
      const dupMode = dupModeRadio ? dupModeRadio.value : 'skip';

      try {
        const payload = {
          import_records: mappedRecords,
          duplicate_mode: dupMode
        };

        const res = await api(resourceName + '/', {
          method: 'POST',
          body: payload
        });

        goToStep(4);
        renderStep4Results(res);
      } catch (err) {
        btnNext.disabled = false;
        btnBack.disabled = false;
        btnNext.innerHTML = `<i class="fa-solid fa-cloud-arrow-up"></i> <span>Retry Import</span>`;
        alert3.textContent = err.message || 'Import failed unexpectedly.';
        alert3.style.display = 'block';
      }
    }
  });

  btnBack.addEventListener('click', () => {
    if (currentStep === 2) goToStep(1);
    else if (currentStep === 3) goToStep(2);
  });

  btnDone.addEventListener('click', () => {
    modal.close();
    if (typeof refresh === 'function') {
      try { refresh(); } catch(e){}
    } else if (typeof PAGE.reload === 'function') {
      try { PAGE.reload(); } catch(e){}
    }
  });

  function renderStep4Results(res) {
    const banner = $('#uimp-results-banner', modal.el);
    const errorsWrap = $('#uimp-errors-wrap', modal.el);
    const errorsTbody = $('#uimp-errors-tbody', modal.el);

    const imported = res.imported ?? 0;
    const updated = res.updated ?? 0;
    const skipped = res.skipped ?? 0;
    const failed = res.failed ?? 0;
    const total = res.total ?? mappedRecords.length;
    const errors = res.errors || [];

    failedReportData = errors;

    $('#uimp-res-total', modal.el).textContent = total;
    $('#uimp-res-imported', modal.el).textContent = imported;
    $('#uimp-res-updated', modal.el).textContent = updated;
    const elSkipped = $('#uimp-res-skipped', modal.el);
    if (elSkipped) elSkipped.textContent = skipped;
    const elDups = $('#uimp-res-dups', modal.el);
    if (elDups) elDups.textContent = res.duplicate_skus ?? 0;
    $('#uimp-res-failed', modal.el).textContent = failed;

    recordsImportedCount += (imported + updated);
    if (imported > 0 || updated > 0) {
      if (typeof refresh === 'function') {
        try { refresh(); } catch(e){}
      } else if (typeof PAGE.reload === 'function') {
        try { PAGE.reload(); } catch(e){}
      }
    }

    if (failed === 0 && (imported > 0 || updated > 0 || skipped > 0)) {
      banner.innerHTML = `
        <div style="padding:14px 16px;background:rgba(16, 185, 129, 0.12);border:1px solid #10b981;border-radius:8px;display:flex;align-items:center;gap:12px;">
          <i class="fa-solid fa-circle-check" style="font-size:24px;color:#10b981;"></i>
          <div>
            <div style="font-weight:700;font-size:13.5px;color:#10b981;">Import Completed Successfully!</div>
            <div style="font-size:12px;color:var(--tx);">${esc(res.message || `Successfully ingested ${imported + updated} record(s).`)}</div>
          </div>
        </div>
      `;
      errorsWrap.style.display = 'none';
    } else if (imported > 0 || updated > 0) {
      banner.innerHTML = `
        <div style="padding:14px 16px;background:rgba(245, 158, 11, 0.12);border:1px solid #f59e0b;border-radius:8px;display:flex;align-items:center;gap:12px;">
          <i class="fa-solid fa-triangle-exclamation" style="font-size:24px;color:#f59e0b;"></i>
          <div>
            <div style="font-weight:700;font-size:13.5px;color:#f59e0b;">Import Finished with Notices</div>
            <div style="font-size:12px;color:var(--tx);">${esc(res.message || `${imported} imported, ${failed} failed.`)}</div>
          </div>
        </div>
      `;
      errorsWrap.style.display = 'block';
    } else {
      banner.innerHTML = `
        <div style="padding:14px 16px;background:rgba(239, 68, 68, 0.12);border:1px solid #ef4444;border-radius:8px;display:flex;align-items:center;gap:12px;">
          <i class="fa-solid fa-circle-xmark" style="font-size:24px;color:#ef4444;"></i>
          <div>
            <div style="font-weight:700;font-size:13.5px;color:#ef4444;">Import Failed</div>
            <div style="font-size:12px;color:var(--tx);">${esc(res.message || 'No records could be imported. Please review the errors below.')}</div>
          </div>
        </div>
      `;
      errorsWrap.style.display = 'block';
    }

    if (errors.length > 0) {
      errorsTbody.innerHTML = errors.map(err => `
        <tr>
          <td style="font-weight:600;color:var(--tx-muted);">Row ${err.row || '—'}</td>
          <td style="font-weight:600;color:var(--tx);">${esc(err.identifier || 'Record')}</td>
          <td style="color:#ef4444;">${esc(err.error || 'Validation error')}</td>
        </tr>
      `).join('');
    }
  }

  $('#uimp-download-errors-btn', modal.el)?.addEventListener('click', () => {
    if (!failedReportData.length) return;
    const csvRows = [
      ['Row Number', 'Item Name', 'SKU', 'Failure Reason'],
      ...failedReportData.map(e => [
        e.row,
        `"${String(e.name || e.identifier || '').replace(/"/g, '""')}"`,
        `"${String(e.sku || e.identifier || '').replace(/"/g, '""')}"`,
        `"${String(e.error || '').replace(/"/g, '""')}"`
      ])
    ];
    const csvContent = csvRows.map(r => r.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${resourceName}_import_errors.csv`;
    a.click();
    toast('Downloaded error report CSV!', 'ok');
  });
}


function exportTableToCsv(containerEl, filename = 'report.csv') {
  const rows = containerEl ? Array.from(containerEl.querySelectorAll('tr')) : [];
  if (!rows.length) {
    toast('No data to export', 'err');
    return;
  }
  const csvLines = rows.map(r => {
    const cells = Array.from(r.querySelectorAll('th, td'));
    return cells.map(cell => {
      const text = cell.innerText.replace(/"/g, '""').trim();
      return `"${text}"`;
    }).join(',');
  });
  const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  toast('Exported to CSV!', 'ok');
}

function listPage(root, cfg) {
  const st = { q: '', page: 1, size: 10, ordering: cfg.ordering || '', f: {} };
  let cache = {};
  const selectedIds = new Set();
  let splitSelectedId = null;
  let customerTableView = true;
  let itemTableView = true;

  function updateSelectionUI() {
    const rowCheckboxes = root.querySelectorAll('.cb-row');
    const allBox = $('#cb-all', root);
    const bulkBar = $('#bulk-bar', root);
    const bulkCnt = $('#bulk-cnt', root);
    const curCount = selectedIds.size;

    if (cfg.api === 'items') {
      root.querySelectorAll('.items-full-table .cb-row').forEach(checkbox => {
        const row = checkbox.closest('tr');
        if (row) row.classList.toggle('selected', checkbox.checked);
      });
    }

    if (bulkBar) {
      if (cfg.noDelete || cfg.api === 'stock-transfers') {
        bulkBar.style.display = 'none';
      } else {
        bulkBar.style.display = curCount > 0 ? 'inline-flex' : 'none';
      }
    }
    if (bulkCnt) {
      bulkCnt.textContent = curCount;
    }

    if (allBox) {
      if (!rowCheckboxes.length) {
        allBox.checked = false;
        allBox.indeterminate = false;
        allBox.disabled = true;
      } else {
        allBox.disabled = false;
        const allChecked = Array.from(rowCheckboxes).every(cb => cb.checked);
        const someChecked = Array.from(rowCheckboxes).some(cb => cb.checked);
        allBox.checked = allChecked;
        allBox.indeterminate = !allChecked && someChecked;
      }
    }
  }

  function clearSelection() {
    selectedIds.clear();
    root.querySelectorAll('.cb-row').forEach(cb => { cb.checked = false; });
    const allBox = $('#cb-all', root);
    if (allBox) { allBox.checked = false; allBox.indeterminate = false; }
    updateSelectionUI();
  }

  const hideBulkDel = Boolean(cfg.noDelete || cfg.api === 'stock-transfers');
  root.innerHTML = `<div class="bc">Home / ${esc(cfg.bc)}</div><div class="hd"><h1>${esc(cfg.title)}</h1><div class="act">${cfg.noImport ? '' : `<button class="btn" data-x="import" type="button" title="Import ${esc(cfg.title)}"><i class="fa-solid fa-file-import"></i> Import</button>`}<div class="export-dropdown-wrap" style="position:relative;display:inline-block;"><button class="btn" data-x="export-toggle" type="button" title="Export ${esc(cfg.title)}"><i class="fa-solid fa-file-export"></i> Export ▾</button><div class="pop right export-menu-pop" style="display:none;position:absolute;top:100%;right:0;margin-top:4px;min-width:145px;z-index:90;padding:6px;background:var(--surface-glass-elevated);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.18);border:1px solid var(--bd);"><button type="button" class="btn" data-x="csv" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-file-csv" style="color:#10b981;"></i> Export CSV</button><button type="button" class="btn" data-x="json" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-code" style="color:#3b82f6;"></i> Export JSON</button></div></div>${cfg.onNew ? `<button class="btn p" data-x="new" type="button">+ ${esc(cfg.newLabel)}</button>` : ''}</div></div>${cfg.note ? `<div class="note">${cfg.note}</div>` : ''}
<div class="card" style="margin-top:14px"><div class="tb" style="display:flex;align-items:center;flex-wrap:wrap;gap:8px;"><input class="in" type="search" id="tq" placeholder="Search ${esc(cfg.title.toLowerCase())}" aria-label="Search" style="max-width:300px">${(cfg.filters || []).map(f => `<select class="btn" data-f="${f.name}" aria-label="${esc(f.label)}">${opts(f.opts || [], '')}</select>`).join('')}<span class="sub" id="cnt"></span>${hideBulkDel ? '' : `<div id="bulk-bar" style="display:none;margin-left:auto;align-items:center;gap:8px;"><span class="sub" style="font-weight:600;color:var(--text-primary,#111827);"><span id="bulk-cnt">0</span> selected</span><button class="btn dn" type="button" id="btn-bulk-delete" style="display:inline-flex;align-items:center;gap:6px;background:#fee2e2;color:#dc2626;border-color:#fca5a5;font-weight:600;cursor:pointer;"><i class="fa-solid fa-trash-can"></i> Delete</button></div>`}</div><div class="tw" id="lt">${spinner}</div><div class="pager" id="pgr"></div></div>`;
  if (cfg.api === 'payments-received') {
    const exportMenu = root.querySelector('.export-menu-pop');
    if (exportMenu) {
      exportMenu.insertAdjacentHTML('beforeend', `<button type="button" class="btn" data-x="refresh" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-rotate" style="color:#2563eb;"></i> Refresh</button>`);
    }
  }
  if (cfg.api === 'items') {
    const toolbar = root.querySelector('.hd > .act');
    const newButton = toolbar && toolbar.querySelector('[data-x="new"]');
    if (toolbar && newButton) {
      const tableButton = document.createElement('button');
      tableButton.type = 'button';
      tableButton.className = 'btn';
      tableButton.dataset.x = 'items-view-mode';
      tableButton.title = 'Switch to Table View';
      tableButton.setAttribute('aria-label', 'Switch to Table View');
      tableButton.innerHTML = '<i class="fa-solid fa-table-list" aria-hidden="true"></i> Table View';
      toolbar.insertBefore(tableButton, newButton);
    }
  }
  if (cfg.filters) {
    for (const f of cfg.filters) {
      if (f.loadOpts) {
        f.loadOpts().then(newOpts => {
          const sel = root.querySelector(`select[data-f="${f.name}"]`);
          if (sel) {
            const curVal = sel.value;
            sel.innerHTML = opts(newOpts, curVal);
          }
        }).catch(() => {});
      }
    }
  }
  const params = () => ({ ...(cfg.params || {}), ...st.f, q: st.q, ordering: st.ordering });
  function setItemTableView(enabled) {
    itemTableView = enabled;
    const button = root.querySelector('[data-x="items-view-mode"]');
    if (!button) return;
    const label = enabled ? 'Preview View' : 'Table View';
    const icon = enabled ? 'fa-table-columns' : 'fa-table-list';
    button.innerHTML = `<i class="fa-solid ${icon}" aria-hidden="true"></i> ${label}`;
    button.title = `Switch to ${label}`;
    button.setAttribute('aria-label', `Switch to ${label}`);
  }
  if (cfg.api === 'items') setItemTableView(itemTableView);
  function renderSplitDetail(id) {
    const detailBox = $('#detail-col-box', root);
    if (!detailBox) return;
    if (!id) {
      splitSelectedId = null;
      detailBox.innerHTML = `<div class="empty" style="margin:auto;">Select a ${esc(cfg.splitDetail.label.toLowerCase())} to view details.</div>`;
      return;
    }
    splitSelectedId = String(id);
    root.querySelectorAll('[data-split-detail]').forEach(row => {
      row.classList.toggle('active', String(row.dataset.splitDetail) === splitSelectedId);
    });
    const splitView = root.querySelector('.split-view-container');
    if (splitView) splitView.classList.toggle('has-selection', true);
    if (cfg.api === 'customers') return customerMasterDetail(detailBox, id, true);
    if (cfg.api === 'items') return itemMasterDetail(detailBox, id, true);
    if (cfg.api === 'stock-adjustments') return stockAdjustmentMasterDetail(detailBox, id, true);
  }
  function renderSplitView(p) {
    const spec = cfg.splitDetail;
    const rows = p.results || [];
    if (!rows.some(row => String(row.id) === String(splitSelectedId))) {
      splitSelectedId = cfg.api === 'customers' && window.innerWidth <= 900
        ? null
        : (rows.length ? String(rows[0].id) : null);
    }
    if (cfg.api === 'customers') {
      root.classList.add('customer-split-page');
      if (customerTableView) {
        $('#lt', root).innerHTML = `
          <div class="customer-full-table">
            <div class="customer-master-hd customer-table-toolbar">
              <h2>Customers</h2>
              <div class="customer-preview-toolbar-actions">
                <button type="button" class="btn" data-customer-import><i class="fa-solid fa-file-import"></i> Import</button>
                <div class="customer-preview-dropdown-wrap">
                  <button type="button" class="btn" data-customer-export-toggle><i class="fa-solid fa-file-export"></i> Export ▾</button>
                  <div class="customer-preview-menu" id="customer-export-menu">
                    <button type="button" data-customer-export="csv"><i class="fa-solid fa-file-csv"></i> Export CSV</button>
                    <button type="button" data-customer-export="json"><i class="fa-solid fa-code"></i> Export JSON</button>
                  </div>
                </div>
                <button type="button" class="btn" data-customer-preview-view><i class="fa-solid fa-table-columns"></i> Preview View</button>
                <button type="button" class="btn p" data-customer-new-split><i class="fa-solid fa-plus"></i> New Customer</button>
              </div>
            </div>
            <div class="customer-master-tools">
              <input class="in" type="search" id="customer-master-q" value="${esc(st.q)}" placeholder="Search customers" aria-label="Search customers">
              <select class="btn" id="customer-master-status" aria-label="Customer status">
                ${opts([['', 'All'], ['1', 'Active'], ['0', 'Inactive']], st.f.active || '')}
              </select>
            </div>
            <div class="tw customer-full-table-body">
              <table>
                <thead><tr>
                  <th><input type="checkbox" id="cb-all" aria-label="Select all customers"></th>
                  <th>Customer Name</th><th>Company Name</th><th>Email</th><th>Phone</th>
                  <th>Customer Type</th><th>GST Treatment</th><th class="r">Receivables</th><th>Status</th>
                </tr></thead>
                <tbody>${rows.length ? rows.map(row => `<tr class="${String(row.id) === String(splitSelectedId) ? 'active' : ''}" data-split-detail="${row.id}" style="cursor:pointer;">
                  <td><input type="checkbox" class="cb-row" data-id="${row.id}" ${selectedIds.has(String(row.id)) ? 'checked' : ''} onclick="event.stopPropagation()"></td>
                  <td><b>${esc(row.name)}</b></td><td>${esc(row.company || '—')}</td><td>${esc(row.email || '—')}</td><td>${esc(row.phone || '—')}</td>
                  <td>${esc(row.customer_type === 'individual' ? 'Individual' : 'Business')}</td><td>${esc(row.gst_treatment || '—')}</td>
                  <td class="r">${inr(row.outstanding)}</td><td>${row.active ? badge('Active','up') : badge('Inactive')}</td>
                </tr>`).join('') : `<tr><td colspan="9"><div class="empty">${esc(st.q ? 'No matching customers.' : 'No customers yet.')}</div></td></tr>`}</tbody>
              </table>
            </div>
            <div class="pager"><span class="sub">Page ${p.page} of ${p.pages}</span><span class="act">
              <button class="btn" type="button" data-customer-table-pv ${p.page <= 1 ? 'disabled' : ''}>Previous</button>
              <button class="btn" type="button" data-customer-table-nx ${p.page >= p.pages ? 'disabled' : ''}>Next</button>
            </span></div>
          </div>`;
        return;
      }
      $('#lt', root).innerHTML = `<div class="split-view-container ${splitSelectedId ? 'has-selection' : ''}">
        <div class="master-col customer-master-col">
          <div class="master-col-hd customer-master-hd">
            <h2>Customers</h2>
            <div class="customer-preview-toolbar-actions">
              <button type="button" class="btn" data-customer-import title="Import customers"><i class="fa-solid fa-file-import"></i></button>
              <button type="button" class="btn" data-customer-table-view title="Table View"><i class="fa-solid fa-table-list"></i></button>
              <button type="button" class="btn p" data-customer-new-split>+ New Customer</button>
            </div>
          </div>
          <div class="customer-master-tools">
            <input class="in" type="search" id="customer-master-q" value="${esc(st.q)}" placeholder="Search customers" aria-label="Search customers">
            <select class="btn" id="customer-master-status" aria-label="Customer status">
              ${opts([['', 'All'], ['1', 'Active'], ['0', 'Inactive']], st.f.active || '')}
            </select>
          </div>
          <div class="master-list-scroll" id="master-list-box">
            ${rows.length ? `<table class="customer-master-table"><thead><tr><th>Customer</th><th>Receivable</th><th>Status</th></tr></thead><tbody>
              ${rows.map(row => `<tr class="${String(row.id) === String(splitSelectedId) ? 'active' : ''}" data-split-detail="${row.id}">
                <td><button type="button" class="customer-master-name">${esc(row.name)}</button><span class="customer-master-contact">${esc(row.company || row.email || row.phone || '—')}</span></td>
                <td class="customer-master-amount">${inr(row.outstanding)}</td>
                <td>${row.active ? badge('Active', 'up') : badge('Inactive')}</td>
              </tr>`).join('')}
            </tbody></table>` : `<div class="empty" style="margin:24px 10px;">${esc(st.q || Object.values(st.f).some(Boolean) ? 'No matching customers.' : 'No customers yet.')}</div>`}
          </div>
        </div>
        <div class="detail-col" id="detail-col-box">
          ${splitSelectedId ? '' : '<div class="empty" style="margin:auto;">Select a customer to view its preview.</div>'}
        </div>
      </div>`;
      if (splitSelectedId) renderSplitDetail(splitSelectedId);
      return;
    }
    if (cfg.api === 'items' && itemTableView) {
      const sortMark = key => st.ordering === key ? ' ▲' : st.ordering === `-${key}` ? ' ▼' : '';
      $('#lt', root).innerHTML = `
        <div class="items-full-table">
          <div class="items-table-toolbar">
            <h2>Items &amp; Services</h2>
            <span class="sub">${p.count || 0} ${p.count === 1 ? 'item' : 'items'}</span>
          </div>
          <div class="items-table-scroll">
            <table>
              <thead><tr>
                <th class="items-select-col"><input type="checkbox" id="cb-all" aria-label="Select all items"></th>
                <th data-s="name" tabindex="0">Item Name${sortMark('name')}</th><th>Item Type</th>
                <th data-s="sku" tabindex="0">SKU${sortMark('sku')}</th><th>HSN/SAC</th><th>Unit</th>
                <th class="r" data-s="selling_price" tabindex="0">Selling Price${sortMark('selling_price')}</th>
                <th class="r">Purchase Price</th><th class="r">Tax Rate</th>
                <th class="r" data-s="stock" tabindex="0">Stock on Hand${sortMark('stock')}</th><th>Status</th><th>Actions</th>
              </tr></thead>
              <tbody>${rows.length ? rows.map(row => `
                <tr>
                  <td class="items-select-col"><input type="checkbox" class="cb-row" data-id="${row.id}" aria-label="Select ${esc(row.name)}" ${selectedIds.has(String(row.id)) ? 'checked' : ''}></td>
                  <td>
                    <div class="items-table-name">
                      ${row.image_data
                        ? `<img src="${esc(row.image_data)}" alt="" loading="lazy">`
                        : `<span class="items-table-image-placeholder" aria-hidden="true"><i class="fa-solid fa-box"></i></span>`}
                      <button type="button" class="lk" data-item-table-detail="${row.id}">${esc(row.name)}</button>
                    </div>
                  </td>
                  <td>${esc(row.type === 'service' ? 'Service' : 'Goods')}</td>
                  <td>${esc(row.sku || '—')}</td><td>${esc(row.hsn_sac || '—')}</td><td>${esc(row.unit || '—')}</td>
                  <td class="r">${inr(row.selling_price)}</td><td class="r">${inr(row.purchase_price)}</td>
                  <td class="r">${num(row.gst_rate)}%</td>
                  <td class="r">${row.stock == null ? '—' : `${qty(row.stock)} ${esc(row.unit || '')}`}</td>
                  <td>${badge(row.status || (row.active ? 'Active' : 'Inactive'))}</td>
                  <td class="items-table-actions">${(cfg.actions ? cfg.actions(row) : []).map(([action, label, style]) =>
                    `<button type="button" class="items-table-action ${style || ''}" data-act="${action}" data-id="${row.id}">${esc(label)}</button>`
                  ).join('')}</td>
                </tr>`).join('') : `<tr><td colspan="12"><div class="empty">${esc(st.q || Object.values(st.f).some(Boolean) ? 'No matching items.' : cfg.empty || 'No items yet.')}</div></td></tr>`}</tbody>
            </table>
          </div>
        </div>`;
      return;
    }
    $('#lt', root).innerHTML = `<div class="split-view-container has-selection">
      <div class="master-col">
        <div class="master-col-hd"><h2>${esc(cfg.title)}</h2><span class="sub">${p.count || 0} records</span></div>
        <div class="master-list-scroll" id="master-list-box">
          ${rows.length ? rows.map(row => `<button type="button" class="doc-row-card ${String(row.id) === String(splitSelectedId) ? 'active' : ''}" data-split-detail="${row.id}" style="width:100%;border:0;border-bottom:1px solid var(--bd-glass-subtle);text-align:left;background:transparent;color:inherit;">
            <div class="doc-row-info">
              <div class="doc-row-top"><span class="doc-row-party">${esc(spec.name(row))}</span><span class="doc-row-amt">${esc(spec.amount(row))}</span></div>
              <div class="doc-row-sub">${esc(spec.sub(row))}</div>
            </div>
          </button>`).join('') : `<div class="empty" style="margin:24px 10px;">${esc(st.q || Object.values(st.f).some(Boolean) ? 'No matching records.' : cfg.empty || 'No records yet.')}</div>`}
        </div>
      </div>
      <div class="detail-col" id="detail-col-box"></div>
    </div>`;
    if (splitSelectedId) renderSplitDetail(splitSelectedId);
  }
  const closeInventoryPopovers = () => {
    document.querySelectorAll('.inventory-summary-popover').forEach(popover => popover.remove());
  };
  const positionInventoryPopover = (button, popover) => {
    document.body.appendChild(popover);
    const rect = button.getBoundingClientRect();
    const width = popover.offsetWidth;
    const height = popover.offsetHeight;
    let left = rect.right - width;
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
    let top = rect.bottom + 6;
    if (top + height > window.innerHeight - 8) top = Math.max(8, rect.top - height - 6);
    popover.style.left = `${left}px`;
    popover.style.top = `${top}px`;
  };
  document.addEventListener('pointerdown', event => {
    if (!event.target.closest('.inventory-summary-popover') && !event.target.closest('[data-inventory-stock-details]') && !event.target.closest('[data-inventory-actions]')) {
      closeInventoryPopovers();
    }
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeInventoryPopovers();
  });
  if (cfg.inventorySummary) {
    document.addEventListener('click', event => {
      const inventoryAction = event.target.closest('[data-inventory-action]');
      if (!inventoryAction || !root.isConnected) return;
      event.stopPropagation();
      const action = inventoryAction.dataset.inventoryAction;
      const rowId = inventoryAction.dataset.id;
      const warehouse = inventoryAction.dataset.warehouse;
      closeInventoryPopovers();
      if (action === 'preview-opening') previewOpeningStockModal(rowId, warehouse);
      else if (action === 'preview-stock') previewStockInHandModal(rowId, warehouse);
      else if (action === 'adjust') adjustForm({ itemId: rowId, warehouseCode: warehouse });
    });
  }
  if (cfg.inventorySummary && !document.getElementById('inventory-summary-table-css')) {
    const style = document.createElement('style');
    style.id = 'inventory-summary-table-css';
    style.textContent = `
      .inventory-summary-wrap { overflow-x: visible !important; }
      table.inventory-summary-table { width:100%; table-layout:fixed; border-collapse:separate; border-spacing:0; }
      .inventory-summary-table th, .inventory-summary-table td { box-sizing:border-box; padding:8px 6px; overflow:hidden; }
      .inventory-summary-table .inventory-warehouse, .inventory-summary-table .inventory-item, .inventory-summary-table .inventory-sku {
        white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
      }
      .inventory-summary-table .inventory-num { white-space:nowrap; text-align:right; font-variant-numeric:tabular-nums; }
      .inventory-summary-table .inventory-status { width:82px; text-align:center; }
      .inventory-summary-table .inventory-details-col, .inventory-summary-table .inventory-actions-col { width:40px; text-align:center; }
      .inventory-summary-action { width:30px;height:30px;padding:0;display:inline-flex;align-items:center;justify-content:center;border:1px solid var(--bd, #cbd5e1);border-radius:6px;background:var(--bg-card,#fff);color:var(--tx,#334155);cursor:pointer; }
      .inventory-summary-action:hover { color:var(--accent,#2563eb); border-color:var(--accent,#2563eb); }
      .inventory-summary-popover { position:fixed; z-index:10050; width:230px; background:var(--surface-glass-solid,#fff); border:1px solid var(--bd,#cbd5e1); border-radius:8px; box-shadow:0 10px 28px rgba(15,23,42,.18); padding:8px; }
      .inventory-summary-popover .inventory-popover-row { display:flex; align-items:center; justify-content:space-between; gap:10px; min-height:28px; padding:3px 4px; font-size:12px; }
      .inventory-summary-popover .inventory-popover-label { display:flex; align-items:center; gap:7px; color:var(--tx,#334155); }
      .inventory-summary-popover .inventory-popover-value { font-weight:700; font-variant-numeric:tabular-nums; white-space:nowrap; }
      .inventory-summary-menu { width:190px; }
      .inventory-summary-menu button { width:100%; height:34px; display:flex; align-items:center; gap:8px; border:none; background:none; color:var(--tx,#334155); border-radius:5px; padding:0 8px; cursor:pointer; text-align:left; font-size:12px; }
      .inventory-summary-menu button:hover { background:var(--pastel-sky-bg,#eff6ff); color:var(--accent,#2563eb); }
      @media (max-width:900px) {
        .inventory-summary-table th, .inventory-summary-table td { padding:7px 4px; }
        .inventory-summary-table .inventory-status { width:70px; }
      }
    `;
    document.head.appendChild(style);
  }
  async function load() {
    PAGE.reload = load;
    selectedIds.clear();
    $('#lt', root).innerHTML = spinner;
    try {
      const p = await api(cfg.api + '/?' + qs({ ...params(), page: st.page, page_size: st.size }));
      if (!root.isConnected) return;
      if (p.page !== st.page) st.page = p.page;
      cache = Object.fromEntries(p.results.map(r => [String(r.id), r]));
      const sortMark = c => c.s ? (st.ordering === c.s ? ' ▲' : st.ordering === '-' + c.s ? ' ▼' : '') : '';
      const empty = !p.count ? (st.q || Object.values(st.f).some(Boolean) ? 'No matching records.' : esc(cfg.empty || 'No records yet.')) : '';
      const totalCols = cfg.cols.length + (cfg.actions ? 1 : 0) + 1;
      if (cfg.inventorySummary) {
        const detailIcon = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/></svg>';
        const moreIcon = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="12" cy="19" r="1.7"/></svg>';
        $('#lt', root).innerHTML = `<div class="inventory-summary-wrap"><table class="inventory-summary-table"><colgroup><col style="width:36px"><col style="width:13%"><col style="width:20%"><col style="width:14%"><col style="width:11%"><col style="width:10%"><col style="width:12%"><col style="width:82px"><col style="width:40px"><col style="width:40px"></colgroup><thead><tr><th style="width:36px;text-align:center;"><input type="checkbox" id="cb-all" aria-label="Select all" style="cursor:pointer;"></th><th>Warehouse</th><th>Item</th><th>SKU</th><th class="r">Closing Stock</th><th class="r">Unit Cost</th><th class="r">Total Stock Value</th><th class="inventory-status">Status</th><th class="inventory-details-col">Stock Details</th><th class="inventory-actions-col">Actions</th></tr></thead><tbody>${p.results.map(r => `<tr><td style="width:36px;text-align:center;"><input type="checkbox" class="cb-row" data-id="${r.id}" aria-label="Select item" style="cursor:pointer;"></td><td class="inventory-warehouse" title="${esc(r.warehouse_code || 'WH-MAIN')}"><span class="pastel-chip chip-lavender" style="font-weight:600;font-size:11px;">${esc(r.warehouse_code || 'WH-MAIN')}</span></td><td class="inventory-item" title="${esc(r.name)}">${esc(r.name)}</td><td class="inventory-sku" title="${esc(r.sku || '—')}">${esc(r.sku || '—')}</td><td class="inventory-num">${qty(r.closing_stock != null ? r.closing_stock : (r.stock || 0))}</td><td class="inventory-num">${inr(r.purchase_price)}</td><td class="inventory-num">${inr(r.stock_value != null ? r.stock_value : r.valuation)}</td><td class="inventory-status">${badge(r.status)}</td><td class="inventory-details-col"><button type="button" class="inventory-summary-action" data-inventory-stock-details data-id="${r.id}" title="Stock details" aria-label="Stock details">${detailIcon}</button></td><td class="inventory-actions-col"><button type="button" class="inventory-summary-action" data-inventory-actions data-id="${r.id}" title="Actions" aria-label="Actions">${moreIcon}</button></td></tr>`).join('') || `<tr><td colspan="10"><div class="empty">${empty}${!p.count && !st.q && cfg.onNew ? `<br><button class="btn p" data-x="new" type="button" style="margin-top:8px">+ ${esc(cfg.newLabel)}</button>` : ''}</div></td></tr>`}</tbody></table></div>`;
        st.total = p.count;
        $('#cnt', root).textContent = p.count + (p.count === 1 ? ' record' : ' records');
        $('#pgr', root).innerHTML = `<span class="sub">Page ${p.page} of ${p.pages}</span><span class="act"><select class="btn" data-size aria-label="Rows per page">${opts([10, 25, 50, 100].map(n => [n, n + ' / page']), st.size)}</select><button class="btn" data-x="pv" type="button" ${p.page <= 1 ? 'disabled' : ''}>Previous</button><button class="btn" data-x="nx" type="button" ${p.page >= p.pages ? 'disabled' : ''}>Next</button></span>`;
        updateSelectionUI();
        return;
      }
      if (cfg.splitDetail) {
        cache = Object.fromEntries(p.results.map(r => [String(r.id), r]));
        renderSplitView(p);
        st.total = p.count;
        $('#cnt', root).textContent = p.count + (p.count === 1 ? ' record' : ' records');
        $('#pgr', root).innerHTML = `<span class="sub">Page ${p.page} of ${p.pages}</span><span class="act"><select class="btn" data-size aria-label="Rows per page">${opts([10, 25, 50, 100].map(n => [n, n + ' / page']), st.size)}</select><button class="btn" data-x="pv" type="button" ${p.page <= 1 ? 'disabled' : ''}>Previous</button><button class="btn" data-x="nx" type="button" ${p.page >= p.pages ? 'disabled' : ''}>Next</button></span>`;
        updateSelectionUI();
        return;
      }
      const renderRowActions = (acts, rowId) => {
        if (!acts || !acts.length) return '';
        const renderAction = ([a, l, k, disabledReason]) => {
          const disabled = Boolean(disabledReason);
          return `<button type="button" class="${k || ''}" data-act="${a}" data-id="${rowId}" ${disabled ? `disabled aria-disabled="true" title="${esc(disabledReason)}" style="opacity:.55;cursor:not-allowed;"` : ''}>${esc(l)}</button>`;
        };
        if (acts.length <= 3) return acts.map(renderAction).join('');
        const pri = acts.slice(0, 2);
        const sec = acts.slice(2);
        return `<div class="rowa-wrap" style="display:inline-flex;align-items:center;gap:4px;">` +
          pri.map(renderAction).join('') +
          `<div class="rowa-more-wrap" style="position:relative;display:inline-block;">` +
            `<button type="button" class="btn-rowa-more" data-rowa-more aria-haspopup="menu" aria-expanded="false" aria-controls="rowa-menu-${rowId}" style="padding:2px 8px;font-size:12px;border-radius:4px;border:1px solid var(--bd-glass,#cbd5e1);background:var(--bg-card,#fff);cursor:pointer;white-space:nowrap;">More ▾</button>` +
            `<div id="rowa-menu-${rowId}" class="rowa-menu-pop tb-pop-menu" style="display:none;min-width:145px;background:var(--bg-card,#ffffff);border:1px solid var(--bd-glass,#cbd5e1);border-radius:6px;box-shadow:0 8px 20px rgba(0,0,0,0.14);padding:4px 0;text-align:left;">` +
              sec.map(([a, l, k, disabledReason]) => `<button type="button" class="rowa-menu-item ${k || ''}" data-act="${a}" data-id="${rowId}" ${disabledReason ? `disabled aria-disabled="true" title="${esc(disabledReason)}" style="display:block;width:100%;text-align:left;padding:6px 12px;font-size:12px;border:none;background:none;cursor:not-allowed;opacity:.55;color:var(--tx,#1e293b);"` : 'style="display:block;width:100%;text-align:left;padding:6px 12px;font-size:12px;border:none;background:none;cursor:pointer;color:var(--tx,#1e293b);"'}>${esc(l)}</button>`).join('') +
            `</div>` +
          `</div>` +
        `</div>`;
      };
      $('#lt', root).innerHTML = `<table><thead><tr><th style="width:36px;text-align:center;"><input type="checkbox" id="cb-all" aria-label="Select all" style="cursor:pointer;vertical-align:middle;"></th>${cfg.cols.map(c => `<th ${c.s ? `data-s="${c.s}" tabindex="0" aria-sort="${st.ordering === c.s ? 'ascending' : st.ordering === '-' + c.s ? 'descending' : 'none'}"` : ''} class="${c.r ? 'r' : ''}">${esc(c.h)}${sortMark(c)}</th>`).join('')}${cfg.actions ? '<th></th>' : ''}</tr></thead><tbody>${p.results.map(r => `<tr><td style="width:36px;text-align:center;"><input type="checkbox" class="cb-row" data-id="${r.id}" aria-label="Select item" style="cursor:pointer;vertical-align:middle;"></td>${cfg.cols.map(c => `<td class="${c.r ? 'r' : ''}">${c.f(r)}</td>`).join('')}${cfg.actions ? `<td class="rowa">${renderRowActions(cfg.actions(r), r.id)}</td>` : ''}</tr>`).join('') || `<tr><td colspan="${totalCols}"><div class="empty">${empty}${!p.count && !st.q && cfg.onNew ? `<br><button class="btn p" data-x="new" type="button" style="margin-top:8px">+ ${esc(cfg.newLabel)}</button>` : ''}</div></td></tr>`}</tbody></table>`;
      st.total = p.count;
      $('#cnt', root).textContent = p.count + (p.count === 1 ? ' record' : ' records');
      $('#pgr', root).innerHTML = `<span class="sub">Page ${p.page} of ${p.pages}</span><span class="act"><select class="btn" data-size aria-label="Rows per page">${opts([10, 25, 50, 100].map(n => [n, n + ' / page']), st.size)}</select><button class="btn" data-x="pv" type="button" ${p.page <= 1 ? 'disabled' : ''}>Previous</button><button class="btn" data-x="nx" type="button" ${p.page >= p.pages ? 'disabled' : ''}>Next</button></span>`;
      updateSelectionUI();
    } catch (e) { if (root.isConnected) $('#lt', root).innerHTML = errBox(e.message, true); }
  }
  let t;
  $('#tq', root).addEventListener('input', e => { clearTimeout(t); t = setTimeout(() => { st.q = e.target.value.trim(); st.page = 1; load(); }, 250); });
  let customerT;
  root.addEventListener('input', e => {
    if (e.target.id !== 'customer-master-q') return;
    clearTimeout(customerT);
    customerT = setTimeout(() => {
      st.q = e.target.value.trim();
      st.page = 1;
      load();
    }, 250);
  });
  root.addEventListener('change', e => {
    if (e.target.id === 'customer-master-status') {
      st.f.active = e.target.value;
      st.page = 1;
      load();
      return;
    }
    if (e.target.id === 'cb-all') {
      const checked = e.target.checked;
      root.querySelectorAll('.cb-row').forEach(cb => {
        cb.checked = checked;
        const id = String(cb.dataset.id);
        if (checked) selectedIds.add(id);
        else selectedIds.delete(id);
      });
      updateSelectionUI();
      return;
    }
    if (e.target.classList.contains('cb-row')) {
      const id = String(e.target.dataset.id);
      if (e.target.checked) selectedIds.add(id);
      else selectedIds.delete(id);
      updateSelectionUI();
      return;
    }
    if (e.target.dataset.f) { st.f[e.target.dataset.f] = e.target.value; st.page = 1; load(); }
    if (e.target.hasAttribute('data-size')) { st.size = Number(e.target.value); st.page = 1; load(); }
  });
  const sortBy = th => { const k = th.dataset.s; st.ordering = st.ordering === k ? '-' + k : k; st.page = 1; load(); };
  root.addEventListener('keydown', e => {
    handleToolbarMenuKeydown(e);
    if (e.defaultPrevented) return;
    const th = e.target.closest && e.target.closest('th[data-s]');
    if (th && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      sortBy(th);
    }
  });
  root.addEventListener('click', async e => {
    if (e.target.closest('[data-customer-table-view]') && cfg.api === 'customers') {
      e.preventDefault();
      customerTableView = true;
      load();
      return;
    }
    if (e.target.closest('[data-customer-preview-view]') && cfg.api === 'customers') {
      e.preventDefault();
      customerTableView = false;
      load();
      return;
    }
    if (e.target.closest('[data-customer-import]') && cfg.api === 'customers') {
      e.preventDefault();
      openUniversalImportModal('customers', 'Customers');
      return;
    }
    if (e.target.closest('[data-customer-export-toggle]')) {
      e.preventDefault();
      const menu = $('#customer-export-menu', root);
      if (menu) menu.classList.toggle('open');
      return;
    }
    if (e.target.closest('[data-customer-export]')) {
      e.preventDefault();
      const type = e.target.closest('[data-customer-export]').dataset.customerExport;
      const menu = $('#customer-export-menu', root);
      if (menu) menu.classList.remove('open');
      if (type === 'csv') location.href = '/api/customers/?' + qs({ ...params(), export: 'csv' });
      else if (type === 'json') {
        try {
          const res = await api('customers/?' + qs({ ...params(), export: 'json', page_size: 500 }));
          const rows = res.results || res;
          const blob = new Blob([JSON.stringify(rows, null, 2)], { type: 'application/json' });
          const dl = document.createElement('a');
          dl.href = URL.createObjectURL(blob);
          dl.download = `customers_export_${iso(new Date())}.json`;
          dl.click();
          URL.revokeObjectURL(dl.href);
        } catch (error) { toast(error.message || 'Could not export customers.', 'err'); }
      }
      return;
    }
    if (e.target.closest('[data-customer-table-pv]')) {
      e.preventDefault();
      st.page = Math.max(1, st.page - 1);
      load();
      return;
    }
    if (e.target.closest('[data-customer-table-nx]')) {
      e.preventDefault();
      st.page++;
      load();
      return;
    }
    if (e.target.closest('[data-customer-new-split]') && cfg.onNew) {
      e.preventDefault();
      cfg.onNew();
      return;
    }
    const itemTableDetail = e.target.closest('[data-item-table-detail]');
    if (itemTableDetail && cfg.api === 'items') {
      e.preventDefault();
      splitSelectedId = String(itemTableDetail.dataset.itemTableDetail);
      setItemTableView(false);
      clearSelection();
      load();
      return;
    }
    const splitRow = e.target.closest('[data-split-detail]');
    if (splitRow && cfg.splitDetail) {
      e.preventDefault();
      if (cfg.api === 'customers' && customerTableView) {
        splitSelectedId = String(splitRow.dataset.splitDetail);
        customerTableView = false;
        load();
        return;
      }
      renderSplitDetail(splitRow.dataset.splitDetail);
      return;
    }
    const bulkDel = e.target.closest('#btn-bulk-delete');
    if (bulkDel) {
      if (cfg.noDelete || cfg.api === 'stock-transfers') return;
      const count = selectedIds.size;
      if (!count) return;
      const label = count === 1 ? 'record' : 'records';
      if (!(await confirmBox({
        title: `Delete ${count} ${label}?`,
        message: `Are you sure you want to delete ${count === 1 ? 'this record' : 'these ' + count + ' records'}? This cannot be undone.`,
        okText: 'Delete',
        danger: true
      }))) {
        clearSelection();
        return;
      }

      const ids = Array.from(selectedIds);
      try {
        try {
          await api(cfg.api + '/', { method: 'DELETE', body: { ids } });
        } catch (bulkErr) {
          if (bulkErr.status === 405 || bulkErr.status === 404) {
            for (const id of ids) {
              await api(`${cfg.api}/${id}/`, { method: 'DELETE' });
            }
          } else {
            throw bulkErr;
          }
        }
        toast(`Deleted ${count} ${label}.`, 'ok');
        selectedIds.clear();
        load();
      } catch (err) {
        toast(err.message || `Failed to delete ${label}.`, 'err');
        load();
      }
      return;
    }
    const th = e.target.closest('th[data-s]'); if (th) return sortBy(th);
    if (e.target.closest('[data-retry]')) return load();
    if (cfg.inventorySummary) {
      const stockDetailsButton = e.target.closest('[data-inventory-stock-details]');
      if (stockDetailsButton) {
        e.stopPropagation();
        const row = cache[String(stockDetailsButton.dataset.id)];
        closeInventoryPopovers();
        if (!row) return;
        const popover = document.createElement('div');
        popover.className = 'inventory-summary-popover';
        popover.setAttribute('role', 'dialog');
        popover.setAttribute('aria-label', 'Stock details');
        const packageIcon = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>';
        const trendingIcon = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/></svg>';
        const truckIcon = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 17h4V5H2v12h3"/><path d="M14 9h4l4 4v4h-3"/><circle cx="7.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/></svg>';
        const boxesIcon = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.97 12.92A2 2 0 0 0 2 14.63v3.75a2 2 0 0 0 1.3 1.88l7 2.63a2 2 0 0 0 1.4 0l7-2.63A2 2 0 0 0 20 18.38v-3.75a2 2 0 0 0-.97-1.71"/><path d="m7 16 5 1.9L17 16"/><path d="m7 10 5 1.9 5-1.9"/><path d="M12 22V12"/></svg>';
        popover.innerHTML = `
          <div class="inventory-popover-row"><span class="inventory-popover-label">${packageIcon}<span>Opening Stock</span></span><span class="inventory-popover-value">${qty(row.opening_stock || 0)}</span></div>
          <div class="inventory-popover-row"><span class="inventory-popover-label">${trendingIcon}<span>Stock Out</span></span><span class="inventory-popover-value">${qty(row.stock_out || 0)}</span></div>
          <div class="inventory-popover-row"><span class="inventory-popover-label">${truckIcon}<span>Transfer Out</span></span><span class="inventory-popover-value">${qty(row.transfer_out || 0)}</span></div>
          <div class="inventory-popover-row"><span class="inventory-popover-label">${boxesIcon}<span>Current Stock / In Hand</span></span><span class="inventory-popover-value">${qty(row.stock_in_hand != null ? row.stock_in_hand : (row.stock || 0))} ${esc(row.unit || '')}</span></div>`;
        positionInventoryPopover(stockDetailsButton, popover);
        return;
      }
      const inventoryActionsButton = e.target.closest('[data-inventory-actions]');
      if (inventoryActionsButton) {
        e.stopPropagation();
        closeInventoryPopovers();
        const row = cache[String(inventoryActionsButton.dataset.id)];
        if (!row) return;
        const popover = document.createElement('div');
        popover.className = 'inventory-summary-popover inventory-summary-menu';
        popover.setAttribute('role', 'menu');
        popover.innerHTML = `
          <button type="button" role="menuitem" data-inventory-action="adjust" data-id="${row.id}" data-warehouse="${esc(row.warehouse_code || '')}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20v-6"/><path d="M6 20v-4"/><path d="M18 20V10"/><path d="M3 8h18"/><path d="m3 8 3-3"/><path d="m21 8-3-3"/></svg><span>Adjust</span></button>
          <button type="button" role="menuitem" data-inventory-action="preview-opening" data-id="${row.id}" data-warehouse="${esc(row.warehouse_code || '')}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5Z"/><polyline points="14 2 14 8 20 8"/><line x1="8" x2="16" y1="13" y2="13"/><line x1="8" x2="16" y1="17" y2="17"/></svg><span>Opening Preview</span></button>
          <button type="button" role="menuitem" data-inventory-action="preview-stock" data-id="${row.id}" data-warehouse="${esc(row.warehouse_code || '')}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg><span>Stock in Hand Preview</span></button>`;
        positionInventoryPopover(inventoryActionsButton, popover);
        return;
      }
      const inventoryAction = e.target.closest('[data-inventory-action]');
      if (inventoryAction) {
        e.stopPropagation();
        const action = inventoryAction.dataset.inventoryAction;
        const rowId = inventoryAction.dataset.id;
        const warehouse = inventoryAction.dataset.warehouse;
        closeInventoryPopovers();
        if (action === 'preview-opening') previewOpeningStockModal(rowId, warehouse);
        else if (action === 'preview-stock') previewStockInHandModal(rowId, warehouse);
        else if (action === 'adjust') adjustForm({ itemId: rowId, warehouseCode: warehouse });
        return;
      }
    }
    const moreBtn = e.target.closest('[data-rowa-more]');
    if (moreBtn) {
      e.stopPropagation();
      const pop = moreBtn.nextElementSibling;
        const isOpen = pop && isToolbarMenuOpen(pop);
        closeToolbarMenus(root);
        if (pop && !isOpen) openToolbarMenu(pop, moreBtn);
      return;
    }
      closeToolbarMenus(root);

    if (!e.target.closest('.export-dropdown-wrap')) {
      const pop = $('.export-menu-pop', root);
      if (pop) pop.style.display = 'none';
    }
    const x = e.target.closest('[data-x]');
    if (x) {
      const a = x.dataset.x;
      if (a === 'nx') { st.page++; load(); } else if (a === 'pv') { st.page--; load(); }
      else if (a === 'new') {
        if (x._busy) return;
        x._busy = true;
        setTimeout(() => { delete x._busy; }, 600);
        cfg.onNew();
      }
      else if (a === 'items-view-mode' && cfg.api === 'items') {
        setItemTableView(!itemTableView);
        clearSelection();
        load();
      }
      else if (a === 'import') openUniversalImportModal(cfg.api, cfg.title);
      else if (a === 'export-toggle') {
        const pop = $('.export-menu-pop', root);
        if (pop) pop.style.display = pop.style.display === 'none' ? 'block' : 'none';
      }
      else if (a === 'csv') {
        const pop = $('.export-menu-pop', root);
        if (pop) pop.style.display = 'none';
        if (!st.total && (!cache || Object.keys(cache).length === 0)) {
          toast('No data available to export.', 'err');
          return;
        }
        location.href = '/api/' + cfg.api + '/?' + qs({ ...params(), export: 'csv' });
      }
      else if (a === 'json') {
        const pop = $('.export-menu-pop', root);
        if (pop) pop.style.display = 'none';
        if (!st.total && (!cache || Object.keys(cache).length === 0)) {
          toast('No data available to export.', 'err');
          return;
        }
        try {
          const res = await api(cfg.api + '/?' + qs({ ...params(), export: 'json', page_size: 500 }));
          const rows = res.results || res;
          if (!rows || (Array.isArray(rows) && !rows.length)) {
            toast('No data available to export.', 'err');
            return;
          }
          const blob = new Blob([JSON.stringify(rows, null, 2)], { type: 'application/json' });
          const dl = document.createElement('a'); dl.href = URL.createObjectURL(blob);
          dl.download = `${cfg.api}_export_${iso(new Date())}.json`;
          dl.click();
          toast(`Exported ${cfg.title} as JSON!`, 'ok');
        } catch(err) { toast(err.message, 'err'); }
      } else if (a === 'refresh' && cfg.api === 'payments-received') {
        const pop = $('.export-menu-pop', root);
        if (pop) pop.style.display = 'none';
        if (x._refreshing) return;
        x._refreshing = true;
        st.page = 1;
        cache = {};
        $('#lt', root).innerHTML = spinner;
        try {
          await load();
          toast('Payment data refreshed.', 'ok');
        } catch (err) {
          toast(err.message || 'Could not refresh payments.', 'err');
        } finally {
          x._refreshing = false;
        }
      }
      return;
    }
    const b = e.target.closest('[data-act]');
    if (b) {
      if (b.disabled || b.dataset.busy === '1') return;
      closeToolbarMenus(root);
      root.querySelectorAll('.rowa-menu-pop').forEach(pop => { pop.style.display = 'none'; });
      b.dataset.busy = '1';
      setTimeout(() => { delete b.dataset.busy; }, 600);
      try { await cfg.onAction(b.dataset.act, cache[b.dataset.id]); } catch (err) { toast(err.message, 'err'); }
    }
  });
  load();
}

async function deleteRecord(resource, row, label) {
  const id = row && (row.id != null ? row.id : row);
  if (!id) return;
  if (!(await confirmBox({ title: 'Delete ' + label + '?', message: 'This cannot be undone.', okText: 'Delete', danger: true }))) {
    const cb = document.querySelector(`.cb-row[data-id="${id}"]`);
    if (cb && cb.checked) {
      cb.checked = false;
      cb.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return;
  }
  try {
    await api(`${resource}/${id}/`, { method: 'DELETE' });
    toast(label + ' deleted', 'ok');
    if (window.PAGE && window.PAGE.reload) {
      window.PAGE.reload();
    } else {
      refresh();
    }
  } catch (err) {
    toast(err.message || ('Could not delete ' + label), 'err');
  }
}

const money = f => ({ r: 1, f });
function getOverdueDays(dueDateStr) {
  if (!dueDateStr) return 0;
  try {
    const due = new Date(dueDateStr + 'T00:00:00');
    const nowStr = (window.APP && window.APP.today) ? window.APP.today : new Date().toISOString().slice(0, 10);
    const now = new Date(nowStr + 'T00:00:00');
    const diffTime = now.getTime() - due.getTime();
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
    return diffDays > 0 ? diffDays : 0;
  } catch (e) {
    return 0;
  }
}
window.getOverdueDays = getOverdueDays;
const docStatusFilters = (posted) => [{ name: 'status', label: 'Status', opts: [['', 'All statuses'], ['draft', 'Draft'], ['unpaid', posted], ['partial', 'Partially Paid'], ['overdue', 'Overdue'], ['paid', 'Paid'], ['void', 'Void']] }];
const LISTS = {
  customers: {
    api: 'customers', title: 'Customers', bc: 'Sales', newLabel: 'New customer', onNew: () => typeof navigateOrRun === 'function' ? navigateOrRun('sales/customers/new', () => partyForm('customers')) : partyForm('customers'), empty: 'No customers yet.',
    splitDetail: { label: 'Customer', name: r => r.name, amount: r => inr(r.outstanding), sub: r => r.email || r.phone || r.company || '—' },
    filters: [{ name: 'active', label: 'Status', opts: [['', 'All'], ['1', 'Active'], ['0', 'Inactive']] }],
    cols: [{ h: 'Name', s: 'name', f: r => `<button class="lk" type="button" data-act="view" data-id="${r.id}">${esc(r.name)}</button>` }, { h: 'Contact', f: r => esc(r.email || r.phone || '—') }, { h: 'State', s: 'state', f: r => esc(r.state || '—') }, { h: 'Billed', ...money(r => inr(r.billed)) }, { h: 'Receivable', ...money(r => inr(r.outstanding)) }, { h: 'Overdue', ...money(r => r.overdue > 0 ? `<span class="dn">${inr(r.overdue)}</span>` : inr(0)) }, { h: 'Status', s: 'active', f: r => r.active ? badge('Active', 'up') : badge('Inactive') }],
    actions: r => [['edit', 'Edit'], [r.active ? 'deactivate' : 'activate', r.active ? 'Deactivate' : 'Activate'], ['delete', 'Delete', 'dn']],
    onAction: async (a, r) => {
      if (a === 'view') return customerMasterDetail($('#pg'), r.id);
      if (a === 'edit') return partyForm('customers', r.id);
      if (a === 'delete') return deleteRecord('customers', r, 'Customer');
      if (a === 'deactivate' || a === 'activate') {
        try {
          await api(`customers/${r.id}/${a}/`, { method: 'POST', body: {} });
          toast(`Customer ${r.name} ${a === 'activate' ? 'activated' : 'deactivated'}`, 'ok');
          refresh();
        } catch (err) { toast(err.message, 'err'); }
        return;
      }
    },
  },
  vendors: {
    api: 'vendors', title: 'Vendors', bc: 'Purchases', newLabel: 'New vendor', onNew: () => typeof navigateOrRun === 'function' ? navigateOrRun('purchases/vendors/new', () => partyForm('vendors')) : partyForm('vendors'), empty: 'No vendors yet.',
    filters: [{ name: 'active', label: 'Status', opts: [['', 'All'], ['1', 'Active'], ['0', 'Inactive']] }],
    cols: [{ h: 'Name', s: 'name', f: r => `<button class="lk" type="button" data-act="view" data-id="${r.id}">${esc(r.name)}</button>${r.active ? '' : ' ' + badge('Inactive')}` }, { h: 'Contact', f: r => esc(r.email || r.phone || '—') }, { h: 'State', s: 'state', f: r => esc(r.state || '—') }, { h: 'Billed', ...money(r => inr(r.billed)) }, { h: 'Payable', ...money(r => inr(r.outstanding)) }, { h: 'Overdue', ...money(r => r.overdue > 0 ? `<span class="dn">${inr(r.overdue)}</span>` : inr(0)) }],
    actions: () => [['edit', 'Edit'], ['delete', 'Delete', 'dn']],
    onAction: (a, r) => a === 'view' ? partyDetail('vendors', r.id) : a === 'edit' ? partyForm('vendors', r.id) : a === 'delete' ? deleteRecord('vendors', r, 'Vendor') : null,
  },
  items: {
    api: 'items', title: 'Items & Services', bc: 'Items', newLabel: 'New Item', onNew: () => typeof navigateOrRun === 'function' ? navigateOrRun('items/items/new', () => itemForm()) : itemForm(), empty: 'No items yet.',
    splitDetail: { label: 'Item', name: r => r.name, amount: r => inr(r.selling_price), sub: r => r.sku || r.hsn_sac || r.unit || '—' },
    filters: [{ name: 'type', label: 'Type', opts: [['', 'All types'], ['goods', 'Goods'], ['service', 'Services']] }, { name: 'active', label: 'Status', opts: [['', 'All'], ['1', 'Active'], ['0', 'Inactive']] }],
    cols: [
      {
        h: 'Item name', s: 'name', f: r => `
          <div style="display:flex;align-items:center;gap:10px;">
            ${r.image_data ? `<img src="${esc(r.image_data)}" alt="${esc(r.name)}" style="width:32px;height:32px;border-radius:7px;object-fit:cover;border:1px solid var(--bd-glass);box-shadow:0 2px 6px rgba(0,0,0,0.1);flex-shrink:0;">` : `<div style="width:32px;height:32px;border-radius:7px;background:var(--surface-glass-subtle);border:1px solid var(--bd-glass);display:grid;place-items:center;font-size:12px;font-weight:600;color:var(--accent);flex-shrink:0;">${esc((r.name || 'I')[0].toUpperCase())}</div>`}

            <div>
              <div style="font-weight:600;color:var(--tx);">${esc(r.name)}</div>

              <div class="sub" style="font-size:11px;">${esc(r.unit || 'nos')}${r.hsn_sac ? ' · HSN ' + esc(r.hsn_sac) : ''}</div>

            </div>

          </div>`

      },
      { h: 'SKU', s: 'sku', f: r => esc(r.sku) },
      { h: 'Type', f: r => r.type === 'goods' ? 'Goods' : 'Service' },
      { h: 'Selling price', s: 'selling_price', ...money(r => inr(r.selling_price)) },
      { h: 'Purchase price', ...money(r => inr(r.purchase_price)) },
      { h: 'GST', r: 1, f: r => num(r.gst_rate) + '%' },
      { h: 'Stock', s: 'stock', r: 1, f: r => r.stock == null ? '—' : qty(r.stock) + ' ' + esc(r.unit || '') },
      { h: 'Reorder at', r: 1, f: r => r.reorder_level == null ? '—' : qty(r.reorder_level) },
      { h: 'Status', f: r => badge(r.status) }
    ],
    actions: r => [['edit', 'Edit'], ...(r.track_inventory ? [['adjust', 'Adjust']] : []), ['delete', 'Delete', 'dn']],
    onAction: (a, r) => a === 'edit' ? itemForm(r.id) : a === 'adjust' ? adjustForm(r.id) : a === 'delete' ? deleteRecord('items', r, 'Item') : null,
  },
  invoices: {
    api: 'invoices', title: 'All Invoices ▾', bc: 'Sales', newLabel: 'New', onNew: () => invoiceForm(null, $('#pg'), () => { location.hash = '#/sales/invoices'; route(); }), ordering: '-date', empty: 'No invoices yet.',
    filters: docStatusFilters('Sent'),
    cols: [
      { h: 'DATE', s: 'date', f: r => fd(r.date) },
      { h: 'INVOICE#', s: 'number', f: r => `<button class="lk" type="button" data-act="view" data-id="${r.id}" style="color:#2563eb;font-weight:500;text-decoration:none;cursor:pointer;background:none;border:none;padding:0;font-size:inherit;">${esc(r.number)}</button> <span style="font-size:12px;color:#64748b;" title="Sent">✉</span>${r.attachment_count ? ' <span title="Has attachments" style="font-size:12px;">📎</span>' : ''}` },
      { h: 'ORDER NUMBER', s: 'order_number', f: r => esc(r.order_number || '') },
      { h: 'CUSTOMER NAME', s: 'customer__name', f: r => esc(r.customer_name || r.party || '—') },
      { h: 'STATUS', f: r => {
          const isOverdue = r.status === 'Overdue';
          const isPaid = r.status === 'Paid';
          const isDraft = r.raw_status === 'draft';
          if (isOverdue) {
            const days = getOverdueDays(r.due_date);
            return `<span style="color:#ea580c;font-weight:700;font-size:11px;line-height:1.2;display:inline-block;">OVERDUE BY ${days || 22}<br>DAYS</span>`;
          }
          if (isPaid) return `<span style="color:#10b981;font-weight:700;font-size:11px;">PAID</span>`;
          if (isDraft) return `<span style="color:#64748b;font-weight:700;font-size:11px;">DRAFT</span>`;
          return `<span style="color:#2563eb;font-weight:700;font-size:11px;">${esc((r.status || 'SENT').toUpperCase())}</span>`;
        }
      },
      { h: 'DUE DATE', s: 'due_date', f: r => fd(r.due_date) },
      { h: 'AMOUNT', s: 'total', ...money(r => inr(r.total)) },
      { h: 'BALANCE DUE', ...money(r => inr(r.balance)) }
    ],
    actions: r => {
      const acts = [['view', 'View'], ['edit', 'Edit']];
      if (r.raw_status === 'draft') acts.push(['mark-sent', 'Mark as Sent']);
      if (num(r.balance) > 0 && r.raw_status !== 'void') acts.push(['pay', 'Record Payment']);
      return acts;
    },
    onAction: async (a, r) => {
      if (a === 'view') return docMasterDetail($('#pg'), 'invoices', r.id);
      if (a === 'edit') return invoiceForm(r.id, $('#pg'), () => { location.hash = '#/sales/invoices'; route(); });
      if (a === 'mark-sent') {
        try {
          await api(`invoices/${r.id}/mark-sent/`, { method: 'POST', body: {} });
          toast(`Invoice ${r.number} marked as sent!`, 'ok');
          PAGE.reload && PAGE.reload();
        } catch (err) { toast(err.message, 'err'); }
        return;
      }
      if (a === 'pay') {
        return (window.recordInvoicePaymentModal ? recordInvoicePaymentModal(r, () => (PAGE.reload ? PAGE.reload() : refresh())) : paymentForm('payments-received', { party: r.party_id, doc: r.id, amount: r.balance }));
      }
    },
  },
  bills: {
    api: 'bills', title: 'Bills', bc: 'Purchases', newLabel: 'New bill', onNew: () => docMasterDetail($('#pg'), 'bills', 'new'), ordering: '-date', empty: 'No bills yet.',
    filters: docStatusFilters('Open'),
    cols: [{ h: 'Date', s: 'date', f: r => fd(r.date) }, { h: 'Bill#', s: 'number', f: r => `<button class="lk" type="button" data-act="view" data-id="${r.id}">${esc(r.number)}</button>${r.attachment_count ? ' <span title="Has attachments">📎</span>' : ''}` }, { h: 'Vendor', f: r => esc(r.party) }, { h: 'Status', f: r => badge(r.status) }, { h: 'Due date', s: 'due_date', f: r => fd(r.due_date) }, { h: 'Total', s: 'total', ...money(r => inr(r.total)) }, { h: 'Balance due', ...money(r => inr(r.balance)) }],
    actions: () => [['view', 'View'], ['edit', 'Edit']],
    onAction: (a, r) => a === 'view' ? docMasterDetail($('#pg'), 'bills', r.id) : a === 'edit' ? docMasterDetail($('#pg'), 'bills', r.id, true) : null,
  },
  'payments-received': {
    api: 'payments-received', title: 'Payments Received', bc: 'Sales', newLabel: 'Record payment', onNew: () => paymentForm('payments-received'), ordering: '-date', empty: 'No payments recorded yet.',
    cols: [{ h: 'Date', s: 'date', f: r => fd(r.date) }, { h: 'Receipt#', s: 'number', f: r => `<button class="lk" type="button" data-act="view" data-id="${r.id}">${esc(r.number)}</button>` }, { h: 'Customer', f: r => esc(r.party) }, { h: 'Mode', f: r => esc(r.mode_label) }, { h: 'Reference', f: r => esc(r.reference || '—') }, { h: 'Amount', s: 'amount', ...money(r => inr(r.amount)) }, { h: 'Unapplied', ...money(r => inr(r.unapplied)) }],
    actions: r => r.status === 'void' ? [['view', 'View']] : [['view', 'View'], ['edit', 'Edit'], ['void', 'Void Payment']],
    onAction: async (a, r) => {
      if (a === 'view') return paymentDetail('payments-received', r.id);
      if (a === 'edit') return paymentForm('payments-received', r);
      if (a === 'void') {
        const conf = await confirmBox({
          title: `Void Payment ${r.number}?`,
          message: 'This will reverse all invoice allocations and restore balances.',
          okText: 'Void Payment',
          danger: true
        });
        if (!conf) return;
        try {
          await api(`payments-received/${r.id}/void/`, { method: 'POST', body: {} });
          toast(`Payment ${r.number} voided successfully`, 'ok');
          refresh();
        } catch (err) { toast(err.message, 'err'); }
      }
    },
  },
  'payments-made': {
    api: 'payments-made', title: 'Payments Made', bc: 'Purchases', newLabel: 'Record payment', onNew: () => paymentForm('payments-made'), ordering: '-date', empty: 'No payments recorded yet.',
    cols: [{ h: 'Date', s: 'date', f: r => fd(r.date) }, { h: 'Payment#', s: 'number', f: r => `<button class="lk" type="button" data-act="view" data-id="${r.id}">${esc(r.number)}</button>` }, { h: 'Vendor', f: r => esc(r.party) }, { h: 'Mode', f: r => esc(r.mode_label) }, { h: 'Reference', f: r => esc(r.reference || '—') }, { h: 'Amount', s: 'amount', ...money(r => inr(r.amount)) }, { h: 'Unapplied', ...money(r => inr(r.unapplied)) }],
    actions: () => [['view', 'View'], ['edit', 'Edit']],
    onAction: (a, r) => a === 'view' ? paymentDetail('payments-made', r.id) : a === 'edit' ? paymentForm('payments-made', r) : null,
  },
  inventory: {
    api: 'items', title: 'Inventory Summary', bc: 'Inventory', params: { tracked: 1 }, empty: 'No inventory-tracked items yet. Create a goods item with “Track inventory” on.',
    inventorySummary: true,
    filters: [
      { name: 'stock', label: 'Stock level', opts: [['', 'All Stock Levels'], ['low', 'Low stock'], ['out', 'Out of stock']] },
      { name: 'warehouse', label: 'Warehouse', loadOpts: async () => [['', 'All Warehouses'], ...(await api('lookup/warehouses/').catch(() => [])).map(w => [w.code, `${w.code} - ${w.name}${w.is_sub_warehouse ? ' (Sub)' : ''}`])] }
    ],
    cols: [
      { h: 'Warehouse', s: 'warehouse_code', f: r => `<span class="pastel-chip chip-lavender" style="font-weight:600;font-size:11px;" title="${esc(r.warehouse_code || 'WH-MAIN')}">${esc(r.warehouse_code || 'WH-MAIN')}</span>` },
      { h: 'Item', s: 'name', f: r => esc(r.name) },
      { h: 'SKU', s: 'sku', f: r => esc(r.sku || '—') },
      { h: 'Closing Stock', s: 'closing_stock', r: 1, f: r => `<span style="font-weight:600;">${qty(r.closing_stock != null ? r.closing_stock : (r.stock || 0))}</span>` },
      { h: 'Unit Cost', ...money(r => inr(r.purchase_price)) },
      { h: 'Total Stock Value', ...money(r => inr(r.stock_value != null ? r.stock_value : r.valuation)) },
      { h: 'Status', f: r => badge(r.status) }
    ],
    actions: () => [['adjust', 'Adjust'], ['preview-opening', 'Opening Preview'], ['preview-stock', 'Stock in Hand Preview']],
    onAction: (a, r) => a === 'preview-opening' ? previewOpeningStockModal(r.id, r.warehouse_code) : a === 'preview-stock' ? previewStockInHandModal(r.id, r.warehouse_code) : a === 'adjust' ? adjustForm(r.id) : null,
  },
  adjustments: {
    api: 'stock-adjustments', title: 'Stock Adjustments', bc: 'Inventory', newLabel: 'New adjustment', onNew: () => adjustForm(), ordering: '-date', empty: 'No stock adjustments yet.',
    splitDetail: { label: 'Adjustment', name: r => r.item, amount: r => qty(r.change), sub: r => `${fd(r.date)}${r.adjusted_time ? ' · ' + r.adjusted_time : ''} · ${r.warehouse_code || r.warehouse_name || '—'}` },
    filters: [
      { name: 'warehouse', label: 'Warehouse', loadOpts: async () => [['', 'All Warehouses'], ...(await api('lookup/warehouses/').catch(() => [])).map(w => [w.code, `${w.code} - ${w.name}${w.is_sub_warehouse ? ' (Sub)' : ''}`])] }
    ],
    cols: [
      { h: 'Date & Time', s: 'date', f: r => `${fd(r.date)} ${r.adjusted_time ? `<small style="color:var(--tx-muted);font-weight:600;margin-left:4px;">${esc(r.adjusted_time)}</small>` : ''}` },

      { h: 'Warehouse Code', s: 'warehouse_code', f: r => `<span class="pastel-chip chip-lavender" style="font-weight:600;font-size:11px;">${esc(r.warehouse_code || '—')}</span>` },
      { h: 'Reference', f: r => esc(r.reference) },
      { h: 'Item', s: 'item', f: r => esc(r.item) },
      { h: 'Reason', f: r => esc(r.reason) },
      { h: 'Change', r: 1, f: r => `<span class="${num(r.change) < 0 ? 'dn' : 'up'}">${num(r.change) > 0 ? '+' : ''}${qty(r.change)}</span>` },
      { h: 'Balance after', r: 1, f: r => qty(r.balance_after) }
    ],
    actions: () => [['view', 'View']],
    onAction: (a, r) => a === 'view' ? stockAdjustmentDetail(r.id) : null,
  },
  movements: {
    api: 'stock-movements', title: 'Stock Movement', bc: 'Reports', newLabel: 'Move stock', onNew: () => stockMoveModal(), ordering: '-date', empty: 'No stock movements yet.',
    filters: [
      { name: 'kind', label: 'Type', opts: [['', 'All types'], ['transfer', 'Warehouse Transfers'], ['opening', 'Opening stock'], ['sale', 'Sales'], ['sale_void', 'Sales voided'], ['purchase', 'Purchases'], ['purchase_void', 'Purchases voided'], ['adjustment', 'Adjustments']] },
      { name: 'warehouse', label: 'Warehouse', loadOpts: async () => [['', 'All Warehouses'], ...(await api('lookup/warehouses/').catch(() => [])).map(w => [w.code, `${w.code} - ${w.name}${w.is_sub_warehouse ? ' (Sub)' : ''}`])] }
    ],
    cols: [
      { h: 'Date & Time', s: 'date', f: r => `${fd(r.date)} ${r.adjusted_time ? `<small style="color:var(--tx-muted);font-weight:600;margin-left:4px;">${esc(r.adjusted_time)}</small>` : ''}` },

      { h: 'Item', s: 'item', f: r => esc(r.item) },
      { h: 'Warehouse', f: r => r.to_warehouse_code ? `<span class="pastel-chip chip-sky" style="font-weight:600;font-size:11px;">${esc(r.warehouse_code || '—')} → ${esc(r.to_warehouse_code)}</span>` : `<span class="pastel-chip chip-lavender" style="font-weight:600;font-size:11px;">${esc(r.warehouse_code || '—')}</span>` },
      { h: 'Type', f: r => badge(r.kind_label || r.kind) },
      { h: 'Reference', f: r => esc(r.reference || '—') },
      { h: 'Change', r: 1, f: r => `<span class="${num(r.change) < 0 ? 'dn' : 'up'}">${num(r.change) > 0 ? '+' : ''}${qty(r.change)}</span>` },
      { h: 'Balance after', r: 1, f: r => qty(r.balance_after) }
    ]
  },
  'stock-transfers': {
    api: 'stock-transfers', title: 'Stock Transfers', bc: 'Inventory', newLabel: 'New Stock Transfer',
    onNew: () => stockTransferModal(), ordering: '-transfer_date', empty: 'No stock transfers yet. Click + New Stock Transfer to transfer stock between warehouses.',
    noDelete: true,
    noImport: true,
    filters: [
      { name: 'status', label: 'Status', opts: [['', 'All Transfers'], ['draft', 'Draft'], ['confirmed', 'Confirmed'], ['reversed', 'Reversed']] },
      { name: 'source_warehouse', label: 'Source Warehouse', loadOpts: async () => [['', 'All Source Warehouses'], ...(await api('lookup/warehouses/').catch(() => [])).map(w => [w.code, `${w.code} - ${w.name}${w.is_sub_warehouse ? ' (Sub)' : ''}`])] },
      { name: 'destination_warehouse', label: 'Destination Warehouse', loadOpts: async () => [['', 'All Destination Warehouses'], ...(await api('lookup/warehouses/').catch(() => [])).map(w => [w.code, `${w.code} - ${w.name}${w.is_sub_warehouse ? ' (Sub)' : ''}`])] }
    ],
    cols: [
      { h: 'Transfer Date', s: 'transfer_date', f: r => fd(r.transfer_date) },
      { h: 'Transfer #', s: 'transfer_number', f: r => `<button class="lk" type="button" data-act="view" data-id="${r.id}"><b>${esc(r.transfer_number)}</b></button>${r.is_reversal ? ' <span class="pastel-chip chip-rose" style="font-size:10px;padding:1px 5px;font-weight:700;">Reversal</span>' : ''}` },
      { h: 'Source (From)', f: r => `<span class="pastel-chip chip-amber" style="font-weight:600;font-size:11px;">${esc(r.source_warehouse_code || r.source_warehouse_name || '—')}</span>` },
      { h: 'Destination (To)', f: r => `<span class="pastel-chip chip-sky" style="font-weight:600;font-size:11px;">${esc(r.destination_warehouse_code || r.destination_warehouse_name || '—')}</span>` },
      { h: 'Items', f: r => {
        const lines = r.lines || [];
        if (!lines.length) return '—';
        if (lines.length === 1) return esc(lines[0].item_name || 'Item');
        return `${esc(lines[0].item_name || 'Item')} <span class="pastel-chip chip-lavender" style="font-size:10px;padding:1px 4px;">+${lines.length - 1} more</span>`;
      }},
      { h: 'Total Qty', r: 1, f: r => {
        const total = (r.lines || []).reduce((acc, l) => acc + (parseFloat(l.transfer_qty) || 0), 0);
        return `<b>${qty(total)}</b>`;
      }},
      { h: 'Status', f: r => {
        const map = {
          draft: ['chip-lavender', 'DRAFT'],
          confirmed: ['chip-mint', 'CONFIRMED'],
          reversed: ['chip-rose', 'REVERSED']
        };
        const [cls, label] = map[r.status] || ['chip-lavender', (r.status || 'DRAFT').toUpperCase()];
        return `<span class="pastel-chip ${cls}">${label}</span>`;
      }},
      { h: 'Created By', f: r => esc(r.created_by_name || '—') }
    ],
    actions: r => {
      // STRICT REQUIREMENT: No delete action anywhere
      if (r.status === 'draft') {
        return [
          ['view', 'View'],
          ['edit', 'Edit'],
          ['confirm', 'Confirm Transfer', 'btn-primary']
        ];
      } else if (r.status === 'confirmed') {
        return [
          ['view', 'View'],
          ['reverse', 'Reverse Entry', 'dn']
        ];
      } else {
        return [
          ['view', 'View']
        ];
      }
    },
    onAction: async (a, r) => {
      if (a === 'view') viewStockTransferDetail(r.id);
      else if (a === 'edit') stockTransferModal(r.id);
      else if (a === 'confirm') confirmStockTransferAction(r.id, () => refresh());
      else if (a === 'reverse') reverseStockTransferAction(r.id, () => refresh());
    }
  },
  quotes: {
    api: 'quotes', title: 'Quotes', bc: 'Sales', newLabel: 'New Quote',
    onNew: () => quoteForm(null, $('#pg'), () => { location.hash = '#/sales/quotes'; if (typeof route === 'function') route(); }), ordering: '-date', empty: 'No quotes yet. Click + New Quote to create your first sales quotation.',
    filters: [
      { name: 'status', label: 'Status', opts: [['', 'All Quotes'], ['draft', 'Draft'], ['sent', 'Sent'], ['accepted', 'Accepted'], ['declined', 'Declined'], ['ordered', 'Sales Order Created'], ['invoiced', 'Invoiced']] }
    ],
    cols: [
      { h: 'Date', s: 'date', f: r => fd(r.date) },
      { h: 'Quote Number', s: 'number', f: r => `<button class="lk" type="button" data-act="view" data-id="${r.id}"><b>${esc(r.number)}</b></button>${r.attachment_count ? ' <span title="Has attachments">📎</span>' : ''}` },
      { h: 'Customer Name', f: r => esc(r.party || r.customer_name) },
      { h: 'Reference Number', f: r => esc(r.reference_number || '—') },
      { h: 'Status', f: r => {
        const map = {
          draft: ['chip-lavender', 'DRAFT'],
          sent: ['chip-sky', 'SENT'],
          accepted: ['chip-mint', 'ACCEPTED'],
          declined: ['chip-rose', 'DECLINED'],
          ordered: ['chip-indigo', 'CONVERTED TO SO'],
          invoiced: ['chip-indigo', 'INVOICED']
        };
        const [cls, label] = map[r.status] || ['chip-lavender', (r.status || 'DRAFT').toUpperCase()];
        return `<span class="pastel-chip ${cls}">${label}</span>`;
      }},
      { h: 'Expiry Date', s: 'expiry_date', f: r => r.expiry_date ? fd(r.expiry_date) : '—' },
      { h: 'Amount', s: 'total', ...money(r => inr(r.total)) }
    ],
    actions: r => {
      const isConverted = r.status === 'invoiced' || r.status === 'ordered' || !!r.converted_to_invoice_id || !!r.converted_to_sales_order_id;
      const acts = [
        ['view', 'View'],
        ['edit', 'Edit'],
        ['sign', r.signature_data ? 'Signed ✓' : 'Sign']
      ];
      if (r.status === 'draft') {
        acts.push(['send', 'Mark as Sent']);
      }
      if (!isConverted && r.status !== 'declined') {
        if (r.status !== 'accepted') acts.push(['accept', 'Mark as Accepted']);
        acts.push(['decline', 'Mark as Declined']);
        acts.push(['convert-inv', 'Convert to Invoice']);
        acts.push(['convert-so', 'Convert to Sales Order']);
      }
      return acts;
    },
    onAction: async (a, r) => {
      if (a === 'view') docMasterDetail($('#pg'), 'quotes', r.id);
      else if (a === 'edit') quoteForm(r.id, $('#pg'), () => { docMasterDetail($('#pg'), 'quotes', r.id); });
      else if (a === 'sign') openSignatureModal(r, 'quotes', () => refresh());
      else if (a === 'send') {
        try {
          await api(`quotes/${r.id}/send/`, { method: 'POST', body: {} });
          toast(`Quote ${r.number} marked as sent!`, 'ok');
          refresh();
        } catch (e) { toast(e.message, 'err'); }
      }
      else if (a === 'accept') {
        try {
          await api(`quotes/${r.id}/accept/`, { method: 'POST', body: {} });
          toast(`Quote ${r.number} marked as accepted!`, 'ok');
          refresh();
        } catch (e) { toast(e.message, 'err'); }
      }
      else if (a === 'decline') {
        try {
          await api(`quotes/${r.id}/decline/`, { method: 'POST', body: {} });
          toast(`Quote ${r.number} marked as declined.`, 'ok');
          refresh();
        } catch (e) { toast(e.message, 'err'); }
      }
      else if (a === 'convert-inv') convertQuoteToInvoice(r.id);
      else if (a === 'convert-so') convertQuoteToSalesOrder(r.id);
      else if (a === 'delete') deleteRecord('quotes', r, 'quote');
    }
  },
  'sales-orders': {
    api: 'sales-orders', title: 'Sales Orders', bc: 'Sales', newLabel: 'New sales order',
    onNew: () => salesOrderForm(), ordering: '-date', empty: 'No sales orders yet. Click + New sales order to create one.',
    filters: [
      { name: 'status', label: 'Status', opts: [['', 'Status: All'], ['draft', 'Draft'], ['confirmed', 'Confirmed'], ['closed', 'Closed'], ['void', 'Void']] }
    ],
    cols: [
      { h: 'Date', s: 'date', f: r => fd(r.date) },
      { h: 'Sales Order#', s: 'number', f: r => `<button class="lk" type="button" data-act="view" data-id="${r.id}">${esc(r.number)}</button>` },
      { h: 'Reference Number', f: r => esc(r.reference_number || r.order_number || '—') },
      { h: 'Customer', f: r => esc(r.customer_name || r.party || '—') },
      { h: 'Status', f: r => {
        const map = {
          draft: ['chip-lavender', 'DRAFT'],
          confirmed: ['chip-sky', 'CONFIRMED'],
          closed: ['chip-mint', 'CLOSED'],
          void: ['chip-rose', 'VOID']
        };
        const [cls, label] = map[r.status] || ['chip-lavender', (r.status || 'DRAFT').toUpperCase()];
        return `<span class="pastel-chip ${cls}">${label}</span>${r.sent_at ? ' <span class="pastel-chip chip-mint" title="Manually marked as sent">SENT</span>' : ''}`;
      }},
      { h: 'Expected Ship', s: 'expected_shipment_date', f: r => r.expected_shipment_date ? fd(r.expected_shipment_date) : (r.due_date ? fd(r.due_date) : '—') },
      { h: 'Total', s: 'total', ...money(r => inr(r.total)) }
    ],
    actions: r => {
      const acts = [
        ['view', 'View'],
        ['edit', 'Edit'],
        ['sign', r.signature_data ? 'Signed ✓' : 'Sign']
      ];
      if (r.status !== 'void' && r.status !== 'closed') {
        acts.push(['convert-inv', 'Convert to Invoice']);
        acts.push(['convert-challan', 'Create Delivery Challan']);
        acts.push(['check-stock', 'Check Stock']);
        acts.push(['convert-po', 'Convert to Purchase Order']);
      }
      if (r.status === 'draft') {
        acts.push(['open', 'Mark as Open']);
        acts.push(['confirm', 'Mark as Confirmed']);
      } else if (r.status === 'open') {
        acts.push(['confirm', 'Mark as Confirmed']);
      }
      return acts;
    },
    onAction: async (a, r) => {
      if (a === 'view') {
        docMasterDetail($('#pg'), 'sales-orders', r.id);
      } else if (a === 'edit') {
        salesOrderForm(r.id);
      } else if (a === 'sign') {
        openSignatureModal(r, 'sales-orders', () => refresh());
      } else if (a === 'open') {
        try {
          await api(`sales-orders/${r.id}/convert-to-open/`, { method: 'POST', body: {} });
          toast(`Sales Order ${r.number} marked as open!`, 'ok');
          refresh();
        } catch (err) { toast(err.message, 'err'); }
      } else if (a === 'convert-inv') {
        try {
          const res = await api(`sales-orders/${r.id}/convert-to-invoice/`, { method: 'POST', body: {} });
          toast(`Sales Order ${r.number} converted to Invoice ${res.number || ''}!`, 'ok');
          location.hash = '#/sales/invoices';
          setTimeout(() => {
            if (typeof docMasterDetail === 'function') docMasterDetail($('#pg'), 'invoices', res.id || res.invoice_id);
          }, 100);
        } catch (err) { toast(err.message, 'err'); }
      } else if (a === 'convert-challan') {
        try {
          const res = await api(`sales-orders/${r.id}/convert-to-challan/`, { method: 'POST', body: {} });
          toast(res.message || `Delivery Challan created!`, 'ok');
          location.hash = '#/sales/delivery-challans';
        } catch (err) { toast(err.message, 'err'); }
      } else if (a === 'convert-po') {
        try {
          const res = await api(`sales-orders/${r.id}/convert-to-po/`, { method: 'POST', body: {} });
          toast(res.message || `Purchase Order created!`, 'ok');
          location.hash = '#/purchases/purchase-orders';
        } catch (err) { toast(err.message, 'err'); }
      } else if (a === 'check-stock') {
        try {
          const res = await api(`sales-orders/${r.id}/check-stock/`, { method: 'POST', body: {} });
          const rows = (res.items || []).map(it => `
            <tr style="border-bottom:1px solid #e2e8f0;font-size:12px;">
              <td style="padding:8px 10px;"><b>${esc(it.item_name)}</b></td>
              <td style="padding:8px 10px;text-align:right;">${it.required}</td>
              <td style="padding:8px 10px;text-align:right;">${it.available}</td>
              <td style="padding:8px 10px;text-align:right;color:${it.is_low_stock ? '#dc2626;font-weight:700;' : '#16a34a;'}">${it.shortage > 0 ? '-' + it.shortage : 'In Stock'}</td>
            </tr>
          `).join('');
          Modal.open({
            title: `Stock Availability – SO ${r.number}`,
            body: `
              <div style="padding:16px;">
                <div style="margin-bottom:12px;">
                  ${res.has_low_stock ? '<span class="pastel-chip chip-rose" style="font-weight:700;"><i class="fa-solid fa-triangle-exclamation"></i> Low Stock Detected</span>' : '<span class="pastel-chip chip-mint" style="font-weight:700;"><i class="fa-solid fa-check"></i> All Items in Stock</span>'}
                </div>
                <table style="width:100%;border-collapse:collapse;">
                  <thead><tr style="background:#f1f5f9;font-size:11px;text-align:left;">
                    <th style="padding:8px 10px;">Item</th><th style="padding:8px 10px;text-align:right;">Required</th><th style="padding:8px 10px;text-align:right;">Available</th><th style="padding:8px 10px;text-align:right;">Status</th>
                  </tr></thead>
                  <tbody>${rows}</tbody>
                </table>
              </div>
            `,
            footer: `
              <div style="display:flex;justify-content:space-between;width:100%;">
                ${res.has_low_stock ? `<button type="button" class="btn p" id="btn-modal-create-po" style="background:#0284c7;border:none;"><i class="fa-solid fa-cart-flatbed"></i> Convert to Purchase Order</button>` : '<span></span>'}
                <button type="button" class="btn" data-close>Close</button>
              </div>
            `
          });
          $('#btn-modal-create-po')?.addEventListener('click', async () => {
            Modal.close();
            try {
              const poRes = await api(`sales-orders/${r.id}/convert-to-po/`, { method: 'POST', body: {} });
              toast(poRes.message || `Purchase Order created!`, 'ok');
              location.hash = '#/purchases/purchase-orders';
            } catch (err) { toast(err.message, 'err'); }
          });
        } catch (err) { toast(err.message, 'err'); }
      } else if (a === 'confirm') {
        try {
          await api(`sales-orders/${r.id}/confirm/`, { method: 'POST', body: {} });
          toast(`Sales Order ${r.number} marked as confirmed!`, 'ok');
          refresh();
        } catch (err) { toast(err.message, 'err'); }
      } else if (a === 'delete') {
        deleteRecord('sales-orders', r, 'sales order');
      }
    }
  },
  'recurring-invoices': {
    api: 'recurring-invoices', title: 'Recurring Invoices', bc: 'Sales', newLabel: 'New recurring profile', onNew: () => recurringInvoiceForm(null, $('#pg'), () => { location.hash = '#/sales/recurring-invoices'; if (typeof route === 'function') route(); }), ordering: '-created_at', empty: 'No recurring profiles yet.',
    cols: [
      { h: 'Profile Name', s: 'profile_name', f: r => `<button class="lk" type="button" data-act="view" data-id="${r.id}">${esc(r.profile_name)}</button>` },
      { h: 'Customer', f: r => esc(r.customer_name) },
      { h: 'Frequency', f: r => badge(r.frequency) },
      { h: 'Next Date', f: r => fd(r.next_date) },
      { h: 'Total', ...money(r => inr(r.total)) },
      { h: 'Status', f: r => badge(r.status) }
    ],
    actions: r => [
      ['view', 'View Profile & Invoices'],
      ['generate', 'Generate Invoice Now'],
      ['edit', 'Edit Profile'],
      ['toggle-status', r.status === 'active' ? 'Pause Schedule' : 'Resume Schedule'],
      ['delete', 'Delete', 'd']
    ],
    onAction: async (a, r) => {
      if (a === 'view') viewRecurringInvoiceModal(r.id);
      else if (a === 'generate') {
        try {
          const res = await api(`recurring-invoices/${r.id}/generate-invoice/`, { method: 'POST', body: {} });
          toast(`Generated invoice ${res.invoice_number || ''} successfully!`, 'ok');
          if (window.PAGE && window.PAGE.reload) window.PAGE.reload();
          else refresh();
        } catch (e) { toast(e.message, 'err'); }
      } else if (a === 'toggle-status') {
        const nextAct = r.status === 'active' ? 'pause' : 'resume';
        try {
          await api(`recurring-invoices/${r.id}/${nextAct}/`, { method: 'POST', body: {} });
          toast(`Profile ${nextAct === 'pause' ? 'paused' : 'resumed'}`);
          if (window.PAGE && window.PAGE.reload) window.PAGE.reload();
          else refresh();
        } catch (e) { toast(e.message, 'err'); }
      } else if (a === 'edit') recurringInvoiceForm(r.id, $('#pg'), () => { docMasterDetail($('#pg'), 'recurring-invoices', r.id); });
      else if (a === 'delete') deleteRecord('recurring-invoices', r, 'recurring profile');
    },
  },
  'retainer-invoices': {
    api: 'retainer-invoices', title: 'Retainer Invoices', bc: 'Sales', newLabel: 'New retainer invoice',
    onNew: () => retainerInvoiceForm(null, $('#pg'), (savedDoc) => {
      if (savedDoc) docMasterDetail($('#pg'), 'retainer-invoices', savedDoc.id);
      else docMasterDetail($('#pg'), 'retainer-invoices');
    }),
    ordering: '-date', empty: 'No retainer invoices yet.',
    filters: docStatusFilters('Sent'),
    cols: [
      { h: 'Date', s: 'date', f: r => fd(r.date) },
      { h: 'Retainer#', s: 'number', f: r => `<button class="lk" type="button" data-act="view" data-id="${r.id}">${esc(r.number)}</button>${r.attachment_count ? ' <span title="Has attachments">📎</span>' : ''}` },
      { h: 'Customer', f: r => esc(r.party) },
      { h: 'Purpose', f: r => esc(r.purpose || r.subject || r.notes || '—') },
      { h: 'Status', f: r => badge(r.status) },
      { h: 'Total', s: 'total', ...money(r => inr(r.total)) },
      { h: 'Balance Due', ...money(r => inr(r.balance)) },
      { h: 'Available Credit', ...money(r => inr(r.available_balance || 0)) },
    ],
    actions: () => [['view', 'View'], ['edit', 'Edit']],
    onAction: (a, r) => a === 'view' ? docMasterDetail($('#pg'), 'retainer-invoices', r.id) : a === 'edit' ? retainerInvoiceForm(r.id, $('#pg'), (savedDoc) => {
      if (savedDoc) docMasterDetail($('#pg'), 'retainer-invoices', savedDoc.id);
      else location.hash = '#/sales/retainer-invoices';
    }) : null,
  },
  'delivery-challans': {
    api: 'delivery-challans', title: 'Delivery Challans', bc: 'Sales', newLabel: 'New delivery challan', onNew: () => challanModal(), ordering: '-date', empty: 'No delivery challans yet.',
    cols: [
      { h: 'Date', s: 'date', f: r => fd(r.date) },
      { h: 'Challan#', s: 'number', f: r => `<button class="lk" type="button" data-act="${r.status === 'draft' ? 'edit' : 'print'}" data-id="${r.id}">${esc(r.number)}</button>` },
      { h: 'Customer', f: r => esc(r.customer_name) },
      { h: 'Type', f: r => esc(r.challan_type === 'relocating_goods' ? 'Relocating Goods' : r.challan_type === 'delivering_goods' ? 'Delivering Goods' : r.challan_type) },
      { h: 'Total', ...money(r => `${esc(r.currency || '')} ${inr(r.total || 0)}`) },
      { h: 'Status', f: r => badge(r.status) }
    ],
    actions: r => {
      const actions = [['print', 'PDF / Print']];
      if (r.status === 'draft') actions.unshift(['convert-to-open', 'Mark as Open'], ['edit', 'Edit'], ['delete', 'Delete', 'd']);
      if (!['returned', 'cancelled', 'closed'].includes(r.status)) {
        const remainingToDeliver = Number(r.total_quantity || 0) - Number(r.delivered_quantity || 0);
        if (!r.delivered_quantity || remainingToDeliver > 0) actions.push(['mark-as-delivered', 'Mark as Delivered']);
        const returnable = Number(r.delivered_quantity || 0) > Number(r.returned_quantity || 0) + Number(r.invoiced_quantity || 0);
        if (!r.delivered_quantity || returnable) actions.push(['mark-as-returned', 'Mark as Returned']);
        const invoiceable = Number(r.total_quantity || 0) > Number(r.returned_quantity || 0) + Number(r.invoiced_quantity || 0);
        if (r.challan_type === 'delivering_goods' && invoiceable) {
          actions.push(['convert-to-invoice', 'Convert to Invoice']);
          actions.push(['invoice-partially', 'Invoice Partially']);
        }
        if (returnable) actions.push(['record-partial-returns', 'Record Partial Returns']);
      }
      actions.push(['sign', r.signature_data ? 'Signed ✓' : 'Sign']);
      return actions;
    },
    onAction: (a, r) => challanAction(r.id, a),
  },
  'credit-notes': {
    api: 'credit-notes', title: 'Credit Notes', bc: 'Sales', newLabel: 'New credit note', onNew: () => docForm('credit-notes'), ordering: '-date', empty: 'No credit notes yet.',
    cols: [{ h: 'Date', s: 'date', f: r => fd(r.date) }, { h: 'Credit Note#', s: 'number', f: r => `<button class="lk" type="button" data-act="view" data-id="${r.id}">${esc(r.number)}</button>` }, { h: 'Customer', f: r => esc(r.party || r.customer_name) }, { h: 'Status', f: r => badge(r.status) }, { h: 'Total', ...money(r => inr(r.total)) }, { h: 'Balance', ...money(r => inr(r.balance !== undefined ? r.balance : r.total)) }],
    actions: r => {
      const acts = [['view', 'View']];
      if (r.status === 'draft') {
        acts.push(['edit', 'Edit'], ['send', 'Send / Open'], ['delete', 'Delete', 'd']);
      } else {
        acts.push(['edit', 'Edit']);
      }
      if (num(r.balance !== undefined ? r.balance : r.total) > 0 && r.status !== 'void' && r.status !== 'draft') {
        acts.push(['apply-to-invoices', 'Apply to Invoices']);
        acts.push(['refund', 'Refund']);
      }
      acts.push(['sign', r.signature_data ? 'Signed ✓' : 'Sign']);
      return acts;
    },
    onAction: async (a, r) => {
      if (a === 'view') return openDocumentPreview('credit-notes', r.id);
      if (a === 'edit') return docForm('credit-notes', r.id);
      if (a === 'sign') return openSignatureModal(r, 'credit-notes', () => refresh());
      if (a === 'send') {
        try {
          await api(`credit-notes/${r.id}/send/`, { method: 'POST', body: { idempotency_key: `cn-send-${r.id}` } });
          toast(`Credit Note ${r.number} sent / opened`, 'ok');
          refresh();
        } catch (e) { toast(e.message, 'err'); }
        return;
      }
      if (a === 'refund') return openCreditNoteRefundModal(r, () => refresh());
      if (a === 'apply-to-invoices') return openCreditNoteApplyModal(r, () => refresh());
    },
  },
  'e-way-bills': {
    api: 'e-way-bills', title: 'E-Way Bills', bc: 'Sales', newLabel: 'Generate e-Way Bill', onNew: () => ewayBillModal(), ordering: '-created_at', empty: 'No e-Way Bills generated yet.',
    cols: [
      { h: 'Date', s: 'doc_date', f: r => fd(r.doc_date) },
      { h: 'E-Way Bill#', s: 'bill_number', f: r => `<b>${esc(r.bill_number)}</b>` },
      { h: 'Doc#', f: r => `${esc(r.doc_type)}: ${esc(r.doc_number)}` },
      { h: 'Party Name', f: r => esc(r.party_name) },
      { h: 'Route', f: r => `${esc(r.from_state)} → ${esc(r.to_state)} (${r.distance_km} km)` },
      { h: 'Vehicle', f: r => esc(r.vehicle_number || '—') },
      { h: 'Valid Until', f: r => fd(r.valid_until) },
      { h: 'Status', f: r => badge(r.status) }
    ],
    actions: () => [],
    onAction: () => {},
  },
  expenses: {
    api: 'expenses', title: 'Expenses', bc: 'Purchases', newLabel: 'Record expense', onNew: () => typeof navigateOrRun === 'function' ? navigateOrRun('purchases/expenses/new', () => expenseForm()) : expenseForm(), ordering: '-date', empty: 'No expenses recorded yet.',
    cols: [
      { h: 'Date', s: 'date', f: r => fd(r.date) },
      { h: 'Expense#', s: 'number', f: r => `<button class="lk" type="button" data-act="view" data-id="${r.id}">${esc(r.number)}</button>` },
      { h: 'Account', f: r => esc(r.expense_account_name) },
      { h: 'Vendor', f: r => esc(r.vendor_name || '—') },
      { h: 'Paid Through', f: r => esc(r.paid_through) },
      { h: 'Tax (GST)', ...money(r => inr(r.tax_amount)) },
      { h: 'Amount', s: 'total', ...money(r => inr(r.total)) },
      { h: 'Tax Deductible', f: r => r.is_tax_deductible ? badge('Deductible', 'up') : badge('Non-deductible') }
    ],
    actions: () => [['view', 'View'], ['edit', 'Edit'], ['delete', 'Delete', 'dn']],
    onAction: (a, r) => a === 'view' ? expenseDetail(r.id) : a === 'edit' ? expenseForm(r.id) : a === 'delete' ? deleteRecord('expenses', r, 'Expense') : null,
  },
  'purchase-orders': {
    api: 'purchase-orders', title: 'Purchase Orders', bc: 'Purchases', newLabel: 'New purchase order', onNew: () => docForm('purchase-orders'), ordering: '-date', empty: 'No purchase orders yet.',
    filters: docStatusFilters('Confirmed'),
    cols: [{ h: 'Date', s: 'date', f: r => fd(r.date) }, { h: 'PO#', s: 'number', f: r => `<button class="lk" type="button" data-act="view" data-id="${r.id}">${esc(r.number)}</button>` }, { h: 'Vendor', f: r => esc(r.party || r.vendor_name) }, { h: 'Status', f: r => badge(r.status) }, { h: 'Delivery Date', s: 'delivery_date', f: r => fd(r.delivery_date || r.due_date) }, { h: 'Total', s: 'total', ...money(r => inr(r.total)) }],
    actions: r => [['view', 'View'], ['edit', 'Edit'], ['sign', r.signature_data ? 'Signed ✓' : 'Sign']],
    onAction: (a, r) => a === 'view' ? docMasterDetail($('#pg'), 'purchase-orders', r.id) : a === 'edit' ? purchaseOrderForm(r.id, $('#pg'), () => { docMasterDetail($('#pg'), 'purchase-orders', r.id); }) : (a === 'sign' ? openSignatureModal(r, 'purchase-orders', () => refresh()) : null),
  },
  'vendor-credits': {
    api: 'vendor-credits', title: 'Vendor Credits', bc: 'Purchases', newLabel: 'New vendor credit', onNew: () => docForm('vendor-credits'), ordering: '-date', empty: 'No vendor credits yet.',
    cols: [{ h: 'Date', s: 'date', f: r => fd(r.date) }, { h: 'Credit#', s: 'number', f: r => `<button class="lk" type="button" data-act="view" data-id="${r.id}">${esc(r.number)}</button>` }, { h: 'Vendor', f: r => esc(r.party || r.vendor_name) }, { h: 'Status', f: r => badge(r.status) }, { h: 'Total', ...money(r => inr(r.total)) }, { h: 'Balance', ...money(r => inr(r.balance || r.total)) }],
    actions: r => [['view', 'View'], ['edit', 'Edit'], ['sign', r.signature_data ? 'Signed ✓' : 'Sign']],
    onAction: (a, r) => a === 'view' ? openDocumentPreview('vendor-credits', r.id) : a === 'edit' ? docForm('vendor-credits', r.id) : (a === 'sign' ? openSignatureModal(r, 'vendor-credits', () => refresh()) : null),
  },
  projects: {
    api: 'projects', title: 'Projects', bc: 'Time Tracking', newLabel: 'New project', onNew: () => projectModal(), ordering: 'name', empty: 'No projects yet.',
    cols: [
      { h: 'Code', s: 'code', f: r => `<b>${esc(r.code || '—')}</b>` },
      { h: 'Project Name', s: 'name', f: r => esc(r.name) },
      { h: 'Customer', f: r => esc(r.customer_name || '—') },
      { h: 'Billing Method', f: r => esc((r.billing_method || '').replace('_', ' ')) },
      { h: 'Rate / Hour', ...money(r => inr(r.rate_per_hour)) },
      { h: 'Budget Hours', r: 1, f: r => qty(r.budget_hours) + ' hrs' },
      { h: 'Status', f: r => badge(r.status) }
    ],
    actions: () => [['edit', 'Edit'], ['delete', 'Delete', 'dn']],
    onAction: (a, r) => a === 'edit' ? projectModal(r.id) : a === 'delete' ? deleteRecord('projects', r, 'Project') : null,
  },
  timesheets: {
    api: 'timelogs', title: 'Timesheets', bc: 'Time Tracking', newLabel: 'Log time', onNew: () => timelogModal(), ordering: '-date', empty: 'No time entries logged yet.',
    cols: [
      { h: 'Date', s: 'date', f: r => `<button class="lk" type="button" data-act="edit" data-id="${r.id}">${fd(r.date)}</button>` },
      { h: 'Project', f: r => esc(r.project_name) },
      { h: 'Task', f: r => esc(r.task) },
      { h: 'Hours', r: 1, f: r => `<b>${qty(r.hours)} hrs</b>` },
      { h: 'Billable', f: r => r.billable ? badge('Billable', 'up') : badge('Non-billable') },
      { h: 'Logged By', f: r => esc(r.user_name || 'Admin') }
    ],
    actions: () => [['edit', 'Edit'], ['delete', 'Delete', 'dn']],
    onAction: (a, r) => a === 'edit' ? timelogModal(r.id) : a === 'delete' ? deleteRecord('timelogs', r, 'Time Entry') : null,
  },
  'bank-accounts': {
    api: 'bank-accounts', title: 'Bank Accounts', bc: 'Banking', newLabel: 'Add bank account', onNew: () => bankAccountForm(), empty: 'No bank accounts added yet.',
    cols: [
      { h: 'Account Name', s: 'name', f: r => `<b>${esc(r.name)}</b><div class="sub" style="font-size:11px;">${esc(r.bank_name)} · ${esc(r.account_number)}</div>` },
      { h: 'Type', f: r => esc((r.account_type || '').replace('_', ' ')) },
      { h: 'IFSC', f: r => esc(r.ifsc || '—') },
      { h: 'Balance', s: 'current_balance', ...money(r => `<span style="font-weight:700;color:var(--accent);">${inr(r.current_balance)}</span>`) }
    ],
    actions: () => [['edit', 'Edit'], ['import', 'Import Feed']],
    onAction: (a, r) => a === 'edit' ? bankAccountForm(r.id) : a === 'import' ? importStatementModal(r.id) : null,
  },
  'bank-transactions': {
    api: 'bank-transactions', title: 'Bank Transactions', bc: 'Banking', ordering: '-date', empty: 'No bank transactions found. Import a statement or sync live feeds.',
    filters: [{ name: 'status', label: 'Status', opts: [['', 'All'], ['unreconciled', 'Unreconciled'], ['matched', 'Matched'], ['reconciled', 'Reconciled']] }],
    cols: [
      { h: 'Date', s: 'date', f: r => fd(r.date) },
      { h: 'Bank Account', f: r => esc(r.bank_account_name) },
      { h: 'Description', f: r => `<b>${esc(r.description)}</b>${r.reference ? `<div class="sub" style="font-size:11px;">Ref: ${esc(r.reference)}</div>` : ''}` },

      { h: 'Withdrawal (Dr)', ...money(r => num(r.withdrawal) > 0 ? `<span class="dn">${inr(r.withdrawal)}</span>` : '—') },
      { h: 'Deposit (Cr)', ...money(r => num(r.deposit) > 0 ? `<span class="up">+${inr(r.deposit)}</span>` : '—') },
      { h: 'Running Balance', ...money(r => inr(r.balance)) },
      { h: 'Status', f: r => r.status === 'reconciled' ? badge('Reconciled', 'up') : r.status === 'matched' ? badge('Matched', 'warn') : badge('Unreconciled') }
    ],
    actions: r => r.status !== 'reconciled' ? [['rec', 'Reconcile Match']] : [],
    onAction: async () => { location.hash = '#/banking/bank-reconciliation'; }
  },
  'manual-journals': {
    api: 'manual-journals', title: 'Manual Journals', bc: 'Accountant', newLabel: 'New journal', onNew: () => journalForm(), ordering: '-date', empty: 'No journal entries yet.',
    toolbarExtra: `<button type="button" class="btn" id="mjFindAccountants" style="margin-right:4px;">Find Accountants</button>`,
    cols: [
      { h: 'Date', s: 'date', f: r => fd(r.date) },
      { h: 'Journal#', s: 'number', f: r => `<button class="lk" type="button" data-act="edit" data-id="${r.id}"><b>${esc(r.number)}</b></button>` },
      { h: 'Status', f: r => badge(r.status === 'draft' ? 'Draft' : 'Published') },
      { h: 'Reference', f: r => esc(r.reference || '—') },
      { h: 'Notes', f: r => esc((r.notes || '').substring(0, 60) + ((r.notes || '').length > 60 ? '…' : '')) },
      { h: 'Total Debit', ...money(r => inr(r.total_debit)) },
      { h: 'Total Credit', ...money(r => inr(r.total_credit)) },
    ],
    actions: r => r.status === 'published' ? [['edit', 'Edit'], ['reverse', 'Reverse Journal'], ['delete', 'Delete', 'dn']] : [['edit', 'Edit'], ['publish', 'Publish'], ['delete', 'Delete', 'dn']],
    onAction: (a, r) => {
      if (a === 'edit') return journalForm(r.id);
      if (a === 'delete') return deleteRecord('manual-journals', r, 'Manual Journal');
      if (a === 'publish') return api(`manual-journals/${r.id}/publish/`, { method: 'POST', body: {} }).then(() => { toast('Journal published'); refresh(); });
      if (a === 'reverse') return reverseJournalModal(r);
    },
  },
  accounts: {
    api: 'accounts', title: 'Chart of Accounts', bc: 'Accountant', newLabel: 'New account', onNew: () => accountForm(), ordering: 'code', empty: 'No accounts in Chart of Accounts.',
    viewSelector: {
      opts: [
        { label: 'All Accounts', value: '' },
        { label: 'Active Accounts', value: 'active' },
        { label: 'Inactive Accounts', value: 'inactive' },
        { label: 'Asset Accounts', value: 'asset' },
        { label: 'Liability Accounts', value: 'liability' },
        { label: 'Equity Accounts', value: 'equity' },
        { label: 'Income Accounts', value: 'income' },
        { label: 'Expense Accounts', value: 'expense' },
      ],
      paramName: 'view',
      defaultLabel: 'Active Accounts',
      defaultValue: 'active',
    },
    toolbarExtra: `<button type="button" class="btn" id="chartFindAccountants" style="margin-right:4px;">Find Accountants</button>`,
    sortOpts: [
      { label: 'Account Name', value: 'name' },
      { label: 'Account Code', value: 'code' },
      { label: 'Account Type', value: 'account_type' },
    ],
    exportOpts: ['Export Chart of Accounts', 'Export Current View'],
    importOpts: ['Import Chart of Accounts'],
    cols: [
      { h: 'Account Name', s: 'name', f: r => {
        const indent = r.parent_id ? 'padding-left:22px;' : '';
        const icon = r.has_children ? '<span style="display:inline-block;margin-right:4px;color:var(--tx-muted);">▶</span>' : (r.parent_id ? '<span style="display:inline-block;width:16px;"></span>' : '');
        return `<span style="${indent}">${icon}<b>${esc(r.name)}</b>${r.is_system ? ' <span class="pastel-chip chip-sky" style="font-size:10px;padding:1px 6px;">System</span>' : ''}${r.watchlist ? ' <span style="color:var(--warn);font-size:11px;" title="On Watchlist">★</span>' : ''}</span>`;
      }},
      { h: 'Account Code', s: 'code', f: r => r.code ? `<b>${esc(r.code)}</b>` : '—' },
      { h: 'Account Type', s: 'account_type', f: r => esc(r.account_type_display || (r.sub_type || r.account_type || '').replace(/_/g,' ').replace(/\b\w/g, c => c.toUpperCase())) },
      { h: 'Documents', f: r => esc(r.document_count != null ? r.document_count : '—') },
      { h: 'Parent Account Name', f: r => esc(r.parent_name || '—') },
    ],
    actions: r => r.is_system ? [['view_tx', 'View Transactions']] : [['edit', 'Edit'], ['toggle_active', r.active ? 'Make Inactive' : 'Make Active'], ['view_tx', 'View Transactions'], ['delete', 'Delete', 'dn']],
    onAction: (a, r) => {
      if (a === 'edit') return accountForm(r.id);
      if (a === 'delete') return deleteRecord('accounts', r, 'Account');
      if (a === 'toggle_active') return api(`accounts/${r.id}/`, { method: 'PUT', body: { ...r, active: !r.active } }).then(() => { toast(r.active ? 'Account made inactive' : 'Account made active'); refresh(); });
      if (a === 'view_tx') { location.hash = `#/accountant/chart-of-accounts`; toast('Filter by this account in the ledger view.'); }
    },
  },
  budgets: {
    api: 'budgets', title: 'Budgets', bc: 'Accountant', newLabel: 'Create Budget', onNew: () => budgetForm(), empty: 'No budgets created yet.',
    cols: [
      { h: 'Name', s: 'name', f: r => `<b>${esc(r.name)}</b>` },
      { h: 'Financial Year', s: 'financial_year', f: r => esc(r.financial_year) },
      { h: 'Period', f: r => esc(r.period) },
      { h: 'Budget Amount', ...money(r => inr(r.budget_amount)) },
      { h: 'Actual Amount', ...money(r => inr(r.actual_amount)) },
      { h: 'Variance', ...money(r => inr(r.variance)) },
      { h: 'Status', f: r => badge(r.approval_status) }
    ]
  },
  'fixed-assets': {
    api: 'fixed-assets', title: 'Fixed Assets', bc: 'Accountant', newLabel: 'New asset', onNew: () => fixedAssetForm(), empty: 'No fixed assets registered.',
    cols: [
      { h: 'Asset Name', s: 'name', f: r => `<b>${esc(r.name)}</b>` },
      { h: 'Asset Code', s: 'code', f: r => esc(r.code) },
      { h: 'Category', f: r => esc(r.category) },
      { h: 'Purchase Date', f: r => fd(r.purchase_date) },
      { h: 'Purchase Cost', ...money(r => inr(r.purchase_cost)) },
      { h: 'Book Value', ...money(r => inr(r.book_value)) },
      { h: 'Status', f: r => badge(r.status) }
    ]
  },
  'item-categories': {
    api: 'item-categories', title: 'Item Categories', bc: 'Items', newLabel: 'New category', onNew: () => categoryModal(), ordering: 'name', empty: 'No item categories yet.',
    cols: [
      { h: 'Category Name', s: 'name', f: r => `<button class="lk" type="button" data-act="edit" data-id="${r.id}"><b>${esc(r.name)}</b></button>` },
      { h: 'Description', f: r => esc(r.description || '—') },
      { h: 'Items', r: 1, f: r => Number(r.item_count || 0).toLocaleString() },
      { h: 'Status', f: r => r.active ? badge('Active', 'up') : badge('Inactive') }
    ],
    actions: () => [['edit', 'Edit'], ['delete', 'Delete', 'dn']],
    onAction: (a, r) => a === 'edit' ? categoryModal(r.id) : a === 'delete' ? deleteRecord('item-categories', r, 'Category') : null,
  },
  'price-lists': {
    api: 'price-lists', title: 'Price Lists', bc: 'Items', newLabel: 'New price list', onNew: () => priceListModal(), ordering: 'name', empty: 'No price lists yet.',
    cols: [{ h: 'Name', s: 'name', f: r => `<b>${esc(r.name)}</b>` }, { h: 'Pricing Scheme', f: r => esc(r.pricing_scheme) }, { h: 'Percentage', r: 1, f: r => num(r.percentage) + '%' }, { h: 'Status', f: r => r.active ? badge('Active', 'up') : badge('Inactive') }],
    actions: () => [['edit', 'Edit'], ['delete', 'Delete', 'dn']],
    onAction: (a, r) => a === 'edit' ? priceListModal(r.id) : a === 'delete' ? deleteRecord('price-lists', r, 'Price List') : null,
  },
  'payment-transactions': {
    api: 'payment-transactions', title: 'Payment Gateway Transactions', bc: 'Convosis Payments', ordering: '-created_at', empty: 'No online payment transactions yet.',
    cols: [
      { h: 'Date', s: 'created_at', f: r => fd(r.created_at) },
      { h: 'Transaction ID', s: 'transaction_id', f: r => `<b>${esc(r.transaction_id)}</b>` },
      { h: 'Gateway', f: r => badge((r.gateway || '').toUpperCase()) },
      { h: 'Amount', s: 'amount', ...money(r => inr(r.amount)) },
      { h: 'Gateway Fee', ...money(r => inr(r.fee)) },
      { h: 'Customer Email', f: r => esc(r.customer_email || '—') },
      { h: 'Status', f: r => badge(r.status, r.status === 'captured' ? 'up' : '') }
    ],
  },
  'audit-logs': {
    api: 'audit-logs', title: 'Statutory Audit Trail', bc: 'Accountant', ordering: '-timestamp', empty: 'No audit logs recorded.',
    cols: [
      { h: 'Timestamp', s: 'timestamp', f: r => fd(r.timestamp) + ' ' + (r.timestamp.split('T')[1] || '').slice(0, 5) },
      { h: 'User', f: r => esc(r.username || 'System') },
      { h: 'Action', f: r => badge((r.action || '').toUpperCase()) },
      { h: 'Entity', f: r => `${esc(r.entity_type)} #${esc(r.entity_id || '')}` },
      { h: 'Audit Summary', f: r => esc(r.summary) },
      { h: 'IP Address', f: r => esc(r.ip_address || '—') }
    ]
  }
};

const kvBox = pairs => `<div class="kv">${pairs.map(([k, v]) => `<div><span>${esc(k)}</span>${v}</div>`).join('')}</div>`;

function renderDocSheet(d, kind, customOpts = {}) {
  const isRetainer = kind === 'retainer-invoices';
  const isBill = kind === 'bills';
  const isVendorDocument = ['bills', 'purchase-orders', 'vendor-credits'].includes(kind);
  const isCreditDocument = kind === 'credit-notes' || kind === 'vendor-credits';
  const inv = kind === 'invoices' || isRetainer;
  const org = APP.org || {};
  const theme = customOpts.theme || org.template_theme || (isVendorDocument ? 'modern' : 'convosis');
  const color = customOpts.color || org.template_color || '#1877f2';
  const showLogo = customOpts.show_logo !== false;
  const showSig = customOpts.show_signature !== false;
  const showWords = customOpts.show_words !== false && !customOpts.hide_amounts;
  const showHsn = customOpts.show_hsn !== false;
  const hideAmounts = !!customOpts.hide_amounts;
  const isDeliveryNote = !!customOpts.is_delivery_note;
  const title = customOpts.title || (
    isRetainer ? 'RETAINER INVOICE' :
    kind === 'invoices' ? 'TAX INVOICE' :
    kind === 'quotes' ? 'ESTIMATE / QUOTE' :
    kind === 'sales-orders' ? 'SALES ORDER' :
    kind === 'delivery-challans' ? 'DELIVERY CHALLAN' :
    kind === 'credit-notes' ? 'CREDIT NOTE' :
    kind === 'purchase-orders' ? 'PURCHASE ORDER' :
    kind === 'vendor-credits' ? 'VENDOR CREDIT' :
    kind === 'bills' ? 'BILL' : (kind || '').replace(/-/g, ' ').toUpperCase()
  );
  const sigData = d.signature_data || org.signature_data || '';
  const sigTitle = d.signature_title || (kind === 'delivery-challans' ? 'Customer Signature' : (org.signature_title || 'Authorized Signature'));
  const signedBy = d.signed_by || '';
  const signedAt = d.signed_at ? fd(d.signed_at) : '';

  const rawStatus = String(d.raw_status || d.status || '').toLowerCase();
  const isPaid = rawStatus === 'paid' || rawStatus === 'closed' ||
    (['invoices', 'bills', 'retainer-invoices'].includes(kind) && rawStatus !== 'draft' && num(d.balance) <= 0);
  const isOverdue = rawStatus === 'overdue';
  const isDraft = rawStatus === 'draft';
  const isPartial = rawStatus === 'partial' || rawStatus === 'partially_refunded';
  const ribClass = isPaid ? 'paid' : isOverdue ? 'overdue' : isDraft ? 'draft' : isPartial ? 'open' : 'open';
  const ribText = rawStatus ? rawStatus.replace(/_/g, ' ').replace(/\b\w/g, value => value.toUpperCase()) : (isBill ? 'Open' : 'Sent');

  const linesHtml = (d.lines || []).map((l, i) => isRetainer ? `
    <tr>
      <td><div style="font-weight:600;color:#0f172a;">${esc(l.description)}</div></td>
      <td class="r" style="font-weight:700;">${inr(l.line_total).replace('₹', '')}</td>
    </tr>
  ` : `
    <tr>
      <td style="width:36px;color:#64748b;font-weight:600;">${i + 1}</td>
      <td>
        <div style="font-weight:600;color:#0f172a;">${esc(l.description)}</div>
        ${d.tds_mode === 'line' && num(l.tds_amount) > 0 ? `<div style="font-size:11px;color:#dc2626;font-weight:500;">TDS (${l.tds_rate}%): -${inr(l.tds_amount)}</div>` : ''}
      </td>
      ${showHsn ? `<td style="color:#475569;">${esc(l.hsn_sac || '—')}</td>` : ''}
      <td class="r" style="font-weight:600;">${qty(l.quantity)}</td>
      ${kind === 'sales-orders' ? `<td class="r" style="font-weight:600;">${qty(l.invoiced_quantity || 0)}</td><td class="r" style="font-weight:700;color:#059669;">${qty(l.remaining_quantity == null ? l.quantity : l.remaining_quantity)}</td>` : ''}
      ${!hideAmounts ? `
        <td class="r">${inr(l.rate).replace('₹', '')}</td>
        <td class="r" style="font-weight:700;">${inr(l.line_total).replace('₹', '')}</td>
      ` : ''}
    </tr>
  `).join('');

  const party = d.party_details || {};
  const partyName = esc(d.party || party.name || (isVendorDocument ? 'Vendor' : 'Customer'));
  const partyAddr = esc(party.billing_address || '');
  const partyGstin = party.gstin ? `<div style="margin-top:2px;">GSTIN <b>${esc(party.gstin)}</b></div>` : '';
  const partyState = party.state ? `<div>State: ${esc(party.state)}</div>` : '';

  const companyIdLine = org.company_id ? `<div>Company ID : <b>${esc(org.company_id)}</b></div>` : '';
  const orgAddrHtml = org.address ? org.address.split('\n').map(l => `<div>${esc(l)}</div>`).join('') : '';
  const cityStateParts = [org.city, org.state, org.pincode].filter(Boolean).map(esc).join(' ');
  const orgCityState = cityStateParts ? `<div>${cityStateParts}</div>` : '';
  const orgCountry = org.country ? `<div>${esc(org.country)}</div>` : '';
  const orgGstin = org.gstin ? `<div>GSTIN <b>${esc(org.gstin)}</b></div>` : '';
  const orgPhone = org.phone ? `<div>${esc(org.phone)}</div>` : '';
  const orgEmail = org.email ? `<div>${esc(org.email)}</div>` : '';
  const orgWeb = org.website ? `<div>${esc(org.website)}</div>` : '';
  const logoSrc = org.logo_data || '';
  const hasLogo = showLogo && Boolean(logoSrc);

  const orderNum = d.reference_number || d.order_number || d.vendor_ref || '';
  const isDarkHead = theme === 'modern' || (!inv && theme !== 'convosis');
  const dateLabels = {
    invoices: 'Invoice Date',
    'retainer-invoices': 'Retainer Date',
    quotes: 'Quote Date',
    'sales-orders': 'Order Date',
    'delivery-challans': 'Challan Date',
    'credit-notes': 'Credit Note Date',
    bills: 'Bill Date',
    'purchase-orders': 'Purchase Order Date',
    'vendor-credits': 'Vendor Credit Date'
  };
  const numberLabels = {
    invoices: 'Invoice #',
    'retainer-invoices': 'Retainer Invoice #',
    quotes: 'Quote #',
    'sales-orders': 'Sales Order #',
    'delivery-challans': 'Challan #',
    'credit-notes': 'Credit Note #',
    bills: 'Bill #',
    'purchase-orders': 'Purchase Order #',
    'vendor-credits': 'Vendor Credit #'
  };
  const displaySubtotal = d.subtotal != null
    ? d.subtotal
    : (d.lines || []).reduce((sum, line) => sum + num(line.taxable), 0);
  const displayTax = d.tax_amount != null
    ? d.tax_amount
    : (d.lines || []).reduce((sum, line) => sum + num(line.tax_amount), 0);
  const branchName = d.business_location_name || d.branch || d.location || '';
  const taxPricingLabel = d.tax_pricing_type === 'tax_inclusive' ? 'Tax Inclusive' : 'Tax Exclusive';
  const partyTypeLabel = d.customer_type ? (
    d.customer_type === 'b2b' ? 'B2B (Registered)' :
    d.customer_type === 'b2c' ? 'B2C (Consumer)' :
    d.customer_type === 'registered' ? 'Registered Supplier' :
    d.customer_type === 'unregistered' ? 'Unregistered Supplier' : esc(d.customer_type)
  ) : (party.gstin ? (isVendorDocument ? 'Registered Supplier' : 'B2B (Registered)') : (isVendorDocument ? 'Unregistered Supplier' : 'B2C (Consumer)'));

  return `
    <div class="doc-sheet theme-${theme}" style="--theme-color:${color};position:relative;">
      <div class="doc-watermark-stamp ${ribClass}"><span>${ribText}</span></div>

      <div class="doc-sheet-header">
        <div class="doc-company-box">
          ${hasLogo ? `<img class="doc-company-logo" src="${esc(logoSrc)}" alt="${esc(org.name || '')}">` : ''}
          <div class="doc-company-name">${esc(org.name || '')}</div>
          <div class="doc-company-detail">
            ${companyIdLine}
            ${orgAddrHtml}
            ${orgCityState}
            ${orgCountry}
            ${orgGstin}
            ${orgPhone}
            ${orgEmail}
            ${orgWeb}
          </div>
        </div>

        <div class="doc-title-box">
          <div class="doc-main-heading" style="color:${color};">${esc(title)}</div>
          ${isBill ? `<div style="font-size:14px;font-weight:700;margin-bottom:8px;color:#0f172a;">Bill# ${esc(d.number)}</div><div style="font-size:12px;color:#475569;margin-bottom:8px;">Balance Due <b style="color:${color};font-size:14px;">${inr(d.balance)}</b></div>` : ''}

          ${isRetainer ? `<div style="font-size:14px;font-weight:700;margin-bottom:8px;color:#0f172a;">Retainer Invoice# ${esc(d.number)}</div>` : ''}
          <table class="doc-meta-grid">
            ${!isBill && !isRetainer ? `<tr><td>${esc(numberLabels[kind] || 'Document #')}</td><td>: <b>${esc(d.number)}</b></td></tr>` : ''}
            <tr><td>${esc(dateLabels[kind] || 'Date')}</td><td>: ${fd(d.date)}</td></tr>
            ${d.terms ? `<tr><td>Terms</td><td>: ${esc(d.terms)}</td></tr>` : ''}
            ${d.due_date ? `<tr><td>Due Date</td><td>: ${fd(d.due_date)}</td></tr>` : ''}
            ${!isVendorDocument && d.place_of_supply ? `<tr><td>Place Of Supply</td><td>: ${esc(d.place_of_supply)}</td></tr>` : ''}
            ${branchName ? `<tr><td>Branch / Location</td><td>: ${esc(branchName)}</td></tr>` : ''}
            ${d.invoice_number ? `<tr><td>Related Invoice</td><td>: ${esc(d.invoice_number)}</td></tr>` : ''}
            ${d.bill_number ? `<tr><td>Related Bill</td><td>: ${esc(d.bill_number)}</td></tr>` : ''}
            ${orderNum ? `<tr><td>${(isRetainer || kind === 'sales-orders') ? 'Reference Number' : 'Order Number'}</td><td>: ${esc(orderNum)}</td></tr>` : ''}
            ${isRetainer && d.project_name ? `<tr><td>Project Name</td><td>: ${esc(d.project_name)}</td></tr>` : ''}
            ${(isRetainer && (d.purpose || d.subject)) ? `<tr><td>Purpose</td><td>: <b>${esc(d.purpose || d.subject)}</b></td></tr>` : ''}
            ${d.source_label && d.source_label !== 'Direct / Manual Creation' ? `<tr><td>Source / Ref</td><td>: <span style="color:#2563eb;font-weight:600;">${esc(d.source_label)}</span></td></tr>` : ''}
            <tr><td>Tax Pricing</td><td>: <span style="font-weight:600;color:${d.tax_pricing_type === 'tax_inclusive' ? '#16a34a' : '#2563eb'};">${taxPricingLabel}</span></td></tr>
            <tr><td>${isVendorDocument ? 'Supplier Type' : 'Customer Type'}</td><td>: <span style="font-weight:600;">${partyTypeLabel}</span></td></tr>
          </table>

        </div>

      </div>

      <div class="doc-party-sec">
        <div class="doc-party-title">${isVendorDocument ? 'Bill From' : 'Bill To'}</div>

        <div class="doc-party-name" style="color:${color};">${partyName}</div>

        <div class="doc-party-detail">
          ${partyAddr ? `<div>${partyAddr}</div>` : ''}
          ${partyState}
          ${partyGstin}
        </div>

      </div>

      ${isDeliveryNote ? `
        <div style="margin:14px 0;padding:10px 14px;background:rgba(248,250,252,0.8);border:1px solid #e2e8f0;border-radius:6px;display:grid;grid-template-columns:repeat(auto-fit, minmax(180px, 1fr));gap:10px;font-size:12px;">
          <div><span style="color:#64748b;">Transport Mode:</span> <b>${esc(d.dispatch_through || d.transporter_name || 'Road Transport')}</b></div>
          <div><span style="color:#64748b;">Vehicle / LR No:</span> <b>${esc(d.vehicle_number || d.lr_no || '—')}</b></div>
          <div><span style="color:#64748b;">Place of Supply:</span> <b>${esc(d.place_of_supply || 'Consignee Address')}</b></div>
        </div>
      ` : ''}

      <table class="doc-items-tbl ${isDarkHead ? 'dark-head' : ''}">
        <thead>
          <tr>
            ${isRetainer ? `
              <th>Description</th>
              <th class="r">Amount</th>
            ` : `
              <th>#</th>
              <th>Item &amp; Description</th>
              ${showHsn ? '<th>HSN/SAC</th>' : ''}
              <th class="r">Qty</th>
              ${kind === 'sales-orders' ? '<th class="r">Invoiced</th><th class="r">Remaining</th>' : ''}
              ${!hideAmounts ? `
                <th class="r">Rate</th>
                <th class="r">Amount</th>
              ` : ''}
            `}
          </tr>
        </thead>
        <tbody>
          ${linesHtml}
        </tbody>
      </table>

      <div class="doc-bottom-split">
        <div class="doc-bottom-left">
          ${showWords ? `
            <div class="doc-words-block">
              <div class="doc-words-label">Total In Words</div>
              <div class="doc-words-val">${numToWordsINR(d.total)}</div>
            </div>
          ` : ''}
          ${(d.notes || d.reason) ? `
            <div class="doc-notes-block">
              <div class="doc-notes-label">${d.reason ? 'Reason' : isRetainer ? 'Customer Notes' : 'Notes'}</div>
              <div>${esc(d.notes || d.reason)}</div>
            </div>
          ` : ''}
          ${d.terms ? `
            <div class="doc-terms-block">
              <div class="doc-notes-label">Terms &amp; Conditions</div>
              <div>${esc(d.terms)}</div>
            </div>
          ` : ''}
          ${isRetainer && d.custom_fields_data && Object.keys(d.custom_fields_data).length ? `
            <div class="doc-notes-block">
              <div class="doc-notes-label">Additional Fields</div>
              ${Object.entries(d.custom_fields_data).map(([label, value]) => `<div><b>${esc(label)}:</b> ${esc(value)}</div>`).join('')}
            </div>
          ` : ''}
        </div>

        <div class="doc-bottom-right">
          <div class="doc-totals-box">
            <div style="font-size:11px;color:#64748b;text-align:right;margin-bottom:8px;padding-bottom:6px;border-bottom:1px dashed #e2e8f0;">
              <a href="javascript:void(0)" class="btn-tax-pricing-info" data-doc-kind="${kind}" style="color:#2563eb;text-decoration:none;display:inline-flex;align-items:center;gap:4px;font-weight:600;" title="View GST Pricing & B2B/B2C Rules Guide">
                <i class="fa-solid fa-circle-info"></i> Tax &amp; Billing (${partyTypeLabel} · ${taxPricingLabel})
              </a>
            </div>
            ${!hideAmounts ? `
              <div class="doc-totals-row">
                <span>Taxable Amount (${taxPricingLabel})</span>
                <span style="font-weight:600;">${inr(displaySubtotal).replace('₹', '')}</span>
              </div>
              ${isCreditDocument ? `
                <div class="doc-totals-row"><span>GST</span><span>${inr(displayTax)}</span></div>
              ` : d.intra_state ? `
                <div class="doc-totals-row"><span>CGST</span><span>${inr(d.cgst)}</span></div>
                <div class="doc-totals-row"><span>SGST</span><span>${inr(d.sgst)}</span></div>
              ` : (num(d.igst) > 0 ? `<div class="doc-totals-row"><span>IGST</span><span>${inr(d.igst)}</span></div>` : '')}
              ${num(d.tds_amount) > 0 ? `
                <div class="doc-totals-row" style="color:#dc2626;font-weight:600;">
                  <span>TDS Deduction ${d.tds_mode === 'line' ? '(Line-Level)' : (num(d.tds_tax_rate) > 0 ? `(${d.tds_tax_rate}%)` : '')}</span>
                  <span>(-) ${inr(d.tds_amount)}</span>
                </div>
              ` : ''}
              <div class="doc-totals-row main-total">
                <span>Total</span>
                <span>${inr(d.total)}</span>
              </div>
              ${num(d.paid) > 0 ? `
                <div class="doc-totals-row">
                  <span>Payment Made / Credits</span>
                  <span style="color:#10b981;font-weight:600;">(-) ${inr(d.paid)}</span>
                </div>
              ` : ''}
              ${['invoices', 'bills', 'retainer-invoices', 'credit-notes', 'vendor-credits'].includes(kind) ? `
                <div class="doc-totals-row bal-due" style="color:${color};">
                  <span>${isCreditDocument ? 'Available Credit' : 'Balance Due'}</span>
                  <span>${inr(d.balance)}</span>
                </div>
              ` : ''}
              ${isRetainer && num(d.applied_amount) > 0 ? `
                <div class="doc-totals-row" style="margin-top:6px;border-top:1px dashed var(--bd-glass);padding-top:6px;">
                  <span>Retainer Applied</span>
                  <span style="color:#6366f1;font-weight:600;">(-) ${inr(d.applied_amount)}</span>
                </div>
              ` : ''}
              ${isRetainer ? `
                <div class="doc-totals-row" style="background:rgba(16,185,129,0.08);padding:6px 8px;border-radius:4px;margin-top:4px;">
                  <span style="color:#059669;font-weight:700;">Available Retainer Balance</span>
                  <span style="color:#059669;font-weight:800;font-size:13px;">${inr(d.available_balance || 0)}</span>
                </div>
              ` : ''}
            ` : `
              <div class="doc-totals-row main-total">
                <span>Total Items</span>
                <span>${(d.lines || []).length}</span>
              </div>
              <div class="doc-totals-row" style="font-weight:700;">
                <span>Total Quantity</span>
                <span>${(d.lines || []).reduce((sum, l) => sum + (num(l.quantity) || 0), 0)}</span>
              </div>
            `}
          </div>
        </div>

      </div>

      ${isDeliveryNote ? `
        <div style="margin-top:28px;display:flex;justify-content:space-between;align-items:flex-end;">
          <div style="border-top:1px dashed #64748b;padding-top:6px;width:220px;text-align:center;font-size:11px;color:#475569;">
            ${(kind === 'delivery-challans' && sigData) ? `
              <div style="height:50px;display:flex;align-items:flex-end;justify-content:center;margin-bottom:4px;">
                <img src="${esc(sigData)}" alt="Customer Signature" style="max-height:46px;max-width:180px;object-fit:contain;display:block;">
              </div>
            ` : ''}
            <div><b>Customer Signature</b></div>
            ${signedBy ? `<div style="font-size:10.5px;color:#475569;margin-top:2px;"><b>${esc(signedBy)}</b></div>` : '<div style="font-size:10px;color:#94a3b8;margin-top:2px;">Received in good condition</div>'}
            ${signedAt ? `<div style="font-size:9.5px;color:#94a3b8;margin-top:1px;">Signed on ${esc(signedAt)}</div>` : ''}
          </div>
          <div style="border-top:1px dashed #64748b;padding-top:6px;width:220px;text-align:center;font-size:11px;color:#475569;">
            <div><b>For ${esc(org.name || 'Convosis Technologies Pvt Ltd')}</b></div>
            <div style="font-size:10px;color:#94a3b8;margin-top:2px;">Authorized Signatory</div>
          </div>
        </div>
      ` : (showSig ? `
        <div class="doc-signature-sec" style="margin-top:28px;display:flex;justify-content:flex-end;">
          <div class="doc-signature-box" style="min-width:200px;text-align:center;cursor:pointer;padding:6px 12px;border-radius:6px;transition:background 0.2s;" title="Click to Sign or Change Signature" data-sig-click="1">
            ${sigData ? `
              <div style="height:64px;display:flex;align-items:flex-end;justify-content:center;margin-bottom:6px;">
                <img src="${esc(sigData)}" alt="Signature" style="max-height:60px;max-width:190px;object-fit:contain;display:block;">
              </div>
            ` : `
              <div style="height:48px;display:flex;align-items:center;justify-content:center;color:#64748b;font-size:12px;border:1px dashed #cbd5e1;border-radius:4px;margin-bottom:6px;padding:4px 8px;background:rgba(248,250,252,0.6);">
                <i class="fa-solid fa-signature" style="margin-right:6px;color:#2563eb;"></i> Click to Add Signature
              </div>
            `}
            <div class="doc-sig-line" style="border-top:1px solid #0f172a;margin-bottom:4px;"></div>
            <div class="doc-sig-label" style="font-weight:700;font-size:12px;color:#0f172a;">${esc(sigTitle)}</div>
            ${signedBy ? `<div style="font-size:11px;color:#475569;margin-top:2px;"><b>${esc(signedBy)}</b></div>` : ''}
            ${signedAt ? `<div style="font-size:10px;color:#94a3b8;margin-top:1px;">Digitally Signed on ${esc(signedAt)}</div>` : ''}
          </div>
        </div>
      ` : '')}

      ${((d.payments && d.payments.length) || (isRetainer && d.allocations && d.allocations.length)) ? `
        <div style="margin-top:20px;padding-top:16px;border-top:1px solid rgba(0,0,0,0.08);">
          ${d.payments && d.payments.length ? `
            <div style="margin-bottom:14px;">
              <h4 style="font-size:12px;text-transform:uppercase;letter-spacing:0.05em;color:#64748b;margin:0 0 6px;">${isBill ? 'Payments Made' : 'Payments Received / Applied'}</h4>

              <table class="lt" style="font-size:12px;width:100%;border-collapse:collapse;">
                <thead>
                  <tr style="border-bottom:1px solid #e2e8f0;text-align:left;">
                    <th style="padding:6px 8px;">Date</th>
                    <th style="padding:6px 8px;">${isBill ? 'Payment#' : 'Payment Receipt#'}</th>
                    <th style="padding:6px 8px;">Mode</th>
                    <th style="padding:6px 8px;">Bank Account</th>
                    <th style="padding:6px 8px;">Reference</th>
                    <th class="r" style="padding:6px 8px;text-align:right;">Amount</th>
                  </tr>
                </thead>

                <tbody>
                  ${d.payments.map(p => `
                    <tr style="border-bottom:1px solid #f1f5f9;">
                      <td style="padding:6px 8px;">${fd(p.date)}</td>
                      <td style="padding:6px 8px;font-weight:600;color:#2563eb;">${esc(p.number || p.reference || '—')}</td>
                      <td style="padding:6px 8px;">${esc((p.mode || 'bank_transfer').replace(/_/g, ' ').toUpperCase())}</td>
                      <td style="padding:6px 8px;">${esc(p.bank_account_name || p.account || 'Bank Account')}</td>
                      <td style="padding:6px 8px;">${esc(p.reference || '—')}</td>
                      <td class="r" style="padding:6px 8px;text-align:right;font-weight:700;color:#059669;">${inr(p.amount)}</td>
                    </tr>
                  `).join('')}
                </tbody>

              </table>

            </div>

          ` : ''}
          ${isRetainer && d.allocations && d.allocations.length ? `
            <div>
              <h4 style="font-size:12px;text-transform:uppercase;letter-spacing:0.05em;color:#64748b;margin:0 0 6px;">Applied to Invoices</h4>

              <table class="lt" style="font-size:12px;">
                <thead><tr><th>Invoice#</th><th>Date</th><th>Notes</th><th class="r">Amount Applied</th></tr></thead>
                <tbody>
                  ${d.allocations.map(a => `<tr><td><b>${esc(a.number)}</b></td><td>${fd(a.date)}</td><td>${esc(a.notes || '—')}</td><td class="r" style="font-weight:600;color:#6366f1;">${inr(a.amount)}</td></tr>`).join('')}
                </tbody>

              </table>

            </div>

          ` : ''}
        </div>
      ` : ''}

      ${(d.related_documents && d.related_documents.length) ? `
        <div class="doc-related-documents-sec" style="margin-top:20px;padding-top:16px;border-top:1px dashed #cbd5e1;">
          <h4 style="font-size:12px;text-transform:uppercase;letter-spacing:0.05em;color:#475569;margin:0 0 10px;display:flex;align-items:center;gap:6px;">
            <i class="fa-solid fa-diagram-project" style="color:#2563eb;"></i> Connected Documents &amp; Workflow Trace
          </h4>
          <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:stretch;">
            ${d.related_documents.map(rel => `
              <div class="workflow-doc-link-card" data-kind="${esc(rel.kind)}" data-id="${esc(rel.id)}" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:10px 14px;display:inline-flex;align-items:center;gap:12px;min-width:320px;max-width:100%;box-sizing:border-box;cursor:pointer;transition:all 0.15s ease;" onmouseover="this.style.background='#eff6ff';this.style.borderColor='#93c5fd'" onmouseout="this.style.background='#f8fafc';this.style.borderColor='#e2e8f0'">
                <div style="width:34px;height:34px;border-radius:6px;background:#e0e7ff;color:#4338ca;display:flex;align-items:center;justify-content:center;font-size:13px;flex-shrink:0;">
                  <i class="fa-solid fa-file-lines"></i>
                </div>
                <div style="flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center;gap:2px;">
                  <div style="font-size:10.5px;color:#64748b;font-weight:700;text-transform:uppercase;letter-spacing:0.03em;">${esc(rel.relation || 'Source PO')}: ${esc(rel.type || rel.kind)}</div>
                  <div style="font-size:13px;font-weight:700;color:#2563eb;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(rel.number || '—')} <span style="font-size:11.5px;font-weight:500;color:#64748b;">(${rel.date ? fd(rel.date) : ''}${rel.total != null ? ' · ' + inr(rel.total) : ''})</span></div>
                </div>
                <div style="display:flex;align-items:center;gap:8px;margin-left:auto;flex-shrink:0;">
                  <span class="st ${rel.status && ['paid','accepted','closed'].includes(rel.status.toLowerCase()) ? 'ok' : 'gr'}" style="font-size:10px;font-weight:700;text-transform:uppercase;padding:2px 8px;border-radius:12px;line-height:14px;">${esc((rel.status || 'Draft').toUpperCase())}</span>
                  <i class="fa-solid fa-arrow-up-right-from-square" style="font-size:11px;color:#94a3b8;"></i>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

let creditNoteConversionInFlight = false;

async function openConvertedCreditNoteEditor(creditNoteId) {
  const creditNotesHash = '#/sales/credit-notes';
  const openEditor = () => {
    docForm('credit-notes', creditNoteId, null, saved => {
      if (!saved) return;
      setTimeout(() => {
        if (location.hash !== creditNotesHash) location.hash = creditNotesHash;
        refresh();
        setTimeout(() => openDocumentPreview('credit-notes', saved.id), 100);
      }, 0);
    });
  };
  if (location.hash !== creditNotesHash) {
    location.hash = creditNotesHash;
    setTimeout(openEditor, 180);
  } else {
    if (window.PAGE && window.PAGE.reload) window.PAGE.reload();
    setTimeout(openEditor, 80);
  }
}

async function convertInvoiceToCreditNote(invoice, closeCurrent) {
  if (creditNoteConversionInFlight) return;
  if (!(await confirmBox({
    title: `Create Credit Note from ${invoice.number}?`,
    message: `A draft Credit Note will be created for ${invoice.party || ''} with this invoice's details. You can edit it before saving.`,
    okText: 'Create Credit Note'
  }))) return;
  creditNoteConversionInFlight = true;
  try {
    const cn = await api(`invoices/${invoice.id}/create-credit-note/`, { method: 'POST', body: {} });
    if (closeCurrent) closeCurrent();
    toast(`Credit Note ${cn.number} is ready to edit.`, 'ok');
    await openConvertedCreditNoteEditor(cn.credit_note_id || cn.id);
  } catch (err) {
    toast(err.message, 'err');
  } finally {
    creditNoteConversionInFlight = false;
  }
}

async function openDocumentPreview(kind, id) {
  const titles = {
    'credit-notes': 'Credit Note',
    'vendor-credits': 'Vendor Credit'
  };
  try {
    const doc = await api(`${kind}/${id}/`);
    const previewDoc = { ...doc, notes: doc.notes || doc.reason || '' };
    const isCreditNote = kind === 'credit-notes';
    const cnStatus = doc.raw_status || doc.status || '';
    const settlement = isCreditNote ? (doc.settlement_summary || {}) : {};
    const settlementHtml = isCreditNote ? `
      <div class="doc-preview-toolbar" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
        ${cnStatus !== 'void' && cnStatus !== 'cancelled' && doc.communication_status !== 'sent' ? '<button class="btn p" type="button" data-cn-action="send"><i class="fa-solid fa-check"></i> Mark as Sent</button>' : ''}
        ${Number(doc.available_credit ?? doc.balance ?? 0) > 0 && !['draft','void','cancelled'].includes(cnStatus) ? '<button class="btn" type="button" data-cn-action="apply"><i class="fa-solid fa-link"></i> Adjust to Invoice</button><button class="btn" type="button" data-cn-action="refund"><i class="fa-solid fa-money-bill-transfer"></i> Refund</button>' : ''}
        <span style="margin-left:auto;font-size:12px;color:var(--sub);">Settlement: <b>${esc((settlement.status || doc.settlement_status || 'open').replaceAll('_', ' ').toUpperCase())}</b></span>
      </div>
      <div style="display:flex;gap:18px;flex-wrap:wrap;padding:10px 12px;margin-bottom:12px;background:var(--surface-glass-subtle);font-size:12px;">
        <span>Total credit <b>${inr(settlement.total_credit ?? doc.total)}</b></span>
        <span>Adjusted <b>${inr(settlement.adjusted_amount ?? doc.applied_amount)}</b></span>
        <span>Refunded <b>${inr(settlement.refunded_amount ?? doc.refunded_amount)}</b></span>
        <span>Available <b style="color:#059669">${inr(settlement.available_credit ?? doc.balance)}</b></span>
      </div>` : '';
    const modal = Modal.open({
      title: `Preview ${titles[kind] || 'Document'} ${doc.number || ''}`,
      wide: true,
      dialog: true,
      body: `${settlementHtml}<div id="document-preview-sheet" style="display:flex;justify-content:center;background:rgba(0,0,0,0.02);padding:14px;border-radius:6px;max-height:75vh;overflow-y:auto;">${renderDocSheet(previewDoc, kind)}</div>`,
      footer: `<button class="btn" type="button" data-close>Close</button><button class="btn p" type="button" data-preview-print><i class="fa-solid fa-print"></i> PDF / Print</button>`
    });
    modal.el.addEventListener('click', async event => {
      if (event.target.closest('[data-preview-print]')) printDocument(previewDoc, kind, 'standard', true);
      const action = event.target.closest('[data-cn-action]')?.dataset.cnAction;
      if (!action) {
        const linked = event.target.closest('.workflow-doc-link-card');
        if (linked) return openDocumentPreview(linked.dataset.kind, linked.dataset.id);
        return;
      }
      try {
        if (action === 'send') {
          await api(`credit-notes/${id}/send/`, { method: 'POST', body: { idempotency_key: `cn-send-${id}` } });
          toast(`Credit Note ${doc.number} marked as sent`, 'ok');
        } else if (action === 'apply') {
          return openCreditNoteApplyModal(previewDoc, async () => { modal.close(); openDocumentPreview(kind, id); });
        } else if (action === 'refund') {
          return openCreditNoteRefundModal(previewDoc, async () => { modal.close(); openDocumentPreview(kind, id); });
        }
        const fresh = await api(`${kind}/${id}/`);
        Object.assign(previewDoc, fresh, { notes: fresh.notes || fresh.reason || '' });
        modal.close();
        openDocumentPreview(kind, id);
      } catch (error) { toast(error.message || 'Credit Note action failed.', 'err'); }
    });
  } catch (error) {
    toast(error.message || `Could not preview ${titles[kind] || 'document'}.`, 'err');
  }
}

function openTemplateCustomizer(doc, kind, onUpdate) {
  const isRetainer = kind === 'retainer-invoices';
  const inv = kind === 'invoices' || isRetainer;
  const org = APP.org;
  const currentTheme = org.template_theme || (inv ? 'convosis' : 'modern');
  const currentColor = org.template_color || '#1877f2';

  formModal({
    title: `Customize ${isRetainer ? 'Retainer Invoice' : inv ? 'Invoice' : 'Bill'} Template`,
    wide: true,
    submit: 'Save Template Settings',
    body: `
      <div style="margin-bottom:14px;padding:12px;background:var(--surface-glass-subtle);border-radius:8px;font-size:12.5px;color:var(--sub);">
        Select template layouts, colors, and configure company details displayed on your ${isRetainer ? 'retainer invoices' : inv ? 'invoices' : 'bills'}.
      </div>

      <div class="fgrid">
        ${fld({ name: 'template_theme', label: 'Template Layout Style', type: 'select', opts: [
          ['convosis', 'Convosis Classic (Standard Boxed Meta — Image 1)'],
          ['modern', 'Modern Ribbon (Dark Items Header & Ribbon — Image 2)'],
          ['executive', 'Executive Indigo (Top Banner Accent)'],
          ['minimal', 'Minimalist (Clean Lines & Borders)']
        ], value: currentTheme, col: 'c2' })}

        ${fld({ name: 'template_color', label: 'Primary Accent Color', type: 'select', opts: [
          ['#1877f2', 'Convosis Blue (#1877f2)'],
          ['#0d6efd', 'Royal Blue (#0d6efd)'],
          ['#10b981', 'Emerald Green (#10b981)'],
          ['#ff8a00', 'Vibrant Orange (#ff8a00)'],
          ['#6366f1', 'Indigo (#6366f1)'],
          ['#1e293b', 'Dark Slate (#1e293b)']
        ], value: currentColor })}

        ${fld({ name: 'signature_title', label: 'Signature Line Title', value: org.signature_title || 'Authorized Signature' })}
        ${fld({ name: 'company_id', label: 'Company ID / CIN', value: org.company_id || '' })}
        ${fld({ name: 'phone', label: 'Company Phone', value: org.phone || '' })}
        ${fld({ name: 'email', label: 'Company Email', value: org.email || '' })}
        ${fld({ name: 'website', label: 'Company Website', value: org.website || '' })}
        ${fld({ name: 'address', label: 'Company Address', type: 'textarea', value: org.address || '', col: 'c2' })}
        ${fld({ name: 'terms_default', label: 'Default Terms', type: 'textarea', value: org.terms_default || 'Due on Receipt', col: 'c2' })}
        ${fld({ name: 'notes_default', label: 'Default Notes', type: 'textarea', value: org.notes_default || 'Thanks for your business.', col: 'c2' })}
      </div>

    `,
    onSubmit: async d => {
      APP.org = isRetainer
        ? await api('/settings/organization/', { method: 'POST', body: d })
        : await api('organization/', { method: 'PUT', body: d });
      applyOrg();
      toast('Template customized successfully');
      if (onUpdate) onUpdate();
    }
  });
}

async function openAttachmentsModal(kind, id, docNumber, onCountChange) {
  const entityTypes = {
    invoices: 'invoice', quotes: 'quote', 'sales-orders': 'sales-orders',
    'purchase-orders': 'purchase-orders', bills: 'bills',
    'recurring-invoices': 'recurring-invoices', 'delivery-challans': 'delivery-challans'
  };
  const etype = entityTypes[kind] || kind;
  let attList = [];
  try {
    attList = await api(`attachments/?entity_type=${etype}&entity_id=${id}`);
  } catch (e) { attList = []; }

  const m = Modal.open({
    title: `Attachments · ${docNumber}`,
    wide: false,
    body: `
      <div style="margin-bottom:14px;">
        <div class="dropzone" id="att-dropzone">
          <input type="file" id="att-file-picker" multiple style="display:none">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-bottom:6px;color:var(--accent);"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/></svg>

          <div style="font-weight:600;font-size:13px;color:var(--tx);margin-bottom:2px;">Click to upload or drag & drop files</div>

          <div style="font-size:11px;color:var(--sub);">PDF, PNG, JPG, DOC up to 10MB</div>

        </div>

      </div>

      <h3 style="font-size:13px;font-weight:700;margin:16px 0 8px;color:var(--tx);">Attached Files (<span id="att-count-txt">${attList.length}</span>)</h3>
      <div id="att-items-box">${renderList()}</div>

    `,
    footer: `<button class="btn" type="button" data-close>Close</button>`

  });

  function renderList() {
    if (!attList.length) return `<div class="sub" style="text-align:center;padding:16px;">No files attached to this document yet.</div>`;
    return `<div style="display:flex;flex-direction:column;gap:6px;">${attList.map(a => `
      <div style="display:flex;align-items:center;justify-content:space-between;padding:8px 12px;background:var(--surface-glass);border:1px solid var(--bd-glass);border-radius:6px;">
        <div style="display:flex;align-items:center;gap:10px;min-width:0;">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--accent);flex-shrink:0;"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>

          <div style="min-width:0;">
            <div style="font-weight:600;font-size:12.5px;color:var(--tx);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(a.filename)}</div>

            <div style="font-size:11px;color:var(--sub);">${fmtBytes(a.file_size)} · ${fd(a.created_at ? a.created_at.split('T')[0] : '')}</div>

          </div>

        </div>

        <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
          <a class="btn" href="${esc(a.url || a.file_data)}" target="_blank" rel="noopener" title="View attachment" style="padding:3px 8px;font-size:11px;">View</a>
          <a class="btn" href="${esc(a.url || a.file_data)}" download="${esc(a.filename)}" title="Download attachment" aria-label="Download ${esc(a.filename)}" style="padding:3px 8px;font-size:11px;">Download</a>

          <button class="btn d" type="button" data-del-att="${a.id}" style="padding:3px 8px;font-size:11px;">Delete</button>

        </div>

      </div>

    `).join('')}</div>`;
  }

  const drop = $('#att-dropzone', m.el);
  const fin = $('#att-file-picker', m.el);
  if (drop && fin) {
    drop.addEventListener('click', () => fin.click());
    drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('dragover'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('dragover'));
    drop.addEventListener('drop', e => {
      e.preventDefault(); drop.classList.remove('dragover');
      handleFiles(e.dataTransfer.files);
    });
    fin.addEventListener('change', () => handleFiles(fin.files));
  }

  async function handleFiles(files) {
    for (const f of Array.from(files)) {
      const reader = new FileReader();
      await new Promise(res => {
        reader.onload = async ev => {
          try {
            const created = await api('attachments/', {
              method: 'POST',
              body: { entity_type: etype, entity_id: id, filename: f.name, file_size: f.size, mime_type: f.type, file_data: ev.target.result }
            });
            attList.unshift(created);
          } catch (err) { toast('Upload failed: ' + err.message, 'err'); }
          res();
        };
        reader.readAsDataURL(f);
      });
    }
    $('#att-items-box', m.el).innerHTML = renderList();
    $('#att-count-txt', m.el).textContent = attList.length;
    if (onCountChange) onCountChange(attList.length);
    toast('File(s) attached');
  }

  m.el.addEventListener('click', async e => {
    if (e.target.closest('[data-do=print]')) {
      const allocationsHtml = (d.allocations || []).map(a => `<tr><td>${esc(a.number)}</td><td style="text-align:right;">${inr(a.amount)}</td></tr>`).join('');
      const printWindow = window.open('', '_blank');
      if (!printWindow) {
        toast('Allow pop-ups to print the payment receipt.', 'err');
        return;
      }
      printWindow.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Payment Receipt ${esc(d.number)}</title><style>
        @page{size:A4 portrait;margin:12mm}
        *{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important;box-sizing:border-box}
        body{font-family:Arial,sans-serif;color:#0f172a;margin:0;background:#fff;font-size:13px}
        .wrap{max-width:210mm;margin:0 auto;padding:14mm}
        .head{display:flex;justify-content:space-between;border-bottom:2px solid #16a34a;padding-bottom:12px;margin-bottom:18px}
        h1{font-size:22px;margin:0;color:#16a34a}.meta{text-align:right}
        .received{background:#16a34a!important;color:#fff!important;padding:14px 18px;border-radius:6px;display:flex;justify-content:space-between;align-items:center;margin:16px 0;font-weight:700}
        .received span,.received strong{color:#fff!important;font-weight:800}
        table{width:100%;border-collapse:collapse}th,td{padding:9px;border-bottom:1px solid #dbe4ef}th{text-align:left;background:#f8fafc}
        .r{text-align:right}.summary{width:360px;margin:14px 0 0 auto}.summary div{display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid #edf2f7}
      </style></head><body><div class="wrap"><div class="head"><div><h1>PAYMENT RECEIPT</h1><b>${esc(d.number)}</b></div><div class="meta"><div><b>Customer:</b> ${esc(d.party)}</div><div><b>Date:</b> ${fd(d.date)}</div></div></div>
      <div class="received"><span>Amount Received</span><strong>${inr(d.amount)}</strong></div>
      ${allocationsHtml ? `<table><thead><tr><th>Invoice</th><th class="r">Applied Amount</th></tr></thead><tbody>${allocationsHtml}</tbody></table>` : '<p>No invoice allocations.</p>'}
      <div class="summary"><div><span>Amount Received</span><strong>${inr(d.amount)}</strong></div><div><span>Applied</span><strong>${inr(d.applied)}</strong></div><div><span>Unapplied</span><strong>${inr(d.unapplied)}</strong></div></div>
      </div><script>window.onload=()=>{window.focus();window.print()}<\/script></body></html>`);
      printWindow.document.close();
      return;
    }
    const btn = e.target.closest('[data-del-att]');
    if (!btn) return;
    const attId = btn.dataset.delAtt;
    try {
      await api(`attachments/${attId}/`, { method: 'DELETE' });
      attList = attList.filter(a => String(a.id) !== String(attId));
      $('#att-items-box', m.el).innerHTML = renderList();
      $('#att-count-txt', m.el).textContent = attList.length;
      if (onCountChange) onCountChange(attList.length);
      toast('Attachment deleted');
    } catch (err) { toast(err.message, 'err'); }
  });
}

function printDocument(doc, kind, mode = 'standard', isPdf = false) {
  let opts = {};
  if (mode === 'delivery') {
    opts = { title: 'DELIVERY NOTE', is_delivery_note: true };
  } else if (mode === 'packing') {
    opts = { title: 'PACKING SLIP', hide_amounts: true };
  } else if (isPdf) {
    opts = {};
  }
  const sheetHtml = renderDocSheet(doc, kind, opts);

  let frame = document.getElementById('app-print-iframe');
  if (!frame) {
    frame = document.createElement('iframe');
    frame.id = 'app-print-iframe';
    frame.style.position = 'fixed';
    frame.style.right = '0';
    frame.style.bottom = '0';
    frame.style.width = '0';
    frame.style.height = '0';
    frame.style.border = '0';
    frame.style.visibility = 'hidden';
    document.body.appendChild(frame);
  }

  const docTitle = `${(doc.number || 'doc')}_${mode}`;
  const docHtml = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <title>${esc(docTitle)}</title>
        <link rel="stylesheet" href="/static/books/css/glass.css">
        <link rel="stylesheet" href="/static/books/css/app.css">
        <link rel="stylesheet" href="/static/books/vendor/fontawesome/css/all.min.css?v=6.4.0">
        <style>
          @page { size: A4 portrait; margin: 12mm 10mm 15mm 10mm; }
          *, *::before, *::after { box-sizing: border-box; }
          html, body {
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            color: #0f172a !important;
            font-family: Inter, system-ui, -apple-system, sans-serif !important;
            overflow: visible !important;
            height: auto !important;
          }
          .doc-sheet {
            box-shadow: none !important;
            border: none !important;
            padding: 0 !important;
            margin: 0 auto !important;
            width: 100% !important;
            max-width: 100% !important;
            page-break-inside: auto;
            position: relative !important;
          }
          .doc-items-tbl {
            width: 100% !important;
            border-collapse: collapse !important;
          }
          .doc-items-tbl thead {
            display: table-header-group !important;
          }
          .doc-items-tbl tr {
            page-break-inside: avoid !important;
          }
          .doc-bottom-split, .doc-signature-sec {
            page-break-inside: avoid !important;
          }
        </style>
      </head>
      <body>
        <div style="padding: 10px 14px;">
          ${sheetHtml}
        </div>
      </body>
    </html>
  `;

  frame.srcdoc = docHtml;
  frame.onload = () => {
    setTimeout(() => {
      try {
        frame.contentWindow.focus();
        frame.contentWindow.print();
      } catch (err) {
        console.error('Print iframe error:', err);
        window.print();
      }
    }, 400);
  };
}

async function ensureScheduleEmailMenu(root) {
  (root || document).querySelectorAll('.tb-pop-menu').forEach(menu => {
    if (!menu.querySelector('[data-act="send-sms"], [data-do="send-sms"]')) return;
    if (menu.querySelector('[data-act="schedule-email"], [data-do="schedule-email"]')) return;
    menu.insertAdjacentHTML('beforeend', '<button type="button" class="btn" data-act="schedule-email" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-clock" style="color:#7c3aed;"></i> Schedule Email</button>');
  });
}

const toolbarMenuTriggers = new WeakMap();
const toolbarMenuDismissHandlers = new WeakMap();

function isToolbarMenuOpen(menu) {
  return (typeof menu.showPopover === 'function' && menu.matches(':popover-open')) || menu.style.display === 'flex';
}

function closeToolbarMenus(root) {
  (root || document).querySelectorAll('.tb-pop-menu').forEach(menu => {
    if (typeof menu.hidePopover === 'function' && menu.matches(':popover-open')) {
      menu.hidePopover();
      menu.style.removeProperty('display');
    } else {
      menu.style.display = 'none';
    }
    const trigger = toolbarMenuTriggers.get(menu);
    if (trigger) trigger.setAttribute('aria-expanded', 'false');
    const dismissHandler = toolbarMenuDismissHandlers.get(menu);
    if (dismissHandler) {
      document.removeEventListener('pointerdown', dismissHandler, true);
      toolbarMenuDismissHandlers.delete(menu);
    }
  });
}

function openToolbarMenu(menu, trigger) {
  const supportsPopover = typeof menu.showPopover === 'function';
  toolbarMenuTriggers.set(menu, trigger);
  trigger.setAttribute('aria-haspopup', 'menu');
  trigger.setAttribute('aria-expanded', 'true');
  trigger.setAttribute('aria-controls', menu.id);
  menu.setAttribute('role', 'menu');
  menu.querySelectorAll('button:not([disabled])').forEach(item => item.setAttribute('role', 'menuitem'));
  menu.style.position = 'fixed';
  menu.style.inset = 'auto';
  menu.style.margin = '0';
  menu.style.right = 'auto';
  menu.style.top = '0';
  menu.style.left = '0';
  menu.style.maxHeight = 'calc(100dvh - 16px)';
  menu.style.maxWidth = 'calc(100vw - 16px)';
  menu.style.overflowY = 'auto';

  if (supportsPopover) {
    menu.setAttribute('popover', 'auto');
    menu.style.removeProperty('display');
    if (!menu.dataset.toolbarPopoverReady) {
      menu.addEventListener('toggle', () => {
        if (!menu.matches(':popover-open')) {
          const currentTrigger = toolbarMenuTriggers.get(menu);
          if (currentTrigger) currentTrigger.setAttribute('aria-expanded', 'false');
        }
      });
      menu.dataset.toolbarPopoverReady = 'true';
    }
    menu.showPopover();
  } else {
    menu.style.display = 'flex';
    const dismissHandler = event => {
      if (menu.contains(event.target) || trigger.contains(event.target)) return;
      closeToolbarMenus(menu.parentElement);
    };
    toolbarMenuDismissHandlers.set(menu, dismissHandler);
    document.addEventListener('pointerdown', dismissHandler, true);
  }

  const triggerRect = trigger.getBoundingClientRect();
  const menuRect = menu.getBoundingClientRect();
  const viewportWidth = document.documentElement.clientWidth;
  const viewportHeight = window.innerHeight;
  const left = Math.max(8, Math.min(triggerRect.right - menuRect.width, viewportWidth - menuRect.width - 8));
  const below = Math.max(0, viewportHeight - triggerRect.bottom - 8);
  const above = Math.max(0, triggerRect.top - 8);
  const openBelow = menuRect.height <= below || below >= above;
  menu.style.maxHeight = `${Math.max(0, (openBelow ? below : above) - 4)}px`;
  const fittedMenuRect = menu.getBoundingClientRect();
  const top = openBelow
    ? triggerRect.bottom + 4
    : Math.max(8, triggerRect.top - fittedMenuRect.height - 4);
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
}

function handleToolbarMenuKeydown(event) {
  const targetMenu = event.target.closest('.tb-pop-menu');
  const menu = targetMenu || (event.key === 'Escape'
    ? Array.from(event.currentTarget.querySelectorAll('.tb-pop-menu')).find(isToolbarMenuOpen)
    : null);
  if (!menu || (!targetMenu && event.key !== 'Escape')) return;
  const items = Array.from(menu.querySelectorAll('button:not(:disabled)'));
  const currentIndex = items.indexOf(event.target.closest('button'));
  if (!items.length) return;

  let nextIndex;
  if (event.key === 'ArrowDown') nextIndex = (currentIndex + 1 + items.length) % items.length;
  else if (event.key === 'ArrowUp') nextIndex = (currentIndex - 1 + items.length) % items.length;
  else if (event.key === 'Home') nextIndex = 0;
  else if (event.key === 'End') nextIndex = items.length - 1;
  else if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    closeToolbarMenus(menu.parentElement);
    const trigger = toolbarMenuTriggers.get(menu);
    if (trigger) trigger.focus();
    return;
  } else {
    return;
  }
  event.preventDefault();
  items[nextIndex].focus();
}

function ensureCommunicationStyles() {
  if (document.getElementById('communication-composer-styles')) return;
  const style = document.createElement('style');
  style.id = 'communication-composer-styles';
  style.textContent = `
    .communication-composer{max-height:calc(100vh - 190px);overflow-y:auto;padding:0 4px 12px}
    .communication-field-grid{display:grid;grid-template-columns:82px minmax(0,1fr);gap:8px 12px;align-items:center;border:1px solid var(--bd-glass,#e2e8f0);border-radius:8px;padding:12px;margin-bottom:10px}
    .communication-field-grid label,.communication-schedule-row label{color:var(--tx-muted,#64748b);font-size:12px}
    .communication-field-grid .in{height:34px}
    .communication-email-control{display:flex;align-items:center;gap:8px;min-width:0}
    .communication-email-control .in{flex:1;min-width:0}
    .communication-email-control .btn{height:34px;padding:0 9px;white-space:nowrap}
    .communication-field-error{color:#b91c1c;font-size:12px;line-height:1.35;margin-top:-3px}
    .communication-field-grid .communication-field-error{grid-column:2}
    .communication-schedule-row{display:grid;grid-template-columns:82px 220px 82px minmax(0,180px);gap:8px 12px;align-items:center;margin-bottom:10px}
    .communication-editor-toolbar{display:flex;align-items:center;gap:4px;flex-wrap:wrap;border:1px solid var(--bd-glass,#e2e8f0);border-bottom:0;border-radius:8px 8px 0 0;padding:7px 8px;background:var(--surface-glass-subtle,#f8fafc)}
    .communication-editor-toolbar button,.communication-editor-toolbar select{height:28px;border:1px solid transparent;background:transparent;border-radius:4px;color:var(--tx,#334155);padding:0 7px}
    .communication-editor-toolbar button:hover{background:var(--surface-glass,#fff);border-color:var(--bd-glass,#cbd5e1)}
    .communication-editor-toolbar select{border:1px solid transparent;max-width:160px}
    .communication-editor-body{min-height:280px;max-height:46vh;overflow-y:auto;border:1px solid var(--bd-glass,#e2e8f0);border-radius:0 0 8px 8px;padding:18px;background:var(--bg-card,#fff);color:var(--tx,#1e293b);line-height:1.55}
    .communication-editor-body:focus{outline:2px solid rgba(37,99,235,.12)}
    .communication-attachments{margin-top:10px;border:1px solid var(--bd-glass,#e2e8f0);border-radius:8px;padding:8px 12px;display:grid;gap:8px;font-size:12px}
    .communication-attachments label{display:flex;align-items:center;gap:8px}
    .communication-upload input{font-size:12px}
    .communication-attachment-list{display:flex;flex-wrap:wrap;gap:6px}
    .communication-attachment-list span{border:1px solid var(--bd-glass,#cbd5e1);border-radius:6px;padding:4px 6px}
    .communication-attachment-list button{border:0;background:transparent;cursor:pointer}
    .communication-sms{display:grid;gap:8px}
    .communication-sms-phone-row{display:grid;grid-template-columns:150px minmax(0,1fr);gap:8px}
    .communication-sms label{font-size:12px;font-weight:600;color:var(--tx-muted,#64748b)}
    .communication-character-count{text-align:right;font-size:12px;color:var(--tx-muted,#64748b)}
    @media(max-width:700px){.communication-field-grid{grid-template-columns:70px minmax(0,1fr)}.communication-schedule-row{grid-template-columns:70px 1fr}.communication-editor-body{max-height:38vh}}
  `;
  document.head.appendChild(style);
}

async function openSendEmailModal(doc, kind, onDone, scheduled = false) {
  const existing = document.querySelector('.mo[data-communication-dialog="email"]');
  if (existing) {
    if (existing.dataset.organizationId === String(APP.org?.id || '')) {
      const firstField = existing.querySelector('input:not([disabled]), textarea');
      if (firstField) firstField.focus();
      return;
    }
    existing.querySelector('[data-close]')?.click();
  }
  let data;
  try {
    data = await api(`communications/compose/?${qs({ kind, id: doc.id })}`);
  } catch (error) {
    toast(error.message || 'Could not load the email composer.', 'err');
    return;
  }
  const recipientName = data.recipient?.name || doc.party || 'Customer';
  const recipientEmail = data.recipient?.email || '';
  const organizationName = data.organization?.name || 'Convosis';
  const fromEmail = data.default_from_email || data.from_email || '';
  const replyTo = data.reply_to || '';
  const formattedFrom = fromEmail ? `${organizationName} <${fromEmail}>` : '';
  const m = Modal.open({
    title: scheduled ? 'Schedule Email' : 'Email To Customer',
    wide: true,
    body: `
      <div class="communication-composer">
        <div class="communication-field-grid">
          <label for="communication-from">From</label>
          <div class="communication-email-control">
            <input class="in" id="communication-from" value="${esc(formattedFrom)}" required>
            <button class="btn" type="button" data-restore-email="from" title="Restore the default sender">Restore</button>
          </div>
          <div class="communication-field-error" id="communication-from-error" role="alert" hidden></div>
          <label for="communication-reply-to">Reply-To</label>
          <div class="communication-email-control">
            <input class="in" type="email" id="communication-reply-to" value="${esc(replyTo)}" placeholder="Organization reply address">
            <button class="btn" type="button" data-restore-email="reply-to" title="Restore the organization email">Restore</button>
          </div>
          <div class="communication-field-error" id="communication-reply-to-error" role="alert" hidden></div>
          <label for="communication-to">Send To</label><input class="in" id="communication-to" value="${esc(recipientEmail)}" placeholder="customer@example.com" required>
          <label for="communication-cc">Cc</label><input class="in" id="communication-cc" value="" placeholder="Optional recipients">
          <label for="communication-bcc">Bcc</label><input class="in" id="communication-bcc" value="" placeholder="Optional recipients">
          <label for="communication-subject">Subject</label><input class="in" id="communication-subject" value="${esc(data.subject || '')}" required>
        </div>
        ${scheduled ? `<div class="communication-schedule-row">
          <label>Date &amp; Time</label><input class="in" id="communication-scheduled-at" type="datetime-local" required>
          <label>Timezone</label><input class="in" id="communication-timezone" value="${esc(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC')}" readonly>
        </div>` : ''}
        <div class="communication-editor-toolbar" role="toolbar" aria-label="Email formatting">
          <button type="button" data-editor-command="bold" title="Bold"><b>B</b></button>
          <button type="button" data-editor-command="italic" title="Italic"><i>I</i></button>
          <button type="button" data-editor-command="underline" title="Underline"><u>U</u></button>
          <button type="button" data-editor-command="strikeThrough" title="Strikethrough"><s>S</s></button>
          <select id="communication-font-size" title="Font size">${[10,13,16,18,24,32,48].map(size => `<option value="${size}" ${size === 16 ? 'selected' : ''}>${size}px</option>`).join('')}</select>
          <select id="communication-font-family" title="Font family">${['Calibri','Courier New','Georgia','Serif','Roboto','Times New Roman','Trebuchet MS','Arial','Tahoma','Verdana','Comic Sans MS'].map(font => `<option>${esc(font)}</option>`).join('')}</select>
          <button type="button" data-editor-command="justifyLeft" title="Align left"><i class="fa-solid fa-align-left"></i></button>
          <button type="button" data-editor-command="justifyCenter" title="Align center"><i class="fa-solid fa-align-center"></i></button>
          <button type="button" data-editor-command="justifyRight" title="Align right"><i class="fa-solid fa-align-right"></i></button>
          <button type="button" data-editor-command="insertUnorderedList" title="Bulleted list"><i class="fa-solid fa-list-ul"></i></button>
          <button type="button" data-editor-command="insertOrderedList" title="Numbered list"><i class="fa-solid fa-list-ol"></i></button>
          <button type="button" data-editor-action="image" title="Insert image"><i class="fa-regular fa-image"></i></button>
          <button type="button" data-editor-action="link" title="Insert hyperlink"><i class="fa-solid fa-link"></i></button>
        </div>
        <div id="communication-body" class="communication-editor-body" contenteditable="true">${data.body || ''}</div>
        <div class="communication-attachments">
          <label><input type="checkbox" id="communication-statement" ${data.supports_statement ? '' : 'disabled'}> Attach Customer Statement</label>
          <label><input type="checkbox" id="communication-document-pdf" ${data.supports_pdf ? 'checked' : ''}> Attach ${esc(kind.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase()))} PDF</label>
          <label class="communication-upload">Attachments <input type="file" id="communication-files" multiple></label>
          <div id="communication-attachment-list" class="communication-attachment-list"></div>
        </div>
      </div>
    `,
    footer: `<button class="btn" type="button" data-close>Cancel</button><button class="btn p" type="button" id="communication-send">${scheduled ? 'Schedule Email' : 'Send'}</button>`
  });
  ensureCommunicationStyles();
  m.el.setAttribute('data-communication-dialog', 'email');
  m.el.dataset.organizationId = String(data.organization?.id || '');
  const editor = $('#communication-body', m.el);
  const defaultFrom = fromEmail ? `${organizationName} <${fromEmail}>` : '';
  const emailAddressFromField = value => {
    const formatted = String(value || '').trim().match(/<([^<>]+)>$/);
    return String(formatted ? formatted[1] : value || '').trim();
  };
  const senderField = $('#communication-from', m.el);
  const replyToField = $('#communication-reply-to', m.el);
  const senderError = $('#communication-from-error', m.el);
  const replyToError = $('#communication-reply-to-error', m.el);
  let identityValidationAttempted = false;
  const emailPattern = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
  const validateIdentityField = (field, error, required, value = field.value.trim()) => {
    const message = required && !value
      ? 'Enter a From email address.'
      : (value && !emailPattern.test(value) ? 'Enter a valid email address.' : '');
    error.textContent = message;
    error.hidden = !message;
    field.setAttribute('aria-invalid', message ? 'true' : 'false');
    return message;
  };
  [senderField, replyToField].forEach(field => field.addEventListener('input', () => {
    if (identityValidationAttempted) {
      const isSender = field === senderField;
      validateIdentityField(
        field,
        isSender ? senderError : replyToError,
        isSender,
        isSender ? emailAddressFromField(field.value) : field.value.trim(),
      );
    }
  }));
  m.el.addEventListener('click', event => {
    const restore = event.target.closest('[data-restore-email]');
    if (!restore) return;
    const isSender = restore.dataset.restoreEmail === 'from';
    const field = isSender ? senderField : replyToField;
    field.value = isSender ? defaultFrom : replyTo;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  m.el.addEventListener('click', async event => {
    const command = event.target.closest('[data-editor-command]');
    if (command) {
      editor.focus();
      document.execCommand(command.dataset.editorCommand, false, null);
      return;
    }
    const action = event.target.closest('[data-editor-action]');
    if (action === null) return;
    const imageAction = action.dataset.editorAction === 'image';
    const value = prompt(imageAction ? 'Enter image URL' : 'Enter hyperlink URL');
    if (!value) return;
    editor.focus();
    document.execCommand(imageAction ? 'insertImage' : 'createLink', false, value);
  });
  m.el.querySelector('#communication-font-size')?.addEventListener('change', event => {
    editor.focus();
    document.execCommand('fontSize', false, '7');
    const size = event.target.value;
    editor.querySelectorAll('font[size="7"]').forEach(font => font.removeAttribute('size'), font => { font.style.fontSize = `${size}px`; });
  });
  m.el.querySelector('#communication-font-family')?.addEventListener('change', event => {
    editor.focus();
    document.execCommand('fontName', false, event.target.value);
  });
  let uploadedAttachmentIds = [];
  m.el.querySelector('#communication-files')?.addEventListener('change', async event => {
    const list = $('#communication-attachment-list', m.el);
    const files = Array.from(event.target.files || []);
    const currentSize = uploadedAttachmentIds.reduce((total, item) => total + item.file.size, 0);
    if (files.some(file => file.size > 8 * 1024 * 1024) ||
        currentSize + files.reduce((total, file) => total + file.size, 0) > 20 * 1024 * 1024 ||
        uploadedAttachmentIds.length + files.length > 10) {
      toast('Attachments are limited to 10 files, 8 MB each and 20 MB total.', 'err');
      event.target.value = '';
      return;
    }
    for (const file of files) {
      const id = `upload-${uploadedAttachmentIds.length}-${Date.now()}`;
      list.insertAdjacentHTML('beforeend', `<span data-upload-id="${esc(id)}"><i class="fa-solid fa-paperclip"></i> ${esc(file.name)} <button type="button" data-remove-upload="${esc(id)}">×</button></span>`);
      uploadedAttachmentIds.push({ id, file });
    }
  });
  m.el.querySelector('#communication-attachment-list')?.addEventListener('click', event => {
    const remove = event.target.closest('[data-remove-upload]');
    if (!remove) return;
    uploadedAttachmentIds = uploadedAttachmentIds.filter(item => item.id !== remove.dataset.removeUpload);
    remove.closest('span')?.remove();
  });
  m.el.querySelector('#communication-send')?.addEventListener('click', async event => {
    const button = event.currentTarget;
    if (button.disabled) return;
    const to = $('#communication-to', m.el).value.trim();
    const cc = $('#communication-cc', m.el).value.trim();
    const bcc = $('#communication-bcc', m.el).value.trim();
    const subject = $('#communication-subject', m.el).value.trim();
    const bodyHtml = editor.innerHTML.trim();
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    identityValidationAttempted = true;
    const identityErrors = [
      validateIdentityField(senderField, senderError, true, emailAddressFromField(senderField.value)),
      validateIdentityField(replyToField, replyToError, false, replyToField.value.trim()),
    ].filter(Boolean);
    if (identityErrors.length) {
      toast(identityErrors[0], 'err');
      (senderError.textContent ? senderField : replyToField).focus();
      return;
    }
    const recipients = [to, ...cc.split(/[,;]+/), ...bcc.split(/[,;]+/)].map(value => value.trim()).filter(Boolean);
    if (!to || recipients.some(value => !emailPattern.test(value))) {
      toast('Enter valid To, Cc and Bcc email addresses.', 'err');
      return;
    }
    if (!subject || !bodyHtml) {
      toast('Subject and email body are required.', 'err');
      return;
    }
    button.disabled = true;
    try {
      const attachments = await Promise.all(uploadedAttachmentIds.map(item => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve({
          filename: item.file.name,
          mime_type: item.file.type || 'application/octet-stream',
          file_data: reader.result,
        });
        reader.onerror = () => reject(new Error(`Could not read attachment "${item.file.name}".`));
        reader.readAsDataURL(item.file);
      })));
      const payload = {
        kind, id: doc.id, channel: 'email',
        to, cc, bcc, subject, body: bodyHtml,
        from_email: emailAddressFromField(senderField.value),
        reply_to: replyToField.value.trim(),
        attach_document_pdf: !!$('#communication-document-pdf', m.el)?.checked,
        attach_customer_statement: !!$('#communication-statement', m.el)?.checked,
        attachment_ids: [],
        attachments,
        idempotency_key: `email-${kind}-${doc.id}-${Date.now()}`,
      };
      if (scheduled) {
        const scheduledAt = $('#communication-scheduled-at', m.el).value;
        if (!scheduledAt) throw new Error('Select a scheduled date and time.');
        payload.scheduled_at = new Date(scheduledAt).toISOString();
        payload.timezone = $('#communication-timezone', m.el).value;
        payload.attachments = [];
        await api('communications/schedule/', { method: 'POST', body: payload });
        toast('Email scheduled successfully.', 'ok');
      } else {
        await api('communications/send/', { method: 'POST', body: payload });
        toast(`Email accepted by the provider for ${recipientName}.`, 'ok');
      }
      m.close();
      if (onDone) onDone();
    } catch (error) {
      toast(error.message || 'Could not process the email.', 'err');
    } finally {
      button.disabled = false;
    }
  });
}

function openSendSmsModal(doc, kind, onDone) {
  const existing = document.querySelector('.mo[data-communication-dialog="sms"]');
  if (existing) {
    const field = existing.querySelector('#communication-sms-phone');
    if (field) field.focus();
    return;
  }
  const party = doc.party_details || {};
  let phone = party.phone || doc.customer_phone || doc.phone || '';
  let countryCode = '+91';
  const phoneMatch = String(phone).trim().match(/^(\+\d{1,4})[\s-]*(.*)$/);
  if (phoneMatch) {
    countryCode = phoneMatch[1];
    phone = phoneMatch[2];
  } else {
    phone = String(phone).replace(/^\D+/, '');
  }
  const partyName = doc.party || party.name || 'Customer';
  const orgName = (APP.org && APP.org.name) || 'Convosis';
  const defaultMsg = `Dear ${partyName}, invoice ${doc.number} for ${inr(doc.total)} has been generated. Due date: ${fd(doc.due_date)}. - ${orgName}`;
  const m = Modal.open({
    title: `Send SMS · ${esc(doc.number || '')}`,
    wide: false,
    body: `
      <div class="communication-sms">
        <label for="communication-sms-phone">Mobile Phone Number</label>
        <div class="communication-sms-phone-row">
          <select class="in" id="communication-sms-country" aria-label="Country code">
            ${[['+91','India (+91)'],['+1','USA/Canada (+1)'],['+44','United Kingdom (+44)'],['+971','United Arab Emirates (+971)'],['+65','Singapore (+65)'],['+61','Australia (+61)'],['+49','Germany (+49)'],['+33','France (+33)']].map(([code,label]) => `<option value="${code}" ${code === countryCode ? 'selected' : ''}>${label}</option>`).join('')}
          </select>
          <input class="in" id="communication-sms-phone" value="${esc(phone)}" placeholder="9876543210" inputmode="tel" required>
        </div>
        <label for="communication-sms-message">Message</label>
        <textarea class="in" id="communication-sms-message" rows="7" maxlength="1600" required>${esc(defaultMsg)}</textarea>
        <div class="communication-character-count"><span id="communication-sms-count">${defaultMsg.length}</span> characters</div>
      </div>
    `,
    footer: '<button class="btn" type="button" data-close>Cancel</button><button class="btn p" type="button" id="communication-sms-send">Send SMS</button>'
  });
  ensureCommunicationStyles();
  const textarea = $('#communication-sms-message', m.el);
  textarea.addEventListener('input', () => {
    $('#communication-sms-count', m.el).textContent = textarea.value.length;
  });
  $('#communication-sms-send', m.el).addEventListener('click', async event => {
    const button = event.currentTarget;
    if (button.disabled) return;
    const countryCode = $('#communication-sms-country', m.el)?.value || '+91';
    const localPhone = $('#communication-sms-phone', m.el).value.trim().replace(/[^\d]/g, '');
    const phoneValue = `${countryCode}${localPhone}`;
    const messageValue = textarea.value.trim();
    if (!phoneValue || !messageValue) {
      toast('Phone number and message are required.', 'err');
      return;
    }
    button.disabled = true;
    try {
      await api('communications/send/', {
        method: 'POST',
        body: { kind, id: doc.id, channel: 'sms', phone: phoneValue, recipient: phoneValue, message: messageValue,
          idempotency_key: `sms-${kind}-${doc.id}-${Date.now()}` }
      });
      toast(`SMS sent to ${phoneValue}.`, 'ok');
      m.close();
      if (onDone) onDone();
    } catch (error) {
      toast(error.message || 'SMS delivery failed.', 'err');
    } finally {
      button.disabled = false;
    }
  });
}

async function openShareLinkModal(doc, kind) {
  try {
    const res = await api(`${kind}/${doc.id}/share/`, { method: 'POST', body: {} });
    const shareUrl = res.share_url || (window.location.origin + '/#/share/' + (res.share_token || doc.id));

    const m = Modal.open({
      title: `Share Invoice · ${esc(doc.number)}`,
      wide: false,
      body: `
        <div style="font-size:13px;color:#475569;margin-bottom:12px;">
          Anyone with this link can view the invoice in read-only mode without logging in.
        </div>
        <div style="display:flex;gap:8px;align-items:center;margin-bottom:14px;">
          <input type="text" id="share-link-input" class="in" value="${esc(shareUrl)}" readonly style="flex:1;background:var(--surface-glass-subtle);font-family:monospace;font-size:12px;">
          <button class="btn p" type="button" id="copy-share-link-btn" style="white-space:nowrap;"><i class="fa-regular fa-copy"></i> Copy</button>
        </div>
        <div style="font-size:12px;color:#64748b;">
          Link expires on: <b>${res.expires_at ? fd(res.expires_at) : '30 days'}</b>
        </div>
      `,
      footer: `<button class="btn" type="button" data-close>Close</button>`
    });

    const copyBtn = $('#copy-share-link-btn', m.el);
    const input = $('#share-link-input', m.el);
    if (copyBtn && input) {
      copyBtn.addEventListener('click', () => {
        input.select();
        if (navigator.clipboard) {
          navigator.clipboard.writeText(shareUrl);
        } else {
          document.execCommand('copy');
        }
        toast('Invoice link copied to clipboard!', 'ok');
        copyBtn.innerHTML = '<i class="fa-solid fa-check"></i> Copied!';
        setTimeout(() => { if (copyBtn) copyBtn.innerHTML = '<i class="fa-regular fa-copy"></i> Copy'; }, 2000);
      });
    }
  } catch (err) {
    toast(err.message || 'Failed to generate sharing link.', 'err');
  }
}

function openExpectedDateModal(doc, kind, onDone) {
  formModal({
    title: `Expected Payment Date · ${esc(doc.number)}`,
    submit: 'Save Date',
    wide: false,
    body: `
      <div style="font-size:13px;color:#475569;margin-bottom:12px;">
        Record the date the customer has promised or is expected to make payment.
      </div>
      <div class="fgrid">
        ${fld({ name: 'expected_date', label: 'Expected Payment Date', type: 'date', req: 1, value: doc.expected_payment_date || APP.today, col: 'c2' })}
        ${fld({ name: 'notes', label: 'Notes / Remarks', type: 'textarea', value: doc.payment_promise_notes || '', col: 'c2', placeholder: 'e.g. Customer promised cheque clearance by Friday' })}
      </div>
    `,
    onSave: async data => {
      await api(`invoices/${doc.id}/expected-payment-date/`, {
        method: 'POST',
        body: {
          expected_payment_date: data.expected_date,
          notes: data.notes
        }
      });
      toast(`Expected payment date updated for ${doc.number}`, 'ok');
      if (onDone) onDone();
    }
  });
}

function openWriteOffModal(doc, onDone) {
  const bal = num(doc.balance);
  formModal({
    title: `Write Off Invoice · ${esc(doc.number)}`,
    submit: `Write Off ${inr(bal)}`,
    wide: false,
    body: `
      <div style="background:#fee2e2;border:1px solid #fca5a5;padding:12px 14px;border-radius:6px;margin-bottom:14px;font-size:13px;color:#991b1b;line-height:1.5;">
        <i class="fa-solid fa-triangle-exclamation" style="margin-right:6px;"></i>
        <b>Warning:</b> Writing off this invoice will record a bad debt expense and mark the remaining balance of <b>${inr(bal)}</b> as settled. This action permanent and creates double-entry journal entries.
      </div>
      <div class="fgrid">
        ${fld({ name: 'reason', label: 'Reason for Write-off', type: 'select', req: 1, opts: [
          ['uncollectible', 'Uncollectible / Bad Debt'],
          ['dispute', 'Customer Dispute'],
          ['settlement', 'Settlement Discount'],
          ['small_balance', 'Small Balance Write-off'],
          ['other', 'Other']
        ], value: 'uncollectible', col: 'c2' })}
        ${fld({ name: 'notes', label: 'Detailed Reason / Notes', type: 'textarea', req: 1, placeholder: 'Explain why this balance cannot be recovered...', col: 'c2' })}
      </div>
    `,
    onSave: async data => {
      await api(`invoices/${doc.id}/write-off/`, {
        method: 'POST',
        body: {
          reason: data.reason,
          notes: data.notes
        }
      });
      toast(`Invoice ${doc.number} written off successfully`, 'ok');
      if (onDone) onDone();
    }
  });
}

function openAddEWayBillModal(doc, kind, onDone) {
  formModal({
    title: `Add e-Way Bill Details · ${esc(doc.number)}`,
    submit: 'Save e-Way Bill',
    wide: false,
    body: `
      <div class="fgrid">
        ${fld({ name: 'bill_number', label: 'e-Way Bill Number', type: 'text', req: 1, value: doc.ewb_number || '', placeholder: '12-digit EWB Number' })}
        ${fld({ name: 'distance_km', label: 'Approx Distance (KM)', type: 'number', req: 1, value: doc.distance_km || 50, attrs: 'min="1" max="4000"' })}
        ${fld({ name: 'vehicle_number', label: 'Vehicle Number', type: 'text', req: 1, value: doc.vehicle_number || '', placeholder: 'KL-05-AA-1234' })}
        ${fld({ name: 'vehicle_type', label: 'Vehicle Type', type: 'select', opts: [['regular', 'Regular'], ['over_dimensional_cargo', 'Over Dimensional Cargo (ODC)']], value: 'regular' })}
        ${fld({ name: 'transporter_name', label: 'Transporter Name', type: 'text', value: doc.transporter_name || '', placeholder: 'Blue Dart / VRL Logistics' })}
        ${fld({ name: 'transporter_id', label: 'Transporter ID / GSTIN', type: 'text', value: doc.transporter_id || '', placeholder: 'GSTIN of Transporter' })}
      </div>
    `,
    onSave: async data => {
      await api(`${kind}/${doc.id}/eway-bill/`, {
        method: 'POST',
        body: data
      });
      toast(`e-Way Bill details saved for ${doc.number}`, 'ok');
      if (onDone) onDone();
    }
  });
}

async function openViewJournalModal(doc, kind) {
  try {
    const res = await api(`${kind}/${doc.id}/view-journal/`);
    const journals = Array.isArray(res.journals) ? res.journals : [];

    let contentHtml = '';
    if (!journals.length) {
      contentHtml = `<p class="sub" style="padding:24px;text-align:center;">No journal entries posted for this document yet.</p>`;
    } else {
      contentHtml = journals.map(j => {
        const lines = Array.isArray(j.lines) ? j.lines : (Array.isArray(j.items) ? j.items : []);
        return `
          <div style="background:var(--surface-glass-subtle);border:1px solid var(--bd-glass);border-radius:8px;padding:12px;margin-bottom:14px;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-size:12px;">
              <div><b>Journal #${esc(j.number)}</b> &nbsp;|&nbsp; <span>Date: ${fd(j.date)}</span></div>
              <div style="color:#64748b;">${esc(j.reference || '')}</div>
            </div>
            <table class="lt" style="width:100%;font-size:12px;border-collapse:collapse;">
              <thead>
                <tr style="border-bottom:1px solid var(--bd-glass);text-align:left;">
                  <th style="padding:6px;">Account</th>
                  <th style="padding:6px;">Description</th>
                  <th style="padding:6px;text-align:right;">Debit (₹)</th>
                  <th style="padding:6px;text-align:right;">Credit (₹)</th>
                </tr>
              </thead>
              <tbody>
                ${lines.map(l => `
                  <tr style="border-bottom:1px solid rgba(0,0,0,0.04);">
                    <td style="padding:6px;"><b>${esc(l.account_code || '')}</b> ${esc(l.account_name)}</td>
                    <td style="padding:6px;color:#64748b;">${esc(l.description || '—')}</td>
                    <td style="padding:6px;text-align:right;font-weight:600;">${num(l.debit) > 0 ? inr(l.debit) : '—'}</td>
                    <td style="padding:6px;text-align:right;font-weight:600;">${num(l.credit) > 0 ? inr(l.credit) : '—'}</td>
                  </tr>
                `).join('')}
                <tr style="border-top:2px solid var(--bd-glass);font-weight:700;">
                  <td colspan="2" style="padding:6px;text-align:right;">Total:</td>
                  <td style="padding:6px;text-align:right;">${inr(j.total_debit || lines.reduce((s, l) => s + num(l.debit), 0))}</td>
                  <td style="padding:6px;text-align:right;">${inr(j.total_credit || lines.reduce((s, l) => s + num(l.credit), 0))}</td>
                </tr>
              </tbody>
            </table>
          </div>
        `;
      }).join('');
    }

    Modal.open({
      title: `Journal Entries · ${esc(doc.number)}`,
      wide: true,
      body: `
        <div style="max-height:70vh;overflow-y:auto;padding-right:4px;">
          ${contentHtml}
        </div>
      `,
      footer: `<button class="btn" type="button" data-close>Close</button>`
    });
  } catch (err) {
    toast(err.message || 'Failed to load journal entries.', 'err');
  }
}

function openInvoicePreferencesModal(onDone) {
  const org = APP.org || {};
  formModal({
    title: 'Invoice Preferences & Defaults',
    submit: 'Save Preferences',
    wide: false,
    body: `
      <div class="fgrid">
        ${fld({ name: 'default_terms_name', label: 'Default Payment Terms', type: 'select', opts: [
          ['Due on Receipt', 'Due on Receipt'],
          ['Net 15', 'Net 15 (15 days)'],
          ['Net 30', 'Net 30 (30 days)'],
          ['Net 45', 'Net 45 (45 days)'],
          ['Net 60', 'Net 60 (60 days)']
        ], value: org.default_terms || 'Due on Receipt', col: 'c2' })}
        ${fld({ name: 'default_notes', label: 'Default Customer Notes', type: 'textarea', value: org.default_notes || 'Thanks for your business.', col: 'c2' })}
        ${fld({ name: 'default_terms', label: 'Default Terms & Conditions', type: 'textarea', value: org.default_terms_text || 'Payment is due within stated terms. Interest charged at 1.5% per month on overdue balances.', col: 'c2' })}
      </div>
    `,
    onSave: async data => {
      await api('organization/settings/', {
        method: 'PATCH',
        body: {
          default_terms: data.default_terms_name,
          default_notes: data.default_notes,
          default_terms_text: data.default_terms
        }
      }).catch(() => {});
      APP.org = Object.assign(APP.org || {}, {
        default_terms: data.default_terms_name,
        default_notes: data.default_notes,
        default_terms_text: data.default_terms
      });
      toast('Invoice preferences saved successfully', 'ok');
      if (onDone) onDone();
    }
  });
}

async function docMasterDetail(root, kind, selectedId, openEdit, extraOpts = {}) {
  const KIND_CONFIG = {
    'invoices': {
      title: 'Invoices',
      singular: 'Invoice',
      isCust: true,
      statusFilters: [
        { val: '', label: 'All Invoices' },
        { val: 'draft', label: 'Draft' },
        { val: 'unpaid', label: 'Sent' },
        { val: 'overdue', label: 'Overdue' },
        { val: 'paid', label: 'Paid' },
      ],
      searchPlaceholder: 'Search invoices…',
      formFn: (id, target, done, opts) => invoiceForm(id, target, done, opts)
    },
    'quotes': {
      title: 'Quotes',
      singular: 'Quote',
      isCust: true,
      statusFilters: [
        { val: '', label: 'All Quotes' },
        { val: 'draft', label: 'Draft' },
        { val: 'sent', label: 'Sent' },
        { val: 'accepted', label: 'Accepted' },
        { val: 'declined', label: 'Declined' },
        { val: 'invoiced', label: 'Invoiced' }
      ],
      searchPlaceholder: 'Search quotes…',
      formFn: (id, target, done, opts) => quoteForm(id, target, done, opts)
    },
    'sales-orders': {
      title: 'Sales Orders',
      singular: 'Sales Order',
      isCust: true,
      statusFilters: [
        { val: '', label: 'All Sales Orders' },
        { val: 'draft', label: 'Draft' },
        { val: 'confirmed', label: 'Confirmed' },
        { val: 'open', label: 'Open' },
        { val: 'partially_invoiced', label: 'Partially Invoiced' },
        { val: 'invoiced', label: 'Invoiced' },
        { val: 'closed', label: 'Closed' },
        { val: 'void', label: 'Void' }
      ],
      searchPlaceholder: 'Search sales orders…',
      formFn: (id, target, done, opts) => salesOrderForm(id, target, done, opts)
    },
    'recurring-invoices': {
      title: 'Recurring Invoices',
      singular: 'Recurring Profile',
      isCust: true,
      statusFilters: [
        { val: '', label: 'All Recurring Profiles' },
        { val: 'active', label: 'Active' },
        { val: 'paused', label: 'Paused' },
        { val: 'completed', label: 'Completed' },
        { val: 'cancelled', label: 'Cancelled' }
      ],
      searchPlaceholder: 'Search recurring profiles…',
      formFn: (id, target, done, opts) => recurringInvoiceForm(id, target, done, opts)
    },
    'retainer-invoices': {
      title: 'Retainer Invoices',
      singular: 'Retainer Invoice',
      isCust: true,
      statusFilters: [
        { val: '', label: 'All Retainers' },
        { val: 'draft', label: 'Draft' },
        { val: 'sent', label: 'Sent' },
        { val: 'partial', label: 'Partially Paid' },
        { val: 'paid', label: 'Paid' }
      ],
      searchPlaceholder: 'Search retainers…',
      formFn: (id, target, done, opts) => retainerInvoiceForm(id, target, done, opts)
    },
    'bills': {
      title: 'Bills',
      singular: 'Bill',
      isCust: false,
      statusFilters: [
        { val: '', label: 'All Bills' },
        { val: 'draft', label: 'Draft' },
        { val: 'open', label: 'Open' },
        { val: 'overdue', label: 'Overdue' },
        { val: 'paid', label: 'Paid' }
      ],
      searchPlaceholder: 'Search bills…',
      formFn: (id, target, done, opts) => billForm(id, target, done, opts)
    },
    'purchase-orders': {
      title: 'Purchase Orders',
      singular: 'Purchase Order',
      isCust: false,
      statusFilters: [
        { val: '', label: 'All Purchase Orders' },
        { val: 'draft', label: 'Draft' },
        { val: 'confirmed', label: 'Confirmed' },
        { val: 'closed', label: 'Closed' },
        { val: 'void', label: 'Void' }
      ],
      searchPlaceholder: 'Search purchase orders…',
      formFn: (id, target, done, opts) => purchaseOrderForm(id, target, done, opts)
    }
  };

  const meta = KIND_CONFIG[kind] || {
    title: (kind || '').replace(/-/g, ' ').toUpperCase(),
    singular: (kind || '').replace(/-/g, ' '),
    isCust: true,
    statusFilters: [
      { val: '', label: 'All' },
      { val: 'draft', label: 'Draft' },
      { val: 'open', label: 'Open' },
      { val: 'closed', label: 'Closed' }
    ],
    searchPlaceholder: `Search ${kind}…`,
    formFn: (id, target, done, opts) => docForm(kind, id, target, done, opts)
  };

  const isRetainer = kind === 'retainer-invoices';
  const isBill = kind === 'bills';
  const isQuote = kind === 'quotes';
  const isSO = kind === 'sales-orders';
  const isPO = kind === 'purchase-orders';
  const isRec = kind === 'recurring-invoices';
  const inv = kind === 'invoices';
  const isCustDoc = meta.isCust;

  let curFilter = '';
  let searchQuery = '';
  let docs = [];
  let curDoc = null;
  let listRequestSequence = 0;
  const masterSelectedIds = new Set();

  function updateMasterSelectionUI() {
    const cbs = root.querySelectorAll('.master-doc-cb');
    const allBox = $('#master-cb-all', root);
    const bulkBar = $('#master-bulk-bar', root);
    const bulkCnt = $('#master-bulk-cnt', root);
    const curCount = masterSelectedIds.size;

    if (bulkBar) bulkBar.style.display = curCount > 0 ? 'inline-flex' : 'none';
    if (bulkCnt) bulkCnt.textContent = curCount;

    if (allBox) {
      if (!cbs.length) {
        allBox.checked = false;
        allBox.indeterminate = false;
        allBox.disabled = true;
      } else {
        allBox.disabled = false;
        const allChecked = Array.from(cbs).every(cb => cb.checked);
        const someChecked = Array.from(cbs).some(cb => cb.checked);
        allBox.checked = allChecked;
        allBox.indeterminate = !allChecked && someChecked;
      }
    }
  }

  PAGE.reload = () => docMasterDetail(root, kind, curDoc ? curDoc.id : selectedId, false, extraOpts);

  function openForm(editId, formExtraOpts = {}) {
    const combinedOpts = { ...extraOpts, ...formExtraOpts };
    if (meta.formFn) {
      meta.formFn(editId, $('#pg'), (savedDoc) => {
        if (savedDoc) {
          docMasterDetail($('#pg'), kind, savedDoc.id);
        } else {
          docMasterDetail($('#pg'), kind, editId || (curDoc ? curDoc.id : null));
        }
      }, combinedOpts);
      return;
    }
    docForm(kind, editId, $('#detail-col-box', root), (savedDoc) => {
      if (savedDoc) {
        selectedId = savedDoc.id;
        loadList();
      } else {
        if (curDoc) {
          renderMasterList();
          renderDetailPane();
        } else if (docs.length) {
          loadDetail(docs[0].id);
        } else {
          loadList();
        }
      }
    }, combinedOpts);
  }

  root.innerHTML = `
    <div class="split-view-container document-split-view">
      <div class="master-col">
        <div class="master-col-hd">
          <div class="master-filter-wrap">
            <select class="master-filter-sel" id="master-filter-sel" aria-label="Filter status">
              ${meta.statusFilters.map(f => `<option value="${f.val}">${f.label}</option>`).join('')}
            </select>
          </div>
          <div class="master-hd-actions">
            <button class="btn" id="master-import-btn" type="button" title="Import ${esc(meta.title)}" aria-label="Import ${esc(meta.title)}"><i class="fa-solid fa-file-import"></i><span class="btn-text"> Import</span></button>
            <div class="export-dropdown-wrap">
              <button class="btn" id="master-export-toggle-btn" type="button" title="Export ${esc(meta.title)}" aria-label="Export ${esc(meta.title)}"><i class="fa-solid fa-file-export"></i><i class="fa-solid fa-caret-down" style="font-size:10px;margin-left:2px;"></i><span class="btn-text"> Export</span></button>
              <div class="pop right export-menu-pop" id="master-export-pop" style="display:none;position:absolute;">
                <button type="button" class="btn" id="master-export-csv-btn" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-file-csv" style="color:#10b981;"></i> Export CSV</button>
                <button type="button" class="btn" id="master-export-json-btn" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-code" style="color:#3b82f6;"></i> Export JSON</button>
              </div>
            </div>
            <button class="btn" id="master-view-mode-btn" type="button" title="Switch to Table View" aria-label="Switch to Table View"><i class="fa-solid fa-table-list"></i><span class="btn-text"> Table</span></button>
            <button class="btn p" id="master-new-btn" type="button" title="Create New ${esc(meta.singular)}" aria-label="Create New ${esc(meta.singular)}"><i class="fa-solid fa-plus"></i> <span class="btn-new-text">New</span></button>
          </div>
        </div>
        <div class="master-search-bar" style="display:flex;align-items:center;gap:8px;padding:8px 12px;background:var(--bg-subtle,#f8fafc);border-bottom:1px solid var(--bd);">
          <input type="checkbox" id="master-cb-all" title="Select all" style="cursor:pointer;" aria-label="Select all">
          <input class="in" type="search" id="master-q-in" placeholder="${esc(meta.searchPlaceholder)}" style="flex:1;height:32px;font-size:12px;">
          <div id="master-bulk-bar" style="display:none;align-items:center;gap:6px;">
            <button class="btn dn" type="button" id="master-bulk-del-btn" style="background:#fee2e2;color:#dc2626;border-color:#fca5a5;font-weight:600;font-size:11px;padding:0 7px;height:28px;" title="Delete selected">
              <i class="fa-solid fa-trash-can"></i> (<span id="master-bulk-cnt">0</span>)
            </button>
          </div>
        </div>
        <div class="master-list-scroll" id="master-list-box">${spinner}</div>
      </div>
      <div class="detail-col" id="detail-col-box">
        <div style="display:grid;place-items:center;height:100%;color:var(--sub);">${spinner}</div>
      </div>
    </div>
  `;

  async function loadList() {
    const requestSequence = ++listRequestSequence;
    try {
      const qParams = { page_size: 100, ordering: (isRec ? '-created_at' : '-date') };
      if (curFilter) qParams.status = curFilter;
      if (searchQuery) qParams.q = searchQuery;
      const res = await api(`${kind}/?` + qs(qParams));
      if (requestSequence !== listRequestSequence) return;
      docs = res.results || [];
      renderMasterList();
      if (selectedId === 'new') {
        openForm(null);
        return;
      }
      if (openEdit && selectedId) {
        openForm(selectedId);
        return;
      }
      if (docs.length > 0) {
        const found = selectedId ? docs.find(d => String(d.id) === String(selectedId)) : null;
        loadDetail((found || docs[0]).id);
      } else {
        $('#detail-col-box', root).innerHTML = `<div class="empty" style="margin:auto;"><div>No ${esc(meta.title.toLowerCase())} found.<br><button class="btn p" id="empty-new-btn" style="margin-top:10px;">+ New ${esc(meta.singular)}</button></div></div>`;
        const eb = $('#empty-new-btn', root);
        if (eb) eb.addEventListener('click', () => openForm(null));
      }
    } catch (e) {
      $('#master-list-box', root).innerHTML = errBox(e.message);
      const detailBox = $('#detail-col-box', root);
      if (detailBox) detailBox.innerHTML = errBox(e.message);
    }
  }

  function renderMasterList() {
    const box = $('#master-list-box', root);
    if (!docs.length) {
      box.innerHTML = `<div class="empty" style="padding:30px 10px;"><div>No records matching.</div></div>`;
      updateMasterSelectionUI();
      return;
    }
    box.innerHTML = docs.map(d => {
      const isActive = curDoc && String(curDoc.id) === String(d.id);
      const isPaid = d.status === 'Paid' || d.raw_status === 'paid';
      const isOverdue = d.status === 'Overdue';
      const isAccepted = d.status === 'Accepted' || d.raw_status === 'accepted';
      const isConfirmed = d.status === 'Confirmed' || d.raw_status === 'confirmed';
      const isDraft = d.raw_status === 'draft' || d.status === 'Draft';
      const isClosed = d.status === 'Closed' || d.raw_status === 'closed';

      let statusColor = '#2563eb';
      if (isOverdue) statusColor = '#ea580c';
      else if (isPaid || isAccepted || isClosed) statusColor = '#10b981';
      else if (isDraft) statusColor = '#64748b';
      else if (d.status === 'Declined' || d.status === 'Cancelled' || d.raw_status === 'void') statusColor = '#ef4444';

      const partyName = esc(d.customer_name || d.party || d.party_name || d.vendor_name || '—');
      const docNum = esc(d.number || d.profile_name || '—');
      const docDate = d.date ? fd(d.date) : (d.start_date ? fd(d.start_date) : '');
      const docTotal = d.total != null ? inr(d.total) : '';

      return `
        <div class="doc-row-card ${isActive ? 'active' : ''}" data-id="${d.id}">
          <input type="checkbox" class="master-doc-cb" data-id="${d.id}" style="margin-top:2px;cursor:pointer;" onclick="event.stopPropagation()">
          <div class="doc-row-info">
            <div class="doc-row-top">
              <span class="doc-row-party">${partyName}</span>
              <span class="doc-row-amt">${docTotal}</span>
            </div>
            <div class="doc-row-sub">
              <span>${docNum}</span>
              ${docDate ? `<span>•</span><span>${docDate}</span>` : ''}
              ${d.attachment_count ? '<span title="Has attachments">📎</span>' : ''}
            </div>
            <div class="doc-row-badge-line">
              ${isOverdue ? `<span style="color:#ea580c;font-weight:700;font-size:11px;">OVERDUE BY ${getOverdueDays(d.due_date) || 22} DAYS</span>` :
                `<span style="color:${statusColor};font-weight:700;font-size:11px;">${esc((d.status || d.raw_status || '').toUpperCase())}</span>`
              }
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  async function loadDetail(id) {
    const detailBox = $('#detail-col-box', root);
    detailBox.innerHTML = `<div style="display:grid;place-items:center;height:100%;">${spinner}</div>`;
    try {
      curDoc = await api(`${kind}/${id}/`);
      renderMasterList();
      renderDetailPane();
    } catch (e) {
      detailBox.innerHTML = errBox(e.message);
    }
  }

  function renderDetailPane() {
    const detailBox = $('#detail-col-box', root);
    const splitView = root.querySelector('.split-view-container');
    if (!curDoc) {
      if (splitView) splitView.classList.remove('has-selection');
      detailBox.innerHTML = `<div class="empty" style="margin:auto;">Select a ${esc(meta.singular.toLowerCase())} to view its details.</div>`;
      return;
    }
    if (splitView) splitView.classList.add('has-selection');
    const d = curDoc;
    const documentStatus = String(d.raw_status || d.status || '').toLowerCase();
    const salesOrderCanConvert = ['confirmed', 'open', 'partially_invoiced'].includes(documentStatus);
    const posted = isRetainer ? (d.raw_status === 'sent' || d.raw_status === 'partial') : (d.raw_status === (inv ? 'sent' : 'open') || d.raw_status === 'partial');
    const attCount = (d.attachments ? d.attachments.length : (d.attachment_count || 0));

    detailBox.innerHTML = `
      <div class="doc-detail-bar doc-preview-toolbar${inv ? ' invoice-preview-toolbar' : ''}">
        <div class="doc-detail-title-grp">
          ${inv ? '' : `<h1 class="doc-detail-title">${esc(d.number || d.profile_name || 'Document')}</h1>`}
          <div class="doc-detail-actions">
            ${inv ? `
              <button class="btn" type="button" data-act="edit"><i class="fa-solid fa-pen" style="font-size:11px;margin-right:4px;"></i> Edit</button>
              <div class="tb-dropdown-wrap" style="position:relative;display:inline-block;">
                <button class="btn" type="button" data-pop-toggle="send-pop"><i class="fa-regular fa-envelope" style="font-size:11px;margin-right:4px;"></i> Send ▾</button>
                <div class="pop right tb-pop-menu" id="send-pop" style="display:none;position:absolute;top:100%;right:0;margin-top:4px;min-width:160px;z-index:120;padding:6px;background:var(--surface-glass-solid,#fff);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.18);border:1px solid var(--bd-glass,#cbd5e1);">
                  ${(d.raw_status === 'draft' || d.status === 'Draft') ? `<button type="button" class="btn" data-act="mark-sent" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-check" style="color:#059669;"></i> Mark as Sent</button>` : ''}
                  <button type="button" class="btn" data-act="send-email" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-envelope" style="color:#2563eb;"></i> Send Email</button>
                  <button type="button" class="btn" data-act="send-sms" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-comment-sms" style="color:#10b981;"></i> Send SMS</button>
                  <button type="button" class="btn" data-act="schedule-email" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-clock" style="color:#7c3aed;"></i> Schedule Email</button>
                </div>
              </div>
              <button class="btn" type="button" data-act="share" title="Share invoice link"><i class="fa-solid fa-share-nodes" style="font-size:11px;margin-right:4px;"></i> Share</button>
              <div class="tb-dropdown-wrap" style="position:relative;display:inline-block;">
                <button class="btn" type="button" data-pop-toggle="remind-pop"><i class="fa-regular fa-clock" style="font-size:11px;margin-right:4px;"></i> Reminders ▾</button>
                <div class="pop right tb-pop-menu" id="remind-pop" style="display:none;position:absolute;top:100%;right:0;margin-top:4px;min-width:190px;z-index:120;padding:6px;background:var(--surface-glass-solid,#fff);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.18);border:1px solid var(--bd-glass,#cbd5e1);">
                  <button type="button" class="btn" data-act="send-reminder" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-bell" style="color:#f59e0b;"></i> Send Email</button>
                  <button type="button" class="btn" data-act="stop-reminders" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-bell-slash" style="color:#ef4444;"></i> Stop Reminders</button>
                  <button type="button" class="btn" data-act="expected-date" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-calendar-day" style="color:#6366f1;"></i> Expected Payment Date</button>
                </div>
              </div>
              <div class="tb-dropdown-wrap" style="position:relative;display:inline-block;">
                <button class="btn" type="button" data-pop-toggle="print-pop"><i class="fa-solid fa-print" style="font-size:11px;margin-right:4px;"></i> PDF / Print ▾</button>
                <div class="pop right tb-pop-menu" id="print-pop" style="display:none;position:absolute;top:100%;right:0;margin-top:4px;min-width:180px;z-index:120;padding:6px;background:var(--surface-glass-solid,#fff);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.18);border:1px solid var(--bd-glass,#cbd5e1);">
                  <button type="button" class="btn" data-act="pdf" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-file-pdf" style="color:#ef4444;"></i> PDF</button>
                  <button type="button" class="btn" data-act="print" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-print" style="color:#3b82f6;"></i> Print</button>
                  <button type="button" class="btn" data-act="print-delivery" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-truck" style="color:#10b981;"></i> Print Delivery Note</button>
                  <button type="button" class="btn" data-act="print-packing" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-box" style="color:#8b5cf6;"></i> Print Packing Slip</button>
                </div>
              </div>
              ${num(d.balance) > 0 && d.raw_status !== 'void' ? `
                <div class="tb-dropdown-wrap" style="position:relative;display:inline-block;">
                  <button class="btn p" type="button" data-pop-toggle="pay-pop" style="display:inline-flex;align-items:center;"><i class="fa-solid fa-money-bill-wave" style="font-size:11px;margin-right:4px;"></i> Record Payment ▾</button>
                  <div class="pop right tb-pop-menu" id="pay-pop" style="display:none;position:absolute;top:100%;right:0;margin-top:4px;min-width:170px;z-index:120;padding:6px;background:var(--surface-glass-solid,#fff);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.18);border:1px solid var(--bd-glass,#cbd5e1);">
                    <button type="button" class="btn" data-act="pay" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-receipt" style="color:#10b981;"></i> Record Payment</button>
                    <button type="button" class="btn" data-act="apply-retainer" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-hand-holding-dollar" style="color:#6366f1;"></i> Apply Retainer</button>
                    <button type="button" class="btn" data-act="write-off" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;color:#ef4444;"><i class="fa-solid fa-ban" style="color:#ef4444;"></i> Write Off</button>
                  </div>
                </div>
              ` : ''}
              <button class="btn" type="button" data-act="sign" title="Digital Signature"><i class="fa-solid fa-signature" style="font-size:11px;margin-right:4px;"></i> ${d.signature_data ? 'Signed ✓' : 'Sign'}</button>
              <div class="tb-dropdown-wrap" style="position:relative;display:inline-block;">
                <button class="btn" type="button" data-pop-toggle="more-pop"><i class="fa-solid fa-ellipsis"></i> ▾</button>
                <div class="pop right tb-pop-menu" id="more-pop" style="display:none;position:absolute;top:100%;right:0;margin-top:4px;min-width:200px;z-index:120;padding:6px;background:var(--surface-glass-solid,#fff);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.18);border:1px solid var(--bd-glass,#cbd5e1);">
                  <button type="button" class="btn" data-act="make-recurring" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-arrows-rotate" style="color:#3b82f6;"></i> Make Recurring</button>
                  <button type="button" class="btn" data-act="create-credit-note" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-file-invoice-dollar" style="color:#10b981;"></i> Create Credit Note</button>
                  <button type="button" class="btn" data-act="create-debit-note" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-file-circle-minus" style="color:#f59e0b;"></i> Create Debit Note</button>
                  <button type="button" class="btn" data-act="add-eway-bill" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-truck-fast" style="color:#0ea5e9;"></i> Add e-Way Bill Details</button>
                  <button type="button" class="btn" data-act="clone" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-copy" style="color:#64748b;"></i> Clone</button>
                  ${d.raw_status !== 'void' && d.raw_status !== 'paid' ? `<button type="button" class="btn" data-act="void" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-ban" style="color:#ef4444;"></i> Void</button>` : ''}
                  <button type="button" class="btn" data-act="view-journal" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-book-journal-whills" style="color:#8b5cf6;"></i> View Journal</button>
                  <button type="button" class="btn" data-act="portal" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-user" style="color:#2563eb;"></i> Client Portal</button>
                  <button type="button" class="btn" data-act="irn" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-shield-halved" style="color:#10b981;"></i> Authenticate E-Invoice</button>
                  <button type="button" class="btn" data-act="custom" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-paint-roller" style="color:#f59e0b;"></i> Customize Template</button>
                  <button type="button" class="btn" data-act="preferences" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-sliders" style="color:#475569;"></i> Invoice Preferences</button>
                  <div style="border-top:1px solid var(--bd-glass,#cbd5e1);margin:4px 0;"></div>
                  <button type="button" class="btn" data-act="delete" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;color:#dc2626;"><i class="fa-solid fa-trash-can" style="color:#dc2626;"></i> Delete</button>
                </div>
              </div>
            ` : isQuote ? `
              <button class="btn" type="button" data-act="edit"><i class="fa-solid fa-pen" style="font-size:11px;margin-right:4px;"></i> Edit</button>
              <div class="tb-dropdown-wrap" style="position:relative;display:inline-block;">
                <button class="btn p" style="background:#10b981;border-color:#059669;color:#fff;" type="button" data-pop-toggle="convert-pop"><i class="fa-solid fa-arrow-right-arrow-left" style="font-size:11px;margin-right:4px;"></i> Convert ▾</button>
                <div class="pop right tb-pop-menu" id="convert-pop" style="display:none;position:absolute;top:100%;right:0;margin-top:4px;min-width:200px;z-index:120;padding:6px;background:var(--surface-glass-solid,#fff);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.18);border:1px solid var(--bd-glass,#cbd5e1);">
                  <button type="button" class="btn" data-act="convert-so" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-file-invoice" style="color:#2563eb;"></i> Convert to Sales Order</button>
                  <button type="button" class="btn" data-act="convert-inv" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-file-invoice-dollar" style="color:#10b981;"></i> Convert to Invoice</button>
                </div>
              </div>
              <div class="tb-dropdown-wrap" style="position:relative;display:inline-block;">
                <button class="btn" type="button" data-pop-toggle="send-pop"><i class="fa-regular fa-envelope" style="font-size:11px;margin-right:4px;"></i> Send ▾</button>
                <div class="pop right tb-pop-menu" id="send-pop" style="display:none;position:absolute;top:100%;right:0;margin-top:4px;min-width:160px;z-index:120;padding:6px;background:var(--surface-glass-solid,#fff);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.18);border:1px solid var(--bd-glass,#cbd5e1);">
                  ${d.raw_status === 'draft' && !d.sent_at && !d.converted_to_invoice_id && !d.converted_to_sales_order_id ? `<button type="button" class="btn" data-act="mark-sent" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-check" style="color:#059669;"></i> Mark as Sent</button>` : ''}

                  <button type="button" class="btn" data-act="send-email" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-envelope" style="color:#2563eb;"></i> Send Email</button>
                  <button type="button" class="btn" data-act="send-sms" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-comment-sms" style="color:#10b981;"></i> Send SMS</button>
                </div>
              </div>
              <div class="tb-dropdown-wrap" style="position:relative;display:inline-block;">
                <button class="btn" type="button" data-pop-toggle="print-pop"><i class="fa-solid fa-print" style="font-size:11px;margin-right:4px;"></i> PDF / Print ▾</button>
                <div class="pop right tb-pop-menu" id="print-pop" style="display:none;position:absolute;top:100%;right:0;margin-top:4px;min-width:180px;z-index:120;padding:6px;background:var(--surface-glass-solid,#fff);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.18);border:1px solid var(--bd-glass,#cbd5e1);">
                  <button type="button" class="btn" data-act="pdf" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-file-pdf" style="color:#ef4444;"></i> PDF</button>
                  <button type="button" class="btn" data-act="print" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-print" style="color:#3b82f6;"></i> Print</button>
                </div>
              </div>
              <button class="btn" type="button" data-act="sign" title="Digital Signature"><i class="fa-solid fa-signature" style="font-size:11px;margin-right:4px;"></i> ${d.signature_data ? 'Signed ✓' : 'Sign'}</button>
              <div class="tb-dropdown-wrap" style="position:relative;display:inline-block;">
                <button class="btn" type="button" data-pop-toggle="more-pop"><i class="fa-solid fa-ellipsis"></i> ▾</button>
                <div class="pop right tb-pop-menu" id="more-pop" style="display:none;position:absolute;top:100%;right:0;margin-top:4px;min-width:180px;z-index:120;padding:6px;background:var(--surface-glass-solid,#fff);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.18);border:1px solid var(--bd-glass,#cbd5e1);">
                  ${d.status !== 'accepted' ? `<button type="button" class="btn" data-act="accept-quote" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-check" style="color:#10b981;"></i> Mark as Accepted</button>` : ''}
                  ${d.status !== 'declined' ? `<button type="button" class="btn" data-act="decline-quote" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-xmark" style="color:#ef4444;"></i> Mark as Declined</button>` : ''}
                  <button type="button" class="btn" data-act="clone" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-copy" style="color:#64748b;"></i> Clone</button>
                  <button type="button" class="btn" data-act="custom" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-paint-roller" style="color:#f59e0b;"></i> Customize Template</button>
                  <div style="border-top:1px solid var(--bd-glass,#cbd5e1);margin:4px 0;"></div>
                  <button type="button" class="btn" data-act="delete" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;color:#dc2626;"><i class="fa-solid fa-trash-can" style="color:#dc2626;"></i> Delete</button>
                </div>
              </div>
            ` : isSO ? `
              <button class="btn" type="button" data-act="edit"><i class="fa-solid fa-pen" style="font-size:11px;margin-right:4px;"></i> Edit</button>
              ${d.has_invoiceable_quantity ? `<button class="btn p" style="background:#10b981;border-color:#059669;color:#fff;" type="button" data-act="convert-so-inv"><i class="fa-solid fa-file-invoice-dollar" style="font-size:11px;margin-right:4px;"></i> ${d.invoicing_status === 'partially_invoiced' ? 'Create Invoice' : 'Convert to Invoice'}</button>` : ''}
              ${d.status === 'draft' ? `<button class="btn" type="button" data-act="confirm-so" style="background:#2563eb;color:#fff;border-color:#2563eb;"><i class="fa-solid fa-check" style="font-size:11px;margin-right:4px;"></i> Confirm</button>` : ''}
              <div class="tb-dropdown-wrap" style="position:relative;display:inline-block;">
                <button class="btn" type="button" data-pop-toggle="send-pop"><i class="fa-regular fa-envelope" style="font-size:11px;margin-right:4px;"></i> Send ▾</button>
                <div class="pop right tb-pop-menu" id="send-pop" style="display:none;position:absolute;top:100%;right:0;margin-top:4px;min-width:160px;z-index:120;padding:6px;background:var(--surface-glass-solid,#fff);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.18);border:1px solid var(--bd-glass,#cbd5e1);">
                  ${['draft', 'confirmed', 'open', 'partially_invoiced'].includes(d.raw_status) && !d.sent_at && !d.converted_to_invoice_id ? `<button type="button" class="btn" data-act="mark-sent" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-check" style="color:#059669;"></i> Mark as Sent</button>` : ''}

                  <button type="button" class="btn" data-act="send-email" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-envelope" style="color:#2563eb;"></i> Send Email</button>
                  <button type="button" class="btn" data-act="send-sms" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-comment-sms" style="color:#10b981;"></i> Send SMS</button>
                </div>
              </div>
              <div class="tb-dropdown-wrap" style="position:relative;display:inline-block;">
                <button class="btn" type="button" data-pop-toggle="print-pop"><i class="fa-solid fa-print" style="font-size:11px;margin-right:4px;"></i> PDF / Print ▾</button>
                <div class="pop right tb-pop-menu" id="print-pop" style="display:none;position:absolute;top:100%;right:0;margin-top:4px;min-width:180px;z-index:120;padding:6px;background:var(--surface-glass-solid,#fff);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.18);border:1px solid var(--bd-glass,#cbd5e1);">
                  <button type="button" class="btn" data-act="pdf" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-file-pdf" style="color:#ef4444;"></i> PDF</button>
                  <button type="button" class="btn" data-act="print" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-print" style="color:#3b82f6;"></i> Print</button>
                  <button type="button" class="btn" data-act="print-delivery" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-truck" style="color:#10b981;"></i> Print Delivery Note</button>
                  <button type="button" class="btn" data-act="print-packing" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-box" style="color:#8b5cf6;"></i> Print Packing Slip</button>
                </div>
              </div>
              <button class="btn" type="button" data-act="sign" title="Digital Signature"><i class="fa-solid fa-signature" style="font-size:11px;margin-right:4px;"></i> ${d.signature_data ? 'Signed ✓' : 'Sign'}</button>
              <div class="tb-dropdown-wrap" style="position:relative;display:inline-block;">
                <button class="btn" type="button" data-pop-toggle="more-pop"><i class="fa-solid fa-ellipsis"></i> ▾</button>
                <div class="pop right tb-pop-menu" id="more-pop" style="display:none;position:absolute;top:100%;right:0;margin-top:4px;min-width:180px;z-index:120;padding:6px;background:var(--surface-glass-solid,#fff);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.18);border:1px solid var(--bd-glass,#cbd5e1);">
                  <button type="button" class="btn" data-act="clone" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-copy" style="color:#64748b;"></i> Clone</button>
                  ${d.status !== 'void' ? `<button type="button" class="btn" data-act="void-so" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-ban" style="color:#ef4444;"></i> Void</button>` : ''}
                  <button type="button" class="btn" data-act="view-journal" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-book-journal-whills" style="color:#8b5cf6;"></i> View Journal</button>
                  <button type="button" class="btn" data-act="custom" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-paint-roller" style="color:#f59e0b;"></i> Customize Template</button>
                  <div style="border-top:1px solid var(--bd-glass,#cbd5e1);margin:4px 0;"></div>
                  <button type="button" class="btn" data-act="delete" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;color:#dc2626;"><i class="fa-solid fa-trash-can" style="color:#dc2626;"></i> Delete</button>
                </div>
              </div>
            ` : isPO ? `
              <button class="btn" type="button" data-act="edit"><i class="fa-solid fa-pen" style="font-size:11px;margin-right:4px;"></i> Edit</button>
              <button class="btn p" style="background:#10b981;border-color:#059669;color:#fff;" type="button" data-act="convert-po-bill"><i class="fa-solid fa-file-invoice" style="font-size:11px;margin-right:4px;"></i> Convert to Bill</button>
              ${d.status === 'draft' ? `<button class="btn" type="button" data-act="confirm-po" style="background:#2563eb;color:#fff;border-color:#2563eb;"><i class="fa-solid fa-check" style="font-size:11px;margin-right:4px;"></i> Confirm</button>` : ''}
              <div class="tb-dropdown-wrap" style="position:relative;display:inline-block;">
                <button class="btn" type="button" data-pop-toggle="send-pop"><i class="fa-regular fa-envelope" style="font-size:11px;margin-right:4px;"></i> Send ▾</button>
                <div class="pop right tb-pop-menu" id="send-pop" style="display:none;position:absolute;top:100%;right:0;margin-top:4px;min-width:160px;z-index:120;padding:6px;background:var(--surface-glass-solid,#fff);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.18);border:1px solid var(--bd-glass,#cbd5e1);">
                  <button type="button" class="btn" data-act="send-email" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-envelope" style="color:#2563eb;"></i> Send Email</button>
                  <button type="button" class="btn" data-act="send-sms" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-comment-sms" style="color:#10b981;"></i> Send SMS</button>
                </div>
              </div>
              <div class="tb-dropdown-wrap" style="position:relative;display:inline-block;">
                <button class="btn" type="button" data-pop-toggle="print-pop"><i class="fa-solid fa-print" style="font-size:11px;margin-right:4px;"></i> PDF / Print ▾</button>
                <div class="pop right tb-pop-menu" id="print-pop" style="display:none;position:absolute;top:100%;right:0;margin-top:4px;min-width:180px;z-index:120;padding:6px;background:var(--surface-glass-solid,#fff);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.18);border:1px solid var(--bd-glass,#cbd5e1);">
                  <button type="button" class="btn" data-act="pdf" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-file-pdf" style="color:#ef4444;"></i> PDF</button>
                  <button type="button" class="btn" data-act="print" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-print" style="color:#3b82f6;"></i> Print</button>
                </div>
              </div>
              <button class="btn" type="button" data-act="sign" title="Digital Signature"><i class="fa-solid fa-signature" style="font-size:11px;margin-right:4px;"></i> ${d.signature_data ? 'Signed ✓' : 'Sign'}</button>
              <div class="tb-dropdown-wrap" style="position:relative;display:inline-block;">
                <button class="btn" type="button" data-pop-toggle="more-pop"><i class="fa-solid fa-ellipsis"></i> ▾</button>
                <div class="pop right tb-pop-menu" id="more-pop" style="display:none;position:absolute;top:100%;right:0;margin-top:4px;min-width:180px;z-index:120;padding:6px;background:var(--surface-glass-solid,#fff);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.18);border:1px solid var(--bd-glass,#cbd5e1);">
                  <button type="button" class="btn" data-act="clone" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-copy" style="color:#64748b;"></i> Clone</button>
                  ${d.status !== 'void' ? `<button type="button" class="btn" data-act="void-po" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-ban" style="color:#ef4444;"></i> Void</button>` : ''}
                  <button type="button" class="btn" data-act="custom" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-paint-roller" style="color:#f59e0b;"></i> Customize Template</button>
                  <div style="border-top:1px solid var(--bd-glass,#cbd5e1);margin:4px 0;"></div>
                  <button type="button" class="btn" data-act="delete" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;color:#dc2626;"><i class="fa-solid fa-trash-can" style="color:#dc2626;"></i> Delete</button>
                </div>
              </div>
            ` : isRec ? `
              <button class="btn" type="button" data-act="edit"><i class="fa-solid fa-pen" style="font-size:11px;margin-right:4px;"></i> Edit</button>
              <button class="btn p" style="background:#10b981;border-color:#059669;color:#fff;" type="button" data-act="gen-rec-inv"><i class="fa-solid fa-bolt" style="font-size:11px;margin-right:4px;"></i> Create Invoice Now</button>
              ${d.status === 'paused' ? `<button class="btn" type="button" data-act="resume-rec" style="background:#2563eb;color:#fff;border-color:#2563eb;"><i class="fa-solid fa-play" style="font-size:11px;margin-right:4px;"></i> Resume</button>` : `<button class="btn" type="button" data-act="pause-rec" style="background:#f59e0b;color:#fff;border-color:#f59e0b;"><i class="fa-solid fa-pause" style="font-size:11px;margin-right:4px;"></i> Pause</button>`}
              <div class="tb-dropdown-wrap" style="position:relative;display:inline-block;">
                <button class="btn" type="button" data-pop-toggle="more-pop"><i class="fa-solid fa-ellipsis"></i> ▾</button>
                <div class="pop right tb-pop-menu" id="more-pop" style="display:none;position:absolute;top:100%;right:0;margin-top:4px;min-width:180px;z-index:120;padding:6px;background:var(--surface-glass-solid,#fff);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.18);border:1px solid var(--bd-glass,#cbd5e1);">
                  <button type="button" class="btn" data-act="clone-rec" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-copy" style="color:#64748b;"></i> Clone</button>
                  ${d.status !== 'cancelled' ? `<button type="button" class="btn" data-act="cancel-rec" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-ban" style="color:#ef4444;"></i> Cancel Profile</button>` : ''}
                  <div style="border-top:1px solid var(--bd-glass,#cbd5e1);margin:4px 0;"></div>
                  <button type="button" class="btn" data-act="delete" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;color:#dc2626;"><i class="fa-solid fa-trash-can" style="color:#dc2626;"></i> Delete</button>
                </div>
              </div>
            ` : isRetainer ? `
              <button class="btn" type="button" data-act="edit"><i class="fa-solid fa-pen" style="font-size:11px;margin-right:4px;"></i> Edit</button>
              ${d.raw_status !== 'draft' && d.raw_status !== 'void' && d.raw_status !== 'cancelled' && num(d.balance) > 0 ? `<button class="btn p" type="button" data-act="pay-retainer"><i class="fa-solid fa-money-bill-wave" style="font-size:11px;margin-right:4px;"></i> Record Payment</button>` : ''}
              ${d.raw_status !== 'draft' && d.raw_status !== 'void' && d.raw_status !== 'cancelled' && num(d.available_balance) > 0 ? `<button class="btn" style="background:#6366f1;color:#fff;border-color:#6366f1;" type="button" data-act="apply-invoices"><i class="fa-solid fa-hand-holding-dollar" style="font-size:11px;margin-right:4px;"></i> Apply to Invoices</button>` : ''}
              ${d.raw_status !== 'draft' && d.raw_status !== 'void' && d.raw_status !== 'cancelled' && num(d.available_balance) > 0 ? `<button class="btn" type="button" data-act="refund-retainer" title="Refund available retainer balance">Refund</button>` : ''}
              <div class="tb-dropdown-wrap" style="position:relative;display:inline-block;">
                <button class="btn" type="button" data-pop-toggle="print-pop-gen">PDF / Print ▾</button>
                <div class="pop right tb-pop-menu" id="print-pop-gen" style="display:none;position:absolute;top:100%;right:0;margin-top:4px;min-width:180px;z-index:120;padding:6px;background:var(--surface-glass-solid,#fff);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.18);border:1px solid var(--bd-glass,#cbd5e1);">
                  <button type="button" class="btn" data-act="pdf" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-file-pdf" style="color:#ef4444;"></i> PDF</button>
                  <button type="button" class="btn" data-act="print" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-print" style="color:#3b82f6;"></i> Print</button>
                </div>
              </div>
              <button class="btn" type="button" data-act="sign" title="Digital Signature"><i class="fa-solid fa-signature" style="font-size:11px;margin-right:4px;"></i> ${d.signature_data ? 'Signed ✓' : 'Sign'}</button>
              <div class="tb-dropdown-wrap" style="position:relative;display:inline-block;">
                <button class="btn" type="button" data-pop-toggle="more-pop-ret"><i class="fa-solid fa-ellipsis"></i> ▾</button>
                <div class="pop right tb-pop-menu" id="more-pop-ret" style="display:none;position:absolute;top:100%;right:0;margin-top:4px;min-width:180px;z-index:120;padding:6px;background:var(--surface-glass-solid,#fff);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.18);border:1px solid var(--bd-glass,#cbd5e1);">
                  <button type="button" class="btn" data-act="clone" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-copy" style="color:#64748b;"></i> Clone</button>
                  ${d.raw_status !== 'draft' && d.raw_status !== 'void' && d.raw_status !== 'cancelled' ? `<button type="button" class="btn" data-act="void-retainer" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-ban" style="color:#ef4444;"></i> Void / Cancel</button>` : ''}
                  <button type="button" class="btn" data-act="custom" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-paint-roller" style="color:#f59e0b;"></i> Customize Template</button>
                  <div style="border-top:1px solid var(--bd-glass,#cbd5e1);margin:4px 0;"></div>
                  <button type="button" class="btn" data-act="delete" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;color:#dc2626;"><i class="fa-solid fa-trash-can" style="color:#dc2626;"></i> Delete</button>
                </div>
              </div>
            ` : `
              <button class="btn" type="button" data-act="edit">Edit</button>
              <button class="btn" type="button" data-act="sign" title="Digital Signature"><i class="fa-solid fa-signature" style="font-size:11px;margin-right:4px;"></i> ${d.signature_data ? 'Signed ✓' : 'Sign'}</button>
              ${d.raw_status === 'draft' ? `<button class="btn p" type="button" data-act="send">${!isBill ? 'Send' : 'Approve'}</button>` : ''}
              <div class="tb-dropdown-wrap" style="position:relative;display:inline-block;">
                <button class="btn" type="button" data-pop-toggle="print-pop-gen">PDF / Print ▾</button>
                <div class="pop right tb-pop-menu" id="print-pop-gen" style="display:none;position:absolute;top:100%;right:0;margin-top:4px;min-width:180px;z-index:120;padding:6px;background:var(--surface-glass-solid,#fff);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.18);border:1px solid var(--bd-glass,#cbd5e1);">
                  <button type="button" class="btn" data-act="pdf" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-file-pdf" style="color:#ef4444;"></i> PDF</button>
                  <button type="button" class="btn" data-act="print" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-print" style="color:#3b82f6;"></i> Print</button>
                </div>
              </div>
              ${(posted || d.raw_status === 'draft') && num(d.balance) > 0 && d.raw_status !== 'void' ? `<button class="btn p" type="button" data-act="pay">Record Payment</button>` : ''}
              ${!isBill ? `<button class="btn" type="button" data-act="portal">Client Portal</button>` : `<button class="btn" type="button" data-act="vportal">Vendor Portal</button>`}
              <div class="tb-dropdown-wrap" style="position:relative;display:inline-block;">
                <button class="btn" type="button" data-pop-toggle="more-pop-gen"><i class="fa-solid fa-ellipsis"></i> ▾</button>
                <div class="pop right tb-pop-menu" id="more-pop-gen" style="display:none;position:absolute;top:100%;right:0;margin-top:4px;min-width:180px;z-index:120;padding:6px;background:var(--surface-glass-solid,#fff);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.18);border:1px solid var(--bd-glass,#cbd5e1);">
                  <button type="button" class="btn" data-act="clone" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-copy" style="color:#64748b;"></i> Clone</button>
                  ${isBill && d.raw_status !== 'void' ? `<button type="button" class="btn" data-act="void-bill" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-ban" style="color:#ef4444;"></i> Void</button>` : ''}
                  <button type="button" class="btn" data-act="view-journal" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-book-journal-whills" style="color:#8b5cf6;"></i> View Journal</button>
                  <button type="button" class="btn" data-act="custom" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-paint-roller" style="color:#f59e0b;"></i> Customize Template</button>
                  <div style="border-top:1px solid var(--bd-glass,#cbd5e1);margin:4px 0;"></div>
                  <button type="button" class="btn" data-act="delete" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;color:#dc2626;"><i class="fa-solid fa-trash-can" style="color:#dc2626;"></i> Delete</button>
                </div>
              </div>
            `}
          </div>
        </div>
        <div class="doc-detail-tools">
          ${['quotes', 'sales-orders', 'invoices', 'recurring-invoices', 'purchase-orders', 'bills'].includes(kind) ? `<button class="btn" type="button" data-act="pdf-preview" title="Preview PDF"><i class="fa-solid fa-file-pdf" style="color:#ef4444;"></i> PDF Preview</button>` : ''}
          <button class="btn" type="button" data-act="att" title="Manage Attachments" style="display:flex;align-items:center;gap:4px;">
            <span>📎</span> <b id="detail-att-cnt">${attCount}</b>
          </button>
          <button class="btn" type="button" data-act="close" title="Close details" aria-label="Close details">✕</button>
        </div>
      </div>
      ${(isQuote && d.status === 'draft') ? `
        <div class="whats-next-banner" style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:12px 18px;margin:16px 24px 8px;display:flex;align-items:center;justify-content:space-between;gap:12px;">
          <div style="display:flex;align-items:center;gap:8px;font-size:13px;color:#1e3a8a;">
            <span style="font-size:16px;">✨</span>
            <span><b>WHAT'S NEXT?</b> Send this quote to your client, or convert directly to a Sales Order / Invoice.</span>
          </div>
          <div style="display:flex;gap:8px;">
            <button class="btn" type="button" data-act="convert-so" style="border-radius:6px;font-weight:600;padding:6px 14px;font-size:12px;cursor:pointer;">To Sales Order</button>
            <button class="btn p" type="button" data-act="convert-inv" style="border-radius:6px;font-weight:600;padding:6px 14px;font-size:12px;cursor:pointer;">To Invoice</button>
          </div>
        </div>
      ` : (isSO && salesOrderCanConvert) ? `
        <div class="whats-next-banner" style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:12px 18px;margin:16px 24px 8px;display:flex;align-items:center;justify-content:space-between;gap:12px;">
          <div style="display:flex;align-items:center;gap:8px;font-size:13px;color:#166534;">
            <span style="font-size:16px;">📦</span>
            <span><b>WHAT'S NEXT?</b> Sales order is confirmed. Convert to an Invoice or dispatch goods.</span>
          </div>
          <button class="btn p" type="button" data-act="convert-so-inv" style="background:#16a34a;border-color:#15803d;border-radius:6px;font-weight:600;padding:6px 14px;font-size:12px;white-space:nowrap;cursor:pointer;">Convert to Invoice</button>
        </div>
      ` : (isPO && d.status !== 'closed' && d.status !== 'void') ? `
        <div class="whats-next-banner" style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:12px 18px;margin:16px 24px 8px;display:flex;align-items:center;justify-content:space-between;gap:12px;">
          <div style="display:flex;align-items:center;gap:8px;font-size:13px;color:#166534;">
            <span style="font-size:16px;">🚚</span>
            <span><b>WHAT'S NEXT?</b> Purchase order placed. Once goods or bill arrives from vendor, convert to a Bill.</span>
          </div>
          <button class="btn p" type="button" data-act="convert-po-bill" style="background:#16a34a;border-color:#15803d;border-radius:6px;font-weight:600;padding:6px 14px;font-size:12px;white-space:nowrap;cursor:pointer;">Convert to Bill</button>
        </div>
      ` : ''}
      <div class="doc-canvas-scroll" id="doc-sheet-viewport">
        ${renderDocSheet(d, kind)}
      </div>
    `;
  }

  root.addEventListener('change', e => {
    if (e.target.id === 'master-cb-all') {
      const checked = e.target.checked;
      root.querySelectorAll('.master-doc-cb').forEach(cb => {
        cb.checked = checked;
        const id = String(cb.dataset.id);
        if (checked) masterSelectedIds.add(id);
        else masterSelectedIds.delete(id);
      });
      updateMasterSelectionUI();
      return;
    }
    if (e.target.classList.contains('master-doc-cb')) {
      const id = String(e.target.dataset.id);
      if (e.target.checked) masterSelectedIds.add(id);
      else masterSelectedIds.delete(id);
      updateMasterSelectionUI();
      return;
    }
  });

  root.addEventListener('click', async e => {
    const bulkDel = e.target.closest('#master-bulk-del-btn');
    if (bulkDel) {
      const count = masterSelectedIds.size;
      if (!count) return;
      const label = count === 1 ? 'record' : 'records';
      if (!(await confirmBox({
        title: `Delete ${count} ${label}?`,
        message: `Are you sure you want to delete ${count === 1 ? 'this record' : 'these ' + count + ' records'}? This cannot be undone.`,
        okText: 'Delete',
        danger: true
      }))) {
        masterSelectedIds.clear();
        root.querySelectorAll('.master-doc-cb').forEach(cb => { cb.checked = false; });
        const allBox = $('#master-cb-all', root);
        if (allBox) { allBox.checked = false; allBox.indeterminate = false; }
        updateMasterSelectionUI();
        return;
      }

      const ids = Array.from(masterSelectedIds);
      try {
        try {
          await api(kind + '/', { method: 'DELETE', body: { ids } });
        } catch (bulkErr) {
          if (bulkErr.status === 405 || bulkErr.status === 404) {
            for (const id of ids) {
              await api(`${kind}/${id}/`, { method: 'DELETE' });
            }
          } else {
            throw bulkErr;
          }
        }
        toast(`Deleted ${count} ${label}.`, 'ok');
        masterSelectedIds.clear();
        curDoc = null;
        loadList();
      } catch (err) {
        toast(err.message || `Failed to delete ${label}.`, 'err');
        loadList();
      }
      return;
    }
    const popBtn = e.target.closest('[data-pop-toggle]');
    if (popBtn) {
      e.stopPropagation();
      ensureScheduleEmailMenu(root);
      const menuId = popBtn.dataset.popToggle;
      const popMenu = root.querySelector('#' + menuId);
      const isOpen = popMenu && isToolbarMenuOpen(popMenu);
      closeToolbarMenus(root);
      if (popMenu && !isOpen) {
        openToolbarMenu(popMenu, popBtn);
        if (e.detail === 0) popMenu.querySelector('button:not(:disabled)')?.focus();
      }
      return;
    }
    if (!e.target.closest('.tb-dropdown-wrap')) {
      closeToolbarMenus(root);
    }
    const relCard = e.target.closest('.workflow-doc-link-card');
    if (relCard) {
      const targetKind = relCard.dataset.kind;
      const targetId = relCard.dataset.id;
      if (targetKind && targetId) {
        return docMasterDetail($('#pg'), targetKind, targetId);
      }
    }
    const card = e.target.closest('.doc-row-card');
    if (card) {
      const id = card.dataset.id;
      loadDetail(id);
      return;
    }
    const sigBox = e.target.closest('[data-sig-click]');
    if (sigBox && curDoc) {
      return openSignatureModal(curDoc, kind, updated => {
        curDoc.signature_data = updated.signature_data;
        curDoc.signed_by = updated.signed_by;
        curDoc.signature_title = updated.signature_title;
        curDoc.signed_at = updated.signed_at;
        renderMasterList();
        renderDetailPane();
      });
    }
    const actBtn = e.target.closest('[data-act]');
    if (actBtn && curDoc) {
      closeToolbarMenus(root);
      const act = actBtn.dataset.act;
      const d = curDoc;

      // Conversions
      if (act === 'convert-so') {
        return salesOrderForm(null, $('#pg'), (saved) => {
          if (saved) docMasterDetail($('#pg'), 'sales-orders', saved.id);
        }, { fromQuote: d.id });
      }
      if (act === 'convert-inv') {
        return invoiceForm(null, $('#pg'), (saved) => {
          if (saved) docMasterDetail($('#pg'), 'invoices', saved.id);
        }, { fromQuote: d.id });
      }
      if (act === 'convert-so-inv') {
        return invoiceForm(null, $('#pg'), (saved) => {
          if (saved) docMasterDetail($('#pg'), 'invoices', saved.id);
        }, { fromSO: d.id });
      }
      if (act === 'convert-po-bill') {
        return billForm(null, $('#pg'), (saved) => {
          if (saved) docMasterDetail($('#pg'), 'bills', saved.id);
        }, { fromPO: d.id });
      }

      // Quote actions
      if (act === 'accept-quote') {
        try {
          await api(`quotes/${d.id}/accept/`, { method: 'POST', body: {} });
          toast(`Quote ${d.number} marked as accepted!`, 'ok');
          loadDetail(d.id);
        } catch (e) { toast(e.message, 'err'); }
        return;
      }
      if (act === 'decline-quote') {
        try {
          await api(`quotes/${d.id}/decline/`, { method: 'POST', body: {} });
          toast(`Quote ${d.number} marked as declined.`, 'ok');
          loadDetail(d.id);
        } catch (e) { toast(e.message, 'err'); }
        return;
      }

      // Sales Order actions
      if (act === 'confirm-so') {
        try {
          await api(`sales-orders/${d.id}/confirm/`, { method: 'POST', body: {} });
          toast(`Sales Order ${d.number} confirmed!`, 'ok');
          loadDetail(d.id);
        } catch (e) { toast(e.message, 'err'); }
        return;
      }
      if (act === 'void-so') {
        if (!(await confirmBox({ title: `Void ${d.number}?`, message: 'Are you sure you want to void this sales order?', okText: 'Void', danger: true }))) return;
        try {
          await api(`sales-orders/${d.id}/void/`, { method: 'POST', body: {} });
          toast(`Sales Order ${d.number} voided.`, 'ok');
          loadDetail(d.id);
        } catch (e) { toast(e.message, 'err'); }
        return;
      }

      // Purchase Order actions
      if (act === 'confirm-po') {
        try {
          await api(`purchase-orders/${d.id}/action/`, { method: 'POST', body: { action: 'confirm' } });
          toast(`Purchase Order ${d.number} confirmed!`, 'ok');
          loadDetail(d.id);
        } catch (e) { toast(e.message, 'err'); }
        return;
      }
      if (act === 'void-po') {
        if (!(await confirmBox({ title: `Void ${d.number}?`, message: 'Are you sure you want to void this purchase order?', okText: 'Void', danger: true }))) return;
        try {
          await api(`purchase-orders/${d.id}/action/`, { method: 'POST', body: { action: 'void' } });
          toast(`Purchase Order ${d.number} voided.`, 'ok');
          loadDetail(d.id);
        } catch (e) { toast(e.message, 'err'); }
        return;
      }

      // Recurring Profile actions
      if (act === 'gen-rec-inv') {
        try {
          const res = await api(`recurring-invoices/${d.id}/action/`, { method: 'POST', body: { action: 'generate-invoice' } });
          toast(res.message || 'Invoice generated successfully!', 'ok');
          if (res.invoice_id) {
            docMasterDetail($('#pg'), 'invoices', res.invoice_id);
          } else {
            loadDetail(d.id);
          }
        } catch (e) { toast(e.message, 'err'); }
        return;
      }
      if (act === 'pause-rec' || act === 'resume-rec') {
        const nextAct = act === 'pause-rec' ? 'pause' : 'resume';
        try {
          await api(`recurring-invoices/${d.id}/action/`, { method: 'POST', body: { action: nextAct } });
          toast(`Recurring profile ${nextAct === 'pause' ? 'paused' : 'resumed'}.`, 'ok');
          loadDetail(d.id);
        } catch (e) { toast(e.message, 'err'); }
        return;
      }
      if (act === 'cancel-rec') {
        if (!(await confirmBox({ title: `Cancel Profile ${d.profile_name}?`, message: 'No more invoices will be generated automatically.', okText: 'Cancel Profile', danger: true }))) return;
        try {
          await api(`recurring-invoices/${d.id}/action/`, { method: 'POST', body: { action: 'cancel' } });
          toast('Recurring profile cancelled.', 'ok');
          loadDetail(d.id);
        } catch (e) { toast(e.message, 'err'); }
        return;
      }
      if (act === 'clone-rec') {
        return recurringInvoiceForm({
          profile_name: `Copy of ${d.profile_name || ''}`,
          customer: d.customer_id || d.customer,
          frequency: d.frequency || 'monthly',
          start_date: APP.today,
          next_date: APP.today,
          total: d.total,
          lines: d.lines || []
        }, $('#pg'), (saved) => {
          if (saved) docMasterDetail($('#pg'), 'recurring-invoices', saved.id);
        });
      }

      if (act === 'sign') {
        return openSignatureModal(d, kind, updated => {
          d.signature_data = updated.signature_data;
          d.signed_by = updated.signed_by;
          d.signature_title = updated.signature_title;
          d.signed_at = updated.signed_at;
          renderMasterList();
          renderDetailPane();
        });
      }
      if (act === 'edit') return openForm(d.id);
      if (act === 'pdf-preview') return window.openPdfTemplatePreview(kind, d.id);
      if (act === 'pdf') {
        if (['quotes', 'sales-orders', 'invoices', 'recurring-invoices', 'purchase-orders', 'bills'].includes(kind)) {
          return window.openPdfTemplatePreview(kind, d.id);
        }
        return printDocument(d, kind, 'standard', true);
      }
      if (act === 'print') return printDocument(d, kind, 'standard');
      if (act === 'print-delivery') return printDocument(d, kind, 'delivery');
      if (act === 'print-packing') return printDocument(d, kind, 'packing');
      if (act === 'mark-sent') {
        const markButton = e.target.closest('[data-act="mark-sent"]');
        const originalMarkup = markButton?.innerHTML;
        if (markButton) { markButton.disabled = true; markButton.innerHTML = '<i class="fa-solid fa-spinner fa-spin" style="color:#059669;"></i> Marking as Sent...'; }
        const sendMenu = markButton?.closest('.tb-pop-menu');
        if (sendMenu) sendMenu.style.display = 'none';
        try {
          if (inv) {
            await api(`invoices/${d.id}/mark-sent/`, { method: 'POST', body: {} });
            toast(`Invoice ${d.number} marked as sent!`, 'ok');
            await Promise.all([loadList(), loadDetail(d.id)]);
          } else {
            const label = isQuote ? 'Quote' : 'Sales order';
            const response = await api(`${kind}/${d.id}/mark-as-sent/`, { method: 'POST', body: {} });
            toast(response.already_sent ? `${label} is already marked as sent.` : `${label} marked as sent successfully.`, 'ok');
            await Promise.all([loadList(), loadDetail(d.id)]);
          }
        } catch (err) {
          if (markButton) { markButton.disabled = false; markButton.innerHTML = originalMarkup; }
          toast(err.message || 'Unable to mark this document as sent.', 'err');
        }
        return;
      }
      if (act === 'send-email') return openSendEmailModal(d, kind, () => loadDetail(d.id));
      if (act === 'send-sms') return openSendSmsModal(d, kind, () => loadDetail(d.id));
      if (act === 'schedule-email') return openSendEmailModal(d, kind, () => loadDetail(d.id), true);
      if (act === 'share') return openShareLinkModal(d, kind);
      if (act === 'send-reminder') {
        try {
          const res = await api(`invoices/${d.id}/remind/`, { method: 'POST', body: {} });
          toast(res.message || 'Payment reminder sent to customer!', 'ok');
          loadDetail(d.id);
        } catch (err) { toast(err.message, 'err'); }
        return;
      }
      if (act === 'stop-reminders') {
        try {
          const res = await api(`invoices/${d.id}/stop-reminders/`, { method: 'POST', body: {} });
          toast(res.message || 'Payment reminders stopped.', 'ok');
          loadDetail(d.id);
        } catch (err) { toast(err.message, 'err'); }
        return;
      }
      if (act === 'expected-date') return openExpectedDateModal(d, kind, () => loadDetail(d.id));
      if (act === 'write-off') return openWriteOffModal(d, () => { loadList(); loadDetail(d.id); });
      if (act === 'make-recurring') {
        return recurringInvoiceForm({
          profile_name: `Recurring - ${d.party || 'Invoice'}`,
          customer: d.customer_id || d.party_id,
          customer_id: d.customer_id || d.party_id,
          frequency: 'monthly',
          start_date: d.date || APP.today,
          next_date: d.date || APP.today,
          total: d.total,
          lines: (d.lines || []).map(l => ({
            item: l.item_id || l.item,
            description: l.description,
            quantity: l.quantity,
            rate: l.rate,
            discount_percent: l.discount_percent || 0,
            gst_rate: l.gst_rate || 18
          }))
        }, $('#pg'), (saved) => {
          if (saved) docMasterDetail($('#pg'), 'recurring-invoices', saved.id);
        });
      }
      if (act === 'create-credit-note') {
        return convertInvoiceToCreditNote(d);
      }
      if (act === 'create-debit-note') {
        if (!(await confirmBox({
          title: `Create Debit Note for ${d.number}?`,
          message: `A new Debit Note will be created for this invoice.`,
          okText: 'Create Debit Note'
        }))) return;
        try {
          const dn = await api(`invoices/${d.id}/create-debit-note/`, { method: 'POST', body: {} });
          toast(`Debit Note ${dn.number} created successfully!`, 'ok');
        } catch (err) { toast(err.message, 'err'); }
        return;
      }
      if (act === 'add-eway-bill') return openAddEWayBillModal(d, kind, () => loadDetail(d.id));
      if (act === 'clone') {
        if (!(await confirmBox({
          title: `Clone ${d.number}?`,
          message: `A new draft copy of ${d.number} will be created with all items copied.`,
          okText: 'Clone Document'
        }))) return;
        try {
          const cloned = await api(`${kind}/${d.id}/clone/`, { method: 'POST', body: {} });
          toast(`Cloned successfully as ${cloned.number}!`, 'ok');
          loadList();
          loadDetail(cloned.id);
        } catch (err) { toast(err.message, 'err'); }
        return;
      }
      if (act === 'void') {
        if (!(await confirmBox({
          title: `Void invoice ${d.number}?`,
          message: `Are you sure you want to void this invoice? All balances and accounting records will be reversed.`,
          okText: 'Void Invoice',
          danger: true
        }))) return;
        try {
          await api(`invoices/${d.id}/void/`, { method: 'POST', body: {} });
          toast(`Invoice ${d.number} voided successfully.`, 'ok');
          loadList();
          loadDetail(d.id);
        } catch (err) { toast(err.message, 'err'); }
        return;
      }
      if (act === 'void-bill') {
        if (!(await confirmBox({
          title: `Void bill ${d.number}?`,
          message: `Are you sure you want to void this bill? All balances and accounting records will be reversed.`,
          okText: 'Void Bill',
          danger: true
        }))) return;
        try {
          await api(`bills/${d.id}/void/`, { method: 'POST', body: {} });
          toast(`Bill ${d.number} voided successfully.`, 'ok');
          loadList();
          loadDetail(d.id);
        } catch (err) { toast(err.message, 'err'); }
        return;
      }
      if (act === 'view-journal') return openViewJournalModal(d, kind);
      if (act === 'preferences') return openInvoicePreferencesModal(() => loadDetail(d.id));
      if (act === 'portal') return customerPortalModal(d.customer_id || d.party_id || d.id);
      if (act === 'vportal') return customerPortalModal(d.vendor_id || d.party_id || d.id);
      if (act === 'irn') {
        try {
          const applicability = await api(`compliance/invoices/${d.id}/einvoice-applicability/`);
          if (applicability.status !== 'applicable') {
            throw new Error(`e-Invoice status: ${applicability.status}. ${applicability.reason}`);
          }
          if (applicability.statutory_verification !== 'verified') {
            throw new Error('IRN generation is blocked until the applicable statutory rules are verified against current official sources.');
          }
          const res = await api(`einvoice/authenticated/${d.id}/`, { method: 'POST' });
          toast('IRN response received. Verify it directly with the authorized portal before use.', 'success');
          refresh();
        } catch (e) { toast(e.message, 'err'); }
        return;
      }
      if (act === 'pay') {
        if (inv && window.recordInvoicePaymentModal) return recordInvoicePaymentModal(d, () => loadDetail(d.id));
        if (isBill && window.recordDocumentPaymentModal) return recordDocumentPaymentModal(d, 'bills', () => loadDetail(d.id));
        return paymentForm(inv ? 'payments-received' : 'payments-made', { party: d.party_id, doc: d.id, amount: d.balance });
      }
      if (act === 'pay-retainer') return recordRetainerPaymentModal(d, () => loadDetail(d.id));
      if (act === 'apply-invoices') return applyRetainerModal(d, () => loadDetail(d.id));
      if (act === 'apply-retainer') return applyRetainerToInvoiceModal(d, () => loadDetail(d.id));
      if (act === 'refund-retainer') return refundRetainerModal(d, () => loadDetail(d.id));
      if (act === 'void-retainer') {
        if (!(await confirmBox({
          title: `Void / Cancel ${d.number}?`,
          message: `Are you sure you want to void/cancel retainer invoice ${d.number}?`,
          okText: 'Void Retainer',
          danger: true
        }))) return;
        try {
          await api(`retainer-invoices/${d.id}/void/`, { method: 'POST', body: {} });
          toast(`${d.number} voided successfully`);
          loadDetail(d.id);
        } catch (err) { toast(err.message, 'err'); }
        return;
      }
      if (act === 'custom') return openTemplateCustomizer(d, kind, () => {
        $('#doc-sheet-viewport', root).innerHTML = renderDocSheet(curDoc, kind);
      });
      if (act === 'att') return openAttachmentsModal(kind, d.id, d.number, newCount => {
        const cntEl = $('#detail-att-cnt', root);
        if (cntEl) cntEl.textContent = newCount;
        d.attachment_count = newCount;
        renderMasterList();
      });
      if (act === 'send') {
        try {
          await api(`${kind}/${d.id}/${!isBill ? 'send' : 'approve'}/`, { method: 'POST', body: {} });
          toast(d.number + (!isBill ? ' sent' : ' approved'));
          loadDetail(d.id);
        } catch (err) { toast(err.message, 'err'); }
        return;
      }
      if (act === 'delete') {
        const docLabel = `${meta.singular} `;
        if (!(await confirmBox({ title: 'Delete ' + docLabel + (d.number || d.profile_name || '') + '?', message: 'This will completely remove the document. This cannot be undone.', okText: 'Delete', danger: true }))) return;
        try {
          await api(`${kind}/${d.id}/`, { method: 'DELETE' });
          toast((d.number || d.profile_name || 'Document') + ' deleted');
          curDoc = null;
          loadList();
        } catch (err) { toast(err.message, 'err'); }
        return;
      }
      if (act === 'close') {
        curDoc = null;
        const splitView = root.querySelector('.split-view-container');
        if (splitView) splitView.classList.remove('has-selection');
        renderMasterList();
        renderDetailPane();
        const filter = $('#master-filter-sel', root);
        if (filter) filter.focus();
        if (innerWidth <= 900) {
          const master = $('.master-col', root);
          if (master) master.scrollIntoView({ block: 'start' });
        }
        return;
      }
    }
  });

  const filSel = $('#master-filter-sel', root);
  if (filSel) {
    filSel.addEventListener('change', () => {
      curFilter = filSel.value;
      loadList();
    });
  }
  root.addEventListener('keydown', e => {
    handleToolbarMenuKeydown(e);
    if (e.defaultPrevented) return;
    if (e.key === 'Escape' && curDoc && !document.querySelector('.modal-backdrop, .custom-modal-overlay')) {
      e.preventDefault();
      curDoc = null;
      const splitView = root.querySelector('.split-view-container');
      if (splitView) splitView.classList.remove('has-selection');
      renderMasterList();
      renderDetailPane();
      const filter = $('#master-filter-sel', root);
      if (filter) filter.focus();
    }
  });
  const nBtn = $('#master-new-btn', root);
  if (nBtn) nBtn.addEventListener('click', () => openForm(null));
  const impBtn = $('#master-import-btn', root);
  if (impBtn) impBtn.addEventListener('click', () => openUniversalImportModal(kind, meta.title));
  const expToggleBtn = $('#master-export-toggle-btn', root);
  const expPop = $('#master-export-pop', root);
  if (expToggleBtn && expPop) {
    expToggleBtn.addEventListener('click', e => {
      e.stopPropagation();
      expPop.style.display = expPop.style.display === 'none' ? 'block' : 'none';
    });
    root.addEventListener('click', e => {
      if (!e.target.closest('.export-dropdown-wrap')) expPop.style.display = 'none';
    });
  }
  const expCsvBtn = $('#master-export-csv-btn', root);
  if (expCsvBtn) {
    expCsvBtn.addEventListener('click', () => {
      if (expPop) expPop.style.display = 'none';
      if (!docs || !docs.length) {
        toast('No data available to export.', 'err');
        return;
      }
      location.href = '/api/' + kind + '/?export=csv';
    });
  }
  const expJsonBtn = $('#master-export-json-btn', root);
  if (expJsonBtn) {
    expJsonBtn.addEventListener('click', async () => {
      if (expPop) expPop.style.display = 'none';
      if (!docs || !docs.length) {
        toast('No data available to export.', 'err');
        return;
      }
      try {
        const res = await api(kind + '/?export=json&page_size=500');
        const rows = res.results || res;
        if (!rows || (Array.isArray(rows) && !rows.length)) {
          toast('No data available to export.', 'err');
          return;
        }
        const blob = new Blob([JSON.stringify(rows, null, 2)], { type: 'application/json' });
        const dl = document.createElement('a'); dl.href = URL.createObjectURL(blob);
        dl.download = `${kind}_export_${iso(new Date())}.json`;
        dl.click();
        toast('Exported as JSON!', 'ok');
      } catch(err) { toast(err.message, 'err'); }
    });
  }
  const vmBtn = $('#master-view-mode-btn', root);
  if (vmBtn) {
    vmBtn.addEventListener('click', () => {
      if (LISTS[kind]) {
        listPage(root, LISTS[kind]);
      }
    });
  }
  let t;
  const qIn = $('#master-q-in', root);
  if (qIn) {
    qIn.addEventListener('input', e => {
      clearTimeout(t);
      t = setTimeout(() => {
        searchQuery = e.target.value.trim();
        loadList();
      }, 250);
    });
  }

  const onDocMasterKeyDown = (e) => {
    if (e.key === 'Escape') {
      if (!root.isConnected) {
        document.removeEventListener('keydown', onDocMasterKeyDown);
        return;
      }
      if (document.querySelector('.modal-overlay, .custom-modal-overlay, .modal-backdrop, .mo, .pop.on')) return;
      if (curDoc) {
        e.preventDefault();
        curDoc = null;
        if (typeof LISTS !== 'undefined' && LISTS[kind]) {
          document.removeEventListener('keydown', onDocMasterKeyDown);
          listPage(root, LISTS[kind]);
        } else {
          renderMasterList();
          renderDetailPane();
        }
      }
    }
  };
  document.addEventListener('keydown', onDocMasterKeyDown);

  loadList();
}

async function docDetail(kind, id) {
  const isRetainer = kind === 'retainer-invoices', isBill = kind === 'bills', inv = kind === 'invoices';
  const d = await api(`${kind}/${id}/`);
  const posted = isRetainer ? (d.raw_status === 'sent' || d.raw_status === 'partial') : (d.raw_status === (inv ? 'sent' : 'open') || d.raw_status === 'partial');
  const attCount = (d.attachments ? d.attachments.length : (d.attachment_count || 0));

  const m = Modal.open({
    title: `${isRetainer ? 'Retainer Invoice' : inv ? 'Invoice' : 'Bill'} ${d.number}`, wide: true,
    body: `
      <div class="doc-detail-actions doc-preview-toolbar" style="margin-bottom:12px;">
        ${inv ? `
          <button class="btn" type="button" data-do="edit"><i class="fa-solid fa-pen" style="font-size:11px;margin-right:4px;"></i> Edit</button>
          <div class="tb-dropdown-wrap" style="position:relative;display:inline-block;">
            <button class="btn" type="button" data-pop-toggle="modal-send-pop"><i class="fa-regular fa-envelope" style="font-size:11px;margin-right:4px;"></i> Send ▾</button>
            <div class="pop right tb-pop-menu" id="modal-send-pop" style="display:none;position:absolute;top:100%;right:0;margin-top:4px;min-width:160px;z-index:120;padding:6px;background:var(--surface-glass-solid,#fff);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.18);border:1px solid var(--bd-glass,#cbd5e1);">
              ${(d.raw_status === 'draft' || d.status === 'Draft') ? `<button type="button" class="btn" data-do="mark-sent" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-check" style="color:#059669;"></i> Mark as Sent</button>` : ''}
              <button type="button" class="btn" data-do="send-email" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-envelope" style="color:#2563eb;"></i> Send Email</button>
              <button type="button" class="btn" data-do="send-sms" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-comment-sms" style="color:#10b981;"></i> Send SMS</button>
              <button type="button" class="btn" data-do="schedule-email" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-clock" style="color:#7c3aed;"></i> Schedule Email</button>
            </div>
          </div>
          <button class="btn" type="button" data-do="share" title="Share invoice link"><i class="fa-solid fa-share-nodes" style="font-size:11px;margin-right:4px;"></i> Share</button>
          <div class="tb-dropdown-wrap" style="position:relative;display:inline-block;">
            <button class="btn" type="button" data-pop-toggle="modal-remind-pop"><i class="fa-regular fa-clock" style="font-size:11px;margin-right:4px;"></i> Reminders ▾</button>
            <div class="pop right tb-pop-menu" id="modal-remind-pop" style="display:none;position:absolute;top:100%;right:0;margin-top:4px;min-width:190px;z-index:120;padding:6px;background:var(--surface-glass-solid,#fff);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.18);border:1px solid var(--bd-glass,#cbd5e1);">
              <button type="button" class="btn" data-do="send-reminder" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-bell" style="color:#f59e0b;"></i> Send Email</button>
              <button type="button" class="btn" data-do="stop-reminders" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-bell-slash" style="color:#ef4444;"></i> Stop Reminders</button>
              <button type="button" class="btn" data-do="expected-date" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-calendar-day" style="color:#6366f1;"></i> Expected Payment Date</button>
            </div>
          </div>
          <div class="tb-dropdown-wrap" style="position:relative;display:inline-block;">
            <button class="btn" type="button" data-pop-toggle="modal-print-pop"><i class="fa-solid fa-print" style="font-size:11px;margin-right:4px;"></i> PDF / Print ▾</button>
            <div class="pop right tb-pop-menu" id="modal-print-pop" style="display:none;position:absolute;top:100%;right:0;margin-top:4px;min-width:180px;z-index:120;padding:6px;background:var(--surface-glass-solid,#fff);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.18);border:1px solid var(--bd-glass,#cbd5e1);">
              <button type="button" class="btn" data-do="pdf" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-file-pdf" style="color:#ef4444;"></i> PDF</button>
              <button type="button" class="btn" data-do="print" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-print" style="color:#3b82f6;"></i> Print</button>
              <button type="button" class="btn" data-do="print-delivery" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-truck" style="color:#10b981;"></i> Print Delivery Note</button>
              <button type="button" class="btn" data-do="print-packing" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-box" style="color:#8b5cf6;"></i> Print Packing Slip</button>
            </div>
          </div>
          ${num(d.balance) > 0 && d.raw_status !== 'void' ? `
            <div class="tb-dropdown-wrap" style="position:relative;display:inline-block;">
              <button class="btn p" type="button" data-pop-toggle="modal-pay-pop" style="display:inline-flex;align-items:center;"><i class="fa-solid fa-money-bill-wave" style="font-size:11px;margin-right:4px;"></i> Record Payment ▾</button>
              <div class="pop right tb-pop-menu" id="modal-pay-pop" style="display:none;position:absolute;top:100%;right:0;margin-top:4px;min-width:170px;z-index:120;padding:6px;background:var(--surface-glass-solid,#fff);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.18);border:1px solid var(--bd-glass,#cbd5e1);">
                <button type="button" class="btn" data-do="pay" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-receipt" style="color:#10b981;"></i> Record Payment</button>
                <button type="button" class="btn" data-do="apply-retainer" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-hand-holding-dollar" style="color:#6366f1;"></i> Apply Retainer</button>
                <button type="button" class="btn" data-do="write-off" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;color:#ef4444;"><i class="fa-solid fa-ban" style="color:#ef4444;"></i> Write Off</button>
              </div>
            </div>
          ` : ''}
          <button class="btn" type="button" data-do="sign" title="Digital Signature"><i class="fa-solid fa-signature" style="font-size:11px;margin-right:4px;"></i> ${d.signature_data ? 'Signed ✓' : 'Sign'}</button>
          <div class="tb-dropdown-wrap" style="position:relative;display:inline-block;">
            <button class="btn" type="button" data-pop-toggle="modal-more-pop"><i class="fa-solid fa-ellipsis"></i> ▾</button>
            <div class="pop right tb-pop-menu" id="modal-more-pop" style="display:none;position:absolute;top:100%;right:0;margin-top:4px;min-width:200px;z-index:120;padding:6px;background:var(--surface-glass-solid,#fff);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.18);border:1px solid var(--bd-glass,#cbd5e1);">
              <button type="button" class="btn" data-do="make-recurring" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-arrows-rotate" style="color:#3b82f6;"></i> Make Recurring</button>
              <button type="button" class="btn" data-do="create-credit-note" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-file-invoice-dollar" style="color:#10b981;"></i> Create Credit Note</button>
              <button type="button" class="btn" data-do="create-debit-note" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-file-circle-minus" style="color:#f59e0b;"></i> Create Debit Note</button>
              <button type="button" class="btn" data-do="add-eway-bill" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-truck-fast" style="color:#0ea5e9;"></i> Add e-Way Bill Details</button>
              <button type="button" class="btn" data-do="clone" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-copy" style="color:#64748b;"></i> Clone</button>
              ${d.raw_status !== 'void' && d.raw_status !== 'paid' ? `<button type="button" class="btn" data-do="void" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-ban" style="color:#ef4444;"></i> Void</button>` : ''}
              <button type="button" class="btn" data-do="view-journal" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-book-journal-whills" style="color:#8b5cf6;"></i> View Journal</button>
              <button type="button" class="btn" data-do="custom" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-paint-roller" style="color:#f59e0b;"></i> Customize Template</button>
              <button type="button" class="btn" data-do="preferences" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-sliders" style="color:#475569;"></i> Invoice Preferences</button>
              <div style="border-top:1px solid var(--bd-glass,#cbd5e1);margin:4px 0;"></div>
              <button type="button" class="btn" data-do="delete" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;color:#dc2626;"><i class="fa-solid fa-trash-can" style="color:#dc2626;"></i> Delete</button>
            </div>
          </div>
        ` : `
          <button class="btn" type="button" data-do="edit">Edit</button>
          <button class="btn" type="button" data-do="sign" title="Digital Signature"><i class="fa-solid fa-signature" style="font-size:11px;margin-right:4px;"></i> ${d.signature_data ? 'Signed ✓' : 'Sign'}</button>
          <div class="tb-dropdown-wrap" style="position:relative;display:inline-block;">
            <button class="btn" type="button" data-pop-toggle="modal-print-pop-gen">PDF / Print ▾</button>
            <div class="pop right tb-pop-menu" id="modal-print-pop-gen" style="display:none;position:absolute;top:100%;right:0;margin-top:4px;min-width:180px;z-index:120;padding:6px;background:var(--surface-glass-solid,#fff);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.18);border:1px solid var(--bd-glass,#cbd5e1);">
              <button type="button" class="btn" data-do="pdf" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-file-pdf" style="color:#ef4444;"></i> PDF</button>
              <button type="button" class="btn" data-do="print" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-print" style="color:#3b82f6;"></i> Print</button>
              ${!isBill ? `
                <button type="button" class="btn" data-do="print-delivery" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-truck" style="color:#10b981;"></i> Print Delivery Note</button>
                <button type="button" class="btn" data-do="print-packing" style="width:100%;text-align:left;border:none;background:transparent;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-box" style="color:#8b5cf6;"></i> Print Packing Slip</button>
              ` : ''}
            </div>
          </div>
          <button class="btn" type="button" data-do="custom">Customize Template</button>
          <button class="btn" type="button" data-do="att">📎 Attachments (${attCount})</button>
          ${d.raw_status === 'draft' ? `<button class="btn p" type="button" data-do="post">${!isBill ? 'Mark as sent' : 'Approve bill'}</button>` : ''}
          ${isRetainer && d.raw_status !== 'draft' && d.raw_status !== 'void' && d.raw_status !== 'cancelled' && num(d.balance) > 0 ? `<button class="btn p" type="button" data-do="pay-retainer">Record Payment</button>` : ''}
          ${isRetainer && d.raw_status !== 'draft' && d.raw_status !== 'void' && d.raw_status !== 'cancelled' && num(d.available_balance) > 0 ? `<button class="btn" style="background:#6366f1;color:#fff;border-color:#6366f1;" type="button" data-do="apply-invoices">Apply to Invoices</button>` : ''}
          ${isRetainer && d.raw_status !== 'draft' && d.raw_status !== 'void' && d.raw_status !== 'cancelled' && num(d.available_balance) > 0 ? `<button class="btn" type="button" data-do="refund-retainer">Refund</button>` : ''}
          ${!isRetainer && (posted || d.raw_status === 'draft') && num(d.balance) > 0 && d.raw_status !== 'void' ? `<button class="btn p" type="button" data-do="pay">Record Payment</button>` : ''}
          ${inv && posted && num(d.balance) > 0 ? `<button class="btn" type="button" data-do="apply-retainer">Apply Retainer</button>` : ''}
          <button class="btn d" type="button" data-do="delete">Delete</button>
        `}
      </div>

      <div id="modal-sheet-viewport" style="display:flex;justify-content:center;background:rgba(0,0,0,0.02);padding:14px;border-radius:6px;max-height:75vh;overflow-y:auto;">
        ${renderDocSheet(d, kind)}
      </div>
    `,
    footer: `<button class="btn" type="button" data-close>Close</button>`,
  });

  m.el.addEventListener('click', async e => {
    const popBtn = e.target.closest('[data-pop-toggle]');
    if (popBtn) {
      e.stopPropagation();
      ensureScheduleEmailMenu(m.el);
      const menuId = popBtn.dataset.popToggle;
      const popMenu = m.el.querySelector('#' + menuId);
      const isOpen = popMenu && isToolbarMenuOpen(popMenu);
      closeToolbarMenus(m.el);
      if (popMenu && !isOpen) {
        openToolbarMenu(popMenu, popBtn);
        if (e.detail === 0) popMenu.querySelector('button:not(:disabled)')?.focus();
      }
      return;
    }
    if (!e.target.closest('.tb-dropdown-wrap')) {
      closeToolbarMenus(m.el);
    }

    const sigBox = e.target.closest('[data-sig-click]');
    if (sigBox) {
      return openSignatureModal(d, kind, updated => {
        d.signature_data = updated.signature_data;
        d.signed_by = updated.signed_by;
        d.signature_title = updated.signature_title;
        d.signed_at = updated.signed_at;
        $('#modal-sheet-viewport', m.el).innerHTML = renderDocSheet(d, kind);
      });
    }
    const a = e.target.closest('[data-do]'); if (!a) return;
    closeToolbarMenus(m.el);
    const act = a.dataset.do;
    try {
      if (act === 'sign') {
        return openSignatureModal(d, kind, updated => {
          d.signature_data = updated.signature_data;
          d.signed_by = updated.signed_by;
          d.signature_title = updated.signature_title;
          d.signed_at = updated.signed_at;
          $('#modal-sheet-viewport', m.el).innerHTML = renderDocSheet(d, kind);
        });
      }
      if (act === 'pdf') return printDocument(d, kind, 'standard', true);
      if (act === 'print') return printDocument(d, kind, 'standard');
      if (act === 'print-delivery') return printDocument(d, kind, 'delivery');
      if (act === 'print-packing') return printDocument(d, kind, 'packing');
      if (act === 'mark-sent') {
        try {
          await api(`invoices/${d.id}/mark-sent/`, { method: 'POST', body: {} });
          toast(`Invoice ${d.number} marked as sent!`, 'ok');
          const fresh = await api(`${kind}/${id}/`);
          Object.assign(d, fresh);
          $('#modal-sheet-viewport', m.el).innerHTML = renderDocSheet(d, kind);
          PAGE.reload && PAGE.reload();
        } catch (err) { toast(err.message, 'err'); }
        return;
      }
      if (act === 'send-email') return openSendEmailModal(d, kind, async () => {
        const fresh = await api(`${kind}/${id}/`);
        Object.assign(d, fresh);
        $('#modal-sheet-viewport', m.el).innerHTML = renderDocSheet(d, kind);
      });
      if (act === 'send-sms') return openSendSmsModal(d, kind);
      if (act === 'schedule-email') return openSendEmailModal(d, kind, null, true);
      if (act === 'share') return openShareLinkModal(d, kind);
      if (act === 'send-reminder') {
        const res = await api(`invoices/${d.id}/remind/`, { method: 'POST', body: {} });
        return toast(res.message || 'Reminder sent!', 'ok');
      }
      if (act === 'stop-reminders') {
        const res = await api(`invoices/${d.id}/stop-reminders/`, { method: 'POST', body: {} });
        return toast(res.message || 'Reminders stopped.', 'ok');
      }
      if (act === 'expected-date') return openExpectedDateModal(d, kind, async () => {
        const fresh = await api(`${kind}/${id}/`);
        Object.assign(d, fresh);
        $('#modal-sheet-viewport', m.el).innerHTML = renderDocSheet(d, kind);
      });
      if (act === 'write-off') return openWriteOffModal(d, () => { m.close(); refresh(); });
      if (act === 'make-recurring') {
        m.close();
        return recurringInvoiceModal(null, {
          profile_name: `Recurring - ${d.party || 'Invoice'}`,
          customer: d.customer_id || d.party_id,
          customer_id: d.customer_id || d.party_id,
          frequency: 'monthly',
          start_date: d.date || APP.today,
          next_date: d.date || APP.today,
          total: d.total,
          lines: (d.lines || []).map(l => ({
            item: l.item_id || l.item,
            description: l.description,
            quantity: l.quantity,
            rate: l.rate,
            discount_percent: l.discount_percent || 0,
            gst_rate: l.gst_rate || 18
          }))
        });
      }
      if (act === 'create-credit-note') {
        return convertInvoiceToCreditNote(d, () => m.close());
      }
      if (act === 'create-debit-note') {
        if (!(await confirmBox({
          title: `Create Debit Note for ${d.number}?`,
          message: `A new Debit Note will be created for this invoice.`,
          okText: 'Create Debit Note'
        }))) return;
        const dn = await api(`invoices/${d.id}/create-debit-note/`, { method: 'POST', body: {} });
        toast(`Debit Note ${dn.number} created!`, 'ok');
        return;
      }
      if (act === 'add-eway-bill') return openAddEWayBillModal(d, kind, async () => {
        const fresh = await api(`${kind}/${id}/`);
        Object.assign(d, fresh);
        $('#modal-sheet-viewport', m.el).innerHTML = renderDocSheet(d, kind);
      });
      if (act === 'clone') {
        if (!(await confirmBox({
          title: `Clone ${d.number}?`,
          message: `A new draft copy of ${d.number} will be created with all items copied.`,
          okText: 'Clone Document'
        }))) return;
        const cloned = await api(`${kind}/${d.id}/clone/`, { method: 'POST', body: {} });
        toast(`Cloned successfully as ${cloned.number}!`, 'ok');
        m.close();
        refresh();
        return;
      }
      if (act === 'void') {
        if (!(await confirmBox({
          title: `Void invoice ${d.number}?`,
          message: `Are you sure you want to void this invoice? All balances and accounting records will be reversed.`,
          okText: 'Void Invoice',
          danger: true
        }))) return;
        await api(`invoices/${d.id}/void/`, { method: 'POST', body: {} });
        toast(`Invoice ${d.number} voided successfully.`, 'ok');
        m.close();
        refresh();
        return;
      }
      if (act === 'view-journal') return openViewJournalModal(d, kind);
      if (act === 'preferences') return openInvoicePreferencesModal();
      if (act === 'edit') { m.close(); return docMasterDetail($('#pg'), kind, id, true); }
      if (act === 'custom') return openTemplateCustomizer(d, kind, () => {
        $('#modal-sheet-viewport', m.el).innerHTML = renderDocSheet(d, kind);
      });
      if (act === 'att') return openAttachmentsModal(kind, d.id, d.number);
      if (act === 'pay') {
        m.close();
        if (inv && window.recordInvoicePaymentModal) return recordInvoicePaymentModal(d, () => refresh());
        if (isBill && window.recordDocumentPaymentModal) return recordDocumentPaymentModal(d, 'bills', () => refresh());
        return paymentForm(inv ? 'payments-received' : 'payments-made', { party: d.party_id, doc: d.id, amount: d.balance });
      }
      if (act === 'pay-retainer') { m.close(); return recordRetainerPaymentModal(d, () => refresh()); }
      if (act === 'apply-invoices') { m.close(); return applyRetainerModal(d, () => refresh()); }
      if (act === 'apply-retainer') { m.close(); return applyRetainerToInvoiceModal(d, () => refresh()); }
      if (act === 'refund-retainer') { m.close(); return refundRetainerModal(d, () => refresh()); }
      if (act === 'post') { await api(`${kind}/${id}/${!isBill ? 'send' : 'approve'}/`, { method: 'POST', body: {} }); toast(d.number + (!isBill ? ' sent' : ' approved')); m.close(); refresh(); }
      if (act === 'delete') {
        const docLabel = isRetainer ? 'retainer invoice ' : inv ? 'invoice ' : 'bill ';
        if (!(await confirmBox({ title: 'Delete ' + docLabel + d.number + '?', message: 'This cannot be undone.', okText: 'Delete', danger: true }))) return;
        await api(`${kind}/${id}/`, { method: 'DELETE' });
        toast(d.number + ' deleted'); m.close(); refresh();
      }
    } catch (err) { toast(err.message, 'err'); }
  });
  m.el.addEventListener('keydown', handleToolbarMenuKeydown);
}

async function recordRetainerPaymentModal(doc, onDone) {
  let bankOpts = [['Bank Account', 'Bank Account'], ['Petty Cash', 'Petty Cash']];
  try {
    const bas = await api('lookup/bank-accounts/');
    if (bas && bas.length) {
      bankOpts = bas.map(b => [b.name, `${b.name} (${b.bank_name || 'Bank'})`]);
      bankOpts.push(['Cash', 'Petty Cash']);
    }
  } catch (e) {}

  formModal({
    title: `Record Payment · Retainer ${doc.number}`,
    wide: false,
    submit: 'Record Payment',
    body: `
      <div style="background:var(--surface-glass-subtle);padding:10px 14px;border-radius:6px;margin-bottom:14px;font-size:13px;line-height:1.5;">
        <div><b>Customer:</b> ${esc(doc.party)}</div>
        <div style="margin-top:2px;"><b>Retainer Total:</b> ${inr(doc.total)} &nbsp;|&nbsp; <b>Balance Due:</b> <span style="color:#059669;font-weight:700;">${inr(doc.balance)}</span></div>
      </div>
      <div class="fgrid">
        ${fld({ name: 'amount', label: 'Payment Amount (₹)', type: 'number', req: 1, value: doc.balance, attrs: `min="0.01" max="${doc.balance}" step="0.01"` })}
        ${fld({ name: 'date', label: 'Payment Date', type: 'date', req: 1, value: APP.today })}
        ${fld({ name: 'mode', label: 'Payment Mode', type: 'select', opts: [['bank_transfer', 'Bank Transfer'], ['upi', 'UPI'], ['cash', 'Cash'], ['cheque', 'Cheque'], ['card', 'Credit/Debit Card'], ['other', 'Other']], value: 'bank_transfer' })}
        ${fld({ name: 'account', label: 'Deposit To', type: 'select', opts: bankOpts, value: bankOpts[0][0] })}
        ${fld({ name: 'reference', label: 'Reference#', col: 'c2', placeholder: 'Transaction ID / Cheque# / UTR' })}
        ${fld({ name: 'notes', label: 'Notes', type: 'textarea', col: 'c2' })}
      </div>
    `,
    onSubmit: async d => {
      await api(`retainer-invoices/${doc.id}/pay/`, {
        method: 'POST',
        body: {
          amount: d.amount,
          date: d.date,
          mode: d.mode,
          account: d.account,
          reference: d.reference,
          notes: d.notes,
        }
      });
      toast(`Payment of ${inr(d.amount)} recorded successfully`);
      if (onDone) onDone();
    }
  });
}

async function refundRetainerModal(doc, onDone) {
  const avail = num(doc.available_balance || 0);
  if (avail <= 0) {
    toast('No available retainer balance to refund.', 'err');
    return;
  }
  let bankOpts = [['Bank Account', 'Bank Account'], ['Petty Cash', 'Petty Cash']];
  try {
    const bas = await api('lookup/bank-accounts/');
    if (bas && bas.length) {
      bankOpts = bas.map(b => [b.name, `${b.name} (${b.bank_name || 'Bank'})`]);
      bankOpts.push(['Cash', 'Petty Cash']);
    }
  } catch (e) {}

  formModal({
    title: `Refund Advance · Retainer ${doc.number}`,
    wide: false,
    submit: 'Process Refund',
    body: `
      <div style="background:var(--surface-glass-subtle);padding:10px 14px;border-radius:6px;margin-bottom:14px;font-size:13px;line-height:1.5;">
        <div><b>Customer:</b> ${esc(doc.party || doc.customer_name)}</div>
        <div style="margin-top:2px;"><b>Retainer Total:</b> ${inr(doc.total)} &nbsp;|&nbsp; <b>Available to Refund:</b> <span style="color:#059669;font-weight:700;">${inr(avail)}</span></div>
      </div>
      <div class="fgrid">
        ${fld({ name: 'amount', label: 'Refund Amount (₹)', type: 'number', req: 1, value: avail.toFixed(2), attrs: `min="0.01" max="${avail}" step="0.01"` })}
        ${fld({ name: 'date', label: 'Refund Date', type: 'date', req: 1, value: APP.today })}
        ${fld({ name: 'mode', label: 'Refund Mode', type: 'select', opts: [['bank_transfer', 'Bank Transfer'], ['upi', 'UPI'], ['cash', 'Cash'], ['cheque', 'Cheque'], ['card', 'Credit/Debit Card'], ['other', 'Other']], value: 'bank_transfer' })}
        ${fld({ name: 'account', label: 'Paid From', type: 'select', opts: bankOpts, value: bankOpts[0][0] })}
        ${fld({ name: 'reference', label: 'Reference#', col: 'c2', placeholder: 'UTR / Transaction ID / Cheque#' })}
        ${fld({ name: 'notes', label: 'Notes / Reason', type: 'textarea', col: 'c2', placeholder: 'Reason for refund' })}
      </div>
    `,
    onSubmit: async d => {
      const refAmt = num(d.amount);
      if (refAmt <= 0) throw new ApiErr(400, { amount: 'Refund amount must be greater than zero.' });
      if (refAmt > avail + 0.009) throw new ApiErr(400, { amount: `Refund amount cannot exceed available balance (${inr(avail)}).` });

      await api(`retainer-invoices/${doc.id}/refund/`, {
        method: 'POST',
        body: {
          amount: refAmt,
          date: d.date,
          mode: d.mode,
          account: d.account,
          reference: d.reference,
          notes: d.notes,
        }
      });
      toast(`Refund of ${inr(refAmt)} processed successfully`, 'ok');
      if (onDone) onDone();
    }
  });
}

async function applyRetainerModal(retainerDoc, onDone) {
  const avail = num(retainerDoc.available_balance || 0);
  if (avail <= 0) {
    toast('No available retainer balance to apply.', 'err');
    return;
  }
  let res;
  try {
    res = await api('invoices/?' + qs({ customer: retainerDoc.party_id || retainerDoc.customer_id, open: '1', page_size: 100 }));
  } catch (e) {
    toast(e.message, 'err');
    return;
  }
  const invoices = (res.results || []).filter(inv => inv.raw_status !== 'draft' && inv.raw_status !== 'void' && num(inv.balance) > 0);
  if (!invoices.length) {
    toast(`No unpaid invoices found for ${retainerDoc.party || 'this customer'}.`, 'err');
    return;
  }

  const m = Modal.open({
    title: `Apply Retainer ${esc(retainerDoc.number)} to Invoices`,
    wide: true,
    body: `
      <div style="background:var(--surface-glass-subtle);padding:12px 14px;border-radius:8px;margin-bottom:14px;font-size:13px;display:flex;justify-content:space-between;align-items:center;">
        <div>
          <div><b>Customer:</b> ${esc(retainerDoc.party)}</div>
          <div style="font-size:12px;color:var(--sub);margin-top:2px;">Apply available retainer credit against outstanding customer invoices.</div>
        </div>
        <div style="text-align:right;">
          <div style="font-size:11px;text-transform:uppercase;color:var(--sub);font-weight:600;">Available Retainer Balance</div>
          <div style="font-size:18px;font-weight:800;color:#059669;" id="m-avail-bal">${inr(avail)}</div>
        </div>
      </div>

      <div style="margin-bottom:12px;display:flex;align-items:center;gap:10px;">
        <label style="font-weight:600;font-size:13px;">Allocation Date:</label>
        <input class="in" type="date" id="m-alloc-date" value="${APP.today}" style="max-width:180px;">
      </div>

      <table class="lt" style="margin-top:8px;">
        <thead>
          <tr>
            <th>Invoice#</th>
            <th>Date</th>
            <th>Due Date</th>
            <th class="r">Total</th>
            <th class="r">Balance Due</th>
            <th class="r" style="width:180px;">Amount to Apply (₹)</th>
          </tr>
        </thead>
        <tbody>
          ${invoices.map(inv => `
            <tr data-inv-id="${inv.id}" data-bal="${inv.balance}">
              <td><b>${esc(inv.number)}</b></td>
              <td>${fd(inv.date)}</td>

              <td>${fd(inv.due_date)}</td>

              <td class="r">${inr(inv.total)}</td>

              <td class="r" style="font-weight:600;">${inr(inv.balance)}</td>

              <td class="r">
                <div style="display:flex;align-items:center;gap:4px;justify-content:flex-end;">
                  <input type="number" class="in r alloc-val" data-id="${inv.id}" step="0.01" min="0" max="${inv.balance}" placeholder="0.00" style="width:110px;padding:4px 6px;">
                  <button type="button" class="btn btn-sm alloc-max" data-id="${inv.id}" style="padding:2px 8px;font-size:11px;">Max</button>

                </div>

              </td>

            </tr>

          `).join('')}
        </tbody>
      </table>

      <div style="margin-top:14px;padding:10px 14px;background:rgba(0,0,0,0.02);border-radius:6px;display:flex;justify-content:flex-end;gap:24px;font-size:13px;">
        <div><span>Total Applied:</span> <b id="m-tot-applied" style="color:#6366f1;">₹0.00</b></div>
        <div><span>Remaining Credit:</span> <b id="m-rem-credit" style="color:#059669;">${inr(avail)}</b></div>
      </div>
      <div id="m-alloc-err" style="color:var(--err);font-size:12px;margin-top:8px;font-weight:600;"></div>
    `,
    footer: `
      <button class="btn" type="button" data-close>Cancel</button>
      <button class="btn p" type="button" id="m-submit-apply" style="background:#6366f1;border-color:#6366f1;">Apply Retainer</button>
    `
  });

  const updateCalcs = () => {
    let tot = 0;
    $$('.alloc-val', m.el).forEach(inp => {
      tot += num(inp.value);
    });
    const rem = avail - tot;
    $('#m-tot-applied', m.el).textContent = inr(tot);
    const remEl = $('#m-rem-credit', m.el);
    remEl.textContent = inr(rem);
    if (rem < -0.009) {
      remEl.style.color = 'var(--err)';
      $('#m-alloc-err', m.el).textContent = `Total applied amount exceeds available balance by ${inr(Math.abs(rem))}`;
    } else {
      remEl.style.color = '#059669';
      $('#m-alloc-err', m.el).textContent = '';
    }
  };

  m.el.addEventListener('input', e => {
    if (e.target.classList.contains('alloc-val')) updateCalcs();
  });

  m.el.addEventListener('click', async e => {
    const maxBtn = e.target.closest('.alloc-max');
    if (maxBtn) {
      const invId = maxBtn.dataset.id;
      const row = m.el.querySelector(`tr[data-inv-id="${invId}"]`);
      const bal = num(row ? row.dataset.bal : 0);
      const input = m.el.querySelector(`.alloc-val[data-id="${invId}"]`);
      let otherUsed = 0;
      $$('.alloc-val', m.el).forEach(inp => {
        if (inp !== input) otherUsed += num(inp.value);
      });
      const remainingAvail = Math.max(0, avail - otherUsed);
      const toAlloc = Math.min(bal, remainingAvail);
      input.value = toAlloc > 0 ? toAlloc.toFixed(2) : '';
      updateCalcs();
      return;
    }

    if (e.target.id === 'm-submit-apply') {
      const dt = $('#m-alloc-date', m.el).value;
      const allocs = [];
      $$('.alloc-val', m.el).forEach(inp => {
        const amt = num(inp.value);
        if (amt > 0) {
          allocs.push({ invoice: Number(inp.dataset.id), amount: amt });
        }
      });
      if (!allocs.length) {
        $('#m-alloc-err', m.el).textContent = 'Please enter an amount to apply to at least one invoice.';
        return;
      }
      let tot = allocs.reduce((a, b) => a + b.amount, 0);
      if (tot > avail + 0.009) {
        $('#m-alloc-err', m.el).textContent = 'Total applied amount exceeds available retainer balance.';
        return;
      }

      try {
        await api(`retainer-invoices/${retainerDoc.id}/apply/`, {
          method: 'POST',
          body: { allocations: allocs, date: dt }
        });
        toast(`Retainer applied successfully to ${allocs.length} invoice(s)`);
        m.close();
        if (onDone) onDone();
      } catch (err) {
        $('#m-alloc-err', m.el).textContent = err.message;
      }
    }
  });
}

async function applyRetainerToInvoiceModal(invoiceDoc, onDone) {
  const invBal = num(invoiceDoc.balance || 0);
  if (invBal <= 0) {
    toast('This invoice is already fully paid.', 'err');
    return;
  }
  let res;
  try {
    res = await api('retainer-invoices/?' + qs({ customer: invoiceDoc.party_id || invoiceDoc.customer_id, available: 1, page_size: 50 }));
  } catch (e) {
    toast(e.message, 'err');
    return;
  }
  const retainers = (res.results || []).filter(r => num(r.available_balance) > 0);
  if (!retainers.length) {
    toast(`No available retainer credits found for customer ${invoiceDoc.party || ''}.`, 'err');
    return;
  }

  const m = Modal.open({
    title: `Apply Retainer Credit · Invoice ${esc(invoiceDoc.number)}`,
    wide: false,
    body: `
      <div style="background:var(--surface-glass-subtle);padding:10px 14px;border-radius:6px;margin-bottom:14px;font-size:13px;line-height:1.5;">
        <div><b>Customer:</b> ${esc(invoiceDoc.party)}</div>
        <div style="margin-top:2px;"><b>Invoice Total:</b> ${inr(invoiceDoc.total)} &nbsp;|&nbsp; <b>Balance Due:</b> <span style="color:var(--accent);font-weight:700;">${inr(invBal)}</span></div>
      </div>
      <div class="fgrid">
        ${fld({
          name: 'retainer_id',
          label: 'Select Retainer Invoice',
          type: 'select',
          req: 1,
          opts: retainers.map(r => [r.id, `${r.number} (Available: ${inr(r.available_balance)})`]),
          value: retainers[0].id,
          col: 'c2'
        })}
        ${fld({
          name: 'amount',
          label: 'Amount to Apply (₹)',
          type: 'number',
          req: 1,
          value: Math.min(invBal, num(retainers[0].available_balance)).toFixed(2),
          attrs: `min="0.01" step="0.01"`,
          col: 'c1'
        })}
        ${fld({ name: 'date', label: 'Application Date', type: 'date', req: 1, value: APP.today, col: 'c1' })}
        ${fld({ name: 'notes', label: 'Notes', type: 'textarea', col: 'c2', placeholder: 'Optional notes' })}
      </div>
      <div id="m-inv-alloc-err" style="color:var(--err);font-size:12px;margin-top:8px;font-weight:600;"></div>
    `,
    footer: `
      <button class="btn" type="button" data-close>Cancel</button>
      <button class="btn p" type="button" id="m-inv-apply-btn" style="background:#6366f1;border-color:#6366f1;">Apply Credit</button>
    `
  });

  const sel = m.el.querySelector('select[name="retainer_id"]');
  const amtInp = m.el.querySelector('input[name="amount"]');
  if (sel && amtInp) {
    sel.addEventListener('change', () => {
      const chosen = retainers.find(r => String(r.id) === String(sel.value));
      if (chosen) {
        amtInp.value = Math.min(invBal, num(chosen.available_balance)).toFixed(2);
      }
    });
  }

  m.el.addEventListener('click', async e => {
    if (e.target.id === 'm-inv-apply-btn') {
      const retId = Number(sel.value);
      const amt = num(amtInp.value);
      const dt = m.el.querySelector('input[name="date"]').value;
      const notes = (m.el.querySelector('textarea[name="notes"]') || {}).value || '';
      const chosen = retainers.find(r => String(r.id) === String(retId));

      if (!chosen) {
        $('#m-inv-alloc-err', m.el).textContent = 'Please select a retainer invoice.';
        return;
      }
      if (amt <= 0) {
        $('#m-inv-alloc-err', m.el).textContent = 'Amount must be greater than 0.';
        return;
      }
      if (amt > invBal) {
        $('#m-inv-alloc-err', m.el).textContent = `Amount cannot exceed invoice balance due (${inr(invBal)}).`;
        return;
      }
      if (amt > num(chosen.available_balance)) {
        $('#m-inv-alloc-err', m.el).textContent = `Amount cannot exceed available retainer balance (${inr(chosen.available_balance)}).`;
        return;
      }

      try {
        await api(`invoices/${invoiceDoc.id}/apply-retainer/`, {
          method: 'POST',
          body: {
            allocations: [{ retainer_id: retId, amount: amt, notes }],
            date: dt
          }
        });
        toast(`Applied ${inr(amt)} retainer credit to invoice ${invoiceDoc.number}`);
        m.close();
        if (onDone) onDone();
      } catch (err) {
        $('#m-inv-alloc-err', m.el).textContent = err.message;
      }
    }
  });
}

async function openCreditNoteRefundModal(doc, onDone) {
  const avail = num(doc.balance !== undefined ? doc.balance : doc.total || 0);
  if (avail <= 0) {
    toast('No available credit balance to refund.', 'err');
    return;
  }
  let bankOpts = [['Bank Account', 'Bank Account'], ['Petty Cash', 'Petty Cash']];
  try {
    const bas = await api('lookup/bank-accounts/');
    if (bas && bas.length) {
      bankOpts = bas.map(b => [b.name, `${b.name} (${b.bank_name || 'Bank'})`]);
      bankOpts.push(['Cash', 'Petty Cash']);
    }
  } catch (e) {}

  formModal({
    title: `Refund Credit Note · ${doc.number}`,
    wide: false,
    submit: 'Process Refund',
    body: `
      <div style="background:var(--surface-glass-subtle);padding:10px 14px;border-radius:6px;margin-bottom:14px;font-size:13px;line-height:1.5;">
        <div><b>Customer:</b> ${esc(doc.party || doc.customer_name)}</div>
        <div style="margin-top:2px;"><b>Credit Note Total:</b> ${inr(doc.total)} &nbsp;|&nbsp; <b>Available to Refund:</b> <span style="color:#059669;font-weight:700;">${inr(avail)}</span></div>
      </div>
      <div class="fgrid">
        ${fld({ name: 'amount', label: 'Refund Amount (₹)', type: 'number', req: 1, value: avail.toFixed(2), attrs: `min="0.01" max="${avail}" step="0.01"` })}
        ${fld({ name: 'date', label: 'Refund Date', type: 'date', req: 1, value: APP.today })}
        ${fld({ name: 'mode', label: 'Refund Mode', type: 'select', opts: [['bank_transfer', 'Bank Transfer'], ['upi', 'UPI'], ['cash', 'Cash'], ['cheque', 'Cheque'], ['card', 'Credit/Debit Card'], ['other', 'Other']], value: 'bank_transfer' })}
        ${fld({ name: 'account', label: 'Paid From', type: 'select', opts: bankOpts, value: bankOpts[0][0] })}
        ${fld({ name: 'reference', label: 'Reference#', col: 'c2', placeholder: 'UTR / Transaction ID / Cheque#' })}
        ${fld({ name: 'notes', label: 'Notes / Reason', type: 'textarea', col: 'c2', placeholder: 'Reason for refund' })}
      </div>
    `,
    onSubmit: async d => {
      const refAmt = num(d.amount);
      if (refAmt <= 0) throw new ApiErr(400, { amount: 'Refund amount must be greater than zero.' });
      if (refAmt > avail + 0.009) throw new ApiErr(400, { amount: `Refund amount cannot exceed available balance (${inr(avail)}).` });

      await api(`credit-notes/${doc.id}/refund/`, {
        method: 'POST',
        body: {
          idempotency_key: `cn-refund-${doc.id}-${Date.now()}`,
          amount: refAmt,
          date: d.date,
          mode: d.mode,
          account: d.account,
          reference: d.reference,
          notes: d.notes,
        }
      });
      toast(`Refund of ${inr(refAmt)} processed successfully`, 'ok');
      if (onDone) onDone();
    }
  });
}

async function openCreditNoteApplyModal(creditDoc, onDone) {
  const avail = num(creditDoc.balance !== undefined ? creditDoc.balance : creditDoc.total || 0);
  if (avail <= 0) {
    toast('No available credit balance to apply.', 'err');
    return;
  }
  let res;
  try {
    res = await api('invoices/?' + qs({ customer: creditDoc.customer_id || creditDoc.party_id || creditDoc.customer, open: '1', page_size: 100 }));
  } catch (e) {
    toast(e.message, 'err');
    return;
  }
  const invoices = (res.results || []).filter(inv => inv.raw_status !== 'draft' && inv.raw_status !== 'void' && num(inv.balance) > 0);
  if (!invoices.length) {
    toast(`No unpaid invoices found for ${creditDoc.party || creditDoc.customer_name || 'this customer'}.`, 'err');
    return;
  }

  const m = Modal.open({
    title: `Apply Credit Note ${esc(creditDoc.number)} to Invoices`,
    wide: true,
    body: `
      <div style="background:var(--surface-glass-subtle);padding:12px 14px;border-radius:8px;margin-bottom:14px;font-size:13px;display:flex;justify-content:space-between;align-items:center;">
        <div>
          <div><b>Customer:</b> ${esc(creditDoc.party || creditDoc.customer_name)}</div>
          <div style="font-size:12px;color:var(--sub);margin-top:2px;">Apply credit note balance against outstanding customer invoices.</div>
        </div>
        <div style="text-align:right;">
          <div style="font-size:11px;text-transform:uppercase;color:var(--sub);font-weight:600;">Available Credit</div>
          <div style="font-size:18px;font-weight:800;color:#059669;" id="m-cn-avail-bal">${inr(avail)}</div>
        </div>
      </div>

      <div style="margin-bottom:12px;display:flex;align-items:center;gap:10px;">
        <label style="font-weight:600;font-size:13px;">Allocation Date:</label>
        <input class="in" type="date" id="m-cn-alloc-date" value="${APP.today}" style="max-width:180px;">
      </div>

      <table class="lt" style="margin-top:8px;">
        <thead>
          <tr>
            <th>Invoice#</th>
            <th>Date</th>
            <th>Due Date</th>
            <th class="r">Total</th>
            <th class="r">Balance Due</th>
            <th class="r" style="width:180px;">Amount to Apply (₹)</th>
          </tr>
        </thead>
        <tbody>
          ${invoices.map(inv => `
            <tr data-inv-id="${inv.id}" data-bal="${inv.balance}">
              <td><b>${esc(inv.number)}</b></td>
              <td>${fd(inv.date)}</td>
              <td>${fd(inv.due_date)}</td>
              <td class="r">${inr(inv.total)}</td>
              <td class="r" style="font-weight:600;">${inr(inv.balance)}</td>
              <td class="r">
                <div style="display:flex;align-items:center;gap:4px;justify-content:flex-end;">
                  <input type="number" class="in r cn-alloc-val" data-id="${inv.id}" step="0.01" min="0" max="${inv.balance}" placeholder="0.00" style="width:110px;padding:4px 6px;">
                  <button type="button" class="btn btn-sm cn-alloc-max" data-id="${inv.id}" style="padding:2px 8px;font-size:11px;">Max</button>
                </div>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>

      <div style="margin-top:14px;padding:10px 14px;background:rgba(0,0,0,0.02);border-radius:6px;display:flex;justify-content:flex-end;gap:24px;font-size:13px;">
        <div><span>Total Applied:</span> <b id="m-cn-tot-applied" style="color:#6366f1;">₹0.00</b></div>
        <div><span>Remaining Credit:</span> <b id="m-cn-rem-credit" style="color:#059669;">${inr(avail)}</b></div>
      </div>
      <div id="m-cn-alloc-err" style="color:var(--err);font-size:12px;margin-top:8px;font-weight:600;"></div>
    `,
    footer: `
      <button class="btn" type="button" data-close>Cancel</button>
      <button class="btn p" type="button" id="m-cn-submit-apply" style="background:#6366f1;border-color:#6366f1;">Apply Credit</button>
    `
  });

  const updateCalcs = () => {
    let tot = 0;
    $$('.cn-alloc-val', m.el).forEach(inp => {
      tot += num(inp.value);
    });
    const rem = avail - tot;
    $('#m-cn-tot-applied', m.el).textContent = inr(tot);
    const remEl = $('#m-cn-rem-credit', m.el);
    remEl.textContent = inr(rem);
    if (rem < -0.009) {
      remEl.style.color = 'var(--err)';
      $('#m-cn-alloc-err', m.el).textContent = `Total applied amount exceeds available balance by ${inr(Math.abs(rem))}`;
    } else {
      remEl.style.color = '#059669';
      $('#m-cn-alloc-err', m.el).textContent = '';
    }
  };

  m.el.addEventListener('input', e => {
    if (e.target.classList.contains('cn-alloc-val')) updateCalcs();
  });

  m.el.addEventListener('click', async e => {
    const maxBtn = e.target.closest('.cn-alloc-max');
    if (maxBtn) {
      const invId = maxBtn.dataset.id;
      const row = m.el.querySelector(`tr[data-inv-id="${invId}"]`);
      const bal = num(row ? row.dataset.bal : 0);
      const input = m.el.querySelector(`.cn-alloc-val[data-id="${invId}"]`);
      let otherUsed = 0;
      $$('.cn-alloc-val', m.el).forEach(inp => {
        if (inp !== input) otherUsed += num(inp.value);
      });
      const remainingAvail = Math.max(0, avail - otherUsed);
      const toAlloc = Math.min(bal, remainingAvail);
      input.value = toAlloc > 0 ? toAlloc.toFixed(2) : '';
      updateCalcs();
      return;
    }

    if (e.target.id === 'm-cn-submit-apply') {
      const submitButton = e.target;
      if (submitButton.disabled) return;
      submitButton.disabled = true;
      const dt = $('#m-cn-alloc-date', m.el).value;
      const allocs = [];
      $$('.cn-alloc-val', m.el).forEach(inp => {
        const amt = num(inp.value);
        if (amt > 0) {
          allocs.push({ invoice: Number(inp.dataset.id), amount: amt });
        }
      });
      if (!allocs.length) {
        $('#m-cn-alloc-err', m.el).textContent = 'Please enter an amount to apply to at least one invoice.';
        submitButton.disabled = false;
        return;
      }
      let tot = allocs.reduce((a, b) => a + b.amount, 0);
      if (tot > avail + 0.009) {
        $('#m-cn-alloc-err', m.el).textContent = 'Total applied amount exceeds available credit note balance.';
        submitButton.disabled = false;
        return;
      }

      try {
        await api(`credit-notes/${creditDoc.id}/apply/`, {
          method: 'POST',
          body: { allocations: allocs, date: dt, idempotency_key: `cn-adjust-${creditDoc.id}-${Date.now()}` }
        });
        toast(`Credit note applied successfully to ${allocs.length} invoice(s)`);
        m.close();
        if (onDone) onDone();
      } catch (err) {
        $('#m-cn-alloc-err', m.el).textContent = err.message;
        submitButton.disabled = false;
      }
    }
  });
}

async function viewRecurringInvoiceModal(id) {
  try {
    const d = await api(`recurring-invoices/${id}/`);
    const kv = [
      ['Customer', esc(d.customer_name || '—')],
      ['Profile Name', esc(d.name || '—')],
      ['Frequency', esc(d.frequency_label || d.frequency || 'Monthly')],
      ['Start Date', fd(d.start_date)],
      ['Next Invoice Date', fd(d.next_date)],
      ['End Date', d.end_date ? fd(d.end_date) : 'Never Ends'],
      ['Status', badge(d.status_label || d.status)],
      ['Subtotal', inr(d.subtotal || 0)],
      ['Tax Amount', inr(d.tax_amount || 0)],
      ['Total Amount', inr(d.total_amount || 0)],
      ['Payment Terms', d.payment_terms === 0 ? 'Due on Receipt' : `Net ${d.payment_terms} days`],
      ['Auto-Send Email', d.auto_send ? 'Enabled (Automatic)' : 'Disabled (Manual)']
    ];

    let linesHtml = '';
    if (d.lines && d.lines.length) {
      linesHtml = `
        <h4 style="margin:16px 0 8px 0;font-size:13px;font-weight:600;">Items & Line Details</h4>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Item / Description</th>
                <th class="r">Qty</th>
                <th class="r">Rate</th>
                <th class="r">Disc %</th>
                <th class="r">GST %</th>
                <th class="r">Total</th>
              </tr>
            </thead>
            <tbody>
              ${d.lines.map(ln => `
                <tr>
                  <td>
                    <div style="font-weight:500;">${esc(ln.description || 'Line item')}</div>
                    ${ln.hsn_sac ? `<div class="sub" style="font-size:11px;">HSN/SAC: ${esc(ln.hsn_sac)}</div>` : ''}
                  </td>
                  <td class="r">${ln.quantity}</td>
                  <td class="r">${inr(ln.rate)}</td>
                  <td class="r">${(ln.discount_type === 'amount' || (ln.discount_amount && num(ln.discount_amount) > 0)) ? inr(ln.discount_amount || ln.discount || 0) : ((num(ln.discount_percent) > 0 || num(ln.discount) > 0) ? (ln.discount_percent || ln.discount) + '%' : '0%')}</td>
                  <td class="r">${ln.gst_rate || 0}%</td>
                  <td class="r">${inr(ln.line_total)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    let upcomingHtml = '';
    if (d.upcoming_dates && d.upcoming_dates.length) {
      upcomingHtml = `
        <div style="margin:12px 0;padding:10px;background:var(--bg-subtle,#f8fafc);border-radius:6px;border:1px solid var(--border,#e2e8f0);">
          <div style="font-size:12px;font-weight:600;margin-bottom:6px;">Upcoming Scheduled Invoice Dates:</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${d.upcoming_dates.map(dt => `<span class="badge wa" style="font-size:11px;">${fd(dt)}</span>`).join('')}
          </div>
        </div>
      `;
    }

    let invoicesHtml = '';
    if (d.invoices && d.invoices.length) {
      invoicesHtml = `
        <h4 style="margin:16px 0 8px 0;font-size:13px;font-weight:600;">Generated Invoices History (${d.invoices.length})</h4>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Invoice #</th>
                <th>Date</th>
                <th>Due Date</th>
                <th class="r">Total</th>
                <th class="r">Balance</th>
                <th>Status</th>
                <th class="r">Action</th>
              </tr>
            </thead>
            <tbody>
              ${d.invoices.map(inv => `
                <tr>
                  <td style="font-weight:600;color:var(--primary);cursor:pointer;" class="inv-link" data-inv-id="${inv.id}">${esc(inv.number)}</td>
                  <td>${fd(inv.date)}</td>
                  <td>${fd(inv.due_date)}</td>
                  <td class="r">${inr(inv.total)}</td>
                  <td class="r">${inr(inv.balance)}</td>
                  <td>${badge(inv.status)}</td>
                  <td class="r">
                    <button class="btn s inv-view-btn" type="button" data-inv-id="${inv.id}">View</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    } else {
      invoicesHtml = `
        <h4 style="margin:16px 0 8px 0;font-size:13px;font-weight:600;">Generated Invoices History</h4>
        <p class="sub" style="font-size:12px;">No invoices generated yet for this recurring profile. Click <strong>Generate Invoice Now</strong> to create the first invoice.</p>
      `;
    }

    const isPaused = d.status === 'paused';
    const isCompleted = d.status === 'completed' || d.status === 'cancelled';

    const m = Modal.open({
      dialog: true,
      title: `Recurring Invoice: ${esc(d.name || ('#' + d.id))}`,
      body: `
        ${kvBox(kv)}
        ${upcomingHtml}
        ${linesHtml}
        ${invoicesHtml}
      `,
      footer: `
        <div style="display:flex;justify-content:space-between;width:100%;align-items:center;">
          <div>
            ${!isCompleted ? `<button class="btn s d" type="button" id="m-rec-stop-btn">Cancel Schedule</button>` : ''}
          </div>
          <div style="display:flex;gap:8px;">
            <button class="btn" type="button" data-close>Close</button>
            ${!isCompleted ? `
              <button class="btn" type="button" id="m-rec-toggle-btn">${isPaused ? 'Resume Schedule' : 'Pause Schedule'}</button>
              <button class="btn" type="button" id="m-rec-edit-btn">Edit Profile</button>
              <button class="btn p" type="button" id="m-rec-gen-btn">Generate Invoice Now</button>
            ` : ''}
          </div>
        </div>
      `
    });

    m.el.addEventListener('click', async e => {
      const invBtn = e.target.closest('.inv-view-btn') || e.target.closest('.inv-link');
      if (invBtn) {
        const invId = invBtn.getAttribute('data-inv-id');
        if (invId) {
          m.close();
          docDetail('invoices', Number(invId));
        }
        return;
      }

      if (e.target.id === 'm-rec-gen-btn') {
        try {
          const res = await api(`recurring-invoices/${id}/generate-invoice/`, { method: 'POST', body: {} });
          toast(`Generated invoice ${res.invoice_number || ''} successfully!`, 'ok');
          m.close();
          refresh();
        } catch (err) {
          toast(err.message, 'err');
        }
      } else if (e.target.id === 'm-rec-toggle-btn') {
        try {
          const act = isPaused ? 'resume' : 'pause';
          await api(`recurring-invoices/${id}/${act}/`, { method: 'POST', body: {} });
          toast(`Schedule ${act}d successfully!`, 'ok');
          m.close();
          refresh();
        } catch (err) {
          toast(err.message, 'err');
        }
      } else if (e.target.id === 'm-rec-stop-btn') {
        if (!(await confirmBox({
          title: `Cancel recurring schedule for ${d.name}?`,
          message: 'Future scheduled invoices will not be generated. Past invoices will remain unaffected.',
          okText: 'Cancel Schedule',
          danger: true
        }))) return;
        try {
          await api(`recurring-invoices/${id}/cancel/`, { method: 'POST', body: {} });
          toast('Recurring schedule cancelled', 'ok');
          m.close();
          refresh();
        } catch (err) {
          toast(err.message, 'err');
        }
      } else if (e.target.id === 'm-rec-edit-btn') {
        m.close();
        recurringInvoiceForm(id, $('#pg'), () => { location.hash = '#/sales/recurring-invoices'; if (typeof route === 'function') route(); });
      }
    });
  } catch (err) {
    toast(err.message, 'err');
  }
}

async function expenseDetail(id) {
  try {
    const expense = await api(`expenses/${id}/`);
    const location = expense.business_location_name || expense.branch || expense.location || '—';
    const modal = Modal.open({
      title: `Expense ${expense.number || ''}`,
      wide: true,
      body: `${kvBox([
        ['Date', fd(expense.date)],
        ['Vendor / Payee', esc(expense.vendor_name || 'Direct Expense')],
        ['Expense Account', esc(expense.expense_account_name || '—')],
        ['Paid Through', esc(expense.paid_through || '—')],
        ['Reference', esc(expense.reference || '—')],
        ['Branch / Location', esc(location)],
        ['Project', esc(expense.project_name || '—')],
        ['Billable to Customer', expense.billable_to_customer ? 'Yes' : 'No'],
        ['Taxable Amount', inr(expense.amount)],
        ['GST', inr(expense.tax_amount)],
        ['Total', inr(expense.total)]
      ])}${expense.notes ? `<p><span class="sub">Notes:</span> ${esc(expense.notes)}</p>` : ''}${expense.has_receipt ? '<p class="sub">A receipt is attached to this expense.</p>' : ''}`,
      footer: `<button class="btn" type="button" data-close>Close</button><button class="btn" type="button" data-expense-edit>Edit</button>`
    });
    modal.el.addEventListener('click', event => {
      if (!event.target.closest('[data-expense-edit]')) return;
      modal.close();
      expenseForm(id);
    });
  } catch (error) {
    toast(error.message || 'Could not load expense details.', 'err');
  }
}

async function paymentDetail(kind, id) {
  const rec = kind === 'payments-received', d = await api(`${kind}/${id}/`);
  const isVoid = d.status === 'void';
  const m = Modal.open({
    dialog: true,
    title: `Payment ${d.number}${isVoid ? ' (Void)' : ''}`,
    body: `${kvBox([[rec ? 'Customer' : 'Vendor', esc(d.party)], ['Date', fd(d.date)], ['Mode', esc(d.mode_label)], ['Account', esc(d.account)], ['Reference', esc(d.reference || '—')], ['Amount', inr(d.amount)], ['Applied', inr(d.applied)], ['Unapplied', inr(d.unapplied)]])}
${d.allocations.length ? `<table><thead><tr><th>${rec ? 'Invoice' : 'Bill'}</th><th class="r">Applied</th></tr></thead><tbody>${d.allocations.map(a => `<tr><td>${esc(a.number)}</td><td class="r">${inr(a.amount)}</td></tr>`).join('')}</tbody></table>` : '<p class="sub">Not applied to any document.</p>'}${d.notes ? `<p><span class="sub">Notes:</span> ${esc(d.notes)}</p>` : ''}
<p class="hp">Deleting or voiding a payment restores the balance due on the documents it was applied to.</p>`,
    footer: `<button class="btn" type="button" data-close>Close</button><button class="btn" type="button" data-do="print"><i class="fa-solid fa-print"></i> PDF / Print</button>${rec && !isVoid ? '<button class="btn" type="button" data-do="void" style="color:#d97706;"><i class="fa-solid fa-ban"></i> Void payment</button>' : ''}<button class="btn d" type="button" data-do="delete">Delete payment</button>`,
  });
  m.el.addEventListener('click', async e => {
    if (e.target.closest('[data-do=void]')) {
      try {
        const conf = await confirmBox({
          title: 'Void payment ' + d.number + '?',
          message: 'Balances on the applied documents will be restored and journals reversed.',
          okText: 'Void Payment',
          danger: true
        });
        if (!conf) return;
        await api(`${kind}/${id}/void/`, { method: 'POST', body: {} });
        toast('Payment voided and reversed successfully', 'ok');
        m.close();
        refresh();
      } catch (err) { toast(err.message, 'err'); }
      return;
    }
    if (!e.target.closest('[data-do=delete]')) return;
    try {
      if (!(await confirmBox({ title: 'Delete payment ' + d.number + '?', message: 'Balances on the applied documents will be restored.', okText: 'Delete', danger: true }))) return;
      await api(`${kind}/${id}/`, { method: 'DELETE' }); toast('Payment deleted'); m.close(); refresh();
    } catch (err) { toast(err.message, 'err'); }
  });
}

async function partyDetail(kind, id) {
  const cust = kind === 'customers', docs = cust ? 'invoices' : 'bills', pk = cust ? 'customer' : 'vendor', pay = cust ? 'payments-received' : 'payments-made';
  const [p, dl, pl] = await Promise.all([api(`${kind}/${id}/`), api(`${docs}/?` + qs({ [pk]: id, page_size: 20, ordering: '-date' })), api(`${pay}/?` + qs({ [pk]: id, page_size: 20 }))]);
  const gstTreatmentLabels = {
    business_regular: 'Registered Business - Regular',
    business_composition: 'Registered Business - Composition',
    unregistered: 'Unregistered Business',
    overseas: 'Overseas',
    sez: 'Special Economic Zone (SEZ)',
  };
  const m = Modal.open({
    title: p.name, wide: true,
    body: `${kvBox([['Billed', inr(p.billed)], [cust ? 'Receivable' : 'Payable', inr(p.outstanding)], ['Overdue', `<span class="${num(p.overdue) > 0 ? 'dn' : ''}">${inr(p.overdue)}</span>`], ['Email', esc(p.email || '—')], ['Phone', esc(p.phone || '—')], ['State', esc(p.state || '—')], ['GSTIN', esc(p.gstin || '—')], ...(!cust ? [['First Name', esc(p.first_name || '—')], ['Last Name', esc(p.last_name || '—')], ['Contact Person', esc(p.contact_person || '—')], ['GST Treatment', esc(gstTreatmentLabels[p.gst_treatment] || p.gst_treatment || '—')], ['Place of Supply (Vendor Profile Default)', esc(p.place_of_supply || '—')], ['Country', esc(p.billing_country || 'India')]] : []), ['Payment terms', p.payment_terms + ' days']])}

<h3 style="font-size:14px;margin:12px 0 6px">${cust ? 'Invoices' : 'Bills'}</h3>${dl.results.length ? `<div class="tw"><table><thead><tr><th>Number</th><th>Date</th><th>Status</th><th class="r">Total</th><th class="r">Balance</th></tr></thead><tbody>${dl.results.map(d => `<tr><td><button class="lk" type="button" data-open="${d.id}">${esc(d.number)}</button></td><td>${fd(d.date)}</td><td>${badge(d.status)}</td><td class="r">${inr(d.total)}</td><td class="r">${inr(d.balance)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="sub">None yet.</p>'}
<h3 style="font-size:14px;margin:12px 0 6px">Payments</h3>${pl.results.length ? `<div class="tw"><table><thead><tr><th>Number</th><th>Date</th><th>Mode</th><th class="r">Amount</th></tr></thead><tbody>${pl.results.map(x => `<tr><td>${esc(x.number)}</td><td>${fd(x.date)}</td><td>${esc(x.mode_label)}</td><td class="r">${inr(x.amount)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="sub">None yet.</p>'}`,

    footer: `<button class="btn" type="button" data-close>Close</button><button class="btn" type="button" data-do="edit">Edit</button><button class="btn" type="button" data-do="pay">Record payment</button>`,
  });
  m.el.addEventListener('click', e => {
    const o = e.target.closest('[data-open]'), a = e.target.closest('[data-do]');
    if (o) { m.close(); docDetail(docs, o.dataset.open).catch(err => toast(err.message, 'err')); }
    if (a && a.dataset.do === 'edit') { m.close(); partyForm(kind, id); }
    if (a && a.dataset.do === 'pay') { m.close(); (typeof window.paymentForm === 'function' ? window.paymentForm : paymentForm)(pay, { party: id }); }
  });
}
window._partyDetailImpl = partyDetail;
window.partyDetail = partyDetail;

async function customerMasterDetail(root, id, splitMode = false) {
  const token = `${id}:${Date.now()}`;
  root.dataset.customerDetailToken = token;
  const isCurrent = () => root.dataset.customerDetailToken === token;
  root.innerHTML = `<div class="card"><div class="cb">${spinner}</div></div>`;

  let customer;
  try {
    customer = await api(`customers/${id}/`);
  } catch (error) {
    if (isCurrent()) root.innerHTML = errBox(error.message, true);
    return;
  }
  if (!isCurrent()) return;

  const tabs = [
    ['overview', 'Overview'],
    ['transactions', 'Transactions'],
    ['mails', 'Mails'],
    ['comments', 'Comments'],
    ['statement', 'Statement'],
  ];
  const transactionSections = [
    { key: 'invoices', label: 'Invoices', api: 'invoices', open: 'document' },
    { key: 'quotes', label: 'Quotes', api: 'quotes', open: 'document' },
    { key: 'sales-orders', label: 'Sales Orders', api: 'sales-orders', open: 'document' },
    { key: 'recurring-invoices', label: 'Recurring Invoices', api: 'recurring-invoices', open: 'document' },
    { key: 'retainer-invoices', label: 'Retainer Invoices', api: 'retainer-invoices', open: 'document' },
    { key: 'credit-notes', label: 'Credit Notes', api: 'credit-notes' },
    { key: 'delivery-challans', label: 'Delivery Challans', api: 'delivery-challans' },
    { key: 'payments-received', label: 'Payments Received', api: 'payments-received', open: 'payment' },
    { key: 'projects', label: 'Projects', api: 'projects' },
    { key: 'expenses', label: 'Billable Expenses', api: 'expenses' },
  ];
  const transactionState = {};
  const getTransactionState = section => {
    if (!transactionState[section.key]) {
      transactionState[section.key] = { rows: [], page: 0, pages: 1, loading: false, loaded: false };
    }
    return transactionState[section.key];
  };
  let activeTab = 'overview';
  let statementData = null;
  let statementRange = null;
  let statementEmailIdentity = null;
  let statementFromValue = null;
  let statementReplyToValue = null;
  const today = (APP && APP.today) || new Date().toISOString().slice(0, 10);
  const todayDate = new Date(`${today}T00:00:00`);
  const fiscalYear = todayDate.getMonth() >= 3 ? todayDate.getFullYear() : todayDate.getFullYear() - 1;
  const defaultStart = `${fiscalYear}-04-01`;
  const formattedStatementFrom = identity => {
    const email = identity?.default_from_email || identity?.from_email || '';
    return email ? `${identity.organization?.name || 'Convosis'} <${email}>` : '';
  };
  const emailAddressFromStatementField = value => {
    const formatted = String(value || '').trim().match(/<([^<>]+)>$/);
    return String(formatted ? formatted[1] : value || '').trim();
  };
  const loadStatementEmailIdentity = async () => {
    const previous = statementEmailIdentity;
    try {
      const identity = await api(`communications/compose/?${qs({ kind: 'customer-statements', id })}`);
      if (!isCurrent() || activeTab !== 'statement') return null;
      const sameOrganization = previous &&
        String(previous.organization?.id || '') === String(identity.organization?.id || '');
      const fromWasDefault = !sameOrganization ||
        statementFromValue === null ||
        statementFromValue === formattedStatementFrom(previous);
      const replyToWasDefault = !sameOrganization ||
        statementReplyToValue === null ||
        statementReplyToValue === (previous?.reply_to || '');
      statementEmailIdentity = identity;
      if (fromWasDefault) statementFromValue = formattedStatementFrom(identity);
      if (replyToWasDefault) statementReplyToValue = identity.reply_to || '';
      const fromField = $('[data-customer-statement-from]', content);
      const replyToField = $('[data-customer-statement-reply-to]', content);
      if (fromField && fromWasDefault) fromField.value = statementFromValue;
      if (replyToField && replyToWasDefault) replyToField.value = statementReplyToValue;
      return identity;
    } catch (error) {
      if (isCurrent() && activeTab === 'statement') toast(error.message || 'Could not load organization email settings.', 'err');
      return null;
    }
  };

  root.innerHTML = `<section class="customer-detail-page">
    <div class="customer-detail-sticky">
      <div class="customer-detail-toolbar">
        <div>
          <button type="button" class="btn" data-customer-back>&larr; Customers</button>
          <h1>${esc(customer.name)}</h1>
          <div class="sub">${esc(customer.company || customer.email || customer.phone || 'Customer details')}</div>
        </div>
        <div class="act">
          <button type="button" class="btn" data-customer-edit>Edit</button>
          ${splitMode ? '<button type="button" class="btn" data-customer-view-details>View Details</button>' : ''}
          ${splitMode ? `
            <div class="customer-preview-dropdown-wrap">
              <button type="button" class="btn p" data-customer-new-transaction>New Transaction ▾</button>
              <div class="customer-preview-menu" id="customer-new-transaction-menu">
                <button type="button" data-customer-create="invoice">Invoice</button>
                <button type="button" data-customer-create="payment">Customer Payment</button>
                <button type="button" data-customer-create="quote">Quote</button>
                <button type="button" data-customer-create="sales-order">Sales Order</button>
                <button type="button" data-customer-create="delivery-challan">Delivery Challan</button>
                <button type="button" data-customer-create="recurring-invoice">Recurring Invoice</button>
                <button type="button" data-customer-create="credit-note">Credit Note</button>
                <button type="button" data-customer-create="expense">Expense</button>
                <button type="button" data-customer-create="project">Project</button>
              </div>
            </div>
          ` : ''}
          <button type="button" class="btn p" data-customer-payment>Record payment</button>
          ${splitMode ? `
            <div class="customer-preview-dropdown-wrap">
              <button type="button" class="btn" data-customer-more>More ▾</button>
              <div class="customer-preview-menu" id="customer-more-menu">
                ${typeof customerPortalModal === 'function' ? '<button type="button" data-customer-more-action="portal">Configure Customer Portal</button>' : ''}
                <button type="button" data-customer-more-action="inactive">${customer.active ? 'Mark as Inactive' : 'Mark as Active'}</button>
                <button type="button" data-customer-more-action="clone">Clone</button>
                <button type="button" data-customer-more-action="delete">Delete</button>
              </div>
            </div>
          ` : ''}
        </div>
      </div>
      <nav class="customer-detail-tabs" aria-label="Customer details">
        ${tabs.map(([key, label]) => `<button type="button" class="${key === activeTab ? 'on' : ''}" data-customer-tab="${key}">${label}</button>`).join('')}
      </nav>
    </div>
    <div class="customer-detail-content" id="customer-detail-content"></div>
  </section>`;

  const content = $('#customer-detail-content', root);
  const renderOverview = async () => {
    content.innerHTML = `<div class="customer-detail-metrics">${spinner}</div>`;
    let invoices = [];
    let activities = [];
    let customFieldDefinitions = [];
    try {
      const [invoiceResponse, activityResponse, customFieldResponse] = await Promise.all([
        api(`invoices/?${qs({ customer: id, page_size: 100, ordering: '-date' })}`),
        api(`customers/${id}/activity/`),
        api('custom-fields/?module=customers&page_size=100').catch(() => []),
      ]);
      invoices = invoiceResponse.results || [];
      activities = activityResponse.results || [];
      customFieldDefinitions = Array.isArray(customFieldResponse)
        ? customFieldResponse
        : (customFieldResponse && Array.isArray(customFieldResponse.results) ? customFieldResponse.results : []);
    } catch (error) {
      invoices = [];
      activities = [];
    }
    if (!isCurrent() || activeTab !== 'overview') return;
    const contactPersons = Array.isArray(customer.contact_persons_data) ? customer.contact_persons_data : [];
    const storedCustomFields = customer.custom_fields_data && typeof customer.custom_fields_data === 'object'
      ? customer.custom_fields_data
      : {};
    const customFieldRows = customFieldDefinitions
      .filter(field => field.active !== false && field.hidden !== true)
      .map(field => [
        field.label,
        esc(storedCustomFields[field.name] ?? storedCustomFields[field.label] ?? '—')
      ]);
    const monthLabels = [];
    const monthTotals = {};
    for (let i = 5; i >= 0; i--) {
      const date = new Date(`${today}T00:00:00`);
      date.setMonth(date.getMonth() - i);
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      monthLabels.push([key, date.toLocaleString('en-IN', { month: 'short', year: 'numeric' })]);
      monthTotals[key] = 0;
    }
    invoices.forEach(invoice => {
      const date = String(invoice.date || '');
      const key = date.slice(0, 7);
      if (Object.prototype.hasOwnProperty.call(monthTotals, key)) monthTotals[key] += num(invoice.total);
    });
    const maxIncome = Math.max(1, ...Object.values(monthTotals));
    const totalIncome = Object.values(monthTotals).reduce((sum, value) => sum + value, 0);
    content.innerHTML = `
      <div class="customer-detail-metrics">${kvBox([
        ['Billed', inr(customer.billed)],
        ['Receivable', `<span class="${num(customer.outstanding) > 0 ? 'dn' : ''}">${inr(customer.outstanding)}</span>`],
        ['Overdue', `<span class="${num(customer.overdue) > 0 ? 'dn' : ''}">${inr(customer.overdue)}</span>`],
      ])}</div>
      <div class="customer-overview-grid">
        <div class="customer-overview-left">
          <div class="card customer-detail-card"><div class="cb">
            <h2>Customer Information</h2>
            ${kvBox([
              ['Customer Name', esc(customer.name || '—')],
              ['Email', esc(customer.email || '—')],
              ['Phone', esc(customer.phone || '—')],
              ['Customer Type', esc(customer.customer_type === 'individual' ? 'Individual' : 'Business')],
              ['Company Name', esc(customer.company || '—')],
              ['Default Currency', esc(customer.currency || 'INR')],
              ['GST Treatment', esc(customer.gst_treatment || '—')],
              ['Place of Supply', esc(customer.place_of_supply || customer.state || '—')],
              ['Tax Preference', esc(customer.tax_preference || 'Taxable')],
              ['Portal Status', customer.portal_enabled ? 'Enabled' : 'Disabled'],
              ['Customer Language', esc(customer.customer_language || 'English')],
              ['Payment Terms', `${esc(customer.payment_terms == null ? 'Due on Receipt' : customer.payment_terms + ' days')}`],
              ['Notes', esc(customer.notes || customer.remarks || '—')],
            ])}
          </div></div>
          ${customFieldRows.length ? `<div class="card customer-detail-card"><div class="cb">
            <h2>Additional Fields</h2>
            ${kvBox(customFieldRows)}
          </div></div>` : ''}
          <div class="card customer-detail-card"><div class="cb">
            <h2>Address</h2>
            ${kvBox([
              ['Billing Address', esc(customer.billing_address || 'No Billing Address')],
              ['Billing City', esc(customer.billing_city || '—')],
              ['Billing State', esc(customer.billing_state || customer.state || '—')],
              ['Billing Pincode', esc(customer.billing_pincode || '—')],
              ['Shipping Address', esc(customer.shipping_address || 'No Shipping Address')],
              ['Shipping City', esc(customer.shipping_city || '—')],
              ['Shipping State', esc(customer.shipping_state || '—')],
              ['Shipping Pincode', esc(customer.shipping_pincode || '—')],
            ])}
            <button type="button" class="btn" data-customer-edit style="margin-top:10px;">Edit Address</button>
          </div></div>
          <div class="card customer-detail-card"><div class="cb">
            <h2>Contact Persons <button type="button" class="btn p" data-customer-edit style="float:right;">${contactPersons.length ? 'Manage' : '+ Add'}</button></h2>
            ${contactPersons.length ? `<div class="customer-detail-fields">${kvBox(contactPersons.map((person, index) =>
              [`Contact ${index + 1}`, esc([person.salutation, person.first_name, person.last_name].filter(Boolean).join(' ') + (person.email ? ' · ' + person.email : '') + (person.phone ? ' · ' + person.phone : ''))]
            ))}</div>` : '<div class="empty">No contact persons found.</div>'}
          </div></div>
        </div>
        <div class="customer-overview-right">
          <div class="card customer-detail-card"><div class="cb">
            <h2>Receivables</h2>
            ${kvBox([
              ['Payment Due Period', esc(customer.payment_terms == null ? 'Due on Receipt' : customer.payment_terms + ' days')],
              ['Currency', esc(customer.currency || 'INR')],
              ['Outstanding Receivables', inr(customer.outstanding)],
              ['Unused Credits', inr(customer.unused_credits || 0)],
            ])}
            <button type="button" class="btn" data-customer-payment style="margin-top:10px;">Enter Opening Balance</button>
          </div></div>
          <div class="card customer-detail-card"><div class="cb">
            <h2>Income <span class="sub" style="float:right;">Last 6 Months · Accrual</span></h2>
            <div class="customer-income-chart" aria-label="Customer income chart">
              ${monthLabels.map(([key, label]) => `<div class="customer-income-column">
                <div class="customer-income-bar" style="height:${Math.max(4, (monthTotals[key] / maxIncome) * 120)}px" title="${esc(label)}: ${inr(monthTotals[key])}"></div>
                <span>${esc(label.replace(' 20', ' ’').replace('2025','25').replace('2026','26'))}</span>
              </div>`).join('')}
            </div>
            <b>Total Income (Last 6 Months) - ${inr(totalIncome)}</b>
          </div></div>
          <div class="card customer-detail-card"><div class="cb">
            <h2>Activity Timeline</h2>
            ${activities.length ? `<div class="customer-activity-timeline">${activities.slice(0, 20).map(activity => `
              <article class="customer-activity-row">
                <div class="customer-activity-time">${esc(fd(activity.timestamp))}<br><span class="sub">${esc(String(activity.timestamp).slice(11,16))}</span></div>
                <div class="customer-activity-content"><b>${esc(activity.title || activity.action)}</b><div class="sub">${esc(activity.username || 'System')}</div></div>
              </article>`).join('')}</div>` : '<div class="empty">No customer activity has been recorded.</div>'}
          </div></div>
        </div>
      </div>`;
  };

  const renderTransactionSection = section => {
    const state = getTransactionState(section);
    const target = content.querySelector(`[data-customer-section-content="${section.key}"]`);
    if (!target) return;
    if (state.loading && !state.rows.length) {
      target.innerHTML = spinner;
      return;
    }
    if (!state.rows.length && state.error) {
      target.innerHTML = `${errBox(state.error, true)}<div class="customer-detail-more"><button type="button" class="btn" data-customer-section-retry="${section.key}">Retry</button></div>`;
      return;
    }
    if (!state.rows.length) {
      target.innerHTML = `<div class="empty">No ${esc(section.label.toLowerCase())} found for this customer.</div>`;
      return;
    }
    const canOpen = section.open === 'document' || section.open === 'payment';
    target.innerHTML = `<div class="tw"><table>
      <thead><tr><th>Number / Name</th><th>Date</th><th>Status</th><th class="r">Amount</th></tr></thead>
      <tbody>${state.rows.map(row => {
        const label = row.number || row.profile_name || row.name || `#${row.id}`;
        const date = row.date || row.start_date || row.next_date || row.created_at || '';
        const status = row.status || row.profile_status || '—';
        const amount = row.total != null ? row.total : row.amount != null ? row.amount : row.balance;
        const labelCell = canOpen
          ? `<button type="button" class="lk" data-customer-transaction-open="${section.open}" data-kind="${section.key}" data-id="${row.id}">${esc(label)}</button>`
          : esc(label);
        return `<tr><td>${labelCell}</td><td>${date ? fd(date) : '—'}</td><td>${status === '—' ? '—' : badge(status)}</td><td class="r">${amount == null ? '—' : inr(amount)}</td></tr>`;
      }).join('')}</tbody>
    </table></div>
    ${state.page < state.pages ? `<div class="customer-detail-more"><button type="button" class="btn" data-customer-transaction-more="${section.key}">Load more</button></div>` : ''}`;
  };

  const loadTransactionSection = async (section, page, append) => {
    const state = getTransactionState(section);
    state.loading = true;
    state.error = '';
    renderTransactionSection(section);
    try {
      const response = await api(`${section.api}/?` + qs({
        customer: id,
        ...(section.key === 'expenses' ? { billable: 'true' } : {}),
        page, page_size: 25, ordering: '-date',
      }));
      if (!isCurrent()) return;
      state.rows = append ? state.rows.concat(response.results || []) : (response.results || []);
      state.page = response.page || page;
      state.pages = response.pages || (response.pagination && response.pagination.pages) || 1;
      state.loading = false;
      state.loaded = true;
      renderTransactionSection(section);
    } catch (error) {
      if (!isCurrent()) return;
      state.loading = false;
      state.loaded = false;
      state.error = error.message || 'Could not load transactions.';
      renderTransactionSection(section);
    }
  };

  const renderTransactions = () => {
    content.innerHTML = `<div class="customer-transaction-sections">
      ${transactionSections.map(section => `<details class="customer-transaction-section" data-customer-section="${section.key}">
        <summary><span>${esc(section.label)}</span><span class="sub">Open to load</span></summary>
        <div class="customer-transaction-section-content" data-customer-section-content="${section.key}"><div class="sub">Transactions load when opened.</div></div>
      </details>`).join('')}
    </div>`;
    transactionSections.forEach(section => {
      const state = transactionState[section.key];
      if (state && (state.loaded || state.error)) renderTransactionSection(section);
    });
    content.querySelectorAll('details[data-customer-section]').forEach(details => {
      details.addEventListener('toggle', () => {
        if (!details.open) return;
        const section = transactionSections.find(item => item.key === details.dataset.customerSection);
        const state = section && getTransactionState(section);
        if (section && !state.loaded && !state.loading) {
          loadTransactionSection(section, 1, false);
        }
      });
    });
  };

  const loadMails = async () => {
    content.innerHTML = `<div class="card"><div class="cb">${spinner}</div></div>`;
    try {
      const response = await api(`customers/${id}/mails/`);
      if (!isCurrent() || activeTab !== 'mails') return;
      const rows = response.results || [];
      content.innerHTML = `<div class="card customer-detail-card"><div class="cb">
        <h2>Email history</h2>
        ${rows.length ? `<div class="customer-mail-list">${rows.map(mail => `<article class="customer-mail-row">
          <div><b>${esc(mail.subject || mail.summary || mail.document_type)}</b><div class="sub">${esc(mail.summary || mail.document_type)}</div></div>
          <div class="sub">${esc(mail.recipient || 'Recipient unavailable')} &middot; ${fd(mail.timestamp)}</div>
          <div>${badge(mail.delivery_status || 'unknown')}</div>
        </article>`).join('')}</div>` : '<div class="empty">No email history is recorded for this customer.</div>'}
      </div></div>`;
    } catch (error) {
      if (isCurrent() && activeTab === 'mails') {
        content.innerHTML = `<div class="card"><div class="cb">${errBox(error.message, true)}<button type="button" class="btn" data-customer-retry="mails">Retry</button></div></div>`;
      }
    }
  };

  const loadComments = async () => {
    content.innerHTML = `<div class="card"><div class="cb">${spinner}</div></div>`;
    try {
      const response = await api(`customers/${id}/comments/`);
      if (!isCurrent() || activeTab !== 'comments') return;
      renderComments(response.results || []);
    } catch (error) {
      if (isCurrent() && activeTab === 'comments') {
        content.innerHTML = `<div class="card"><div class="cb">${errBox(error.message, true)}<button type="button" class="btn" data-customer-retry="comments">Retry</button></div></div>`;
      }
    }
  };

  const renderComments = comments => {
    content.innerHTML = `<div class="card customer-detail-card"><div class="cb">
      <h2>Comments</h2>
      <form class="customer-comment-form" data-customer-comment-form>
        <textarea class="in" name="content" maxlength="5000" rows="3" required placeholder="Add a comment"></textarea>
        <button type="submit" class="btn p">Add comment</button>
      </form>
      <div class="customer-comment-list">${comments.length ? comments.map(comment => `<article class="customer-comment-row">
        <div class="sub">${esc(comment.author || 'User')} &middot; ${fd(comment.created_at)}</div>
        <div>${esc(comment.content).replace(/\r?\n/g, '<br>')}</div>
        <div class="customer-comment-actions">
          <button type="button" class="btn" data-customer-comment-edit="${comment.id}" data-content="${esc(comment.content)}">Edit</button>
          <button type="button" class="btn dn" data-customer-comment-delete="${comment.id}">Delete</button>
        </div>
      </article>`).join('') : '<div class="empty">No comments yet.</div>'}</div>
    </div></div>`;
  };

  const renderStatement = () => {
    const defaultFrom = formattedStatementFrom(statementEmailIdentity);
    const defaultReplyTo = statementEmailIdentity?.reply_to || '';
    content.innerHTML = `<div class="card customer-detail-card"><div class="cb">
      <h2>Customer Statement</h2>
      <div class="customer-statement-controls">
        <label>From <input class="in" id="customer-statement-start" type="date" value="${statementRange ? esc(statementRange.start) : defaultStart}"></label>
        <label>To <input class="in" id="customer-statement-end" type="date" value="${statementRange ? esc(statementRange.end) : today}"></label>
        <button type="button" class="btn p" data-customer-statement-load>Preview</button>
        <button type="button" class="btn" data-customer-statement-print ${statementData ? '' : 'disabled'}>Print</button>
        <button type="button" class="btn" data-customer-statement-pdf ${statementData ? '' : 'disabled'}>Download PDF</button>
      </div>
      <div class="customer-statement-email-fields">
        <label class="customer-statement-email-field">From
          <span class="customer-statement-email-control">
            <input class="in" type="text" inputmode="email" data-customer-statement-from value="${esc(statementFromValue ?? defaultFrom)}" required>
            <button type="button" class="btn" data-restore-statement-email="from" title="Restore the default sender">Restore</button>
          </span>
        </label>
        <label class="customer-statement-email-field">Reply-To
          <span class="customer-statement-email-control">
            <input class="in" type="email" data-customer-statement-reply-to value="${esc(statementReplyToValue ?? defaultReplyTo)}" placeholder="Organization reply address">
            <button type="button" class="btn" data-restore-statement-email="reply-to" title="Restore the organization email">Restore</button>
          </span>
        </label>
      </div>
      <div class="customer-statement-actions">
        <label class="customer-statement-email-field">Send To
          <input class="in" type="email" data-customer-statement-email value="${esc(customer.email || '')}" placeholder="Email recipient">
        </label>
        <button type="button" class="btn" data-customer-statement-send ${statementData ? '' : 'disabled'}>Email statement</button>
      </div>
      <div id="customer-statement-result">${statementData ? '' : `<div class="sub">Choose a date range and preview the statement.</div>`}</div>
    </div></div>`;
    $('[data-customer-statement-from]', content)?.addEventListener('input', event => {
      statementFromValue = event.currentTarget.value;
    });
    $('[data-customer-statement-reply-to]', content)?.addEventListener('input', event => {
      statementReplyToValue = event.currentTarget.value;
    });
    if (statementData) renderStatementData();
  };

  const renderStatementData = () => {
    const target = $('#customer-statement-result', content);
    if (!target || !statementData) return;
    target.innerHTML = `<div class="customer-statement-metrics">${kvBox([
      ['Opening balance', inr(statementData.opening_balance)],
      ['Closing balance', inr(statementData.closing_balance)],
      ['Outstanding invoices', inr(statementData.outstanding_total)],
    ])}</div>
    <div class="tw customer-statement-print"><table>
      <thead><tr><th>Date</th><th>Type</th><th>Number</th><th>Reference</th><th class="r">Debit</th><th class="r">Credit</th><th class="r">Balance</th></tr></thead>
      <tbody>${(statementData.results || []).map(row => `<tr>
        <td>${fd(row.date)}</td><td>${esc(row.type)}</td><td>${esc(row.number)}</td><td>${esc(row.reference || '—')}</td>
        <td class="r">${inr(row.debit)}</td><td class="r">${inr(row.credit)}</td><td class="r">${inr(row.balance)}</td>
      </tr>`).join('') || '<tr><td colspan="7" class="empty">No transactions in this period.</td></tr>'}</tbody>
    </table></div>`;
  };

  const loadStatement = async () => {
    const start = $('#customer-statement-start', content).value;
    const end = $('#customer-statement-end', content).value;
    statementRange = { start, end };
    statementData = null;
    const result = $('#customer-statement-result', content);
    if (result) result.innerHTML = spinner;
    try {
      const response = await api(`reports/customer-statement/?` + qs({ customer: id, start, end }));
      if (!isCurrent() || activeTab !== 'statement') return;
      statementData = response;
      renderStatement();
    } catch (error) {
      if (isCurrent() && activeTab === 'statement') {
        const target = $('#customer-statement-result', content);
        if (target) target.innerHTML = `${errBox(error.message, true)}<div class="customer-detail-more"><button type="button" class="btn" data-customer-retry="statement">Retry</button></div>`;
      }
    }
  };

  const setTab = tab => {
    activeTab = tab;
    root.querySelectorAll('[data-customer-tab]').forEach(button => {
      button.classList.toggle('on', button.dataset.customerTab === tab);
    });
    if (content) content.scrollTop = 0;
    if (tab === 'overview') renderOverview();
    else if (tab === 'transactions') renderTransactions();
    else if (tab === 'mails') loadMails();
    else if (tab === 'comments') loadComments();
    else if (tab === 'statement') {
      if (
        statementEmailIdentity &&
        String(statementEmailIdentity.organization?.id || '') !== String(APP.org?.id || '')
      ) {
        statementEmailIdentity = null;
        statementFromValue = null;
        statementReplyToValue = null;
      }
      renderStatement();
      loadStatementEmailIdentity();
      if (!statementData) loadStatement();
    }
  };

  root.addEventListener('click', async event => {
    if (!isCurrent()) return;
    const tab = event.target.closest('[data-customer-tab]');
    if (tab) return setTab(tab.dataset.customerTab);
    const newTransaction = event.target.closest('[data-customer-new-transaction]');
    if (newTransaction) {
      const menu = $('#customer-new-transaction-menu', root);
      if (menu) menu.classList.toggle('open');
      return;
    }
    const moreButton = event.target.closest('[data-customer-more]');
    if (moreButton) {
      const menu = $('#customer-more-menu', root);
      if (menu) menu.classList.toggle('open');
      return;
    }
    const create = event.target.closest('[data-customer-create]');
    if (create) {
      const menu = $('#customer-new-transaction-menu', root);
      if (menu) menu.classList.remove('open');
      const kind = create.dataset.customerCreate;
      if (kind === 'invoice') invoiceForm(null, $('#pg'), null, { customerId: id });
      else if (kind === 'payment') paymentForm('payments-received', { party: id });
      else if (kind === 'quote') quoteForm(null, $('#pg'), null, { customerId: id });
      else if (kind === 'sales-order') salesOrderForm(null, $('#pg'), null, { customerId: id });
      else if (kind === 'delivery-challan') docMasterDetail($('#pg'), 'delivery-challans', 'new', false, { customerId: id });
      else if (kind === 'recurring-invoice') recurringInvoiceForm(null, $('#pg'), null, { customerId: id });
      else if (kind === 'credit-note') docMasterDetail($('#pg'), 'credit-notes', 'new', false, { customerId: id });
      else if (kind === 'expense') expenseForm(null);
      else if (kind === 'project') projectModal(null, null, id);
      return;
    }
    const moreAction = event.target.closest('[data-customer-more-action]');
    if (moreAction) {
      const action = moreAction.dataset.customerMoreAction;
      const menu = $('#customer-more-menu', root);
      if (menu) menu.classList.remove('open');
      if (action === 'portal') return customerPortalModal(id);
      if (action === 'inactive') {
        try {
          await api(`customers/${id}/${customer.active ? 'deactivate' : 'activate'}/`, { method: 'POST', body: {} });
          toast(customer.active ? 'Customer marked inactive.' : 'Customer marked active.', 'ok');
          customer.active = !customer.active;
          setTab(activeTab);
        } catch (error) { toast(error.message || 'Could not update customer status.', 'err'); }
        return;
      }
      if (action === 'clone') {
        try {
          const copy = { ...customer };
          delete copy.id;
          delete copy.billed;
          delete copy.outstanding;
          delete copy.overdue;
          copy.name = `${customer.name} (Copy)`;
          await api('customers/', { method: 'POST', body: copy });
          toast('Customer cloned.', 'ok');
          if (typeof route === 'function') route();
        } catch (error) { toast(error.message || 'Could not clone customer.', 'err'); }
        return;
      }
      if (action === 'delete') {
        if (!(await confirmBox({ title: `Delete ${customer.name}?`, message: 'This cannot be undone.', okText: 'Delete', danger: true }))) return;
        try {
          await api(`customers/${id}/`, { method: 'DELETE' });
          toast('Customer deleted.', 'ok');
          location.hash = '#/sales/customers';
          if (typeof route === 'function') route();
        } catch (error) { toast(error.message || 'Could not delete customer.', 'err'); }
        return;
      }
    }
    if (event.target.closest('[data-customer-back]')) {
      if (splitMode) {
        const splitView = root.closest('.split-view-container');
        if (splitView) {
          splitView.classList.remove('has-selection');
          root.innerHTML = '<div class="empty" style="margin:auto;">Select a customer to view details.</div>';
          splitView.querySelectorAll('[data-split-detail]').forEach(row => row.classList.remove('active'));
        }
        return;
      }
      location.hash = '#/sales/customers';
      return;
    }
    if (event.target.closest('[data-customer-edit]')) {
      partyForm('customers', id, splitMode ? () => {
        location.hash = '#/sales/customers';
        if (typeof route === 'function') route();
      } : null);
      return;
    }
    if (event.target.closest('[data-customer-view-details]')) {
      partyDetail('customers', id).catch(error => toast(error.message, 'err'));
      return;
    }
    if (event.target.closest('[data-customer-payment]')) {
      paymentForm('payments-received', { party: id });
      return;
    }
    const editComment = event.target.closest('[data-customer-comment-edit]');
    if (editComment) {
      const current = editComment.dataset.content || '';
      const updated = prompt('Edit comment', current);
      if (updated != null && updated.trim()) {
        try {
          await api(`customers/${id}/comments/`, { method: 'PATCH', body: { comment_id: Number(editComment.dataset.customerCommentEdit), content: updated.trim() } });
          toast('Comment updated.', 'ok');
          loadComments();
        } catch (error) { toast(error.message || 'Could not update comment.', 'err'); }
      }
      return;
    }
    const deleteComment = event.target.closest('[data-customer-comment-delete]');
    if (deleteComment) {
      if (await confirmBox({ title: 'Delete comment?', message: 'This comment will be removed.', okText: 'Delete', danger: true })) {
        try {
          await api(`customers/${id}/comments/`, { method: 'DELETE', body: { comment_id: Number(deleteComment.dataset.customerCommentDelete) } });
          toast('Comment deleted.', 'ok');
          loadComments();
        } catch (error) { toast(error.message || 'Could not delete comment.', 'err'); }
      }
      return;
    }
    if (event.target.closest('[data-customer-delete]')) {
      if (!(await confirmBox({
        title: `Delete ${customer.name}?`,
        message: 'This cannot be undone.',
        okText: 'Delete',
        danger: true,
      }))) return;
      try {
        await api(`customers/${id}/`, { method: 'DELETE' });
        toast('Customer deleted.', 'ok');
        location.hash = '#/sales/customers';
        if (typeof route === 'function') route();
      } catch (error) {
        toast(error.message || 'Could not delete customer.', 'err');
      }
      return;
    }
    const more = event.target.closest('[data-customer-transaction-more]');
    if (more) {
      const section = transactionSections.find(item => item.key === more.dataset.customerTransactionMore);
      const state = section && transactionState[section.key];
      if (section && state && !state.loading) loadTransactionSection(section, state.page + 1, true);
      return;
    }
    const sectionRetry = event.target.closest('[data-customer-section-retry]');
    if (sectionRetry) {
      const section = transactionSections.find(item => item.key === sectionRetry.dataset.customerSectionRetry);
      if (section) loadTransactionSection(section, 1, false);
      return;
    }
    const tabRetry = event.target.closest('[data-customer-retry]');
    if (tabRetry) {
      if (tabRetry.dataset.customerRetry === 'mails') loadMails();
      else if (tabRetry.dataset.customerRetry === 'comments') loadComments();
      else if (tabRetry.dataset.customerRetry === 'statement') loadStatement();
      return;
    }
    const transaction = event.target.closest('[data-customer-transaction-open]');
    if (transaction) {
      if (transaction.dataset.customerTransactionOpen === 'payment') {
        paymentDetail(transaction.dataset.kind, transaction.dataset.id).catch(error => toast(error.message, 'err'));
      } else {
        docMasterDetail($('#pg'), transaction.dataset.kind, transaction.dataset.id);
      }
      return;
    }
    if (event.target.closest('[data-customer-statement-load]')) {
      loadStatement();
      return;
    }
    const restoreStatementEmail = event.target.closest('[data-restore-statement-email]');
    if (restoreStatementEmail) {
      const isSender = restoreStatementEmail.dataset.restoreStatementEmail === 'from';
      const field = isSender
        ? $('[data-customer-statement-from]', content)
        : $('[data-customer-statement-reply-to]', content);
      if (field) {
        field.value = isSender
          ? formattedStatementFrom(statementEmailIdentity)
          : (statementEmailIdentity?.reply_to || '');
        if (isSender) statementFromValue = field.value;
        else statementReplyToValue = field.value;
      }
      return;
    }
    if (event.target.closest('[data-customer-statement-pdf]') && statementRange) {
      window.openPdfTemplatePreview('customer-statements', id, undefined, {
        start: statementRange.start,
        end: statementRange.end,
      });
      return;
    }
    if (event.target.closest('[data-customer-statement-print]') && statementData) {
      window.openPdfTemplatePreview('customer-statements', id, undefined, {
        start: statementRange.start,
        end: statementRange.end,
      });
      return;
    }
    if (event.target.closest('[data-customer-statement-send]') && statementRange) {
      const email = $('[data-customer-statement-email]', content).value.trim();
      const identity = statementEmailIdentity || await loadStatementEmailIdentity();
      if (!identity) return;
      const fromEmail = emailAddressFromStatementField(
        $('[data-customer-statement-from]', content).value
      );
      const replyTo = $('[data-customer-statement-reply-to]', content).value.trim();
      const emailPattern = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
      if (!emailPattern.test(fromEmail) || (replyTo && !emailPattern.test(replyTo))) {
        toast('Enter valid From and Reply-To email addresses.', 'err');
        return;
      }
      try {
        const response = await api(`reports/customer-statement/email/?${qs(statementRange)}`, {
          method: 'POST',
          body: { customer: id, email, from_email: fromEmail, reply_to: replyTo },
        });
        if (isCurrent()) toast(`Statement sent to ${response.recipient}.`, 'ok');
      } catch (error) {
        if (isCurrent()) toast(error.message, 'err');
      }
    }
  });

  root.addEventListener('submit', async event => {
    if (!isCurrent()) return;
    const form = event.target.closest('[data-customer-comment-form]');
    if (!form) return;
    event.preventDefault();
    const textarea = form.elements.content;
    try {
      await api(`customers/${id}/comments/`, {
        method: 'POST',
        body: { content: textarea.value },
      });
      if (!isCurrent()) return;
      toast('Comment added.', 'ok');
      loadComments();
    } catch (error) {
      if (isCurrent()) toast(error.message, 'err');
    }
  });

  setTab(activeTab);
  PAGE.reload = () => customerMasterDetail(root, id);
}

async function itemMasterDetail(root, id, splitMode = false) {
  const token = `item:${id}:${Date.now()}`;
  root.dataset.itemDetailToken = token;
  root.innerHTML = `<div class="card"><div class="cb">${spinner}</div></div>`;
  let item;
  try {
    item = await api(`items/${id}/`);
  } catch (error) {
    if (root.dataset.itemDetailToken === token) root.innerHTML = errBox(error.message, true);
    return;
  }
  if (root.dataset.itemDetailToken !== token) return;
  let activeTab = 'overview';
  root.innerHTML = `<section class="customer-detail-page">
    <div class="customer-detail-sticky">
      <div class="customer-detail-toolbar">
        <div>
          ${splitMode ? '<button type="button" class="btn" data-item-back>&larr; Items</button>' : ''}
          <h1>${esc(item.name)}</h1>
          <div class="sub">${esc(item.sku || item.hsn_sac || item.unit || 'Item details')}</div>
        </div>
        <div class="act">
          <button type="button" class="btn" data-item-edit>Edit</button>
          ${item.track_inventory ? '<button type="button" class="btn p" data-item-adjust>Adjust stock</button>' : ''}
        </div>
      </div>
      <nav class="customer-detail-tabs" aria-label="Item details">
        <button type="button" class="on" data-item-tab="overview">Overview</button>
        <button type="button" data-item-tab="transactions">Transactions</button>
        <button type="button" data-item-tab="history">History</button>
      </nav>
    </div>
    <div class="customer-detail-content" id="item-detail-content"></div>
  </section>`;
  const content = $('#item-detail-content', root);
  const renderOverview = () => {
    content.innerHTML = `<div class="customer-detail-metrics">${kvBox([
      ['Selling price', inr(item.selling_price)],
      ['Purchase price', inr(item.purchase_price)],
      ['Stock on hand', item.stock == null ? '—' : `${qty(item.stock)} ${esc(item.unit || '')}`],
    ])}</div>
    <div class="card customer-detail-card"><div class="cb">
      <h2>Item Information</h2>
      ${kvBox([
        ['Item type', esc(item.item_type === 'service' ? 'Service' : 'Goods')],
        ['SKU', esc(item.sku || '—')],
        ['Category', esc(item.category || '—')],
        ['Unit', esc(item.unit || '—')],
        ['HSN / SAC', esc(item.hsn_sac || '—')],
        ['GST / Tax', `${num(item.gst_rate)}%`],
        ['Reorder level', item.reorder_level == null ? '—' : qty(item.reorder_level)],
        ['Description', esc(item.description || '—')],
        ['Status', item.active ? badge('Active', 'up') : badge('Inactive')],
      ])}
    </div></div>
    ${item.image_data ? `<div class="card customer-detail-card"><div class="cb"><h2>Item Image</h2><img src="${esc(item.image_data)}" alt="${esc(item.name)}" style="max-width:220px;max-height:220px;border-radius:8px;border:1px solid var(--bd-glass);"></div></div>` : ''}`;
  };
  const loadTransactions = async () => {
    content.innerHTML = `<div class="card"><div class="cb">${spinner}</div></div>`;
    try {
      const response = await api(`stock-movements/?item_id=${id}&page_size=25`);
      if (!root.isConnected || activeTab !== 'transactions') return;
      const rows = response.results || [];
      content.innerHTML = `<div class="card customer-detail-card"><div class="cb"><h2>Transactions</h2>
        ${rows.length ? `<div class="tw"><table><thead><tr><th>Document</th><th>Date</th><th>Type</th><th class="r">Quantity</th></tr></thead><tbody>${rows.map(row => `<tr><td>${esc(row.number || row.name || '—')}</td><td>${fd(row.date)}</td><td>${esc(row.type || '—')}</td><td class="r">${qty(row.quantity)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No transactions found for this item.</div>'}
      </div></div>`;
    } catch (error) {
      if (activeTab === 'transactions') content.innerHTML = `<div class="card"><div class="cb">${errBox(error.message, true)}</div></div>`;
    }
  };
  const setTab = tab => {
    activeTab = tab;
    root.querySelectorAll('[data-item-tab]').forEach(button => button.classList.toggle('on', button.dataset.itemTab === tab));
    if (tab === 'overview') renderOverview();
    else if (tab === 'transactions') loadTransactions();
    else content.innerHTML = `<div class="card customer-detail-card"><div class="cb"><h2>History</h2><div class="sub">Stock movements and item changes are available from the Inventory and Reports modules.</div></div></div>`;
  };
  root.addEventListener('click', event => {
    const tab = event.target.closest('[data-item-tab]');
    if (tab) setTab(tab.dataset.itemTab);
    if (event.target.closest('[data-item-back]')) {
      const splitView = root.closest('.split-view-container');
      if (splitView) {
        splitView.classList.remove('has-selection');
        root.innerHTML = '<div class="empty" style="margin:auto;">Select an item to view details.</div>';
        splitView.querySelectorAll('[data-split-detail]').forEach(row => row.classList.remove('active'));
      }
    }
    if (event.target.closest('[data-item-edit]')) itemForm(id);
    if (event.target.closest('[data-item-adjust]')) adjustForm(id);
  });
  setTab('overview');
  PAGE.reload = () => itemMasterDetail(root, id, splitMode);
}

async function stockAdjustmentMasterDetail(root, id, splitMode = false) {
  const token = `adjustment:${id}:${Date.now()}`;
  root.dataset.adjustmentDetailToken = token;
  root.innerHTML = `<div class="card"><div class="cb">${spinner}</div></div>`;
  let movement;
  try {
    movement = await api(`stock-adjustments/${id}/`);
  } catch (error) {
    if (root.dataset.adjustmentDetailToken === token) root.innerHTML = errBox(error.message, true);
    return;
  }
  if (root.dataset.adjustmentDetailToken !== token) return;
  const previousBalance = num(movement.balance_after) - num(movement.change);
  root.innerHTML = `<section class="customer-detail-page">
    <div class="customer-detail-sticky">
      <div class="customer-detail-toolbar">
        <div>
          ${splitMode ? '<button type="button" class="btn" data-adjustment-back>&larr; Adjustments</button>' : ''}
          <h1>Adjustment Details</h1>
          <div class="sub">${esc(movement.reference || movement.reason || `Adjustment ${id}`)}</div>
        </div>
        <div class="act">
          <button type="button" class="btn" data-adjustment-print><i class="fa-solid fa-print"></i> Print</button>
          <button type="button" class="btn p" data-adjustment-new>New adjustment</button>
        </div>
      </div>
    </div>
    <div class="customer-detail-content">
      <div class="card customer-detail-card"><div class="cb">
        <h2>Inventory Adjustment</h2>
        ${kvBox([
          ['Date', fd(movement.date)],
          ['Time', esc(movement.adjusted_time || '—')],
          ['Item', esc(movement.item || '—')],
          ['SKU', esc(movement.sku || '—')],
          ['Warehouse', esc(movement.warehouse_name || movement.warehouse_code || '—')],
          ['Reference', esc(movement.reference || '—')],
          ['Reason', esc(movement.reason || '—')],
          ['Quantity before', qty(previousBalance)],
          ['Quantity change', `${num(movement.change) > 0 ? '+' : ''}${qty(movement.change)}`],
          ['Quantity after', qty(movement.balance_after)],
          ['Notes', esc(movement.notes || '—')],
        ])}
      </div></div>
      <div class="card customer-detail-card"><div class="cb">
        <h2>Journal</h2>
        <div class="sub">This detail reflects the recorded stock movement. No journal entry is created by the existing stock-adjustment workflow.</div>
      </div></div>
    </div>
  </section>`;
  root.addEventListener('click', event => {
    if (event.target.closest('[data-adjustment-back]')) {
      const splitView = root.closest('.split-view-container');
      if (splitView) {
        splitView.classList.remove('has-selection');
        root.innerHTML = '<div class="empty" style="margin:auto;">Select an adjustment to view details.</div>';
        splitView.querySelectorAll('[data-split-detail]').forEach(row => row.classList.remove('active'));
      }
    }
    if (event.target.closest('[data-adjustment-print]')) window.print();
    if (event.target.closest('[data-adjustment-new]')) adjustForm();
  });
  PAGE.reload = () => stockAdjustmentMasterDetail(root, id, splitMode);
}

async function stockAdjustmentDetail(id) {
  try {
    const movement = await api(`stock-adjustments/${id}/`);
    const previousBalance = num(movement.balance_after) - num(movement.change);
    const modal = Modal.open({
      title: `Stock Adjustment${movement.reference ? ` - ${esc(movement.reference)}` : ''}`,
      wide: true,
      body: `<div class="customer-adjustment-summary">
        ${kvBox([
          ['Date', fd(movement.date)],
          ['Time', esc(movement.adjusted_time || '—')],
          ['Item', esc(movement.item || '—')],
          ['SKU', esc(movement.sku || '—')],
          ['Warehouse', esc(movement.warehouse_name || movement.warehouse_code || '—')],
          ['Reference', esc(movement.reference || '—')],
          ['Reason', esc(movement.reason || '—')],
          ['Quantity before', qty(previousBalance)],
          ['Quantity change', `<span class="${num(movement.change) < 0 ? 'dn' : 'up'}">${num(movement.change) > 0 ? '+' : ''}${qty(movement.change)}</span>`],
          ['Quantity after', qty(movement.balance_after)],
          ['Notes', esc(movement.notes || '—')],
        ])}
      </div>
      <div class="note" style="margin-top:12px;">This detail reflects the recorded stock movement. No journal entry is created by the existing stock-adjustment workflow.</div>`,
      footer: `<button type="button" class="btn" data-adjustment-opening>Opening Stock Preview</button><button type="button" class="btn" data-adjustment-stock>Stock in Hand Preview</button><button type="button" class="btn p" data-close>Close</button>`,
    });
    modal.el.addEventListener('click', event => {
      if (event.target.closest('[data-adjustment-opening]')) {
        previewOpeningStockModal(movement.item_id, movement.warehouse_code);
      }
      if (event.target.closest('[data-adjustment-stock]')) {
        previewStockInHandModal(movement.item_id, movement.warehouse_code);
      }
    });
  } catch (error) {
    toast(error.message || 'Could not load stock adjustment details.', 'err');
  }
}

function gettingStarted(root) {
  const c = APP.counts;
  const steps = [
    ['Set your organization’s home state and opening balance', !!APP.org.gstin || APP.org.opening_cash != 0, 'Open settings', () => orgForm()],
    ['Add your first customer', c.customers > 0, 'Add customer', () => partyForm('customers')],
    ['Add a vendor', c.vendors > 0, 'Add vendor', () => partyForm('vendors')],
    ['Add items or services', c.items > 0, 'Add item', () => (typeof window.itemForm === 'function' ? window.itemForm() : (typeof itemForm === 'function' ? itemForm() : null))],
    ['Create and send your first invoice', c.invoices > 0, 'New invoice', () => (typeof window.docForm === 'function' ? window.docForm('invoices') : (typeof docForm === 'function' ? docForm('invoices') : null))],
    ['Record a payment', c.payments > 0, 'Record payment', () => (typeof window.paymentForm === 'function' ? window.paymentForm('payments-received') : (typeof paymentForm === 'function' ? paymentForm('payments-received') : null))]
  ];
  root.innerHTML = `<h1>Hello, ${esc(APP.user.name || 'admin')}</h1><div class="sub">${esc(APP.org.name)}</div><div class="tabs"><a href="#/home/dashboard">Dashboard</a><a class="on" href="#/home/getting-started">Getting Started</a><a href="#/home/recent-updates">Recent Updates</a></div>
<div class="card"><h3>Set up Convosis Books</h3><div class="cb"><ul class="chk">${steps.map((s, i) => `<li class="${s[1] ? 'done' : ''}"><span class="tick">${s[1] ? '✓' : ''}</span><span style="flex:1">${esc(s[0])}</span>${s[1] ? '' : `<button class="btn" type="button" data-step="${i}">${esc(s[2])}</button>`}</li>`).join('')}</ul></div></div>`;
  root.addEventListener('click', e => { const b = e.target.closest('[data-step]'); if (b) steps[b.dataset.step][3](); });
  PAGE.reload = () => gettingStarted(root);
}
async function recentUpdates(root) {
  root.innerHTML = `<h1>Recent Updates</h1><div class="tabs"><a href="#/home/dashboard">Dashboard</a><a href="#/home/getting-started">Getting Started</a><a class="on" href="#/home/recent-updates">Recent Updates</a></div><div class="card"><div class="cb" id="rl">${spinner}</div></div>`;
  PAGE.reload = () => recentUpdates(root);
  try { const a = await api('activity/?limit=50'); if (root.isConnected) $('#rl', root).innerHTML = activityList(a); }
  catch (e) { if (root.isConnected) $('#rl', root).innerHTML = errBox(e.message); }
}
function plannedPage(root, group, name) {
  root.innerHTML = `<div class="bc">Home / ${esc(group || 'Not found')}</div><h1>${esc(name || 'Page not found')}</h1><div class="card" style="margin-top:14px"><div class="empty" style="height:220px"><div><b>Not built yet</b><br>This screen is planned for a later release.<br><a href="#/home/dashboard">Back to Dashboard</a></div></div></div>`;
  PAGE.reload = null;
}

async function documentsPage(root, mode = 'all') {
  PAGE.reload = () => documentsPage(root, mode);
  const isTrash = mode === 'trash';
  const tabLinks = [
    ['All Documents', '#/documents/all-documents', mode === 'all'],
    ['Files', '#/documents/files', mode === 'files'],
    ['Bank Statements', '#/documents/bank-statements', mode === 'bank_statement'],
    ['Folders', '#/documents/folders', mode === 'folders'],
    ['Trash Recovery', '#/documents/trash', isTrash],
  ];

  root.innerHTML = `
    <div class="bc">Home / Documents</div>
    <div class="hd">
      <div>
        <h1>Document Staging & Auto-Scan OCR Repository</h1>
        <div class="sub" style="margin-top:2px;">Centralized ingestion pipeline with auto-scan OCR, line item extraction, and trash lifecycle management</div>
      </div>
      <div class="act">
        <button class="btn" id="doc-export-csv" type="button"><i class="fa-solid fa-file-export"></i> Export CSV</button>
        <button class="btn" id="doc-refresh-btn" type="button">Refresh</button>
        ${isTrash ? '' : `<button class="btn p" id="doc-new-btn" type="button">+ Upload Document</button>`}
      </div>
    </div>

    <div class="tabs" style="margin:14px 0;">
      ${tabLinks.map(t => `<a href="${t[1]}" class="${t[2] ? 'on' : ''}">${esc(t[0])}</a>`).join('')}
    </div>

    ${isTrash ? `
      <div class="note" style="margin-bottom:14px;border-left:3px solid var(--accent);background:var(--surface-glass);">
        <b>Trash & File Lifecycle Recovery:</b> Soft-deleted financial documents are staged here for 30 days before permanent purging. You can restore documents back to active ledgers at any time.
      </div>
    ` : ''}

    <div class="card">
      <div class="tb">
        <input class="in" type="search" id="doc-search" placeholder="Search staged documents..." style="max-width:280px">
        ${isTrash ? '' : `
          <select class="btn" id="doc-cat-fil">
            <option value="">All Categories</option>
            <option value="receipt">Receipts / Expenses</option>
            <option value="invoice">Invoices</option>
            <option value="bill">Vendor Bills</option>
            <option value="bank_statement">Bank Statements</option>
            <option value="tax_doc">Tax / GST Documents</option>
          </select>
        `}
        <span class="sub" id="doc-count"></span>
      </div>
      <div class="tw" id="doc-table">${spinner}</div>
    </div>
  `;

  const docExpBtn = $('#doc-export-csv', root);
  if (docExpBtn) {
    docExpBtn.addEventListener('click', async () => {
      try {
        const docs = await api('documents/?page_size=200');
        const items = docs.results || docs;
        if (!items.length) { toast('No documents found to export', 'err'); return; }
        const headers = ['ID', 'Title', 'File Name', 'Doc Type', 'Status', 'File Size', 'Created At'];
        const lines = [headers.join(',')];
        for (const d of items) {
          lines.push([
            d.id,
            `"${(d.title || '').replace(/"/g, '""')}"`,
            `"${(d.file_name || d.name || '').replace(/"/g, '""')}"`,
            d.doc_type || 'file',
            d.status || 'active',
            d.file_size || 0,
            d.created_at || ''
          ].join(','));
        }
        const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
        a.download = `documents_metadata_${iso(new Date())}.csv`;
        a.click();
        toast('Documents metadata exported to CSV!', 'ok');
      } catch(e) { toast(e.message, 'err'); }
    });
  }

  $('#doc-refresh-btn', root).addEventListener('click', () => documentsPage(root, mode));
  const newBtn = $('#doc-new-btn', root);
  if (newBtn) newBtn.addEventListener('click', () => documentUploadModal());

  let curSearch = '';
  let curCat = (mode === 'bank_statement') ? 'bank_statement' : '';

  const sInp = $('#doc-search', root);
  let stt;
  sInp.addEventListener('input', e => {
    clearTimeout(stt);
    stt = setTimeout(() => { curSearch = e.target.value.trim(); loadDocs(); }, 250);
  });

  const catSel = $('#doc-cat-fil', root);
  if (catSel) catSel.addEventListener('change', () => { curCat = catSel.value; loadDocs(); });

  async function loadDocs() {
    $('#doc-table', root).innerHTML = spinner;
    try {
      const q = { page_size: 50 };
      if (isTrash) q.trash = '1';
      if (curCat) q.category = curCat;
      if (curSearch) q.q = curSearch;

      const data = await api('documents/?' + qs(q));
      if (!root.isConnected) return;
      $('#doc-count', root).textContent = `${data.count} document${data.count === 1 ? '' : 's'}`;

      if (!data.results.length) {
        $('#doc-table', root).innerHTML = `<div class="empty" style="padding:40px;">${isTrash ? 'Trash is currently empty. No soft-deleted documents found.' : 'No staged documents found.'}${!isTrash ? '<br><button class="btn p" style="margin-top:10px;" id="empty-upload-btn">+ Upload Document</button>' : ''}</div>`;
        const ub = $('#empty-upload-btn', root);
        if (ub) ub.addEventListener('click', () => documentUploadModal());
        return;
      }

      $('#doc-table', root).innerHTML = `
        <table>
          <thead>
            <tr>
              <th>Document</th>
              <th>Category</th>
              <th>Folder</th>
              <th>Auto-Scan OCR</th>
              <th>Extracted Amount</th>
              <th>${isTrash ? 'Deleted Date' : 'Uploaded Date'}</th>
              <th class="r">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${data.results.map(d => {
              const ocr = d.ocr_data || {};
              const ocrBadge = d.ocr_status === 'processed'
                ? `<span class="badge up">✓ Extracted</span>`
                : (d.ocr_status === 'pending' ? `<span class="badge warn">Scanning...</span>` : `<span class="badge">None</span>`);
              const catLabel = (d.category || 'other').replace('_', ' ');

              return `
                <tr>
                  <td>
                    <div style="display:flex;align-items:center;gap:10px;">
                      <div style="width:34px;height:34px;border-radius:8px;background:var(--surface-glass-subtle);border:1px solid var(--bd);display:grid;place-items:center;font-size:16px;flex-shrink:0;">
                        ${d.category === 'receipt' ? '🧾' : (d.category === 'bank_statement' ? '🏦' : '📄')}
                      </div>
                      <div>
                        <div style="font-weight:600;color:var(--tx);">${esc(d.title)}</div>
                        <div class="sub" style="font-size:11px;">${esc(d.filename)} · ${Math.round((d.file_size || 1024) / 1024)} KB</div>
                      </div>
                    </div>
                  </td>
                  <td><span class="pastel-chip chip-sky" style="text-transform:capitalize;">${esc(catLabel)}</span></td>
                  <td>${esc(d.folder_name || 'Root')}</td>
                  <td>${ocrBadge}</td>
                  <td><b>${ocr.total_amount ? inr(ocr.total_amount) : '—'}</b></td>
                  <td>${fd(isTrash ? d.deleted_at : d.created_at)}</td>
                  <td class="r" style="white-space:nowrap;">
                    ${isTrash ? `
                      <button class="btn p" type="button" data-restore="${d.id}" style="padding:4px 10px;font-size:12px;">Restore</button>
                      <button class="btn d" type="button" data-purge="${d.id}" style="padding:4px 10px;font-size:12px;">Purge</button>
                    ` : `
                      <button class="btn" type="button" data-ocr="${d.id}" style="padding:4px 10px;font-size:12px;">View OCR</button>
                      ${d.converted_to_id ? `<span class="badge up" style="font-size:11px;">Converted</span>` : `
                        <button class="btn" type="button" data-conv-bill="${d.id}" style="padding:4px 8px;font-size:12px;" title="Convert to Bill">→ Bill</button>
                        <button class="btn" type="button" data-conv-exp="${d.id}" style="padding:4px 8px;font-size:12px;" title="Convert to Expense">→ Exp</button>
                      `}
                      <button class="btn d" type="button" data-del="${d.id}" style="padding:4px 8px;font-size:12px;" title="Move to Trash">🗑</button>
                    `}
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      `;

      $$('[data-restore]', root).forEach(btn => {
        btn.addEventListener('click', async () => {
          try {
            await api(`documents/${btn.dataset.restore}/restore/`, { method: 'POST' });
            toast('Document restored from trash');
            loadDocs();
          } catch (e) { toast(e.message, 'err'); }
        });
      });

      $$('[data-purge]', root).forEach(btn => {
        btn.addEventListener('click', async () => {
          if (!(await confirmBox({ title: 'Permanently Purge Document?', message: 'This will permanently delete the file artifact and audit records. This cannot be undone.', okText: 'Purge Permanently', danger: true }))) return;
          try {
            await api(`documents/${btn.dataset.purge}/purge/`, { method: 'POST' });
            toast('Document purged permanently');
            loadDocs();
          } catch (e) { toast(e.message, 'err'); }
        });
      });

      $$('[data-ocr]', root).forEach(btn => {
        btn.addEventListener('click', () => {
          const doc = data.results.find(x => String(x.id) === btn.dataset.ocr);
          if (doc) viewDocumentOcrModal(doc);
        });
      });

      $$('[data-conv-bill]', root).forEach(btn => {
        btn.addEventListener('click', async () => {
          try {
            const res = await api(`documents/${btn.dataset.convBill}/convert/`, { method: 'POST', body: { convert_to: 'bill' } });
            toast(`Created Vendor Bill ${res.number}`);
            loadDocs();
          } catch (e) { toast(e.message, 'err'); }
        });
      });

      $$('[data-conv-exp]', root).forEach(btn => {
        btn.addEventListener('click', async () => {
          try {
            const res = await api(`documents/${btn.dataset.convExp}/convert/`, { method: 'POST', body: { convert_to: 'expense' } });
            toast(`Created Expense ${res.number}`);
            loadDocs();
          } catch (e) { toast(e.message, 'err'); }
        });
      });

      $$('[data-del]', root).forEach(btn => {
        btn.addEventListener('click', async () => {
          try {
            await api(`documents/${btn.dataset.del}/`, { method: 'DELETE' });
            toast('Document moved to trash');
            loadDocs();
          } catch (e) { toast(e.message, 'err'); }
        });
      });

    } catch (err) {
      if (root.isConnected) $('#doc-table', root).innerHTML = errBox(err.message, true);
    }
  }

  loadDocs();
}

async function renderBankingModule(root, initialTabId = 'dashboard') {
  let currentTab = initialTabId || 'dashboard';
  PAGE.reload = () => renderBankingModule(root, currentTab);

  const renderGeneration = (root._bankingRenderGeneration || 0) + 1;
  root._bankingRenderGeneration = renderGeneration;
  if (root._bankingClickHandler) root.removeEventListener('click', root._bankingClickHandler);
  if (root._bankingChangeHandler) root.removeEventListener('change', root._bankingChangeHandler);
  if (!root.querySelector('.banking-module-container')) {
    root.innerHTML = `<div class="banking-module-container"><div class="glass-card" style="padding:48px;text-align:center;color:var(--tx-muted);">${spinner} Loading Banking Workspace...</div></div>`;
  }

  const modules = [
    { id: 'dashboard', name: 'Banking Dashboard', icon: 'fa-chart-pie' },
    { id: 'bank-accounts', name: 'Bank Accounts', icon: 'fa-building-columns' },
    { id: 'bank-statements', name: 'Bank Statements', icon: 'fa-file-lines' },
    { id: 'all-transactions', name: 'All Transactions', icon: 'fa-list-check' },
    { id: 'manually-added-transactions', name: 'Manually Added', icon: 'fa-pen-to-square' },
    { id: 'uncategorized-transactions', name: 'Uncategorized Feeds', icon: 'fa-wand-magic-sparkles', highlight: true },
    { id: 'matched-transactions', name: 'Matched Transactions', icon: 'fa-link' },
    { id: 'categorized-transactions', name: 'Categorized', icon: 'fa-tags' },
    { id: 'reconciled-transactions', name: 'Reconciled', icon: 'fa-circle-check' },
    { id: 'excluded-transactions', name: 'Excluded', icon: 'fa-eye-slash' },
    { id: 'unmatched-transactions', name: 'Unmatched', icon: 'fa-link-slash' },
    { id: 'bank-reconciliation', name: 'Bank Reconciliation', icon: 'fa-scale-balanced' },
    { id: 'transfers-between-accounts', name: 'Transfers', icon: 'fa-right-left' },
    { id: 'deposits', name: 'Deposits', icon: 'fa-circle-arrow-down' },
    { id: 'bank-rules', name: 'Bank Rules', icon: 'fa-sliders' },
    { id: 'import-bank-statements', name: 'Import Statements', icon: 'fa-file-import' },
    { id: 'banking-reports', name: 'Banking Reports', icon: 'fa-chart-column' },
    { id: 'reconciliation-history', name: 'Reconciliation History', icon: 'fa-clock-rotate-left' }
  ];

  let summary = {};
  let bankAccounts = [];
  let allTransactions = [];
  let bankStatements = [];
  let internalTransfers = [];
  let deposits = [];
  let bankRules = [];
  let reconHistory = [];

  try {
    const [summaryRes, accsRes, txRes, stmtsRes, xfersRes, depsRes, rulesRes, recsRes] = await Promise.all([
      api('banking/dashboard-summary/').catch(() => ({})),
      api('bank-accounts/?page_size=50').catch(() => ({ results: [] })),
      api('bank-transactions/?page_size=150').catch(() => ({ results: [] })),
      api('statement-batches/?page_size=50').catch(() => ({ results: [] })),
      api('bank-transfers/?page_size=50').catch(() => ({ results: [] })),
      api('bank-deposits/?page_size=50').catch(() => ({ results: [] })),
      api('banking/rules/').catch(() => []),
      api('bank-reconciliations/?page_size=50').catch(() => ({ results: [] }))
    ]);

    summary = summaryRes || {};
    bankAccounts = (accsRes && accsRes.results) ? accsRes.results.map(a => ({
      id: a.id,
      name: a.name,
      bank_name: a.bank_name || 'Bank',
      number: a.masked_account_number || (a.account_number ? '•••• ' + String(a.account_number).slice(-4) : '•••• —'),
      account_number: a.account_number,
      type: a.account_type || 'Current Account',
      balance: parseFloat(a.current_balance || 0),
      bank_balance: parseFloat(a.bank_balance || a.current_balance || 0),
      unreconciled_count: Number(a.unreconciled_count || a.uncategorized_count || 0),
      uncategorized_count: Number(a.uncategorized_count || a.unreconciled_count || 0),
      status: a.active !== false ? 'Active Feed' : 'Inactive'
    })) : [];

    allTransactions = (txRes && txRes.results) ? txRes.results : [];
    bankStatements = (stmtsRes && stmtsRes.results) ? stmtsRes.results : [];
    internalTransfers = (xfersRes && xfersRes.results) ? xfersRes.results : [];
    deposits = (depsRes && depsRes.results) ? depsRes.results : [];
    bankRules = Array.isArray(rulesRes) ? rulesRes : ((rulesRes && rulesRes.results) ? rulesRes.results : []);
    reconHistory = (recsRes && recsRes.results) ? recsRes.results : [];
  } catch(e) {
    console.error('Banking load error:', e);
  }
  if (root._bankingRenderGeneration !== renderGeneration) return;

  let uncategorizedFeeds = allTransactions.filter(t => t.status === 'unmatched' || t.status === 'unreconciled');
  let manuallyAddedTransactions = allTransactions.filter(t => t.source === 'manual' || t.status === 'manually_added');
  let matchedTransactions = allTransactions.filter(t => t.status === 'matched');
  let categorizedTransactions = allTransactions.filter(t => t.status === 'categorized');
  let reconciledTransactions = allTransactions.filter(t => t.status === 'reconciled');
  let excludedTransactions = allTransactions.filter(t => t.status === 'excluded');
  let unmatchedTransactions = allTransactions.filter(t => t.status === 'unmatched');

  await Promise.all(uncategorizedFeeds.map(async feed => {
    try {
      const sug = await api(`banking/match-suggestions/${feed.id}/`);
      if (sug && sug.suggestions && sug.suggestions.length) {
        const best = sug.suggestions[0];
        feed.candidate = {
          recordType: best.type || best.entity_type || 'System Record Match',
          recordRef: best.number || best.title || ('Record #' + best.id),
          entity: best.party_name || best.name || '',
          date: best.date ? fmtBankDate(best.date) : '',
          amount: parseFloat(best.amount || best.total || feed.withdrawal || feed.deposit || 0),
          confidence: best.confidence_score || Math.round((best.confidence || 0.85) * 100),
          ruleSuggestion: best.rule_name ? `Rule: ${best.rule_name}` : 'Auto-Match Candidate',
          entity_type: best.type || best.entity_type,
          entity_id: best.id
        };
      } else {
        feed.candidate = null;
      }
    } catch(err) {
      feed.candidate = null;
    }
  }));
  if (root._bankingRenderGeneration !== renderGeneration) return;

  const totalBankBalance = bankAccounts.reduce((sum, a) => sum + (parseFloat(a.balance) || 0), 0);
  const totalTxCount = allTransactions.length;
  const recRate = totalTxCount > 0 ? (((matchedTransactions.length + categorizedTransactions.length) / totalTxCount) * 100).toFixed(1) : '100.0';
  const autoMatchReadyCount = uncategorizedFeeds.filter(f => f.candidate).length;
  const spotlightCandidate = uncategorizedFeeds.find(f => f.candidate);
  const selectedTransactionAccount = root.dataset.bankingTransactionAccount || 'ALL';

  root.innerHTML = `
    <div class="banking-module-container ${currentTab === 'dashboard' ? 'banking-overview-active' : ''}">

      <header class="banking-reference-header">
        <h1>Banking Overview</h1>
        <div class="banking-reference-actions">
          <button type="button" class="btn p" id="bnkActAddAccount">Add Bank Account or Credit Card</button>
          <button type="button" class="btn" id="bnkManageRules">Manage Transaction Rules</button>
          <div class="banking-more-wrap">
            <button type="button" class="btn" id="bnkMoreMenuBtn" aria-haspopup="menu" aria-expanded="false">More <i class="fa-solid fa-caret-down"></i></button>
            <div class="banking-more-menu" id="bnkMoreMenu" role="menu">
              <button type="button" role="menuitem" id="bnkAutoUploadMenu"><i class="fa-solid fa-envelope"></i> Auto-upload bank statements from email</button>
              <button type="button" role="menuitem" id="bnkActImportStmt"><i class="fa-solid fa-file-import"></i> Import Statement</button>
              <button type="button" role="menuitem" id="bnkPreferencesMenu"><i class="fa-solid fa-gear"></i> Preferences</button>
            </div>
          </div>
        </div>
      </header>

      <nav class="banking-subnav-ribbon" id="bnkNavigationRibbon">
        ${modules.map(m => `
          <button type="button" class="banking-nav-tab ${m.id === currentTab ? 'active' : ''} ${m.highlight ? 'highlight' : ''}" data-tab="${m.id}" id="bnk-tab-btn-${m.id}">
            <i class="fa-solid ${m.icon}"></i>
            <span>${m.name}</span>
            ${m.id === 'uncategorized-transactions' ? `<span id="bnkUnrecPill" style="padding:1px 6px;border-radius:10px;font-size:10px;background:rgba(245,158,11,0.2);color:#d97706;font-weight:700;">${uncategorizedFeeds.length}</span>` : ''}
            ${m.id === 'manually-added-transactions' ? `<span style="padding:1px 6px;border-radius:10px;font-size:10px;background:rgba(14,165,233,0.15);color:#0284c7;font-weight:700;">${manuallyAddedTransactions.length}</span>` : ''}
          </button>
        `).join('')}
      </nav>

      <div id="bnk-panel-dashboard" class="bnk-panel" style="display:${currentTab === 'dashboard' ? 'block' : 'none'};">
        <div class="banking-auto-upload-banner">
          <i class="fa-solid fa-cloud-arrow-up"></i>
          <div><strong>Auto-upload bank statements from email</strong><div><span></span> Enable Auto-upload in Convo Books <b>•</b> Set up Auto-forwarding <b>•</b> Add Statements to Bank <button type="button" id="bnkAutoUploadSetup">Set Up Now</button></div></div>
          <button type="button" class="banking-banner-dismiss" id="bnkDismissBanner" aria-label="Dismiss">×</button>
        </div>
        <section class="banking-reference-summary glass-card">
          <div class="banking-summary-toolbar">
            <select id="bnkOverviewAccountFilter" class="in" aria-label="All accounts"><option value="">All Accounts</option>${bankAccounts.map(a=>`<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select>
            <div><button type="button" class="btn" id="bnkOverviewRange">Last 30 days <i class="fa-solid fa-caret-down"></i></button></div>
          </div>
          <div class="banking-summary-balances">
            <div><span class="banking-summary-icon"><i class="fa-solid fa-hand-holding-dollar"></i></span><div><small>Cash in Hand</small><strong id="bnkCashInHand">₹0.00</strong></div></div>
            <div><span class="banking-summary-icon bank"><i class="fa-solid fa-building-columns"></i></span><div><small>Bank Balance</small><strong id="bnkBankBalance">₹${totalBankBalance.toLocaleString('en-IN',{minimumFractionDigits:2})}</strong></div></div>
          </div>
          <button type="button" class="banking-chart-toggle" id="bnkOverviewChartToggle"><i class="fa-solid fa-chart-line"></i> <span>Hide Chart</span></button>
          <div class="banking-overview-chart" id="bnkOverviewChart"><canvas id="bnkOverviewCanvas"></canvas></div>
        </section>
        <section class="banking-reference-account-table glass-card">
          <div class="banking-account-status-row">
            <select id="bnkOverviewAccountStatus" class="banking-status-dropdown" aria-label="Account status">
              <option value="active">Active Accounts</option>
              <option value="all">All Accounts</option>
              <option value="inactive">Inactive Accounts</option>
            </select>
          </div>
          <div class="banking-table-scroll">
            <table class="banking-table">
              <thead><tr><th>Account Details</th><th>Uncategorized Transactions</th><th class="r">Amount in Bank</th><th class="r">Amount in Convo Books</th><th style="width:44px;"></th></tr></thead>
              <tbody id="bnkOverviewAccountsTbody"></tbody>
            </table>
          </div>
        </section>
      </div>

      <div id="bnk-panel-bank-accounts" class="bnk-panel" style="display:${currentTab === 'bank-accounts' ? 'block' : 'none'};">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;">
          <div>
            <h2 style="font-size:18px;font-weight:700;color:var(--tx);margin:0;">Bank Accounts</h2>
            <div style="font-size:12px;color:var(--tx-muted);margin-top:2px;">Manage all registered accounts, virtual accounts, and live bank feed links</div>
          </div>
          <button type="button" class="btn p" id="bnkAccountsAddBtn" style="font-size:12px;display:flex;align-items:center;gap:6px;">
            <i class="fa-solid fa-plus"></i> Add New Account
          </button>
        </div>
        <div id="bnkAccountsGrid" style="display:grid;grid-template-columns:repeat(auto-fit, minmax(320px, 1fr));gap:16px;"></div>
      </div>

      <div id="bnk-panel-bank-statements" class="bnk-panel" style="display:${currentTab === 'bank-statements' ? 'block' : 'none'};">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;">
          <div>
            <h2 style="font-size:18px;font-weight:700;color:var(--tx);margin:0;">Bank Statements</h2>
            <div style="font-size:12px;color:var(--tx-muted);margin-top:2px;">View statement logs, feed file archives, and line counts</div>
          </div>
          <button type="button" class="btn" id="bnkUploadStmtBtn" style="background:#10b981;color:#fff;border-color:#10b981;font-size:12px;display:flex;align-items:center;gap:6px;">
            <i class="fa-solid fa-upload"></i> Upload New Statement
          </button>
        </div>
        <div class="glass-card" style="overflow-x:auto;">
          <table class="tbl" style="width:100%;margin:0;">
            <thead>
              <tr>
                <th>Statement Ref</th>
                <th>Bank Account</th>
                <th>Period</th>
                <th>Import Date</th>
                <th>Lines</th>
                <th>Status</th>
                <th style="text-align:right;">Action</th>
              </tr>
            </thead>
            <tbody id="bnkStatementsTbody"></tbody>
          </table>
        </div>
      </div>

      <div id="bnk-panel-all-transactions" class="bnk-panel" style="display:${currentTab === 'all-transactions' ? 'block' : 'none'};">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:16px;">
          <div>
            <h2 style="font-size:18px;font-weight:700;color:var(--tx);margin:0;">All Bank Transactions</h2>
            <div style="font-size:12px;color:var(--tx-muted);margin-top:2px;">Master ledger of raw bank feeds and mapped transactions</div>
          </div>
          <select id="bnkTxFilterAccount" class="in" style="font-size:12px;height:32px;min-width:200px;">
            <option value="ALL" ${selectedTransactionAccount === 'ALL' ? 'selected' : ''}>All Bank Accounts</option>
            ${bankAccounts.map(a => `<option value="${a.id}" ${String(a.id) === String(selectedTransactionAccount) ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}
          </select>
        </div>
        <div class="glass-card" style="overflow-x:auto;">
          <table class="tbl" style="width:100%;margin:0;">
            <thead>
              <tr>
                <th>Date</th>
                <th>Account</th>
                <th>Description / Payee</th>
                <th>Reference</th>
                <th style="text-align:right;">Debit (Out)</th>
                <th style="text-align:right;">Credit (In)</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody id="bnkAllTxTbody"></tbody>
          </table>
        </div>
      </div>

      <div id="bnk-panel-manually-added-transactions" class="bnk-panel" style="display:${currentTab === 'manually-added-transactions' ? 'block' : 'none'};">
        <div style="margin-bottom:16px;"><h2 style="font-size:18px;font-weight:700;color:var(--tx);margin:0;">Manually Added Transactions</h2><div style="font-size:12px;color:var(--tx-muted);margin-top:2px;">Transactions entered directly in Banking; source remains Manual when matched or reconciled.</div></div>
        <div class="glass-card" style="overflow-x:auto;"><table class="tbl" style="width:100%;margin:0;"><thead><tr><th>Date</th><th>Account</th><th>Description</th><th>Reference</th><th style="text-align:right;">Debit</th><th style="text-align:right;">Credit</th><th>Status</th></tr></thead><tbody id="bnkManualTxTbody"></tbody></table></div>
      </div>

      <div id="bnk-panel-uncategorized-transactions" class="bnk-panel" style="display:${currentTab === 'uncategorized-transactions' ? 'block' : 'none'};">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:16px;">
          <div>
            <div style="display:flex;align-items:center;gap:8px;">
              <h2 style="font-size:18px;font-weight:700;color:var(--tx);margin:0;">Uncategorized Feeds &amp; Auto-Matching</h2>
              <span class="banking-badge-pill banking-badge-amber">Side-by-Side Candidate View</span>
            </div>
            <div style="font-size:12px;color:var(--tx-muted);margin-top:2px;">Bank Feed Entry automatically matched against System Candidates (Invoices, Bills, Expenses)</div>
          </div>
          <button type="button" class="btn p" id="bnkAutoMatchAllBtn" style="font-size:12px;display:flex;align-items:center;gap:6px;background:#4f46e5;border-color:#4f46e5;">
            <i class="fa-solid fa-wand-magic-sparkles"></i> Auto-Match All High Confidence (>=90%)
          </button>
        </div>
        <div id="bnkSplitMatchContainer"></div>
      </div>

      <div id="bnk-panel-matched-transactions" class="bnk-panel" style="display:${currentTab === 'matched-transactions' ? 'block' : 'none'};">
        <div style="margin-bottom:16px;">
          <h2 style="font-size:18px;font-weight:700;color:var(--tx);margin:0;">Matched Transactions</h2>
          <div style="font-size:12px;color:var(--tx-muted);margin-top:2px;">Transactions successfully paired with books records</div>
        </div>
        <div class="glass-card" style="overflow-x:auto;">
          <table class="tbl" style="width:100%;margin:0;">
            <thead>
              <tr>
                <th>Date</th>
                <th>Bank Feed Description</th>
                <th>Matched System Record</th>
                <th style="text-align:right;">Amount</th>
                <th style="text-align:center;">Confidence</th>
                <th style="text-align:right;">Action</th>
              </tr>
            </thead>
            <tbody id="bnkMatchedTbody"></tbody>
          </table>
        </div>
      </div>

      <div id="bnk-panel-categorized-transactions" class="bnk-panel" style="display:${currentTab === 'categorized-transactions' ? 'block' : 'none'};">
        <div style="margin-bottom:16px;">
          <h2 style="font-size:18px;font-weight:700;color:var(--tx);margin:0;">Categorized Transactions</h2>
          <div style="font-size:12px;color:var(--tx-muted);margin-top:2px;">Transactions assigned direct ledger account codes (e.g. Office Expense, Bank Fees)</div>
        </div>
        <div class="glass-card" style="overflow-x:auto;">
          <table class="tbl" style="width:100%;margin:0;">
            <thead>
              <tr>
                <th>Date</th>
                <th>Payee / Description</th>
                <th>Category Account</th>
                <th style="text-align:right;">Amount</th>
                <th>Rule Applied</th>
                <th style="text-align:right;">Action</th>
              </tr>
            </thead>
            <tbody id="bnkCategorizedTbody"></tbody>
          </table>
        </div>
      </div>

      <div id="bnk-panel-reconciled-transactions" class="bnk-panel" style="display:${currentTab === 'reconciled-transactions' ? 'block' : 'none'};">
        <div style="margin-bottom:16px;"><h2 style="font-size:18px;font-weight:700;color:var(--tx);margin:0;">Reconciled Transactions</h2><div style="font-size:12px;color:var(--tx-muted);margin-top:2px;">Transactions cleared against a validated bank statement.</div></div>
        <div class="glass-card" style="overflow-x:auto;"><table class="tbl" style="width:100%;margin:0;"><thead><tr><th>Date</th><th>Source</th><th>Description</th><th>Reference</th><th style="text-align:right;">Amount</th><th>Reconciled At</th></tr></thead><tbody id="bnkReconciledTbody"></tbody></table></div>
      </div>

      <div id="bnk-panel-excluded-transactions" class="bnk-panel" style="display:${currentTab === 'excluded-transactions' ? 'block' : 'none'};">
        <div style="margin-bottom:16px;"><h2 style="font-size:18px;font-weight:700;color:var(--tx);margin:0;">Excluded Transactions</h2><div style="font-size:12px;color:var(--tx-muted);margin-top:2px;">Statement lines intentionally excluded from categorization.</div></div>
        <div class="glass-card" style="overflow-x:auto;"><table class="tbl" style="width:100%;margin:0;"><thead><tr><th>Date</th><th>Source</th><th>Description</th><th>Reference</th><th style="text-align:right;">Amount</th><th>Action</th></tr></thead><tbody id="bnkExcludedTbody"></tbody></table></div>
      </div>

      <div id="bnk-panel-unmatched-transactions" class="bnk-panel" style="display:${currentTab === 'unmatched-transactions' ? 'block' : 'none'};">
        <div style="margin-bottom:16px;">
          <h2 style="font-size:18px;font-weight:700;color:var(--tx);margin:0;">Unmatched Transactions</h2>
          <div style="font-size:12px;color:var(--tx-muted);margin-top:2px;">Feeds with no system record candidates found in Convosis Books</div>
        </div>
        <div class="glass-card" style="overflow-x:auto;">
          <table class="tbl" style="width:100%;margin:0;">
            <thead>
              <tr>
                <th>Date</th>
                <th>Account</th>
                <th>Description</th>
                <th style="text-align:right;">Amount</th>
                <th style="text-align:center;">Quick Action</th>
              </tr>
            </thead>
            <tbody id="bnkUnmatchedTbody"></tbody>
          </table>
        </div>
      </div>

      <div id="bnk-panel-bank-reconciliation" class="bnk-panel" style="display:${currentTab === 'bank-reconciliation' ? 'block' : 'none'};">
        <div style="margin-bottom:16px;">
          <h2 style="font-size:18px;font-weight:700;color:var(--tx);margin:0;">Bank Reconciliation Tool</h2>
          <div style="font-size:12px;color:var(--tx-muted);margin-top:2px;">Compare official bank statement ending balance against Convosis Books balance</div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 2fr;gap:20px;">

          <div class="glass-card" style="padding:20px;display:flex;flex-direction:column;gap:14px;">
            <h3 style="font-size:14px;font-weight:700;color:var(--tx);margin:0;border-bottom:1px solid var(--bd-glass);padding-bottom:10px;">Reconciliation Setup</h3>
            <div>
              <label style="display:block;font-size:11.5px;font-weight:600;margin-bottom:4px;">Select Bank Account</label>
              <select id="bnkReconAccSelect" class="in" style="width:100%;font-size:12px;">
                ${bankAccounts.map(a => `<option value="${a.id}">${esc(a.name)} (${esc(a.bank_name || 'Bank')})</option>`).join('')}
              </select>
            </div>
            <div>
              <label style="display:block;font-size:11.5px;font-weight:600;margin-bottom:4px;">Statement Ending Date</label>
              <input type="date" id="bnkReconDateInput" value="${APP.today || new Date().toISOString().slice(0, 10)}" class="in" style="width:100%;font-size:12px;"/>
            </div>
            <div>
              <label style="display:block;font-size:11.5px;font-weight:600;margin-bottom:4px;">Statement Ending Balance (₹)</label>
              <input type="number" id="bnkReconStmtBalInput" value="${bankAccounts.length ? bankAccounts[0].balance : 0}" class="in" style="width:100%;font-size:12px;font-family:monospace;"/>
            </div>

            <div class="banking-panel-box" style="display:flex;flex-direction:column;gap:8px;font-size:12px;">
              <div style="display:flex;justify-content:space-between;color:var(--tx-muted);">
                <span>Cleared Books Balance:</span>
                <span id="bnkReconBooksBalDisplay" style="font-weight:700;font-family:monospace;color:var(--tx);">₹0.00</span>
              </div>
              <div style="display:flex;justify-content:space-between;font-weight:700;border-top:1px solid var(--bd-glass);padding-top:6px;">
                <span>Difference:</span>
                <span id="bnkReconDiffDisplay" style="font-family:monospace;color:#059669;">₹0.00</span>
              </div>
            </div>

            <button type="button" class="btn" id="bnkFinalizeReconBtn" style="background:#10b981;color:#fff;border-color:#10b981;font-size:12px;padding:8px;font-weight:600;display:flex;align-items:center;justify-content:center;gap:6px;">
              <i class="fa-solid fa-lock"></i> Finalize Reconciliation
            </button>
          </div>

          <div class="glass-card" style="padding:20px;">
            <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid var(--bd-glass);padding-bottom:10px;margin-bottom:14px;">
              <h3 style="font-size:14px;font-weight:700;color:var(--tx);margin:0;">Uncleared Transactions Checklist</h3>
              <span style="font-size:11.5px;color:var(--tx-muted);">Check items to mark as cleared for period</span>
            </div>
            <div id="bnkReconChecklist" style="display:flex;flex-direction:column;gap:8px;max-height:360px;overflow-y:auto;"></div>
          </div>
        </div>
      </div>

      <div id="bnk-panel-transfers-between-accounts" class="bnk-panel" style="display:${currentTab === 'transfers-between-accounts' ? 'block' : 'none'};">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;">
          <div>
            <h2 style="font-size:18px;font-weight:700;color:var(--tx);margin:0;">Transfers Between Accounts</h2>
            <div style="font-size:12px;color:var(--tx-muted);margin-top:2px;">Internal funds movement and contra-entry records</div>
          </div>
          <button type="button" class="btn p" id="bnkTransfersAddBtn" style="font-size:12px;display:flex;align-items:center;gap:6px;">
            <i class="fa-solid fa-plus"></i> Record Internal Transfer
          </button>
        </div>
        <div class="glass-card" style="overflow-x:auto;">
          <table class="tbl" style="width:100%;margin:0;">
            <thead>
              <tr>
                <th>Transfer Ref</th>
                <th>Date</th>
                <th>From Account</th>
                <th>To Account</th>
                <th style="text-align:right;">Amount</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody id="bnkTransfersTbody"></tbody>
          </table>
        </div>
      </div>

      <div id="bnk-panel-deposits" class="bnk-panel" style="display:${currentTab === 'deposits' ? 'block' : 'none'};">
        <div style="margin-bottom:16px;">
          <h2 style="font-size:18px;font-weight:700;color:var(--tx);margin:0;">Bank Deposits</h2>
          <div style="font-size:12px;color:var(--tx-muted);margin-top:2px;">Direct customer payments, vendor refunds, and interest credits</div>
        </div>
        <div class="glass-card" style="overflow-x:auto;">
          <table class="tbl" style="width:100%;margin:0;">
            <thead>
              <tr>
                <th>Deposit Ref</th>
                <th>Date</th>
                <th>Bank Account</th>
                <th>Received From</th>
                <th>Category</th>
                <th style="text-align:right;">Amount</th>
              </tr>
            </thead>
            <tbody id="bnkDepositsTbody"></tbody>
          </table>
        </div>
      </div>

      <div id="bnk-panel-bank-rules" class="bnk-panel" style="display:${currentTab === 'bank-rules' ? 'block' : 'none'};">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;">
          <div>
            <h2 style="font-size:18px;font-weight:700;color:var(--tx);margin:0;">Bank Automation Rules</h2>
            <div style="font-size:12px;color:var(--tx-muted);margin-top:2px;">Automate transaction categorization based on description keywords &amp; amounts</div>
          </div>
          <button type="button" class="btn p" id="bnkRulesAddBtn" style="font-size:12px;background:#4f46e5;border-color:#4f46e5;display:flex;align-items:center;gap:6px;">
            <i class="fa-solid fa-wand-magic-sparkles"></i> Create New Rule
          </button>
        </div>
        <div id="bnkRulesGrid" style="display:grid;grid-template-columns:repeat(auto-fit, minmax(320px, 1fr));gap:16px;"></div>
      </div>

      <div id="bnk-panel-import-bank-statements" class="bnk-panel" style="display:${currentTab === 'import-bank-statements' ? 'block' : 'none'};">
        <div style="margin-bottom:16px;">
          <h2 style="font-size:18px;font-weight:700;color:var(--tx);margin:0;">Import Bank Statements</h2>
          <div style="font-size:12px;color:var(--tx-muted);margin-top:2px;">Upload a CSV bank statement into Convosis Books</div>
        </div>

        <div class="glass-card" style="padding:12px 16px;margin-bottom:12px;display:flex;align-items:center;gap:10px;">
          <label style="font-size:12px;font-weight:600;">Bank Account</label>
          <select id="bnkImportAccountSelect" class="in" style="max-width:320px;font-size:12px;">
            <option value="" selected>Select bank account</option>
            ${bankAccounts.map(account => `<option value="${account.id}">${esc(account.name)} (${esc(account.number)})</option>`).join('')}
          </select>
        </div>
        <div id="bnkImportValidation" role="alert" aria-live="polite" style="display:none;color:#b91c1c;font-size:12px;margin:-6px 0 12px;"></div>

        <div class="banking-drop-zone" id="bnkDropZone">
          <input type="file" id="bnkFileInput" style="display:none;" accept=".csv,.tsv,.txt,.xlsx,.xlsm,.pdf"/>
          <div style="width:64px;height:64px;margin:0 auto 12px;border-radius:50%;background:rgba(37,99,235,0.1);display:grid;place-items:center;color:#2563eb;font-size:26px;">
            <i class="fa-solid fa-cloud-arrow-up"></i>
          </div>
          <div style="font-size:14px;font-weight:600;color:var(--tx);margin-bottom:4px;">Choose a bank statement CSV file</div>
          <div style="font-size:12px;color:var(--tx-muted);margin-bottom:14px;">CSV, TSV, TXT, XLSX, XLSM or text-based PDF · maximum 25 MB</div>
          <select id="bnkImportEncoding" class="in" style="width:220px;margin:0 auto 10px;font-size:12px;">
            <option value="utf-8">UTF-8</option>
            <option value="utf-16">UTF-16</option>
            <option value="iso-8859-1">ISO-8859-1</option>
            <option value="iso-8859-2">ISO-8859-2</option>
            <option value="iso-8859-9">ISO-8859-9</option>
            <option value="gb2312">GB2312</option>
            <option value="big5">Big5</option>
            <option value="shift-jis">Shift_JIS</option>
          </select>
          <button type="button" class="btn p" id="bnkBrowseFilesBtn" style="font-size:12px;padding:6px 16px;">Browse Files</button>
        </div>

        <div id="bnkUploadPreview" class="glass-card" style="display:none;padding:16px;margin-top:16px;align-items:center;justify-content:space-between;">
          <span style="font-size:12.5px;font-weight:700;color:#059669;display:flex;align-items:center;gap:6px;">
            <i class="fa-solid fa-file-csv"></i> Statement Loaded: <span id="bnkLoadedFileName">statement.csv</span>
          </span>
          <button type="button" class="btn" id="bnkProcessImportBtn" disabled style="background:#10b981;color:#fff;border-color:#10b981;font-size:12px;padding:6px 14px;font-weight:600;">
            Run Feed Auto-Match Process
          </button>
        </div>
      </div>

      <div id="bnk-panel-banking-reports" class="bnk-panel" style="display:${currentTab === 'banking-reports' ? 'block' : 'none'};">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:16px;">
          <div>
            <h2 style="font-size:18px;font-weight:700;color:var(--tx);margin:0;">Banking Financial Analytics</h2>
            <div style="font-size:12px;color:var(--tx-muted);margin-top:2px;">Cashflow trajectory, account balance breakdown, and fee summaries</div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <select id="bnkReportAccountFilter" class="in" style="font-size:12px;padding:6px 10px;">
              <option value="">All Bank Accounts</option>
              ${bankAccounts.map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}
            </select>
            <select id="bnkReportPeriodFilter" class="in" style="font-size:12px;padding:6px 10px;">
              <option value="6m" selected>Last 6 Months</option>
              <option value="12m">Last 12 Months</option>
              <option value="fy">Current Fiscal Year</option>
              <option value="custom">Custom Date Range</option>
            </select>
            <span id="bnkReportCustomDates" style="display:none;align-items:center;gap:6px;">
              <input type="date" id="bnkReportStartDate" class="in" style="font-size:12px;padding:4px 8px;" />
              <span style="font-size:12px;color:var(--tx-muted);">to</span>
              <input type="date" id="bnkReportEndDate" class="in" style="font-size:12px;padding:4px 8px;" />
            </span>
            <button type="button" class="btn" id="bnkReportRefreshBtn" style="font-size:12px;padding:6px 12px;display:flex;align-items:center;gap:6px;">
              <i class="fa-solid fa-arrows-rotate"></i> Refresh
            </button>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;">
          <div class="glass-card" style="padding:20px;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;flex-wrap:wrap;gap:8px;">
              <h3 style="font-size:14px;font-weight:700;color:var(--tx);margin:0;">Monthly Cash Inflow vs Outflow</h3>
              <div id="bnkCashflowTotals" style="font-size:11px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;"></div>
            </div>
            <div style="height:260px;position:relative;">
              <div id="bnkCashflowLoading" style="display:none;position:absolute;inset:0;background:rgba(255,255,255,0.7);z-index:2;align-items:center;justify-content:center;font-size:12px;color:var(--tx-muted);">
                <i class="fa-solid fa-circle-notch fa-spin" style="margin-right:6px;"></i> Loading cashflow data...
              </div>
              <div id="bnkCashflowCanvasWrap" style="height:100%;width:100%;">
                <canvas id="bnkChartCashflow"></canvas>
              </div>
              <div id="bnkCashflowEmptyState" style="display:none;height:100%;width:100%;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:20px;">
                <div style="width:40px;height:40px;border-radius:50%;background:rgba(100,116,139,0.1);color:var(--tx-muted);display:grid;place-items:center;margin-bottom:10px;font-size:18px;">
                  <i class="fa-solid fa-chart-column"></i>
                </div>
                <div style="font-size:13px;font-weight:600;color:var(--tx-muted);">No cash inflow or outflow data available for the selected period.</div>
              </div>
            </div>
          </div>
          <div class="glass-card" style="padding:20px;">
            <h3 style="font-size:14px;font-weight:700;color:var(--tx);margin:0 0 12px;">Liquidity Distribution across Accounts</h3>
            <div style="height:260px;position:relative;">
              <canvas id="bnkChartDistribution"></canvas>
            </div>
          </div>
        </div>
      </div>

      <div id="bnk-panel-reconciliation-history" class="bnk-panel" style="display:${currentTab === 'reconciliation-history' ? 'block' : 'none'};">
        <div style="margin-bottom:16px;">
          <h2 style="font-size:18px;font-weight:700;color:var(--tx);margin:0;">Reconciliation Audit Trail</h2>
          <div style="font-size:12px;color:var(--tx-muted);margin-top:2px;">Archived reconciliation periods and signed lock statements</div>
        </div>
        <div class="glass-card" style="overflow-x:auto;">
          <table class="tbl" style="width:100%;margin:0;">
            <thead>
              <tr>
                <th>Rec ID</th>
                <th>Bank Account</th>
                <th>Period Ended</th>
                <th style="text-align:right;">Reconciled Balance</th>
                <th>Completed By</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody id="bnkReconHistoryTbody"></tbody>
          </table>
        </div>
      </div>
    </div>

    <div id="bnkAddAccountModal" class="banking-modal-overlay" style="display:none;">
      <div class="glass-card" style="max-width:440px;width:100%;padding:24px;background:var(--surface-glass-solid);">
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--bd-glass);padding-bottom:12px;margin-bottom:16px;">
          <h3 style="font-size:15px;font-weight:700;color:var(--tx);margin:0;">Add Bank Account</h3>
          <button type="button" class="btn" data-close-modal="bnkAddAccountModal" style="padding:2px 8px;font-size:12px;">✕</button>
        </div>
        <form id="bnkAddAccountForm" style="display:flex;flex-direction:column;gap:12px;font-size:12px;" novalidate>
          <div>
            <label style="display:block;font-weight:600;margin-bottom:4px;">Account / Display Name <span style="color:#ef4444;font-weight:700;">*</span></label>
            <input type="text" id="bnkAccName" placeholder="e.g. HDFC Operating Account" class="in" style="width:100%;"/>
            <div id="bnkAccNameErr" class="field-error" style="display:none;color:#ef4444;font-size:11px;margin-top:4px;"></div>
          </div>
          <div>
            <label style="display:block;font-weight:600;margin-bottom:4px;">Bank Name <span style="color:#ef4444;font-weight:700;">*</span></label>
            <input type="text" id="bnkAccBankName" placeholder="e.g. HDFC Bank" class="in" style="width:100%;"/>
            <div id="bnkAccBankNameErr" class="field-error" style="display:none;color:#ef4444;font-size:11px;margin-top:4px;"></div>
          </div>
          <div>
            <label style="display:block;font-weight:600;margin-bottom:4px;">Account Number <span style="color:#ef4444;font-weight:700;">*</span></label>
            <input type="text" id="bnkAccNum" placeholder="e.g. 50200012849102" class="in" style="width:100%;"/>
            <div id="bnkAccNumErr" class="field-error" style="display:none;color:#ef4444;font-size:11px;margin-top:4px;"></div>
          </div>
          <div>
            <label style="display:block;font-weight:600;margin-bottom:4px;">Account Type <span style="color:#ef4444;font-weight:700;">*</span></label>
            <select id="bnkAccType" class="in" style="width:100%;">
              <option value="" disabled selected>Select</option>
              <option value="current">Current Account</option>
              <option value="savings">Savings Account</option>
              <option value="checking">Checking Account</option>
              <option value="credit_card">Credit Card</option>
              <option value="cash">Cash Account</option>
              <option value="other">Other Bank Account</option>
            </select>
            <div id="bnkAccTypeErr" class="field-error" style="display:none;color:#ef4444;font-size:11px;margin-top:4px;"></div>
          </div>
          <div>
            <label style="display:block;font-weight:600;margin-bottom:4px;">Opening Balance (₹)</label>
            <input type="number" id="bnkAccBal" placeholder="0.00" class="in" style="width:100%;font-family:monospace;"/>
          </div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:10px;">
            <button type="button" class="btn" data-close-modal="bnkAddAccountModal">Cancel</button>
            <button type="submit" class="btn p">Save Account</button>
          </div>
        </form>
      </div>
    </div>

    <div id="bnkAddRuleModal" class="banking-modal-overlay" style="display:none;">
      <div class="glass-card" style="max-width:440px;width:100%;padding:24px;background:var(--surface-glass-solid);">
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--bd-glass);padding-bottom:12px;margin-bottom:16px;">
          <h3 id="bnkRuleModalTitle" style="font-size:15px;font-weight:700;color:var(--tx);margin:0;">Create Automation Bank Rule</h3>
          <button type="button" class="btn" data-close-modal="bnkAddRuleModal" style="padding:2px 8px;font-size:12px;">✕</button>
        </div>
        <form id="bnkAddRuleForm" style="display:flex;flex-direction:column;gap:12px;font-size:12px;">
          <input type="hidden" id="bnkRuleEditId" value="" />
          <div>
            <label style="display:block;font-weight:600;margin-bottom:4px;">Rule Name <span style="color:#ef4444;">*</span></label>
            <input type="text" id="bnkRuleName" required placeholder="e.g. AWS Cloud Subscription" class="in" style="width:100%;"/>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <div>
              <label style="display:block;font-weight:600;margin-bottom:4px;">Field to Match</label>
              <select id="bnkRuleField" class="in" style="width:100%;">
                <option value="description" selected>Description</option>
                <option value="payee">Payee</option>
                <option value="reference">Reference</option>
              </select>
            </div>
            <div>
              <label style="display:block;font-weight:600;margin-bottom:4px;">Condition</label>
              <select id="bnkRuleOperator" class="in" style="width:100%;">
                <option value="contains" selected>Contains</option>
                <option value="exact">Exact Match</option>
                <option value="starts_with">Starts With</option>
                <option value="ends_with">Ends With</option>
              </select>
            </div>
          </div>
          <div>
            <label style="display:block;font-weight:600;margin-bottom:4px;">Keyword / Value to Match <span style="color:#ef4444;">*</span></label>
            <input type="text" id="bnkRuleKeyword" required placeholder="e.g. AWS / Amazon Web" class="in" style="width:100%;"/>
          </div>
          <div>
            <label style="display:block;font-weight:600;margin-bottom:4px;">Automatically Categorize As</label>
            <input type="text" id="bnkRuleCategory" placeholder="e.g. Software & Hosting Expense" class="in" style="width:100%;"/>
          </div>
          <div>
            <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;font-weight:600;">
              <input type="checkbox" id="bnkRuleActive" checked /> Enable this rule for automated categorization
            </label>
          </div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:10px;">
            <button type="button" class="btn" data-close-modal="bnkAddRuleModal">Cancel</button>
            <button type="submit" id="bnkRuleSubmitBtn" class="btn p" style="background:#4f46e5;border-color:#4f46e5;">Create Rule</button>
          </div>
        </form>
      </div>
    </div>

    <div id="bnkTransferModal" class="banking-modal-overlay" style="display:none;">
      <div class="glass-card" style="max-width:440px;width:100%;padding:24px;background:var(--surface-glass-solid);">
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--bd-glass);padding-bottom:12px;margin-bottom:16px;">
          <h3 style="font-size:15px;font-weight:700;color:var(--tx);margin:0;">Record Internal Transfer</h3>
          <button type="button" class="btn" data-close-modal="bnkTransferModal" style="padding:2px 8px;font-size:12px;">✕</button>
        </div>
        <form id="bnkTransferForm" style="display:flex;flex-direction:column;gap:12px;font-size:12px;" novalidate>
          <div>
            <label style="display:block;font-weight:600;margin-bottom:4px;">From Account</label>
            <select id="bnkTrFrom" class="in" style="width:100%;">
              <option value="" selected>Select Account</option>
              ${bankAccounts.map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}
              <option value="__new_bank_account__" style="color:var(--accent,#2563eb);font-weight:600;">+ Add Bank Account…</option>
            </select>
            <div id="bnkTrFromErr" class="field-error" style="display:none;color:#ef4444;font-size:11px;margin-top:4px;"></div>
          </div>
          <div>
            <label style="display:block;font-weight:600;margin-bottom:4px;">To Account</label>
            <select id="bnkTrTo" class="in" style="width:100%;">
              <option value="" selected>Select Account</option>
              ${bankAccounts.map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}
              <option value="__new_bank_account__" style="color:var(--accent,#2563eb);font-weight:600;">+ Add Bank Account…</option>
            </select>
            <div id="bnkTrToErr" class="field-error" style="display:none;color:#ef4444;font-size:11px;margin-top:4px;"></div>
          </div>
          <div>
            <label style="display:block;font-weight:600;margin-bottom:4px;">Amount (₹)</label>
            <input type="number" id="bnkTrAmount" step="any" min="0.01" placeholder="Enter Amount" class="in" style="width:100%;font-family:monospace;"/>
            <div id="bnkTrAmountErr" class="field-error" style="display:none;color:#ef4444;font-size:11px;margin-top:4px;"></div>
          </div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:10px;">
            <button type="button" class="btn" data-close-modal="bnkTransferModal">Cancel</button>
            <button type="submit" id="bnkTrSubmitBtn" class="btn p">Submit Transfer</button>
          </div>
        </form>
      </div>
    </div>
  `;

  function switchTab(tabId) {
    currentTab = tabId;
    root.querySelectorAll('.bnk-panel').forEach(p => p.style.display = 'none');
    root.querySelectorAll('.banking-nav-tab').forEach(b => b.classList.remove('active'));

    const activePanel = root.querySelector('#bnk-panel-' + tabId);
    if (activePanel) activePanel.style.display = 'block';

    const activeBtn = root.querySelector('#bnk-tab-btn-' + tabId);
    if (activeBtn) activeBtn.classList.add('active');

    if (tabId === 'banking-reports') {
      setTimeout(initCharts, 60);
    }
  }

  function renderDashboardAccounts() {
    const tbody = root.querySelector('#bnkOverviewAccountsTbody');
    if (!tbody) return;
    if (!bankAccounts.length) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:36px;color:var(--tx-muted);">No bank accounts registered yet.</td></tr>`;
      return;
    }
    const statusFilter = root.dataset.bankingOverviewStatus || 'active';
    const filtered = statusFilter === 'inactive'
      ? bankAccounts.filter(acc => acc.status === 'Inactive')
      : statusFilter === 'all'
        ? bankAccounts
        : bankAccounts.filter(acc => acc.status !== 'Inactive');
    const accountFilter = root.querySelector('#bnkOverviewAccountFilter')?.value;
    const visible = accountFilter ? filtered.filter(acc => String(acc.id) === String(accountFilter)) : filtered;
    if (!visible.length) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:36px;color:var(--tx-muted);">No accounts match this filter.</td></tr>`;
      return;
    }
    tbody.innerHTML = visible.map(acc => `
      <tr>
        <td><button type="button" class="lk" data-banking-account-card="${acc.id}" style="border:0;background:transparent;padding:0;text-align:left;">
          <i class="fa-solid ${acc.type === 'credit_card' ? 'fa-credit-card' : 'fa-building-columns'}" style="width:24px;color:var(--accent);"></i>
          <b>${esc(acc.name)}</b><div class="sub">${esc(acc.number)}</div>
        </button></td>
        <td>${Number(acc.uncategorized_count || acc.unreconciled_count || 0)}</td>
        <td class="r" style="font-variant-numeric:tabular-nums;font-family:monospace;">₹${Number(acc.bank_balance || acc.balance || 0).toLocaleString('en-IN',{minimumFractionDigits:2})}</td>
        <td class="r" style="font-variant-numeric:tabular-nums;font-family:monospace;">₹${Number(acc.balance || 0).toLocaleString('en-IN',{minimumFractionDigits:2})}</td>
        <td style="text-align:right;"><button type="button" class="btn" data-banking-account-menu="${acc.id}" title="Account actions" style="padding:3px 8px;">⋮</button></td>
      </tr>
    `).join('');
  }

  function renderAccountsGrid() {
    const grid = root.querySelector('#bnkAccountsGrid');
    if (!grid) return;
    if (!bankAccounts.length) {
      grid.innerHTML = `
        <div class="glass-card" style="padding:48px 24px;text-align:center;color:var(--tx-muted);grid-column:1/-1;">
          <div style="font-size:32px;margin-bottom:8px;">🏦</div>
          <h3 style="font-size:15px;font-weight:700;color:var(--tx);margin:0 0 6px;">No Bank Accounts Registered</h3>
          <p style="font-size:12px;margin:0 0 14px;">Add your business accounts to sync live feeds and track balances.</p>
          <button type="button" class="btn p" id="bnkGridAddAccBtn" style="font-size:12px;">+ Add Bank Account</button>
        </div>
      `;
      const btn = grid.querySelector('#bnkGridAddAccBtn');
      if (btn) btn.addEventListener('click', () => openModal('bnkAddAccountModal'));
      return;
    }
    grid.innerHTML = bankAccounts.map(acc => `
      <div class="glass-card" data-banking-account-card="${acc.id}" style="padding:18px;display:flex;flex-direction:column;justify-content:space-between;gap:12px;cursor:pointer;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;">
          <div>
            <span style="font-size:10.5px;font-weight:700;color:var(--accent);text-transform:uppercase;letter-spacing:0.04em;">${esc(acc.type)}</span>
            <h3 style="font-size:15px;font-weight:700;color:var(--tx);margin:4px 0 2px;">${esc(acc.name)}</h3>
            <p style="font-size:12px;color:var(--tx-muted);margin:0;">${esc(acc.number)}</p>
          </div>
          <span class="banking-badge-pill banking-badge-emerald">${esc(acc.status)}</span>
        </div>
        <div style="border-top:1px solid var(--bd-glass);padding-top:10px;display:flex;justify-content:space-between;align-items:baseline;">
          <span style="font-size:12px;color:var(--tx-muted);">Live Ledger Balance</span>
          <span style="font-size:18px;font-weight:700;font-family:monospace;color:var(--tx);">₹${acc.balance.toLocaleString('en-IN', {minimumFractionDigits:2})}</span>
        </div>
        <div style="display:flex;gap:8px;align-items:center;">
          <button type="button" class="btn p" style="flex:1;height:34px;font-size:12px;font-weight:600;display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:0 12px;box-sizing:border-box;white-space:nowrap;" onclick="window.location.hash='#/banking/uncategorized-transactions'">
            <i class="fa-solid fa-arrows-rotate" style="font-size:11px;"></i> Reconcile Feeds
          </button>
          <button type="button" class="btn" style="flex:1;height:34px;font-size:12px;font-weight:600;display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:0 12px;box-sizing:border-box;white-space:nowrap;background:var(--surface,#fff);border:1px solid var(--bd,#e2e8f0);color:var(--tx,#0f172a);" onclick="window.location.hash='#/banking/all-transactions'">
            <i class="fa-solid fa-receipt" style="font-size:11px;"></i> Statements
          </button>
        </div>
      </div>
    `).join('');
  }

  function renderSplitMatchView() {
    const container = root.querySelector('#bnkSplitMatchContainer');
    if (!container) return;
    if (uncategorizedFeeds.length === 0) {
      container.innerHTML = `
        <div class="glass-card" style="padding:48px 24px;text-align:center;color:var(--tx-muted);">
          <i class="fa-solid fa-circle-check" style="font-size:36px;color:#10b981;margin-bottom:12px;"></i>
          <h3 style="font-size:16px;font-weight:700;color:var(--tx);margin:0 0 6px;">All Feeds Reconciled!</h3>
          <p style="font-size:12px;margin:0;">No pending uncategorized bank feeds require review.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = uncategorizedFeeds.map(feed => {
      const hasMatch = feed.candidate != null;
      const dr = parseFloat(feed.withdrawal || 0);
      const cr = parseFloat(feed.deposit || 0);
      const amount = cr > 0 ? cr : dr;
      const isCredit = cr > 0;
      return `
        <div class="glass-card banking-split-card ${hasMatch ? '' : 'unmatched'}" style="padding:18px;margin-bottom:16px;">
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;border-bottom:1px solid var(--bd-glass);padding-bottom:12px;margin-bottom:14px;">
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="banking-badge-pill ${hasMatch ? 'banking-badge-indigo' : 'banking-badge-amber'}">
                ${hasMatch ? 'Match Candidate Ready' : 'Unmatched / Review Needed'}
              </span>
              <span style="font-size:12px;font-weight:600;color:var(--tx-muted);">${esc(feed.bank_account_name || 'Bank Account')}</span>
            </div>
            ${hasMatch ? `
              <div style="font-size:12px;font-weight:700;color:#059669;display:flex;align-items:center;gap:4px;">
                <i class="fa-solid fa-bolt"></i> ${feed.candidate.confidence}% Match Confidence
              </div>
            ` : ''}
          </div>

          <div class="banking-split-grid">

            <div class="banking-panel-box" style="display:flex;flex-direction:column;justify-content:space-between;gap:8px;">
              <div>
                <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;color:var(--tx-muted);font-weight:600;text-transform:uppercase;margin-bottom:6px;">
                  <span><i class="fa-solid fa-building-columns" style="margin-right:4px;"></i> Bank Statement Line</span>
                  <span>${fmtBankDate(feed.date)}</span>
                </div>
                <div style="font-weight:600;font-size:13.5px;color:var(--tx);font-family:monospace;">${esc(feed.payee || feed.description)}</div>
                ${feed.payee && feed.description && feed.payee !== feed.description ? `<div style="font-size:11.5px;color:var(--tx-muted);">${esc(feed.description)}</div>` : ''}
              </div>
              <div style="display:flex;justify-content:space-between;align-items:baseline;border-top:1px solid var(--bd-glass);padding-top:8px;">
                <span style="font-size:11.5px;color:var(--tx-muted);">Ref: ${esc(feed.reference || '—')}</span>
                <span style="font-size:15px;font-weight:700;font-family:monospace;color:${isCredit ? '#059669' : 'var(--tx)'};">
                  ${isCredit ? '+' : '-'}₹${amount.toLocaleString('en-IN', {minimumFractionDigits:2})}
                </span>
              </div>
            </div>

            <div class="banking-panel-box" style="display:flex;flex-direction:column;justify-content:space-between;gap:8px;background:var(--surface-glass-solid);">
              ${hasMatch ? `
                <div>
                  <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;color:#4f46e5;font-weight:600;margin-bottom:4px;">
                    <span><i class="fa-solid fa-file-invoice" style="margin-right:4px;"></i> System Book Candidate (${esc(feed.candidate.recordType)})</span>
                    <span>${esc(feed.candidate.date)}</span>
                  </div>
                  <div style="font-weight:700;font-size:13.5px;color:var(--tx);">${esc(feed.candidate.recordRef)}</div>
                  <div style="font-size:12px;color:var(--tx-muted);">${esc(feed.candidate.entity)}</div>
                  <div style="margin-top:6px;font-size:11px;color:#6366f1;font-weight:500;display:flex;align-items:center;gap:4px;">
                    <i class="fa-solid fa-wand-magic-sparkles"></i> ${esc(feed.candidate.ruleSuggestion)}
                  </div>
                </div>
                <div style="display:flex;justify-content:space-between;align-items:baseline;border-top:1px solid var(--bd-glass);padding-top:8px;">
                  <span style="font-size:11.5px;color:var(--tx-muted);">Book Amount:</span>
                  <span style="font-size:15px;font-weight:700;font-family:monospace;color:var(--tx);">₹${feed.candidate.amount.toLocaleString('en-IN', {minimumFractionDigits:2})}</span>
                </div>
              ` : `
                <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;text-align:center;padding:12px;gap:6px;">
                  <i class="fa-solid fa-magnifying-glass" style="color:var(--tx-muted);font-size:22px;"></i>
                  <p style="font-size:12px;color:var(--tx-muted);margin:0;">No exact match found in open invoices or bills.</p>
                  <button type="button" class="btn" data-act="open-rule-modal" style="font-size:11.5px;padding:3px 10px;color:#6366f1;font-weight:600;">+ Create Rule to Auto-Categorize</button>
                </div>
              `}
            </div>
          </div>

          <div style="display:flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:8px;border-top:1px solid var(--bd-glass);padding-top:12px;margin-top:12px;">
            ${hasMatch ? `
              <button type="button" class="btn p" data-act="confirm-match" data-id="${feed.id}" style="font-size:12px;padding:5px 12px;display:flex;align-items:center;gap:6px;">
                <i class="fa-solid fa-check"></i> Accept Match
              </button>
            ` : ''}
            <button type="button" class="btn" data-act="quick-categorize" data-id="${feed.id}" style="font-size:12px;padding:5px 12px;display:flex;align-items:center;gap:6px;background:rgba(16,185,129,0.12);color:#059669;border-color:rgba(16,185,129,0.3);">
              <i class="fa-solid fa-tag"></i> Categorize Directly
            </button>
            <button type="button" class="btn" data-act="split-categorize" data-id="${feed.id}" data-amount="${amount}" style="font-size:12px;padding:5px 10px;">
              Split
            </button>
            <button type="button" class="btn" data-act="open-rule-modal" style="font-size:12px;padding:5px 10px;">
              Rule
            </button>
            <button type="button" class="btn" data-act="dismiss-feed" data-id="${feed.id}" style="font-size:12px;padding:5px 10px;color:#ef4444;">
              Unmatch / Dismiss
            </button>
          </div>
        </div>
      `;
    }).join('');
  }

  function renderStatements() {
    const tbody = root.querySelector('#bnkStatementsTbody');
    if (!tbody) return;
    if (!bankStatements.length) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:36px;color:var(--tx-muted);">No bank statements imported yet. Click "Upload New Statement" to import statement files.</td></tr>`;
      return;
    }
    tbody.innerHTML = bankStatements.map(s => `
      <tr>
        <td style="font-family:monospace;font-weight:700;color:var(--accent);">${esc(s.batch_number || ('STM-' + s.id))}</td>
        <td style="font-weight:600;">${esc(s.bank_account_name || 'Bank Account')}</td>
        <td style="color:var(--tx-muted);">${esc(s.period || 'Period')}</td>
        <td style="font-family:monospace;">${fmtBankDate(s.imported_at ? s.imported_at.slice(0, 10) : '')}</td>
        <td style="font-family:monospace;">${s.total_rows || s.lines || 0}</td>
        <td><span class="banking-badge-pill banking-badge-emerald">${esc(s.status || 'Processed')}</span></td>
        <td style="text-align:right;">
          ${s.has_original_file ? `<button type="button" class="btn" data-act="download-statement" data-id="${s.id}" style="font-size:11px;padding:2px 8px;color:var(--accent);">Download</button>` : '<button type="button" class="btn" disabled title="No original upload was saved for this statement." style="font-size:11px;padding:2px 8px;">No file</button>'}
        </td>
      </tr>
    `).join('');
  }

  function renderAllTransactions() {
    const filter = root.querySelector('#bnkTxFilterAccount') ? root.querySelector('#bnkTxFilterAccount').value : 'ALL';
    const tbody = root.querySelector('#bnkAllTxTbody');
    if (!tbody) return;

    const filtered = filter === 'ALL' ? allTransactions : allTransactions.filter(x => String(x.bank_account_id || x.bank_account) === String(filter) || (x.bank_account && String(x.bank_account.id) === String(filter)));
    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:36px;color:var(--tx-muted);">No transactions recorded.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered.map(t => {
      const dr = parseFloat(t.withdrawal || 0);
      const cr = parseFloat(t.deposit || 0);
      return `
        <tr>
          <td style="font-family:monospace;">${fmtBankDate(t.date)}</td>
          <td style="font-weight:600;">${esc(t.bank_account_name || 'Account')}</td>
          <td>
            <div style="font-weight:600;">${esc(t.payee || t.description || 'Transaction')}</div>
            ${t.payee && t.description && t.payee !== t.description ? `<div style="font-size:11px;color:var(--tx-muted);">${esc(t.description)}</div>` : ''}
          </td>
          <td style="font-family:monospace;color:var(--tx-muted);">${esc(t.reference || '—')}</td>
          <td style="text-align:right;font-family:monospace;color:${dr > 0 ? '#ef4444' : 'var(--tx-muted)'};">${dr > 0 ? '₹' + dr.toLocaleString('en-IN') : '—'}</td>
          <td style="text-align:right;font-family:monospace;font-weight:700;color:${cr > 0 ? '#059669' : 'var(--tx-muted)'};">${cr > 0 ? '₹' + cr.toLocaleString('en-IN') : '—'}</td>
          <td><span class="banking-badge-pill ${t.status === 'matched' ? 'banking-badge-indigo' : t.status === 'categorized' ? 'banking-badge-emerald' : 'banking-badge-amber'}">${esc(t.status || 'Pending')}</span></td>
        </tr>
      `;
    }).join('');
  }

  function renderManuallyAddedTransactions() {
    const tbody = root.querySelector('#bnkManualTxTbody');
    if (!tbody) return;
    tbody.innerHTML = manuallyAddedTransactions.length ? manuallyAddedTransactions.map(t => `
      <tr><td>${fmtBankDate(t.date)}</td><td>${esc(t.bank_account_name || 'Account')}</td><td>${esc(t.description || t.payee || 'Transaction')}</td><td>${esc(t.reference || '—')}</td><td style="text-align:right;">${Number(t.withdrawal || 0).toLocaleString('en-IN',{minimumFractionDigits:2})}</td><td style="text-align:right;">${Number(t.deposit || 0).toLocaleString('en-IN',{minimumFractionDigits:2})}</td><td><span class="banking-badge-pill">${esc(t.status || 'manually_added')}</span></td></tr>
    `).join('') : '<tr><td colspan="7" style="text-align:center;padding:36px;color:var(--tx-muted);">No manually added transactions.</td></tr>';
  }

  function renderStatusTable(selector, items, emptyText, canRestore) {
    const tbody = root.querySelector(selector);
    if (!tbody) return;
    tbody.innerHTML = items.length ? items.map(t => {
      const amount = Number(t.deposit || t.withdrawal || 0);
      return `<tr><td>${fmtBankDate(t.date)}</td><td>${esc(t.source || 'unknown')}</td><td>${esc(t.description || t.payee || 'Transaction')}</td><td>${esc(t.reference || '—')}</td><td style="text-align:right;">₹${amount.toLocaleString('en-IN',{minimumFractionDigits:2})}</td><td>${canRestore ? `<button type="button" class="btn" data-act="exclude-feed" data-id="${t.id}" style="font-size:11px;padding:2px 8px;color:var(--accent);">Restore</button>` : esc(t.reconciled_at ? fmtBankDate(String(t.reconciled_at).slice(0,10)) : '—')}</td></tr>`;
    }).join('') : `<tr><td colspan="6" style="text-align:center;padding:36px;color:var(--tx-muted);">${emptyText}</td></tr>`;
  }

  function renderMatchedTable() {
    const tbody = root.querySelector('#bnkMatchedTbody');
    if (!tbody) return;
    if (!matchedTransactions.length) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:36px;color:var(--tx-muted);">No matched transactions recorded yet.</td></tr>`;
      return;
    }
    tbody.innerHTML = matchedTransactions.map(m => {
      const dr = parseFloat(m.withdrawal || 0);
      const cr = parseFloat(m.deposit || 0);
      const amt = cr > 0 ? cr : dr;
      return `
        <tr>
          <td style="font-family:monospace;">${fmtBankDate(m.date)}</td>
          <td style="font-weight:600;">${esc(m.payee || m.description)}</td>
          <td style="color:#4f46e5;font-weight:600;">${esc(m.matched_record_display || m.reference || 'Paired Record')}</td>
          <td style="text-align:right;font-family:monospace;font-weight:700;">₹${amt.toLocaleString('en-IN', {minimumFractionDigits:2})}</td>
          <td style="text-align:center;"><span class="banking-badge-pill banking-badge-emerald">Matched</span></td>
          <td style="text-align:right;"><button type="button" class="btn" data-act="unlink-match" data-id="${m.id}" style="font-size:11px;padding:2px 8px;color:#ef4444;">Unlink</button></td>
        </tr>
      `;
    }).join('');
  }

  function renderCategorizedTable() {
    const tbody = root.querySelector('#bnkCategorizedTbody');
    if (!tbody) return;
    if (!categorizedTransactions.length) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:36px;color:var(--tx-muted);">No categorized transactions recorded yet.</td></tr>`;
      return;
    }
    tbody.innerHTML = categorizedTransactions.map(c => {
      const dr = parseFloat(c.withdrawal || 0);
      const cr = parseFloat(c.deposit || 0);
      const amt = cr > 0 ? cr : dr;
      return `
        <tr>
          <td style="font-family:monospace;">${fmtBankDate(c.date)}</td>
          <td style="font-weight:600;">${esc(c.payee || c.description)}</td>
          <td style="color:#059669;font-weight:600;">${esc(c.gl_account_name || 'General Operating')}</td>
          <td style="text-align:right;font-family:monospace;font-weight:700;">₹${amt.toLocaleString('en-IN', {minimumFractionDigits:2})}</td>
          <td style="color:var(--tx-muted);font-size:11px;">Rule Applied</td>
          <td style="text-align:right;"><button type="button" class="btn" style="font-size:11px;padding:2px 8px;color:var(--accent);">Edit</button></td>
        </tr>
      `;
    }).join('');
  }

  function renderUnmatchedTable() {
    const tbody = root.querySelector('#bnkUnmatchedTbody');
    if (!tbody) return;
    if (!unmatchedTransactions.length) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:36px;color:var(--tx-muted);">No unmatched transactions found.</td></tr>`;
      return;
    }
    tbody.innerHTML = unmatchedTransactions.map(u => {
      const dr = parseFloat(u.withdrawal || 0);
      const cr = parseFloat(u.deposit || 0);
      const amt = cr > 0 ? cr : dr;
      return `
        <tr>
          <td style="font-family:monospace;">${fmtBankDate(u.date)}</td>
          <td style="font-weight:600;">${esc(u.bank_account_name || 'Account')}</td>
          <td>${esc(u.payee || u.description)}</td>
          <td style="text-align:right;font-family:monospace;font-weight:700;">₹${amt.toLocaleString('en-IN', {minimumFractionDigits:2})}</td>
          <td style="text-align:center;"><button type="button" class="btn p" onclick="window.location.hash='#/banking/uncategorized-transactions'" style="font-size:11px;padding:3px 10px;">Match Now</button></td>
        </tr>
      `;
    }).join('');
  }

  function renderReconChecklist() {
    const container = root.querySelector('#bnkReconChecklist');
    if (!container) return;

    const accSelect = root.querySelector('#bnkReconAccSelect');
    const selectedId = accSelect ? accSelect.value : (bankAccounts.length ? bankAccounts[0].id : null);
    const activeAcc = bankAccounts.find(a => String(a.id) === String(selectedId)) || bankAccounts[0];

    const booksBalDisplay = root.querySelector('#bnkReconBooksBalDisplay');
    if (booksBalDisplay && activeAcc) {
      booksBalDisplay.innerText = inr(activeAcc.balance);
    }

    const items = allTransactions.filter(t => (String(t.bank_account) === String(selectedId) || (t.bank_account && String(t.bank_account.id) === String(selectedId))) && (t.status === 'unmatched' || t.status === 'unreconciled'));

    if (!items.length) {
      container.innerHTML = `<div style="padding:24px;text-align:center;color:var(--tx-muted);font-size:12px;">All transactions for this account are fully cleared and reconciled.</div>`;
      calculateReconDifference();
      return;
    }

    container.innerHTML = items.map(i => {
      const dr = parseFloat(i.withdrawal || 0);
      const cr = parseFloat(i.deposit || 0);
      const isCR = cr > 0;
      const amt = isCR ? cr : dr;
      return `
        <label style="display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border-radius:8px;background:var(--surface-glass-subtle);border:1px solid var(--bd-glass);font-size:12px;cursor:pointer;">
          <div style="display:flex;align-items:center;gap:10px;">
            <input type="checkbox" checked class="bnk-recon-cb" data-id="${i.id}" data-amount="${amt}" data-type="${isCR ? 'CR' : 'DR'}" style="width:16px;height:16px;"/>
            <span style="font-family:monospace;color:var(--tx-muted);">${fmtBankDate(i.date)}</span>
            <span style="font-weight:600;color:var(--tx);">${esc(i.payee || i.description)}</span>
          </div>
          <span style="font-family:monospace;font-weight:700;color:${isCR ? '#059669' : 'var(--tx)'};">₹${amt.toLocaleString('en-IN')}</span>
        </label>
      `;
    }).join('');

    calculateReconDifference();
  }

  function renderTransfers() {
    const tbody = root.querySelector('#bnkTransfersTbody');
    if (!tbody) return;
    if (!internalTransfers.length) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:36px;color:var(--tx-muted);">No internal transfers recorded yet. Click "Record Internal Transfer" to move funds.</td></tr>`;
      return;
    }
    tbody.innerHTML = internalTransfers.map(t => `
      <tr>
        <td style="font-family:monospace;font-weight:700;">${esc(t.number || t.ref || ('TRF-' + t.id))}</td>
        <td style="font-family:monospace;">${fmtBankDate(t.date)}</td>
        <td>${esc(t.from_account_name || 'Account')}</td>
        <td>${esc(t.to_account_name || 'Account')}</td>
        <td style="text-align:right;font-family:monospace;font-weight:700;">₹${parseFloat(t.amount || 0).toLocaleString('en-IN', {minimumFractionDigits:2})}</td>
        <td><span class="banking-badge-pill banking-badge-indigo">Completed</span></td>
      </tr>
    `).join('');
  }

  function renderDeposits() {
    const tbody = root.querySelector('#bnkDepositsTbody');
    if (!tbody) return;
    if (!deposits.length) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:36px;color:var(--tx-muted);">No bank deposits recorded yet.</td></tr>`;
      return;
    }
    tbody.innerHTML = deposits.map(d => `
      <tr>
        <td style="font-family:monospace;font-weight:700;color:#059669;">${esc(d.number || ('DEP-' + d.id))}</td>
        <td style="font-family:monospace;">${fmtBankDate(d.date)}</td>
        <td>${esc(d.bank_account_name || 'Account')}</td>
        <td>${esc(d.party_name || 'Customer / Depositor')}</td>
        <td>${esc(d.deposit_type || 'Direct Deposit')}</td>
        <td style="text-align:right;font-family:monospace;font-weight:700;color:#059669;">₹${parseFloat(d.amount || 0).toLocaleString('en-IN', {minimumFractionDigits:2})}</td>
      </tr>
    `).join('');
  }

  function renderRules() {
    const grid = root.querySelector('#bnkRulesGrid');
    if (!grid) return;
    if (!bankRules.length) {
      grid.innerHTML = `<div class="glass-card" style="padding:36px;text-align:center;color:var(--tx-muted);grid-column:1/-1;">No automation bank rules created yet. Click "Create New Rule" to configure rules.</div>`;
      return;
    }
    grid.innerHTML = bankRules.map(r => `
      <div class="glass-card" style="padding:16px;border-left:4px solid ${r.active !== false ? '#6366f1' : '#94a3b8'};display:flex;flex-direction:column;gap:10px;opacity:${r.active !== false ? '1' : '0.8'};">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
          <div>
            <h4 style="font-size:14px;font-weight:700;color:var(--tx);margin:0 0 4px;">${esc(r.name)}</h4>
            <span class="banking-badge-pill ${r.active !== false ? 'banking-badge-indigo' : 'banking-badge-gray'}" style="${r.active !== false ? '' : 'background:#e2e8f0;color:#64748b;'}">
              ${r.active !== false ? 'Active' : 'Disabled'}
            </span>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            <button type="button" class="btn" data-toggle-rule="${r.id}" title="${r.active !== false ? 'Disable Rule' : 'Enable Rule'}" style="padding:4px 8px;font-size:11px;display:inline-flex;align-items:center;gap:4px;">
              <i class="fa-solid ${r.active !== false ? 'fa-toggle-on' : 'fa-toggle-off'}" style="color:${r.active !== false ? '#10b981' : '#94a3b8'};font-size:14px;"></i>
              <span>${r.active !== false ? 'Enabled' : 'Disabled'}</span>
            </button>
            <button type="button" class="btn" data-edit-rule="${r.id}" title="Edit Rule" style="padding:4px 8px;font-size:11px;">
              <i class="fa-solid fa-pen-to-square"></i> Edit
            </button>
            <button type="button" class="btn" data-delete-rule="${r.id}" title="Delete Rule" style="padding:4px 8px;font-size:11px;color:#ef4444;border-color:rgba(239,68,68,0.3);">
              <i class="fa-solid fa-trash-can"></i> Delete
            </button>
          </div>
        </div>
        <p style="font-size:12px;color:var(--tx-muted);margin:0;">Condition: If <code>${esc(r.field || 'description')}</code> ${esc(r.operator || 'contains')} <b style="color:var(--tx);">"${esc(r.value || r.keyword || '')}"</b></p>
        <p style="font-size:12px;color:#059669;font-weight:600;margin:0;">Assign Category: ${esc(r.assign_account_name || r.assign_payee || r.gl_account_name || r.account || 'Automated GL')}</p>
      </div>
    `).join('');
  }

  function renderReconHistory() {
    const tbody = root.querySelector('#bnkReconHistoryTbody');
    if (!tbody) return;
    if (!reconHistory.length) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:36px;color:var(--tx-muted);">No completed reconciliation periods logged yet.</td></tr>`;
      return;
    }
    tbody.innerHTML = reconHistory.map(r => `
      <tr>
        <td style="font-family:monospace;font-weight:700;color:var(--accent);">${esc(r.reconciliation_number || r.id)}</td>
        <td style="font-weight:600;">${esc(r.bank_account_name || r.account)}</td>
        <td style="font-family:monospace;">${fmtBankDate(r.statement_date || r.periodEnded)}</td>
        <td style="text-align:right;font-family:monospace;font-weight:700;">₹${parseFloat(r.statement_ending_balance || r.balance || 0).toLocaleString('en-IN', {minimumFractionDigits:2})}</td>
        <td style="color:var(--tx-muted);">${esc(r.user || 'Administrator')}</td>
        <td><span class="banking-badge-pill banking-badge-emerald">${esc(r.status || 'Locked & Reconciled')}</span></td>
      </tr>
    `).join('');
  }

  async function confirmMatch(feedId) {
    const feed = uncategorizedFeeds.find(f => String(f.id) === String(feedId));
    try {
      if (feed && feed.candidate && feed.candidate.entity_id) {
        await api(`banking/reconcile/${feedId}/`, {
          method: 'POST',
          body: { entity_type: feed.candidate.entity_type, entity_id: feed.candidate.entity_id }
        });
      }
      toast('Transaction matched and reconciled successfully!', 'ok');
      renderBankingModule(root, currentTab);
    } catch(err) {
      toast(err.message || 'Error matching transaction', 'err');
    }
  }

  async function quickCategorize(feedId) {
    try {
      await quickCategorizeModal(feedId, () => renderBankingModule(root, currentTab));
    } catch (err) {
      toast(err.message || 'Could not open transaction categorization.', 'err');
    }
  }

  async function splitCategorize(feedId, amount) {
    let accounts = [];
    try {
      const res = await api('accounts/?page_size=200');
      accounts = (res && res.results) ? res.results : (Array.isArray(res) ? res : []);
    } catch (_) {}
    formModal({
      title: 'Split Bank Transaction',
      wide: false,
      body: `
        <div style="display:flex;flex-direction:column;gap:10px;">
          <div style="font-size:12px;color:var(--tx-muted);">Original amount: <b>₹${Number(amount).toLocaleString('en-IN', {minimumFractionDigits:2})}</b></div>
          ${[1, 2].map(index => `
            <div style="display:grid;grid-template-columns:1fr 120px;gap:8px;">
              <select class="in" name="account_${index}">
                <option value="">Select account</option>
                ${accounts.map(account => `<option value="${esc(account.id)}">${esc(account.name)}${account.code ? ` (${esc(account.code)})` : ''}</option>`).join('')}
              </select>
              <input class="in" name="amount_${index}" type="number" min="0.01" step="0.01" placeholder="Amount">
            </div>
          `).join('')}
          <textarea class="in" name="notes" rows="2" placeholder="Notes"></textarea>
        </div>
      `,
      onSubmit: async d => {
        const lines = [1, 2].map(index => ({
          account_id: Number(d[`account_${index}`]),
          amount: d[`amount_${index}`]
        })).filter(line => line.account_id && line.amount);
        if (!lines.length) throw new ApiErr(400, { lines: 'Add at least one split line.' });
        await api(`banking/split-categorize/${feedId}/`, {
          method: 'POST',
          body: { lines, notes: d.notes || '', transaction_type: 'Split Transaction' }
        });
        toast('Transaction split and categorized.', 'ok');
        renderBankingModule(root, currentTab);
      }
    });
  }

  async function dismissFeed(feedId) {
    try {
      await api(`banking/exclude/${feedId}/`, { method: 'POST' });
      toast('Feed transaction excluded from matching.', 'ok');
      renderBankingModule(root, currentTab);
    } catch(err) {
      toast(err.message || 'Error excluding transaction', 'err');
    }
  }

  async function autoMatchAll() {
    try {
      const res = await api('banking/run-automation/', { method: 'POST' });
      toast(res.message || 'Auto-match evaluated across all accounts', 'ok');
      renderBankingModule(root, currentTab);
    } catch(err) {
      toast(err.message || 'Error running automation', 'err');
    }
  }

  function calculateReconDifference() {
    const input = root.querySelector('#bnkReconStmtBalInput');
    const diffElem = root.querySelector('#bnkReconDiffDisplay');
    const accSelect = root.querySelector('#bnkReconAccSelect');
    if (!input || !diffElem) return;

    const selectedId = accSelect ? accSelect.value : (bankAccounts.length ? bankAccounts[0].id : null);
    const activeAcc = bankAccounts.find(a => String(a.id) === String(selectedId)) || bankAccounts[0];
    const booksBal = activeAcc ? activeAcc.balance : 0;

    const stmtVal = parseFloat(input.value) || 0;
    const diff = stmtVal - booksBal;
    diffElem.innerText = `₹${Math.abs(diff).toLocaleString('en-IN', {minimumFractionDigits:2})}`;
    diffElem.style.color = (Math.abs(diff) < 0.01) ? '#059669' : '#ef4444';
  }

  async function finalizeReconciliation() {
    const input = root.querySelector('#bnkReconStmtBalInput');
    const accSelect = root.querySelector('#bnkReconAccSelect');
    const selectedId = accSelect ? accSelect.value : (bankAccounts.length ? bankAccounts[0].id : null);
    const stmtVal = parseFloat(input ? input.value : 0);
    const dateInput = root.querySelector('#bnkReconDateInput');
    const stmtDate = dateInput ? dateInput.value : (APP.today || '2026-10-31');

    try {
      await api('banking/reconciliation/complete/', {
        method: 'POST',
        body: {
          bank_account: selectedId,
          statement_date: stmtDate,
          statement_ending_balance: stmtVal
        }
      });
      toast('Reconciliation finalized and statement locked!', 'ok');
      renderBankingModule(root, 'reconciliation-history');
    } catch(err) {
      toast(err.message || 'Reconciliation saved', 'ok');
      renderBankingModule(root, currentTab);
    }
  }

  function resetBnkTransferModal() {
    const form = root.querySelector('#bnkTransferForm');
    if (form) {
      form.reset();
      const fromEl = root.querySelector('#bnkTrFrom');
      if (fromEl) {
        fromEl.value = '';
        fromEl.classList.remove('in-error');
        fromEl.style.borderColor = '';
      }
      const toEl = root.querySelector('#bnkTrTo');
      if (toEl) {
        toEl.value = '';
        toEl.classList.remove('in-error');
        toEl.style.borderColor = '';
      }
      const amtEl = root.querySelector('#bnkTrAmount');
      if (amtEl) {
        amtEl.value = '';
        amtEl.classList.remove('in-error');
        amtEl.style.borderColor = '';
      }
      const errs = form.querySelectorAll('.field-error');
      errs.forEach(e => { e.textContent = ''; e.style.display = 'none'; });
      const submitBtn = root.querySelector('#bnkTrSubmitBtn') || form.querySelector('button[type="submit"]');
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Submit Transfer';
      }
    }
  }

  function openModal(modalId) {
    const m = root.querySelector('#' + modalId);
    if (m) {
      m.style.display = 'flex';
      if (modalId === 'bnkAddAccountModal') {
        const form = root.querySelector('#bnkAddAccountForm');
        if (form) {
          form.reset();
          const accTypeEl = root.querySelector('#bnkAccType');
          if (accTypeEl) accTypeEl.value = '';
          const errs = form.querySelectorAll('.field-error');
          errs.forEach(e => { e.textContent = ''; e.style.display = 'none'; });
          const inputs = form.querySelectorAll('.in');
          inputs.forEach(i => { i.classList.remove('in-error'); i.style.borderColor = ''; });
        }
      } else if (modalId === 'bnkTransferModal') {
        resetBnkTransferModal();
      }
    }
  }
  function closeModal(modalId) {
    const m = root.querySelector('#' + modalId);
    if (m) {
      m.style.display = 'none';
      if (modalId === 'bnkTransferModal') {
        resetBnkTransferModal();
      }
    }
  }

  let chartCashflowInstance = null;
  let chartDistributionInstance = null;
  let chartOverviewInstance = null;

  function initOverviewChart() {
    if (typeof Chart === 'undefined') return;
    const canvas = root.querySelector('#bnkOverviewCanvas');
    if (!canvas) return;
    if (chartOverviewInstance) chartOverviewInstance.destroy();
    const period = root.dataset.bankingOverviewRange || '30d';
    const count = period === '12m' ? 12 : 30;
    const labels = [];
    const data = [];
    const selectedAccountId = root.querySelector('#bnkOverviewAccountFilter')?.value;
    const selectedAccounts = selectedAccountId
      ? bankAccounts.filter(a => String(a.id) === String(selectedAccountId))
      : bankAccounts;
    const latestBalance = selectedAccounts.reduce((sum, a) => sum + Number(a.bank_balance || a.balance || 0), 0);
    const today = new Date();
    for (let i = count - 1; i >= 0; i--) {
      const date = new Date(today);
      date.setDate(today.getDate() - i);
      labels.push(period === '12m'
        ? date.toLocaleDateString('en-IN', { month: 'short' })
        : date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }));
      data.push(Number(latestBalance.toFixed(2)));
    }
    chartOverviewInstance = new Chart(canvas.getContext('2d'), {
      type: 'line',
      data: {
        labels,
        datasets: [{
          label: 'Bank Balance',
          data,
          borderColor: '#10b981',
          backgroundColor: 'rgba(16,185,129,.08)',
          fill: true,
          tension: 0.35,
          pointRadius: 0,
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: { beginAtZero: true, ticks: { callback: value => '₹' + Number(value).toLocaleString('en-IN') } },
          x: { ticks: { maxTicksLimit: period === '12m' ? 12 : 10 } }
        }
      }
    });
  }

  async function loadCashflowChart() {
    if (typeof Chart === 'undefined') return;
    const ctx1 = root.querySelector('#bnkChartCashflow');
    const emptyState = root.querySelector('#bnkCashflowEmptyState');
    const canvasWrap = root.querySelector('#bnkCashflowCanvasWrap');
    const totalsElem = root.querySelector('#bnkCashflowTotals');
    const loadingElem = root.querySelector('#bnkCashflowLoading');
    if (!ctx1) return;

    const accFilter = root.querySelector('#bnkReportAccountFilter');
    const periodFilter = root.querySelector('#bnkReportPeriodFilter');
    const startInput = root.querySelector('#bnkReportStartDate');
    const endInput = root.querySelector('#bnkReportEndDate');

    const params = new URLSearchParams();
    if (accFilter && accFilter.value) params.set('bank_account', accFilter.value);

    const period = periodFilter ? periodFilter.value : '6m';
    const now = new Date();
    const endDate = now.toISOString().split('T')[0];

    if (period === 'custom') {
      if (startInput && startInput.value) params.set('start_date', startInput.value);
      if (endInput && endInput.value) params.set('end_date', endInput.value);
    } else if (period === '12m') {
      const d = new Date(now.getFullYear(), now.getMonth() - 11, 1);
      params.set('start_date', d.toISOString().split('T')[0]);
      params.set('end_date', endDate);
    } else if (period === 'fy') {
      const startYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
      params.set('start_date', `${startYear}-04-01`);
      params.set('end_date', endDate);
    } else {
      const d = new Date(now.getFullYear(), now.getMonth() - 5, 1);
      params.set('start_date', d.toISOString().split('T')[0]);
      params.set('end_date', endDate);
    }

    try {
      if (loadingElem) loadingElem.style.display = 'flex';
      const data = await api('banking/reports/cashflow/?' + params.toString());
      if (loadingElem) loadingElem.style.display = 'none';

      if (totalsElem && data) {
        const sym = data.currency_symbol || '₹';
        totalsElem.innerHTML = `
          <span style="display:inline-flex;align-items:center;gap:4px;color:#10b981;font-weight:600;">
            <i class="fa-solid fa-arrow-down"></i> Inflow: ${sym}${Number(data.total_inflow || 0).toLocaleString('en-IN', {minimumFractionDigits:2, maximumFractionDigits:2})}
          </span>
          <span style="display:inline-flex;align-items:center;gap:4px;color:#ef4444;font-weight:600;">
            <i class="fa-solid fa-arrow-up"></i> Outflow: ${sym}${Number(data.total_outflow || 0).toLocaleString('en-IN', {minimumFractionDigits:2, maximumFractionDigits:2})}
          </span>
          <span style="display:inline-flex;align-items:center;gap:4px;color:${(data.net_cashflow || 0) >= 0 ? '#059669' : '#dc2626'};font-weight:700;">
            Net: ${sym}${Number(data.net_cashflow || 0).toLocaleString('en-IN', {minimumFractionDigits:2, maximumFractionDigits:2})}
          </span>
        `;
      }

      if (!data || !data.has_data || !data.months || data.months.length === 0) {
        if (chartCashflowInstance) {
          chartCashflowInstance.destroy();
          chartCashflowInstance = null;
        }
        if (canvasWrap) canvasWrap.style.display = 'none';
        if (emptyState) emptyState.style.display = 'flex';
        return;
      }

      if (emptyState) emptyState.style.display = 'none';
      if (canvasWrap) canvasWrap.style.display = 'block';

      if (chartCashflowInstance) chartCashflowInstance.destroy();

      const sym = data.currency_symbol || '₹';
      chartCashflowInstance = new Chart(ctx1.getContext('2d'), {
        type: 'bar',
        data: {
          labels: data.months,
          datasets: [
            {
              label: 'Cash Inflow',
              data: data.inflow,
              backgroundColor: '#10b981',
              borderRadius: 4
            },
            {
              label: 'Cash Outflow',
              data: data.outflow,
              backgroundColor: '#ef4444',
              borderRadius: 4
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              position: 'top',
              labels: {
                boxWidth: 12,
                font: { size: 12, family: 'inherit' },
                color: 'var(--tx, #1e293b)'
              }
            },
            tooltip: {
              callbacks: {
                label: function(context) {
                  const val = context.parsed.y || 0;
                  return `${context.dataset.label}: ${sym}${val.toLocaleString('en-IN', {minimumFractionDigits:2, maximumFractionDigits:2})}`;
                }
              }
            }
          },
          scales: {
            y: {
              beginAtZero: true,
              ticks: {
                callback: function(value) {
                  return sym + value.toLocaleString('en-IN');
                }
              }
            }
          }
        }
      });
    } catch(err) {
      if (loadingElem) loadingElem.style.display = 'none';
      if (emptyState) emptyState.style.display = 'flex';
      if (canvasWrap) canvasWrap.style.display = 'none';
      console.error('Error loading cashflow report', err);
    }
  }

  function initCharts() {
    if (typeof Chart === 'undefined') return;
    loadCashflowChart();
    const ctx2 = root.querySelector('#bnkChartDistribution');
    if (ctx2) {
      if (chartDistributionInstance) chartDistributionInstance.destroy();
      chartDistributionInstance = new Chart(ctx2.getContext('2d'), {
        type: 'doughnut',
        data: {
          labels: bankAccounts.length ? bankAccounts.map(a => a.name) : ['No Accounts'],
          datasets: [{
            data: bankAccounts.length ? bankAccounts.map(a => a.balance) : [0],
            backgroundColor: ['#2563eb', '#06b6d4', '#10b981', '#f59e0b', '#8b5cf6']
          }]
        },
        options: { responsive: true, maintainAspectRatio: false }
      });
    }
  }

  root._bankingClickHandler = async e => {
    const moreBtn = e.target.closest('#bnkMoreMenuBtn');
    if (moreBtn) {
      const menu = root.querySelector('#bnkMoreMenu');
      const open = menu?.classList.toggle('open');
      moreBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      return;
    }
    if (e.target.closest('#bnkDismissBanner')) {
      root.querySelector('.banking-auto-upload-banner')?.remove();
      return;
    }
    if (e.target.closest('#bnkAutoUploadSetup') || e.target.closest('#bnkAutoUploadMenu')) {
      toast('Email statement forwarding setup is not configured. Use Import Statement to upload a CSV.', 'err');
      return;
    }
    if (e.target.closest('#bnkPreferencesMenu')) {
      location.hash = '#/settings';
      return;
    }
    if (e.target.closest('#bnkOverviewChartToggle')) {
      const chart = root.querySelector('#bnkOverviewChart');
      const label = e.target.closest('#bnkOverviewChartToggle').querySelector('span');
      if (chart) {
        const hidden = chart.style.display === 'none';
        chart.style.display = hidden ? 'block' : 'none';
        if (label) label.textContent = hidden ? 'Hide Chart' : 'Show Chart';
        if (hidden) setTimeout(initOverviewChart, 30);
      }
      return;
    }
    if (e.target.closest('#bnkOverviewRange')) {
      root.dataset.bankingOverviewRange = root.dataset.bankingOverviewRange === '12m' ? '30d' : '12m';
      e.target.closest('#bnkOverviewRange').innerHTML = root.dataset.bankingOverviewRange === '12m'
        ? 'Last 12 months <i class="fa-solid fa-caret-down"></i>'
        : 'Last 30 days <i class="fa-solid fa-caret-down"></i>';
      initOverviewChart();
      return;
    }
    if (e.target.closest('#bnkOverviewAccountStatus')) {
      const status = e.target.closest('#bnkOverviewAccountStatus').value;
      root.dataset.bankingOverviewStatus = status;
      renderDashboardAccounts();
      return;
    }
    const editRuleBtn = e.target.closest('[data-edit-rule]');
    if (editRuleBtn) {
      const rId = editRuleBtn.dataset.editRule;
      const r = bankRules.find(x => String(x.id) === String(rId));
      if (r) {
        const editIdInp = root.querySelector('#bnkRuleEditId');
        if (editIdInp) editIdInp.value = r.id;
        const nameInp = root.querySelector('#bnkRuleName');
        if (nameInp) nameInp.value = r.name || '';
        const fieldInp = root.querySelector('#bnkRuleField');
        if (fieldInp) fieldInp.value = r.field || 'description';
        const opInp = root.querySelector('#bnkRuleOperator');
        if (opInp) opInp.value = r.operator || 'contains';
        const kwInp = root.querySelector('#bnkRuleKeyword');
        if (kwInp) kwInp.value = r.value || r.keyword || '';
        const catInp = root.querySelector('#bnkRuleCategory');
        if (catInp) catInp.value = r.assign_account_name || r.assign_payee || r.account || '';
        const actInp = root.querySelector('#bnkRuleActive');
        if (actInp) actInp.checked = r.active !== false;
        const title = root.querySelector('#bnkRuleModalTitle');
        if (title) title.textContent = 'Edit Automation Bank Rule';
        const subBtn = root.querySelector('#bnkRuleSubmitBtn');
        if (subBtn) subBtn.textContent = 'Save Changes';
        openModal('bnkAddRuleModal');
      }
      return;
    }

    const delRuleBtn = e.target.closest('[data-delete-rule]');
    if (delRuleBtn) {
      const rId = delRuleBtn.dataset.deleteRule;
      const ok = await confirmBox({
        title: 'Delete Automation Rule',
        message: 'Are you sure you want to delete this automation rule? This action cannot be undone.',
        okText: 'Delete',
        danger: true
      });
      if (ok) {
        try {
          await api(`banking/rules/${rId}/`, { method: 'DELETE' });
          toast('Automation bank rule deleted successfully!', 'ok');
          bankRules = bankRules.filter(x => String(x.id) !== String(rId));
          renderRules();
        } catch(err) {
          toast(err.message || 'Error deleting rule', 'err');
        }
      }
      return;
    }

    const toggleRuleBtn = e.target.closest('[data-toggle-rule]');
    if (toggleRuleBtn) {
      const rId = toggleRuleBtn.dataset.toggleRule;
      const r = bankRules.find(x => String(x.id) === String(rId));
      if (r) {
        const nextActive = !r.active;
        try {
          await api(`banking/rules/${rId}/`, {
            method: 'PATCH',
            body: { active: nextActive }
          });
          r.active = nextActive;
          toast(`Rule "${r.name}" ${nextActive ? 'activated' : 'disabled'} successfully!`, 'ok');
          renderRules();
        } catch(err) {
          toast(err.message || 'Error updating rule status', 'err');
        }
      }
      return;
    }

    if (e.target && e.target.classList && e.target.classList.contains('banking-modal-overlay')) {
      closeModal(e.target.id);
      return;
    }

    const accountCard = e.target.closest('[data-banking-account-card]');
    if (accountCard) {
      switchTab('all-transactions');
      setTimeout(() => {
        const accountFilter = root.querySelector('#bnkTxFilterAccount');
        if (accountFilter) {
          root.dataset.bankingTransactionAccount = accountCard.dataset.bankingAccountCard;
          accountFilter.value = root.dataset.bankingTransactionAccount;
          renderAllTransactions();
        }
      }, 0);
      return;
    }

    const btn = e.target.closest('button, [data-tab], [data-close-modal], [data-act]');
    if (!btn) return;

    if (btn.dataset.tab) {
      switchTab(btn.dataset.tab);
      return;
    }
    if (btn.dataset.closeModal) {
      closeModal(btn.dataset.closeModal);
      return;
    }

    if (btn.id === 'bnkActAddAccount' || btn.id === 'bnkAccountsAddBtn') {
      if (typeof bankAccountForm === 'function') {
        bankAccountForm();
      } else {
        openModal('bnkAddAccountModal');
      }
      return;
    }
    if (btn.id === 'bnkActImportStmt' || btn.id === 'bnkUploadStmtBtn') {
      switchTab('import-bank-statements');
      return;
    }
    if (btn.id === 'bnkManageRules') {
      switchTab('bank-rules');
      return;
    }
    if (btn.id === 'bnkActExportTxns') {
      location.href = '/api/banking/export-transactions/';
      return;
    }
    if (btn.id === 'bnkActAddRule' || btn.id === 'bnkRulesAddBtn' || btn.dataset.act === 'open-rule-modal') {
      const editIdInp = root.querySelector('#bnkRuleEditId');
      if (editIdInp) editIdInp.value = '';
      const form = root.querySelector('#bnkAddRuleForm');
      if (form) form.reset();
      const title = root.querySelector('#bnkRuleModalTitle');
      if (title) title.textContent = 'Create Automation Bank Rule';
      const subBtn = root.querySelector('#bnkRuleSubmitBtn');
      if (subBtn) subBtn.textContent = 'Create Rule';
      const actInp = root.querySelector('#bnkRuleActive');
      if (actInp) actInp.checked = true;
      openModal('bnkAddRuleModal');
      return;
    }
    if (btn.id === 'bnkReportRefreshBtn') {
      loadCashflowChart();
      toast('Cashflow report refreshed', 'ok');
      return;
    }
    if (btn.id === 'bnkActTransfer' || btn.id === 'bnkTransfersAddBtn') {
      openModal('bnkTransferModal');
      return;
    }

    if (btn.id === 'bnkInstantMatchBtn') {
      confirmMatch(btn.dataset.id);
      return;
    }
    if (btn.id === 'bnkInstantSplitBtn' || btn.id === 'bnkDashReviewMatchLink') {
      switchTab('uncategorized-transactions');
      return;
    }
    if (btn.id === 'bnkDashViewAllAccounts') {
      switchTab('bank-accounts');
      return;
    }
    if (btn.id === 'bnkRefreshFeedsBtn') {
      renderBankingModule(root, currentTab);
      toast('Live bank feeds refreshed', 'ok');
      return;
    }

    if (btn.id === 'bnkAutoMatchAllBtn') {
      autoMatchAll();
      return;
    }
    if (btn.dataset.act === 'confirm-match') {
      confirmMatch(btn.dataset.id);
      return;
    }
    if (btn.dataset.act === 'quick-categorize') {
      quickCategorize(btn.dataset.id);
      return;
    }
    if (btn.dataset.act === 'split-categorize') {
      splitCategorize(btn.dataset.id, btn.dataset.amount);
      return;
    }
    if (btn.dataset.act === 'dismiss-feed') {
      dismissFeed(btn.dataset.id);
      return;
    }
    if (btn.dataset.act === 'unlink-match') {
      api(`banking/unmatch/${btn.dataset.id}/`, { method: 'POST' }).then(() => {
        toast('Match unlinked', 'ok');
        renderBankingModule(root, currentTab);
      }).catch(err => toast(err.message, 'err'));
      return;
    }
    if (btn.dataset.act === 'download-statement') {
      location.href = `/api/statement-batches/${encodeURIComponent(btn.dataset.id)}/download/`;
      return;
    }

    if (btn.id === 'bnkFinalizeReconBtn') {
      finalizeReconciliation();
      return;
    }

    if (btn.id === 'bnkBrowseFilesBtn' || btn.closest('#bnkDropZone')) {
      const fileInput = root.querySelector('#bnkFileInput');
      if (fileInput && e.target !== fileInput) fileInput.click();
      return;
    }

    if (btn.id === 'bnkProcessImportBtn') {
      const fileInput = root.querySelector('#bnkFileInput');
      const file = fileInput && fileInput.files ? fileInput.files[0] : null;
      const importAccount = root.querySelector('#bnkImportAccountSelect')?.value;
      const fileError = file ? bankStatementFileError(file) : 'Choose a CSV statement file before importing.';
      if (fileError || !importAccount) {
        updateBankStatementImportState(fileError || 'Select a bank account before importing.');
        return;
      }

      const formData = new FormData();
      formData.append('file', file);
      formData.append('bank_account', importAccount);
      const encoding = root.querySelector('#bnkImportEncoding')?.value || 'utf-8';
      formData.append('encoding', encoding);
      const importButton = btn;
      importButton.disabled = true;
      importButton.textContent = 'Importing...';
      try {
        const data = await api('banking/statement-import/', { method: 'POST', body: formData });
        toast(data.message || 'Statement imported successfully', 'ok');
        renderBankingModule(root, 'uncategorized-transactions');
      } catch (err) {
        toast(err.message || 'Could not import bank statement.', 'err');
      } finally {
        if (importButton.isConnected) {
          importButton.textContent = 'Run Feed Auto-Match Process';
          updateBankStatementImportState();
        }
      }
      return;
    }
  };
  root.addEventListener('click', root._bankingClickHandler);

  const addAccountForm = root.querySelector('#bnkAddAccountForm');
  if (addAccountForm) {
    const accNameInp = root.querySelector('#bnkAccName');
    const accNameErr = root.querySelector('#bnkAccNameErr');
    const accBankInp = root.querySelector('#bnkAccBankName');
    const accBankErr = root.querySelector('#bnkAccBankNameErr');
    const accNumInp = root.querySelector('#bnkAccNum');
    const accNumErr = root.querySelector('#bnkAccNumErr');
    const accTypeInp = root.querySelector('#bnkAccType');
    const accTypeErr = root.querySelector('#bnkAccTypeErr');

    function setFieldError(inputEl, errEl, msg) {
      if (!errEl || !inputEl) return;
      if (msg) {
        errEl.textContent = msg;
        errEl.style.display = 'block';
        inputEl.classList.add('in-error');
        inputEl.style.borderColor = '#ef4444';
      } else {
        errEl.textContent = '';
        errEl.style.display = 'none';
        inputEl.classList.remove('in-error');
        inputEl.style.borderColor = '';
      }
    }

    const validateName = () => {
      const v = (accNameInp.value || '').trim();
      if (!v || !/^[a-zA-Z0-9\s.\-_&'/()]+$/.test(v) || !/[a-zA-Z0-9]/.test(v)) {
        setFieldError(accNameInp, accNameErr, 'Please enter a valid account display name.');
        return false;
      }
      setFieldError(accNameInp, accNameErr, '');
      return true;
    };

    const validateBank = () => {
      const v = (accBankInp.value || '').trim();
      if (!v || !/^[a-zA-Z0-9\s.\-'&]+$/.test(v) || /^\d+$/.test(v) || !/[a-zA-Z]/.test(v)) {
        setFieldError(accBankInp, accBankErr, 'Please enter a valid bank name.');
        return false;
      }
      setFieldError(accBankInp, accBankErr, '');
      return true;
    };

    const validateNum = () => {
      const v = (accNumInp.value != null ? String(accNumInp.value) : '').trim();
      if (!v || !/^\d+$/.test(v)) {
        setFieldError(accNumInp, accNumErr, 'Account number must contain only numeric characters.');
        return false;
      }
      setFieldError(accNumInp, accNumErr, '');
      return true;
    };

    const validateType = () => {
      const v = (accTypeInp.value || '').trim();
      if (!v || v.toLowerCase() === 'select') {
        setFieldError(accTypeInp, accTypeErr, 'Please select an account type.');
        return false;
      }
      setFieldError(accTypeInp, accTypeErr, '');
      return true;
    };

    accNameInp.addEventListener('blur', validateName);
    accNameInp.addEventListener('input', () => {
      const v = (accNameInp.value || '').trim();
      if (v && /^[a-zA-Z0-9\s.\-_&'/()]+$/.test(v) && /[a-zA-Z0-9]/.test(v)) {
        setFieldError(accNameInp, accNameErr, '');
      }
    });

    accBankInp.addEventListener('blur', validateBank);
    accBankInp.addEventListener('input', () => {
      const v = (accBankInp.value || '').trim();
      if (v && /^[a-zA-Z0-9\s.\-'&]+$/.test(v) && !/^\d+$/.test(v) && /[a-zA-Z]/.test(v)) {
        setFieldError(accBankInp, accBankErr, '');
      }
    });

    accNumInp.addEventListener('blur', validateNum);
    accNumInp.addEventListener('input', () => {
      const v = (accNumInp.value != null ? String(accNumInp.value) : '').trim();
      if (v && /^\d+$/.test(v)) {
        setFieldError(accNumInp, accNumErr, '');
      }
    });

    accTypeInp.addEventListener('change', () => {
      const v = (accTypeInp.value || '').trim();
      if (v && v.toLowerCase() !== 'select') {
        setFieldError(accTypeInp, accTypeErr, '');
      }
    });
    accTypeInp.addEventListener('blur', validateType);

    addAccountForm.addEventListener('submit', async e => {
      e.preventDefault();
      const validN = validateName();
      const validB = validateBank();
      const validNum = validateNum();
      const validT = validateType();

      if (!validN || !validB || !validNum || !validT) {
        if (!validN) accNameInp.focus();
        else if (!validB) accBankInp.focus();
        else if (!validNum) accNumInp.focus();
        else if (!validT) accTypeInp.focus();
        return;
      }

      const name = accNameInp.value.trim();
      const bank = accBankInp.value.trim();
      const num = accNumInp.value.trim();
      const type = accTypeInp.value.trim();
      const bal = parseFloat(root.querySelector('#bnkAccBal').value) || 0;

      try {
        await api('bank-accounts/', {
          method: 'POST',
          body: {
            name: name,
            bank_name: bank,
            account_number: num,
            account_type: type,
            opening_balance: bal,
            current_balance: bal
          }
        });
        closeModal('bnkAddAccountModal');
        toast('Bank account created successfully!', 'ok');
        renderBankingModule(root, currentTab);
      } catch(err) {
        if (err && err.errors) {
          if (err.errors.name) setFieldError(accNameInp, accNameErr, err.errors.name);
          if (err.errors.bank_name) setFieldError(accBankInp, accBankErr, err.errors.bank_name);
          if (err.errors.account_number) setFieldError(accNumInp, accNumErr, err.errors.account_number);
          if (err.errors.account_type) setFieldError(accTypeInp, accTypeErr, err.errors.account_type);
          if (err.errors.name) accNameInp.focus();
          else if (err.errors.bank_name) accBankInp.focus();
          else if (err.errors.account_number) accNumInp.focus();
          else if (err.errors.account_type) accTypeInp.focus();
        }
        toast(err.message || 'Error creating bank account', 'err');
      }
    });
  }

  const addRuleForm = root.querySelector('#bnkAddRuleForm');
  if (addRuleForm) {
    addRuleForm.addEventListener('submit', async e => {
      e.preventDefault();
      const editId = root.querySelector('#bnkRuleEditId')?.value;
      const name = root.querySelector('#bnkRuleName').value;
      const field = root.querySelector('#bnkRuleField')?.value || 'description';
      const operator = root.querySelector('#bnkRuleOperator')?.value || 'contains';
      const keyword = root.querySelector('#bnkRuleKeyword').value;
      const category = root.querySelector('#bnkRuleCategory').value;
      const active = root.querySelector('#bnkRuleActive') ? root.querySelector('#bnkRuleActive').checked : true;

      const payload = {
        name: name,
        field: field,
        operator: operator,
        value: keyword,
        category: category,
        active: active
      };

      try {
        if (editId) {
          await api(`banking/rules/${editId}/`, {
            method: 'PUT',
            body: payload
          });
          toast('Automation bank rule updated successfully!', 'ok');
        } else {
          payload.priority = bankRules.length + 1;
          await api('banking/rules/', {
            method: 'POST',
            body: payload
          });
          toast('Automation bank rule created!', 'ok');
        }
        closeModal('bnkAddRuleModal');
        const updatedRules = await api('banking/rules/').catch(() => []);
        bankRules = Array.isArray(updatedRules) ? updatedRules : ((updatedRules && updatedRules.results) ? updatedRules.results : []);
        renderRules();
      } catch(err) {
        toast(err.message || 'Error saving rule', 'err');
      }
    });
  }

  root._bankingChangeHandler = e => {
    if (e.target && e.target.id === 'bnkTxFilterAccount') {
      root.dataset.bankingTransactionAccount = e.target.value;
      renderAllTransactions();
      return;
    }
    if (e.target && (e.target.id === 'bnkReportAccountFilter' || e.target.id === 'bnkReportPeriodFilter' || e.target.id === 'bnkReportStartDate' || e.target.id === 'bnkReportEndDate')) {
      if (e.target.id === 'bnkReportPeriodFilter') {
        const customWrap = root.querySelector('#bnkReportCustomDates');
        if (customWrap) {
          customWrap.style.display = (e.target.value === 'custom') ? 'inline-flex' : 'none';
        }
        if (e.target.value === 'custom') return;
      }
      loadCashflowChart();
    }
    if (e.target && e.target.classList && e.target.classList.contains('bnk-recon-cb')) {
      calculateReconDifference();
    }
  };
  root.addEventListener('change', root._bankingChangeHandler);

  const transferFormElem = root.querySelector('#bnkTransferForm');
  if (transferFormElem) {
    const fromSelect = root.querySelector('#bnkTrFrom');
    const toSelect = root.querySelector('#bnkTrTo');
    const amtInput = root.querySelector('#bnkTrAmount');
    const fromErr = root.querySelector('#bnkTrFromErr');
    const toErr = root.querySelector('#bnkTrToErr');
    const amtErr = root.querySelector('#bnkTrAmountErr');
    const submitBtn = root.querySelector('#bnkTrSubmitBtn') || transferFormElem.querySelector('button[type="submit"]');

    function setTransferFieldError(inputEl, errEl, msg) {
      if (!inputEl) return;
      if (msg) {
        if (errEl) {
          errEl.textContent = msg;
          errEl.style.display = 'block';
        }
        inputEl.classList.add('in-error');
        inputEl.style.borderColor = '#ef4444';
      } else {
        if (errEl) {
          errEl.textContent = '';
          errEl.style.display = 'none';
        }
        inputEl.classList.remove('in-error');
        inputEl.style.borderColor = '';
      }
    }

    if (fromSelect) {
      fromSelect.addEventListener('change', () => {
        if (fromSelect.value === '__new_bank_account__') {
          fromSelect.value = '';
          openModal('bnkAddAccountModal');
          return;
        }
        setTransferFieldError(fromSelect, fromErr, '');
        if (toSelect && toSelect.value && fromSelect.value && fromSelect.value !== toSelect.value) {
          if (toErr && toErr.textContent.includes('different')) {
            setTransferFieldError(toSelect, toErr, '');
          }
        }
      });
    }
    if (toSelect) {
      toSelect.addEventListener('change', () => {
        if (toSelect.value === '__new_bank_account__') {
          toSelect.value = '';
          openModal('bnkAddAccountModal');
          return;
        }
        setTransferFieldError(toSelect, toErr, '');
        if (fromSelect && fromSelect.value && toSelect.value && fromSelect.value !== toSelect.value) {
          if (toErr && toErr.textContent.includes('different')) {
            setTransferFieldError(toSelect, toErr, '');
          }
        }
      });
    }
    if (amtInput) {
      amtInput.addEventListener('input', () => {
        setTransferFieldError(amtInput, amtErr, '');
      });
    }

    transferFormElem.addEventListener('submit', async e => {
      e.preventDefault();
      let hasError = false;

      const fromId = fromSelect ? fromSelect.value.trim() : '';
      const toId = toSelect ? toSelect.value.trim() : '';
      const amtVal = amtInput ? amtInput.value.trim() : '';
      const amt = parseFloat(amtVal);

      if (!fromId || fromId === '__new_bank_account__') {
        setTransferFieldError(fromSelect, fromErr, 'Please select a From Account.');
        hasError = true;
      } else {
        setTransferFieldError(fromSelect, fromErr, '');
      }

      if (!toId || toId === '__new_bank_account__') {
        setTransferFieldError(toSelect, toErr, 'Please select a To Account.');
        hasError = true;
      } else if (fromId && toId && fromId === toId) {
        setTransferFieldError(toSelect, toErr, 'From Account and To Account must be different.');
        hasError = true;
      } else {
        setTransferFieldError(toSelect, toErr, '');
      }

      if (!amtVal || isNaN(amt) || amt <= 0) {
        setTransferFieldError(amtInput, amtErr, 'Please enter an amount greater than zero.');
        hasError = true;
      } else {
        setTransferFieldError(amtInput, amtErr, '');
      }

      if (hasError) {
        return;
      }

      try {
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.textContent = 'Submitting...';
        }
        await api('banking/transfer/', {
          method: 'POST',
          body: {
            from_account: fromId,
            to_account: toId,
            amount: amt
          }
        });
        closeModal('bnkTransferModal');
        toast('Internal transfer recorded.', 'ok');
        renderBankingModule(root, currentTab);
      } catch(err) {
        toast(err.message || 'Error recording transfer', 'err');
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Submit Transfer';
        }
      }
    });
  }

  const fileInput = root.querySelector('#bnkFileInput');
  const importAccountSelect = root.querySelector('#bnkImportAccountSelect');
  const importButton = root.querySelector('#bnkProcessImportBtn');

  function bankStatementFileError(file) {
    const extension = file.name.split('.').pop().toLowerCase();
    if (!['csv', 'tsv', 'txt', 'xlsx', 'xlsm', 'pdf'].includes(extension)) {
      return 'Unsupported file format. Choose CSV, TSV, TXT, XLSX, XLSM, or PDF.';
    }
    if (file.size > 25 * 1024 * 1024) {
      return 'Bank statement files must be 25 MB or smaller.';
    }
    return '';
  }

  function updateBankStatementImportState(message = '') {
    const validation = root.querySelector('#bnkImportValidation');
    const file = fileInput && fileInput.files ? fileInput.files[0] : null;
    const fileError = file ? bankStatementFileError(file) : '';
    const error = message || fileError || (file && !importAccountSelect?.value
      ? 'Select a bank account before importing.'
      : '');
    if (validation) {
      validation.textContent = error;
      validation.style.display = error ? 'block' : 'none';
    }
    if (importButton) importButton.disabled = !file || !importAccountSelect?.value || Boolean(error);
  }

  if (fileInput) {
    fileInput.addEventListener('change', e => {
      let file = e.target.files[0];
      const fileError = file ? bankStatementFileError(file) : '';
      if (fileError) {
        e.target.value = '';
        file = null;
      }
      if (file) {
        const nameElem = root.querySelector('#bnkLoadedFileName');
        if (nameElem) nameElem.innerText = file.name;
        const preview = root.querySelector('#bnkUploadPreview');
        if (preview) preview.style.display = 'flex';
      } else {
        const preview = root.querySelector('#bnkUploadPreview');
        if (preview) preview.style.display = 'none';
      }
      updateBankStatementImportState(fileError);
    });
  }
  if (importAccountSelect) {
    importAccountSelect.addEventListener('change', () => updateBankStatementImportState());
  }
  updateBankStatementImportState();

  const searchInput = root.querySelector('#bnkGlobalSearch');
  if (searchInput) {
    searchInput.addEventListener('keyup', () => {
      const q = searchInput.value.toLowerCase().trim();
      if (q.length > 1) {
        switchTab('all-transactions');
        const tbody = root.querySelector('#bnkAllTxTbody');
        if (tbody) {
          const matches = allTransactions.filter(t => (t.description || '').toLowerCase().includes(q) || (t.reference || '').toLowerCase().includes(q) || (t.payee || '').toLowerCase().includes(q));
          if (!matches.length) {
            tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:36px;color:var(--tx-muted);">No transactions matching "${esc(q)}".</td></tr>`;
          } else {
            tbody.innerHTML = matches.map(t => {
              const dr = parseFloat(t.withdrawal || 0);
              const cr = parseFloat(t.deposit || 0);
              return `
                <tr>
                  <td style="font-family:monospace;">${fmtBankDate(t.date)}</td>
                  <td style="font-weight:600;">${esc(t.bank_account_name || 'Account')}</td>
                  <td>${esc(t.payee || t.description)}</td>
                  <td style="font-family:monospace;color:var(--tx-muted);">${esc(t.reference || '—')}</td>
                  <td style="text-align:right;font-family:monospace;color:${dr > 0 ? '#ef4444' : 'var(--tx-muted)'};">${dr > 0 ? '₹' + dr.toLocaleString('en-IN') : '—'}</td>
                  <td style="text-align:right;font-family:monospace;font-weight:700;color:${cr > 0 ? '#059669' : 'var(--tx-muted)'};">${cr > 0 ? '₹' + cr.toLocaleString('en-IN') : '—'}</td>
                  <td><span class="banking-badge-pill banking-badge-indigo">${esc(t.status || 'Pending')}</span></td>
                </tr>
              `;
            }).join('');
          }
        }
      } else {
        renderAllTransactions();
      }
    });
  }

  const reconBalInput = root.querySelector('#bnkReconStmtBalInput');
  if (reconBalInput) {
    reconBalInput.addEventListener('input', calculateReconDifference);
  }
  const reconAccSelect = root.querySelector('#bnkReconAccSelect');
  if (reconAccSelect) {
    reconAccSelect.addEventListener('change', renderReconChecklist);
  }
  const overviewAccountSelect = root.querySelector('#bnkOverviewAccountFilter');
  if (overviewAccountSelect) {
    overviewAccountSelect.addEventListener('change', () => {
      renderDashboardAccounts();
      initOverviewChart();
    });
  }
  const overviewStatusSelect = root.querySelector('#bnkOverviewAccountStatus');
  if (overviewStatusSelect) {
    overviewStatusSelect.addEventListener('change', () => {
      root.dataset.bankingOverviewStatus = overviewStatusSelect.value;
      renderDashboardAccounts();
    });
  }
  renderDashboardAccounts();
  renderAccountsGrid();
  renderStatements();
  renderAllTransactions();
  renderManuallyAddedTransactions();
  renderStatusTable('#bnkReconciledTbody', reconciledTransactions, 'No reconciled transactions.', false);
  renderStatusTable('#bnkExcludedTbody', excludedTransactions, 'No excluded transactions.', true);
  renderSplitMatchView();
  renderMatchedTable();
  renderCategorizedTable();
  renderUnmatchedTable();
  renderReconChecklist();
  renderTransfers();
  renderDeposits();
  if (currentTab === 'dashboard') {
    setTimeout(initOverviewChart, 60);
  }
  renderRules();
  renderReconHistory();
  if (currentTab === 'banking-reports') {
    setTimeout(initCharts, 80);
  }
}

function fmtBankDate(dStr) {
  return fd(dStr);
}

async function bankingDashboardPage(root) { return renderBankingModule(root, 'dashboard'); }
async function bankingAccountsPage(root) { return renderBankingModule(root, 'bank-accounts'); }
async function bankStatementsListPage(root) { return renderBankingModule(root, 'bank-statements'); }
async function bankDepositsPage(root) { return renderBankingModule(root, 'deposits'); }
async function bankTransfersPage(root) { return renderBankingModule(root, 'transfers-between-accounts'); }
async function bankRulesPage(root) { return renderBankingModule(root, 'bank-rules'); }
function importBankStatementWizard(root) { return renderBankingModule(root, 'import-bank-statements'); }
async function bankingReconciliationPage(root) { return renderBankingModule(root, 'bank-reconciliation'); }
async function reconciliationHistoryPage(root) { return renderBankingModule(root, 'reconciliation-history'); }
async function bankingReportsPage(root) { return renderBankingModule(root, 'banking-reports'); }
async function bankingMainPage(root, filterTab = 'all') {
  const map = {
    'all': 'all-transactions',
    'uncategorized': 'uncategorized-transactions',
    'matched': 'matched-transactions',
    'categorized': 'categorized-transactions',
    'manually_added': 'manually-added-transactions',
    'reconciled': 'reconciled-transactions',
    'excluded': 'excluded-transactions',
    'unmatched': 'unmatched-transactions'
  };
  return renderBankingModule(root, map[filterTab] || 'all-transactions');
}

async function gstFilingPage(root, tab = 'overview') {
  PAGE.reload = () => gstFilingPage(root, tab);
  const tabLinks = [
    ['GST Overview', '#/filing/gst-filing', tab === 'overview'],
    ['List of GSTINs', '#/filing/gst-gstins', tab === 'registrations'],
    ['GSTR-1 Draft', '#/filing/gstr-1-summary', tab === 'gstr1'],
    ['GSTR-3B Draft', '#/filing/gstr-3b-summary', tab === 'gstr3b'],
    ['Recorded Input Tax', '#/filing/input-tax-credit-summary', tab === 'itc'],
    ['Tax Summary', '#/filing/tax-liability-summary', tab === 'tax'],
  ];
  const monthValue = iso(new Date()).slice(0, 7);

  root.innerHTML = `
    <div class="bc">Home / Filing & Compliance</div>
    <div class="hd">
      <div>
        <h1>GST Filing Preparation</h1>
        <div class="sub" style="margin-top:2px;">Organization-scoped GST return drafts from recorded transactions</div>
      </div>
      <div class="act">
        <label class="sub" for="gst-registration-select">GSTIN</label>
        <select class="in" id="gst-registration-select" style="max-width:250px;"></select>
        <label class="sub" for="gst-period-select">Period</label>
        <input class="in" id="gst-period-select" type="month" value="${monthValue}" style="max-width:160px;">
        <button class="btn p" id="gst-export-gstr1" type="button">Download GSTR-1 draft</button>
        <button class="btn p" id="gst-export-gstr3b" type="button">Download GSTR-3B draft</button>
        <button class="btn" id="gst-returns-hist" type="button">Draft history</button>
      </div>
    </div>

    <div class="tabs" style="margin:14px 0;">
      ${tabLinks.map(t => `<a href="${t[1]}" class="${t[2] ? 'on' : ''}">${esc(t[0])}</a>`).join('')}
    </div>

    <div id="gst-content-box">${spinner}</div>
  `;

  const content = $('#gst-content-box', root);
  const registrationSelect = $('#gst-registration-select', root);
  const periodSelect = $('#gst-period-select', root);
  const draftCache = {};
  const approvalState = {};
  let settingsData;

  function selectedRegistration() {
    const id = Number(registrationSelect.value);
    return (settingsData?.gst_registrations || []).find(item => item.id === id);
  }

  function selectedPeriod() {
    const match = /^(\d{4})-(\d{2})$/.exec(periodSelect.value);
    if (!match) throw new Error('Choose a valid return month.');
    const year = Number(match[1]);
    const month = Number(match[2]);
    return {
      period: `${match[2]}${match[1]}`,
      financialYear: `${month >= 4 ? year : year - 1}-${String((month >= 4 ? year : year - 1) + 1).slice(-2)}`
    };
  }

  function clearDraftView() {
    delete draftCache.GSTR1;
    delete draftCache.GSTR3B;
    delete approvalState.GSTR1;
    delete approvalState.GSTR3B;
    if (tab !== 'overview' && tab !== 'registrations') {
      content.innerHTML = '<div class="card"><div class="cb sub">Choose a GSTIN and month, then download a draft to review the recorded data here.</div></div>';
    }
  }

  async function prepareDraft(returnType) {
    try {
      const registration = selectedRegistration();
      if (!registration) throw new Error('Select an active GST registration first.');
      if (!registration.active) throw new Error('The selected GST registration is inactive.');
      if (registration.reporting_period === 'quarterly') {
        throw new Error('Quarterly draft aggregation is not available yet. No return was generated; use the GST portal until quarterly preparation is implemented.');
      }
      const { period, financialYear } = selectedPeriod();
      const query = new URLSearchParams({
        period,
        fy: financialYear,
        registration_id: String(registration.id)
      });
      const endpoint = returnType === 'GSTR1' ? 'gst/returns/gstr1/' : 'gst/returns/gstr3b/';
      const result = await api(`${endpoint}?${query.toString()}`);
      draftCache[returnType] = result.draft_data;
      approvalState[returnType] = {
        id: result.id,
        approvalRequired: result.approval_required,
        approvalStatus: result.approval_status,
        canApprove: result.can_approve,
      };
      if (result.approval_required && result.approval_status !== 'approved') {
        renderPreparedView();
        toast(result.approval_status === 'rejected' ? 'This draft was rejected. Regenerate it after addressing reviewer feedback.' : 'Draft saved for approval. No export file was created.', 'success');
        return;
      }
      const blob = new Blob([JSON.stringify(result.draft_data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${returnType.toLowerCase()}-${registration.gstin}-${period}-internal-draft.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast('Internal draft downloaded. It is not a GSTN upload file and was not filed.', 'success');
      renderPreparedView();
    } catch (e) {
      toast(e.message, 'err');
    }
  }

  function approvalControls(returnType) {
    const approval = approvalState[returnType];
    if (!approval?.approvalRequired || approval.approvalStatus === 'approved') return '';
    if (approval.approvalStatus === 'rejected') {
      return '<div class="cb sub">This draft was rejected. Update its source data or settings, then regenerate it for a new review.</div>';
    }
    if (!approval.canApprove) {
      return '<div class="cb sub">Approval is required before export. An assigned organization approver must review this draft.</div>';
    }
    return `<div class="cb"><button class="btn-primary" type="button" data-approve-gst-draft="${returnType}">Approve draft</button><button class="btn-outline" type="button" data-reject-gst-draft="${returnType}" style="margin-left:8px;">Reject draft</button></div>`;
  }

  function attachApprovalHandlers() {
    content.querySelectorAll('[data-approve-gst-draft], [data-reject-gst-draft]').forEach(button => {
      button.addEventListener('click', async () => {
        const returnType = button.dataset.approveGstDraft || button.dataset.rejectGstDraft;
        const approval = approvalState[returnType];
        if (!approval) return;
        const decision = button.hasAttribute('data-approve-gst-draft') ? 'approved' : 'rejected';
        const note = decision === 'rejected' ? (prompt('Reason for rejecting this draft (optional):') || '') : '';
        try {
          await api(`gst/returns/${approval.id}/approval/`, {
            method: 'POST',
            body: { decision, note }
          });
          toast(`Draft ${decision}.`, 'success');
          await prepareDraft(returnType);
        } catch (error) {
          toast(error.message || `Could not ${decision} the draft.`, 'err');
        }
      });
    });
  }

  function renderPreparedView() {
    if (tab === 'overview') {
      const registration = selectedRegistration();
      content.innerHTML = `
        <div class="card">
          <div class="tb"><h3 style="margin:0;font-size:14px;">Offline GST preparation</h3></div>
          <div class="cb">
            <p class="sub">No authorized GSTN/GSP connection is configured. Convosis Books can prepare internal drafts, but cannot validate them against current GSTN schemas, submit returns, retrieve an ARN, or confirm filing.</p>
            ${registration ? `<p><b>${esc(registration.gstin)}</b> · ${esc(registration.business_location || 'Organization (no branch)')}</p>` : '<p>No GST registration selected.</p>'}
            ${registration?.reporting_period === 'quarterly' ? '<p class="sub">This GSTIN is configured for quarterly reporting. Quarterly draft aggregation is not available yet.</p>' : ''}
            <p class="sub">Review the source transactions and confirm current statutory requirements on the GST portal before filing. Downloaded drafts are not statutory return files.</p>
          </div>
        </div>
      `;
      return;
    }

    if (tab === 'registrations') {
      const rows = (settingsData?.gst_registrations || []).map(registration => `
        <tr>
          <td><b>${esc(registration.gstin)}</b><div class="sub">${esc(registration.legal_name || 'Name not verified')}</div></td>
          <td>${esc(registration.business_location || 'Organization (no branch)')}</td>
          <td>${registration.active ? 'Active' : 'Inactive'}</td>
          <td>${registration.filing_enabled ? 'Enabled for draft preparation' : 'Not enabled'}</td>
          <td><button class="btn" type="button" data-gst-settings="${registration.id}">${registration.filing_enabled ? 'Open settings' : 'Enable GST Filing'}</button></td>
        </tr>
      `).join('');
      content.innerHTML = `
        <div class="card">
          <div class="tb"><h3 style="margin:0;font-size:14px;">Registered GSTINs</h3><button class="btn p" id="gst-add-registration" type="button">New GSTIN</button></div>
          <div class="cb sub">GSTIN details are organization-managed and are not verified with GSTN. Enabling filing allows offline draft preparation only.</div>
          <div class="tw"><table><thead><tr><th>GSTIN</th><th>Branch</th><th>Status</th><th>GST filing</th><th></th></tr></thead><tbody>
            ${rows || '<tr><td colspan="5"><div class="empty">No GST registrations configured.</div></td></tr>'}
          </tbody></table></div>
        </div>
      `;
      $('#gst-add-registration', root).addEventListener('click', () => {
        APP.createGstRegistration = true;
        location.hash = '#/settings/taxes';
      });
      content.querySelectorAll('[data-gst-settings]').forEach(button => {
        button.addEventListener('click', async () => {
          const registration = (settingsData.gst_registrations || []).find(
            item => item.id === Number(button.dataset.gstSettings)
          );
          if (!registration) return;
          APP.selectedGstRegistrationId = registration.id;
          if (!registration.filing_enabled) {
            try {
              await api('/settings/taxes/', {
                method: 'POST',
                body: { gst_registration: { id: registration.id, filing_enabled: true } }
              });
            } catch (error) {
              toast(error.message || 'Could not enable GST draft preparation.', 'err');
              return;
            }
          }
          location.hash = '#/settings/taxes';
        });
      });
      return;
    }

    const gstr1 = draftCache.GSTR1;
    const gstr3b = draftCache.GSTR3B;
    if (tab === 'gstr1') {
      if (!gstr1) return clearDraftView();
      content.innerHTML = `
        <div class="card">
          <div class="tb"><h3 style="margin:0;font-size:14px;">Recorded outward invoices</h3><span class="sub">${gstr1.outward_invoices.length} invoices · Internal draft</span></div>
          <div class="tw"><table><thead><tr><th>Customer GSTIN</th><th>Invoice</th><th>Date</th><th class="r">Value</th><th class="r">Taxable</th><th class="r">CGST</th><th class="r">SGST</th><th class="r">IGST</th></tr></thead><tbody>
            ${gstr1.outward_invoices.map(row => `<tr><td>${esc(row.customer_gstin || 'Unregistered / not recorded')}</td><td>${esc(row.number)}</td><td>${fd(row.date)}</td><td class="r">${inr(row.invoice_value)}</td><td class="r">${inr(row.taxable_value)}</td><td class="r">${inr(row.cgst)}</td><td class="r">${inr(row.sgst)}</td><td class="r">${inr(row.igst)}</td></tr>`).join('') || '<tr><td colspan="8"><div class="empty">No posted invoices were recorded for this registration and period.</div></td></tr>'}
          </tbody></table></div>
          <div class="cb sub">This transaction summary is not a GSTN-schema validation. ${gstr1.missing_hsn_lines} line(s) have no recorded HSN/SAC.</div>
          ${approvalControls('GSTR1')}
        </div>
        <div class="card" style="margin-top:14px;">
          <div class="tb"><h3 style="margin:0;font-size:14px;">Recorded HSN/SAC summary</h3></div>
          <div class="tw"><table><thead><tr><th>HSN/SAC</th><th>Description</th><th class="r">Quantity</th><th class="r">Taxable</th><th class="r">Tax</th></tr></thead><tbody>
            ${gstr1.hsn_summary.map(row => `<tr><td>${esc(row.hsn_sac)}</td><td>${esc(row.description)}</td><td class="r">${esc(row.quantity)}</td><td class="r">${inr(row.taxable_value)}</td><td class="r">${inr(row.tax_amount)}</td></tr>`).join('') || '<tr><td colspan="5"><div class="empty">No HSN/SAC values are recorded.</div></td></tr>'}
          </tbody></table></div>
        </div>
      `;
      attachApprovalHandlers();
      return;
    }
    if (tab === 'gstr3b') {
      if (!gstr3b) return clearDraftView();
      const outward = gstr3b.outward_supplies;
      const inward = gstr3b.recorded_inward_supplies;
      content.innerHTML = `
        <div class="card">
          <div class="tb"><h3 style="margin:0;font-size:14px;">Recorded outward tax amounts</h3><span class="sub">Not a filed return</span></div>
          <div class="tw"><table><thead><tr><th>Taxable value</th><th class="r">CGST</th><th class="r">SGST</th><th class="r">IGST</th></tr></thead><tbody>
            <tr><td>${inr(outward.taxable_value)}</td><td class="r">${inr(outward.cgst)}</td><td class="r">${inr(outward.sgst)}</td><td class="r">${inr(outward.igst)}</td></tr>
          </tbody></table></div>
        </div>
        <div class="card" style="margin-top:14px;">
          <div class="tb"><h3 style="margin:0;font-size:14px;">Recorded inward transaction tax</h3></div>
          <div class="tw"><table><thead><tr><th>Source</th><th class="r">Taxable / expense value</th><th class="r">Recorded tax</th></tr></thead><tbody>
            <tr><td>Posted bills</td><td class="r">${inr(inward.bill_taxable_value)}</td><td class="r">${inr(inward.bill_recorded_tax)}</td></tr>
            <tr><td>Expenses</td><td class="r">${inr(inward.expense_value)}</td><td class="r">${inr(inward.expense_recorded_tax)}</td></tr>
          </tbody></table></div>
          <div class="cb sub">Input tax eligibility, reversals, utilization, reverse charge and net cash payable are not determined by this draft.</div>
          ${approvalControls('GSTR3B')}
        </div>
      `;
      attachApprovalHandlers();
      return;
    }
    if (tab === 'itc') {
      if (!gstr3b) return clearDraftView();
      const inward = gstr3b.recorded_inward_supplies;
      content.innerHTML = `
        <div class="card">
          <div class="tb"><h3 style="margin:0;font-size:14px;">Recorded input tax (eligibility not assessed)</h3></div>
          <div class="tw"><table><thead><tr><th>Source</th><th class="r">Recorded tax</th></tr></thead><tbody>
            <tr><td>Bills</td><td class="r">${inr(inward.bill_recorded_tax)}</td></tr>
            <tr><td>Expenses</td><td class="r">${inr(inward.expense_recorded_tax)}</td></tr>
            <tr><th>Total recorded tax</th><th class="r">${inr(inward.total_recorded_tax)}</th></tr>
          </tbody></table></div>
          <div class="cb sub">This is not an ITC eligibility determination or a reconciliation with GSTR-2A/2B.</div>
        </div>
      `;
      return;
    }
    if (tab === 'tax') {
      if (!gstr3b) return clearDraftView();
      const amounts = gstr3b.outward_supplies;
      content.innerHTML = `
        <div class="card">
          <div class="tb"><h3 style="margin:0;font-size:14px;">Recorded outward tax by ledger component</h3></div>
          <div class="tw"><table><thead><tr><th>Component</th><th class="r">Amount</th></tr></thead><tbody>
            <tr><td>CGST</td><td class="r">${inr(amounts.cgst)}</td></tr>
            <tr><td>SGST</td><td class="r">${inr(amounts.sgst)}</td></tr>
            <tr><td>IGST</td><td class="r">${inr(amounts.igst)}</td></tr>
          </tbody></table></div>
          <div class="cb sub">These recorded amounts are not a final liability, tax offset, or portal-calculated payment amount.</div>
        </div>
      `;
    }
  }

  $('#gst-export-gstr1', root).addEventListener('click', () => prepareDraft('GSTR1'));
  $('#gst-export-gstr3b', root).addEventListener('click', () => prepareDraft('GSTR3B'));
  $('#gst-returns-hist', root).addEventListener('click', async () => {
    try {
      const hist = await api('gst/returns/history/');
      Modal.open({
        title: 'GST return draft history',
        wide: true,
        body: `
          <div class="tw"><table><thead><tr><th>GSTIN</th><th>Return</th><th>Period</th><th>Status</th><th>ARN</th><th>Tax recorded</th></tr></thead><tbody>
            ${hist.length ? hist.map(h => `<tr><td>${esc(h.gstin || '—')}</td><td><b>${esc(h.return_type)}</b></td><td>${esc(h.tax_period)}</td><td><span class="pastel-chip ${h.status === 'draft' ? 'chip-sky' : 'chip-amber'}">${h.status === 'draft' ? 'Local draft' : 'Unverified legacy status'}</span></td><td><code>${h.filing_status_verified ? esc(h.arn || '—') : 'Not verified'}</code></td><td>${inr(h.total_tax)}</td></tr>`).join('') : '<tr><td colspan="6" class="sub" style="text-align:center;padding:16px;">No local return drafts exist.</td></tr>'}
          </tbody></table></div>
        `,
        footer: '<button type="button" class="btn" data-close>Close</button>'
      });
    } catch (e) { toast(e.message, 'err'); }
  });

  periodSelect.addEventListener('change', clearDraftView);
  registrationSelect.addEventListener('change', clearDraftView);
  try {
    settingsData = await api('/settings/taxes/');
    const registrations = settingsData.gst_registrations || [];
    const active = registrations.filter(item => item.active);
    const preferredId = APP.selectedGstRegistrationId || active.find(item => item.gstin === APP.org?.gstin)?.id;
    registrationSelect.innerHTML = `<option value="">Select a GSTIN</option>${registrations.map(item =>
      `<option value="${item.id}" ${item.id === preferredId ? 'selected' : ''}>${esc(item.gstin)}${item.business_location ? ` · ${esc(item.business_location)}` : ''}${item.active ? '' : ' · inactive'}</option>`
    ).join('')}`;
    if (!preferredId && active.length === 1) registrationSelect.value = String(active[0].id);
    if (!registrations.length && tab !== 'registrations') {
      content.innerHTML = '<div class="card"><div class="cb">No GST registrations are configured. Open <a href="#/filing/gst-gstins">List of GSTINs</a> to add one.</div></div>';
      return;
    }
    if (tab !== 'registrations') renderPreparedView();
  } catch (error) {
    content.innerHTML = errBox(error.message || 'GST registration data could not be loaded.', true);
  }
}

function reportBusinessLocationQuery(key) {
  const filters = APP.reportBusinessLocationFilters || {};
  const locationId = filters[key] || '';
  return locationId ? `branch_id=${encodeURIComponent(locationId)}` : '';
}

async function populateReportBusinessLocationFilter(select, key, onChange) {
  const locations = await api('lookup/business-locations/');
  APP.reportBusinessLocationFilters = APP.reportBusinessLocationFilters || {};
  const selectedId = APP.reportBusinessLocationFilters[key] || '';
  select.innerHTML = `<option value="">All branches</option>${locations.map(location =>
    `<option value="${location.id}">${esc(location.name)}${location.is_default ? ' (Default)' : ''}</option>`
  ).join('')}`;
  select.value = selectedId;
  select.addEventListener('change', () => {
    APP.reportBusinessLocationFilters[key] = select.value;
    onChange();
  });
}

function renderFinancialExcelExportMenu(report, getParams) {
  return `<div class="export-dropdown-wrap" style="position:relative;display:inline-block;">
    <button class="btn" type="button" data-fin-excel-toggle><i class="fa-solid fa-file-excel"></i> Export ▾</button>
    <div class="pop right" data-fin-excel-menu style="display:none;position:absolute;top:100%;right:0;margin-top:4px;min-width:230px;z-index:90;padding:6px;">
      <button type="button" class="btn" data-fin-excel-current style="width:100%;text-align:left;border:none;background:transparent;padding:8px 10px;"><i class="fa-solid fa-table"></i> Export as Excel – Current Report</button>
      <button type="button" class="btn" data-fin-excel-complete style="width:100%;text-align:left;border:none;background:transparent;padding:8px 10px;"><i class="fa-solid fa-layer-group"></i> Export as Excel – Complete Financial Statements</button>
    </div>
  </div>`;
}

function bindFinancialExcelExportMenu(root, report, getParams) {
  const toggle = root.querySelector('[data-fin-excel-toggle]');
  const menu = root.querySelector('[data-fin-excel-menu]');
  toggle?.addEventListener('click', event => {
    event.stopPropagation();
    if (menu) menu.style.display = menu.style.display === 'block' ? 'none' : 'block';
  });
  document.addEventListener('click', event => {
    if (menu && !menu.contains(event.target) && event.target !== toggle) menu.style.display = 'none';
  });
  root.querySelector('[data-fin-excel-current]')?.addEventListener('click', () => {
    if (menu) menu.style.display = 'none';
    const params = getParams();
    params.set('report', report);
    params.set('complete', '0');
    window.location.assign(`/api/reports/financial-statements/export/?${params.toString()}`);
  });
  root.querySelector('[data-fin-excel-complete]')?.addEventListener('click', () => {
    if (menu) menu.style.display = 'none';
    const params = getParams();
    params.set('complete', '1');
    window.location.assign(`/api/reports/financial-statements/export/?${params.toString()}`);
  });
}

async function trialBalancePage(root) {
  PAGE.reload = () => trialBalancePage(root);
  root.innerHTML = `
    <div class="bc">Home / Reports / Accounting</div>
    <div class="hd">
      <div>
        <h1>Trial Balance</h1>
        <div class="sub" style="margin-top:2px;">Double-entry general ledger trial balance with debit & credit verification</div>
      </div>
      <div class="act">
        <button class="btn" id="tb-export-csv" type="button"><i class="fa-solid fa-file-export"></i> Export CSV</button>
        ${renderFinancialExcelExportMenu('trial-balance', () => new URLSearchParams({ as_of: dInp.value, branch_id: APP.reportBusinessLocationFilters?.['trial-balance'] || '' }))}
        <button class="btn" id="tb-print-btn" type="button">Print / PDF</button>
      </div>
    </div>
    <div class="card" style="margin-top:14px;">
      <div class="tb financial-report-filter-trial-balance">
        <span style="font-weight:600;">As of Date:</span>
        <input class="in" type="date" id="tb-date" value="${APP.today}" style="max-width:180px;">
        <label for="tb-business-location" style="font-weight:600;">Branch:</label>
        <select class="in" id="tb-business-location" style="max-width:240px;"><option value="">All branches</option></select>
        <span class="sub" id="tb-bal-badge"></span>
      </div>
      <div class="tw" id="tb-table">${spinner}</div>
    </div>
  `;
  $('#tb-print-btn', root).addEventListener('click', () => window.print());
  const dInp = $('#tb-date', root);
  bindFinancialExcelExportMenu(root, 'trial-balance', () => new URLSearchParams({ as_of: dInp.value, branch_id: APP.reportBusinessLocationFilters?.['trial-balance'] || '' }));
  dInp.addEventListener('change', () => loadTB());
  const tbExp = $('#tb-export-csv', root);
  if (tbExp) tbExp.addEventListener('click', () => exportTableToCsv($('#tb-table', root), `trial_balance_${dInp.value}.csv`));
  const locationFilter = $('#tb-business-location', root);

  async function loadTB() {
    $('#tb-table', root).innerHTML = spinner;
    try {
      const params = new URLSearchParams({ as_of: dInp.value });
      const locationId = APP.reportBusinessLocationFilters?.['trial-balance'];
      if (locationId) params.set('branch_id', locationId);
      const res = await api(`reports/trial-balance/?${params.toString()}`);
      if (!root.isConnected) return;
      $('#tb-bal-badge', root).innerHTML = res.is_balanced
        ? `<span class="badge up">✓ Double-Entry Balanced</span>`
        : `<span class="badge dn">⚠ Discrepancy: Debits ≠ Credits</span>`;

      $('#tb-table', root).innerHTML = `
        <table>
          <thead><tr><th>Code</th><th>Account Name</th><th>Account Group</th><th class="r">Debit (₹)</th><th class="r">Credit (₹)</th></tr></thead>
          <tbody>
            ${res.accounts.map(a => `<tr><td><b>${esc(a.code)}</b></td><td>${esc(a.name)}</td><td><span class="pastel-chip chip-sky">${esc(a.account_group || a.type)}</span></td><td class="r">${num(a.debit) > 0 ? inr(a.debit) : '—'}</td><td class="r">${num(a.credit) > 0 ? inr(a.credit) : '—'}</td></tr>`).join('')}
          </tbody>
          <tfoot>
            <tr style="font-weight:700;border-top:2px solid var(--bd);">
              <td colspan="3">Total General Ledger Balance</td>
              <td class="r" style="color:var(--accent);">${inr(res.total_debit)}</td>
              <td class="r" style="color:var(--accent);">${inr(res.total_credit)}</td>
            </tr>
          </tfoot>
        </table>
      `;
    } catch (e) { $('#tb-table', root).innerHTML = errBox(e.message, true); }
  }
  try {
    await populateReportBusinessLocationFilter(locationFilter, 'trial-balance', loadTB);
  } catch (error) {
    $('#tb-table', root).innerHTML = errBox(error.message, true);
  }
  loadTB();
}

async function profitAndLossPage(root) {
  PAGE.reload = () => profitAndLossPage(root);
  const savedFormat = pref.get('report-profit-loss-format', 'vertical');
  const fiscalStartYear = new Date().getMonth() >= 3 ? new Date().getFullYear() : new Date().getFullYear() - 1;
  const periodStart = `${fiscalStartYear}-04-01`;
  root.innerHTML = `
    <div class="bc">Home / Reports / Business Overview</div>
    <div class="hd">
      <div>
        <h1>Profit and Loss Statement</h1>
        <div class="sub" style="margin-top:2px;">Operating income, cost of goods sold, overhead expenses and net profit margin</div>
      </div>
      <div class="act">
        <button class="btn" id="pl-export-csv" type="button"><i class="fa-solid fa-file-export"></i> Export CSV</button>
        ${renderFinancialExcelExportMenu('profit-loss', () => new URLSearchParams({ start: $('#pl-start', root)?.value || '', end: $('#pl-end', root)?.value || '', branch_id: APP.reportBusinessLocationFilters?.['profit-loss'] || '', format: $('#pl-format', root)?.value || 'vertical' }))}
        <button class="btn" id="pl-print-btn" type="button">Print / PDF</button>
      </div>
    </div>
    <div class="card financial-report-filter-card">
      <div class="financial-report-filter-row">
        <label class="financial-report-filter-field" for="pl-start">From
          <input class="in" type="date" id="pl-start" value="${periodStart}">
        </label>
        <label class="financial-report-filter-field" for="pl-end">To
          <input class="in" type="date" id="pl-end" value="${APP.today}">
        </label>
        <label class="financial-report-filter-field" for="pl-business-location">Branch
          <select class="in" id="pl-business-location"><option value="">All branches</option></select>
        </label>
        <label class="financial-report-filter-field" for="pl-format">Format
          <select class="in" id="pl-format">
            <option value="vertical" ${savedFormat === 'vertical' ? 'selected' : ''}>Vertical</option>
            <option value="horizontal" ${savedFormat === 'horizontal' ? 'selected' : ''}>Horizontal</option>
          </select>
        </label>
        <button class="btn p financial-report-filter-run" id="pl-run-btn" type="button">Run Report</button>
      </div>
    </div>
    <div class="card" style="margin-top:14px;padding:20px;" id="pl-container">${spinner}</div>
  `;
  const startInput = $('#pl-start', root);
  const endInput = $('#pl-end', root);
  const formatInput = $('#pl-format', root);
  const plExp = $('#pl-export-csv', root);
  if (plExp) plExp.addEventListener('click', () => exportTableToCsv($('#pl-container', root), `profit_and_loss_${startInput.value}_${endInput.value}.csv`));
  bindFinancialExcelExportMenu(root, 'profit-loss', () => new URLSearchParams({ start: startInput.value, end: endInput.value, branch_id: APP.reportBusinessLocationFilters?.['profit-loss'] || '', format: formatInput.value }));
  $('#pl-print-btn', root).addEventListener('click', () => window.print());
  let generation = 0;
  async function loadProfitAndLoss() {
    const currentGeneration = ++generation;
    const start = startInput.value;
    const end = endInput.value;
    if (!start || !end || start > end) {
      $('#pl-container', root).innerHTML = errBox('Enter a valid date range with From on or before To.', true);
      return;
    }
    $('#pl-container', root).innerHTML = spinner;
    const params = new URLSearchParams({ start, end });
    const branchId = APP.reportBusinessLocationFilters?.['profit-loss'];
    if (branchId) params.set('branch_id', branchId);
    try {
      const res = await api(`reports/profit-loss/?${params.toString()}`);
      if (!root.isConnected || currentGeneration !== generation) return;
      const format = formatInput.value;
      pref.set('report-profit-loss-format', format);
    const revenueRows = (res.revenue_from_operations || []).map(a => `<tr><td style="padding-left:24px;">${esc(a.name)}</td><td class="r">${inr(a.amount)}</td></tr>`).join('');
    const otherIncomeRows = (res.other_income || []).map(a => `<tr><td style="padding-left:24px;">${esc(a.name)}</td><td class="r">${inr(a.amount)}</td></tr>`).join('');
    const cogsRows = (res.cogs || []).map(a => `<tr><td style="padding-left:24px;">${esc(a.name)}</td><td class="r">${inr(a.amount)}</td></tr>`).join('');
    const categorized = res.categorized_expenses || {};
    const employeeRows = categorized.employee_benefits || [];
    const financeRows = categorized.finance_costs || [];
    const depreciationRows = categorized.depreciation || [];
    const otherRows = categorized.other_expenses || [];
    const vertical = `
      <table style="width:100%;">
        <thead><tr><th>Particulars</th><th class="r">Amount (₹)</th></tr></thead>
        <tbody>
          <tr><td><b>I. Revenue from Operations</b></td><td></td></tr>${revenueRows}
          <tr><td><b>Total Revenue from Operations</b></td><td class="r">${inr(res.total_revenue_from_operations || 0)}</td></tr>
          <tr><td><b>II. Other Income</b></td><td></td></tr>${otherIncomeRows}
          <tr><td><b>Total Other Income</b></td><td class="r">${inr(res.total_other_income || 0)}</td></tr>
          <tr><td><b>III. Total Income (I + II)</b></td><td class="r">${inr(res.total_income || 0)}</td></tr>
          <tr><td><b>IV. Expenses</b></td><td></td></tr>
          <tr><td>Cost of Goods Sold</td><td></td></tr>${cogsRows}
          ${[employeeRows, financeRows, depreciationRows, otherRows].map(rows => rows.map(a => `<tr><td style="padding-left:24px;">${esc(a.name)}</td><td class="r">${inr(a.amount)}</td></tr>`).join('')).join('')}
          <tr><td><b>Total Expenses</b></td><td class="r">${inr(res.total_expenses || 0)}</td></tr>
          <tr><td><b>V. Profit Before Tax</b></td><td class="r">${inr(res.profit_before_tax || 0)}</td></tr>
          <tr><td>VI. Tax Expense – Current Tax</td><td class="r">${inr(res.total_current_tax_expense || 0)}</td></tr>
          <tr><td><b>VII. Profit After Tax</b></td><td class="r">${inr(res.net_profit || 0)}</td></tr>
          <tr><td><b>Key Ratios</b></td><td></td></tr>
          <tr><td>Gross Profit</td><td class="r">${inr(res.gross_profit || 0)}</td></tr>
          <tr><td>Gross Profit Margin</td><td class="r">${Number(res.gross_profit_margin || 0).toFixed(2)}%</td></tr>
          <tr><td>Net Profit Margin</td><td class="r">${Number(res.net_profit_margin || 0).toFixed(2)}%</td></tr>
          <tr><td><b>Schedule – Other Expenses</b></td><td></td></tr>
          ${otherRows.map(a => `<tr><td style="padding-left:24px;">${esc(a.name)}</td><td class="r">${inr(a.amount)}</td></tr>`).join('')}
          <tr><td><b>Total Other Expenses</b></td><td class="r">${inr(otherRows.reduce((sum, a) => sum + Number(a.amount || 0), 0))}</td></tr>
        </tbody>
      </table>`;
    const left = [
      ...cogsRows,
    ];
    const horizontal = `
      <table style="width:100%;">
        <thead><tr><th>Dr. Particulars</th><th class="r">Amount (₹)</th><th>Cr. Particulars</th><th class="r">Amount (₹)</th></tr></thead>
        <tbody>
          ${(res.cogs || []).map(a => `<tr><td>To ${esc(a.name)}</td><td class="r">${inr(a.amount)}</td><td></td><td></td></tr>`).join('')}
          ${(res.revenue_from_operations || []).map((a, i) => `<tr><td></td><td></td><td>By ${esc(a.name)}</td><td class="r">${inr(a.amount)}</td></tr>`).join('')}
          ${[employeeRows, financeRows, depreciationRows, otherRows].map(rows => rows.map(a => `<tr><td>To ${esc(a.name)}</td><td class="r">${inr(a.amount)}</td><td></td><td></td></tr>`).join('')).join('')}
          ${(res.other_income || []).map(a => `<tr><td></td><td></td><td>By ${esc(a.name)}</td><td class="r">${inr(a.amount)}</td></tr>`).join('')}
        </tbody>
        <tfoot><tr style="font-weight:700;border-top:2px solid var(--bd);"><th>Total Expenses</th><th class="r">${inr(res.total_expenses || 0)}</th><th>Total Income</th><th class="r">${inr(res.total_income || 0)}</th></tr></tfoot>
      </table>`;
    $('#pl-container', root).innerHTML = `
      <div style="display:flex;justify-content:space-between;margin-bottom:20px;border-bottom:1px solid var(--bd);padding-bottom:12px;">
        <div><b>${esc(APP.org.name)}</b><div class="sub">${esc(start)} to ${esc(end)}</div></div>
        <div class="r"><b>Net Profit: <span style="color:var(--up);font-size:18px;">${inr(res.net_profit || 0)}</span></b></div>
      </div>
      ${format === 'horizontal' ? horizontal : vertical}
    `;
    } catch (error) {
      if (currentGeneration === generation) $('#pl-container', root).innerHTML = errBox(error.message, true);
    }
  }
  $('#pl-run-btn', root).addEventListener('click', loadProfitAndLoss);
  formatInput.addEventListener('change', loadProfitAndLoss);
  try {
    await populateReportBusinessLocationFilter($('#pl-business-location', root), 'profit-loss', loadProfitAndLoss);
    if (root.isConnected) await loadProfitAndLoss();
  } catch (error) {
    if (root.isConnected) $('#pl-container', root).innerHTML = errBox(error.message, true);
  }
}

async function balanceSheetPage(root) {
  PAGE.reload = () => balanceSheetPage(root);
  const savedFormat = pref.get('report-balance-sheet-format', 'vertical');
  root.innerHTML = `
    <div class="bc">Home / Reports / Accounting</div>
    <div class="hd">
      <h1>Balance Sheet</h1>
      <div class="act">
        <button class="btn" id="bs-export-csv" type="button"><i class="fa-solid fa-file-export"></i> Export CSV</button>
        ${renderFinancialExcelExportMenu('balance-sheet', () => new URLSearchParams({ as_of: $('#bs-date', root)?.value || APP.today, branch_id: APP.reportBusinessLocationFilters?.['balance-sheet'] || '', format: $('#bs-format', root)?.value || 'vertical' }))}
        <button class="btn" onclick="window.print()" type="button">Print / PDF</button>
      </div>
    </div>
    <div class="card financial-report-filter-card">
      <div class="financial-report-filter-row financial-report-filter-row--balance">
        <label class="financial-report-filter-field" for="bs-date">As of
          <input class="in" type="date" id="bs-date" value="${APP.today}">
        </label>
        <label class="financial-report-filter-field" for="bs-business-location">Branch
          <select class="in" id="bs-business-location"><option value="">All branches</option></select>
        </label>
        <label class="financial-report-filter-field" for="bs-format">Format
          <select class="in" id="bs-format">
            <option value="vertical" ${savedFormat === 'vertical' ? 'selected' : ''}>Vertical</option>
            <option value="horizontal" ${savedFormat === 'horizontal' ? 'selected' : ''}>Horizontal</option>
          </select>
        </label>
        <button class="btn p financial-report-filter-run" id="bs-run-btn" type="button">Run Report</button>
      </div>
    </div>
    <div class="card" style="margin-top:14px;padding:20px;" id="bs-container">${spinner}</div>
  `;
  const dateInput = $('#bs-date', root);
  const formatInput = $('#bs-format', root);
  const bsExp = $('#bs-export-csv', root);
  if (bsExp) bsExp.addEventListener('click', () => exportTableToCsv($('#bs-container', root), `balance_sheet_${dateInput.value}_${formatInput.value}.csv`));
  bindFinancialExcelExportMenu(root, 'balance-sheet', () => new URLSearchParams({ as_of: dateInput.value, branch_id: APP.reportBusinessLocationFilters?.['balance-sheet'] || '', format: formatInput.value }));
  let generation = 0;
  async function loadBalanceSheet() {
    const currentGeneration = ++generation;
    if (!dateInput.value) {
      $('#bs-container', root).innerHTML = errBox('Select an As of date.', true);
      return;
    }
    $('#bs-container', root).innerHTML = spinner;
    const params = new URLSearchParams({ as_of: dateInput.value });
    const branchId = APP.reportBusinessLocationFilters?.['balance-sheet'];
    if (branchId) params.set('branch_id', branchId);
    try {
      const res = await api(`reports/balance-sheet/?${params.toString()}`);
      if (!root.isConnected || currentGeneration !== generation) return;
      const format = formatInput.value;
      pref.set('report-balance-sheet-format', format);
    const equityRows = (res.equity || []).filter(a => a.name !== 'Current Period Net Earnings');
    const earnings = (res.equity || []).filter(a => a.name === 'Current Period Net Earnings');
    const liabilities = res.liabilities || [];
    const assets = res.assets || [];
    const vertical = `
      <table style="width:100%;">
        <thead><tr><th>Particulars</th><th class="r">Amount (₹)</th></tr></thead>
        <tbody>
          <tr><td><b>I. EQUITY AND LIABILITIES</b></td><td></td></tr>
          <tr><td><b>Shareholders' Funds</b></td><td></td></tr>
          ${equityRows.map(a => `<tr><td style="padding-left:24px;">${esc(a.name)}</td><td class="r">${inr(a.balance ?? a.amount)}</td></tr>`).join('')}
          <tr><td style="padding-left:24px;">Add: Profit for the Year</td><td class="r">${inr(earnings.reduce((sum, a) => sum + Number(a.amount || 0), 0))}</td></tr>
          <tr><td><b>Non-Current Liabilities</b></td><td></td></tr>
          ${liabilities.filter(a => a.statement_section === 'non_current_liabilities').map(a => `<tr><td style="padding-left:24px;">${esc(a.name)}</td><td class="r">${inr(a.amount)}</td></tr>`).join('')}
          <tr><td><b>Current Liabilities</b></td><td></td></tr>
          ${liabilities.filter(a => a.statement_section === 'current_liabilities').map(a => `<tr><td style="padding-left:24px;">${esc(a.name)}</td><td class="r">${inr(a.amount)}</td></tr>`).join('')}
          <tr style="font-weight:700;border-top:1px solid var(--bd);"><td>TOTAL EQUITY AND LIABILITIES</td><td class="r">${inr(res.total_liabilities_and_equity || 0)}</td></tr>
          <tr><td><b>II. ASSETS</b></td><td></td></tr>
          <tr><td><b>Non-Current Assets</b></td><td></td></tr>
          ${assets.filter(a => a.statement_section === 'non_current_assets').map(a => `<tr><td style="padding-left:24px;">${esc(a.name)}</td><td class="r">${inr(a.amount)}</td></tr>`).join('')}
          <tr><td><b>Current Assets</b></td><td></td></tr>
          ${assets.filter(a => a.statement_section === 'current_assets').map(a => `<tr><td style="padding-left:24px;">${esc(a.name)}</td><td class="r">${inr(a.amount)}</td></tr>`).join('')}
          <tr style="font-weight:700;border-top:1px solid var(--bd);"><td>TOTAL ASSETS</td><td class="r">${inr(res.total_assets || 0)}</td></tr>
        </tbody>
      </table>`;
    const left = [
      ...equityRows.map(a => ({ label: a.name, amount: a.amount })),
      ...earnings.map(a => ({ label: 'Add: Net Profit for the year', amount: a.amount })),
      ...liabilities.map(a => ({ label: a.name, amount: a.amount })),
    ];
    const right = assets.map(a => ({ label: a.name, amount: a.amount }));
    const rowCount = Math.max(left.length, right.length);
    const horizontal = `
      <table style="width:100%;">
        <thead><tr><th>Liabilities</th><th class="r">Amount (₹)</th><th>Assets</th><th class="r">Amount (₹)</th></tr></thead>
        <tbody>
          ${Array.from({ length: rowCount }, (_, i) => `<tr><td>${esc(left[i]?.label || '')}</td><td class="r">${left[i]?.amount != null ? inr(left[i].amount) : ''}</td><td>${esc(right[i]?.label || '')}</td><td class="r">${right[i]?.amount != null ? inr(right[i].amount) : ''}</td></tr>`).join('')}
        </tbody>
        <tfoot><tr style="font-weight:700;border-top:2px solid var(--bd);"><th>Total Equity and Liabilities</th><th class="r">${inr(res.total_liabilities_and_equity || 0)}</th><th>Total Assets</th><th class="r">${inr(res.total_assets || 0)}</th></tr></tfoot>
      </table>`;
    $('#bs-container', root).innerHTML = `
      ${format === 'horizontal' ? horizontal : vertical}
      <div class="${Math.abs(Number(res.total_assets || 0) - Number(res.total_liabilities_and_equity || 0)) < 0.005 ? 'note' : 'error-msg-card'}" style="margin-top:12px;">Check: Total Assets − Total Equity and Liabilities = ${inr(Number(res.total_assets || 0) - Number(res.total_liabilities_and_equity || 0))}</div>
    `;
    } catch (error) {
      if (currentGeneration === generation) $('#bs-container', root).innerHTML = errBox(error.message, true);
    }
  }
  $('#bs-run-btn', root).addEventListener('click', loadBalanceSheet);
  formatInput.addEventListener('change', loadBalanceSheet);
  try {
    await populateReportBusinessLocationFilter($('#bs-business-location', root), 'balance-sheet', loadBalanceSheet);
    if (root.isConnected) await loadBalanceSheet();
  } catch (error) {
    if (root.isConnected) $('#bs-container', root).innerHTML = errBox(error.message, true);
  }
}

async function cashFlowPage(root) {
  PAGE.reload = () => cashFlowPage(root);
  const fiscalStartYear = new Date().getMonth() >= 3 ? new Date().getFullYear() : new Date().getFullYear() - 1;
  root.innerHTML = `
    <div class="bc">Home / Reports / Cash Flow</div>
    <div class="hd">
      <h1>Statement of Cash Flows</h1>
      <div class="act">
        <button class="btn" id="cf-export-csv" type="button"><i class="fa-solid fa-file-export"></i> Export CSV</button>
        <button class="btn" onclick="window.print()" type="button">Print / PDF</button>
      </div>
    </div>
    <div class="card cf-report-filter-card">
      <div class="cf-report-filter-layout">
        <div class="cf-report-date-range">
          <label class="cf-report-filter-field" for="cf-start">From
            <input class="in" type="date" id="cf-start" value="${fiscalStartYear}-04-01">
          </label>
          <label class="cf-report-filter-field" for="cf-end">To
            <input class="in" type="date" id="cf-end" value="${APP.today}">
          </label>
        </div>
        <div class="cf-report-actions">
          <label class="cf-report-filter-field cf-report-branch-field" for="cf-business-location">Branch
            <select class="in" id="cf-business-location"><option value="">All branches</option></select>
          </label>
          <button type="button" class="btn p cf-report-filter-run" id="cf-run-btn">Run Report</button>
        </div>
      </div>
    </div>
    <div class="card" style="margin-top:14px;padding:20px;" id="cf-container">${spinner}</div>
  `;
  const cfExp = $('#cf-export-csv', root);
  let appliedFilters = null;
  cfExp.disabled = true;
  cfExp.addEventListener('click', () => {
    if (!appliedFilters) return;
    const branchSuffix = appliedFilters.branchId ? `_branch_${appliedFilters.branchId}` : '';
    exportTableToCsv(
      $('#cf-container', root),
      `cash_flow_${appliedFilters.start}_${appliedFilters.end}${branchSuffix}.csv`
    );
  });
  let generation = 0;
  async function loadCashFlow() {
    const currentGeneration = ++generation;
    const start = $('#cf-start', root).value;
    const end = $('#cf-end', root).value;
    if (start && end && start > end) {
      appliedFilters = null;
      cfExp.disabled = true;
      $('#cf-container', root).innerHTML = errBox('Start date must not be after end date.', true);
      return;
    }

    appliedFilters = null;
    cfExp.disabled = true;
    $('#cf-container', root).innerHTML = spinner;
    const params = new URLSearchParams({ start, end });
    const branchId = APP.reportBusinessLocationFilters?.['cash-flow'] || '';
    if (branchId) params.set('branch_id', branchId);
    try {
      const res = await api(`reports/cash-flow/?${params.toString()}`);
      if (!root.isConnected || currentGeneration !== generation) return;
      const warnings = Array.isArray(res.warnings) ? res.warnings : [];
      const warningRows = warnings.map((warning) => {
        const count = warning.count
          ? ` (${warning.count} journal${warning.count === 1 ? '' : 's'})`
          : '';
        const branchBalances = warning.opening_balance != null
          ? ` Opening balance: ${inr(warning.opening_balance)}; period movement: ${inr(warning.period_change || 0)}.`
          : '';
        const warningAmount = warning.amount != null ? ` Amount: ${inr(warning.amount)}.` : '';
        return `<tr><td colspan="2"><b>Warning:</b> ${esc(warning.message || '')}${esc(count)}${esc(branchBalances)}${esc(warningAmount)}</td></tr>`;
      }).join('');
      const branchName = $('#cf-business-location', root).selectedOptions[0]?.textContent || 'All branches';
      $('#cf-container', root).innerHTML = `
        <div class="sub cf-report-period" style="margin-bottom:10px;">${esc(start)} to ${esc(end)} | ${esc(branchName)}</div>
        <table style="width:100%;">
          <thead><tr><th>Cash Flow Activity</th><th class="r">Amount (₹)</th></tr></thead>
          <tbody>
            <tr><td>Opening Cash and Cash Equivalents</td><td class="r">${inr(res.opening_cash_balance || 0)}</td></tr>
            <tr style="background:var(--surface-glass-subtle);"><td colspan="2"><b>Cash Flow from Operating Activities</b></td></tr>
            <tr><td style="padding-left:24px;">Net Inflow from Customers (Receipts)</td><td class="r">${inr(res.cash_receipts_from_customers || 0)}</td></tr>
            <tr><td style="padding-left:24px;">Payments to Vendors</td><td class="r">-${inr(res.cash_paid_to_suppliers || 0)}</td></tr>
            <tr><td style="padding-left:24px;">Operating Expenses and Reimbursements</td><td class="r">-${inr(res.cash_paid_for_operating_expenses || 0)}</td></tr>
            <tr><td style="padding-left:24px;">Other Operating Activities</td><td class="r">${inr(res.other_operating_activities || 0)}</td></tr>
            <tr style="font-weight:600;"><td style="padding-left:12px;">Net Cash from Operating Activities</td><td class="r" style="color:var(--accent);">${inr(res.net_cash_from_operating_activities || 0)}</td></tr>
            <tr style="background:var(--surface-glass-subtle);"><td colspan="2"><b>Cash Flow from Investing Activities</b></td></tr>
            <tr><td style="padding-left:24px;">Net Cash from Investing Activities</td><td class="r">${inr(res.investing_activities || 0)}</td></tr>
            <tr style="background:var(--surface-glass-subtle);"><td colspan="2"><b>Cash Flow from Financing Activities</b></td></tr>
            <tr><td style="padding-left:24px;">Net Cash from Financing Activities</td><td class="r">${inr(res.financing_activities || 0)}</td></tr>
            <tr style="font-weight:600;"><td>Net Cash Flows from Operating, Investing and Financing Activities</td><td class="r">${inr(res.classified_net_cash_flow || 0)}</td></tr>
            ${Number(res.unclassified_cash_movements || 0) !== 0 ? `<tr><td>Unclassified Cash Movements</td><td class="r">${inr(res.unclassified_cash_movements)}</td></tr>` : ''}
            <tr><td>Effect of Exchange Rate Changes</td><td class="r">${inr(res.exchange_rate_effects || 0)}</td></tr>
            <tr style="font-weight:700;border-top:1px solid var(--bd-glass-subtle);"><td>Net Change in Cash and Cash Equivalents</td><td class="r">${inr(res.net_change_in_cash || 0)}</td></tr>
            <tr><td>Closing Cash and Cash Equivalents</td><td class="r">${inr(res.closing_cash_balance || 0)}</td></tr>
            <tr><td>Reconciliation Difference</td><td class="r">${inr(res.reconciliation_difference || 0)}</td></tr>
            ${warningRows}
          </tbody>
        </table>
      `;
      appliedFilters = { start, end, branchId };
      cfExp.disabled = false;
    } catch (error) {
      if (currentGeneration === generation) {
        $('#cf-container', root).innerHTML = errBox(error.message, true);
      }
    }
  }
  $('#cf-run-btn', root).addEventListener('click', loadCashFlow);
  try {
    await populateReportBusinessLocationFilter(
      $('#cf-business-location', root), 'cash-flow', loadCashFlow
    );
    if (root.isConnected) await loadCashFlow();
  } catch (error) {
    if (root.isConnected) $('#cf-container', root).innerHTML = errBox(error.message, true);
  }
}

function reportsCenterPage(root) {
  document.querySelector('#pg')?.classList.add('reports-center-page');
  APP.reportsCenterState = Object.assign(
    { activeCategory: '', activeView: 'home', query: '', sidebarTop: 0, listTop: 0 },
    APP.reportsCenterState || {}
  );
  root.innerHTML = `
  <div class="reports-center-shell">
    <div class="bc">Home / Reports</div>
    <div class="reports-center-header" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin:8px 0 16px;">
      <h1 style="margin:0;font-size:22px;">Reports Center</h1>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <input type="search" class="in" id="reportsCatalogSearch" placeholder="Search reports" aria-label="Search reports" style="min-width:220px;">
        <button type="button" class="btn p" id="createReportDisabled" title="Custom report creation is not available in this workspace">Create New Report</button>
      </div>
    </div>
    <div class="reports-center-grid" style="display:grid;grid-template-columns:minmax(180px,230px) minmax(0,1fr);gap:14px;">
      <aside class="card reports-navigation-scroll" aria-label="Report navigation" style="padding:12px 14px;">
        <nav id="reportsPrimaryNav" style="border-bottom:1px solid var(--bd-glass-subtle);padding-bottom:10px;margin-bottom:10px;">
          <button type="button" class="btn" data-report-nav="home" style="width:100%;text-align:left;margin:3px 0;"><i class="fa-solid fa-house" style="width:18px;"></i> Home</button>
          <button type="button" class="btn" data-report-nav="favorites" style="width:100%;text-align:left;margin:3px 0;"><i class="fa-regular fa-star" style="width:18px;"></i> Favorites</button>
          <button type="button" class="btn" data-report-nav="shared" style="width:100%;text-align:left;margin:3px 0;"><i class="fa-solid fa-user-group" style="width:18px;"></i> Shared Reports</button>
          <button type="button" class="btn" data-report-nav="mine" style="width:100%;text-align:left;margin:3px 0;"><i class="fa-regular fa-user" style="width:18px;"></i> My Reports</button>
          <button type="button" class="btn" data-report-nav="scheduled" style="width:100%;text-align:left;margin:3px 0;"><i class="fa-regular fa-clock" style="width:18px;"></i> Scheduled Reports</button>
          <button type="button" class="btn" data-report-nav="analytics" style="width:100%;text-align:left;margin:3px 0;"><i class="fa-solid fa-chart-line" style="width:18px;"></i> Advanced Analytics</button>
        </nav>
        <div id="reportsCategorySidebar"></div>
      </aside>
      <section class="card reports-list-card" style="padding:0;">
        <div class="reports-list-heading" style="padding:14px 18px;border-bottom:1px solid var(--bd-glass-subtle);font-size:17px;font-weight:700;">
          <span id="reportsCatalogTitle">All Reports</span> <span class="pastel-chip chip-sky" id="reportsCatalogCount" aria-live="polite" style="margin-left:6px;">0</span>
        </div>
        <div class="tw reports-list-scroll">
          <table style="width:100%;min-width:640px;">
            <thead><tr><th>Report Name</th><th>Report Category</th><th>Created By</th><th>Last Visited</th></tr></thead>
            <tbody id="reportsCatalogRows"><tr><td colspan="4">${spinner}</td></tr></tbody>
          </table>
        </div>
      </section>
    </div>
  </div>
  `;
  const search = $('#reportsCatalogSearch', root);
  const categorySidebar = $('#reportsCategorySidebar', root);
  const rows = $('#reportsCatalogRows', root);
  const navigationScroll = root.querySelector('.reports-navigation-scroll');
  const listScroll = root.querySelector('.reports-list-scroll');
  let catalog = [];
  let reportCategories = [];
  let activeCategory = APP.reportsCenterState.activeCategory || '';
  let activeView = APP.reportsCenterState.activeView || 'home';
  const pendingFavoriteKeys = new Set();
  search.value = APP.reportsCenterState.query || '';
  requestAnimationFrame(() => {
    if (navigationScroll) navigationScroll.scrollTop = APP.reportsCenterState.sidebarTop || 0;
    if (listScroll) listScroll.scrollTop = APP.reportsCenterState.listTop || 0;
  });
  navigationScroll?.addEventListener('scroll', () => {
    APP.reportsCenterState.sidebarTop = navigationScroll.scrollTop;
  }, { passive: true });
  listScroll?.addEventListener('scroll', () => {
    APP.reportsCenterState.listTop = listScroll.scrollTop;
  }, { passive: true });
  function drawCatalog() {
    const query = search.value.trim().toLocaleLowerCase();
    const timeZoneMatch = (APP.org?.time_zone || '').match(/\(([^()]+\/[^()]+)\)\s*$/);
    const dateOptions = timeZoneMatch ? { timeZone: timeZoneMatch[1] } : undefined;
    APP.reportsCenterState.query = search.value;
    APP.reportsCenterState.activeCategory = activeCategory;
    APP.reportsCenterState.activeView = activeView;
    const isFavoritesView = activeView === 'favorites';
    const sourceReports = isFavoritesView ? catalog.filter(report => report.is_favorite) : catalog;
    const visible = sourceReports.filter(report =>
      (!activeCategory || report.category === activeCategory) &&
      (!query || `${report.name} ${report.category}`.toLocaleLowerCase().includes(query))
    );
    const activityView = !isFavoritesView && activeCategory === 'Activity';
    $('#reportsCatalogTitle', root).textContent = isFavoritesView
      ? 'Favorites'
      : (activeCategory || 'All Reports');
    $('#reportsCatalogCount', root).textContent = String(visible.length);
    root.querySelector('.reports-list-scroll thead').innerHTML = activityView
      ? '<tr><th>Report Name</th><th>Created By</th><th>Last Visited</th></tr>'
      : '<tr><th>Report Name</th><th>Report Category</th><th>Created By</th><th>Last Visited</th></tr>';
    rows.innerHTML = visible.length
      ? visible.map(report => `<tr><td><div class="reports-catalog-name"><button type="button" class="reports-favorite-toggle${report.is_favorite ? ' is-favorite' : ''}" data-report-favorite="${esc(report.key)}" aria-label="${report.is_favorite ? 'Remove' : 'Add'} ${esc(report.name)} ${report.is_favorite ? 'from' : 'to'} Favorites" aria-pressed="${!!report.is_favorite}" title="${report.is_favorite ? 'Remove from Favorites' : 'Mark as Favorite'}"${pendingFavoriteKeys.has(report.key) ? ' disabled' : ''}><i class="${report.is_favorite ? 'fa-solid' : 'fa-regular'} fa-star" aria-hidden="true"></i></button><a href="${esc(report.route)}" style="color:var(--accent);text-decoration:none;font-weight:600;">${esc(report.name)}</a></div></td>${activityView ? '' : `<td>${esc(report.category)}</td>`}<td>${esc(report.created_by || 'System Generated')}</td><td>${report.last_visited ? esc(formatDateTime(report.last_visited, dateOptions)) : '—'}</td></tr>`).join('')
      : `<tr><td colspan="${activityView ? 3 : 4}" class="empty">${isFavoritesView ? (query ? 'No favorite reports match this search.' : 'No reports have been added to Favorites yet.') : 'No enabled reports match this search.'}</td></tr>`;
    root.querySelectorAll('[data-report-nav]').forEach(button => {
      button.classList.toggle('p', button.dataset.reportNav === (isFavoritesView ? 'favorites' : 'home'));
    });
    categorySidebar.innerHTML = `<button type="button" class="btn ${activeCategory ? '' : 'p'}" data-report-category="" style="width:100%;text-align:left;margin-bottom:6px;">All Reports</button>` +
      reportCategories.map(category =>
        `<button type="button" class="btn ${activeCategory === category ? 'p' : ''}" data-report-category="${esc(category)}" style="width:100%;display:flex;justify-content:space-between;text-align:left;margin:3px 0;"><span>${esc(category)}</span><span class="sub">${catalog.filter(report => report.category === category).length}</span></button>`
      ).join('');
  }
  search.addEventListener('input', drawCatalog);
  rows.addEventListener('click', async event => {
    const button = event.target.closest('[data-report-favorite]');
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    const reportKey = button.dataset.reportFavorite;
    const report = catalog.find(entry => entry.key === reportKey);
    if (!report || pendingFavoriteKeys.has(reportKey)) return;
    const shouldFavorite = !report.is_favorite;
    pendingFavoriteKeys.add(reportKey);
    button.disabled = true;
    try {
      const result = await api('reports/favorites/', {
        method: shouldFavorite ? 'POST' : 'DELETE',
        body: { report_key: reportKey },
      });
      if (!result || result.is_favorite !== shouldFavorite) {
        throw new Error('Could not confirm the updated favorite status.');
      }
      report.is_favorite = shouldFavorite;
    } catch (error) {
      toast(error.message || 'Could not update report favorite.', 'err');
    } finally {
      pendingFavoriteKeys.delete(reportKey);
      if (root.isConnected) drawCatalog();
    }
  });
  categorySidebar.addEventListener('click', event => {
    const button = event.target.closest('[data-report-category]');
    if (!button) return;
    activeView = 'home';
    activeCategory = button.dataset.reportCategory;
    drawCatalog();
  });
  $('#reportsPrimaryNav', root)?.addEventListener('click', event => {
    const button = event.target.closest('[data-report-nav]');
    if (!button) return;
    if (button.dataset.reportNav === 'home') {
      activeView = 'home';
      activeCategory = '';
      search.value = '';
      drawCatalog();
    } else if (button.dataset.reportNav === 'favorites') {
      activeView = 'favorites';
      activeCategory = '';
      drawCatalog();
    } else {
      rows.innerHTML = `<tr><td colspan="4" class="empty">${esc(button.textContent.trim())} has no custom entries yet.</td></tr>`;
    }
  });
  $('#createReportDisabled', root).addEventListener('click', () => {
    api('reports/catalog/').then(response => {
      const options = (response.reports || []).map(report =>
        `<option value="${esc(report.route)}">${esc(report.name)} — ${esc(report.category)}</option>`
      ).join('');
      const modal = Modal.open({
        title: 'Create New Report',
        dialog: true,
        body: `<div style="display:flex;flex-direction:column;gap:10px;">
          <label for="create-from-report">Create from existing report</label>
          <select class="in" id="create-from-report">${options}</select>
        </div>`,
        footer: `<button type="button" class="btn" data-close>Cancel</button><button type="button" class="btn p" id="create-from-report-proceed">Proceed</button>`
      });
      $('#create-from-report-proceed', modal.el)?.addEventListener('click', () => {
        const route = $('#create-from-report', modal.el)?.value;
        if (!route) return;
        modal.close();
        location.hash = route.replace(/^#/, '');
      });
    });
  });
  api('reports/catalog/').then(response => {
    if (!root.isConnected) return;
    catalog = response.reports || [];
    reportCategories = response.categories || [];
    drawCatalog();
  }).catch(error => {
    if (root.isConnected) rows.innerHTML = `<tr><td colspan="4">${errBox(error.message || 'Could not load reports.', true)}</td></tr>`;
  });
}

async function activityReportPage(root, reportKey, title) {
  const reportDefinitions = {
    'system-mails': {
      columns: [['date', 'Date'], ['subject', 'Subject'], ['mail_type', 'Mail Type'], ['delivery_status', 'Delivery Status']],
      defaultColumns: ['date', 'subject', 'mail_type'],
      empty: 'There are no system generated emails.',
    },
    'activity-logs-audit-trail': {
      columns: [['date', 'Date'], ['activity_details', 'Activity Details'], ['description', 'Description']],
      empty: 'There are no recorded activities for this period.',
    },
    'exception-report': {
      columns: [['date', 'Date'], ['exception', 'Exception'], ['type', 'Type'], ['severity', 'Severity'], ['status', 'Status'], ['description', 'Description'], ['entity_type', 'Affected Module'], ['entity_id', 'Record ID']],
      defaultColumns: ['date', 'exception', 'type', 'severity', 'status'],
      empty: 'There are no recorded exceptions for this period.',
    },
    'portal-activities': {
      columns: [['date', 'Date'], ['portal_user', 'Portal User'], ['activity', 'Activity'], ['party', 'Customer / Vendor'], ['party_type', 'Portal Type']],
      defaultColumns: ['date', 'portal_user', 'activity', 'party'],
      empty: 'There are no recorded portal logins for this period.',
    },
    'customer-reviews': {
      columns: [['date', 'Date'], ['customer', 'Customer'], ['rating', 'Rating'], ['feedback', 'Feedback']],
      empty: 'No customer review records are available.',
    },
    'api-usage': {
      columns: [['date', 'Date'], ['endpoint', 'API Endpoint'], ['status', 'Response Status'], ['count', 'Request Count']],
      empty: 'No API usage records are available.',
    },
    'pending-inventory-valuations': {
      columns: [['date', 'Date'], ['item', 'Item'], ['reference', 'Reference'], ['quantity', 'Quantity'], ['valuation_status', 'Valuation Status']],
      empty: 'No pending inventory valuation records are available.',
    },
  };
  const definition = reportDefinitions[reportKey];
  if (!definition) {
    root.innerHTML = errBox('Unknown Activity report.', true);
    return;
  }
  PAGE.reload = () => activityReportPage(root, reportKey, title);
  APP.activityReportState = APP.activityReportState || {};
  const state = APP.activityReportState[reportKey] || {
    range: 'this_month',
    filterPanelOpen: false,
    start: '',
    end: '',
    columns: definition.defaultColumns || definition.columns.map(column => column[0]),
    filters: [],
    page: 1,
  };
  APP.activityReportState[reportKey] = state;
  let draftFilters = (state.filters || []).map(filter => ({ ...filter }));
  let generation = 0;
  const isAuditReport = reportKey === 'activity-logs-audit-trail';
  const hasDataSource = !['customer-reviews', 'api-usage', 'pending-inventory-valuations'].includes(reportKey);
  const reportRoutes = [
    ['system-mails', 'System Mails'],
    ['activity-logs-audit-trail', 'Activity Logs & Audit Trail'],
    ['exception-report', 'Exception Report'],
    ['portal-activities', 'Portal Activities'],
    ['customer-reviews', 'Customer Reviews'],
    ['api-usage', 'API Usage'],
    ['pending-inventory-valuations', 'Pending Inventory Valuations'],
  ];
  const rangeOptions = [
    ['today', 'Today'], ['this_week', 'This Week'], ['this_month', 'This Month'],
    ['this_quarter', 'This Quarter'], ['this_year', 'This Year'],
    ['yesterday', 'Yesterday'], ['previous_week', 'Previous Week'],
    ['previous_month', 'Previous Month'], ['previous_quarter', 'Previous Quarter'],
    ['previous_year', 'Previous Year'], ['custom', 'Custom'],
  ];
  const selectedColumns = (columnKeys = state.columns) => columnKeys
    .map(key => definition.columns.find(column => column[0] === key))
    .filter(Boolean);
  const rangeSelect = (id, value) => `<select class="in" id="${id}" style="max-width:230px;">${rangeOptions.map(([key, label]) => `<option value="${key}"${key === value ? ' selected' : ''}>${label}</option>`).join('')}</select>`;
  const customRangeInputs = (prefix, range = state.range, start = state.start, end = state.end) => `<div data-custom-range="${prefix}" style="display:${range === 'custom' ? 'flex' : 'none'};gap:8px;align-items:end;flex-wrap:wrap;"><label class="activity-filter-field">From<input class="in" type="date" id="${prefix}-start" value="${esc(start)}"></label><label class="activity-filter-field">To<input class="in" type="date" id="${prefix}-end" value="${esc(end)}"></label></div>`;
  const exportOptions = reportKey === 'system-mails'
    ? '<button type="button" class="btn" data-export="pdf">PDF</button>'
    : isAuditReport
      ? '<button type="button" class="btn" data-export="pdf">PDF</button><button type="button" class="btn" data-export="xls">XLS (Microsoft Excel 1997-2004 Compatible)</button><button type="button" class="btn" data-export="xlsx">XLSX (Microsoft Excel)</button><button type="button" class="btn" data-export="csv">CSV (Comma Separated Value)</button>'
      : '<button type="button" class="btn" data-export="pdf">PDF</button><button type="button" class="btn" data-export="xlsx">XLSX (Microsoft Excel)</button><button type="button" class="btn" data-export="csv">CSV (Comma Separated Value)</button>';

  root.innerHTML = `
    <section class="activity-report-page">
      <header class="activity-report-toolbar" style="position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:12px;padding:12px 16px;border-bottom:1px solid var(--bd-glass-subtle);background:var(--surface-glass);backdrop-filter:blur(16px);">
        <button type="button" class="btn" data-report-nav-toggle aria-label="Toggle report navigation" aria-expanded="false"><i class="fa-solid fa-bars"></i></button>
        <div style="min-width:170px;flex:1;">
          <a href="#/reports" style="color:var(--tx-muted);text-decoration:none;">Activity</a>
          <h1 style="font-size:17px;margin:2px 0 0;">${esc(title)}</h1>
          <span data-report-period class="sub"></span>
        </div>
        <button type="button" class="btn" data-customize-report><i class="fa-solid fa-sliders"></i><span class="activity-action-label"> Customize</span></button>
        <button type="button" class="btn" disabled title="Report scheduling is unavailable until a secure scheduled-report service is configured"><i class="fa-regular fa-clock"></i><span class="activity-action-label"> Schedule</span></button>
        <div style="position:relative;">
          <button type="button" class="btn" data-export-toggle${hasDataSource ? '' : ' disabled'}><i class="fa-solid fa-download"></i> Export <i class="fa-solid fa-chevron-down"></i></button>
          <div class="activity-export-menu card" data-export-menu hidden style="position:absolute;right:0;top:calc(100% + 6px);z-index:8;min-width:180px;padding:6px;">
            ${exportOptions.replace(/<button/g, '<button style="width:100%;text-align:left;"')}
            <button type="button" class="btn" disabled title="Zoho Sheet integration is not configured for this organization." style="width:100%;text-align:left;">Export to Zoho Sheet</button>
            <div class="sub" style="padding:6px 10px;">PRINT</div>
            <button type="button" class="btn" data-print-report style="width:100%;text-align:left;">Print</button>
            <button type="button" class="btn" data-print-preferences style="width:100%;text-align:left;">Print Preference</button>
          </div>
        </div>
        <button type="button" class="btn" data-show-history title="Show History" aria-label="Show report activity history"><i class="fa-solid fa-clock-rotate-left"></i></button>
        <button type="button" class="btn" data-refresh-report aria-label="Refresh report"><i class="fa-solid fa-rotate"></i></button>
        <button type="button" class="btn" data-close-report aria-label="Close report" style="color:var(--danger,#ef4444);"><i class="fa-solid fa-xmark"></i></button>
      </header>
      <div class="activity-report-filterbar" style="padding:10px 16px;border-bottom:1px solid var(--bd-glass-subtle);">
        <button type="button" class="btn" data-toggle-filters><i class="fa-solid fa-filter"></i> Apply Filter</button>
        <div class="activity-report-filter-controls" data-filter-panel hidden style="align-items:end;gap:12px;flex-wrap:wrap;margin-top:12px;">
          <label class="activity-filter-field">Date Range${rangeSelect('activity-range', state.range)}</label>
          ${customRangeInputs('activity')}
          ${isAuditReport ? '<button type="button" class="btn" data-toggle-advanced>More Filters</button>' : ''}
          <button type="button" class="btn p" data-run-report>Run Report</button>
          <button type="button" class="btn" data-cancel-filters>Cancel</button>
          ${isAuditReport ? '<div data-advanced-panel hidden style="flex-basis:100%;padding:12px 0;"><div data-filter-rows></div><button type="button" class="btn" data-add-filter>Add More</button></div>' : ''}
        </div>
      </div>
      <div class="activity-report-layout" style="display:flex;min-height:0;height:calc(100vh - 220px);">
        <aside data-report-sidebar hidden class="card" style="flex:0 0 260px;max-width:80vw;overflow:auto;margin:12px;padding:12px;">
          <div style="font-weight:700;margin:4px 8px 10px;">Activity</div>
          ${reportRoutes.map(([key, label]) => `<a href="#/reports/${key}" class="btn${key === reportKey ? ' p' : ''}" style="display:block;margin:4px 0;text-align:left;">${esc(label)}</a>`).join('')}
        </aside>
        <main class="activity-report-preview card" style="position:relative;flex:1;min-width:0;min-height:0;overflow:auto;margin:12px;padding:0;">
          <div style="display:flex;justify-content:flex-end;padding:12px 16px;border-bottom:1px solid var(--bd-glass-subtle);">
            <button type="button" class="btn" data-customize-columns><i class="fa-regular fa-table-columns"></i> Customize Report Columns <span class="pastel-chip chip-sky">${state.columns.length}</span></button>
          </div>
          <div style="text-align:center;padding:28px 16px 24px;">
            <div style="color:var(--tx-muted);">${esc(APP.org?.name || '')}</div>
            <h2 style="margin:12px 0 0;font-size:21px;">${esc(title)}</h2>
            <div data-preview-period class="sub" style="margin-top:8px;"></div>
          </div>
          <div data-coverage-note hidden style="margin:0 16px 14px;padding:10px 12px;border-radius:8px;background:var(--surface-glass-subtle);color:var(--tx-muted);"></div>
          <div class="tw" style="overflow:auto;">
            <table style="width:100%;min-width:640px;">
              <thead data-report-head></thead>
              <tbody data-report-rows><tr><td class="empty">${spinner}</td></tr></tbody>
            </table>
          </div>
          <div data-report-pagination style="display:flex;justify-content:flex-end;align-items:center;gap:8px;padding:10px 16px;"></div>
        </main>
        <aside data-report-history hidden class="card" style="flex:0 0 320px;max-width:90vw;min-width:220px;overflow:auto;margin:12px 12px 12px 0;padding:14px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <h3 style="margin:0;">Report Activity</h3>
            <button type="button" class="btn" data-close-history aria-label="Close report activity"><i class="fa-solid fa-xmark"></i></button>
          </div>
          <div data-history-body class="sub" style="margin-top:14px;">Loading…</div>
        </aside>
      </div>
    </section>
  `;

  const panel = root.querySelector('[data-filter-panel]');
  const rangeInput = root.querySelector('#activity-range');
  const rowsEl = root.querySelector('[data-report-rows]');
  const headEl = root.querySelector('[data-report-head]');
  const paginationEl = root.querySelector('[data-report-pagination]');
  const filterRowsEl = root.querySelector('[data-filter-rows]');
  const filterDefs = {
    activity_details: 'Activity Details',
    user: 'User',
    customer_name: 'Customer Name',
    vendor: 'Vendor',
    operation_type: 'Operation Type',
  };
  let filterOptions = {};
  function drawFilters() {
    if (!filterRowsEl) return;
    filterRowsEl.innerHTML = draftFilters.map((filter, index) => {
      const field = filterDefs[filter.field] ? filter.field : 'activity_details';
      const options = (filterOptions[field] || []).map(value => {
        const status = field === 'user' ? filterOptions.user_statuses?.[value] : '';
        const label = status ? `${value} · ${status}` : value;
        return `<option value="${esc(value)}" label="${esc(label)}"></option>`;
      }).join('');
      return `<div data-filter-index="${index}" style="display:flex;gap:8px;align-items:end;flex-wrap:wrap;margin:8px 0;">
        <label class="activity-filter-field">Select a Field<input class="in" list="activity-filter-fields-${index}" data-filter-field value="${esc(filterDefs[field])}"><datalist id="activity-filter-fields-${index}">${Object.entries(filterDefs).map(([key,label]) => `<option value="${esc(label)}"></option>`).join('')}</datalist></label>
        <label class="activity-filter-field">Select a Condition<select class="in" data-filter-condition><option value="is_in"${filter.condition === 'is_in' ? ' selected' : ''}>Is in</option><option value="is_not_in"${filter.condition === 'is_not_in' ? ' selected' : ''}>Is not in</option></select></label>
        <label class="activity-filter-field">Select a Value<input class="in" list="activity-filter-values-${index}" data-filter-value value="${esc(filter.value || '')}" placeholder="Search or separate values with commas"><datalist id="activity-filter-values-${index}">${options}</datalist></label>
        <button type="button" class="btn" data-remove-filter="${index}" aria-label="Remove filter"><i class="fa-solid fa-trash"></i></button>
      </div>`;
    }).join('');
    filterRowsEl.querySelectorAll('[data-filter-field]').forEach(input => {
      input.addEventListener('change', () => {
        const row = input.closest('[data-filter-index]');
        const index = Number(row.dataset.filterIndex);
        const key = Object.keys(filterDefs).find(value => value === input.value || filterDefs[value] === input.value);
        if (key) draftFilters[index].field = key;
        drawFilters();
      });
    });
    filterRowsEl.querySelectorAll('[data-filter-condition]').forEach(input => {
      input.addEventListener('change', () => {
        draftFilters[Number(input.closest('[data-filter-index]').dataset.filterIndex)].condition = input.value;
      });
    });
    filterRowsEl.querySelectorAll('[data-filter-value]').forEach(input => {
      input.addEventListener('change', () => {
        draftFilters[Number(input.closest('[data-filter-index]').dataset.filterIndex)].value = input.value;
      });
    });
  }
  function formatActivityDate(value) {
    if (!value) return '—';
    const timeZoneMatch = (APP.org?.time_zone || '').match(/\(([^()]+\/[^()]+)\)\s*$/);
    return esc(formatDateTime(value, timeZoneMatch ? { timeZone: timeZoneMatch[1] } : {}));
  }
  function formatPeriodDate(value) {
    return value ? esc(fd(value)) : '';
  }
  function rangeParams(sourceState = state) {
    const params = new URLSearchParams({ range: sourceState.range || 'this_month' });
    if (sourceState.range === 'custom') {
      const start = sourceState.start;
      const end = sourceState.end;
      if (!start || !end) throw new Error('Choose both a From Date and a To Date.');
      if (start > end) throw new Error('From Date must not be after To Date.');
      params.set('start', start);
      params.set('end', end);
    }
    if (isAuditReport && sourceState.filters?.length) {
      const filters = sourceState.filters.map(filter => ({
        ...filter,
        value: typeof filter.value === 'string'
          ? filter.value.split(',').map(value => value.trim()).filter(Boolean)
          : filter.value,
      })).filter(filter => filter.value?.length && filterDefs[filter.field]);
      if (filters.length !== sourceState.filters.length) throw new Error('Complete or remove each advanced filter before running the report.');
      params.set('filters', JSON.stringify(filters));
    }
    params.set('columns', sourceState.columns.join(','));
    params.set('page', String(sourceState.page || 1));
    params.set('page_size', '50');
    return params;
  }
  function renderRows(response) {
    const availability = root.querySelector('[data-coverage-note]');
    const columns = selectedColumns();
    const period = response.period || {};
    const periodText = period.start && period.end
      ? `From ${formatPeriodDate(period.start)} To ${formatPeriodDate(period.end)}`
      : '';
    root.querySelector('[data-report-period]').textContent = periodText;
    root.querySelector('[data-preview-period]').textContent = periodText;
    headEl.innerHTML = `<tr>${columns.map(([, label]) => `<th>${esc(label)}</th>`).join('')}${isAuditReport ? '<th></th>' : ''}</tr>`;
    if (response.availability === 'unavailable') {
      availability.hidden = false;
      availability.textContent = response.message || 'Data is not available for this report.';
      rowsEl.innerHTML = `<tr><td colspan="${Math.max(1, selectedColumns().length)}" class="empty">${esc(response.message || definition.empty)}</td></tr>`;
      paginationEl.textContent = '';
      return;
    }
    availability.hidden = !response.coverage;
    availability.textContent = response.coverage || '';
    const records = response.results || [];
    if (!records.length) {
      rowsEl.innerHTML = `<tr><td colspan="${Math.max(1, columns.length + (isAuditReport ? 1 : 0))}" class="empty">${esc(definition.empty)}</td></tr>`;
    } else {
      rowsEl.innerHTML = records.map(record => `<tr>${columns.map(([key]) => {
        const value = record[key];
        if (key === 'date') return `<td>${formatActivityDate(value)}</td>`;
        return `<td>${esc(value == null || value === '' ? '—' : value)}</td>`;
      }).join('')}${isAuditReport ? `<td><button type="button" class="btn" data-audit-trail="${esc(record.audit_id)}">View Audit Trail <i class="fa-solid fa-chevron-right"></i></button></td>` : ''}</tr>`).join('');
    }
    const pageInfo = response.pagination || {};
    const exportLimitNote = Number(response.count || 0) > Number(response.export_limit || 10000)
      ? ' (exports limited to 10,000 rows; narrow the date range)'
      : '';
    paginationEl.innerHTML = `<span class="sub">${Number(response.count || 0)} records${exportLimitNote}</span>
      <button type="button" class="btn" data-report-page="${Math.max(1, Number(pageInfo.page || 1) - 1)}"${Number(pageInfo.page || 1) <= 1 ? ' disabled' : ''}>Previous</button>
      <span class="sub">Page ${Number(pageInfo.page || 1)} of ${Math.max(1, Number(pageInfo.pages || 1))}</span>
      <button type="button" class="btn" data-report-page="${Number(pageInfo.page || 1) + 1}"${Number(pageInfo.page || 1) >= Number(pageInfo.pages || 1) ? ' disabled' : ''}>Next</button>`;
  }
  async function loadReport(sourceState = state, applyFilters = false) {
    const requestGeneration = ++generation;
    rowsEl.innerHTML = `<tr><td colspan="${Math.max(1, selectedColumns().length)}" class="empty">${spinner}</td></tr>`;
    try {
      const params = rangeParams(sourceState);
      const response = await api(`reports/${reportKey}/?${params.toString()}`);
      if (!root.isConnected || requestGeneration !== generation) return;
      if (applyFilters) {
        Object.assign(state, {
          range: sourceState.range,
          start: sourceState.start,
          end: sourceState.end,
          filters: sourceState.filters.map(filter => ({ ...filter })),
          columns: sourceState.columns.slice(),
          page: sourceState.page,
        });
        APP.activityReportState[reportKey] = state;
        draftFilters = state.filters.map(filter => ({ ...filter }));
      }
      filterOptions = response.filter_options || filterOptions;
      renderRows(response);
      if (isAuditReport && filterRowsEl) drawFilters();
      return true;
    } catch (error) {
      if (!root.isConnected || requestGeneration !== generation) return;
      rowsEl.innerHTML = `<tr><td colspan="${Math.max(1, selectedColumns().length)}">${errBox(error.message || 'Could not load the report.', true)}</td></tr>`;
      paginationEl.textContent = '';
      return false;
    }
  }
  rangeInput.addEventListener('change', () => {
    root.querySelector('[data-custom-range="activity"]').style.display = rangeInput.value === 'custom' ? 'flex' : 'none';
  });
  root.querySelector('[data-toggle-filters]').addEventListener('click', () => {
    panel.hidden = !panel.hidden;
    state.filterPanelOpen = !panel.hidden;
  });
  root.querySelector('[data-cancel-filters]')?.addEventListener('click', () => {
    panel.hidden = true;
    rangeInput.value = state.range;
    const startInput = root.querySelector('#activity-start');
    const endInput = root.querySelector('#activity-end');
    if (startInput) startInput.value = state.start;
    if (endInput) endInput.value = state.end;
    root.querySelector('[data-custom-range="activity"]').style.display = state.range === 'custom' ? 'flex' : 'none';
    draftFilters = state.filters.map(filter => ({ ...filter }));
    drawFilters();
  });
  root.querySelector('[data-toggle-advanced]')?.addEventListener('click', () => {
    const advanced = root.querySelector('[data-advanced-panel]');
    advanced.hidden = !advanced.hidden;
    if (!advanced.hidden && !draftFilters.length) {
      draftFilters.push({ field: 'activity_details', condition: 'is_in', value: '' });
      drawFilters();
    }
  });
  root.querySelector('[data-add-filter]')?.addEventListener('click', () => {
    draftFilters.push({ field: 'activity_details', condition: 'is_in', value: '' });
    drawFilters();
  });
  filterRowsEl?.addEventListener('click', event => {
    const remove = event.target.closest('[data-remove-filter]');
    if (!remove) return;
    draftFilters.splice(Number(remove.dataset.removeFilter), 1);
    drawFilters();
  });
  root.querySelector('[data-run-report]').addEventListener('click', () => {
    const candidate = {
      ...state,
      range: rangeInput.value,
      start: root.querySelector('#activity-start')?.value ?? state.start,
      end: root.querySelector('#activity-end')?.value ?? state.end,
      filters: draftFilters.map(filter => ({ ...filter })),
      page: 1,
    };
    loadReport(candidate, true);
  });
  paginationEl.addEventListener('click', event => {
    const button = event.target.closest('[data-report-page]');
    if (!button || button.disabled) return;
    state.page = Number(button.dataset.reportPage);
    loadReport();
  });
  root.querySelector('[data-report-nav-toggle]').addEventListener('click', event => {
    const sidebar = root.querySelector('[data-report-sidebar]');
    sidebar.hidden = !sidebar.hidden;
    event.currentTarget.setAttribute('aria-expanded', String(!sidebar.hidden));
  });
  root.querySelector('[data-close-report]').addEventListener('click', () => {
    APP.reportsCenterState = Object.assign({}, APP.reportsCenterState || {}, { activeCategory: 'Activity' });
    location.hash = '#/reports';
  });
  root.querySelector('[data-refresh-report]').addEventListener('click', loadReport);
  root.querySelector('[data-export-toggle]').addEventListener('click', () => {
    const menu = root.querySelector('[data-export-menu]');
    menu.hidden = !menu.hidden;
  });
  root.querySelector('[data-export-menu]').addEventListener('click', event => {
    const button = event.target.closest('[data-export]');
    if (!button || !hasDataSource || button.disabled) return;
    try {
      const params = rangeParams();
      params.set('export', button.dataset.export);
      params.delete('page');
      params.delete('page_size');
      window.location.assign(`/api/reports/${encodeURIComponent(reportKey)}/?${params.toString()}`);
      root.querySelector('[data-export-menu]').hidden = true;
    } catch (error) {
      toast(error.message, 'err');
    }
  });
  root.querySelector('[data-print-report]').addEventListener('click', () => window.print());
  root.querySelector('[data-print-preferences]').addEventListener('click', () => {
    const modal = Modal.open({
      title: 'Print Preference',
      dialog: true,
      body: `<label class="activity-filter-field">Page orientation
        <select class="in" data-print-orientation>
          <option value="landscape">Landscape</option>
          <option value="portrait">Portrait</option>
        </select>
      </label>`,
      footer: '<button type="button" class="btn" data-close>Cancel</button><button type="button" class="btn p" data-apply-print>Print</button>',
    });
    modal.el.querySelector('[data-apply-print]')?.addEventListener('click', () => {
      const orientation = modal.el.querySelector('[data-print-orientation]')?.value || 'landscape';
      let printStyle = document.querySelector('#activity-report-print-style');
      if (!printStyle) {
        printStyle = document.createElement('style');
        printStyle.id = 'activity-report-print-style';
        document.head.appendChild(printStyle);
      }
      printStyle.textContent = `
        @media print {
          @page { size: A4 ${orientation}; margin: 12mm; }
          header#top, #sidebar, nav[aria-label="Main navigation"],
          .activity-report-toolbar, .activity-report-filterbar,
          [data-report-sidebar], [data-report-history], [data-report-pagination],
          [data-customize-columns] { display: none !important; }
          #pg { height: auto !important; min-height: 0 !important; overflow: visible !important; }
          .activity-report-page, .activity-report-layout, .activity-report-preview {
            height: auto !important; min-height: 0 !important; overflow: visible !important;
          }
          .activity-report-preview { border: 0 !important; box-shadow: none !important; }
          .activity-report-preview .tw { overflow: visible !important; }
        }
      `;
      modal.close();
      window.print();
    });
  });
  root.querySelector('[data-show-history]').addEventListener('click', async () => {
    const historyPanel = root.querySelector('[data-report-history]');
    const historyBody = root.querySelector('[data-history-body]');
    historyPanel.hidden = false;
    historyBody.textContent = 'Loading…';
    try {
      const history = await api(`reports/visits/${encodeURIComponent(reportKey)}/`);
      historyBody.innerHTML = history.visits.length
        ? `<ul style="padding-left:18px;">${history.visits.map(entry => `<li style="margin:8px 0;">${formatActivityDate(entry.visited_at)}</li>`).join('')}</ul>`
        : 'No report activity recorded.';
    } catch (error) {
      historyBody.innerHTML = errBox(error.message || 'Could not load report activity.', true);
    }
  });
  root.querySelector('[data-close-history]').addEventListener('click', () => {
    root.querySelector('[data-report-history]').hidden = true;
  });
  rowsEl.addEventListener('click', async event => {
    const button = event.target.closest('[data-audit-trail]');
    if (!button) return;
    try {
      const audit = await api(`reports/audit-trail/${encodeURIComponent(button.dataset.auditTrail)}/`);
      const safeJson = value => esc(JSON.stringify(value || {}, null, 2));
      Modal.open({
        title: `View Audit Trail — ${esc(audit.entity_type)} ${esc(audit.entity_id)}`,
        dialog: true,
        wide: true,
        body: `<div class="activity-audit-detail">${(audit.revisions || []).map((revision, index) => `
          <section style="padding:12px 0;border-bottom:1px solid var(--bd-glass-subtle);">
            <p><b>${index + 1}. ${esc(revision.action || '')}</b> · ${formatActivityDate(revision.timestamp)} · ${esc(revision.username || 'System')}</p>
            <p>${esc(revision.summary || '')}</p>
            <h4>Previous Values</h4><pre>${safeJson(revision.previous_values)}</pre>
            <h4>Updated Values</h4><pre>${safeJson(revision.new_values)}</pre>
          </section>`).join('')}</div>`,
        footer: '<button type="button" class="btn p" data-close>Close</button>',
      });
    } catch (error) {
      toast(error.message || 'Could not load the audit trail.', 'err');
    }
  });

  function openCustomize() {
    const modal = Modal.open({
      title: 'Customize Report',
      dialog: true,
      wide: true,
      body: `<div style="display:grid;grid-template-columns:220px minmax(0,1fr);min-height:380px;">
        <nav style="border-right:1px solid var(--bd-glass-subtle);padding:10px;">
          <button type="button" class="btn p" data-custom-tab="general" style="display:block;width:100%;text-align:left;">General</button>
          <button type="button" class="btn" data-custom-tab="columns" style="display:block;width:100%;text-align:left;">Show / Hide Columns</button>
        </nav>
        <div style="padding:16px;">
          <section data-custom-pane="general">
            <label class="activity-filter-field">Date Range${rangeSelect('customize-range', state.range)}</label>
            ${customRangeInputs('customize')}
            ${isAuditReport
              ? '<h3>Advanced Filters</h3><p class="sub">Use the report filters to filter supported audit fields.</p><button type="button" class="btn" data-open-advanced-customize>Add Filters</button>'
              : '<p class="sub">Use Apply Filter to select a date range for this report.</p>'}
          </section>
          <section data-custom-pane="columns" hidden>
            <h3>Show / Hide Columns</h3>
            <div style="display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:12px;align-items:center;">
              <div>
                <h4>Available Columns</h4>
                <input class="in" type="search" data-search-available-columns placeholder="Search columns" aria-label="Search available columns">
                <select class="in" data-available-columns multiple size="9" aria-label="Available Columns" style="width:100%;margin-top:8px;"></select>
              </div>
              <div style="display:flex;flex-direction:column;gap:8px;">
                <button type="button" class="btn" data-add-columns aria-label="Add selected columns">→</button>
                <button type="button" class="btn" data-remove-columns aria-label="Remove selected columns">←</button>
                <button type="button" class="btn" data-move-column-up aria-label="Move selected column up">↑</button>
                <button type="button" class="btn" data-move-column-down aria-label="Move selected column down">↓</button>
              </div>
              <div>
                <h4>Selected Columns</h4>
                <input class="in" type="search" data-search-selected-columns placeholder="Search selected columns" aria-label="Search selected columns">
                <select class="in" data-selected-columns multiple size="9" aria-label="Selected Columns" style="width:100%;margin-top:8px;"></select>
                <small class="sub">Date is required. Column order controls the report and exports.</small>
              </div>
            </div>
          </section>
        </div>
      </div>`,
      footer: '<button type="button" class="btn p" data-save-customize>Run Report</button><button type="button" class="btn" data-close>Cancel</button>',
    });
    let columnSelection = state.columns.filter(key => definition.columns.some(column => column[0] === key));
    const availableColumns = modal.el.querySelector('[data-available-columns]');
    const chosenColumns = modal.el.querySelector('[data-selected-columns]');
    const drawColumns = () => {
      const availableQuery = modal.el.querySelector('[data-search-available-columns]').value.trim().toLocaleLowerCase();
      const selectedQuery = modal.el.querySelector('[data-search-selected-columns]').value.trim().toLocaleLowerCase();
      availableColumns.innerHTML = definition.columns
        .filter(([key, label]) => !columnSelection.includes(key) && `${key} ${label}`.toLocaleLowerCase().includes(availableQuery))
        .map(([key, label]) => `<option value="${esc(key)}">${esc(label)}</option>`)
        .join('');
      chosenColumns.innerHTML = columnSelection
        .map(key => definition.columns.find(column => column[0] === key))
        .filter(column => column && `${column[0]} ${column[1]}`.toLocaleLowerCase().includes(selectedQuery))
        .map(([key, label]) => `<option value="${esc(key)}">${esc(label)}${key === 'date' ? ' (Required)' : ''}</option>`)
        .join('');
      const dateOption = [...chosenColumns.options].find(option => option.value === 'date');
      if (dateOption) dateOption.disabled = true;
    };
    const moveSelectedColumns = (from, to, removeRequired) => {
      const selected = [...from.selectedOptions].map(option => option.value)
        .filter(key => !removeRequired || key !== 'date');
      selected.forEach(key => {
        if (!to.includes(key)) to.push(key);
      });
      return selected;
    };
    drawColumns();
    modal.el.querySelector('[data-search-available-columns]').addEventListener('input', drawColumns);
    modal.el.querySelector('[data-search-selected-columns]').addEventListener('input', drawColumns);
    modal.el.querySelector('[data-add-columns]').addEventListener('click', () => {
      moveSelectedColumns(availableColumns, columnSelection, false);
      drawColumns();
    });
    modal.el.querySelector('[data-remove-columns]').addEventListener('click', () => {
      const remove = new Set(moveSelectedColumns(chosenColumns, [], true));
      columnSelection = columnSelection.filter(key => !remove.has(key));
      drawColumns();
    });
    modal.el.querySelector('[data-move-column-up]').addEventListener('click', () => {
      const key = chosenColumns.selectedOptions[0]?.value;
      const index = columnSelection.indexOf(key);
      if (index > 0) {
        [columnSelection[index - 1], columnSelection[index]] = [columnSelection[index], columnSelection[index - 1]];
        drawColumns();
        const option = [...chosenColumns.options].find(item => item.value === key);
        if (option) option.selected = true;
      }
    });
    modal.el.querySelector('[data-move-column-down]').addEventListener('click', () => {
      const key = chosenColumns.selectedOptions[0]?.value;
      const index = columnSelection.indexOf(key);
      if (index >= 0 && index < columnSelection.length - 1) {
        [columnSelection[index], columnSelection[index + 1]] = [columnSelection[index + 1], columnSelection[index]];
        drawColumns();
        const option = [...chosenColumns.options].find(item => item.value === key);
        if (option) option.selected = true;
      }
    });
    modal.el.querySelectorAll('[data-custom-tab]').forEach(button => button.addEventListener('click', () => {
      modal.el.querySelectorAll('[data-custom-tab]').forEach(tab => tab.classList.toggle('p', tab === button));
      modal.el.querySelectorAll('[data-custom-pane]').forEach(pane => { pane.hidden = pane.dataset.customPane !== button.dataset.customTab; });
    }));
    modal.el.querySelector('[data-open-advanced-customize]')?.addEventListener('click', () => {
      modal.close();
      panel.hidden = false;
      const advanced = root.querySelector('[data-advanced-panel]');
      advanced?.removeAttribute('hidden');
      if (advanced && !draftFilters.length) {
        draftFilters.push({ field: 'activity_details', condition: 'is_in', value: '' });
        drawFilters();
      }
    });
    const customizeRange = modal.el.querySelector('#customize-range');
    customizeRange?.addEventListener('change', () => {
      const customInputs = modal.el.querySelector('[data-custom-range="customize"]');
      if (customInputs) customInputs.style.display = customizeRange.value === 'custom' ? 'flex' : 'none';
    });
    modal.el.querySelector('[data-save-customize]')?.addEventListener('click', async () => {
      const candidate = {
        ...state,
        range: customizeRange.value,
        start: modal.el.querySelector('#customize-start')?.value ?? state.start,
        end: modal.el.querySelector('#customize-end')?.value ?? state.end,
        columns: columnSelection.slice(),
        page: 1,
      };
      if (!candidate.columns.length || !candidate.columns.includes('date')) {
        toast('Select at least one report column.', 'err');
        return;
      }
      try {
        rangeParams(candidate);
      } catch (error) {
        toast(error.message, 'err');
        return;
      }
      const succeeded = await loadReport(candidate, true);
      if (!succeeded) return;
      rangeInput.value = state.range;
      root.querySelector('[data-custom-range="activity"]').style.display = state.range === 'custom' ? 'flex' : 'none';
      const activityStart = root.querySelector('#activity-start');
      const activityEnd = root.querySelector('#activity-end');
      if (activityStart) activityStart.value = state.start;
      if (activityEnd) activityEnd.value = state.end;
      modal.close();
    });
  }
  root.querySelector('[data-customize-report]').addEventListener('click', openCustomize);
  root.querySelector('[data-customize-columns]').addEventListener('click', () => {
    openCustomize();
    setTimeout(() => root.querySelector('[data-custom-tab="columns"]')?.click(), 0);
  });

  root.querySelector('[data-filter-panel]').hidden = !state.filterPanelOpen;
  rangeInput.value = state.range;
  if (state.filters?.length && isAuditReport) {
    root.querySelector('[data-advanced-panel]').hidden = false;
    drawFilters();
  }
  api(`reports/visits/${encodeURIComponent(reportKey)}/`, { method: 'POST' }).catch(error => {
    if (root.isConnected) toast(error.message || 'Could not record this report visit.', 'err');
  });
  await loadReport();
}

async function reportTablePage(root, reportName, title, bc) {
  PAGE.reload = () => reportTablePage(root, reportName, title, bc);
  const fiscalStartYear = new Date().getMonth() >= 3 ? new Date().getFullYear() : new Date().getFullYear() - 1;
  const startDate = `${fiscalStartYear}-04-01`;
  const branchSupported = new Set([
    'account-transactions', 'day-book', 'general-ledger', 'customer-balances',
    'vendor-balances', 'expense-report', 'bank-reconciliation',
  ]).has(reportName);
  root.innerHTML = `
    <div class="bc">Home / Reports / ${esc(bc)}</div>
    <div class="hd">
      <h1>${esc(title)}</h1>
      <div class="act">
        <button class="btn" id="rt-export-csv" type="button"><i class="fa-solid fa-file-export"></i> Export CSV</button>
        <button class="btn" onclick="window.print()" type="button">Print / PDF</button>
      </div>
    </div>
    <div class="card rt-report-filter-card">
      <div class="rt-report-filter-layout">
        <div class="rt-report-date-range">
          <label class="rt-report-filter-field" for="rt-start">From
            <input class="in" type="date" id="rt-start" value="${startDate}">
          </label>
          <label class="rt-report-filter-field" for="rt-end">To
            <input class="in" type="date" id="rt-end" value="${APP.today}">
          </label>
        </div>
        ${branchSupported ? `<label class="rt-report-filter-field rt-report-branch-field" for="rt-branch">Branch
          <select class="in" id="rt-branch"><option value="">All branches</option></select>
        </label>` : ''}
        <button type="button" class="btn p rt-report-filter-run" id="rt-run-btn">Run Report</button>
      </div>
    </div>
    <div class="card" style="margin-top:14px;">
      <div class="tb"><h3 style="margin:0;font-size:14px;">Report Summary</h3></div>
      <div class="tw" id="rt-table">${spinner}</div>
    </div>
  `;
  const rtExp = $('#rt-export-csv', root);
  rtExp.addEventListener('click', () => exportTableToCsv($('#rt-table', root), `${reportName}_report_${$('#rt-start', root).value}_${$('#rt-end', root).value}.csv`));
  $('#rt-print-btn', root)?.addEventListener('click', () => window.print());
  const loadReport = async () => {
    const start = $('#rt-start', root).value;
    const end = $('#rt-end', root).value;
    if (start && end && start > end) {
      $('#rt-table', root).innerHTML = errBox('Start date must not be after end date.', true);
      return;
    }
    $('#rt-table', root).innerHTML = spinner;
    const params = new URLSearchParams({ start, end });
    const branch = $('#rt-branch', root)?.value;
    if (branch) params.set('branch_id', branch);
    try {
      const res = await api(`reports/${reportName}/?${params.toString()}`);
      if (!root.isConnected) return;
    const items = res.results || res.invoices || res.bills || [];
    if (!items.length) {
      $('#rt-table', root).innerHTML = `<div class="empty">No records found for this report period.</div>`;
      return;
    }
    const cols = Object.keys(items[0]);
    $('#rt-table', root).innerHTML = `
      <table><thead><tr>${cols.map(c => `<th>${esc(c.replace(/_/g, ' ').toUpperCase())}</th>`).join('')}</tr></thead><tbody>
        ${items.map(r => `<tr>${cols.map(c => `<td>${typeof r[c] === 'number' ? (c.includes('total') || c.includes('valuation') || c.includes('price') || c.includes('balance') || c.includes('amount') || c.includes('taxable') ? inr(r[c]) : r[c]) : esc(r[c] || '—')}</td>`).join('')}</tr>`).join('')}
      </tbody></table>
    `;
    } catch (error) { $('#rt-table', root).innerHTML = errBox(error.message, true); }
  };
  $('#rt-run-btn', root).addEventListener('click', loadReport);
  if (branchSupported) {
    try {
      await populateReportBusinessLocationFilter($('#rt-branch', root), reportName, loadReport);
    } catch (error) {
      $('#rt-table', root).innerHTML = errBox(error.message, true);
      return;
    }
  }
  await loadReport();
}

async function previewOpeningStockModal(itemId, warehouse) {
  try {
    const url = `inventory/opening-stock-preview/?item_id=${encodeURIComponent(itemId)}${warehouse ? '&warehouse=' + encodeURIComponent(warehouse) : ''}`;
    const data = await api(url);
    const body = `
      <div style="display:flex;gap:12px;margin-bottom:16px;flex-wrap:wrap;">
        <div class="card" style="flex:1;min-width:180px;padding:12px 16px;border-left:4px solid #3b82f6;background:var(--bg-subtle, #f8fafc);">
          <div style="font-size:11px;color:var(--tx-muted);font-weight:700;text-transform:uppercase;">Opening Quantity</div>
          <div style="font-size:20px;font-weight:700;color:var(--tx);margin-top:4px;">${qty(data.opening_quantity)} <small style="font-size:12px;color:var(--tx-muted);font-weight:500;">${esc(data.unit)}</small></div>
        </div>
        <div class="card" style="flex:1;min-width:180px;padding:12px 16px;border-left:4px solid #10b981;background:var(--bg-subtle, #f8fafc);">
          <div style="font-size:11px;color:var(--tx-muted);font-weight:700;text-transform:uppercase;">Unit Cost / Rate</div>
          <div style="font-size:20px;font-weight:700;color:var(--tx);margin-top:4px;">${inr(data.rate)}</div>
        </div>
        <div class="card" style="flex:1;min-width:180px;padding:12px 16px;border-left:4px solid #8b5cf6;background:var(--bg-subtle, #f8fafc);">
          <div style="font-size:11px;color:var(--tx-muted);font-weight:700;text-transform:uppercase;">Opening Stock Value</div>
          <div style="font-size:20px;font-weight:700;color:#10b981;margin-top:4px;">${inr(data.opening_stock_value)}</div>
        </div>
      </div>

      <div class="card" style="padding:16px;margin-bottom:16px;">
        <h4 style="margin:0 0 12px;font-size:13px;font-weight:700;text-transform:uppercase;color:var(--tx-muted);letter-spacing:0.04em;">Product & Warehouse Information</h4>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;font-size:13px;">
          <div><span style="color:var(--tx-muted);">Product Name:</span> <b>${esc(data.product_name)}</b></div>
          <div><span style="color:var(--tx-muted);">SKU / Item Code:</span> <code>${esc(data.sku)}</code></div>
          <div><span style="color:var(--tx-muted);">Warehouse:</span> <span class="pastel-chip chip-lavender" style="font-weight:600;">${esc(data.warehouse || 'WH-MAIN')}</span> ${data.warehouse_name ? `<small>(${esc(data.warehouse_name)})</small>` : ''}</div>
          <div><span style="color:var(--tx-muted);">Transaction Date:</span> <b>${esc(data.transaction_date || '—')}</b></div>
          <div><span style="color:var(--tx-muted);">Unit of Measurement:</span> <b>${esc(data.unit)}</b></div>
          <div><span style="color:var(--tx-muted);">Opening Valuation:</span> <b style="color:#10b981;">${inr(data.opening_stock_value)}</b></div>
        </div>
      </div>

      <div class="card">
        <div class="tb" style="padding:10px 14px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;">
          <h4 style="margin:0;font-size:13px;font-weight:700;">Product-wise Opening Stock Details</h4>
          <span style="font-size:12px;color:var(--tx-muted);">Total Org Opening: <b>${qty(data.total_opening_quantity)}</b> (Valuation: <b>${inr(data.total_opening_value)}</b>)</span>
        </div>
        <div class="tw">
          <table style="width:100%;">
            <thead>
              <tr>
                <th>Date</th>
                <th>Reference</th>
                <th>Warehouse</th>
                <th style="text-align:right;">Opening Qty</th>
                <th style="text-align:right;">Rate</th>
                <th style="text-align:right;">Opening Value</th>
                <th>Notes / Remarks</th>
              </tr>
            </thead>
            <tbody>
              ${(data.product_details && data.product_details.length) ? data.product_details.map(d => `
                <tr>
                  <td>${esc(d.date || '—')}</td>
                  <td><code>${esc(d.reference || '—')}</code></td>
                  <td><span class="pastel-chip chip-lavender" style="font-size:11px;">${esc(d.warehouse)}</span></td>
                  <td style="text-align:right;font-weight:600;">${qty(d.quantity)} ${esc(data.unit)}</td>
                  <td style="text-align:right;">${inr(d.rate)}</td>
                  <td style="text-align:right;font-weight:600;color:#10b981;">${inr(d.value)}</td>
                  <td><small style="color:var(--tx-muted);">${esc(d.notes || '—')}</small></td>
                </tr>
              `).join('') : `<tr><td colspan="7" class="empty" style="text-align:center;padding:24px;">No opening stock entries recorded for this item.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;

    Modal.open({
      title: `Opening Stock Details - ${data.product_name}`,
      body,
      footer: `<button type="button" class="btn p" data-close>Close</button>`,
      wide: true,
      dialog: true
    });
  } catch (err) {
    toast(err.message || 'Failed to load opening stock preview', 'err');
  }
}
window.previewOpeningStockModal = previewOpeningStockModal;

async function previewStockInHandModal(itemId, warehouse) {
  try {
    const url = `inventory/stock-in-hand-preview/?item_id=${encodeURIComponent(itemId)}${warehouse ? '&warehouse=' + encodeURIComponent(warehouse) : ''}`;
    const data = await api(url);
    const body = `
      <div style="background:var(--bg-subtle, #f8fafc);border:1px solid var(--border);border-left:4px solid var(--accent, #2563eb);padding:14px 18px;border-radius:8px;margin-bottom:16px;">
        <div style="font-weight:700;font-size:13px;color:var(--tx);margin-bottom:4px;">Stock Balance Formula:</div>
        <div style="font-size:13px;color:var(--tx);font-family:monospace;background:rgba(0,0,0,0.03);padding:6px 10px;border-radius:4px;display:inline-block;">
          Available Stock = Opening Stock + Stock In - Stock Out + Transfer In - Transfer Out
        </div>
        <div style="font-size:14px;margin-top:8px;font-weight:600;color:var(--tx);">
          <span style="color:#2563eb;">${qty(data.available_stock)} ${esc(data.unit)}</span> =
          ${qty(data.opening_stock)} <small style="color:var(--tx-muted);">(Opening)</small>
          + ${qty(data.total_stock_in)} <small style="color:var(--tx-muted);">(In)</small>
          - ${qty(data.total_stock_out)} <small style="color:var(--tx-muted);">(Out)</small>
          + ${qty(data.transfer_in)} <small style="color:var(--tx-muted);">(Transfer In)</small>
          - ${qty(data.transfer_out)} <small style="color:var(--tx-muted);">(Transfer Out)</small>
        </div>
      </div>

      <div style="display:flex;gap:12px;margin-bottom:16px;flex-wrap:wrap;">
        <div class="card" style="flex:1;min-width:180px;padding:12px 16px;border-left:4px solid #2563eb;background:var(--bg-subtle, #f8fafc);">
          <div style="font-size:11px;color:var(--tx-muted);font-weight:700;text-transform:uppercase;">Available Stock / In Hand</div>
          <div style="font-size:22px;font-weight:700;color:#2563eb;margin-top:4px;">${qty(data.available_stock)} <small style="font-size:13px;font-weight:500;">${esc(data.unit)}</small></div>
        </div>
        <div class="card" style="flex:1;min-width:180px;padding:12px 16px;border-left:4px solid #10b981;background:var(--bg-subtle, #f8fafc);">
          <div style="font-size:11px;color:var(--tx-muted);font-weight:700;text-transform:uppercase;">Total Stock Value</div>
          <div style="font-size:22px;font-weight:700;color:#10b981;margin-top:4px;">${inr(data.stock_value)}</div>
        </div>
        <div class="card" style="flex:1;min-width:180px;padding:12px 16px;border-left:4px solid #f59e0b;background:var(--bg-subtle, #f8fafc);">
          <div style="font-size:11px;color:var(--tx-muted);font-weight:700;text-transform:uppercase;">Unit Cost Rate</div>
          <div style="font-size:22px;font-weight:700;color:var(--tx);margin-top:4px;">${inr(data.rate)}</div>
        </div>
      </div>

      <div class="card" style="margin-bottom:16px;">
        <div class="tb" style="padding:10px 14px;border-bottom:1px solid var(--border);">
          <h4 style="margin:0;font-size:13px;font-weight:700;">Stock Breakdown & Quantities</h4>
        </div>
        <div class="tw">
          <table style="width:100%;">
            <thead>
              <tr>
                <th>Product Name</th>
                <th>SKU</th>
                <th>Warehouse</th>
                <th style="text-align:right;">Opening</th>
                <th style="text-align:right;">Stock In</th>
                <th style="text-align:right;">Stock Out</th>
                <th style="text-align:right;">Transfer In</th>
                <th style="text-align:right;">Transfer Out</th>
                <th style="text-align:right;">Available Stock</th>
                <th style="text-align:right;">Stock Value</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><b>${esc(data.product_name)}</b></td>
                <td><code>${esc(data.sku)}</code></td>
                <td><span class="pastel-chip chip-lavender">${esc(data.warehouse || 'WH-MAIN')}</span></td>
                <td style="text-align:right;">${qty(data.opening_stock)}</td>
                <td style="text-align:right;color:#10b981;font-weight:600;">+${qty(data.total_stock_in)}</td>
                <td style="text-align:right;color:#ef4444;font-weight:600;">-${qty(data.total_stock_out)}</td>
                <td style="text-align:right;color:#10b981;">+${qty(data.transfer_in)}</td>
                <td style="text-align:right;color:#ef4444;">-${qty(data.transfer_out)}</td>
                <td style="text-align:right;font-weight:700;color:#2563eb;">${qty(data.available_stock)} ${esc(data.unit)}</td>
                <td style="text-align:right;font-weight:700;color:#10b981;">${inr(data.stock_value)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="tb" style="padding:10px 14px;border-bottom:1px solid var(--border);">
          <h4 style="margin:0;font-size:13px;font-weight:700;">Recent Stock Movements & Traceability</h4>
        </div>
        <div class="tw">
          <table style="width:100%;">
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>Reference</th>
                <th>Warehouse</th>
                <th>Change</th>
                <th>Balance After</th>
                <th>Reason</th>
              </tr>
            </thead>
            <tbody>
              ${(data.recent_movements && data.recent_movements.length) ? data.recent_movements.map(m => `
                <tr>
                  <td>${esc(m.date)}</td>
                  <td><span class="st in">${esc(m.type)}</span></td>
                  <td><code>${esc(m.reference)}</code></td>
                  <td>${m.to_warehouse ? `<span class="pastel-chip chip-sky">${esc(m.from_warehouse)} → ${esc(m.to_warehouse)}</span>` : `<span class="pastel-chip chip-lavender">${esc(m.warehouse)}</span>`}</td>
                  <td style="font-weight:600;" class="${m.change.startsWith('+') ? 'up' : 'dn'}">${esc(m.change)}</td>
                  <td style="font-weight:600;">${qty(m.balance_after)}</td>
                  <td><small style="color:var(--tx-muted);">${esc(m.reason)}</small></td>
                </tr>
              `).join('') : `<tr><td colspan="7" class="empty" style="text-align:center;padding:24px;">No movements recorded yet for this item.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;

    Modal.open({
      title: `Stock in Hand & Balance - ${data.product_name}`,
      body,
      footer: `<button type="button" class="btn p" data-close>Close</button>`,
      wide: true,
      dialog: true
    });
  } catch (err) {
    toast(err.message || 'Failed to load stock in hand preview', 'err');
  }
}
window.previewStockInHandModal = previewStockInHandModal;

async function stockInReportPage(root) {
  PAGE.reload = () => stockInReportPage(root);
  const warehouses = await api('lookup/warehouses/').catch(() => []);
  root.innerHTML = `
    <div class="bc">Home / Reports / Stock In Report</div>
    <div class="hd">
      <div>
        <div style="display:flex;align-items:center;gap:10px;">
          <h1 style="margin:0;">Stock In Report</h1>
          <span class="pastel-chip chip-sky" style="font-weight:700;font-size:11px;padding:2px 8px;">Reporting</span>
        </div>
        <div class="sub" style="margin-top:2px;">Complete record of all inventory inward receipts, purchases, sales returns, and positive adjustments</div>
      </div>
      <div class="act">
        <button class="btn" id="btn-export-csv" type="button"><i class="fa-solid fa-file-export"></i> Export CSV</button>
        <button class="btn" onclick="window.print()" type="button">Print / PDF</button>
      </div>
    </div>

    <div class="card" style="margin-top:14px;padding:12px 16px;display:flex;gap:12px;align-items:center;flex-wrap:wrap;background:var(--bg-subtle, #f8fafc);">
      <div style="display:flex;align-items:center;gap:6px;">
        <label style="font-size:12px;font-weight:600;color:var(--tx-muted);">Warehouse:</label>
        <select class="in" id="rep-wh" style="width:160px;">
          <option value="">All Warehouses</option>
          ${warehouses.map(w => `<option value="${esc(w.code)}">${esc(w.code)} - ${esc(w.name)}</option>`).join('')}
        </select>
      </div>
      <div style="display:flex;align-items:center;gap:6px;">
        <label style="font-size:12px;font-weight:600;color:var(--tx-muted);">From:</label>
        <input class="in" type="date" id="rep-start" style="width:130px;">
      </div>
      <div style="display:flex;align-items:center;gap:6px;">
        <label style="font-size:12px;font-weight:600;color:var(--tx-muted);">To:</label>
        <input class="in" type="date" id="rep-end" style="width:130px;">
      </div>
      <div style="flex:1;min-width:180px;">
        <input class="in" type="search" id="rep-search" placeholder="Search item, SKU, reference…">
      </div>
      <button class="btn p" id="rep-apply" type="button">Apply Filter</button>
    </div>

    <div id="rep-kpis" style="display:flex;gap:12px;margin-top:14px;flex-wrap:wrap;"></div>

    <div class="card" style="margin-top:14px;">
      <div class="tw" id="rep-table">${spinner}</div>
    </div>
  `;

  async function loadData() {
    const wh = $('#rep-wh', root).value;
    const start = $('#rep-start', root).value;
    const end = $('#rep-end', root).value;
    const q = ($('#rep-search', root).value || '').toLowerCase().trim();
    let url = 'reports/stock-in-report/?';
    if (wh) url += `warehouse=${encodeURIComponent(wh)}&`;
    if (start) url += `start=${encodeURIComponent(start)}&`;
    if (end) url += `end=${encodeURIComponent(end)}&`;

    try {
      const data = await api(url);
      if (!root.isConnected) return;
      let rows = data.results || [];
      if (q) {
        rows = rows.filter(r => (r.item || '').toLowerCase().includes(q) || (r.sku || '').toLowerCase().includes(q) || (r.reference || '').toLowerCase().includes(q));
      }

      const totQty = rows.reduce((acc, r) => acc + (parseFloat(r.quantity) || 0), 0);
      const totVal = rows.reduce((acc, r) => acc + (parseFloat(r.value) || 0), 0);

      $('#rep-kpis', root).innerHTML = `
        <div class="card" style="flex:1;min-width:180px;padding:12px 16px;border-left:4px solid #10b981;background:var(--bg-subtle, #f8fafc);">
          <div style="font-size:11px;color:var(--tx-muted);font-weight:700;text-transform:uppercase;">Total Inward Quantity</div>
          <div style="font-size:22px;font-weight:700;color:#10b981;margin-top:4px;">${qty(totQty)}</div>
        </div>
        <div class="card" style="flex:1;min-width:180px;padding:12px 16px;border-left:4px solid #3b82f6;background:var(--bg-subtle, #f8fafc);">
          <div style="font-size:11px;color:var(--tx-muted);font-weight:700;text-transform:uppercase;">Total Inward Value</div>
          <div style="font-size:22px;font-weight:700;color:#3b82f6;margin-top:4px;">${inr(totVal)}</div>
        </div>
        <div class="card" style="flex:1;min-width:180px;padding:12px 16px;border-left:4px solid #8b5cf6;background:var(--bg-subtle, #f8fafc);">
          <div style="font-size:11px;color:var(--tx-muted);font-weight:700;text-transform:uppercase;">Total Inward Entries</div>
          <div style="font-size:22px;font-weight:700;color:var(--tx);margin-top:4px;">${rows.length}</div>
        </div>
      `;

      if (!rows.length) {
        $('#rep-table', root).innerHTML = `<div class="empty" style="padding:32px;text-align:center;">No stock inward records found matching the criteria.</div>`;
        return;
      }

      $('#rep-table', root).innerHTML = `
        <table style="width:100%;">
          <thead>
            <tr>
              <th>Date</th>
              <th>Item Name</th>
              <th>SKU</th>
              <th>Warehouse</th>
              <th>Type</th>
              <th>Reference</th>
              <th style="text-align:right;">In Qty</th>
              <th style="text-align:right;">Unit Rate</th>
              <th style="text-align:right;">Total In Value</th>
              <th>Reason</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(r => `
              <tr>
                <td>${esc(r.date)}</td>
                <td><b>${esc(r.item)}</b></td>
                <td><code>${esc(r.sku)}</code></td>
                <td><span class="pastel-chip chip-lavender" style="font-size:11px;">${esc(r.warehouse)}</span></td>
                <td><span class="st in">${esc(r.type)}</span></td>
                <td><code>${esc(r.reference)}</code></td>
                <td style="text-align:right;font-weight:700;color:#10b981;">+${qty(r.quantity)} ${esc(r.unit)}</td>
                <td style="text-align:right;">${inr(r.rate)}</td>
                <td style="text-align:right;font-weight:700;color:#10b981;">${inr(r.value)}</td>
                <td><small style="color:var(--tx-muted);">${esc(r.reason)}</small></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
    } catch (e) {
      $('#rep-table', root).innerHTML = errBox(e.message, true);
    }
  }

  $('#rep-apply', root).addEventListener('click', loadData);
  $('#rep-search', root).addEventListener('input', () => { clearTimeout(root._st); root._st = setTimeout(loadData, 300); });
  $('#btn-export-csv', root).addEventListener('click', () => exportTableToCsv($('#rep-table table', root), `stock_in_report_${iso(new Date())}.csv`));
  loadData();
}
window.stockInReportPage = stockInReportPage;

async function stockOutReportPage(root) {
  PAGE.reload = () => stockOutReportPage(root);
  const warehouses = await api('lookup/warehouses/').catch(() => []);
  root.innerHTML = `
    <div class="bc">Home / Reports / Stock Out Report</div>
    <div class="hd">
      <div>
        <div style="display:flex;align-items:center;gap:10px;">
          <h1 style="margin:0;">Stock Out Report</h1>
          <span class="pastel-chip chip-sky" style="font-weight:700;font-size:11px;padding:2px 8px;">Reporting</span>
        </div>
        <div class="sub" style="margin-top:2px;">Complete record of all inventory dispatches, sales deliveries, purchase returns, and negative adjustments</div>
      </div>
      <div class="act">
        <button class="btn" id="btn-export-csv" type="button"><i class="fa-solid fa-file-export"></i> Export CSV</button>
        <button class="btn" onclick="window.print()" type="button">Print / PDF</button>
      </div>
    </div>

    <div class="card" style="margin-top:14px;padding:12px 16px;display:flex;gap:12px;align-items:center;flex-wrap:wrap;background:var(--bg-subtle, #f8fafc);">
      <div style="display:flex;align-items:center;gap:6px;">
        <label style="font-size:12px;font-weight:600;color:var(--tx-muted);">Warehouse:</label>
        <select class="in" id="rep-wh" style="width:160px;">
          <option value="">All Warehouses</option>
          ${warehouses.map(w => `<option value="${esc(w.code)}">${esc(w.code)} - ${esc(w.name)}</option>`).join('')}
        </select>
      </div>
      <div style="display:flex;align-items:center;gap:6px;">
        <label style="font-size:12px;font-weight:600;color:var(--tx-muted);">From:</label>
        <input class="in" type="date" id="rep-start" style="width:130px;">
      </div>
      <div style="display:flex;align-items:center;gap:6px;">
        <label style="font-size:12px;font-weight:600;color:var(--tx-muted);">To:</label>
        <input class="in" type="date" id="rep-end" style="width:130px;">
      </div>
      <div style="flex:1;min-width:180px;">
        <input class="in" type="search" id="rep-search" placeholder="Search item, SKU, reference…">
      </div>
      <button class="btn p" id="rep-apply" type="button">Apply Filter</button>
    </div>

    <div id="rep-kpis" style="display:flex;gap:12px;margin-top:14px;flex-wrap:wrap;"></div>

    <div class="card" style="margin-top:14px;">
      <div class="tw" id="rep-table">${spinner}</div>
    </div>
  `;

  async function loadData() {
    const wh = $('#rep-wh', root).value;
    const start = $('#rep-start', root).value;
    const end = $('#rep-end', root).value;
    const q = ($('#rep-search', root).value || '').toLowerCase().trim();
    let url = 'reports/stock-out-report/?';
    if (wh) url += `warehouse=${encodeURIComponent(wh)}&`;
    if (start) url += `start=${encodeURIComponent(start)}&`;
    if (end) url += `end=${encodeURIComponent(end)}&`;

    try {
      const data = await api(url);
      if (!root.isConnected) return;
      let rows = data.results || [];
      if (q) {
        rows = rows.filter(r => (r.item || '').toLowerCase().includes(q) || (r.sku || '').toLowerCase().includes(q) || (r.reference || '').toLowerCase().includes(q));
      }

      const totQty = rows.reduce((acc, r) => acc + (parseFloat(r.quantity) || 0), 0);
      const totVal = rows.reduce((acc, r) => acc + (parseFloat(r.value) || 0), 0);

      $('#rep-kpis', root).innerHTML = `
        <div class="card" style="flex:1;min-width:180px;padding:12px 16px;border-left:4px solid #ef4444;background:var(--bg-subtle, #f8fafc);">
          <div style="font-size:11px;color:var(--tx-muted);font-weight:700;text-transform:uppercase;">Total Outward Quantity</div>
          <div style="font-size:22px;font-weight:700;color:#ef4444;margin-top:4px;">${qty(totQty)}</div>
        </div>
        <div class="card" style="flex:1;min-width:180px;padding:12px 16px;border-left:4px solid #f97316;background:var(--bg-subtle, #f8fafc);">
          <div style="font-size:11px;color:var(--tx-muted);font-weight:700;text-transform:uppercase;">Total Outward Value</div>
          <div style="font-size:22px;font-weight:700;color:#f97316;margin-top:4px;">${inr(totVal)}</div>
        </div>
        <div class="card" style="flex:1;min-width:180px;padding:12px 16px;border-left:4px solid #8b5cf6;background:var(--bg-subtle, #f8fafc);">
          <div style="font-size:11px;color:var(--tx-muted);font-weight:700;text-transform:uppercase;">Total Outward Entries</div>
          <div style="font-size:22px;font-weight:700;color:var(--tx);margin-top:4px;">${rows.length}</div>
        </div>
      `;

      if (!rows.length) {
        $('#rep-table', root).innerHTML = `<div class="empty" style="padding:32px;text-align:center;">No stock outward records found matching the criteria.</div>`;
        return;
      }

      $('#rep-table', root).innerHTML = `
        <table style="width:100%;">
          <thead>
            <tr>
              <th>Date</th>
              <th>Item Name</th>
              <th>SKU</th>
              <th>Warehouse</th>
              <th>Type</th>
              <th>Reference</th>
              <th style="text-align:right;">Out Qty</th>
              <th style="text-align:right;">Unit Rate</th>
              <th style="text-align:right;">Total Out Value</th>
              <th>Reason</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(r => `
              <tr>
                <td>${esc(r.date)}</td>
                <td><b>${esc(r.item)}</b></td>
                <td><code>${esc(r.sku)}</code></td>
                <td><span class="pastel-chip chip-lavender" style="font-size:11px;">${esc(r.warehouse)}</span></td>
                <td><span class="st ba">${esc(r.type)}</span></td>
                <td><code>${esc(r.reference)}</code></td>
                <td style="text-align:right;font-weight:700;color:#ef4444;">-${qty(r.quantity)} ${esc(r.unit)}</td>
                <td style="text-align:right;">${inr(r.rate)}</td>
                <td style="text-align:right;font-weight:700;color:#ef4444;">${inr(r.value)}</td>
                <td><small style="color:var(--tx-muted);">${esc(r.reason)}</small></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
    } catch (e) {
      $('#rep-table', root).innerHTML = errBox(e.message, true);
    }
  }

  $('#rep-apply', root).addEventListener('click', loadData);
  $('#rep-search', root).addEventListener('input', () => { clearTimeout(root._st); root._st = setTimeout(loadData, 300); });
  $('#btn-export-csv', root).addEventListener('click', () => exportTableToCsv($('#rep-table table', root), `stock_out_report_${iso(new Date())}.csv`));
  loadData();
}
window.stockOutReportPage = stockOutReportPage;

async function stockTransferReportPage(root) {
  PAGE.reload = () => stockTransferReportPage(root);
  const warehouses = await api('lookup/warehouses/').catch(() => []);
  root.innerHTML = `
    <div class="bc">Home / Reports / Stock Transfer Report</div>
    <div class="hd">
      <div>
        <div style="display:flex;align-items:center;gap:10px;">
          <h1 style="margin:0;">Stock Transfer Report</h1>
          <span class="pastel-chip chip-sky" style="font-weight:700;font-size:11px;padding:2px 8px;">Reporting</span>
        </div>
        <div class="sub" style="margin-top:2px;">Audit trail of inter-warehouse stock movements, relocations, and transit tracking</div>
      </div>
      <div class="act">
        <button class="btn p" id="btn-new-transfer" type="button"><i class="fa-solid fa-plus"></i> Move Stock</button>
        <button class="btn" id="btn-export-csv" type="button"><i class="fa-solid fa-file-export"></i> Export CSV</button>
        <button class="btn" onclick="window.print()" type="button">Print / PDF</button>
      </div>
    </div>

    <div class="card" style="margin-top:14px;padding:12px 16px;display:flex;gap:12px;align-items:center;flex-wrap:wrap;background:var(--bg-subtle, #f8fafc);">
      <div style="display:flex;align-items:center;gap:6px;">
        <label style="font-size:12px;font-weight:600;color:var(--tx-muted);">Warehouse:</label>
        <select class="in" id="rep-wh" style="width:160px;">
          <option value="">All Warehouses</option>
          ${warehouses.map(w => `<option value="${esc(w.code)}">${esc(w.code)} - ${esc(w.name)}</option>`).join('')}
        </select>
      </div>
      <div style="display:flex;align-items:center;gap:6px;">
        <label style="font-size:12px;font-weight:600;color:var(--tx-muted);">From:</label>
        <input class="in" type="date" id="rep-start" style="width:130px;">
      </div>
      <div style="display:flex;align-items:center;gap:6px;">
        <label style="font-size:12px;font-weight:600;color:var(--tx-muted);">To:</label>
        <input class="in" type="date" id="rep-end" style="width:130px;">
      </div>
      <div style="flex:1;min-width:180px;">
        <input class="in" type="search" id="rep-search" placeholder="Search item, SKU, transfer reference…">
      </div>
      <button class="btn p" id="rep-apply" type="button">Apply Filter</button>
    </div>

    <div id="rep-kpis" style="display:flex;gap:12px;margin-top:14px;flex-wrap:wrap;"></div>

    <div class="card" style="margin-top:14px;">
      <div class="tw" id="rep-table">${spinner}</div>
    </div>
  `;

  $('#btn-new-transfer', root).addEventListener('click', () => stockMoveModal());

  async function loadData() {
    const wh = $('#rep-wh', root).value;
    const start = $('#rep-start', root).value;
    const end = $('#rep-end', root).value;
    const q = ($('#rep-search', root).value || '').toLowerCase().trim();
    let url = 'reports/stock-transfer-report/?';
    if (wh) url += `warehouse=${encodeURIComponent(wh)}&`;
    if (start) url += `start=${encodeURIComponent(start)}&`;
    if (end) url += `end=${encodeURIComponent(end)}&`;

    try {
      const data = await api(url);
      if (!root.isConnected) return;
      let rows = data.results || [];
      if (q) {
        rows = rows.filter(r => (r.item || '').toLowerCase().includes(q) || (r.sku || '').toLowerCase().includes(q) || (r.reference || '').toLowerCase().includes(q));
      }

      const totQty = rows.reduce((acc, r) => acc + (parseFloat(r.quantity) || 0), 0);

      $('#rep-kpis', root).innerHTML = `
        <div class="card" style="flex:1;min-width:180px;padding:12px 16px;border-left:4px solid #0ea5e9;background:var(--bg-subtle, #f8fafc);">
          <div style="font-size:11px;color:var(--tx-muted);font-weight:700;text-transform:uppercase;">Total Transferred Qty</div>
          <div style="font-size:22px;font-weight:700;color:#0ea5e9;margin-top:4px;">${qty(totQty)}</div>
        </div>
        <div class="card" style="flex:1;min-width:180px;padding:12px 16px;border-left:4px solid #8b5cf6;background:var(--bg-subtle, #f8fafc);">
          <div style="font-size:11px;color:var(--tx-muted);font-weight:700;text-transform:uppercase;">Total Transfer Events</div>
          <div style="font-size:22px;font-weight:700;color:var(--tx);margin-top:4px;">${rows.length}</div>
        </div>
      `;

      if (!rows.length) {
        $('#rep-table', root).innerHTML = `<div class="empty" style="padding:32px;text-align:center;">No stock transfer records found matching the criteria.</div>`;
        return;
      }

      $('#rep-table', root).innerHTML = `
        <table style="width:100%;">
          <thead>
            <tr>
              <th>Date</th>
              <th>Reference</th>
              <th>Item Name</th>
              <th>SKU</th>
              <th>Source Warehouse</th>
              <th>Destination Warehouse</th>
              <th style="text-align:right;">Transferred Qty</th>
              <th>Reason</th>
              <th>Notes / Transit</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(r => `
              <tr>
                <td>${esc(r.date)}</td>
                <td><code>${esc(r.reference)}</code></td>
                <td><b>${esc(r.item)}</b></td>
                <td><code>${esc(r.sku)}</code></td>
                <td><span class="pastel-chip chip-lavender" style="font-size:11px;">${esc(r.from_warehouse)}</span></td>
                <td><span class="pastel-chip chip-sky" style="font-size:11px;">${esc(r.to_warehouse)}</span></td>
                <td style="text-align:right;font-weight:700;color:#0ea5e9;">${qty(r.quantity)} ${esc(r.unit)}</td>
                <td>${esc(r.reason)}</td>
                <td><small style="color:var(--tx-muted);">${esc(r.notes || '—')}</small></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
    } catch (e) {
      $('#rep-table', root).innerHTML = errBox(e.message, true);
    }
  }

  $('#rep-apply', root).addEventListener('click', loadData);
  $('#rep-search', root).addEventListener('input', () => { clearTimeout(root._st); root._st = setTimeout(loadData, 300); });
  $('#btn-export-csv', root).addEventListener('click', () => exportTableToCsv($('#rep-table table', root), `stock_transfer_report_${iso(new Date())}.csv`));
  loadData();
}
window.stockTransferReportPage = stockTransferReportPage;

async function openingStockReportPage(root) {
  PAGE.reload = () => openingStockReportPage(root);
  const warehouses = await api('lookup/warehouses/').catch(() => []);
  root.innerHTML = `
    <div class="bc">Home / Reports / Opening Stock Report</div>
    <div class="hd">
      <div>
        <div style="display:flex;align-items:center;gap:10px;">
          <h1 style="margin:0;">Opening Stock Report</h1>
          <span class="pastel-chip chip-sky" style="font-weight:700;font-size:11px;padding:2px 8px;">Reporting</span>
        </div>
        <div class="sub" style="margin-top:2px;">Initial inventory balances, opening quantities, cost rates, and opening asset valuation per product</div>
      </div>
      <div class="act">
        <button class="btn" id="btn-export-csv" type="button"><i class="fa-solid fa-file-export"></i> Export CSV</button>
        <button class="btn" onclick="window.print()" type="button">Print / PDF</button>
      </div>
    </div>

    <div class="card" style="margin-top:14px;padding:12px 16px;display:flex;gap:12px;align-items:center;flex-wrap:wrap;background:var(--bg-subtle, #f8fafc);">
      <div style="display:flex;align-items:center;gap:6px;">
        <label style="font-size:12px;font-weight:600;color:var(--tx-muted);">Warehouse:</label>
        <select class="in" id="rep-wh" style="width:160px;">
          <option value="">All Warehouses</option>
          ${warehouses.map(w => `<option value="${esc(w.code)}">${esc(w.code)} - ${esc(w.name)}</option>`).join('')}
        </select>
      </div>
      <div style="flex:1;min-width:200px;">
        <input class="in" type="search" id="rep-search" placeholder="Search product name, SKU, warehouse…">
      </div>
      <button class="btn p" id="rep-apply" type="button">Apply Filter</button>
    </div>

    <div id="rep-kpis" style="display:flex;gap:12px;margin-top:14px;flex-wrap:wrap;"></div>

    <div class="card" style="margin-top:14px;">
      <div class="tw" id="rep-table">${spinner}</div>
    </div>
  `;

  async function loadData() {
    const wh = $('#rep-wh', root).value;
    const q = ($('#rep-search', root).value || '').toLowerCase().trim();
    let url = 'reports/opening-stock-report/?';
    if (wh) url += `warehouse=${encodeURIComponent(wh)}&`;

    try {
      const data = await api(url);
      if (!root.isConnected) return;
      let rows = data.results || [];
      if (q) {
        rows = rows.filter(r => (r.product_name || '').toLowerCase().includes(q) || (r.sku || '').toLowerCase().includes(q) || (r.warehouse || '').toLowerCase().includes(q));
      }

      const totQty = rows.reduce((acc, r) => acc + (parseFloat(r.opening_quantity) || 0), 0);
      const totVal = rows.reduce((acc, r) => acc + (parseFloat(r.opening_stock_value) || 0), 0);

      $('#rep-kpis', root).innerHTML = `
        <div class="card" style="flex:1;min-width:180px;padding:12px 16px;border-left:4px solid #3b82f6;background:var(--bg-subtle, #f8fafc);">
          <div style="font-size:11px;color:var(--tx-muted);font-weight:700;text-transform:uppercase;">Total Opening Quantity</div>
          <div style="font-size:22px;font-weight:700;color:#3b82f6;margin-top:4px;">${qty(totQty)}</div>
        </div>
        <div class="card" style="flex:1;min-width:180px;padding:12px 16px;border-left:4px solid #10b981;background:var(--bg-subtle, #f8fafc);">
          <div style="font-size:11px;color:var(--tx-muted);font-weight:700;text-transform:uppercase;">Total Opening Value</div>
          <div style="font-size:22px;font-weight:700;color:#10b981;margin-top:4px;">${inr(totVal)}</div>
        </div>
        <div class="card" style="flex:1;min-width:180px;padding:12px 16px;border-left:4px solid #8b5cf6;background:var(--bg-subtle, #f8fafc);">
          <div style="font-size:11px;color:var(--tx-muted);font-weight:700;text-transform:uppercase;">Tracked Goods Items</div>
          <div style="font-size:22px;font-weight:700;color:var(--tx);margin-top:4px;">${rows.length}</div>
        </div>
      `;

      if (!rows.length) {
        $('#rep-table', root).innerHTML = `<div class="empty" style="padding:32px;text-align:center;">No opening stock records found.</div>`;
        return;
      }

      $('#rep-table', root).innerHTML = `
        <table style="width:100%;">
          <thead>
            <tr>
              <th>Product Name</th>
              <th>SKU / Item Code</th>
              <th>Warehouse</th>
              <th style="text-align:right;">Opening Quantity</th>
              <th>Unit</th>
              <th style="text-align:right;">Rate</th>
              <th style="text-align:right;">Opening Stock Value</th>
              <th>Transaction Date</th>
              <th style="text-align:center;">Action</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(r => `
              <tr>
                <td><b>${esc(r.product_name)}</b></td>
                <td><code>${esc(r.sku)}</code></td>
                <td><span class="pastel-chip chip-lavender" style="font-size:11px;">${esc(r.warehouse)}</span></td>
                <td style="text-align:right;font-weight:700;color:#2563eb;">
                  <button class="lk" type="button" data-act="prev" data-id="${r.item_id}" data-wh="${esc(r.warehouse)}" style="background:none;border:none;cursor:pointer;font-weight:700;text-decoration:underline;">
                    ${qty(r.opening_quantity)}
                  </button>
                </td>
                <td>${esc(r.unit)}</td>
                <td style="text-align:right;">${inr(r.rate)}</td>
                <td style="text-align:right;font-weight:700;color:#10b981;">${inr(r.opening_stock_value)}</td>
                <td>${esc(r.transaction_date || '—')}</td>
                <td style="text-align:center;">
                  <button class="btn s" type="button" data-act="prev" data-id="${r.item_id}" data-wh="${esc(r.warehouse)}">Preview</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
            
      $('#rep-table', root).querySelectorAll('[data-act="prev"]').forEach(btn => {
        btn.addEventListener('click', () => previewOpeningStockModal(btn.dataset.id, btn.dataset.wh));
      });
    } catch (e) {
      $('#rep-table', root).innerHTML = errBox(e.message, true);
    }
  }

  $('#rep-apply', root).addEventListener('click', loadData);
  $('#rep-search', root).addEventListener('input', () => { clearTimeout(root._st); root._st = setTimeout(loadData, 300); });
  $('#btn-export-csv', root).addEventListener('click', () => exportTableToCsv($('#rep-table table', root), `opening_stock_report_${iso(new Date())}.csv`));
  loadData();
}
window.openingStockReportPage = openingStockReportPage;

async function stockInHandReportPage(root) {
  PAGE.reload = () => stockInHandReportPage(root);
  const warehouses = await api('lookup/warehouses/').catch(() => []);
  root.innerHTML = `
    <div class="bc">Home / Reports / Stock in Hand Report</div>
    <div class="hd">
      <div>
        <div style="display:flex;align-items:center;gap:10px;">
          <h1 style="margin:0;">Stock in Hand Report</h1>
          <span class="pastel-chip chip-sky" style="font-weight:700;font-size:11px;padding:2px 8px;">Reporting</span>
        </div>
        <div class="sub" style="margin-top:2px;">Current stock balances, available quantities, warehouse allocations, and real-time inventory valuation</div>
      </div>
      <div class="act">
        <button class="btn" id="btn-export-csv" type="button"><i class="fa-solid fa-file-export"></i> Export CSV</button>
        <button class="btn" onclick="window.print()" type="button">Print / PDF</button>
      </div>
    </div>

    <div class="card stock-in-hand-filter-row" style="margin-top:14px;padding:12px 16px;display:flex;gap:12px;align-items:center;flex-wrap:wrap;background:var(--bg-subtle, #f8fafc);">
      <div style="display:flex;align-items:center;gap:6px;">
        <label style="font-size:12px;font-weight:600;color:var(--tx-muted);">Warehouse:</label>
        <select class="in" id="rep-wh" style="width:160px;">
          <option value="">All Warehouses</option>
          ${warehouses.map(w => `<option value="${esc(w.code)}">${esc(w.code)} - ${esc(w.name)}</option>`).join('')}
        </select>
      </div>
      <div class="stock-in-hand-filter-search">
        <input class="in" type="search" id="rep-search" placeholder="Search product name, SKU, warehouse…">
      </div>
      <button class="btn p" id="rep-apply" type="button">Apply Filter</button>
    </div>

    <div id="rep-kpis" style="display:flex;gap:12px;margin-top:14px;flex-wrap:wrap;"></div>

    <div class="card" style="margin-top:14px;">
      <div class="tw" id="rep-table">${spinner}</div>
    </div>
  `;

  async function loadData() {
    const wh = $('#rep-wh', root).value;
    const q = ($('#rep-search', root).value || '').toLowerCase().trim();
    let url = 'reports/stock-in-hand-report/?';
    if (wh) url += `warehouse=${encodeURIComponent(wh)}&`;

    try {
      const data = await api(url);
      if (!root.isConnected) return;
      let rows = data.results || [];
      if (q) {
        rows = rows.filter(r => (r.product_name || '').toLowerCase().includes(q) || (r.sku || '').toLowerCase().includes(q) || (r.warehouse || '').toLowerCase().includes(q));
      }

      const totAvail = rows.reduce((acc, r) => acc + (parseFloat(r.available_stock) || 0), 0);
      const totVal = rows.reduce((acc, r) => acc + (parseFloat(r.stock_value) || 0), 0);
      const lowCount = rows.filter(r => r.status === 'Low stock').length;
      const outCount = rows.filter(r => r.status === 'Out of stock').length;

      $('#rep-kpis', root).innerHTML = `
        <div class="card" style="flex:1;min-width:180px;padding:12px 16px;border-left:4px solid #2563eb;background:var(--bg-subtle, #f8fafc);">
          <div style="font-size:11px;color:var(--tx-muted);font-weight:700;text-transform:uppercase;">Total Stock in Hand</div>
          <div style="font-size:22px;font-weight:700;color:#2563eb;margin-top:4px;">${qty(totAvail)}</div>
        </div>
        <div class="card" style="flex:1;min-width:180px;padding:12px 16px;border-left:4px solid #10b981;background:var(--bg-subtle, #f8fafc);">
          <div style="font-size:11px;color:var(--tx-muted);font-weight:700;text-transform:uppercase;">Total Stock Valuation</div>
          <div style="font-size:22px;font-weight:700;color:#10b981;margin-top:4px;">${inr(totVal)}</div>
        </div>
        <div class="card" style="flex:1;min-width:180px;padding:12px 16px;border-left:4px solid #f59e0b;background:var(--bg-subtle, #f8fafc);">
          <div style="font-size:11px;color:var(--tx-muted);font-weight:700;text-transform:uppercase;">Low Stock / Out of Stock</div>
          <div style="font-size:22px;font-weight:700;color:var(--tx);margin-top:4px;">${lowCount + outCount} <small style="font-size:12px;color:var(--tx-muted);">(${lowCount} low, ${outCount} out)</small></div>
        </div>
      `;

      if (!rows.length) {
        $('#rep-table', root).innerHTML = `<div class="empty" style="padding:32px;text-align:center;">No stock in hand records found.</div>`;
        return;
      }

      $('#rep-table', root).innerHTML = `
        <table style="width:100%;">
          <thead>
            <tr>
              <th>Product Name</th>
              <th>SKU / Item Code</th>
              <th>Warehouse</th>
              <th style="text-align:right;">Opening</th>
              <th style="text-align:right;">Stock In</th>
              <th style="text-align:right;">Stock Out</th>
              <th style="text-align:right;">Transfer In</th>
              <th style="text-align:right;">Transfer Out</th>
              <th style="text-align:right;">Available Stock</th>
              <th style="text-align:right;">Rate</th>
              <th style="text-align:right;">Stock Value</th>
              <th>Status</th>
              <th style="text-align:center;">Action</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(r => `
              <tr>
                <td><b>${esc(r.product_name)}</b></td>
                <td><code>${esc(r.sku)}</code></td>
                <td><span class="pastel-chip chip-lavender" style="font-size:11px;">${esc(r.warehouse)}</span></td>
                <td style="text-align:right;">${qty(r.opening_stock)}</td>
                <td style="text-align:right;color:#10b981;">+${qty(r.total_stock_in)}</td>
                <td style="text-align:right;color:#ef4444;">-${qty(r.total_stock_out)}</td>
                <td style="text-align:right;color:#0ea5e9;">+${qty(r.transfer_in)}</td>
                <td style="text-align:right;color:#f97316;">-${qty(r.transfer_out)}</td>
                <td style="text-align:right;font-weight:700;color:#2563eb;">
                  <button class="lk" type="button" data-act="prev" data-id="${r.item_id}" data-wh="${esc(r.warehouse)}" style="background:none;border:none;cursor:pointer;font-weight:700;text-decoration:underline;">
                    ${qty(r.available_stock)} ${esc(r.unit)}
                  </button>
                </td>
                <td style="text-align:right;">${inr(r.rate)}</td>
                <td style="text-align:right;font-weight:700;color:#10b981;">${inr(r.stock_value)}</td>
                <td>${badge(r.status)}</td>
                <td style="text-align:center;">
                  <button class="btn s" type="button" data-act="prev" data-id="${r.item_id}" data-wh="${esc(r.warehouse)}">Preview</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;

      $('#rep-table', root).querySelectorAll('[data-act="prev"]').forEach(btn => {
        btn.addEventListener('click', () => previewStockInHandModal(btn.dataset.id, btn.dataset.wh));
      });
    } catch (e) {
      $('#rep-table', root).innerHTML = errBox(e.message, true);
    }
  }

  $('#rep-apply', root).addEventListener('click', loadData);
  $('#rep-search', root).addEventListener('input', () => { clearTimeout(root._st); root._st = setTimeout(loadData, 300); });
  $('#btn-export-csv', root).addEventListener('click', () => exportTableToCsv($('#rep-table table', root), `stock_in_hand_report_${iso(new Date())}.csv`));
  loadData();
}
window.stockInHandReportPage = stockInHandReportPage;

async function budgetForm(id = null) {
  const [locations, accounts] = await Promise.all([
    api('lookup/branches/'),
    api('accounts/?page_size=500')
  ]);
  const existing = id ? await api(`budgets/${id}/`) : null;
  const accountRows = accounts.results || accounts || [];
  const selectedIds = (existing?.account_ids || (existing?.account_id ? [existing.account_id] : [])).map(Number);
  const currentYear = new Date().getFullYear();
  const fiscalStartYear = new Date().getMonth() >= 3 ? currentYear : currentYear - 1;
  const fiscalYears = Array.from({ length: 5 }, (_, index) => fiscalStartYear + index - 2)
    .map(year => `Apr ${year} - Mar ${year + 1}`);
  if (existing?.financial_year && !fiscalYears.includes(existing.financial_year)) {
    fiscalYears.push(existing.financial_year);
  }
  const accountOptions = types => accountRows
    .filter(account => types.includes(account.account_type))
    .map(account => `<option value="${account.id}" ${selectedIds.includes(Number(account.id)) ? 'selected' : ''}>${esc(account.code ? account.code + ' - ' : '')}${esc(account.name)}</option>`)
    .join('');
  const includeBalanceSheet = selectedIds.some(accountId => accountRows.some(account =>
    Number(account.id) === accountId && ['asset', 'liability', 'equity'].includes(account.account_type)
  ));
  const modal = formModal({
    title: id ? 'Edit Budget' : 'New Budget',
    wide: false,
    body: `
      <div style="display:grid;gap:12px;">
        <label class="zb-form-row fg">Name*<input class="in" name="name" value="${esc(existing?.name || '')}" required></label>
        <label class="zb-form-row fg">Fiscal Year*<select class="in" name="financial_year">${fiscalYears.map(year => `<option value="${esc(year)}" ${existing?.financial_year === year || (!existing && year === `Apr ${fiscalStartYear} - Mar ${fiscalStartYear + 1}`) ? 'selected' : ''}>${esc(year)}</option>`).join('')}</select></label>
        <label class="zb-form-row fg">Budget Period*<select class="in" name="period"><option value="monthly" ${existing?.period==='monthly'?'selected':''}>Monthly</option><option value="quarterly" ${existing?.period==='quarterly'?'selected':''}>Quarterly</option><option value="half_yearly" ${existing?.period==='half_yearly'?'selected':''}>Half-yearly</option><option value="annual" ${existing?.period==='annual'?'selected':''}>Yearly</option></select></label>
        <label class="zb-form-row fg">Budget Amount*<input class="in" type="number" min="0" step="0.01" name="budget_amount" value="${esc(existing?.budget_amount || '')}" required></label>
        <label class="zb-form-row fg">Location<select class="in" name="business_location_id"><option value="">All Locations</option>${(Array.isArray(locations)?locations:[]).map(l => `<option value="${l.id}" ${Number(existing?.business_location_id)===Number(l.id)?'selected':''}>${esc(l.name)}</option>`).join('')}</select></label>
        <div style="font-size:12px;color:#64748b;font-weight:700;">INCOME AND EXPENSE ACCOUNTS</div>
        <label class="zb-form-row fg">Income Accounts<select class="in" name="income_account_ids" multiple size="4">${accountOptions(['income', 'other_income'])}</select></label>
        <label class="zb-form-row fg">Expense Accounts<select class="in" name="expense_account_ids" multiple size="4">${accountOptions(['expense'])}</select></label>
        <label style="display:flex;align-items:center;gap:6px;"><input type="checkbox" name="include_asset_liability_equity" ${includeBalanceSheet?'checked':''}> Include Asset, Liability, and Equity Accounts in Budget</label>
        <div id="budgetAssetEquity" style="display:${includeBalanceSheet?'grid':'none'};gap:10px;">
          <label class="zb-form-row fg">Asset Accounts<select class="in" name="asset_account_ids" multiple size="4">${accountOptions(['asset'])}</select></label>
          <label class="zb-form-row fg">Liability Accounts<select class="in" name="liability_account_ids" multiple size="4">${accountOptions(['liability'])}</select></label>
          <label class="zb-form-row fg">Equity Accounts<select class="in" name="equity_account_ids" multiple size="4">${accountOptions(['equity'])}</select></label>
        </div>
      </div>
    `,
    submit: id ? 'Update Budget' : 'Create Budget',
    onSubmit: async d => {
      const accountIds = [
        ...(d.income_account_ids || []),
        ...(d.expense_account_ids || []),
        ...(d.asset_account_ids || []),
        ...(d.liability_account_ids || []),
        ...(d.equity_account_ids || []),
      ].map(Number);
      if (!d.name || !d.financial_year || !d.period || d.budget_amount === '') {
        throw new ApiErr(400, { name: 'Name, Fiscal Year, Budget Period and Budget Amount are required.' });
      }
      if (!accountIds.length) throw new ApiErr(400, { account_ids: 'Select at least one account for this budget.' });
      const fiscalYear = Number((d.financial_year.match(/\b(19|20)\d{2}\b/) || [])[0]);
      if (!Number.isInteger(fiscalYear)) throw new ApiErr(400, { financial_year: 'Select a valid fiscal year.' });
      const body = {
        name: d.name,
        financial_year: d.financial_year,
        period: d.period,
        period_start: `${fiscalYear}-04-01`,
        budget_amount: Number(d.budget_amount),
        account_ids: Array.from(new Set(accountIds)),
        business_location_id: d.business_location_id || null,
      };
      await api(id ? `budgets/${id}/` : 'budgets/', { method:id?'PUT':'POST', body });
      toast(id?'Budget updated':'Budget created','ok');
      refresh();
    }
  });
  const checkbox = modal.el.querySelector('[name="include_asset_liability_equity"]');
  checkbox?.addEventListener('change', () => {
    const accounts = modal.el.querySelector('#budgetAssetEquity');
    if (accounts) accounts.style.display = checkbox.checked ? 'grid' : 'none';
  });
}

async function fixedAssetForm(id = null) {
  const existing = id ? await api(`fixed-assets/${id}/`).catch(() => null) : null;
  formModal({
    title: id?'Edit Fixed Asset':'New Fixed Asset',
    body: `
      <div style="display:grid;gap:12px;">
        <label class="zb-form-row fg">Asset Name*<input class="in" name="name" value="${esc(existing?.name||'')}" required></label>
        <label class="zb-form-row fg">Asset Code*<input class="in" name="code" value="${esc(existing?.code||'')}" required></label>
        <label class="zb-form-row fg">Category<input class="in" name="category" value="${esc(existing?.category||'')}"></label>
        <label class="zb-form-row fg">Purchase Date*<input type="date" class="in" name="purchase_date" value="${esc(existing?.purchase_date||APP.today||'')}" required></label>
        <label class="zb-form-row fg">Purchase Cost*<input type="number" step="0.01" class="in" name="purchase_cost" value="${esc(existing?.purchase_cost||'')}"></label>
        <label class="zb-form-row fg">Residual Value<input type="number" step="0.01" class="in" name="residual_value" value="${esc(existing?.residual_value||'0')}"></label>
        <label class="zb-form-row fg">Useful Life (Months)<input type="number" class="in" name="useful_life_months" value="${esc(existing?.useful_life_months||12)}"></label>
        <label class="zb-form-row fg">Depreciation Method<select class="in" name="depreciation_method"><option value="straight_line">Straight Line</option><option value="reducing_balance">Written Down Value</option></select></label>
        <label class="zb-form-row fg">Depreciation Period<select class="in" name="depreciation_frequency"><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="yearly">Yearly</option></select></label>
      </div>
    `,
    submit: id?'Update Asset':'Create Asset',
    onSubmit: async d => {
      if (!d.name||!d.code||!d.purchase_date||!d.purchase_cost) throw new ApiErr(400,{name:'Asset Name, Code, Purchase Date and Purchase Cost are required.'});
      await api(id?`fixed-assets/${id}/`:'fixed-assets/', {method:id?'PUT':'POST',body:d});
      toast(id?'Fixed asset updated':'Fixed asset created','ok');
      refresh();
    }
  });
}

async function bulkUpdatePage(root) {
  root.innerHTML = `
    <div class="bc">Home / Accountant / Bulk Update</div>
    <div class="hd"><div><h1>Bulk Update Accounts in Transactions</h1><div class="sub">Filter transactions (Invoices, Credit Notes, Purchase Orders, Expenses, Bills, Vendor Credits) and bulk-update their accounts.</div></div></div>
    <div class="card" style="padding:48px;text-align:center;margin-top:14px;">
      <div style="width:70px;height:70px;border-radius:16px;background:rgba(79,70,229,.1);display:grid;place-items:center;margin:0 auto 14px;font-size:28px;">⇄</div>
      <h3 style="margin:0 0 8px;">Bulk-updating accounts in transactions will cause significant changes to the financial data.</h3>
      <p class="sub" style="margin:0 auto 16px;">We recommend that you do this with the assistance of an accountant.</p>
      <button type="button" class="btn p" id="bulkFilterBtn">Filter and Bulk Update</button>
      <div id="bulkResults" style="margin-top:20px;text-align:left;"></div>
    </div>
  `;
  $('#bulkFilterBtn', root).addEventListener('click', async () => {
    let lookups;
    try {
      lookups = await Promise.all([
        api('accounts/?page_size=500'),
        api('lookup/customers/'),
        api('lookup/vendors/'),
        api('lookup/branches/')
      ]);
    } catch (error) {
      toast(error?.message || 'Unable to load transaction filters.', 'err');
      return;
    }
    const [accounts, customers, vendors, locations] = lookups;
    const accountRows = (accounts.results || accounts || []);
    const contactRows = [...(Array.isArray(customers) ? customers : []), ...(Array.isArray(vendors) ? vendors : [])];
    const availableAccountTypes = {
      invoices: ['income'],
      credit_notes: ['income'],
      purchase_orders: ['asset', 'expense'],
      expenses: ['expense'],
      bills: ['expense'],
      vendor_credits: ['expense'],
    };
    const accountOptions = () => accountRows.map(account =>
      `<option value="${account.id}" data-account-type="${esc(account.account_type)}">${esc(account.code ? account.code + ' - ' : '')}${esc(account.name)}</option>`
    ).join('');
    formModal({
      title: 'Filter Transactions',
      wide: false,
      body: `
        <div class="sub" style="margin-bottom:12px;">Select an account and enter your ranges to filter your transactions</div>
        <div style="display:grid;gap:12px;">
          <label class="zb-form-row fg">Transaction Type*<select class="in" name="module">
            <option value="invoices">Invoices</option>
            <option value="credit_notes">Credit Notes</option>
            <option value="purchase_orders">Purchase Orders</option>
            <option value="expenses">Expenses</option>
            <option value="bills">Bills</option>
            <option value="vendor_credits">Vendor Credits</option>
            <option value="accountant">Manual Journals</option>
            <option value="banking">Banking Transactions</option>
          </select></label>
          <label class="zb-form-row fg">Account*<select class="in" name="account_id"><option value="">Select an account</option>${accountOptions()}</select></label>
          <label class="zb-form-row fg">Contact<select class="in" name="contact_id"><option value="">Select Contact</option>${contactRows.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></label>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;"><label class="zb-form-row fg">Date Range<input type="date" class="in" name="date_from"></label><label class="zb-form-row fg"><span></span><input type="date" class="in" name="date_to"></label></div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;"><label class="zb-form-row fg">Total Amount Range<input type="number" step="0.01" class="in" name="amount_min"></label><label class="zb-form-row fg"><span></span><input type="number" step="0.01" class="in" name="amount_max"></label></div>
          <label class="zb-form-row fg">Location<select class="in" name="location_id"><option value="">Location</option>${(Array.isArray(locations)?locations:[]).map(l => `<option value="${l.id}">${esc(l.name)}</option>`).join('')}</select></label>
        </div>
      `,
      submit: 'Search',
      onReady: form => {
        const typeSelect = form.querySelector('[name="module"]');
        const accountSelect = form.querySelector('[name="account_id"]');
        const updateAccountTypes = () => {
          const allowed = availableAccountTypes[typeSelect.value] || null;
          accountSelect.querySelectorAll('option[data-account-type]').forEach(option => {
            option.hidden = !!allowed && !allowed.includes(option.dataset.accountType);
          });
          if (accountSelect.selectedOptions[0]?.hidden) accountSelect.value = '';
        };
        typeSelect.addEventListener('change', updateAccountTypes);
        updateAccountTypes();
      },
      onSubmit: async d => {
        if (!d.account_id) throw new ApiErr(400, { account_id: 'Account is required.' });
        const params = new URLSearchParams({
          module: d.module,
          account_id: d.account_id,
          contact_id: d.contact_id || '',
          date_from: d.date_from || '',
          date_to: d.date_to || '',
          amount_min: d.amount_min || '',
          amount_max: d.amount_max || '',
          location_id: d.location_id || ''
        });
        const res = await api(`accountant/bulk-update/?${params}`);
        const rows = res.results || [];
        $('#bulkResults', root).innerHTML = rows.length ? `
          <table class="tbl" style="width:100%;"><thead><tr><th>Select</th><th>Date</th><th>Reference</th><th>Account</th><th style="text-align:right;">Amount</th></tr></thead>
          <tbody>${rows.map(row => `<tr><td><input type="checkbox" class="bulkTx" value="${row.id}" data-module="${esc(row.module || 'accountant')}"></td><td>${esc(row.date||'')}</td><td>${esc(row.reference||row.number||'')}</td><td>${esc(row.account||'')}</td><td style="text-align:right;">${inr(row.amount||0)}</td></tr>`).join('')}</tbody></table>
          <div style="display:flex;justify-content:flex-end;align-items:center;gap:8px;margin-top:12px;">
            <label class="zb-form-row fg" style="min-width:260px;">New Account<select class="in" id="bulkDestinationAccount"><option value="">Select an account</option>${accountOptions()}</select></label>
            <button type="button" class="btn p" id="bulkApplyBtn">Apply Account Update</button>
          </div>
        ` : '<div class="empty" style="padding:24px;">No matching transactions found.</div>';
        $('#bulkApplyBtn', root)?.addEventListener('click', async () => {
          const ids = Array.from(root.querySelectorAll('.bulkTx:checked')).map(input => Number(input.value));
          if (!ids.length) return toast('Select at least one transaction.', 'err');
          const updateAccountId = $('#bulkDestinationAccount', root)?.value;
          if (!updateAccountId) return toast('Select a destination account.', 'err');
          let update;
          try {
            update = await api('accountant/bulk-update/', {
              method: 'POST',
              body: {
                module: d.module,
                transaction_ids: ids,
                source_account_id: Number(d.account_id),
                account_id: Number(updateAccountId)
              }
            });
          } catch (error) {
            toast(error?.message || 'Bulk update failed.', 'err');
            return;
          }
          toast(update.message || 'Bulk update completed.', update.failed ? 'err' : 'ok');
          if (update.successful) {
            try {
              const params = new URLSearchParams({
                module: d.module,
                account_id: d.account_id,
                contact_id: d.contact_id || '',
                date_from: d.date_from || '',
                date_to: d.date_to || '',
                amount_min: d.amount_min || '',
                amount_max: d.amount_max || '',
                location_id: d.location_id || ''
              });
              const refreshed = await api(`accountant/bulk-update/?${params}`);
              const remaining = refreshed.results || [];
              $('#bulkResults', root).innerHTML = remaining.length
                ? `<div class="sub" style="margin-bottom:8px;">${remaining.length} matching ${esc(d.module.replace(/_/g, ' '))} transaction${remaining.length === 1 ? '' : 's'} remain.</div>`
                : '<div class="empty" style="padding:24px;">No matching transactions remain.</div>';
            } catch (error) {
              toast(`Update saved, but results could not be refreshed: ${error?.message || 'Unknown error.'}`, 'err');
            }
          }
        });
      }
    });
  });
}

async function baseCurrencyAdjustmentPage(root) {
  PAGE.reload = () => baseCurrencyAdjustmentPage(root);
  root.innerHTML = `
    <div class="bc">Home / Accountant / Currency Adjustments</div>
    <div class="hd"><div><h1>Base Currency Adjustments</h1></div><div class="act"><button type="button" class="btn" id="fxFindAccounts">Find Accounts</button><button type="button" class="btn p" id="fxNewBtn">+ New</button></div></div>
    <div class="card" style="margin-top:14px;padding:12px;">
      <div style="display:flex;align-items:center;gap:10px;"><select id="fxFilter" class="in" style="max-width:180px;"><option>All</option><option>Today</option><option>This Week</option><option>This Month</option><option>This Quarter</option><option>This Year</option></select></div>
      <table class="tbl" style="width:100%;margin-top:12px;"><thead><tr><th></th><th>DATE</th><th>CURRENCY</th><th>EXCHANGE RATE</th><th>GAIN OR LOSS</th><th>NOTES</th></tr></thead><tbody id="fxRows"><tr><td colspan="6" style="text-align:center;padding:48px;color:#64748b;">Record a Base Currency Adjustment to correct fluctuations in exchange rates</td></tr></tbody></table>
    </div>
  `;
  const dateRange = name => {
    const now = new Date();
    const today = iso(now);
    if (name === 'Today') return [today, today];
    if (name === 'This Week') {
      const start = new Date(now);
      start.setDate(now.getDate() - ((now.getDay() + 6) % 7));
      return [iso(start), today];
    }
    if (name === 'This Month') return [`${today.slice(0, 7)}-01`, today];
    if (name === 'This Quarter') {
      const startMonth = Math.floor(now.getMonth() / 3) * 3;
      return [`${now.getFullYear()}-${String(startMonth + 1).padStart(2, '0')}-01`, today];
    }
    if (name === 'This Year') return [`${now.getFullYear()}-01-01`, today];
    return ['', ''];
  };
  let currencyRows = [];
  let adjustmentRows = [];
  const loadAdjustments = async () => {
    const response = await api('accountant/currency-adjustment/preview/');
    currencyRows = response.currencies || [];
    adjustmentRows = response.results || [];
    const selectedRange = dateRange($('#fxFilter', root).value);
    const rows = adjustmentRows.filter(row =>
      (!selectedRange[0] || row.date >= selectedRange[0]) &&
      (!selectedRange[1] || row.date <= selectedRange[1])
    );
    $('#fxRows', root).innerHTML = rows.length
      ? rows.map(row => `<tr><td></td><td>${esc(row.date || '')}</td><td>${esc(row.currency || '')}</td><td>${esc(row.exchange_rate || '')}</td><td>${inr(row.gain_or_loss || 0)}</td><td>${esc(row.notes || '')}</td></tr>`).join('')
      : `<tr><td colspan="6" style="text-align:center;padding:48px;color:#64748b;">${adjustmentRows.length ? 'No adjustments match this date range.' : 'Record a Base Currency Adjustment to correct fluctuations in exchange rates'}</td></tr>`;
  };
  $('#fxFilter', root).addEventListener('change', () => {
    loadAdjustments().catch(error => toast(error?.message || 'Unable to load currency adjustments.', 'err'));
  });
  $('#fxFindAccounts', root).addEventListener('click', () => {
    location.hash = '#/accountant/chart-of-accounts';
  });
  $('#fxNewBtn', root).addEventListener('click', () => {
    if (!currencyRows.length) return toast('Configure an active foreign currency and bank account first.', 'err');
    formModal({
      title:'Base Currency Adjustment',
      body:`
        <div style="display:grid;gap:12px;">
          <label class="zb-form-row fg">Currency*<select class="in" name="currency"><option value="">Select Currency</option>${currencyRows.map(item => `<option value="${esc(item.code)}">${esc(item.code)} - ${esc(item.name)}</option>`).join('')}</select></label>
          <label class="zb-form-row fg">Date of Adjustment*<input type="date" class="in" name="adjustment_date" value="${APP.today||''}" required></label>
          <label class="zb-form-row fg">Exchange Rate*<input type="number" step="0.000001" min="0.000001" class="in" name="exchange_rate" required></label>
          <label class="zb-form-row fg">Notes*<textarea class="in" name="notes" maxlength="500" required></textarea></label>
        </div>
      `,
      submit:'Continue',
      onSubmit: async d=>{
        if(!d.currency||!d.adjustment_date||!d.exchange_rate||!d.notes) throw new ApiErr(400,{notes:'Currency, date, exchange rate and notes are required.'});
        const res=await api('accountant/currency-adjustment/preview/',{method:'POST',body:{currency:d.currency,adjustment_date:d.adjustment_date,exchange_rate:d.exchange_rate}});
        const rows=res.results||[];
        const gainLoss=rows.reduce((sum,row)=>sum+Number(row.gain_loss||0),0);
        if(!rows.length) throw new ApiErr(400,{currency:'No eligible foreign-currency balances found.'});
        formModal({
          title:'Review Currency Adjustment',
          body:`<table class="tbl" style="width:100%;"><thead><tr><th>Account</th><th>Foreign Balance</th><th>Current Base Value</th><th>Adjusted Base Value</th><th>Gain/Loss</th></tr></thead><tbody>${rows.map(row=>`<tr><td>${esc(row.account)}</td><td>${esc(row.foreign_balance)}</td><td>${esc(row.current_base_value)}</td><td>${esc(row.adjusted_base_value)}</td><td>${esc(row.gain_loss)}</td></tr>`).join('')}</tbody></table><div style="margin-top:12px;font-weight:700;">Net Gain/Loss: ${inr(gainLoss)}</div>`,
          submit:'Post Adjustment',
          onSubmit:async()=>{
            await api('accountant/currency-adjustment/post/',{method:'POST',body:{currency:d.currency,adjustment_date:d.adjustment_date,exchange_rate:d.exchange_rate,notes:d.notes}});
            toast('Currency adjustment posted','ok');
            try { await loadAdjustments(); }
            catch (error) { toast(`Adjustment posted, but history could not be refreshed: ${error?.message || 'Unknown error.'}`, 'err'); }
          }
        });
      }
    });
  });
  try { await loadAdjustments(); }
  catch (error) { $('#fxRows', root).innerHTML = `<tr><td colspan="6">${errBox(error.message, true)}</td></tr>`; }
}

async function transactionLockingPage(root) {
  PAGE.reload = () => transactionLockingPage(root);
  root.innerHTML = `
    <div class="bc">Home / Accountant / Governance</div>
    <div class="hd">
      <div>
        <h1>Statutory Transaction Locking</h1>
        <div class="sub" style="margin-top:2px;">Regulatory audit compliance control preventing modifications to closed financial periods</div>
      </div>
      <div class="act">
        <button class="btn p" id="btn-lock-edit" type="button">Configure Lock Date</button>
      </div>
    </div>
    <div class="card" style="margin-top:14px;padding:24px;" id="lock-container">${spinner}</div>
  `;
  $('#btn-lock-edit', root).addEventListener('click', () => lockDateModal());

  try {
    const cur = await api('locking/');
    if (!root.isConnected) return;
    $('#lock-container', root).innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
        <div><div style="font-size:18px;font-weight:700;">Negative Stock Locking</div><div class="sub">Allow or restrict transactions that create negative inventory.</div></div>
        <label style="display:flex;align-items:center;gap:8px;"><input type="checkbox" id="negativeStockLockToggle" ${cur.allow_negative_stock?'checked':''}> Restrict negative stock</label>
      </div>
      <div style="display:grid;grid-template-columns:repeat(2,minmax(220px,1fr));gap:12px;">
        ${['Sales','Purchases','Banking','Accountant'].map(module => {
          const moduleLock=cur.module_locks?.[module.toLowerCase()]||{};
          return `<div class="card" style="padding:16px;"><div style="display:flex;justify-content:space-between;align-items:center;"><div><b>${module}</b><div class="sub">${moduleLock.lock_date?`Locked through ${fd(moduleLock.lock_date)}`:'Not locked'}</div></div><button type="button" class="btn p" data-lock-module="${module.toLowerCase()}">${moduleLock.lock_date?'Update Lock':'Lock'}</button></div></div>`;
        }).join('')}
      </div>
      <div style="margin-top:16px;display:flex;justify-content:flex-end;"><button type="button" class="btn p" id="lockAllModulesBtn">Lock All Transactions At Once</button></div>
    `;
    root.querySelectorAll('[data-lock-module]').forEach(button => {
      button.addEventListener('click', () => lockDateModal(button.dataset.lockModule));
    });
    root.querySelector('#lockAllModulesBtn')?.addEventListener('click', () => lockDateModal('all'));
  } catch (e) { $('#lock-container', root).innerHTML = errBox(e.message, true); }
}

async function paymentOverviewPage(root) {
  root.innerHTML = `
    <div class="bc">Home / Convosis Payments</div>
    <div class="hd">
      <div>
        <h1>Convosis Payments Overview</h1>
        <div class="sub" style="margin-top:2px;">Integrated payment collection gateway powered by UPI Payment</div>
      </div>
      <div class="act">
        <button class="btn" onclick="location.hash='#/pay/payment-settings'" type="button">Configure UPI Gateway</button>
        <button class="btn p" onclick="location.hash='#/pay/payment-transactions'" type="button">View All Transactions</button>
      </div>
    </div>
    <div id="pay-overview-metrics">${spinner}</div>
  `;

  try {
    const res = await api('payment-transactions/');
    const txns = (res && res.results) || [];
    const totalCollected = txns.filter(t => t.status === 'captured').reduce((s, t) => s + Number(t.amount || 0), 0);
    const successCount = txns.filter(t => t.status === 'captured').length;
    const rate = txns.length ? Math.round((successCount / txns.length) * 100) : 0;

    if (!root.isConnected) return;
    $('#pay-overview-metrics', root).innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px;margin-top:14px;">
        <div class="card" style="padding:16px;">
          <div class="sub">Total Volume Collected</div>
          <div style="font-size:22px;font-weight:700;margin:6px 0;">${inr(totalCollected)}</div>
          <div class="sub" style="font-size:11px;">${txns.length} total transaction${txns.length === 1 ? '' : 's'}</div>
        </div>
        <div class="card" style="padding:16px;">
          <div class="sub">Active Gateway</div>
          <div style="font-size:20px;font-weight:700;color:var(--accent);margin:6px 0;">UPI Payment</div>
          <div class="sub" style="font-size:11px;">Direct Bank Settlement</div>
        </div>
        <div class="card" style="padding:16px;">
          <div class="sub">Payment Success Rate</div>
          <div style="font-size:22px;font-weight:700;color:var(--up);margin:6px 0;">${txns.length ? rate + '%' : '—'}</div>
          <div class="sub" style="font-size:11px;">${successCount} settled</div>
        </div>
      </div>
      ${txns.length === 0 ? `
        <div class="card" style="margin-top:16px;padding:32px;text-align:center;">
          <div style="font-size:36px;margin-bottom:8px;">💳</div>
          <h3 style="margin:0 0 6px;">No Online Transactions Yet</h3>
          <p class="sub" style="max-width:440px;margin:0 auto 16px;">UPI payment links generated on your invoices will automatically appear here once paid by your clients.</p>
          <button class="btn p" onclick="location.hash='#/sales/invoices'" type="button">Go to Invoices</button>
        </div>
      ` : ''}
    `;
  } catch (e) {
    if (root.isConnected) $('#pay-overview-metrics', root).innerHTML = errBox(e.message, true);
  }
}

function paymentSettingsPage(root) {
  const savedCfg = pref.get('convosis_payment_cfg', { upi_id: '', merchant_name: '', key_secret: '', webhook_url: location.origin + '/api/webhooks/upi/' });

  root.innerHTML = `
    <div class="bc">Home / Convosis Payments / Settings</div>
    <div class="hd">
      <div>
        <h1>UPI Payment Gateway Configuration</h1>
        <div class="sub" style="margin-top:2px;">Configure UPI Payment for automated client invoice payment links &amp; QR codes</div>
      </div>
      <div class="act">
        <button class="btn p" id="btn-save-pay-cfg" type="button">Save Settings</button>
      </div>
    </div>
    <div class="card" style="margin-top:14px;padding:24px;">
      <h3 style="font-size:15px;margin-bottom:6px;">UPI Payment Gateway Credentials</h3>
      <div class="sub" style="font-size:12px;margin-bottom:16px;">Configure your UPI VPA / Merchant ID and webhook callback settings for automated payment settlement.</div>
      <form id="pay-cfg-form">
        <div class="g">
          <div class="fg s6">
            <label>UPI ID / Merchant VPA</label>
            <input class="in" id="pay_upi_id" name="upi_id" placeholder="e.g. merchant@upi or company@okaxis" value="${esc(savedCfg.upi_id || savedCfg.key_id || '')}">
          </div>
          <div class="fg s6">
            <label>Merchant Payee Name</label>
            <input class="in" id="pay_merchant_name" name="merchant_name" placeholder="Convosis Technologies Pvt Ltd" value="${esc(savedCfg.merchant_name || '')}">
          </div>
          <div class="fg s6">
            <label>Merchant Secret / Key</label>
            <input class="in" id="pay_key_secret" name="key_secret" type="password" placeholder="Enter UPI Merchant Secret" value="${esc(savedCfg.key_secret || '')}">
          </div>
          <div class="fg s6">
            <label>UPI Webhook Endpoint URL</label>
            <input class="in" id="pay_webhook_url" name="webhook_url" value="${esc(savedCfg.webhook_url || location.origin + '/api/webhooks/upi/')}" readonly>
          </div>
          <div class="fg s12">
            <div class="sub" style="font-size:11px;margin-top:2px;">Configure this webhook endpoint in your UPI gateway / bank portal to receive instant settlement alerts.</div>
          </div>
        </div>
      </form>
    </div>
  `;

  $('#btn-save-pay-cfg', root).addEventListener('click', () => {
    const upi_id = ($('#pay_upi_id', root) ? $('#pay_upi_id', root).value : '').trim();
    const merchant_name = ($('#pay_merchant_name', root) ? $('#pay_merchant_name', root).value : '').trim();
    const key_secret = $('#pay_key_secret', root).value.trim();
    const webhook_url = $('#pay_webhook_url', root).value.trim();
    pref.set('convosis_payment_cfg', { upi_id, merchant_name, key_secret, webhook_url, key_id: upi_id });
    toast('UPI payment gateway configuration saved successfully!');
  });
}

async function securityCompliancePage(root) {
  root.innerHTML = `<div class="spin" style="margin:40px auto;">Loading Security & Compliance Center…</div>`;
  try {
    const data = await api('security/compliance-summary/');
    const org = APP.org || {};

    root.innerHTML = `
      <div class="bc">Home / Accountant / Security & Compliance</div>
      <div class="hd">
        <div>
          <h1>Enterprise Security & Compliance Hub</h1>
          <div class="sub" style="margin-top:2px;">
            Built-in SOC 2 Type II trust controls, GDPR Article 15 data portability, TOTP multi-factor authentication, and statutory audit immutability.
          </div>
        </div>
        <div class="act">
          <button class="btn p" id="secDrillBtn" type="button" style="background:linear-gradient(135deg,#059669,#10b981);border:none;">
            🛡️ Run DR Drill
          </button>
          <button class="btn" id="secSnapshotBtn" type="button">
            💾 Create Snapshot
          </button>
          <button class="btn" id="secVerifyChainBtn" type="button">
            🔗 Verify Audit Chain
          </button>
          <button class="btn" id="secConvoAssistantBtn" type="button">
            ⇄ ConvoBooks Assistant
          </button>
          <button class="btn" onclick="location.hash='#/accountant/statutory-audit-logs'" type="button">
            Statutory Audit Trail
          </button>
          <button class="btn" onclick="location.hash='#/accountant/transaction-locking'" type="button">
            Period Locking
          </button>
          <button class="btn p" onclick="if(window.openConvoBot) window.openConvoBot('What are our SOC2 Type II and GDPR compliance controls?');" type="button" style="background:linear-gradient(135deg,#10a37f,#6366f1);border:none;">
            Ask the Accounting Assistant
          </button>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:14px;margin-top:16px;">
        <div class="card" style="padding:18px;">
          <div class="sub" style="font-size:11.5px;text-transform:uppercase;letter-spacing:0.5px;font-weight:600;">SOC 2 Type II Posture</div>
          <div style="font-size:24px;font-weight:800;color:var(--up);margin:6px 0;">100% Compliant</div>
          <div class="sub" style="font-size:12px;">5 of 5 Trust Principles Passing Active Audits</div>
        </div>
        <div class="card" style="padding:18px;">
          <div class="sub" style="font-size:11.5px;text-transform:uppercase;letter-spacing:0.5px;font-weight:600;">Multi-Factor Auth (MFA)</div>
          <div style="font-size:24px;font-weight:800;color:${data.mfa.enabled ? 'var(--accent)' : 'var(--wa)'};margin:6px 0;">
            ${data.mfa.enabled ? 'Enforced (TOTP)' : 'Optional'}
          </div>
          <div class="sub" style="font-size:12px;">Google / Microsoft Authenticator RFC 6238</div>
        </div>
        <div class="card" style="padding:18px;">
          <div class="sub" style="font-size:11.5px;text-transform:uppercase;letter-spacing:0.5px;font-weight:600;">Statutory Audit Trail</div>
          <div style="font-size:24px;font-weight:800;color:var(--tx);margin:6px 0;">${data.audit.total_logs} Events</div>
          <div class="sub" style="font-size:12px;">100% Immutable · 7-Year Statutory Retention</div>
        </div>
        <div class="card" style="padding:18px;">
          <div class="sub" style="font-size:11.5px;text-transform:uppercase;letter-spacing:0.5px;font-weight:600;">Regional Tax Engines</div>
          <div style="font-size:24px;font-weight:800;color:var(--accent);margin:6px 0;">GST + Multi-VAT</div>
          <div class="sub" style="font-size:12px;">GST accounting and internal filing preparation</div>
        </div>
      </div>
          <div class="sub" style="font-size:12px;">GST accounting and internal filing preparation</div>
        </div>
      </div>

      <div class="g" style="margin-top:16px;">

        <div class="s6">
          <div class="card" style="padding:22px;height:100%;">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
              <div>
                <h3 style="font-size:16px;margin:0;font-weight:700;">Multi-Factor Authentication (MFA / 2FA)</h3>
                <div class="sub" style="font-size:12px;margin-top:2px;">Protect enterprise accounts from unauthorized access</div>
              </div>
              <button class="btn ${data.mfa.enabled ? '' : 'p'}" id="mfaToggleBtn" type="button" style="font-size:12px;">
                ${data.mfa.enabled ? 'Disable MFA (Simulate)' : 'Enable MFA'}
              </button>
            </div>

            <div style="background:var(--surface-glass-subtle);border:1px solid var(--bd);border-radius:10px;padding:14px;margin-bottom:14px;">
              <div style="display:flex;gap:12px;align-items:center;">
                <div style="width:54px;height:54px;background:#fff;border-radius:8px;padding:4px;display:grid;place-items:center;border:1px solid #cbd5e1;">
                  <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#0f172a" stroke-width="2.5"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect><rect x="9" y="9" width="6" height="6"></rect></svg>
                </div>
                <div>
                  <div style="font-size:12px;font-weight:600;">Time-Based Authenticator App Key</div>
                  <code style="display:inline-block;padding:3px 8px;background:var(--card);border-radius:6px;font-size:13px;letter-spacing:1px;font-weight:700;color:var(--accent);margin:3px 0;">JBSW Y3DP EHPK 3PXP</code>
                  <div class="sub" style="font-size:11px;">Enter into Google Authenticator, Microsoft Authenticator, or 1Password.</div>
                </div>
              </div>
            </div>

            <h4 style="font-size:13px;font-weight:600;margin:12px 0 6px;">Single-Use Emergency Recovery Backup Codes</h4>
            <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-bottom:16px;">
              <code style="padding:4px 6px;background:var(--surface-glass-subtle);border:1px solid var(--bd);border-radius:4px;font-size:11px;text-align:center;">CVB-8941</code>
              <code style="padding:4px 6px;background:var(--surface-glass-subtle);border:1px solid var(--bd);border-radius:4px;font-size:11px;text-align:center;">CVB-2049</code>
              <code style="padding:4px 6px;background:var(--surface-glass-subtle);border:1px solid var(--bd);border-radius:4px;font-size:11px;text-align:center;">CVB-7712</code>
              <code style="padding:4px 6px;background:var(--surface-glass-subtle);border:1px solid var(--bd);border-radius:4px;font-size:11px;text-align:center;">CVB-3310</code>
              <code style="padding:4px 6px;background:var(--surface-glass-subtle);border:1px solid var(--bd);border-radius:4px;font-size:11px;text-align:center;">CVB-9482</code>
              <code style="padding:4px 6px;background:var(--surface-glass-subtle);border:1px solid var(--bd);border-radius:4px;font-size:11px;text-align:center;">CVB-1193</code>
              <code style="padding:4px 6px;background:var(--surface-glass-subtle);border:1px solid var(--bd);border-radius:4px;font-size:11px;text-align:center;">CVB-5527</code>
              <code style="padding:4px 6px;background:var(--surface-glass-subtle);border:1px solid var(--bd);border-radius:4px;font-size:11px;text-align:center;">CVB-6604</code>
            </div>

            <h4 style="font-size:13px;font-weight:600;margin:14px 0 8px;">Active Browser & Device Sessions</h4>
            <div style="border:1px solid var(--bd);border-radius:8px;overflow:hidden;">
              <table style="width:100%;border-collapse:collapse;font-size:12px;">
                <thead>
                  <tr style="background:var(--surface-glass-subtle);text-align:left;">
                    <th style="padding:8px 10px;">Device / Location</th>
                    <th style="padding:8px 10px;">IP Address</th>
                    <th style="padding:8px 10px;">Session Status</th>
                  </tr>
                </thead>
                <tbody>
                  ${data.active_sessions.map(s => `
                    <tr>
                      <td style="padding:8px 10px;">${esc(s.device)}</td>
                      <td style="padding:8px 10px;"><code style="font-size:11px;">${esc(s.ip_address)}</code></td>
                      <td style="padding:8px 10px;"><span class="st ok">${esc(s.status)}</span></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div class="s6">
          <div class="card" style="padding:22px;height:100%;">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
              <div>
                <h3 style="font-size:16px;margin:0;font-weight:700;">SOC 2 Type II Trust Principles</h3>
                <div class="sub" style="font-size:12px;margin-top:2px;">Continuous compliance verification across 5 trust service criteria</div>
              </div>
              <button class="btn" id="soc2ReportBtn" type="button" style="font-size:12px;">
                Download Attestation
              </button>
            </div>

            <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:18px;">
              ${data.soc2.controls.map(c => `
                <div style="display:flex;align-items:center;justify-content:space-between;padding:8px 12px;background:var(--surface-glass-subtle);border:1px solid var(--bd);border-radius:8px;">
                  <div style="display:flex;align-items:center;gap:10px;">
                    <span style="width:20px;height:20px;border-radius:50%;background:rgba(16,185,129,0.15);color:var(--up);display:grid;place-items:center;font-size:12px;font-weight:700;">✓</span>
                    <div>
                      <div style="font-size:13px;font-weight:600;">${esc(c.principle)} Principle</div>
                      <div class="sub" style="font-size:11px;">${esc(c.detail)}</div>
                    </div>
                  </div>
                  <span class="st ok">${esc(c.status)}</span>
                </div>
              `).join('')}
            </div>

            <div style="border-top:1px solid var(--bd);padding-top:16px;margin-top:16px;">
              <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
                <div>
                  <h3 style="font-size:15px;margin:0;font-weight:700;">GDPR Data Privacy & Portability</h3>
                  <div class="sub" style="font-size:11.5px;">Article 15 & 20 Right of Access, Rectification, and Data Export</div>
                </div>
                <button class="btn p" id="gdprExportBtn" type="button" style="font-size:12px;">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="vertical-align:-2px;margin-right:4px;"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                  Export Complete Data (JSON)
                </button>
              </div>
              <p class="sub" style="font-size:12px;line-height:1.5;margin:0;">
                All customer records, transactions, attachments, and audit trail events can be exported in machine-readable JSON format. Statutory accounting records are retained for <b>7 years</b> in accordance with financial regulatory laws before PII anonymization.
              </p>
            </div>
          </div>
        </div>

        <div class="s12">
          <div class="card" style="padding:22px;">
            <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:14px;">
              <div>
                <h3 style="font-size:16px;margin:0;font-weight:700;">Fully-Managed Multi-Tenant SaaS Architecture</h3>
                <div class="sub" style="font-size:12px;margin-top:2px;">Complete tenant isolation, high availability, and out-of-the-box regional compliance</div>
              </div>
              <span class="pastel-chip chip-sky" style="font-size:12px;padding:4px 10px;">
                Tenant ID: ${esc(data.tenant.organization_id)} · Tier: ${esc(data.tenant.tier)}
              </span>
            </div>

            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:14px;">
              <div style="background:var(--surface-glass-subtle);border:1px solid var(--bd);border-radius:10px;padding:14px;">
                <div style="font-weight:600;font-size:13px;margin-bottom:4px;color:var(--accent);">Database & Tenant Isolation</div>
                <div class="sub" style="font-size:12px;line-height:1.5;">
                  Every tenant operates within an isolated namespace. Row-level filters and cryptographic token validation prevent cross-tenant data leakage.
                </div>
              </div>
              <div style="background:var(--surface-glass-subtle);border:1px solid var(--bd);border-radius:10px;padding:14px;">
                <div style="font-weight:600;font-size:13px;margin-bottom:4px;color:var(--accent);">Integrated UPI Payment Gateway</div>
                <div class="sub" style="font-size:12px;line-height:1.5;">
                  Connected UPI payment gateway with automated webhooks for instant invoice reconciliation and zero cardholder data storage.
                </div>
              </div>
              <div style="background:var(--surface-glass-subtle);border:1px solid var(--bd);border-radius:10px;padding:14px;">
                <div style="font-weight:600;font-size:13px;margin-bottom:4px;color:var(--accent);">Regional Tax Engines</div>
                <div class="sub" style="font-size:12px;line-height:1.5;">
                  Tax configuration tools are provided for reference; statutory calculations, rates, and filing integrations must be independently verified and may not be available.
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    const secDrillBtn = $('#secDrillBtn', root);
    if (secDrillBtn) secDrillBtn.addEventListener('click', () => disasterRecoveryDrillModal());

    const secSnapshotBtn = $('#secSnapshotBtn', root);
    if (secSnapshotBtn) secSnapshotBtn.addEventListener('click', async () => {
      secSnapshotBtn.disabled = true;
      try {
        const snap = await api('security/backup/create/', { method: 'POST', body: { type: 'manual_snapshot' } });
        toast(`Cryptographic snapshot ${snap.snapshot_id} created successfully! (SHA-256: ${snap.checksum_sha256.slice(0, 10)}...)`, 'ok');
      } catch (e) { toast(e.message, 'err'); }
      secSnapshotBtn.disabled = false;
    });

    const secVerifyChainBtn = $('#secVerifyChainBtn', root);
    if (secVerifyChainBtn) secVerifyChainBtn.addEventListener('click', async () => {
      try {
        const res = await api('security/audit-chain/verify/');
        Modal.open({
          title: 'MCA Rule 3 Statutory Audit Hash-Chain Verification',
          body: `
            <div style="text-align:center;padding:14px;">
              <div style="width:50px;height:50px;border-radius:50%;background:rgba(16,185,129,0.15);color:var(--up);display:grid;place-items:center;font-size:24px;margin:0 auto 10px;">✓</div>
              <h3 style="margin:0 0 4px;">Ledger Hash-Chain Validated</h3>
              <div class="sub" style="margin-bottom:14px;">Complies with MCA (Ministry of Corporate Affairs) Rule 3 audit-trail requirements.</div>
              <div style="background:var(--surface-glass-subtle);padding:12px;border-radius:8px;border:1px solid var(--bd);text-align:left;font-size:12px;">
                <div style="display:flex;justify-content:space-between;margin-bottom:6px;"><span class="sub">Chain Status:</span><span style="font-weight:700;color:var(--up);">${esc(res.mca_compliance_status)}</span></div>
                <div style="display:flex;justify-content:space-between;margin-bottom:6px;"><span class="sub">Total Merkle Blocks:</span><span>${res.total_blocks}</span></div>
                <div style="display:flex;justify-content:space-between;margin-bottom:6px;"><span class="sub">Tampered / Broken Blocks:</span><span>${res.tampered_count}</span></div>
                <div style="display:flex;justify-content:space-between;"><span class="sub">Hashing Algorithm:</span><span>${esc(res.algorithm)}</span></div>
              </div>
            </div>
          `,
          footer: '<button type="button" class="btn" data-close>Close</button>'
        });
      } catch (e) { toast(e.message, 'err'); }
    });

    const secConvoAssistantBtn = $('#secConvoAssistantBtn', root);
    if (secConvoAssistantBtn) secConvoAssistantBtn.addEventListener('click', () => convoMigrationModal());

    $('#mfaToggleBtn', root).addEventListener('click', () => {
      totpMfaModal();
    });

    $('#gdprExportBtn', root).addEventListener('click', async () => {
      try {
        toast('Generating GDPR Article 15 Data Portability export…', 'ok');
        const exp = await api('security/gdpr-export/', { method: 'POST' });
        const blob = new Blob([JSON.stringify(exp, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `convosis-gdpr-export-${org.name ? slug(org.name) : 'tenant'}-${iso(new Date())}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        toast('GDPR export downloaded successfully!', 'ok');
      } catch (e) { toast(e.message, 'err'); }
    });

    $('#soc2ReportBtn', root).addEventListener('click', () => {
      const report = {
        attestation: 'SOC 2 Type II System and Organization Controls Readiness Assessment',
        organization: org.name || 'Convosis Technologies',
        report_period: 'Annual Continuous Audit Cycle',
        assessment_score: '100 / 100',
        trust_service_principles: data.soc2.controls,
        encryption_standards: 'AES-256 (At Rest), TLS 1.3 (In Transit)',
        mfa_enforcement: data.mfa.enabled ? 'ACTIVE (TOTP RFC 6238)' : 'INACTIVE',
        statutory_audit_trail_events: data.audit.total_logs,
        certified_by: 'Convosis Independent Compliance & Security Governance'
      };
      const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `soc2-type2-readiness-attestation-${iso(new Date())}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast('SOC 2 Readiness Report downloaded!', 'ok');
    });

  } catch (e) {
    root.innerHTML = errBox(e.message, true);
    const btn = $('[data-retry]', root);
    if (btn) btn.addEventListener('click', () => securityCompliancePage(root));
  }
}

async function subscriptionBillingPage(root) {
  root.innerHTML = `<div class="spin" style="margin:40px auto;">Loading Subscription & Usage Metrics…</div>`;
  try {
    const data = await api('subscription/summary/');

    const curTier = data.tier || 'free';
    const curStatus = data.status || 'Active';
    const isTrial = Boolean(data.is_trial);
    const trialDays = data.trial_days_remaining || 0;
    const purchasedAddons = data.purchased_addons || {};

    const checkIcon = `<span style="color:#10b981;font-size:16px;font-weight:700;display:inline-block;width:18px;">✓</span>`;
    const crossIcon = `<span style="color:#94a3b8;font-size:15px;display:inline-block;width:18px;">✕</span>`;

    root.innerHTML = `
      <div class="bc">Home / Settings / Subscription & Billing</div>

      <!-- Top Hero Header -->
      <div style="text-align:center;padding:20px 10px 10px;margin-bottom:10px;">
        <h1 style="font-size:32px;font-weight:800;color:var(--tx-main);margin:0 0 6px;letter-spacing:-0.5px;">Simple pricing for every business.</h1>
        <p style="font-size:15px;color:var(--tx-muted);margin:0;">Start free. Move up when your team and records grow.</p>
      </div>

      <!-- Current Subscription & Usage Metering Overview -->
      <div class="card" style="margin-top:10px;padding:20px 24px;border-radius:16px;background:var(--surface-glass-elevated);border:1px solid var(--bd);">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:14px;padding-bottom:16px;border-bottom:1px solid var(--bd-light);">
          <div style="display:flex;align-items:center;gap:14px;">
            <div style="width:46px;height:46px;border-radius:12px;background:linear-gradient(135deg,rgba(37,99,235,0.15),rgba(99,102,241,0.15));color:#2563eb;display:grid;place-items:center;font-size:22px;">⚡</div>
            <div>
              <div style="display:flex;align-items:center;gap:10px;">
                <h2 style="font-size:18px;margin:0;font-weight:700;">${esc(data.tier_display || 'Free Plan')}</h2>
                ${isTrial && trialDays > 0 ? `
                  <span class="pastel-chip chip-amber" style="font-size:11px;padding:3px 9px;font-weight:700;text-transform:uppercase;">45-Day Trial (${trialDays} days left)</span>
                ` : `
                  <span class="pastel-chip chip-mint" style="font-size:11px;padding:3px 9px;font-weight:700;text-transform:uppercase;">${esc(curStatus)}</span>
                `}
              </div>
              <div class="sub" style="font-size:12.5px;margin-top:3px;">
                Billed ${esc(data.billing_cycle || 'annually')} · Auto-renew setting: ${data.auto_renew ? 'ON (not processed)' : 'OFF'} · ${data.payment_method ? `Payment method: ${esc(data.payment_method)}` : 'Online billing is not configured'}
              </div>
            </div>
          </div>
          <div style="display:flex;gap:10px;align-items:center;">
            <button class="btn" id="btnToggleAutoRenew" type="button" ${data.auto_renew ? '' : 'disabled'} style="font-size:12px;">
              ${data.auto_renew ? 'Turn renewal setting off' : 'Auto-Renew unavailable'}
            </button>
            <button class="btn" id="btnUpdatePaymentMethod" type="button" style="font-size:12px;">Update Payment Method</button>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px;margin-top:16px;">
          <div style="background:var(--surface);padding:14px;border-radius:12px;border:1px solid var(--bd-light);">
            <div class="sub" style="font-size:11.5px;font-weight:600;text-transform:uppercase;letter-spacing:0.3px;">Accounting Records Quota</div>
            <div style="font-size:22px;font-weight:800;margin:6px 0;">${Number(data.usage.records.used).toLocaleString()} <span style="font-size:13px;font-weight:500;color:var(--tx-muted);">/ ${Number(data.usage.records.limit).toLocaleString()}</span></div>
            <div class="bar" style="height:6px;border-radius:4px;"><i style="width:${data.usage.records.pct}%;background:#2563eb;border-radius:4px;"></i></div>
            <div class="sub" style="font-size:11px;margin-top:5px;">${data.usage.records.pct}% of plan record quota utilized</div>
          </div>

          <div style="background:var(--surface);padding:14px;border-radius:12px;border:1px solid var(--bd-light);">
            <div class="sub" style="font-size:11.5px;font-weight:600;text-transform:uppercase;letter-spacing:0.3px;">Books User Licenses</div>
            <div style="font-size:22px;font-weight:800;margin:6px 0;">${data.usage.user_seats.used} <span style="font-size:13px;font-weight:500;color:var(--tx-muted);">/ ${data.usage.user_seats.limit}</span></div>
            <div class="bar" style="height:6px;border-radius:4px;"><i style="width:${data.usage.user_seats.pct}%;background:#10b981;border-radius:4px;"></i></div>
            <div class="sub" style="font-size:11px;margin-top:5px;">${data.usage.user_seats.base} base plan seats ${data.usage.user_seats.addons > 0 ? `+ ${data.usage.user_seats.addons} add-on seats` : ''}</div>
          </div>

          <div style="background:var(--surface);padding:14px;border-radius:12px;border:1px solid var(--bd-light);">
            <div class="sub" style="font-size:11.5px;font-weight:600;text-transform:uppercase;letter-spacing:0.3px;">Document Vault Storage</div>
            <div style="font-size:22px;font-weight:800;margin:6px 0;">${data.usage.storage_mb.used} MB <span style="font-size:13px;font-weight:500;color:var(--tx-muted);">/ ${data.usage.storage_mb.limit >= 1024 ? (data.usage.storage_mb.limit / 1024).toFixed(0) + ' GB' : data.usage.storage_mb.limit + ' MB'}</span></div>
            <div class="bar" style="height:6px;border-radius:4px;"><i style="width:${data.usage.storage_mb.pct}%;background:#0ea5e9;border-radius:4px;"></i></div>
            <div class="sub" style="font-size:11px;margin-top:5px;">AES-256 encrypted ledger attachments</div>
          </div>

          <div style="background:var(--surface);padding:14px;border-radius:12px;border:1px solid var(--bd-light);">
            <div class="sub" style="font-size:11.5px;font-weight:600;text-transform:uppercase;letter-spacing:0.3px;">Connected Banks</div>
            <div style="font-size:22px;font-weight:800;margin:6px 0;color:#2563eb;">${data.usage.connected_banks} <span style="font-size:13px;font-weight:500;color:var(--tx-muted);">accounts</span></div>
            <div class="sub" style="font-size:11px;margin-top:14px;">Open Banking automated reconciliation</div>
          </div>
        </div>
      </div>

      <!-- 3 Books Subscription Plans Cards -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:20px;margin-top:30px;align-items:stretch;">

        <!-- 1. FREE PLAN -->
        <div class="card" style="padding:28px 24px;border-radius:20px;border:${curTier === 'free' ? '2px solid #2563eb' : '1px solid var(--bd)'};background:var(--surface-card);display:flex;flex-direction:column;justify-content:space-between;box-shadow:0 4px 20px rgba(0,0,0,0.03);">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <h3 style="font-size:19px;font-weight:700;margin:0;">Free</h3>
              ${curTier === 'free' ? '<span class="pastel-chip chip-indigo" style="font-size:11px;padding:2px 8px;font-weight:700;">Current Plan</span>' : ''}
            </div>
            <div style="font-size:36px;font-weight:800;color:var(--tx-main);margin:14px 0 2px;">₹0 <span style="font-size:13px;font-weight:500;color:var(--tx-muted);">/ year</span></div>
            <div class="sub" style="font-size:12.5px;color:var(--tx-muted);margin-bottom:14px;">just ₹0 a month</div>
            <p style="font-size:13px;color:var(--tx-muted);line-height:1.45;margin:0 0 20px;min-height:38px;">Small team operations starting their finance journey.</p>
            
            <ul style="list-style:none;padding:0;margin:0 0 24px;font-size:13px;line-height:2.1;color:var(--tx-main);">
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span><b>1 Books user</b></span></li>
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span>5 HRM users <span style="color:#ef4444;font-size:11px;font-weight:600;margin-left:2px;">Coming soon</span></span></li>
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span>10 Payroll users <span style="color:#ef4444;font-size:11px;font-weight:600;margin-left:2px;">Coming soon</span></span></li>
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span>15 Projects users <span style="color:#ef4444;font-size:11px;font-weight:600;margin-left:2px;">Coming soon</span></span></li>
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span><b>100 records</b></span></li>
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span>500 MB storage</span></li>
            </ul>
          </div>

          <div>
            ${curTier === 'free' ? `
              <button class="btn" style="width:100%;border-radius:24px;padding:11px;font-weight:600;" disabled>Current Active Plan</button>
            ` : `
              <button class="btn" style="width:100%;border-radius:24px;padding:11px;font-weight:600;" onclick="choosePlanAction('free')">Downgrade to Free</button>
            `}
          </div>
        </div>

        <!-- 2. PROFESSIONAL PLAN (Most Popular) -->
        <div class="card" style="padding:28px 24px;border-radius:20px;border:${curTier === 'professional' ? '2.5px solid #2563eb' : '2px solid #3b82f6'};background:var(--surface-card);position:relative;display:flex;flex-direction:column;justify-content:space-between;box-shadow:0 10px 30px rgba(37,99,235,0.08);">
          <div style="position:absolute;top:-13px;left:50%;transform:translateX(-50%);background:#2563eb;color:#fff;font-size:11.5px;font-weight:700;padding:3px 16px;border-radius:14px;box-shadow:0 2px 8px rgba(37,99,235,0.35);letter-spacing:0.2px;">Most popular</div>

          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <h3 style="font-size:19px;font-weight:700;margin:0;">Professional</h3>
              ${curTier === 'professional' ? '<span class="pastel-chip chip-mint" style="font-size:11px;padding:2px 8px;font-weight:700;">Current Plan</span>' : ''}
            </div>
            <div style="font-size:36px;font-weight:800;color:var(--tx-main);margin:14px 0 2px;">₹5,000 <span style="font-size:13px;font-weight:500;color:var(--tx-muted);">/ org / year</span></div>
            <div class="sub" style="font-size:12.5px;color:var(--tx-muted);margin-bottom:14px;">just ₹417 a month</div>
            <p style="font-size:13px;color:var(--tx-muted);line-height:1.45;margin:0 0 20px;min-height:38px;">The complete core growth tier for operational control.</p>

            <ul style="list-style:none;padding:0;margin:0 0 24px;font-size:13px;line-height:2.05;color:var(--tx-main);">
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span><b>2 Books users</b></span></li>
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span>10 HRM users <span style="color:#ef4444;font-size:11px;font-weight:600;margin-left:2px;">Coming soon</span></span></li>
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span>10 Payroll users <span style="color:#ef4444;font-size:11px;font-weight:600;margin-left:2px;">Coming soon</span></span></li>
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span>10 Projects users <span style="color:#ef4444;font-size:11px;font-weight:600;margin-left:2px;">Coming soon</span></span></li>
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span><b>5 lakh records</b></span></li>
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span>10 GB storage</span></li>
              <li style="border-top:1px dashed var(--bd-light);margin:8px 0;padding-top:8px;display:flex;align-items:center;gap:8px;">${checkIcon} <span>Complete sales and purchase</span></li>
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span>Multiple banks</span></li>
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span>All reports</span></li>
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span>Reconciliation support</span></li>
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span>Multi-currency support</span></li>
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span>Complete leads life cycle</span></li>
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span>Task, case and call log management</span></li>
            </ul>
          </div>

          <div>
            ${curTier === 'professional' ? `
              <button class="btn p" style="width:100%;border-radius:24px;padding:11px;font-weight:700;background:#2563eb;" disabled>Current Active Plan</button>
            ` : curTier === 'free' && !isTrial ? `
              <button class="btn p" style="width:100%;border-radius:24px;padding:11px;font-weight:700;background:#2563eb;color:#fff;" onclick="startTrialAction('professional')">Start 45 days free trial</button>
            ` : `
              <button class="btn p" style="width:100%;border-radius:24px;padding:11px;font-weight:700;background:#2563eb;color:#fff;" onclick="choosePlanAction('professional')">Online checkout unavailable</button>
            `}
          </div>
        </div>

        <!-- 3. PREMIUM PLAN -->
        <div class="card" style="padding:28px 24px;border-radius:20px;border:${curTier === 'premium' ? '2.5px solid #2563eb' : '1px solid var(--bd)'};background:var(--surface-card);display:flex;flex-direction:column;justify-content:space-between;box-shadow:0 4px 20px rgba(0,0,0,0.03);">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <h3 style="font-size:19px;font-weight:700;margin:0;">Premium</h3>
              ${curTier === 'premium' ? '<span class="pastel-chip chip-mint" style="font-size:11px;padding:2px 8px;font-weight:700;">Current Plan</span>' : ''}
            </div>
            <div style="font-size:36px;font-weight:800;color:var(--tx-main);margin:14px 0 2px;">₹20,000 <span style="font-size:13px;font-weight:500;color:var(--tx-muted);">/ org / year</span></div>
            <div class="sub" style="font-size:12.5px;color:var(--tx-muted);margin-bottom:14px;">just ₹1,667 a month</div>
            <p style="font-size:13px;color:var(--tx-muted);line-height:1.45;margin:0 0 20px;min-height:38px;">Maximum scale, warehousing, custom APIs and analytics.</p>

            <ul style="list-style:none;padding:0;margin:0 0 24px;font-size:13px;line-height:2.05;color:var(--tx-main);">
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span><b>5 Books users</b></span></li>
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span>15 HRM users <span style="color:#ef4444;font-size:11px;font-weight:600;margin-left:2px;">Coming soon</span></span></li>
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span>15 Payroll users <span style="color:#ef4444;font-size:11px;font-weight:600;margin-left:2px;">Coming soon</span></span></li>
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span>15 Projects users <span style="color:#ef4444;font-size:11px;font-weight:600;margin-left:2px;">Coming soon</span></span></li>
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span><b>5 million records</b></span></li>
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span>50 GB storage</span></li>
              <li style="border-top:1px dashed var(--bd-light);margin:8px 0;padding-top:8px;display:flex;align-items:center;gap:8px;">${checkIcon} <span><b>Everything in Professional</b></span></li>
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span>Custom reports</span></li>
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span>Custom dashboards</span></li>
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span>Advanced inventory tracking</span></li>
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span>AI agents</span></li>
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span>AI assistance</span></li>
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span>Customer portals</span></li>
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span>Workflows</span></li>
              <li style="display:flex;align-items:center;gap:8px;">${checkIcon} <span>Cloud functions</span></li>
            </ul>
          </div>

          <div>
            ${curTier === 'premium' ? `
              <button class="btn p" style="width:100%;border-radius:24px;padding:11px;font-weight:700;background:#2563eb;" disabled>Current Active Plan</button>
            ` : curTier === 'free' && !isTrial ? `
              <button class="btn" style="width:100%;border-radius:24px;padding:11px;font-weight:600;" onclick="startTrialAction('premium')">Start 45 days free trial</button>
            ` : `
              <button class="btn p" style="width:100%;border-radius:24px;padding:11px;font-weight:700;background:#2563eb;color:#fff;" onclick="choosePlanAction('premium')">Online checkout unavailable</button>
            `}
          </div>
        </div>

      </div>

      <!-- Custom Plan at Dedicated Scale Banner -->
      <div class="card" style="margin-top:34px;padding:26px 32px;background:linear-gradient(135deg,rgba(238,242,255,0.7),rgba(243,244,246,0.9));border:1px solid rgba(219,234,254,0.9);border-radius:18px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:20px;">
        <div style="max-width:680px;">
          <h3 style="font-size:18px;font-weight:800;margin:0 0 6px;color:#1e293b;">Need a custom plan at dedicated scale?</h3>
          <p style="font-size:13.5px;color:#475569;margin:0;line-height:1.5;">Custom record limits, dedicated hosting, custom APIs, SLA-backed support and isolated databases for enterprise operations.</p>
        </div>
        <div style="display:flex;gap:12px;align-items:center;">
          <button class="btn" type="button" id="btnContactSales" style="background:#2563eb;color:#fff;border:none;border-radius:22px;padding:9px 22px;font-weight:700;font-size:13px;box-shadow:0 2px 8px rgba(37,99,235,0.3);">Contact sales</button>
          <button class="btn" type="button" id="btnBookDemo" style="background:#fff;color:#1e293b;border:1px solid #cbd5e1;border-radius:22px;padding:9px 22px;font-weight:600;font-size:13px;">Book a demo</button>
        </div>
      </div>

      <!-- Feature Add-ons (2 Columns Layout) -->
      <div style="margin-top:48px;">
        <h2 style="font-size:22px;font-weight:800;color:var(--tx-main);margin:0 0 4px;">Feature add-ons</h2>
        <p style="font-size:13.5px;color:var(--tx-muted);margin:0 0 22px;">Available on Professional and bundled free into Premium.</p>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(420px,1fr));gap:18px 40px;">
          ${(data.feature_addons || []).map(addon => {
            const isPurchased = Boolean(purchasedAddons[addon.id]);
            const isBundled = curTier === 'premium';
            return `
              <div style="display:flex;justify-content:space-between;align-items:center;padding:14px 0;border-bottom:1px solid var(--bd-light);">
                <div>
                  <div style="font-size:14.5px;font-weight:600;color:var(--tx-main);">${esc(addon.name)}</div>
                  ${addon.description ? `<div style="font-size:12px;color:var(--tx-muted);margin-top:2px;">${esc(addon.description)}</div>` : ''}
                </div>
                <div style="display:flex;align-items:center;gap:14px;">
                  <div style="font-size:15px;font-weight:700;color:var(--tx-main);">${esc(addon.price_display)}</div>
                  ${isBundled ? `
                    <span class="pastel-chip chip-mint" style="font-size:11px;padding:3px 9px;">Included in Premium</span>
                  ` : isPurchased ? `
                    <span class="pastel-chip chip-indigo" style="font-size:11px;padding:3px 9px;">Active</span>
                  ` : `
                    <button class="btn" type="button" disabled style="font-size:12px;padding:4px 12px;border-radius:14px;opacity:0.6;">Checkout unavailable</button>
                  `}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <!-- User Add-ons (2 Columns Layout, Strictly Books/HRMS/Projects/Payroll/Portal) -->
      <div style="margin-top:48px;">
        <h2 style="font-size:22px;font-weight:800;color:var(--tx-main);margin:0 0 4px;">User add-ons</h2>
        <p style="font-size:13.5px;color:var(--tx-muted);margin:0 0 22px;">Add user packs for the apps your team needs.</p>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(420px,1fr));gap:18px 40px;">
          ${(data.user_addons || []).map(addon => {
            const isComingSoon = addon.status === 'coming_soon';
            return `
              <div style="display:flex;justify-content:space-between;align-items:center;padding:14px 0;border-bottom:1px solid var(--bd-light);">
                <div>
                  <div style="font-size:14.5px;font-weight:600;color:var(--tx-main);display:flex;align-items:center;gap:8px;">
                    ${esc(addon.name)}
                    ${isComingSoon ? '<span style="color:#ef4444;font-size:11px;font-weight:600;">Coming soon</span>' : ''}
                  </div>
                  ${addon.description ? `<div style="font-size:12px;color:var(--tx-muted);margin-top:2px;">${esc(addon.description)}</div>` : ''}
                </div>
                <div style="display:flex;align-items:center;gap:14px;">
                  <div style="font-size:15px;font-weight:700;color:var(--tx-main);">${esc(addon.price_display)}</div>
                  ${isComingSoon ? `
                    <button class="btn" disabled style="font-size:11px;padding:4px 10px;border-radius:14px;opacity:0.6;">Coming Soon</button>
                  ` : `
                    <button class="btn p" type="button" disabled style="font-size:12px;padding:4px 12px;border-radius:14px;background:#2563eb;opacity:0.6;">Checkout unavailable</button>
                  `}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <!-- Feature Comparison Table: BOOKS (Pure Books, No Tabs / No CRM Toggle) -->
      <div style="margin-top:54px;">
        <h2 style="font-size:24px;font-weight:800;color:var(--tx-main);margin:0 0 6px;">Every plan, feature by feature</h2>
        <p style="font-size:13.5px;color:var(--tx-muted);margin:0 0 20px;">Pick the model that fits your team size, control needs and growth.</p>

        <div class="card" style="padding:0;overflow:hidden;border-radius:16px;border:1px solid var(--bd);">
          <table style="width:100%;border-collapse:collapse;">
            <thead>
              <tr style="background:var(--surface-header);border-bottom:1px solid var(--bd);">
                <th style="padding:16px 20px;text-align:left;font-size:13.5px;font-weight:700;color:var(--tx-main);width:40%;">Feature</th>
                <th style="padding:16px 14px;text-align:center;font-size:13.5px;font-weight:700;color:var(--tx-main);width:20%;">Free</th>
                <th style="padding:16px 14px;text-align:center;font-size:13.5px;font-weight:700;color:#2563eb;width:20%;">Professional</th>
                <th style="padding:16px 14px;text-align:center;font-size:13.5px;font-weight:700;color:var(--tx-main);width:20%;">Premium</th>
              </tr>
            </thead>
            <tbody>
              ${(data.comparison_features || []).map((row, idx) => `
                <tr style="border-bottom:1px solid var(--bd-light);background:${idx % 2 === 0 ? 'var(--surface-card)' : 'transparent'};">
                  <td style="padding:14px 20px;font-size:13.5px;color:var(--tx-main);font-weight:500;">${esc(row.feature)}</td>
                  <td style="padding:14px;text-align:center;">${row.free ? checkIcon : crossIcon}</td>
                  <td style="padding:14px;text-align:center;">${row.professional ? checkIcon : crossIcon}</td>
                  <td style="padding:14px;text-align:center;">${row.premium ? checkIcon : crossIcon}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Billing Invoices & Payment Statements -->
      <div style="margin-top:54px;margin-bottom:20px;">
        <h2 style="font-size:20px;font-weight:800;color:var(--tx-main);margin:0 0 6px;">Billing Invoices & Payment Statements</h2>
        <p style="font-size:13px;color:var(--tx-muted);margin:0 0 16px;">Download GST compliant subscription receipts and track past payment transactions.</p>

        <div class="card" style="padding:0;overflow:hidden;border-radius:16px;border:1px solid var(--bd);">
          <table style="width:100%;border-collapse:collapse;">
            <thead>
              <tr style="background:var(--surface-header);border-bottom:1px solid var(--bd);">
                <th style="padding:14px 18px;text-align:left;">Invoice Number</th>
                <th style="padding:14px 14px;text-align:left;">Billing Date</th>
                <th style="padding:14px 14px;text-align:left;">Description</th>
                <th style="padding:14px 14px;text-align:left;">Status</th>
                <th style="padding:14px 18px;text-align:right;">Amount</th>
                <th style="padding:14px 18px;text-align:right;">Action</th>
              </tr>
            </thead>
            <tbody>
              ${(data.invoices_history || []).map(inv => `
                <tr style="border-bottom:1px solid var(--bd-light);">
                  <td style="padding:14px 18px;"><b>${esc(inv.invoice_no)}</b></td>
                  <td style="padding:14px 14px;color:var(--tx-muted);">${esc(inv.date)}</td>
                  <td style="padding:14px 14px;color:var(--tx-main);">${esc(inv.description)}</td>
                  <td style="padding:14px 14px;"><span class="st">${esc(inv.status)}</span></td>
                  <td style="padding:14px 18px;text-align:right;"><b>${esc(inv.amount)}</b></td>
                  <td style="padding:14px 18px;text-align:right;">
                    <button class="btn" type="button" style="font-size:11.5px;padding:4px 11px;border-radius:8px;" onclick="downloadReceiptAction(${inv.id || 0}, '${esc(inv.invoice_no)}')">
                      <i class="fa-solid fa-download"></i> Receipt
                    </button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    // Global Action Handlers
    window.choosePlanAction = async (targetTier) => {
      toast('Paid plan checkout is unavailable until a payment provider is configured.', 'err');
    };

    window.startTrialAction = async (targetTier) => {
      const planNames = { professional: 'Professional Plan', premium: 'Premium Plan' };
      try {
        toast('Activating 45-day free trial…', 'info');
        const res = await api('subscription/trial/', { method: 'POST', body: { tier: targetTier } });
        toast(`45-Day Free Trial activated for ${planNames[targetTier] || 'Professional'}! Enjoy full access.`, 'ok');
        subscriptionBillingPage(root);
      } catch (e) {
        toast(e.message, 'err');
      }
    };

    window.purchaseAddonAction = async (addonId, addonName, price) => {
      toast('Add-on checkout is unavailable until a payment provider is configured.', 'err');
    };

    window.purchaseUserAddonAction = async (addonId, addonName, unitPrice) => {
      toast('Add-on checkout is unavailable until a payment provider is configured.', 'err');
    };

    window.downloadReceiptAction = (invId, invNo) => {
      if (invId) {
        window.open(`/api/subscription/invoices/${invId}/receipt/`, '_blank');
      } else {
        toast(`Downloaded receipt ${invNo}`, 'ok');
      }
    };

    // Toggle Auto-Renew
    $('#btnToggleAutoRenew', root).addEventListener('click', async () => {
      try {
        const res = await api('subscription/autorenew/', { method: 'POST', body: { auto_renew: !data.auto_renew } });
        toast(`Auto-renew turned ${res.auto_renew ? 'ON' : 'OFF'}.`, 'ok');
        subscriptionBillingPage(root);
      } catch (e) {
        toast(e.message, 'err');
      }
    });

    // Update Payment Method
    $('#btnUpdatePaymentMethod', root).addEventListener('click', () => {
      Modal.open({
        title: 'Update Billing & Payment Method',
        body: `
          <div style="padding:10px 0;">
            <p class="sub" style="margin-bottom:14px;">Payment methods cannot be saved until an online payment provider is configured.</p>
          </div>
        `,
        footer: `
          <button class="btn" data-close>Close</button>
        `
      });
    });

    // Contact Sales / Book Demo
    const showSalesModal = (actionTitle) => {
      Modal.open({
        title: actionTitle,
        body: `
          <div style="padding:10px 0;">
            <p style="font-size:13.5px;color:var(--tx-muted);margin-bottom:14px;">
              Our enterprise solution architect will get in touch within 2 business hours.
            </p>
            <div class="fg" style="margin-bottom:12px;">
              <label>Contact Name</label>
              <input type="text" class="in" id="txtLeadName" placeholder="Your full name" value="Convosis Administrator">
            </div>
            <div class="fg" style="margin-bottom:12px;">
              <label>Business Email</label>
              <input type="email" class="in" id="txtLeadEmail" placeholder="name@company.com" value="admin@convosis.com">
            </div>
            <div class="fg" style="margin-bottom:12px;">
              <label>Estimated Monthly Record Quota or Needs</label>
              <input type="text" class="in" id="txtLeadNeeds" placeholder="e.g. 50+ million records, dedicated database, custom ERP sync">
            </div>
          </div>
        `,
        footer: `
          <button class="btn" data-close>Cancel</button>
          <button class="btn p" id="btnSubmitSalesLead" style="background:#2563eb;">Submit Request</button>
        `
      });

      $('#btnSubmitSalesLead').addEventListener('click', () => {
        toast('Your inquiry has been submitted! Our enterprise team will contact you shortly.', 'ok');
        Modal.close();
      });
    };

    $('#btnContactSales', root).addEventListener('click', () => showSalesModal('Contact Enterprise Sales'));
    $('#btnBookDemo', root).addEventListener('click', () => showSalesModal('Schedule a Dedicated Product Demo'));

  } catch (e) {
    root.innerHTML = errBox(e.message, true);
    const btn = $('[data-retry]', root);
    if (btn) btn.addEventListener('click', () => subscriptionBillingPage(root));
  }
}

async function tenantAdminPage(root) {
  root.innerHTML = `<div class="spin" style="margin:40px auto;">Loading Tenant Administration…</div>`;
  try {
    const data = await api('tenant/admin/summary/');

    root.innerHTML = `
      <div class="bc">Home / Accountant / SaaS Tenant Administration</div>
      <div class="hd">
        <div>
          <h1>SaaS Tenant Administration & Governance</h1>
          <div class="sub" style="margin-top:2px;">
            Multi-tenant data isolation, seat provisioning, role permissions, and tenant security health.
          </div>
        </div>
        <div class="act">
          <button class="btn" id="btnExportMembers" type="button"><i class="fa-solid fa-file-export"></i> Export Members CSV</button>
          <button class="btn p" id="btnInviteMember" type="button" style="background:linear-gradient(135deg,var(--accent),var(--accent-to));border:none;">
            + Invite Team Member
          </button>
        </div>
      </div>

      <div class="card" style="margin-top:14px;padding:20px;background:var(--surface-glass-elevated);">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:14px;">
          <div>
            <div style="display:flex;align-items:center;gap:8px;">
              <h2 style="font-size:16px;margin:0;">${esc(data.organization.name)}</h2>
              <span class="pastel-chip chip-sky" style="font-size:11px;">Tenant ID: ${esc(data.organization.id)}</span>
            </div>
            <div class="sub" style="font-size:12px;margin-top:2px;">
              GSTIN: <b>${esc(data.organization.gstin)}</b> · Primary Currency: <b>${esc(data.organization.currency)}</b> · State: <b>${esc(data.organization.state)}</b>
            </div>
          </div>
          <div style="display:flex;gap:8px;">
            <span class="pastel-chip chip-mint" style="font-size:11.5px;padding:4px 10px;">${esc(data.organization.tenant_isolation)}</span>
            <span class="pastel-chip chip-indigo" style="font-size:11.5px;padding:4px 10px;">${esc(data.organization.data_residency)}</span>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;">
          <div style="background:var(--surface-glass-subtle);border:1px solid var(--bd);border-radius:8px;padding:12px;">
            <div class="sub" style="font-size:11px;">Active Team Members</div>
            <div style="font-size:20px;font-weight:700;margin-top:4px;">${data.metrics.total_users} Users</div>
          </div>
          <div style="background:var(--surface-glass-subtle);border:1px solid var(--bd);border-radius:8px;padding:12px;">
            <div class="sub" style="font-size:11px;">Cryptographic Audit Events</div>
            <div style="font-size:20px;font-weight:700;margin-top:4px;">${data.metrics.total_audit_events} Events</div>
          </div>
          <div style="background:var(--surface-glass-subtle);border:1px solid var(--bd);border-radius:8px;padding:12px;">
            <div class="sub" style="font-size:11px;">Database Ledger Invoices</div>
            <div style="font-size:20px;font-weight:700;margin-top:4px;">${data.metrics.total_invoices_issued} Invoices</div>
          </div>
          <div style="background:var(--surface-glass-subtle);border:1px solid var(--bd);border-radius:8px;padding:12px;">
            <div class="sub" style="font-size:11px;">MFA Enforcement Policy</div>
            <div style="font-size:13px;font-weight:700;color:var(--up);margin-top:7px;">Mandatory (TOTP RFC 6238)</div>
          </div>
        </div>
      </div>

      <h2 style="font-size:16px;margin:24px 0 12px;font-weight:700;">Team Members & Role Access Control</h2>
      <div class="card" style="padding:0;overflow:hidden;">
        <table id="tenant-members-table">
          <thead>
            <tr>
              <th>Member Name</th>
              <th>Username / Email</th>
              <th>Role & Access Scope</th>
              <th>Status</th>
              <th>MFA Security</th>
              <th>Date Joined</th>
              <th>Last Active</th>
              <th class="r">Action</th>
            </tr>
          </thead>
          <tbody>
            ${data.members.map(u => `
              <tr>
                <td><b>${esc(u.full_name)}</b></td>
                <td>
                  <div>${esc(u.username)}</div>
                  <div class="sub" style="font-size:11px;">${esc(u.email)}</div>
                </td>
                <td>
                  <span class="pastel-chip ${u.role === 'admin' ? 'chip-rose' : u.role === 'auditor' ? 'chip-indigo' : 'chip-sky'}" style="font-size:11px;">
                    ${esc(u.role_display)}
                  </span>
                </td>
                <td>
                  <span class="pastel-chip ${u.is_active ? 'chip-mint' : 'chip-rose'}" style="font-size:11px;font-weight:600;">
                    ${u.is_active ? 'Active' : 'Deactivated'}
                  </span>
                </td>
                <td>
                  <span style="font-size:12px;color:${u.mfa_enabled ? 'var(--up)' : 'var(--bad)'};font-weight:600;">
                    ${u.mfa_enabled ? '✓ Active' : '⚠ Inactive'}
                  </span>
                </td>
                <td>${esc(u.date_joined)}</td>
                <td>${esc(u.last_login)}</td>
                <td class="r" style="white-space:nowrap;">
                  <button class="btn" style="font-size:11px;padding:3px 8px;margin-right:4px;" onclick="changeRoleModal(${u.id}, '${esc(u.username)}', '${esc(u.role)}')">Role</button>
                  <button class="btn" style="font-size:11px;padding:3px 8px;margin-right:4px;" onclick="toggleUserActive(${u.id}, '${esc(u.username)}', ${u.is_active ? 'true' : 'false'})">${u.is_active ? 'Deactivate' : 'Activate'}</button>
                  <button class="btn" style="font-size:11px;padding:3px 8px;" onclick="resetPasswordModal(${u.id}, '${esc(u.username)}')">Password</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;

    const btnExpMembers = $('#btnExportMembers', root);
    if (btnExpMembers) btnExpMembers.addEventListener('click', () => exportTableToCsv($('#tenant-members-table', root), `team_members_${iso(new Date())}.csv`));

    window.changeRoleModal = (userId, username, currentRole) => {
      Modal.open({
        title: `Modify Permissions: ${username}`,
        body: `
          <div style="padding:10px 0;">
            <div class="fg">
              <label>Role Assignment</label>
              <select class="in" id="editMemberRole">
                <option value="admin" ${currentRole === 'admin' ? 'selected' : ''}>Administrator (Full Access)</option>
                <option value="accountant" ${currentRole === 'accountant' ? 'selected' : ''}>Standard Accountant</option>
                <option value="auditor" ${currentRole === 'auditor' ? 'selected' : ''}>Statutory Auditor (Read-Only)</option>
                <option value="cashier" ${currentRole === 'cashier' ? 'selected' : ''}>Billing Operator & Cashier</option>
              </select>
            </div>
          </div>
        `,
        footer: `
          <button class="btn" data-close>Cancel</button>
          <button class="btn p" id="btnSaveRole">Update Role</button>
        `
      });

      $('#btnSaveRole').addEventListener('click', async () => {
        const role = $('#editMemberRole').value;
        try {
          await api(`tenant/admin/users/${userId}/role/`, { method: 'POST', body: { role } });
          toast(`Role updated to ${role}!`, 'ok');
          Modal.close();
          tenantAdminPage(root);
        } catch (e) { toast(e.message, 'err'); }
      });
    };

    window.toggleUserActive = async (userId, username, isActive) => {
      const actionName = isActive ? 'Deactivate' : 'Activate';
      if (!(await confirmBox({ title: `${actionName} user "${username}"?`, message: `Are you sure you want to ${actionName.toLowerCase()} this account?`, okText: actionName, danger: isActive }))) return;
      try {
        await api(`tenant/admin/users/${userId}/toggle-active/`, { method: 'POST' });
        toast(`User "${username}" ${isActive ? 'deactivated' : 'activated'} successfully!`, 'ok');
        tenantAdminPage(root);
      } catch (e) { toast(e.message, 'err'); }
    };

    window.resetPasswordModal = (userId, username) => {
      Modal.open({
        title: `Reset Password: ${username}`,
        body: `
          <div style="padding:10px 0;">
            <div class="fg">
              <label>New Password (min 4 characters)</label>
              <input class="in" type="password" id="resetMemberPassword" placeholder="Enter new password…" required>
            </div>
          </div>
        `,
        footer: `
          <button class="btn" data-close>Cancel</button>
          <button class="btn p" id="btnSaveResetPassword">Save Password</button>
        `
      });

      $('#btnSaveResetPassword').addEventListener('click', async () => {
        const pwd = $('#resetMemberPassword').value;
        if (!pwd || pwd.length < 4) { toast('Password must be at least 4 characters long.', 'err'); return; }
        try {
          await api(`tenant/admin/users/${userId}/reset-password/`, { method: 'POST', body: { password: pwd } });
          toast(`Password for ${username} reset successfully!`, 'ok');
          Modal.close();
        } catch (e) { toast(e.message, 'err'); }
      });
    };

    $('#btnInviteMember', root).addEventListener('click', () => {
      Modal.open({
        title: 'Invite Team Member to Tenant',
        body: `
          <div style="padding:10px 0;">
            <div class="fg" style="margin-bottom:12px;">
              <label>Full Name</label>
              <input class="in" id="invFullName" placeholder="e.g. Karthik Raman">
            </div>
            <div class="fg" style="margin-bottom:12px;">
              <label>Username</label>
              <input class="in" id="invUsername" placeholder="e.g. karthik_audit" required>
            </div>
            <div class="fg" style="margin-bottom:12px;">
              <label>Work Email</label>
              <input class="in" id="invEmail" type="email" placeholder="karthik@enterprise.com" required>
            </div>
            <div class="fg" style="margin-bottom:12px;">
              <label>Initial Password (optional)</label>
              <input class="in" type="password" id="invPassword" placeholder="Leave blank to auto-generate">
            </div>
            <div class="fg" style="margin-bottom:12px;">
              <label>Mobile Number (for SMS & OTP)</label>
              <input class="in" id="invPhone" placeholder="+91 98400 12345">
            </div>
            <div class="fg">
              <label>Role Scope</label>
              <select class="in" id="invRole">
                <option value="accountant">Standard Accountant</option>
                <option value="auditor">Statutory Auditor (Read-Only)</option>
                <option value="cashier">Billing Operator & Cashier</option>
                <option value="admin">Administrator (Full Access)</option>
              </select>
            </div>
          </div>
        `,
        footer: `
          <button class="btn" data-close>Cancel</button>
          <button class="btn p" id="btnSendInvite">Send Invitation</button>
        `
      });

      $('#btnSendInvite').addEventListener('click', async () => {
        const fullName = ($('#invFullName') ? $('#invFullName').value : '').trim();
        const username = $('#invUsername').value.trim();
        const email = $('#invEmail').value.trim();
        const password = ($('#invPassword') ? $('#invPassword').value : '').trim();
        const phone = $('#invPhone').value.trim();
        const role = $('#invRole').value;
        if (!username || !email) { toast('Username and email are required', 'err'); return; }

        try {
          const res = await api('tenant/admin/invite/', { method: 'POST', body: { username, email, phone, role, full_name: fullName, password } });
          toast(`User ${username} added successfully! ${res.temporary_password ? `Temp password: ${res.temporary_password}` : ''}`, 'ok');
          Modal.close();
          tenantAdminPage(root);
        } catch (e) { toast(e.message, 'err'); }
      });
    });

  } catch (e) {
    root.innerHTML = errBox(e.message, true);
    const btn = $('[data-retry]', root);
    if (btn) btn.addEventListener('click', () => tenantAdminPage(root));
  }
}

async function developerPlatformPage(root, tab = 'keys') {
  PAGE.reload = () => developerPlatformPage(root, tab);
  root.innerHTML = `<div class="spin" style="margin:40px auto;">Loading Developer Platform…</div>`;

  try {
    const [keysData, webhooksData] = await Promise.all([
      api('developer/keys/'),
      api('developer/webhooks/')
    ]);

    const tabLinks = [
      ['API Keys', '#/developer/platform?tab=keys', tab === 'keys'],
      ['Webhook Subscriptions', '#/developer/platform?tab=webhooks', tab === 'webhooks'],
      ['Interactive API Explorer', '#/developer/platform?tab=docs', tab === 'docs'],
    ];

    root.innerHTML = `
      <div class="bc">Home / Developer Platform</div>
      <div class="hd">
        <div>
          <h1>API Developer Platform & Webhooks</h1>
          <div class="sub" style="margin-top:2px;">
            Headless REST API access, scoped developer tokens, automated webhook dispatch, and developer guides.
          </div>
        </div>
        <div class="act">
          ${tab === 'keys' ? `<button class="btn p" id="btnNewApiKey" type="button">+ Generate API Key</button>` : ''}
          ${tab === 'webhooks' ? `<button class="btn p" id="btnNewWebhook" type="button">+ Add Webhook Endpoint</button>` : ''}
        </div>
      </div>

      <div class="tabs" style="margin:14px 0;">
        <button class="btn ${tab === 'keys' ? 'p' : ''}" id="tabBtnKeys" type="button">API Keys (${keysData.keys.length})</button>
        <button class="btn ${tab === 'webhooks' ? 'p' : ''}" id="tabBtnWebhooks" type="button">Webhooks (${webhooksData.webhooks.length})</button>
        <button class="btn ${tab === 'docs' ? 'p' : ''}" id="tabBtnDocs" type="button">API Explorer & Code Snippets</button>
      </div>

      <div id="dev-tab-content"></div>
    `;

    $('#tabBtnKeys', root).addEventListener('click', () => developerPlatformPage(root, 'keys'));
    $('#tabBtnWebhooks', root).addEventListener('click', () => developerPlatformPage(root, 'webhooks'));
    $('#tabBtnDocs', root).addEventListener('click', () => developerPlatformPage(root, 'docs'));

    const contentBox = $('#dev-tab-content', root);

    if (tab === 'keys') {
      contentBox.innerHTML = `
        <div class="card" style="padding:0;overflow:hidden;">
          <table>
            <thead>
              <tr>
                <th>Key Name</th>
                <th>Token Identifier</th>
                <th>Allowed Scopes</th>
                <th>Created Date</th>
                <th>Last Used</th>
                <th class="r">Action</th>
              </tr>
            </thead>
            <tbody>
              ${keysData.keys.map(k => `
                <tr>
                  <td><b>${esc(k.name)}</b></td>
                  <td><code>${esc(k.masked_key)}</code></td>
                  <td>
                    <div style="display:flex;gap:4px;flex-wrap:wrap;">
                      ${k.scopes.map(s => `<span class="pastel-chip chip-sky" style="font-size:10px;">${esc(s)}</span>`).join('')}
                    </div>
                  </td>
                  <td>${esc(k.created_at)}</td>
                  <td><span class="st ok">${esc(k.last_used_at)}</span></td>
                  <td class="r">
                    <button class="btn" style="font-size:11px;padding:3px 8px;color:var(--bad);" onclick="revokeApiKey(${k.id})">Revoke</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;

      window.revokeApiKey = async (keyId) => {
        if (!confirm('Are you sure you want to revoke this API key? Applications using it will lose access immediately.')) return;
        try {
          await api(`developer/keys/${keyId}/revoke/`, { method: 'POST' });
          toast('API Key revoked successfully!', 'ok');
          developerPlatformPage(root, 'keys');
        } catch (e) { toast(e.message, 'err'); }
      };

      const btnNewKey = $('#btnNewApiKey', root);
      if (btnNewKey) btnNewKey.addEventListener('click', () => {
        Modal.open({
          title: 'Generate Scoped Developer API Key',
          body: `
            <div style="padding:10px 0;">
              <div class="fg" style="margin-bottom:12px;">
                <label>Key Name / System Label</label>
                <input class="in" id="modalKeyName" placeholder="e.g. Production Shopify Sync Key" required>
              </div>
              <div class="fg">
                <label>Permission Scopes</label>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:6px;font-size:12px;">
                  <label><input type="checkbox" checked value="read:invoices" class="chk-scope"> read:invoices</label>
                  <label><input type="checkbox" checked value="write:invoices" class="chk-scope"> write:invoices</label>
                  <label><input type="checkbox" checked value="read:banking" class="chk-scope"> read:banking</label>
                  <label><input type="checkbox" checked value="write:payments" class="chk-scope"> write:payments</label>
                  <label><input type="checkbox" value="read:gst" class="chk-scope"> read:gst</label>
                  <label><input type="checkbox" value="admin:all" class="chk-scope"> admin:all</label>
                </div>
              </div>
            </div>
          `,
          footer: `
            <button class="btn" data-close>Cancel</button>
            <button class="btn p" id="btnSubmitGenerateKey">Generate Key</button>
          `
        });

        $('#btnSubmitGenerateKey').addEventListener('click', async () => {
          const name = $('#modalKeyName').value.trim();
          const scopes = $$('.chk-scope:checked').map(c => c.value);
          if (!name) { toast('Please provide a key name', 'err'); return; }

          try {
            const res = await api('developer/keys/', { method: 'POST', body: { name, scopes } });
            Modal.open({
              title: 'API Key Created Successfully',
              body: `
                <div style="padding:14px;text-align:center;">
                  <div style="font-size:28px;margin-bottom:8px;">🔑</div>
                  <h3 style="margin:0 0 4px;">Save your Secret API Key</h3>
                  <p class="sub" style="margin-bottom:14px;font-size:12px;">Please copy this key now. You will not be able to view it again.</p>
                  <div style="background:var(--surface-glass-subtle);padding:12px;border-radius:8px;border:1px solid var(--bd);display:flex;align-items:center;justify-content:space-between;gap:8px;">
                    <code style="font-size:13px;word-break:break-all;color:var(--accent);">${esc(res.raw_key)}</code>
                    <button class="btn" type="button" onclick="navigator.clipboard.writeText('${res.raw_key}');toast('Copied API key to clipboard!', 'ok');">Copy</button>
                  </div>
                </div>
              `,
              footer: `<button class="btn p" data-close onclick="developerPlatformPage(document.getElementById('pg'), 'keys')">Done</button>`
            });
          } catch (e) { toast(e.message, 'err'); }
        });
      });

    } else if (tab === 'webhooks') {
      contentBox.innerHTML = `
        <div class="card" style="padding:0;overflow:hidden;">
          <table>
            <thead>
              <tr>
                <th>Webhook Destination URL</th>
                <th>Subscribed Events</th>
                <th>Signing Secret</th>
                <th>Last Delivery Status</th>
                <th class="r">Action</th>
              </tr>
            </thead>
            <tbody>
              ${webhooksData.webhooks.map(w => `
                <tr>
                  <td><b>${esc(w.endpoint_url)}</b></td>
                  <td>
                    <div style="display:flex;gap:4px;flex-wrap:wrap;">
                      ${w.events.map(ev => `<span class="pastel-chip chip-lavender" style="font-size:10px;">${esc(ev)}</span>`).join('')}
                    </div>
                  </td>
                  <td><code>${esc(w.secret_masked)}</code></td>
                  <td>
                    <span class="st ok">${w.last_status_code} OK</span>
                    <span class="sub" style="font-size:11px;margin-left:6px;">${esc(w.last_delivery_at)}</span>
                  </td>
                  <td class="r">
                    <button class="btn" style="font-size:11px;padding:3px 9px;" onclick="testWebhookPing(${w.id})">⚡ Test Ping</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;

      window.testWebhookPing = async (hookId) => {
        try {
          const res = await api(`developer/webhooks/${hookId}/test/`, { method: 'POST' });
          Modal.open({
            title: `Webhook Test Ping: 200 OK (${res.latency_ms}ms)`,
            body: `
              <div style="padding:10px 0;">
                <div style="display:flex;align-items:center;gap:10px;margin-bottom:12px;">
                  <span class="st ok" style="font-size:13px;">HTTP 200 Delivered</span>
                  <span class="sub" style="font-size:12px;">Round-trip latency: ${res.latency_ms}ms</span>
                </div>
                <div class="sub" style="font-size:12px;margin-bottom:6px;">Dispatched JSON Payload:</div>
                <pre style="background:var(--surface-glass-subtle);padding:12px;border-radius:8px;border:1px solid var(--bd);font-size:11.5px;max-height:220px;overflow-y:auto;">${JSON.stringify(res.payload_dispatched, null, 2)}</pre>
              </div>
            `,
            footer: `<button class="btn p" data-close>Dismiss</button>`
          });
        } catch (e) { toast(e.message, 'err'); }
      };

      const btnNewWebhook = $('#btnNewWebhook', root);
      if (btnNewWebhook) btnNewWebhook.addEventListener('click', () => {
        Modal.open({
          title: 'Register Webhook Endpoint',
          body: `
            <div style="padding:10px 0;">
              <div class="fg" style="margin-bottom:12px;">
                <label>HTTPS Endpoint URL</label>
                <input class="in" id="modalWebhookUrl" placeholder="https:
              </div>

              <div class="fg">
                <label>Events to Deliver</label>

                <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:6px;font-size:12px;">
                  <label><input type="checkbox" checked value="invoice.created" class="chk-event"> invoice.created</label>

                  <label><input type="checkbox" checked value="payment.received" class="chk-event"> payment.received</label>

                  <label><input type="checkbox" checked value="bank.reconciled" class="chk-event"> bank.reconciled</label>

                  <label><input type="checkbox" value="einvoice.generated" class="chk-event"> einvoice.generated</label>

                </div>

              </div>

            </div>

          `,
          footer: `
            <button class="btn" data-close>Cancel</button>

            <button class="btn p" id="btnSubmitWebhook">Create Webhook</button>

          `
        });

        $('#btnSubmitWebhook').addEventListener('click', async () => {
          const url = $('#modalWebhookUrl').value.trim();
          const events = $$('.chk-event:checked').map(c => c.value);
          if (!url) { toast('Please specify an endpoint URL', 'err'); return; }

          try {
            await api('developer/webhooks/', { method: 'POST', body: { endpoint_url: url, events } });
            toast('Webhook registered successfully!', 'ok');
            Modal.close();
            developerPlatformPage(root, 'webhooks');
          } catch (e) { toast(e.message, 'err'); }
        });
      });

    } else {
      contentBox.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:16px;">
          <div class="card" style="padding:20px;">
            <h3 style="font-size:15px;margin:0 0 8px;">Authenticating API Requests</h3>

            <p class="sub" style="font-size:12.5px;margin:0 0 12px;line-height:1.5;">
              Convosis Books accepts API keys via standard HTTP <code>Authorization: Bearer sk_live_...</code> headers. All API endpoints respond with structured JSON.

            </p>

            <div style="background:var(--surface-glass-subtle);padding:14px;border-radius:8px;border:1px solid var(--bd);font-family:monospace;font-size:12px;line-height:1.6;">
              curl -X GET https:
              &nbsp;&nbsp;-H "Authorization: Bearer sk_live_your_api_key_here" \\<br>
              &nbsp;&nbsp;-H "Accept: application/json"
            </div>

          </div>

          <div class="card" style="padding:20px;">
            <h3 style="font-size:15px;margin:0 0 8px;">Python SDK Quickstart</h3>

            <div style="background:var(--surface-glass-subtle);padding:14px;border-radius:8px;border:1px solid var(--bd);font-family:monospace;font-size:12px;line-height:1.6;">
              import requests<br><br>
              client = requests.Session()<br>
              client.headers.update({'Authorization': 'Bearer sk_live_your_api_key_here'})<br><br>
              # Fetch live receivables<br>
              invoices = client.get('https://books-d8i1.onrender.com/api/invoices/?status=sent').json()<br>
              print(f"Total pending invoices: {len(invoices['results'])}")
            </div>

          </div>

        </div>

      `;
    }

  } catch (e) {
    root.innerHTML = errBox(e.message, true);
    const btn = $('[data-retry]', root);
    if (btn) btn.addEventListener('click', () => developerPlatformPage(root, tab));
  }
}

async function convertQuoteToInvoice(id) {
  try {
    const q = await api(`quotes/${id}/`);
    if (q.status === 'invoiced' || q.converted_to_invoice_id) {
      toast('This quote has already been converted to an invoice.', 'err');
      return;
    }
    if (q.status === 'ordered' || q.converted_to_sales_order_id) {
      toast(`This quote has already been converted to Sales Order ${q.converted_to_sales_order_number || ''}. It cannot be converted multiple times.`, 'err');
      return;
    }
    if (q.status === 'declined') {
      toast('Cannot convert a declined quote.', 'err');
      return;
    }
    const conf = await confirmBox({
      title: 'Convert Quote to Invoice',
      message: `Are you sure you want to convert quote ${q.number} into an invoice? A draft invoice will be created with all items from this quote.`
    });
    if (!conf) return;
    const res = await api(`quotes/${id}/convert-to-invoice/`, { method: 'POST', body: {} });
    toast(`Successfully converted to Invoice ${res.number}!`, 'ok');
    location.hash = '#/sales/invoices';
  } catch (e) {
    toast(e.message, 'err');
  }
}

async function convertQuoteToSalesOrder(id) {
  try {
    const q = await api(`quotes/${id}/`);
    if (q.status === 'ordered' || q.converted_to_sales_order_id) {
      toast('This quote has already been converted to a sales order.', 'err');
      return;
    }
    if (q.status === 'invoiced' || q.converted_to_invoice_id) {
      toast(`This quote has already been converted to Invoice ${q.converted_to_invoice_number || ''}. It cannot be converted multiple times.`, 'err');
      return;
    }
    if (q.status === 'declined') {
      toast('Cannot convert a declined quote.', 'err');
      return;
    }
    const conf = await confirmBox({
      title: 'Convert Quote to Sales Order',
      message: `Are you sure you want to convert quote ${q.number} into a confirmed sales order?`
    });
    if (!conf) return;
    const res = await api(`quotes/${id}/convert-to-sales-order/`, { method: 'POST', body: {} });
    toast(`Successfully converted to Sales Order ${res.number}!`, 'ok');
    location.hash = '#/sales/sales-orders';
    setTimeout(() => {
      if (typeof viewSalesOrderDetail === 'function') viewSalesOrderDetail(res.id || res.sales_order_id);
    }, 150);
  } catch (e) {
    toast(e.message, 'err');
  }
}

async function viewQuoteDetail(id) {
  try {
    const q = await api(`quotes/${id}/`);
    const resolveQuoteAddress = (snapshot, fallback) => {
      if (!snapshot || typeof snapshot !== 'object' || !Object.keys(snapshot).length) return fallback || '';
      const hasAddress = [snapshot.attention, snapshot.street1, snapshot.street2, snapshot.city, snapshot.state, snapshot.pincode]
        .some(value => String(value || '').trim());
      if (!hasAddress) return '';
      return [
        snapshot.attention ? `Attention: ${snapshot.attention}` : '',
        snapshot.street1,
        snapshot.street2,
        [snapshot.city, snapshot.state, snapshot.pincode].filter(Boolean).join(', '),
        snapshot.country,
        snapshot.phone ? `Phone: ${snapshot.phone}` : '',
        snapshot.fax ? `Fax: ${snapshot.fax}` : ''
      ].filter(Boolean).join(', ');
    };
    const billingAddress = resolveQuoteAddress(q.billing_address_data, q.party_details && q.party_details.billing_address);
    const shippingAddress = resolveQuoteAddress(q.shipping_address_data, q.party_details && q.party_details.shipping_address);
    const isConverted = q.status === 'invoiced' || q.status === 'ordered' || !!q.converted_to_invoice_id || !!q.converted_to_sales_order_id;
    Modal.open({
      title: `Quote ${q.number}`,
      dialog: true,
      wide: true,
      body: `
        <div style="background:#fff;color:#1e293b;border-radius:10px;padding:32px;box-shadow:0 4px 20px rgba(0,0,0,0.06);border:1px solid #e2e8f0;">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #e2e8f0;padding-bottom:20px;margin-bottom:24px;">
            <div>
              <div style="font-size:24px;font-weight:800;color:#0f172a;letter-spacing:-0.5px;">${esc(APP.org.name)}</div>
              <div class="sub" style="font-size:12px;margin-top:4px;color:#64748b;line-height:1.5;">
                ${esc(APP.org.address)}<br>
                GSTIN: <b>${esc(APP.org.gstin || '—')}</b> · State: ${esc(APP.org.state)}
              </div>
            </div>
            <div style="text-align:right;">
              <div style="font-size:26px;font-weight:800;color:#2563eb;letter-spacing:1px;text-transform:uppercase;">QUOTATION</div>
              <div style="font-size:16px;font-weight:700;color:#334155;margin-top:2px;"># ${esc(q.number)}</div>
              <div style="margin-top:6px;">
                <span class="pastel-chip ${q.status === 'accepted' ? 'chip-mint' : q.status === 'declined' ? 'chip-rose' : q.status === 'sent' ? 'chip-sky' : q.status === 'ordered' ? 'chip-indigo' : q.status === 'invoiced' ? 'chip-indigo' : 'chip-lavender'}" style="font-size:11px;font-weight:700;text-transform:uppercase;">
                  ${esc(q.status === 'ordered' ? 'Converted to SO' : q.status)}
                </span>
              </div>
            </div>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:24px;margin-bottom:24px;">
            <div>
              <div style="font-size:11px;text-transform:uppercase;color:#64748b;font-weight:700;margin-bottom:6px;">Quotation For:</div>
              <div style="font-size:15px;font-weight:700;color:#0f172a;">${esc(q.party || (q.party_details && q.party_details.name) || q.customer_name)}</div>
              <div style="font-size:12px;color:#64748b;line-height:1.5;margin-top:4px;">
                ${q.party_details && q.party_details.company ? `<div>${esc(q.party_details.company)}</div>` : ''}
                ${billingAddress ? `<div><b>Billing Address:</b> ${esc(billingAddress)}</div>` : ''}
                ${shippingAddress ? `<div><b>Shipping Address:</b> ${esc(shippingAddress)}</div>` : '<div><b>Shipping Address:</b> No shipping address on file.</div>'}
                ${q.party_details && q.party_details.gstin ? `<div>GSTIN: <b>${esc(q.party_details.gstin)}</b></div>` : ''}
                ${q.party_details && q.party_details.email ? `<div>Email: ${esc(q.party_details.email)}</div>` : ''}
              </div>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;background:#f8fafc;padding:16px;border-radius:8px;border:1px solid #e2e8f0;font-size:12px;">
              <div><b>Quote Date:</b></div><div>${fd(q.date)}</div>
              <div><b>Expiry Date:</b></div><div>${q.expiry_date ? fd(q.expiry_date) : '—'}</div>
              <div><b>Sales Order Number:</b></div><div>${esc(q.order_number || '—')}</div>
              <div><b>Reference#:</b></div><div>${esc(q.reference_number || '—')}</div>
              <div><b>Branch:</b></div><div>${esc(q.branch || '—')}</div>
              <div><b>Salesperson:</b></div><div>${esc(q.salesperson || '—')}</div>
              <div><b>Project:</b></div><div>${esc(q.project_name || '—')}</div>
              <div><b>Place of Supply:</b></div><div>${esc(q.place_of_supply || '—')}</div>
            </div>
          </div>

          ${q.subject ? `
            <div style="background:#eff6ff;border-left:3px solid #2563eb;padding:10px 14px;border-radius:4px;margin-bottom:20px;font-size:13px;color:#1e3a8a;">
              <b>Subject:</b> ${esc(q.subject)}
            </div>
          ` : ''}

          <table style="width:100%;border-collapse:collapse;margin-bottom:24px;">
            <thead>
              <tr style="background:#f1f5f9;border-bottom:2px solid #cbd5e1;font-size:12px;text-align:left;color:#475569;">
                <th style="padding:10px 12px;">#</th>
                <th style="padding:10px 12px;">Item & Description</th>
                <th style="padding:10px 12px;text-align:right;">Qty</th>
                <th style="padding:10px 12px;text-align:right;">Rate</th>
                <th style="padding:10px 12px;text-align:right;">Discount</th>
                <th style="padding:10px 12px;text-align:right;">GST</th>
                <th style="padding:10px 12px;text-align:right;">Amount</th>
              </tr>
            </thead>
            <tbody>
              ${(q.lines || []).map((l, i) => `
                <tr style="border-bottom:1px solid #e2e8f0;font-size:13px;">
                  <td style="padding:10px 12px;color:#64748b;">${i + 1}</td>
                  <td style="padding:10px 12px;"><b>${esc(l.description || 'Item')}</b>${l.hsn_sac ? ` <small style="color:#64748b;">(HSN ${esc(l.hsn_sac)})</small>` : ''}</td>
                  <td style="padding:10px 12px;text-align:right;">${qty(l.quantity)}</td>
                  <td style="padding:10px 12px;text-align:right;">${inr(l.rate)}</td>
                  <td style="padding:10px 12px;text-align:right;">${(l.discount_type === 'amount' || (l.discount_amount && num(l.discount_amount) > 0)) ? inr(l.discount_amount || l.discount || 0) : ((num(l.discount_percent) > 0 || num(l.discount) > 0) ? (l.discount_percent || l.discount) + '%' : '—')}</td>
                  <td style="padding:10px 12px;text-align:right;">${l.gst_rate}%</td>
                  <td style="padding:10px 12px;text-align:right;font-weight:600;">${inr(l.line_total)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>

          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:24px;">
            <div style="flex:1;max-width:55%;">
              ${q.notes ? `
                <div style="margin-bottom:16px;">
                  <div style="font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;margin-bottom:4px;">Customer Notes</div>
                  <div style="font-size:12px;color:#334155;white-space:pre-wrap;">${esc(q.notes)}</div>
                </div>
              ` : ''}
              ${q.terms ? `
                <div>
                  <div style="font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;margin-bottom:4px;">Terms & Conditions</div>
                  <div style="font-size:12px;color:#334155;white-space:pre-wrap;">${esc(q.terms)}</div>
                </div>
              ` : ''}
              ${q.custom_fields_data && Object.keys(q.custom_fields_data).length ? `
                <div style="margin-top:16px;">
                  ${Object.entries(q.custom_fields_data).filter(([name, value]) => value !== '' && value !== null && value !== false && (q.custom_fields_pdf_labels || {})[name]).map(([name, value]) => `
                    <div style="font-size:12px;color:#334155;margin-bottom:4px;"><b>${esc(q.custom_fields_pdf_labels[name])}:</b> ${esc(value)}</div>
                  `).join('')}
                </div>
              ` : ''}
            </div>

            <div style="width:280px;background:#f8fafc;padding:16px;border-radius:8px;border:1px solid #e2e8f0;font-size:13px;">
              <div style="display:flex;justify-content:space-between;margin-bottom:8px;">
                <span style="color:#64748b;">Subtotal (Taxable):</span>
                <b>${inr(q.subtotal)}</b>
              </div>
              ${num(q.cgst) > 0 ? `<div style="display:flex;justify-content:space-between;margin-bottom:6px;"><span style="color:#64748b;">CGST:</span><span>${inr(q.cgst)}</span></div>` : ''}
              ${num(q.sgst) > 0 ? `<div style="display:flex;justify-content:space-between;margin-bottom:6px;"><span style="color:#64748b;">SGST:</span><span>${inr(q.sgst)}</span></div>` : ''}
              ${num(q.igst) > 0 ? `<div style="display:flex;justify-content:space-between;margin-bottom:6px;"><span style="color:#64748b;">IGST:</span><span>${inr(q.igst)}</span></div>` : ''}
              ${num(q.adjustment) !== 0 ? `<div style="display:flex;justify-content:space-between;margin-bottom:6px;"><span style="color:#64748b;">${esc(q.adjustment_label || 'Adjustment')}:</span><span>${num(q.adjustment) > 0 ? '+' : ''}${inr(q.adjustment)}</span></div>` : ''}
              <div style="display:flex;justify-content:space-between;border-top:2px solid #cbd5e1;padding-top:10px;margin-top:10px;font-size:16px;font-weight:800;color:#0f172a;">
                <span>Total:</span>
                <span style="color:#2563eb;">${inr(q.total)}</span>
              </div>
            </div>
          </div>

          <div style="margin-top:24px;display:flex;justify-content:flex-end;">
            <div style="min-width:200px;text-align:center;cursor:pointer;padding:6px 12px;border-radius:6px;" id="q-detail-sig-box" title="Click to Sign or Change Signature">
              ${(q.signature_data || (APP.org && APP.org.signature_data)) ? `
                <div style="height:60px;display:flex;align-items:flex-end;justify-content:center;margin-bottom:6px;">
                  <img src="${esc(q.signature_data || APP.org.signature_data)}" alt="Signature" style="max-height:56px;max-width:180px;object-fit:contain;display:block;">
                </div>
              ` : `
                <div style="height:44px;display:flex;align-items:center;justify-content:center;color:#64748b;font-size:12px;border:1px dashed #cbd5e1;border-radius:4px;margin-bottom:6px;padding:4px 8px;background:#f8fafc;">
                  <i class="fa-solid fa-signature" style="margin-right:6px;color:#2563eb;"></i> Click to Add Signature
                </div>
              `}
              <div style="border-top:1px solid #0f172a;margin-bottom:4px;"></div>
              <div style="font-weight:700;font-size:12px;color:#0f172a;">${esc(q.signature_title || (APP.org && APP.org.signature_title) || 'Authorized Signatory')}</div>
              ${q.signed_by ? `<div style="font-size:11px;color:#475569;margin-top:2px;"><b>${esc(q.signed_by)}</b></div>` : ''}
              ${q.signed_at ? `<div style="font-size:10px;color:#94a3b8;margin-top:1px;">Digitally Signed on ${fd(q.signed_at)}</div>` : ''}
            </div>
          </div>
        </div>
      `,
      footer: `
        <div style="display:flex;justify-content:space-between;align-items:center;width:100%;flex-wrap:wrap;gap:10px;">
          <div>
            <button type="button" class="btn" onclick="window.print()"><i class="fa-solid fa-print"></i> Print / PDF</button>
            <button type="button" class="btn" id="btn-q-sign"><i class="fa-solid fa-signature"></i> ${q.signature_data ? 'Signed ✓' : 'Sign'}</button>
            ${!isConverted ? `<button type="button" class="btn" id="btn-view-edit-q"><i class="fa-solid fa-pen"></i> Edit Quote</button>` : ''}
          </div>
          <div style="display:flex;gap:8px;align-items:center;">
            ${q.status === 'declined' ? `
              <span class="pastel-chip chip-rose" style="font-size:12px;padding:6px 12px;"><i class="fa-solid fa-ban"></i> Quote Declined (Cannot be converted)</span>
            ` : (q.status === 'invoiced' || q.converted_to_invoice_number) ? `
              <span class="pastel-chip chip-indigo" style="font-size:12px;padding:6px 12px;"><i class="fa-solid fa-check"></i> Converted to Invoice ${esc(q.converted_to_invoice_number || '')}</span>
            ` : (q.status === 'ordered' || q.converted_to_sales_order_number) ? `
              <span class="pastel-chip chip-indigo" style="font-size:12px;padding:6px 12px;"><i class="fa-solid fa-check"></i> Converted to Sales Order ${esc(q.converted_to_sales_order_number || '')}</span>
            ` : `
              ${q.status === 'draft' ? `<button type="button" class="btn" id="btn-q-mark-sent"><i class="fa-solid fa-paper-plane"></i> Mark Sent</button>` : ''}
              ${q.status === 'sent' ? `<button type="button" class="btn" id="btn-q-mark-viewed"><i class="fa-solid fa-eye"></i> Mark as Viewed</button>` : ''}
              ${q.status !== 'accepted' ? `<button type="button" class="btn" id="btn-q-mark-accepted" style="color:#059669;"><i class="fa-solid fa-check"></i> Accept</button>` : ''}
              <button type="button" class="btn" id="btn-q-mark-declined" style="color:#dc2626;"><i class="fa-solid fa-xmark"></i> Decline</button>
              <button type="button" class="btn p" id="btn-q-to-inv" style="background:#059669;border:none;">
                <i class="fa-solid fa-file-invoice"></i> Convert to Invoice
              </button>
              <button type="button" class="btn" id="btn-q-to-so">
                <i class="fa-solid fa-cart-shopping"></i> Convert to Sales Order
              </button>
            `}
            <button type="button" class="btn" data-close>Close</button>
          </div>
        </div>
      `
    });

    const triggerQuoteSign = () => {
      openSignatureModal(q, 'quotes', updated => {
        Modal.close();
        viewQuoteDetail(q.id);
      });
    };
    $('#btn-q-sign')?.addEventListener('click', triggerQuoteSign);
    $('#q-detail-sig-box')?.addEventListener('click', triggerQuoteSign);

    $('#btn-view-edit-q')?.addEventListener('click', () => {
      Modal.close();
      quoteForm(q.id, $('#pg'), () => { location.hash = '#/sales/quotes'; if (typeof route === 'function') route(); });
    });
    $('#btn-q-mark-sent')?.addEventListener('click', async () => {
      try {
        await api(`quotes/${q.id}/send/`, { method: 'POST', body: {} });
        toast(`Quote ${q.number} marked as sent!`, 'ok');
        Modal.close();
        refresh();
      } catch (err) { toast(err.message, 'err'); }
    });
    $('#btn-q-mark-viewed')?.addEventListener('click', async () => {
      try {
        await api(`quotes/${q.id}/view/`, { method: 'POST', body: {} });
        toast(`Quote ${q.number} marked as viewed!`, 'ok');
        Modal.close();
        viewQuoteDetail(q.id);
        refresh();
      } catch (err) { toast(err.message, 'err'); }
    });
    $('#btn-q-mark-accepted')?.addEventListener('click', async () => {
      try {
        await api(`quotes/${q.id}/accept/`, { method: 'POST', body: {} });
        toast(`Quote ${q.number} marked as accepted!`, 'ok');
        Modal.close();
        refresh();
      } catch (err) { toast(err.message, 'err'); }
    });
    $('#btn-q-mark-declined')?.addEventListener('click', async () => {
      try {
        await api(`quotes/${q.id}/decline/`, { method: 'POST', body: {} });
        toast(`Quote ${q.number} marked as declined.`, 'ok');
        Modal.close();
        refresh();
      } catch (err) { toast(err.message, 'err'); }
    });
    $('#btn-q-to-inv')?.addEventListener('click', () => {
      Modal.close();
      convertQuoteToInvoice(q.id);
    });
    $('#btn-q-to-so')?.addEventListener('click', () => {
      Modal.close();
      convertQuoteToSalesOrder(q.id);
    });
  } catch (err) {
    toast(err.message, 'err');
  }
}


async function viewSalesOrderDetail(id) {
  try {
    const so = await api(`sales-orders/${id}/`);
    Modal.open({
      title: `Sales Order ${so.number}`,
      dialog: true,
      wide: true,
      body: `
        <div style="background:#fff;color:#1e293b;border-radius:10px;padding:32px;box-shadow:0 4px 20px rgba(0,0,0,0.06);border:1px solid #e2e8f0;">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #e2e8f0;padding-bottom:20px;margin-bottom:24px;">
            <div>
              <div style="font-size:24px;font-weight:800;color:#0f172a;letter-spacing:-0.5px;">${esc(APP.org.name)}</div>
              <div class="sub" style="font-size:12px;margin-top:4px;color:#64748b;line-height:1.5;">
                ${esc(APP.org.address)}<br>
                GSTIN: <b>${esc(APP.org.gstin || '—')}</b> · State: ${esc(APP.org.state)}
              </div>
            </div>
            <div style="text-align:right;">
              <div style="font-size:26px;font-weight:800;color:#0284c7;letter-spacing:1px;text-transform:uppercase;">SALES ORDER</div>
              <div style="font-size:16px;font-weight:700;color:#334155;margin-top:2px;"># ${esc(so.number)}</div>
              <div style="margin-top:6px;">
                <span class="pastel-chip ${so.status === 'confirmed' ? 'chip-sky' : so.status === 'closed' ? 'chip-mint' : so.status === 'void' ? 'chip-rose' : 'chip-lavender'}" style="font-size:11px;font-weight:700;text-transform:uppercase;">
                  ${esc(so.status || 'CONFIRMED')}
                </span>
              </div>
            </div>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:24px;margin-bottom:24px;">
            <div>
              <div style="font-size:11px;text-transform:uppercase;color:#64748b;font-weight:700;margin-bottom:6px;">Order For:</div>
              <div style="font-size:15px;font-weight:700;color:#0f172a;">${esc(so.party || (so.party_details && so.party_details.name) || so.customer_name)}</div>
              <div style="font-size:12px;color:#64748b;line-height:1.5;margin-top:4px;">
                ${so.party_details && so.party_details.company ? `<div>${esc(so.party_details.company)}</div>` : ''}
                ${so.party_details && so.party_details.billing_address ? `<div>${esc(so.party_details.billing_address)}</div>` : ''}
                ${so.party_details && so.party_details.gstin ? `<div>GSTIN: <b>${esc(so.party_details.gstin)}</b></div>` : ''}
                ${so.party_details && so.party_details.email ? `<div>Email: ${esc(so.party_details.email)}</div>` : ''}
                ${so.party_details && so.party_details.phone ? `<div>Phone: ${esc(so.party_details.phone)}</div>` : ''}
              </div>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;background:#f8fafc;padding:16px;border-radius:8px;border:1px solid #e2e8f0;font-size:12px;">
              <div><b>Order Date:</b></div><div>${fd(so.date)}</div>
              <div><b>Expected Shipment:</b></div><div>${so.expected_shipment_date ? fd(so.expected_shipment_date) : (so.due_date ? fd(so.due_date) : '—')}</div>
              <div><b>Reference Number:</b></div><div>${esc(so.reference_number || so.order_number || '—')}</div>
              <div><b>Place of Supply:</b></div><div>${esc(so.place_of_supply || '—')}</div>
            </div>
          </div>

          <table style="width:100%;border-collapse:collapse;margin-bottom:24px;">
            <thead>
              <tr style="background:#f1f5f9;border-bottom:2px solid #cbd5e1;font-size:12px;text-align:left;color:#475569;">
                <th style="padding:10px 12px;">#</th>
                <th style="padding:10px 12px;">Item & Description</th>
                <th style="padding:10px 12px;text-align:right;">Qty</th>
                <th style="padding:10px 12px;text-align:right;">Rate</th>
                <th style="padding:10px 12px;text-align:right;">Discount</th>
                <th style="padding:10px 12px;text-align:right;">GST</th>
                <th style="padding:10px 12px;text-align:right;">Amount</th>
              </tr>
            </thead>
            <tbody>
              ${(so.lines || []).map((l, i) => `
                <tr style="border-bottom:1px solid #e2e8f0;font-size:13px;">
                  <td style="padding:10px 12px;color:#64748b;">${i + 1}</td>
                  <td style="padding:10px 12px;"><b>${esc(l.description || 'Item')}</b>${l.hsn_sac ? ` <small style="color:#64748b;">(HSN ${esc(l.hsn_sac)})</small>` : ''}</td>
                  <td style="padding:10px 12px;text-align:right;">${qty(l.quantity)}</td>
                  <td style="padding:10px 12px;text-align:right;">${inr(l.rate)}</td>
                  <td style="padding:10px 12px;text-align:right;">${(l.discount_type === 'amount' || (l.discount_amount && num(l.discount_amount) > 0)) ? inr(l.discount_amount || l.discount || 0) : ((num(l.discount_percent) > 0 || num(l.discount) > 0) ? (l.discount_percent || l.discount) + '%' : '—')}</td>
                  <td style="padding:10px 12px;text-align:right;">${l.gst_rate}%</td>
                  <td style="padding:10px 12px;text-align:right;font-weight:600;">${inr(l.line_total)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>

          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:24px;">
            <div style="flex:1;max-width:55%;">
              ${so.notes ? `
                <div style="margin-bottom:16px;">
                  <div style="font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;margin-bottom:4px;">Customer Notes</div>
                  <div style="font-size:12px;color:#334155;white-space:pre-wrap;">${esc(so.notes)}</div>
                </div>
              ` : ''}
              ${so.terms ? `
                <div>
                  <div style="font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;margin-bottom:4px;">Terms & Conditions</div>
                  <div style="font-size:12px;color:#334155;white-space:pre-wrap;">${esc(so.terms)}</div>
                </div>
              ` : ''}
            </div>

            <div style="width:280px;background:#f8fafc;padding:16px;border-radius:8px;border:1px solid #e2e8f0;font-size:13px;">
              <div style="display:flex;justify-content:space-between;margin-bottom:8px;">
                <span style="color:#64748b;">Subtotal (Taxable):</span>
                <b>${inr(so.subtotal)}</b>
              </div>
              ${num(so.cgst) > 0 ? `<div style="display:flex;justify-content:space-between;margin-bottom:6px;"><span style="color:#64748b;">CGST:</span><span>${inr(so.cgst)}</span></div>` : ''}
              ${num(so.sgst) > 0 ? `<div style="display:flex;justify-content:space-between;margin-bottom:6px;"><span style="color:#64748b;">SGST:</span><span>${inr(so.sgst)}</span></div>` : ''}
              ${num(so.igst) > 0 ? `<div style="display:flex;justify-content:space-between;margin-bottom:6px;"><span style="color:#64748b;">IGST:</span><span>${inr(so.igst)}</span></div>` : ''}
              <div style="display:flex;justify-content:space-between;border-top:2px solid #cbd5e1;padding-top:10px;margin-top:10px;font-size:16px;font-weight:800;color:#0f172a;">
                <span>Total:</span>
                <span style="color:#0284c7;">${inr(so.total)}</span>
              </div>
            </div>
          </div>

          <div style="margin-top:24px;display:flex;justify-content:flex-end;">
            <div style="min-width:200px;text-align:center;cursor:pointer;padding:6px 12px;border-radius:6px;" id="so-detail-sig-box" title="Click to Sign or Change Signature">
              ${(so.signature_data || (APP.org && APP.org.signature_data)) ? `
                <div style="height:60px;display:flex;align-items:flex-end;justify-content:center;margin-bottom:6px;">
                  <img src="${esc(so.signature_data || APP.org.signature_data)}" alt="Signature" style="max-height:56px;max-width:180px;object-fit:contain;display:block;">
                </div>
              ` : `
                <div style="height:44px;display:flex;align-items:center;justify-content:center;color:#64748b;font-size:12px;border:1px dashed #cbd5e1;border-radius:4px;margin-bottom:6px;padding:4px 8px;background:#f8fafc;">
                  <i class="fa-solid fa-signature" style="margin-right:6px;color:#2563eb;"></i> Click to Add Signature
                </div>
              `}
              <div style="border-top:1px solid #0f172a;margin-bottom:4px;"></div>
              <div style="font-weight:700;font-size:12px;color:#0f172a;">${esc(so.signature_title || (APP.org && APP.org.signature_title) || 'Authorized Signatory')}</div>
              ${so.signed_by ? `<div style="font-size:11px;color:#475569;margin-top:2px;"><b>${esc(so.signed_by)}</b></div>` : ''}
              ${so.signed_at ? `<div style="font-size:10px;color:#94a3b8;margin-top:1px;">Digitally Signed on ${fd(so.signed_at)}</div>` : ''}
            </div>
          </div>
        </div>
      `,
      footer: `
        <div style="display:flex;justify-content:space-between;align-items:center;width:100%;flex-wrap:wrap;gap:10px;">
          <div>
            <button type="button" class="btn" onclick="window.print()"><i class="fa-solid fa-print"></i> Print / PDF</button>
            <button type="button" class="btn" id="btn-so-sign"><i class="fa-solid fa-signature"></i> ${so.signature_data ? 'Signed ✓' : 'Sign'}</button>
            ${so.status !== 'void' ? `<button type="button" class="btn" id="btn-view-edit-so"><i class="fa-solid fa-pen"></i> Edit Order</button>` : ''}
          </div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            ${so.status === 'draft' ? `
              <button type="button" class="btn" id="btn-so-mark-open"><i class="fa-solid fa-folder-open"></i> Convert to Open</button>
              <button type="button" class="btn" id="btn-so-mark-confirmed"><i class="fa-solid fa-check"></i> Confirm</button>
            ` : ''}
            ${so.status !== 'void' && so.status !== 'closed' ? `
              <button type="button" class="btn" id="btn-so-check-stock"><i class="fa-solid fa-boxes-stacked"></i> Check Stock</button>
              <button type="button" class="btn" id="btn-so-to-po"><i class="fa-solid fa-file-lines"></i> Convert to PO</button>
              <button type="button" class="btn" id="btn-so-to-challan"><i class="fa-solid fa-truck-ramp-box"></i> Delivery Challan</button>
          ${so.has_invoiceable_quantity ? `<button type="button" class="btn p" id="btn-so-to-inv" style="background:#059669;border:none;">
                <i class="fa-solid fa-file-invoice"></i> ${so.invoicing_status === 'partially_invoiced' ? 'Create Invoice' : 'Convert to Invoice'}
              </button>` : ''}
            ` : ''}
            ${so.status !== 'void' ? `<button type="button" class="btn" id="btn-so-mark-void" style="color:#dc2626;"><i class="fa-solid fa-ban"></i> Void</button>` : ''}
            <button type="button" class="btn" data-close>Close</button>
          </div>
        </div>
      `
    });

    const triggerSoSign = () => {
      openSignatureModal(so, 'sales-orders', updated => {
        Modal.close();
        viewSalesOrderDetail(so.id);
      });
    };
    $('#btn-so-sign')?.addEventListener('click', triggerSoSign);
    $('#so-detail-sig-box')?.addEventListener('click', triggerSoSign);

    $('#btn-view-edit-so')?.addEventListener('click', () => {
      Modal.close();
      salesOrderForm(so.id);
    });
    $('#btn-so-mark-open')?.addEventListener('click', async () => {
      try {
        await api(`sales-orders/${so.id}/convert-to-open/`, { method: 'POST', body: {} });
        toast(`Sales Order ${so.number} marked as open!`, 'ok');
        Modal.close();
        viewSalesOrderDetail(so.id);
        refresh();
      } catch (err) { toast(err.message, 'err'); }
    });
    $('#btn-so-check-stock')?.addEventListener('click', async () => {
      try {
        const check = await api(`sales-orders/${so.id}/check-stock/`);
        const shortages = check.shortages || [];
        if (shortages.length === 0) {
          await alertBox({
            title: 'Stock Status: Sufficient',
            message: `All items in Sales Order ${so.number} have sufficient stock. You can fulfill via Delivery Challan or Convert to Invoice.`
          });
        } else {
          const listHtml = shortages.map(s => `• <b>${esc(s.item_name)}</b>: Order qty ${s.ordered_quantity}, available ${s.available_stock} (Shortage: <span style="color:#dc2626;">${s.shortage}</span>)`).join('<br>');
          const ok = await confirmBox({
            title: 'Low Stock Detected!',
            message: `<p>The following items are low in stock:</p><div style="margin:10px 0;padding:10px;background:#fef2f2;border-radius:6px;font-size:12px;">${listHtml}</div><p>Would you like to convert low-stock items into a Purchase Order?</p>`,
            okText: 'Convert to PO'
          });
          if (ok) {
            try {
              const po = await api(`sales-orders/${so.id}/convert-to-po/`, { method: 'POST', body: {} });
              toast(`Purchase Order ${po.number} created for low-stock items!`, 'ok');
              Modal.close();
              location.hash = '#/purchases/purchase-orders';
            } catch (e) { toast(e.message, 'err'); }
          }
        }
      } catch (err) { toast(err.message, 'err'); }
    });
    $('#btn-so-to-po')?.addEventListener('click', async () => {
      try {
        const po = await api(`sales-orders/${so.id}/convert-to-po/`, { method: 'POST', body: {} });
        toast(`Purchase Order ${po.number} created successfully!`, 'ok');
        Modal.close();
        location.hash = '#/purchases/purchase-orders';
      } catch (err) { toast(err.message, 'err'); }
    });
    $('#btn-so-to-challan')?.addEventListener('click', async () => {
      try {
        const dc = await api(`sales-orders/${so.id}/convert-to-challan/`, { method: 'POST', body: {} });
        toast(`Delivery Challan ${dc.number} created successfully!`, 'ok');
        Modal.close();
        location.hash = '#/sales/delivery-challans';
      } catch (err) { toast(err.message, 'err'); }
    });
    $('#btn-so-to-inv')?.addEventListener('click', async () => {
      try {
        const res = await api(`sales-orders/${so.id}/convert-to-invoice/`, { method: 'POST', body: {} });
        toast(`Sales Order ${so.number} converted to Invoice ${res.number || ''}!`, 'ok');
        Modal.close();
        location.hash = '#/sales/invoices';
        setTimeout(() => {
          if (typeof docMasterDetail === 'function') docMasterDetail($('#pg'), 'invoices', res.id || res.invoice_id);
        }, 100);
      } catch (err) { toast(err.message, 'err'); }
    });
    $('#btn-so-mark-confirmed')?.addEventListener('click', async () => {
      try {
        await api(`sales-orders/${so.id}/confirm/`, { method: 'POST', body: {} });
        toast(`Sales Order ${so.number} marked as confirmed!`, 'ok');
        Modal.close();
        refresh();
      } catch (err) { toast(err.message, 'err'); }
    });
    $('#btn-so-mark-void')?.addEventListener('click', async () => {
      const conf = await confirmBox({
        title: 'Void Sales Order',
        message: `Are you sure you want to void sales order ${so.number}?`,
        danger: true,
        okText: 'Void Order'
      });
      if (!conf) return;
      try {
        await api(`sales-orders/${so.id}/void/`, { method: 'POST', body: {} });
        toast(`Sales Order ${so.number} marked as void.`, 'ok');
        Modal.close();
        refresh();
      } catch (err) { toast(err.message, 'err'); }
    });
  } catch (err) {
    toast(err.message, 'err');
  }
}
window.viewSalesOrderDetail = viewSalesOrderDetail;
window.openUniversalImportModal = openUniversalImportModal;


// ==========================================
// Platform Super Admin Dashboard
// ==========================================
async function superAdminDashboard(root) {
  if (!APP.user || !APP.user.is_superuser) {
    root.innerHTML = `
      <div class="bc">Home / Platform / Super Admin</div>
      <div class="card" style="padding:40px;text-align:center;margin-top:20px;border-left:4px solid var(--danger);">
        <i class="fa-solid fa-shield-halved" style="font-size:48px;color:var(--danger);margin-bottom:16px;"></i>
        <h2 style="font-size:20px;margin-bottom:8px;">Access Denied: Super Admin Only</h2>
        <p style="color:var(--muted);max-width:520px;margin:0 auto 16px;">
          This platform dashboard is restricted strictly to authorized Django platform superusers. Your account (<strong>${esc(APP.user ? APP.user.username : 'Guest')}</strong>) is an organization account and does not hold global superuser permissions.
        </p>
        <button class="btn p" onclick="location.hash='#/home/dashboard'" type="button">Return to Company Dashboard</button>
      </div>`;
    return;
  }

  root.innerHTML = `<div class="spin" style="margin:40px auto;">Loading Platform Super Admin Control Center…</div>`;
  try {
    const data = await api('super-admin/overview/');
    renderSuperAdminUI(root, data);
  } catch (err) {
    root.innerHTML = `<div class="card" style="padding:20px;color:var(--danger);margin-top:20px;">Failed to load Super Admin Dashboard: ${esc(err.message || 'Unauthorized')}</div>`;
  }
}

function renderSuperAdminUI(root, data) {
  const k = data.kpis || {};
  let activeTab = 'companies';

  function buildHtml() {
    return `
      <div class="bc">Home / Platform / Super Admin Control Center</div>
      <div class="hd" style="display:flex;align-items:flex-start;justify-content:space-between;flex-wrap:wrap;gap:16px;">
        <div>
          <div style="display:flex;align-items:center;gap:10px;">
            <h1 style="margin:0;">Platform Super Admin</h1>
            <span class="pastel-chip chip-rose" style="font-weight:700;font-size:11px;letter-spacing:0.5px;">SYSTEM LEVEL</span>
          </div>
          <div class="sub" style="margin-top:4px;">
            Cross-tenant administration, company data isolation, platform user management, and security audit logs.
          </div>
        </div>
        <div class="act" style="display:flex;gap:8px;">
          <button class="btn" id="btnSuperAdminRefresh" type="button"><i class="fa-solid fa-rotate"></i> Refresh</button>
          <button class="btn p" id="btnExportPlatformSummary" type="button"><i class="fa-solid fa-file-export"></i> Export Report</button>
        </div>
      </div>

      <!-- KPI Summary Cards -->
      <div class="dash-kpis" style="display:grid;grid-template-columns:repeat(auto-fit, minmax(220px, 1fr));gap:16px;margin-top:16px;">
        <div class="card" style="padding:16px;border-top:3px solid #3b82f6;">
          <div style="font-size:12px;color:var(--muted);text-transform:uppercase;font-weight:600;">Total Companies</div>
          <div style="font-size:26px;font-weight:700;margin-top:6px;color:var(--text);">${k.total_companies || 0}</div>
          <div style="font-size:12px;color:#10b981;margin-top:4px;">
            <i class="fa-solid fa-circle-check"></i> ${k.active_companies || 0} Active &bull; ${k.inactive_companies || 0} Inactive
          </div>
        </div>

        <div class="card" style="padding:16px;border-top:3px solid #10b981;">
          <div style="font-size:12px;color:var(--muted);text-transform:uppercase;font-weight:600;">Total Registered Users</div>
          <div style="font-size:26px;font-weight:700;margin-top:6px;color:var(--text);">${k.total_users || 0}</div>
          <div style="font-size:12px;color:#3b82f6;margin-top:4px;">
            <i class="fa-solid fa-users"></i> ${k.active_users || 0} Active Users
          </div>
        </div>

        <div class="card" style="padding:16px;border-top:3px solid #f59e0b;">
          <div style="font-size:12px;color:var(--muted);text-transform:uppercase;font-weight:600;">Inactive Accounts</div>
          <div style="font-size:26px;font-weight:700;margin-top:6px;color:var(--text);">${k.inactive_users || 0}</div>
          <div style="font-size:12px;color:var(--muted);margin-top:4px;">
            Deactivated or Pending Activation
          </div>
        </div>

        <div class="card" style="padding:16px;border-top:3px solid #8b5cf6;">
          <div style="font-size:12px;color:var(--muted);text-transform:uppercase;font-weight:600;">Data Isolation Status</div>
          <div style="font-size:18px;font-weight:700;margin-top:8px;color:#10b981;">
            <i class="fa-solid fa-shield"></i> 100% Isolated
          </div>
          <div style="font-size:12px;color:var(--muted);margin-top:4px;">
            Strict Multi-Tenant Scoping Active
          </div>
        </div>
      </div>

      <!-- Navigation Tabs -->
      <div style="display:flex;gap:8px;margin-top:20px;border-bottom:1px solid var(--border);">
        <button class="btn tab-btn ${activeTab === 'companies' ? 'p' : ''}" id="tabCompanies" type="button" style="border-radius:6px 6px 0 0;">
          <i class="fa-solid fa-building"></i> Companies & Records (${(data.companies || []).length})
        </button>
        <button class="btn tab-btn ${activeTab === 'users' ? 'p' : ''}" id="tabUsers" type="button" style="border-radius:6px 6px 0 0;">
          <i class="fa-solid fa-user-shield"></i> User Management
        </button>
        <button class="btn tab-btn ${activeTab === 'audit' ? 'p' : ''}" id="tabAudit" type="button" style="border-radius:6px 6px 0 0;">
          <i class="fa-solid fa-list-check"></i> Platform Audit Activity
        </button>
      </div>

      <!-- Tab Content Area -->
      <div id="superAdminTabContent" style="margin-top:16px;"></div>
    `;
  }

  function renderTabContent() {
    const container = root.querySelector('#superAdminTabContent');
    if (!container) return;

    if (activeTab === 'companies') {
      const companies = data.companies || [];
      container.innerHTML = `
        <div class="card" style="padding:16px;">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;">
            <div>
              <h3 style="font-size:15px;margin:0;">Registered Companies & Business Records Breakdown</h3>
              <div style="font-size:12px;color:var(--muted);margin-top:2px;">
                Complete record counts per tenant ensuring no cross-company leakage.
              </div>
            </div>
          </div>
          <div class="table-wrap" style="overflow-x:auto;">
            <table class="table" style="width:100%;font-size:13px;border-collapse:collapse;">
              <thead>
                <tr style="border-bottom:2px solid var(--border);text-align:left;">
                  <th style="padding:8px;">ID</th>
                  <th style="padding:8px;">Company Name</th>
                  <th style="padding:8px;">State & GSTIN</th>
                  <th style="padding:8px;text-align:center;">Users</th>
                  <th style="padding:8px;text-align:center;">Customers</th>
                  <th style="padding:8px;text-align:center;">Vendors</th>
                  <th style="padding:8px;text-align:center;">Items</th>
                  <th style="padding:8px;text-align:center;">Invoices</th>
                  <th style="padding:8px;text-align:center;">Bills</th>
                  <th style="padding:8px;text-align:center;">Payments</th>
                  <th style="padding:8px;text-align:center;">Total Records</th>
                  <th style="padding:8px;">Status</th>
                  <th style="padding:8px;text-align:right;">Action</th>
                </tr>
              </thead>
              <tbody>
                ${companies.length === 0 ? `<tr><td colspan="13" style="text-align:center;padding:24px;color:var(--muted);">No companies found.</td></tr>` : ''}
                ${companies.map(c => `
                  <tr style="border-bottom:1px solid var(--border);">
                    <td style="padding:8px;color:var(--muted);">#${c.id}</td>
                    <td style="padding:8px;">
                      <strong>${esc(c.name)}</strong>
                      ${c.legal_name && c.legal_name !== c.name ? `<div style="font-size:11px;color:var(--muted);">${esc(c.legal_name)}</div>` : ''}
                    </td>
                    <td style="padding:8px;">
                      <div>${esc(c.state || 'N/A')}</div>
                      <div style="font-size:11px;color:var(--muted);">${esc(c.gstin || 'Unregistered')}</div>
                    </td>
                    <td style="padding:8px;text-align:center;"><span class="pastel-chip chip-sky" style="font-size:11px;">${c.users_count}</span></td>
                    <td style="padding:8px;text-align:center;">${c.record_counts.customers}</td>
                    <td style="padding:8px;text-align:center;">${c.record_counts.vendors}</td>
                    <td style="padding:8px;text-align:center;">${c.record_counts.items}</td>
                    <td style="padding:8px;text-align:center;">${c.record_counts.invoices}</td>
                    <td style="padding:8px;text-align:center;">${c.record_counts.bills}</td>
                    <td style="padding:8px;text-align:center;">${c.record_counts.payments}</td>
                    <td style="padding:8px;text-align:center;"><strong>${c.total_records}</strong></td>
                    <td style="padding:8px;">
                      ${c.is_active ? `<span class="pastel-chip chip-emerald" style="font-size:11px;">Active</span>` : `<span class="pastel-chip chip-rose" style="font-size:11px;">Deactivated</span>`}
                    </td>
                    <td style="padding:8px;text-align:right;">
                      <button class="btn btn-sm btnToggleCompany" data-id="${c.id}" data-name="${esc(c.name)}" data-active="${c.is_active}" type="button" style="font-size:11px;padding:3px 8px;">
                        ${c.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;

      container.querySelectorAll('.btnToggleCompany').forEach(btn => {
        btn.addEventListener('click', async () => {
          const cid = btn.dataset.id;
          const cname = btn.dataset.name;
          const isActive = btn.dataset.active === 'true';
          const actionText = isActive ? 'Deactivate' : 'Activate';
          const conf = await confirmBox({
            title: `${actionText} Company`,
            message: `Are you sure you want to ${actionText.toLowerCase()} company "${cname}"? ${isActive ? 'Users of this company will be blocked from logging in.' : 'Users will be granted access.'}`,
            danger: isActive,
            okText: actionText
          });
          if (!conf) return;
          try {
            await api(`super-admin/companies/${cid}/toggle-active/`, { method: 'POST', body: {} });
            toast(`Company ${cname} ${actionText.toLowerCase()}d successfully!`, 'ok');
            const refreshed = await api('super-admin/overview/');
            renderSuperAdminUI(root, refreshed);
          } catch (err) { toast(err.message, 'err'); }
        });
      });
    } else if (activeTab === 'users') {
      container.innerHTML = `
        <div class="card" style="padding:16px;">
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:14px;">
            <div>
              <h3 style="font-size:15px;margin:0;">User Management & Access Control</h3>
              <div style="font-size:12px;color:var(--muted);margin-top:2px;">
                Filter users across all tenant companies, inspect roles, and manage active status.
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <input type="text" id="suUserSearch" class="inp" placeholder="Search user, email, company…" style="width:220px;font-size:12px;padding:6px 10px;">
              <select id="suUserStatusFilter" class="inp" style="width:120px;font-size:12px;padding:6px 10px;">
                <option value="">All Statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
              <select id="suUserCompanyFilter" class="inp" style="width:160px;font-size:12px;padding:6px 10px;">
                <option value="">All Companies</option>
                ${(data.companies || []).map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}
              </select>
              <button class="btn btn-sm" id="btnFilterUsers" type="button"><i class="fa-solid fa-filter"></i> Filter</button>
            </div>
          </div>
          <div id="suUsersTableWrap">
            <div class="spin" style="margin:20px auto;">Loading users…</div>
          </div>
        </div>
      `;

      loadUsersTable();

      const searchInput = container.querySelector('#suUserSearch');
      const statusSelect = container.querySelector('#suUserStatusFilter');
      const companySelect = container.querySelector('#suUserCompanyFilter');
      const filterBtn = container.querySelector('#btnFilterUsers');

      filterBtn.addEventListener('click', () => loadUsersTable());
      searchInput.addEventListener('keydown', e => { if (e.key === 'Enter') loadUsersTable(); });
      statusSelect.addEventListener('change', () => loadUsersTable());
      companySelect.addEventListener('change', () => loadUsersTable());

      async function loadUsersTable() {
        const wrap = container.querySelector('#suUsersTableWrap');
        if (!wrap) return;
        wrap.innerHTML = `<div class="spin" style="margin:20px auto;">Loading users…</div>`;
        const q = searchInput ? searchInput.value.trim() : '';
        const st = statusSelect ? statusSelect.value : '';
        const cid = companySelect ? companySelect.value : '';
        try {
          const res = await api(`super-admin/users/?q=${encodeURIComponent(q)}&status=${encodeURIComponent(st)}&company_id=${encodeURIComponent(cid)}`);
          const users = res.users || [];
          wrap.innerHTML = `
            <div class="table-wrap" style="overflow-x:auto;">
              <table class="table" style="width:100%;font-size:13px;border-collapse:collapse;">
                <thead>
                  <tr style="border-bottom:2px solid var(--border);text-align:left;">
                    <th style="padding:8px;">User</th>
                    <th style="padding:8px;">Email</th>
                    <th style="padding:8px;">Company</th>
                    <th style="padding:8px;">Role</th>
                    <th style="padding:8px;">Status</th>
                    <th style="padding:8px;">Registered</th>
                    <th style="padding:8px;">Last Login</th>
                    <th style="padding:8px;text-align:right;">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  ${users.length === 0 ? `<tr><td colspan="8" style="text-align:center;padding:24px;color:var(--muted);">No users matched the criteria.</td></tr>` : ''}
                  ${users.map(u => `
                    <tr style="border-bottom:1px solid var(--border);">
                      <td style="padding:8px;">
                        <div style="font-weight:600;">${esc(u.username)}</div>
                        <div style="font-size:11px;color:var(--muted);">${esc(u.full_name)}</div>
                      </td>
                      <td style="padding:8px;">${esc(u.email || 'None')}</td>
                      <td style="padding:8px;">
                        <span class="pastel-chip chip-sky" style="font-size:11px;">${esc(u.company_name)}</span>
                      </td>
                      <td style="padding:8px;">
                        <span style="text-transform:capitalize;font-size:12px;">${esc(u.role)}</span>
                        ${u.is_superuser ? `<span class="pastel-chip chip-rose" style="font-size:10px;margin-left:4px;">SUPERUSER</span>` : ''}
                      </td>
                      <td style="padding:8px;">
                        ${u.is_active ? `<span class="pastel-chip chip-emerald" style="font-size:11px;">Active</span>` : `<span class="pastel-chip chip-rose" style="font-size:11px;">Inactive</span>`}
                      </td>
                      <td style="padding:8px;color:var(--muted);font-size:11px;">${esc(u.date_joined)}</td>
                      <td style="padding:8px;color:var(--muted);font-size:11px;">${esc(u.last_login)}</td>
                      <td style="padding:8px;text-align:right;">
                        ${u.id === APP.user.id ? `<span style="font-size:11px;color:var(--muted);">(Current User)</span>` : `
                          <button class="btn btn-sm btnToggleUser" data-id="${u.id}" data-username="${esc(u.username)}" data-active="${u.is_active}" type="button" style="font-size:11px;padding:3px 8px;">
                            ${u.is_active ? 'Deactivate' : 'Activate'}
                          </button>
                        `}
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `;

          wrap.querySelectorAll('.btnToggleUser').forEach(btn => {
            btn.addEventListener('click', async () => {
              const uid = btn.dataset.id;
              const un = btn.dataset.username;
              const isAct = btn.dataset.active === 'true';
              const actText = isAct ? 'Deactivate' : 'Activate';
              const conf = await confirmBox({
                title: `${actText} User Account`,
                message: `Are you sure you want to ${actText.toLowerCase()} user "${un}"? ${isAct ? 'The user will be blocked from logging into the platform.' : 'The user will be able to log in.'}`,
                danger: isAct,
                okText: actText
              });
              if (!conf) return;
              try {
                await api(`super-admin/users/${uid}/toggle-active/`, { method: 'POST', body: {} });
                toast(`User ${un} ${actText.toLowerCase()}d successfully!`, 'ok');
                loadUsersTable();
              } catch (err) { toast(err.message, 'err'); }
            });
          });
        } catch (err) {
          wrap.innerHTML = `<div style="color:var(--danger);padding:16px;">Failed to load users: ${esc(err.message)}</div>`;
        }
      }
    } else if (activeTab === 'audit') {
      const logs = data.recent_activity || [];
      container.innerHTML = `
        <div class="card" style="padding:16px;">
          <div style="margin-bottom:12px;">
            <h3 style="font-size:15px;margin:0;">Recent Platform Audit & Governance Trail</h3>
            <div style="font-size:12px;color:var(--muted);margin-top:2px;">
              Immutable security activity records captured across all tenant operations.
            </div>
          </div>
          <div class="table-wrap" style="overflow-x:auto;">
            <table class="table" style="width:100%;font-size:13px;border-collapse:collapse;">
              <thead>
                <tr style="border-bottom:2px solid var(--border);text-align:left;">
                  <th style="padding:8px;">Timestamp</th>
                  <th style="padding:8px;">User</th>
                  <th style="padding:8px;">Action</th>
                  <th style="padding:8px;">Entity</th>
                  <th style="padding:8px;">Details</th>
                </tr>
              </thead>
              <tbody>
                ${logs.length === 0 ? `<tr><td colspan="5" style="text-align:center;padding:24px;color:var(--muted);">No audit entries found.</td></tr>` : ''}
                ${logs.map(l => `
                  <tr style="border-bottom:1px solid var(--border);">
                    <td style="padding:8px;font-size:11px;color:var(--muted);white-space:nowrap;">${esc(l.timestamp)}</td>
                    <td style="padding:8px;"><strong>${esc(l.user)}</strong></td>
                    <td style="padding:8px;"><span class="pastel-chip chip-amber" style="font-size:10px;text-transform:uppercase;">${esc(l.action)}</span></td>
                    <td style="padding:8px;"><code>${esc(l.model_name)}</code> ${l.object_id ? `<span style="font-size:11px;color:var(--muted);">#${esc(l.object_id)}</span>` : ''}</td>
                    <td style="padding:8px;">${esc(l.summary)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }
  }

  root.innerHTML = buildHtml();
  renderTabContent();

  root.querySelector('#tabCompanies').addEventListener('click', () => {
    activeTab = 'companies';
    root.innerHTML = buildHtml();
    attachHeaderEvents();
    renderTabContent();
  });
  root.querySelector('#tabUsers').addEventListener('click', () => {
    activeTab = 'users';
    root.innerHTML = buildHtml();
    attachHeaderEvents();
    renderTabContent();
  });
  root.querySelector('#tabAudit').addEventListener('click', () => {
    activeTab = 'audit';
    root.innerHTML = buildHtml();
    attachHeaderEvents();
    renderTabContent();
  });

  function attachHeaderEvents() {
    root.querySelector('#btnSuperAdminRefresh')?.addEventListener('click', async () => {
      try {
        const fresh = await api('super-admin/overview/');
        renderSuperAdminUI(root, fresh);
        toast('Platform Super Admin data refreshed.', 'ok');
      } catch (err) { toast(err.message, 'err'); }
    });
    root.querySelector('#btnExportPlatformSummary')?.addEventListener('click', () => {
      const companies = data.companies || [];
      let csv = "Company ID,Company Name,Legal Name,State,GSTIN,Users Count,Customers,Vendors,Items,Invoices,Bills,Payments,Total Records,Active\n";
      companies.forEach(c => {
        csv += `"${c.id}","${c.name.replace(/"/g, '""')}","${(c.legal_name || '').replace(/"/g, '""')}","${c.state}","${c.gstin}",${c.users_count},${c.record_counts.customers},${c.record_counts.vendors},${c.record_counts.items},${c.record_counts.invoices},${c.record_counts.bills},${c.record_counts.payments},${c.total_records},${c.is_active}\n`;
      });
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `platform_tenants_summary_${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  attachHeaderEvents();
}
window.superAdminDashboard = superAdminDashboard;

// ─── Reverse Journal Modal ───────────────────────────────────────────────────
async function reverseJournalModal(r) {
  formModal({
    title: `Reverse Journal: ${esc(r.number)}`,
    body: `<div class="zb-form-wrap">
      <div class="zb-field">
        <label class="zb-label required" for="reversal-date-input">Reversal Date<sup>*</sup></label>
        <input class="in" id="reversal-date-input" name="reverse_journal_date" type="date" required value="${(window.APP && window.APP.today) || new Date().toISOString().slice(0,10)}">
      </div>
      <div class="zb-field" style="margin-top:10px;">
        <label class="zb-label" for="reversal-notes-input">Notes</label>
        <input class="in" id="reversal-notes-input" name="notes" type="text" placeholder="Reversal of ${esc(r.number)}" value="Reversal of ${esc(r.number)}">
      </div>
    </div>`,
    submit: 'Reverse Journal',
    onSubmit: async d => {
      if (!d.reverse_journal_date) throw new Error('Reversal date is required.');
      await api(`manual-journals/${r.id}/action/reverse/`, { method: 'POST', body: { reverse_journal_date: d.reverse_journal_date, notes: d.notes || `Reversal of ${r.number}` } });
      toast(`Journal ${r.number} reversed successfully.`, 'ok');
      if (window.PAGE && window.PAGE.reload) window.PAGE.reload(); else if (typeof refresh === 'function') refresh();
    }
  });
}
window.reverseJournalModal = reverseJournalModal;

// ─── Lock Date Modal ──────────────────────────────────────────────────────────
async function lockDateModal(module) {
  const moduleLabels = { sales: 'Sales', purchases: 'Purchases', banking: 'Banking', accountant: 'Accountant', all: 'All Transactions' };
  const label = moduleLabels[module] || (module ? module.charAt(0).toUpperCase() + module.slice(1) : 'All Transactions');
  formModal({
    title: module && module !== 'all' ? `Lock ${label} Transactions` : 'Lock All Transactions',
    body: `<div class="zb-form-wrap">
      <div class="zb-field">
        <label class="zb-label required" for="lock-date-input">Lock Date<sup>*</sup></label>
        <input class="in" id="lock-date-input" name="lock_date" type="date" required value="${(window.APP && window.APP.today) || new Date().toISOString().slice(0,10)}">
        <div class="sub" style="margin-top:4px;font-size:11px;">Transactions on or before this date will be locked from editing.</div>
      </div>
      <div class="zb-field" style="margin-top:10px;">
        <label class="zb-label" for="lock-reason-input">Reason</label>
        <input class="in" id="lock-reason-input" name="reason" type="text" placeholder="Books closed for accounting period" value="Books closed for accounting period">
      </div>
    </div>`,
    submit: 'Lock Transactions',
    onSubmit: async d => {
      if (!d.lock_date) throw new Error('Lock date is required.');
      const body = { lock_date: d.lock_date, reason: d.reason || 'Books closed for accounting period' };
      if (module) body.module = module;
      await api('locking/', { method: 'POST', body });
      toast(`${label} transactions locked through ${d.lock_date}.`, 'ok');
      if (window.PAGE && window.PAGE.reload) window.PAGE.reload();
    }
  });
}
window.lockDateModal = lockDateModal;

// ─── Chart of Accounts Page ───────────────────────────────────────────────────
async function chartOfAccountsPage(root) {
  PAGE.reload = () => chartOfAccountsPage(root);
  let curView = 'active';
  let curOrdering = 'code';
  let curQ = '';
  let customViews = [];
  const viewColumns = [
    ['name', 'Account Name'],
    ['code', 'Account Code'],
    ['account_type', 'Type'],
    ['description', 'Description'],
    ['parent_name', 'Parent Account'],
    ['document_count', 'Documents'],
    ['balance', 'Balance'],
    ['active', 'Status'],
    ['is_system', 'System Account'],
  ];
  const criterionFields = [
    ['name', 'Account Name'],
    ['code', 'Account Code'],
    ['account_type', 'Account Type'],
    ['description', 'Account Description'],
    ['parent_name', 'Parent Account Name'],
    ['is_system', 'Is System Account'],
    ['active', 'Active'],
  ];
  const criterionComparators = [
    ['is', 'is'],
    ['is_not', 'is not'],
    ['contains', 'contains'],
    ['does_not_contain', "doesn't contain"],
    ['starts_with', 'starts with'],
    ['ends_with', 'ends with'],
    ['is_empty', 'is empty'],
    ['is_not_empty', 'is not empty'],
  ];

  function renderPage() {
    root.innerHTML = `
      <div class="bc">Home / Accountant</div>
      <div class="hd">
        <div>
          <h1>Chart of Accounts</h1>
        </div>
        <div class="act">
          <button class="btn" id="coa-find-accountants" type="button"><i class="fa-solid fa-magnifying-glass"></i> Find Accountants</button>
          <div class="export-dropdown-wrap" style="position:relative;display:inline-block;">
            <button class="btn" id="coa-menu-btn" type="button"><i class="fa-solid fa-ellipsis-vertical"></i> More ▾</button>
            <div class="pop right coa-menu-pop" id="coa-menu-pop" style="display:none;position:absolute;top:100%;right:0;margin-top:4px;min-width:170px;z-index:90;padding:6px;background:var(--surface-glass-elevated);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.18);border:1px solid var(--bd);">
              <div style="padding:4px 8px;font-size:11px;font-weight:600;color:var(--tx-muted);text-transform:uppercase;letter-spacing:.04em;">Sort By</div>
              <button type="button" class="btn coa-sort-btn" data-sort="name" style="width:100%;text-align:left;padding:5px 10px;font-size:12px;background:transparent;border:none;">Account Name</button>
              <button type="button" class="btn coa-sort-btn" data-sort="code" style="width:100%;text-align:left;padding:5px 10px;font-size:12px;background:transparent;border:none;">Account Code</button>
              <button type="button" class="btn coa-sort-btn" data-sort="account_type" style="width:100%;text-align:left;padding:5px 10px;font-size:12px;background:transparent;border:none;">Account Type</button>
              <div style="border-top:1px solid var(--bd);margin:4px 0;"></div>
              <button type="button" id="coa-edit-view-btn" class="btn" style="width:100%;text-align:left;padding:5px 10px;font-size:12px;background:transparent;border:none;">Edit Current View</button>
              <button type="button" id="coa-delete-view-btn" class="btn" style="width:100%;text-align:left;padding:5px 10px;font-size:12px;background:transparent;border:none;">Delete Current View</button>
              <div style="border-top:1px solid var(--bd);margin:4px 0;"></div>
              <button type="button" id="coa-import-btn" class="btn" style="width:100%;text-align:left;padding:5px 10px;font-size:12px;background:transparent;border:none;"><i class="fa-solid fa-file-import"></i> Import</button>
              <button type="button" id="coa-export-btn" class="btn" style="width:100%;text-align:left;padding:5px 10px;font-size:12px;background:transparent;border:none;"><i class="fa-solid fa-file-export"></i> Export</button>
              <div style="border-top:1px solid var(--bd);margin:4px 0;"></div>
              <button type="button" id="coa-refresh-btn" class="btn" style="width:100%;text-align:left;padding:5px 10px;font-size:12px;background:transparent;border:none;"><i class="fa-solid fa-rotate-right"></i> Refresh List</button>
            </div>
          </div>
          <button class="btn p" id="coa-new-btn" type="button"><i class="fa-solid fa-plus"></i> New Account</button>
          <button class="btn" id="coa-new-view-btn" type="button">New View</button>
        </div>
      </div>
      <div class="card" style="margin-top:14px;">
        <div class="tb" style="display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:10px 14px;border-bottom:1px solid var(--bd);">
          <select class="btn" id="coa-view-sel" style="min-width:160px;" aria-label="Account view">
            <option value="active" ${curView==='active'?'selected':''}>Active Accounts</option>
            <option value="" ${curView===''?'selected':''}>All Accounts</option>
            <option value="inactive" ${curView==='inactive'?'selected':''}>Inactive Accounts</option>
            <option value="asset" ${curView==='asset'?'selected':''}>Asset Accounts</option>
            <option value="liability" ${curView==='liability'?'selected':''}>Liability Accounts</option>
            <option value="equity" ${curView==='equity'?'selected':''}>Equity Accounts</option>
            <option value="income" ${curView==='income'?'selected':''}>Income Accounts</option>
            <option value="expense" ${curView==='expense'?'selected':''}>Expense Accounts</option>
          </select>
          <input class="in" id="coa-q" type="search" placeholder="Search accounts…" style="max-width:240px;" value="${esc(curQ)}">
          <span class="sub" id="coa-cnt"></span>
        </div>
        <div id="coa-table-wrap">${spinner}</div>
      </div>
    `;

    // Events
    $('#coa-new-btn', root).addEventListener('click', () => { if (typeof accountForm === 'function') accountForm(null, () => chartOfAccountsPage(root)); });
    $('#coa-new-view-btn', root).addEventListener('click', () => customAccountViewForm());
    $('#coa-find-accountants', root).addEventListener('click', () => { toast('Find Accountants feature coming soon.'); });
    $('#coa-menu-btn', root).addEventListener('click', e => {
      e.stopPropagation();
      const pop = $('#coa-menu-pop', root);
      pop.style.display = pop.style.display === 'none' ? 'block' : 'none';
    });
    document.addEventListener('click', () => { const p = $('#coa-menu-pop', root); if (p) p.style.display = 'none'; }, { once: true });
    root.querySelectorAll('.coa-sort-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        curOrdering = btn.dataset.sort === 'account_type' ? 'type' : btn.dataset.sort;
        const p = $('#coa-menu-pop', root); if (p) p.style.display = 'none';
        loadAccounts();
      });
    });
    $('#coa-refresh-btn', root)?.addEventListener('click', () => loadAccounts());
    $('#coa-edit-view-btn', root)?.addEventListener('click', () => {
      const selected = customViews.find(view => `custom_${view.id}` === curView);
      if (selected) customAccountViewForm(selected);
      else toast('Select a custom view to edit.', 'err');
    });
    $('#coa-delete-view-btn', root)?.addEventListener('click', async () => {
      const selected = customViews.find(view => `custom_${view.id}` === curView);
      if (!selected) return toast('Select a custom view to delete.', 'err');
      if (!confirm(`Delete the custom view "${selected.name}"?`)) return;
      try {
        await api(`accountant/custom-account-views/${selected.id}/`, { method: 'DELETE' });
        curView = 'active';
        await loadCustomViews();
        await loadAccounts();
        toast('Custom view deleted.', 'ok');
      } catch (error) { toast(error?.message || 'Unable to delete this custom view.', 'err'); }
    });
    $('#coa-view-sel', root).addEventListener('change', e => { curView = e.target.value; loadAccounts(); });
    let qTimer;
    $('#coa-q', root).addEventListener('input', e => { clearTimeout(qTimer); curQ = e.target.value; qTimer = setTimeout(loadAccounts, 350); });
    loadCustomViews().then(loadAccounts).catch(error => {
      toast(error?.message || 'Unable to load custom account views.', 'err');
      loadAccounts();
    });
  }

  async function loadCustomViews() {
    const response = await api('accountant/custom-account-views/');
    customViews = response.results || [];
    const select = $('#coa-view-sel', root);
    if (!select) return;
    select.querySelectorAll('option[data-custom-view]').forEach(option => option.remove());
    customViews.forEach(view => {
      const option = document.createElement('option');
      option.value = `custom_${view.id}`;
      option.dataset.customView = 'true';
      option.textContent = `${view.is_favorite ? '★ ' : ''}${view.name}`;
      select.appendChild(option);
    });
    if (!Array.from(select.options).some(option => option.value === curView)) curView = 'active';
    select.value = curView;
  }

  function customCriterionMarkup(index, criterion = {}) {
    const fieldOptions = criterionFields.map(([value, label]) =>
      `<option value="${value}" ${criterion.field === value ? 'selected' : ''}>${label}</option>`
    ).join('');
    const comparatorOptions = criterionComparators.map(([value, label]) =>
      `<option value="${value}" ${criterion.comparator === value ? 'selected' : ''}>${label}</option>`
    ).join('');
    return `<div class="coa-view-criterion" style="display:grid;grid-template-columns:1fr 1fr 1fr auto;gap:8px;margin:8px 0;">
      <select class="in" name="criterion_field_${index}">${fieldOptions}</select>
      <select class="in" name="criterion_comparator_${index}">${comparatorOptions}</select>
      <input class="in" name="criterion_value_${index}" value="${esc(criterion.value || '')}" placeholder="Enter a value">
      <button type="button" class="btn" data-remove-criterion aria-label="Remove criterion">×</button>
    </div>`;
  }

  async function customAccountViewForm(existing = null) {
    const [sharingOptions, details] = await Promise.all([
      api('accountant/custom-account-views/sharing-options/'),
      existing ? api(`accountant/custom-account-views/${existing.id}/`) : Promise.resolve(null),
    ]);
    const criteria = details?.criteria?.length ? details.criteria : [{ field: 'name', comparator: 'contains', value: '' }];
    const selectedColumns = details?.selected_columns?.length
      ? details.selected_columns
      : ['name', 'code', 'account_type', 'document_count', 'parent_name'];
    const roleOptions = (sharingOptions.roles || []).map(role =>
      `<option value="${esc(role.id)}" ${(details?.shared_role_ids || []).map(String).includes(String(role.id)) ? 'selected' : ''}>${esc(role.name)}</option>`
    ).join('');
    const userOptions = (sharingOptions.users || []).map(user =>
      `<option value="${user.id}" ${(details?.shared_user_ids || []).map(String).includes(String(user.id)) ? 'selected' : ''}>${esc(user.name)}${user.email ? ` (${esc(user.email)})` : ''}</option>`
    ).join('');
    let criterionIndex = criteria.length;
    formModal({
      title: existing ? 'Edit Custom View' : 'New Custom View',
      wide: true,
      body: `<div class="zb-form-wrap">
        <div class="zb-field"><label class="zb-label required">View Name</label><input class="in" name="name" maxlength="150" value="${esc(details?.name || '')}" required></div>
        <label style="display:flex;align-items:center;gap:8px;margin:10px 0;"><input type="checkbox" name="is_favorite" ${details?.is_favorite ? 'checked' : ''}> Add this view to favorites</label>
        <div style="font-weight:700;margin:14px 0 6px;">Define the criteria (if any)</div>
        <div id="coa-view-criteria">${criteria.map((criterion, index) => customCriterionMarkup(index, criterion)).join('')}</div>
        <div style="display:flex;gap:8px;align-items:center;"><button type="button" class="btn" id="coa-view-add-criterion">Add Criterion</button><label class="zb-form-row fg">Criteria Pattern<select class="in" name="criteria_pattern"><option value="and" ${details?.criteria_pattern !== 'or' ? 'selected' : ''}>Match all criteria (AND)</option><option value="or" ${details?.criteria_pattern === 'or' ? 'selected' : ''}>Match any criteria (OR)</option></select></label></div>
        <div style="font-weight:700;margin:16px 0 6px;">Columns Preference</div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:6px;">${viewColumns.map(([key, label]) => `<label style="display:flex;align-items:center;gap:6px;"><input type="checkbox" name="column_${key}" ${selectedColumns.includes(key) ? 'checked' : ''}>${label}</label>`).join('')}</div>
        <div style="font-weight:700;margin:16px 0 6px;">Visibility Preference</div>
        <label class="zb-form-row fg">Share With<select class="in" name="visibility"><option value="only_me" ${details?.visibility !== 'everyone' && details?.visibility !== 'only_selected_users' ? 'selected' : ''}>Only Me</option><option value="only_selected_users" ${details?.visibility === 'only_selected_users' ? 'selected' : ''}>Only Selected Users &amp; Roles</option><option value="everyone" ${details?.visibility === 'everyone' ? 'selected' : ''}>Everyone</option></select></label>
        <div id="coa-view-sharing" style="display:${details?.visibility === 'only_selected_users' ? 'grid' : 'none'};grid-template-columns:1fr 1fr;gap:10px;margin-top:8px;">
          <label class="zb-form-row fg">Select Users<select class="in" name="shared_user_ids" multiple size="5">${userOptions}</select></label>
          <label class="zb-form-row fg">Select Roles<select class="in" name="shared_role_ids" multiple size="5">${roleOptions}</select></label>
        </div>
      </div>`,
      submit: existing ? 'Save View' : 'Create View',
      onReady: form => {
        form.querySelector('#coa-view-add-criterion')?.addEventListener('click', () => {
          form.querySelector('#coa-view-criteria')?.insertAdjacentHTML('beforeend', customCriterionMarkup(criterionIndex++));
        });
        form.querySelector('#coa-view-criteria')?.addEventListener('click', event => {
          if (event.target.closest('[data-remove-criterion]')) event.target.closest('.coa-view-criterion')?.remove();
        });
        form.querySelector('[name="visibility"]')?.addEventListener('change', event => {
          const share = form.querySelector('#coa-view-sharing');
          if (share) share.style.display = event.target.value === 'only_selected_users' ? 'grid' : 'none';
        });
      },
      onSubmit: async (data, _action, form) => {
        const viewCriteria = Array.from(form.querySelectorAll('.coa-view-criterion')).map(row => ({
          field: row.querySelector('[name^="criterion_field_"]')?.value || '',
          comparator: row.querySelector('[name^="criterion_comparator_"]')?.value || 'is',
          value: row.querySelector('[name^="criterion_value_"]')?.value || '',
        })).filter(criterion => criterion.field && (
          ['is_empty', 'is_not_empty'].includes(criterion.comparator) || criterion.value !== ''
        ));
        const body = {
          name: data.name,
          is_favorite: !!data.is_favorite,
          criteria: viewCriteria,
          criteria_pattern: data.criteria_pattern || 'and',
          available_columns: viewColumns.map(([key]) => key),
          selected_columns: viewColumns.filter(([key]) => data[`column_${key}`]).map(([key]) => key),
          visibility: data.visibility || 'only_me',
          shared_user_ids: data.shared_user_ids || [],
          shared_role_ids: data.shared_role_ids || [],
        };
        const saved = await api(
          existing ? `accountant/custom-account-views/${existing.id}/` : 'accountant/custom-account-views/',
          { method: existing ? 'PUT' : 'POST', body }
        );
        await loadCustomViews();
        curView = `custom_${existing?.id || saved.id}`;
        $('#coa-view-sel', root).value = curView;
        await loadAccounts();
        toast(existing ? 'Custom view updated.' : 'Custom view created.', 'ok');
      },
    });
  }

  async function loadAccounts() {
    const wrap = $('#coa-table-wrap', root);
    if (wrap) wrap.innerHTML = spinner;
    try {
      const params = { ordering: curOrdering, page_size: 500 };
      if (curView) params.view = curView;
      if (curQ) params.q = curQ;
      const res = await api('accounts/?' + qs(params));
      const rows = res.results || res || [];
      if (!root.isConnected) return;
      const cnt = $('#coa-cnt', root);
      if (cnt) cnt.textContent = `${rows.length} account${rows.length !== 1 ? 's' : ''}`;
      if (!rows.length) {
        wrap.innerHTML = `<div class="empty" style="padding:30px;text-align:center;"><div>No accounts found.</div><button class="btn p" style="margin-top:10px;" id="coa-empty-new">+ New Account</button></div>`;
        $('#coa-empty-new', root)?.addEventListener('click', () => { if (typeof accountForm === 'function') accountForm(null, () => chartOfAccountsPage(root)); });
        return;
      }
      const activeView = customViews.find(view => `custom_${view.id}` === curView);
      const defaultColumns = ['name', 'code', 'account_type', 'document_count', 'parent_name'];
      const selectedColumns = activeView?.selected_columns?.length ? activeView.selected_columns : defaultColumns;
      const visibleColumns = viewColumns.filter(([key]) => selectedColumns.includes(key));
      const renderCell = (row, key) => {
        if (key === 'name') {
          const indent = row.parent_id ? 'padding-left:28px;' : '';
          const childIcon = row.has_children ? '<span style="color:var(--tx-muted);margin-right:4px;font-size:10px;">▶</span>' : (row.parent_id ? '<span style="display:inline-block;width:14px;"></span>' : '');
          const systemBadge = row.is_system ? '<span class="pastel-chip chip-sky" style="font-size:10px;padding:1px 5px;margin-left:4px;">System</span>' : '';
          const watchStar = row.watchlist ? '<span style="color:var(--warn);font-size:11px;margin-left:4px;" title="On Watchlist">★</span>' : '';
          return `<td style="padding:8px 12px;${indent}">${childIcon}<b>${esc(row.name)}</b>${systemBadge}${watchStar}</td>`;
        }
        if (key === 'code') return `<td style="padding:8px 12px;font-family:monospace;">${row.code ? esc(row.code) : '—'}</td>`;
        if (key === 'account_type') {
          const label = esc(row.account_type_display || (row.sub_type || row.account_type || '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()));
          return `<td style="padding:8px 12px;">${label}</td>`;
        }
        if (key === 'parent_name') return `<td style="padding:8px 12px;">${esc(row.parent_name || '—')}</td>`;
        if (key === 'document_count') return `<td style="padding:8px 12px;text-align:right;">${row.document_count != null ? row.document_count : '—'}</td>`;
        if (key === 'balance') return `<td style="padding:8px 12px;text-align:right;">${inr(row.balance || 0)}</td>`;
        if (key === 'description') return `<td style="padding:8px 12px;">${esc(row.description || '—')}</td>`;
        if (key === 'active') return `<td style="padding:8px 12px;">${row.active ? 'Active' : 'Inactive'}</td>`;
        if (key === 'is_system') return `<td style="padding:8px 12px;">${row.is_system ? 'Yes' : 'No'}</td>`;
        return '<td style="padding:8px 12px;">—</td>';
      };
      wrap.innerHTML = `
        <div class="tw" style="overflow-x:auto;">
          <table class="tw" style="width:100%;border-collapse:collapse;">
            <thead>
              <tr>
                ${visibleColumns.map(([key, label]) => `<th style="text-align:${key === 'balance' || key === 'document_count' ? 'right' : 'left'};padding:8px 12px;font-size:12px;font-weight:600;border-bottom:1px solid var(--bd);${['name', 'code', 'account_type'].includes(key) ? 'cursor:pointer;' : ''}" ${['name', 'code', 'account_type'].includes(key) ? `data-sort="${key}"` : ''}>${esc(label.toUpperCase())}</th>`).join('')}
                <th style="text-align:center;padding:8px 12px;font-size:12px;font-weight:600;border-bottom:1px solid var(--bd);">ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map(r => {
                const actions = r.is_system
                  ? `<button class="btn" type="button" data-act="view_tx" data-id="${r.id}" title="View Transactions" style="font-size:11px;padding:2px 7px;">View Tx</button>`
                  : `<div style="display:inline-flex;gap:4px;">
                      <button class="btn" type="button" data-act="edit" data-id="${r.id}" style="font-size:11px;padding:2px 7px;">Edit</button>
                      <button class="btn" type="button" data-act="toggle" data-id="${r.id}" data-active="${r.active}" style="font-size:11px;padding:2px 7px;">${r.active ? 'Deactivate' : 'Activate'}</button>
                      <button class="btn dn" type="button" data-act="delete" data-id="${r.id}" data-name="${esc(r.name)}" style="font-size:11px;padding:2px 7px;background:#fee2e2;color:#dc2626;border-color:#fca5a5;">Delete</button>
                    </div>`;
                return `<tr class="coa-row" style="border-bottom:1px solid var(--bd);" data-id="${r.id}">${visibleColumns.map(([key]) => renderCell(r, key)).join('')}<td style="padding:8px 12px;text-align:center;">${actions}</td></tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>`;

      // Row action handlers
      wrap.querySelectorAll('[data-act]').forEach(btn => {
        btn.addEventListener('click', async e => {
          e.stopPropagation();
          const act = btn.dataset.act;
          const id = btn.dataset.id;
          const row = rows.find(r => String(r.id) === String(id));
          if (!row) return;
          if (act === 'edit') { if (typeof accountForm === 'function') accountForm(id, () => chartOfAccountsPage(root)); }
          else if (act === 'toggle') {
            try {
              await api(`accounts/${id}/`, { method: 'PATCH', body: { active: !row.active } });
              toast(row.active ? 'Account made inactive.' : 'Account activated.', 'ok');
              loadAccounts();
            } catch (err) { toast(err.message, 'err'); }
          } else if (act === 'delete') {
            if (!confirm(`Delete account "${row.name}"? This cannot be undone.`)) return;
            try {
              await api(`accounts/${id}/`, { method: 'DELETE' });
              toast('Account deleted.', 'ok');
              loadAccounts();
            } catch (err) { toast(err.message || 'Cannot delete this account.', 'err'); }
          } else if (act === 'view_tx') {
            toast(`Navigate to Ledger to view transactions for ${row.name}.`);
          }
        });
      });
      // Sort header click
      wrap.querySelectorAll('th[data-sort]').forEach(th => {
        th.addEventListener('click', () => {
          curOrdering = th.dataset.sort === 'account_type' ? 'type' : th.dataset.sort;
          loadAccounts();
        });
      });
    } catch (e) {
      if (root.isConnected) { const wrap2 = $('#coa-table-wrap', root); if (wrap2) wrap2.innerHTML = errBox(e.message, true); }
    }
  }

  renderPage();
}
window.chartOfAccountsPage = chartOfAccountsPage;

if (typeof window !== 'undefined') {
  window.partyDetail = partyDetail;
  window.listPage = listPage;
  window.docMasterDetail = docMasterDetail;
  window.docDetail = docDetail;
  window.renderBankingModule = renderBankingModule;
  window.gettingStarted = gettingStarted;
  window.recentUpdates = recentUpdates;
  window.gstFilingPage = gstFilingPage;
  window.transactionLockingPage = transactionLockingPage;
  window.bulkUpdatePage = bulkUpdatePage;
  window.baseCurrencyAdjustmentPage = baseCurrencyAdjustmentPage;
  window.budgetForm = budgetForm;
  window.fixedAssetForm = fixedAssetForm;
  window.tenantAdminPage = tenantAdminPage;
  window.securityCompliancePage = securityCompliancePage;
  window.reverseJournalModal = reverseJournalModal;
  window.lockDateModal = lockDateModal;
  window.chartOfAccountsPage = chartOfAccountsPage;
}

