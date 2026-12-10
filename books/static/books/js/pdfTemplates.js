const PDF_TEMPLATE_MODULES = [
  { key: 'quotes', label: 'Quotes' },
  { key: 'sales-orders', label: 'Sales Orders' },
  { key: 'invoices', label: 'Invoices' },
  { key: 'recurring-invoices', label: 'Recurring Invoices' },
  { key: 'retainer-invoices', label: 'Retainer Invoices' },
  { key: 'delivery-challans', label: 'Delivery Challans' },
  { key: 'credit-notes', label: 'Credit Notes' },
  { key: 'purchase-orders', label: 'Purchase Orders' },
  { key: 'bills', label: 'Bills' },
  { key: 'expenses', label: 'Expenses' },
  { key: 'payments-received', label: 'Payments Received' },
  { key: 'payments-made', label: 'Payments Made' },
  { key: 'vendor-credits', label: 'Vendor Credits' },
  { key: 'customer-statements', label: 'Customer Statements' }
];

const PDF_TEMPLATE_UI_MODULES = PDF_TEMPLATE_MODULES.filter(item => item.key !== 'expenses');

const PDF_TEMPLATE_CATEGORIES = [
  ['professional', 'Professional'],
  ['modern', 'Modern'],
  ['accounting', 'Accounting'],
  ['premium', 'Premium'],
  ['simple', 'Simple']
];

const PDF_TEMPLATE_SECTIONS = [
  ['company', 'Company Header'],
  ['document', 'Document Details'],
  ['party', 'Customer / Vendor'],
  ['items', 'Items Table'],
  ['totals', 'Totals'],
  ['custom_fields', 'Custom Fields'],
  ['notes', 'Notes'],
  ['terms', 'Terms & Conditions'],
  ['signature', 'Signature'],
  ['tracking', 'Advanced Tracking Details'],
  ['annexure', 'Annexure']
];

const PDF_TEMPLATE_COLUMNS = [
  ['item_number', 'Item Number'],
  ['description', 'Description'],
  ['hsn_sac', 'HSN/SAC'],
  ['quantity', 'Quantity'],
  ['unit', 'Unit'],
  ['rate', 'Rate'],
  ['discount', 'Discount'],
  ['tax', 'Tax'],
  ['total', 'Amount']
];

const PDF_TEMPLATE_CANVAS_ELEMENTS = [
  ['logo', 'Company logo', 'LOGO', 6, 4.5, 16, 7.5, 'left', 9, false],
  ['company_name', 'Company name', 'Company name', 25, 4.5, 69, 3.5, 'left', 12, true],
  ['company_details', 'Company address and contact', 'Address · Phone · Email', 25, 8.2, 69, 7, 'left', 8, false],
  ['header_text', 'Header text', 'Header text', 6, 14, 86, 2.5, 'left', 8, false],
  ['document_title', 'Document title', 'Document title', 6, 18, 50, 4, 'left', 16, true],
  ['document_number', 'Document number', 'Document number', 6, 23, 40, 2.5, 'left', 9, false],
  ['document_date', 'Document date and status', 'Date · Due date · Status', 60, 23, 34, 4.5, 'right', 9, false],
  ['customer_vendor', 'Customer or vendor', 'Customer / Vendor', 6, 29, 40, 3, 'left', 10, true],
  ['billing_address', 'Billing address', 'Billing address', 6, 33, 40, 8, 'left', 8, false],
  ['shipping_address', 'Shipping address', 'Shipping address', 52, 33, 40, 8, 'left', 8, false],
  ['party_contact', 'Customer/vendor contact', 'Email · Phone · GSTIN', 6, 42, 86, 2.5, 'left', 8, false],
  ['items_table', 'Items table', 'Items table · Qty · Rate · Tax · Amount', 6, 47, 88, 20, 'left', 8, false],
  ['payment_details', 'Payment details', 'Payment details', 6, 69, 42, 6, 'left', 8, false],
  ['sales_order_discount_summary', 'Sales Order discount summary', 'Subtotal · Discount · TCS', 6, 69, 42, 6, 'left', 8, false],
  ['custom_fields', 'Custom fields', 'Custom fields', 6, 76, 42, 5, 'left', 8, false],
  ['custom_text', 'Custom text', 'Custom text', 6, 82, 42, 4, 'left', 8, false],
  ['notes', 'Notes', 'Notes', 6, 86, 42, 3.5, 'left', 8, false],
  ['terms', 'Terms and conditions', 'Terms and conditions', 6, 90, 42, 4, 'left', 8, false],
  ['signature', 'Authorized signature', 'Authorized signature', 56, 91, 38, 3.5, 'left', 8, false],
  ['subtotal', 'Subtotal', 'Subtotal', 56, 69, 38, 2.2, 'right', 9, false],
  ['cgst', 'CGST', 'CGST', 56, 71.5, 38, 2.2, 'right', 9, false],
  ['sgst', 'SGST', 'SGST', 56, 74, 38, 2.2, 'right', 9, false],
  ['igst', 'IGST', 'IGST', 56, 76.5, 38, 2.2, 'right', 9, false],
  ['tax_amount', 'Tax', 'Tax', 56, 79, 38, 2.2, 'right', 9, false],
  ['tds_amount', 'TDS', 'TDS', 56, 81.5, 38, 2.2, 'right', 9, false],
  ['adjustment', 'Adjustment', 'Adjustment', 56, 84, 38, 2.2, 'right', 9, false],
  ['total', 'Total', 'Total', 56, 86.5, 38, 2.2, 'right', 10, true],
  ['balance_due', 'Balance due', 'Balance due', 56, 89, 38, 2.2, 'right', 9, false],
  ['footer_text', 'Footer', 'Footer', 6, 95.5, 65, 2, 'left', 8, false],
  ['page_number', 'Page number', 'Page 1', 82, 95.5, 12, 2, 'right', 8, false]
];

const PDF_TEMPLATE_DEFAULT_CONFIG = {
  layout_mode: 'flow',
  canvas_elements: Object.fromEntries(PDF_TEMPLATE_CANVAS_ELEMENTS.map(
    ([key, _label, _text, x, y, width, height, alignment, font_size, bold]) => [key, {
      x: x / 100, y: y / 100, width: width / 100, height: height / 100,
      visible: true, alignment, font_size, bold, color: '#1e293b'
    }]
  )),
  page_size: 'A4',
  custom_page_size: { width: 210, height: 297 },
  orientation: 'portrait',
  margins: { top: 14, right: 14, bottom: 16, left: 14 },
  font_family: 'Helvetica',
  font_size: 9,
  heading_size: 13,
  table_padding: 5,
  section_spacing_mm: 8,
  primary_color: '#1a56db',
  secondary_color: '#475569',
  accent_color: '#0ea5e9',
  body_color: '#1e293b',
  heading_color: '#1a56db',
  header_background: '#ffffff',
  header_text_color: '#1e293b',
  table_header_background: '#1a56db',
  table_header_text_color: '#ffffff',
  table_border_color: '#cbd5e1',
  alternate_row_background: '#f8fafc',
  page_background: '#ffffff',
  page_background_image: '',
  page_background_image_mode: 'cover',
  page_border_enabled: false,
  page_border_color: '#e2e8f0',
  header_alignment: 'left',
  header_font_size: 10,
  header_bold: false,
  header_page_mode: 'all',
  show_logo: true,
  logo_source: 'organization',
  logo_data: '',
  logo_width_mm: 35,
  logo_height_mm: 22,
  logo_position: 'top-left',
  logo_alignment: 'left',
  logo_offset_x_mm: 0,
  logo_offset_y_mm: 0,
  logo_placement_mode: 'header',
  logo_x_mm: 12,
  logo_y_mm: 12,
  logo_maintain_aspect_ratio: true,
  show_company_name: true,
  show_company_details: true,
  language: 'en',
  header_text: '',
  footer_text: 'Thank you for your business.',
  footer_style: 'line',
  footer_font_size: 8,
  footer_alignment: 'left',
  footer_page_number: true,
  footer_page_number_format: 'page',
  address_format: 'multiline',
  payment_stub_enabled: false,
  payment_stub_title: 'Payment Stub',
  payment_stub_note: 'Please include this stub with your payment.',
  advanced_tracking_enabled: false,
  tracking_label: 'Inventory Tracking Details',
  batch_details_enabled: false,
  batch_fields: {
    batch_reference: { visible: true, label: 'Batch Reference #' },
    manufacturer_batch: { visible: true, label: 'Manufacturer Batch #' },
    manufactured_date: { visible: true, label: 'Manufactured Date' },
    expiry_date: { visible: true, label: 'Expiry Date' },
    quantity: { visible: true, label: 'Batch Qty' }
  },
  serial_details_enabled: false,
  serial_label: 'Serial Number',
  serial_view: 'auto',
  annexure_enabled: false,
  annexure_content: '',
  annexure_pdf_data: '',
  annexure_pdf_filename: '',
  document_title: '',
  layout_variant: 'standard',
  watermark_text: '',
  section_order: PDF_TEMPLATE_SECTIONS.map(([key]) => key),
  visibility: Object.fromEntries(PDF_TEMPLATE_SECTIONS.map(([key]) => [key, true])),
  columns: PDF_TEMPLATE_COLUMNS.map(([key]) => key),
  column_labels: {},
  column_widths: {
    item_number: 5, description: 35, hsn_sac: 10, quantity: 7, unit: 6,
    rate: 12, discount: 10, tax: 8, total: 12
  },
  column_alignments: {
    item_number: 'center', description: 'left', hsn_sac: 'center', quantity: 'right',
    unit: 'center', rate: 'right', discount: 'right', tax: 'right', total: 'right'
  },
  totals_visibility: {
    subtotal: true, cgst: true, sgst: true, igst: true,
    discount: true, taxable_amount: true, total_gst: true, tcs_amount: true,
    gross_total: true, net_settlement: true, tds_amount: true, total: true, balance_due: true
  },
  totals_labels: {},
  custom_text: ''
};

function pdfTemplateConfig(source) {
  const config = source || {};
  const logoWidth = Number(config.logo_width_mm) || PDF_TEMPLATE_DEFAULT_CONFIG.logo_width_mm;
  const logoHeight = Number(config.logo_height_mm) || PDF_TEMPLATE_DEFAULT_CONFIG.logo_height_mm;
  return {
    ...PDF_TEMPLATE_DEFAULT_CONFIG,
    ...config,
    custom_page_size: { ...PDF_TEMPLATE_DEFAULT_CONFIG.custom_page_size, ...(config.custom_page_size || {}) },
    margins: { ...PDF_TEMPLATE_DEFAULT_CONFIG.margins, ...(config.margins || {}) },
    visibility: { ...PDF_TEMPLATE_DEFAULT_CONFIG.visibility, ...(config.visibility || {}) },
    totals_visibility: { ...PDF_TEMPLATE_DEFAULT_CONFIG.totals_visibility, ...(config.totals_visibility || {}) },
    totals_labels: { ...PDF_TEMPLATE_DEFAULT_CONFIG.totals_labels, ...(config.totals_labels || {}) },
    canvas_elements: Object.fromEntries(PDF_TEMPLATE_CANVAS_ELEMENTS.map(([key]) => [
      key,
      { ...PDF_TEMPLATE_DEFAULT_CONFIG.canvas_elements[key], ...(config.canvas_elements?.[key] || {}) }
    ])),
    logo_width_mm: logoWidth,
    logo_height_mm: logoHeight,
    logo_alignment: config.logo_alignment || config.logo_position || 'left',
    logo_aspect_ratio: Number(config.logo_aspect_ratio) || logoWidth / logoHeight,
    column_widths: { ...PDF_TEMPLATE_DEFAULT_CONFIG.column_widths, ...(config.column_widths || {}) },
    column_alignments: { ...PDF_TEMPLATE_DEFAULT_CONFIG.column_alignments, ...(config.column_alignments || {}) },
    section_order: Array.isArray(config.section_order) ? config.section_order.slice() : PDF_TEMPLATE_DEFAULT_CONFIG.section_order.slice(),
    columns: Array.isArray(config.columns) ? config.columns.slice() : PDF_TEMPLATE_DEFAULT_CONFIG.columns.slice(),
    column_labels: { ...(config.column_labels || {}) }
  };
}

function pdfTemplatePageDimensions(config) {
  const dimensions = {
    A4: [210, 297],
    A5: [148, 210],
    Letter: [215.9, 279.4],
    Legal: [215.9, 355.6],
    Custom: [Number(config.custom_page_size.width), Number(config.custom_page_size.height)]
  }[config.page_size] || [210, 297];
  return config.orientation === 'landscape' ? [dimensions[1], dimensions[0]] : dimensions;
}

function pdfTemplateRenderUrl(module, documentId, templateId, download = false, filters = {}) {
  const params = new URLSearchParams();
  Object.entries(filters || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  });
  if (templateId) params.set('template_id', templateId);
  if (download) params.set('download', '1');
  const query = params.toString();
  return `/api/pdf-templates/${encodeURIComponent(module)}/${encodeURIComponent(documentId)}/render/${query ? `?${query}` : ''}`;
}

let pdfJsPromise;

function loadPdfJs() {
  if (!pdfJsPromise) {
    pdfJsPromise = import('/static/books/vendor/pdfjs/pdf.js').then(pdfjs => {
      pdfjs.GlobalWorkerOptions.workerSrc = '/static/books/vendor/pdfjs/pdf.worker.js';
      return pdfjs;
    }).catch(error => {
      pdfJsPromise = null;
      throw error;
    });
  }
  return pdfJsPromise;
}

async function safeDisposePdfLoadingTask(task) {
  if (!task) return;
  if (typeof task.destroy === 'function') {
    try {
      await task.destroy();
    } catch (error) {
      if (error?.name !== 'ObjectDisposedException') throw error;
    }
  }
}

async function safeDisposePdfDocument(documentProxy, loadingTask) {
  if (documentProxy && typeof documentProxy.destroy === 'function') {
    try {
      await documentProxy.destroy();
      return;
    } catch (error) {
      if (error?.name !== 'ObjectDisposedException') throw error;
    }
  }
  await safeDisposePdfLoadingTask(loadingTask);
}

function openPdfCanvasViewer({ title, subtitle, options = [], selectedId = '', getUrl, getRequest, onCustomize }) {
  const overlay = document.createElement('div');
  overlay.className = 'pdf-template-preview-overlay';
  overlay.innerHTML = `
    <section class="pdf-template-preview-dialog" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <header class="pdf-template-preview-header">
        <div>
          <strong>${esc(title)}</strong>
          <span>${esc(subtitle)}</span>
        </div>
        <div class="pdf-template-preview-actions">
          ${options.length ? `<label class="pdf-template-select-label">Template
            <select class="form-control" id="pdfPreviewTemplateSelect" aria-label="PDF template">
              ${options.map(item => `<option value="${esc(item.value)}" ${String(item.value) === String(selectedId) ? 'selected' : ''}>${esc(item.label)}</option>`).join('')}
            </select>
          </label>` : ''}
          <button type="button" class="btn" data-pdf-preview-action="previous" title="Previous page" aria-label="Previous page">‹</button>
          <label class="pdf-template-page-control">Page
            <input class="form-control" id="pdfPreviewPage" type="number" min="1" value="1" aria-label="Page number">
            <span id="pdfPreviewPageCount">of —</span>
          </label>
          <button type="button" class="btn" data-pdf-preview-action="next" title="Next page" aria-label="Next page">›</button>
          <button type="button" class="btn" data-pdf-preview-action="zoom-out" title="Zoom out">−</button>
          <span id="pdfPreviewZoomLabel" class="pdf-template-zoom-label">Fit page</span>
          <button type="button" class="btn" data-pdf-preview-action="zoom-in" title="Zoom in">+</button>
          <button type="button" class="btn" data-pdf-preview-action="fit-page">Fit page</button>
          <button type="button" class="btn" data-pdf-preview-action="fit-width">Fit width</button>
          <a class="btn" id="pdfPreviewDownload" download>Download PDF</a>
          <button type="button" class="btn" data-pdf-preview-action="print">Print</button>
          ${onCustomize ? '<button type="button" class="btn" data-pdf-preview-action="customize">Customize</button>' : ''}
          <button type="button" class="btn" data-pdf-preview-action="close" aria-label="Close preview">×</button>
        </div>
      </header>
      <div class="pdf-template-viewer-status" role="status">Loading PDF preview…</div>
      <div class="pdf-template-canvas-wrap"><canvas class="pdf-template-page-canvas" aria-label="PDF page"></canvas></div>
    </section>
  `;
  document.body.appendChild(overlay);
  const canvas = overlay.querySelector('.pdf-template-page-canvas');
  const context = canvas.getContext('2d', { alpha: false });
  const status = overlay.querySelector('.pdf-template-viewer-status');
  const pageInput = overlay.querySelector('#pdfPreviewPage');
  const pageCount = overlay.querySelector('#pdfPreviewPageCount');
  const downloadLink = overlay.querySelector('#pdfPreviewDownload');
  let pageDocument = null;
  let loadingTask = null;
  let renderTask = null;
  let controller = null;
  let currentObjectUrl = null;
  let currentPage = 1;
  let zoomMode = 'fit-page';
  let zoomFactor = 1;
  let renderedScale = 1;
  let requestId = 0;
  let escapeHandler;

  const close = () => {
    requestId++;
    if (controller) controller.abort();
    if (renderTask) renderTask.cancel();
    safeDisposePdfLoadingTask(loadingTask);
    loadingTask = null;
    pageDocument = null;
    if (currentObjectUrl) URL.revokeObjectURL(currentObjectUrl);
    currentObjectUrl = null;
    overlay.remove();
    if (escapeHandler) document.removeEventListener('keydown', escapeHandler);
  };

  async function renderPage() {
    if (!pageDocument) return;
    if (renderTask) renderTask.cancel();
    const page = await pageDocument.getPage(currentPage);
    const baseViewport = page.getViewport({ scale: 1 });
    const availableWidth = Math.max(120, overlay.querySelector('.pdf-template-canvas-wrap').clientWidth - 28);
    const availableHeight = Math.max(160, overlay.querySelector('.pdf-template-canvas-wrap').clientHeight - 28);
    let scale = zoomFactor;
    if (zoomMode === 'fit-width') scale = availableWidth / baseViewport.width;
    if (zoomMode === 'fit-page') scale = Math.min(availableWidth / baseViewport.width, availableHeight / baseViewport.height);
    renderedScale = scale;
    const viewport = page.getViewport({ scale });
    const pixelRatio = window.devicePixelRatio || 1;
    canvas.width = Math.ceil(viewport.width * pixelRatio);
    canvas.height = Math.ceil(viewport.height * pixelRatio);
    canvas.style.width = `${Math.ceil(viewport.width)}px`;
    canvas.style.height = `${Math.ceil(viewport.height)}px`;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    renderTask = page.render({ canvasContext: context, viewport });
    try {
      await renderTask.promise;
    } catch (error) {
      if (error?.name !== 'RenderingCancelledException') throw error;
    }
    pageInput.value = String(currentPage);
    overlay.querySelector('#pdfPreviewZoomLabel').textContent =
      zoomMode === 'fit-page' ? 'Fit page' : zoomMode === 'fit-width' ? 'Fit width' : `${Math.round(zoomFactor * 100)}%`;
  }

  async function loadDocument() {
    const id = ++requestId;
    if (controller) controller.abort();
    if (renderTask) renderTask.cancel();
    if (loadingTask) {
      await safeDisposePdfLoadingTask(loadingTask);
      loadingTask = null;
    }
    pageDocument = null;
    downloadLink.removeAttribute('href');
    status.textContent = 'Loading PDF preview…';
    status.classList.remove('is-error');
    controller = new AbortController();
    try {
      const activeId = overlay.querySelector('#pdfPreviewTemplateSelect')?.value || selectedId;
      const request = getRequest ? getRequest(activeId) : {};
      const response = await fetch(getUrl(activeId), {
        ...request,
        credentials: 'same-origin',
        signal: controller.signal
      });
      if (!response.ok) throw new Error(`Preview request failed (${response.status}).`);
      if (!(response.headers.get('content-type') || '').toLowerCase().includes('application/pdf')) {
        throw new Error('The preview endpoint did not return a PDF document.');
      }
      const data = await response.arrayBuffer();
      if (id !== requestId) return;
      if (new TextDecoder().decode(data.slice(0, 5)) !== '%PDF-') {
        throw new Error('The preview response is not a valid PDF file.');
      }
      const pdfjs = await loadPdfJs();
      if (id !== requestId) return;
      currentObjectUrl = URL.createObjectURL(new Blob([data], { type: 'application/pdf' }));
      downloadLink.href = currentObjectUrl;
      downloadLink.download = 'document-preview.pdf';
      loadingTask = pdfjs.getDocument({
        data: new Uint8Array(data),
        cMapUrl: '/static/books/vendor/pdfjs/cmaps/',
        cMapPacked: true,
        standardFontDataUrl: '/static/books/vendor/pdfjs/standard_fonts/',
        wasmUrl: '/static/books/vendor/pdfjs/wasm/',
        isEvalSupported: false
      });
      pageDocument = await loadingTask.promise;
      if (id !== requestId) return;
      currentPage = 1;
      pageInput.max = String(pageDocument.numPages);
      pageCount.textContent = `of ${pageDocument.numPages}`;
      status.textContent = '';
      status.classList.add('is-hidden');
      await renderPage();
    } catch (error) {
      if (error?.name === 'AbortError' || id !== requestId) return;
      status.textContent = error.message || 'Unable to load the PDF preview.';
      status.classList.remove('is-hidden');
      status.classList.add('is-error');
    }
  }

  overlay.addEventListener('click', event => {
    if (event.target === overlay) close();
    const action = event.target.closest('[data-pdf-preview-action]')?.dataset.pdfPreviewAction;
    if (!action) return;
    if (action === 'close') close();
    if (action === 'previous' && pageDocument && currentPage > 1) {
      currentPage--;
      renderPage().catch(error => { status.textContent = error.message; status.classList.add('is-error'); });
    }
    if (action === 'next' && pageDocument && currentPage < pageDocument.numPages) {
      currentPage++;
      renderPage().catch(error => { status.textContent = error.message; status.classList.add('is-error'); });
    }
    if (action === 'zoom-in') {
      zoomMode = 'custom';
      zoomFactor = Math.min(3, renderedScale + 0.15);
      renderPage().catch(error => { status.textContent = error.message; status.classList.add('is-error'); });
    }
    if (action === 'zoom-out') {
      zoomMode = 'custom';
      zoomFactor = Math.max(0.35, renderedScale - 0.15);
      renderPage().catch(error => { status.textContent = error.message; status.classList.add('is-error'); });
    }
    if (action === 'fit-page' || action === 'fit-width') {
      zoomMode = action;
      renderPage().catch(error => { status.textContent = error.message; status.classList.add('is-error'); });
    }
    if (action === 'print' && currentObjectUrl) window.open(currentObjectUrl, '_blank');
    if (action === 'customize' && onCustomize) onCustomize(close);
  });
  if (options.length) {
    overlay.querySelector('#pdfPreviewTemplateSelect').addEventListener('change', () => {
      if (currentObjectUrl) URL.revokeObjectURL(currentObjectUrl);
      currentObjectUrl = null;
      loadDocument();
    });
  }
  pageInput.addEventListener('change', () => {
    const requestedPage = Number(pageInput.value);
    if (!pageDocument || !Number.isInteger(requestedPage)) return;
    currentPage = Math.max(1, Math.min(pageDocument.numPages, requestedPage));
    renderPage().catch(error => { status.textContent = error.message; status.classList.add('is-error'); });
  });
  escapeHandler = event => {
    if (event.key === 'Escape') close();
  };
  document.addEventListener('keydown', escapeHandler);
  loadDocument();
}

window.openPdfTemplatePreview = async function openPdfTemplatePreview(module, documentId, templateId, filters = {}) {
  if (!PDF_TEMPLATE_MODULES.some(entry => entry.key === module)) {
    toast('PDF preview is not available for this document type.', 'error');
    return;
  }
  let templates;
  try {
    const response = await api(`/pdf-templates/?module=${encodeURIComponent(module)}`);
    templates = response.templates || [];
  } catch (error) {
    toast(error.message || 'Unable to load PDF templates.', 'error');
    return;
  }
  if (!templates.length) {
    toast('No PDF templates are available for this module.', 'error');
    return;
  }
  const selected = templates.find(item => String(item.id) === String(templateId))
    || templates.find(item => item.is_default)
    || templates[0];
  const moduleLabel = PDF_TEMPLATE_MODULES.find(entry => entry.key === module)?.label || module;
  openPdfCanvasViewer({
    title: 'PDF Preview',
    subtitle: `${moduleLabel} · ${documentId}`,
    options: templates.map(item => ({
      value: item.id,
      label: `${item.name}${item.is_default ? ' (Default)' : ''}`
    })),
    selectedId: selected.id,
    getUrl: selectedTemplateId => pdfTemplateRenderUrl(
      module,
      documentId,
      selectedTemplateId || selected.id,
      false,
      filters
    ),
    onCustomize: close => {
      window.__pdfTemplateEditId = document.querySelector('#pdfPreviewTemplateSelect')?.value || selected.id;
      close();
      location.hash = '#/settings/pdf-templates';
    }
  });
};

window.openPdfThemePreview = function openPdfThemePreview(theme, module) {
  if (!theme || !PDF_TEMPLATE_MODULES.some(entry => entry.key === module)) return;
  const moduleLabel = PDF_TEMPLATE_MODULES.find(entry => entry.key === module)?.label || module;
  openPdfCanvasViewer({
    title: `${theme.name} · Sample Preview`,
    subtitle: `${moduleLabel} · Built-in sample data`,
    getUrl: () => `/api/pdf-template-themes/${theme.id}/preview/?module=${encodeURIComponent(module)}`
  });
};

window.renderPdfTemplatesPage = async function renderPdfTemplatesPage(container) {
  let templates = [];
  let themes = [];
  let editor = null;
  let previewDocuments = [];
  let inlinePreviewController = null;
  let inlinePreviewRequest = 0;
  let inlinePreviewTimer = null;
  let inlinePreviewLoadingTask = null;
  let inlinePreviewRenderTask = null;
  let themeThumbnailObserver = null;
  let logoStageObserver = null;
  let canvasStageObserver = null;
  let canvasUndoStack = [];
  let canvasRedoStack = [];
  let selectedCanvasElement = 'document_title';
  let editorDirty = false;
  let selectedModule = localStorage.getItem('pdf-template-selected-module') || 'invoices';
  if (!PDF_TEMPLATE_UI_MODULES.some(item => item.key === selectedModule)) selectedModule = 'invoices';
  let templateStatusFilter = 'all';
  let templateSearch = '';
  let showThemeGallery = false;
  const themeThumbnailCache = new Map();
  const savedTemplateThumbnailCache = new Map();
  const moduleDocumentsCache = new Map();
  const themeRecentKey = 'pdf-template-recent-themes';

  function displayDate(value) {
    return fd(value);
  }

  async function loadTemplates() {
    const response = await api('/pdf-templates/');
    templates = response.templates || [];
    const themeResponse = await api('/pdf-template-themes/');
    themes = themeResponse.themes || [];
  }

  async function fetchTemplateDetail(id) {
    const response = await api(`/pdf-templates/${id}/`);
    return response.template;
  }

  function templateCard(template) {
    return `
      <article class="pdf-template-card pdf-template-gallery-card">
        <div class="pdf-template-saved-thumbnail" data-template-thumbnail="${template.id}">
          <canvas aria-label="${esc(template.name)} PDF layout thumbnail"></canvas>
          <span>Loading template preview…</span>
        </div>
        <div class="pdf-template-card-content">
          <div class="pdf-template-card-title">
            <h3>${esc(template.name)}</h3>
            ${template.is_default ? '<span class="pdf-template-default-badge">Default</span>' : ''}
            ${!template.is_active ? '<span class="pdf-template-status-badge is-inactive">Inactive</span>' : '<span class="pdf-template-status-badge">Active</span>'}
          </div>
          <div class="pdf-template-gallery-actions">
            <button type="button" class="btn-primary" data-template-action="edit" data-template-id="${template.id}">Edit</button>
            <div class="pdf-template-action-menu">
              <button type="button" class="btn pdf-template-settings-toggle" data-template-menu-toggle="${template.id}" aria-label="Template settings" aria-expanded="false">⚙ <span>Settings</span> ▾</button>
              <div class="pdf-template-settings-menu" data-template-menu="${template.id}" hidden>
                <button type="button" data-template-action="preview" data-template-id="${template.id}">Preview</button>
                <button type="button" data-template-action="use-for" data-template-id="${template.id}">Use This Template For…</button>
                <button type="button" data-template-action="duplicate" data-template-id="${template.id}">Clone</button>
                ${!template.is_default && template.is_active ? `<button type="button" data-template-action="default" data-template-id="${template.id}">Set as default</button>` : ''}
                <button type="button" data-template-action="active" data-template-id="${template.id}">${template.is_active ? 'Deactivate' : 'Activate'}</button>
                <button type="button" data-template-action="rename" data-template-id="${template.id}">Rename</button>
                ${!template.is_system ? `<button type="button" class="is-danger" data-template-action="delete" data-template-id="${template.id}">Delete</button>` : ''}
              </div>
            </div>
          </div>
        </div>
      </article>
    `;
  }

  function compatibleModule(theme) {
    const filterModule = container.querySelector('#pdfThemeModule')?.value || '';
    const compatibleModules = theme.module_compatibility.filter(module =>
      PDF_TEMPLATE_UI_MODULES.some(item => item.key === module)
    );
    return filterModule && compatibleModules.includes(filterModule)
      ? filterModule
      : compatibleModules[0];
  }

  function renderThemeGallery() {
    const grid = container.querySelector('#pdfThemeGalleryGrid');
    if (!grid) return;
    if (themeThumbnailObserver) {
      themeThumbnailObserver.disconnect();
      themeThumbnailObserver = null;
    }
    const search = (container.querySelector('#pdfThemeSearch')?.value || '').trim().toLowerCase();
    const category = container.querySelector('#pdfThemeCategory')?.value || '';
    const module = container.querySelector('#pdfThemeModule')?.value || '';
    const recommendedOnly = container.querySelector('#pdfThemeRecommendedOnly')?.checked || false;
    let recent = [];
    try { recent = JSON.parse(localStorage.getItem(themeRecentKey) || '[]'); } catch (error) { recent = []; }
    const recentOrder = new Map(recent.map((id, index) => [String(id), index]));
    const filtered = themes.filter(theme =>
      theme.module_compatibility.some(key => PDF_TEMPLATE_UI_MODULES.some(item => item.key === key))
      && (!search || `${theme.name} ${theme.description} ${theme.category}`.toLowerCase().includes(search))
      && (!category || theme.category === category)
      && (!module || theme.module_compatibility.includes(module))
      && (!recommendedOnly || theme.is_recommended)
    );
    const sort = container.querySelector('#pdfThemeSort')?.value || 'recommended';
    filtered.sort((left, right) => {
      if (sort === 'name') return left.name.localeCompare(right.name);
      if (sort === 'recent') {
        return (recentOrder.get(String(left.id)) ?? Number.MAX_SAFE_INTEGER)
          - (recentOrder.get(String(right.id)) ?? Number.MAX_SAFE_INTEGER)
          || left.name.localeCompare(right.name);
      }
      return Number(right.is_recommended) - Number(left.is_recommended)
        || Number(right.is_default) - Number(left.is_default)
        || left.name.localeCompare(right.name);
    });
    grid.innerHTML = filtered.length ? filtered.map(theme => `
      <article class="pdf-theme-card">
        <div class="pdf-theme-thumbnail" data-theme-thumbnail="${theme.id}">
          <canvas aria-label="${esc(theme.name)} sample PDF thumbnail"></canvas>
          <span>Loading sample preview…</span>
        </div>
        <div class="pdf-theme-card-body">
          <div class="pdf-theme-card-title">
            <h3>${esc(theme.name)}</h3>
            ${theme.is_recommended ? '<span class="pdf-template-default-badge">Recommended</span>' : ''}
            ${theme.is_default ? `<span class="pdf-template-default-badge">${theme.is_system ? 'Built-in Default' : 'Organization Default'}</span>` : ''}
          </div>
          <p>${esc(theme.description || 'Original document theme')}</p>
          <div class="pdf-theme-card-meta">
            <span>${esc(PDF_TEMPLATE_CATEGORIES.find(([key]) => key === theme.category)?.[1] || theme.category)}</span>
            <span>${theme.is_system ? 'Built-in' : 'Custom'}</span>
            <span>${theme.module_compatibility.length} compatible modules</span>
          </div>
          <div class="pdf-theme-card-actions">
            <button type="button" class="btn" data-theme-action="preview" data-theme-id="${theme.id}">Preview</button>
            <button type="button" class="btn-primary" data-theme-action="apply" data-theme-id="${theme.id}">Apply Theme</button>
            <button type="button" class="btn" data-theme-action="duplicate" data-theme-id="${theme.id}">Duplicate</button>
            ${(!theme.is_default || theme.is_system) ? `<button type="button" class="btn" data-theme-action="default" data-theme-id="${theme.id}">Set Default</button>` : ''}
            ${!theme.is_system ? `<button type="button" class="btn" data-theme-action="edit" data-theme-id="${theme.id}">Edit</button><button type="button" class="btn danger" data-theme-action="delete" data-theme-id="${theme.id}">Delete</button>` : ''}
          </div>
        </div>
      </article>
    `).join('') : '<div class="settings-form-card">No themes match these filters.</div>';

    grid.querySelectorAll('[data-theme-action]').forEach(button => {
      button.addEventListener('click', async () => {
        const theme = themes.find(item => String(item.id) === button.dataset.themeId);
        if (!theme) return;
        const action = button.dataset.themeAction;
        if (action === 'preview') {
          const viewed = [String(theme.id), ...recent.filter(id => String(id) !== String(theme.id))].slice(0, 20);
          localStorage.setItem(themeRecentKey, JSON.stringify(viewed));
          renderThemeGallery();
          window.openPdfThemePreview(theme, compatibleModule(theme));
        } else if (action === 'apply') {
          openThemeApplyDialog(theme);
        } else if (action === 'duplicate') {
          const name = window.prompt('Name for the custom theme copy:', `Copy of ${theme.name}`);
          if (!name) return;
          try {
            await api(`/pdf-template-themes/${theme.id}/duplicate/`, { method: 'POST', body: { name } });
            toast('Custom theme created.', 'success');
            await reload();
          } catch (error) { toast(error.message || 'Failed to duplicate the theme.', 'error'); }
        } else if (action === 'default') {
          try {
            await api(`/pdf-template-themes/${theme.id}/default/`, { method: 'POST', body: {} });
            toast('Organization default theme updated.', 'success');
            await reload();
          } catch (error) { toast(error.message || 'Failed to set the default theme.', 'error'); }
        } else if (action === 'edit') {
          openThemeEditDialog(theme);
        } else if (action === 'delete') {
          if (!window.confirm(`Delete custom theme "${theme.name}"?`)) return;
          try {
            await api(`/pdf-template-themes/${theme.id}/`, { method: 'DELETE' });
            toast('Theme deleted.', 'success');
            await reload();
          } catch (error) { toast(error.message || 'Failed to delete the theme.', 'error'); }
        }
      });
    });

    if (typeof IntersectionObserver !== 'function') {
      grid.querySelectorAll('[data-theme-thumbnail]').forEach((element, index) => {
        if (index >= 6) return;
        const theme = themes.find(item => String(item.id) === element.dataset.themeThumbnail);
        const canvas = element.querySelector('canvas');
        if (theme && canvas) loadThemeThumbnail(theme, compatibleModule(theme), element, canvas);
      });
      return;
    }
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        observer.unobserve(entry.target);
        const theme = themes.find(item => String(item.id) === entry.target.dataset.themeThumbnail);
        const canvas = entry.target.querySelector('canvas');
        if (theme && canvas) loadThemeThumbnail(theme, compatibleModule(theme), entry.target, canvas);
      });
    }, { rootMargin: '160px' });
    themeThumbnailObserver = observer;
    grid.querySelectorAll('[data-theme-thumbnail]').forEach(element => {
      const cacheKey = `${element.dataset.themeThumbnail}:${compatibleModule(themes.find(theme => String(theme.id) === element.dataset.themeThumbnail) || { module_compatibility: ['invoices'] })}`;
      const cached = themeThumbnailCache.get(cacheKey);
      if (cached) {
        const image = new Image();
        image.onload = () => {
          const canvas = element.querySelector('canvas');
          if (!canvas) return;
          canvas.width = image.naturalWidth;
          canvas.height = image.naturalHeight;
          canvas.getContext('2d').drawImage(image, 0, 0);
          element.querySelector('span').textContent = 'Sample PDF';
        };
        image.src = cached;
      } else {
        observer.observe(element);
      }
    });
  }

  async function loadThemeThumbnail(theme, module, holder, canvas) {
    const cacheKey = `${theme.id}:${module}`;
    let task = null;
    let documentPreview = null;
    try {
      const response = await fetch(`/api/pdf-template-themes/${theme.id}/preview/?module=${encodeURIComponent(module)}`, {
        credentials: 'same-origin'
      });
      if (!response.ok || !(response.headers.get('content-type') || '').toLowerCase().includes('application/pdf')) {
        throw new Error('Sample PDF is unavailable.');
      }
      const bytes = await response.arrayBuffer();
      if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') throw new Error('Invalid sample PDF.');
      const pdfjs = await loadPdfJs();
      task = pdfjs.getDocument({
        data: new Uint8Array(bytes),
        cMapUrl: '/static/books/vendor/pdfjs/cmaps/',
        cMapPacked: true,
        standardFontDataUrl: '/static/books/vendor/pdfjs/standard_fonts/',
        wasmUrl: '/static/books/vendor/pdfjs/wasm/',
        isEvalSupported: false
      });
      documentPreview = await task.promise;
      const page = await documentPreview.getPage(1);
      const initial = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(280 / initial.width, 190 / initial.height) });
      canvas.width = Math.ceil(viewport.width * (window.devicePixelRatio || 1));
      canvas.height = Math.ceil(viewport.height * (window.devicePixelRatio || 1));
      canvas.style.width = `${Math.ceil(viewport.width)}px`;
      canvas.style.height = `${Math.ceil(viewport.height)}px`;
      const context = canvas.getContext('2d', { alpha: false });
      context.setTransform(window.devicePixelRatio || 1, 0, 0, window.devicePixelRatio || 1, 0, 0);
      await page.render({ canvasContext: context, viewport }).promise;
      themeThumbnailCache.set(cacheKey, canvas.toDataURL('image/png'));
      holder.querySelector('span').textContent = 'Sample PDF';
      await safeDisposePdfDocument(documentPreview, task);
    } catch (error) {
      holder.classList.add('is-error');
      holder.querySelector('span').textContent = error.message || 'Preview unavailable';
      await safeDisposePdfDocument(documentPreview, task);
    }
  }

  async function createCustomTheme() {
    const name = window.prompt('Name for your custom PDF theme:');
    if (!name) return;
    const color = window.prompt('Primary color (six-digit hex):', '#1d4ed8');
    if (color === null) return;
    try {
      await api('/pdf-template-themes/', {
        method: 'POST',
        body: {
          name,
          category: 'professional',
          description: 'Custom organization PDF theme.',
          configuration: { ...PDF_TEMPLATE_DEFAULT_CONFIG, primary_color: color, heading_color: color, table_header_background: color },
          module_compatibility: PDF_TEMPLATE_UI_MODULES.map(item => item.key)
        }
      });
      toast('Custom theme created.', 'success');
      await reload();
    } catch (error) { toast(error.message || 'Failed to create a custom theme.', 'error'); }
  }

  function openThemeEditDialog(theme) {
    const colorFields = [
      ['primary_color', 'Primary'], ['secondary_color', 'Secondary'],
      ['accent_color', 'Accent'], ['body_color', 'Body Text'],
      ['heading_color', 'Heading'], ['header_background', 'Header Background'],
      ['header_text_color', 'Header Text'], ['table_header_background', 'Table Header'],
      ['table_header_text_color', 'Table Header Text'], ['table_border_color', 'Table Border'],
      ['alternate_row_background', 'Alternate Row'], ['page_background', 'Page Background']
    ];
    const overlay = document.createElement('div');
    overlay.className = 'pdf-template-preview-overlay pdf-theme-apply-overlay';
    overlay.innerHTML = `
      <form class="pdf-theme-apply-dialog pdf-theme-edit-dialog">
        <h2>Edit ${esc(theme.name)}</h2>
        <label>Theme name<input class="form-control" name="name" maxlength="100" required value="${esc(theme.name)}"></label>
        <label>Category<select class="form-control" name="category">${PDF_TEMPLATE_CATEGORIES.map(([key, label]) => `<option value="${key}" ${theme.category === key ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
        <label>Description<textarea class="form-control" name="description" rows="2" maxlength="2000">${esc(theme.description || '')}</textarea></label>
        <div class="pdf-template-property-grid">${colorFields.map(([key, label]) => `<label>${label}<input class="form-control pdf-template-color" type="color" data-theme-color="${key}" value="${esc(theme.configuration[key] || PDF_TEMPLATE_DEFAULT_CONFIG[key] || '#ffffff')}"></label>`).join('')}</div>
        <div class="pdf-template-property-grid">
          <label>Font<select class="form-control" name="font_family">${['Helvetica', 'Times-Roman', 'Courier', 'Vera'].map(font => `<option value="${font}" ${theme.configuration.font_family === font ? 'selected' : ''}>${font}</option>`).join('')}</select></label>
          <label>Footer Style<select class="form-control" name="footer_style">${[['minimal', 'Minimal'], ['line', 'Line'], ['band', 'Band']].map(([value, label]) => `<option value="${value}" ${theme.configuration.footer_style === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
        </div>
        <div class="pdf-theme-apply-actions"><button type="button" class="btn" data-close>Cancel</button><button type="submit" class="btn-primary">Save Theme</button></div>
      </form>
    `;
    document.body.appendChild(overlay);
    const close = () => overlay.remove();
    overlay.addEventListener('click', event => { if (event.target === overlay || event.target.closest('[data-close]')) close(); });
    overlay.querySelector('form').addEventListener('submit', async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const configuration = { ...theme.configuration };
      overlay.querySelectorAll('[data-theme-color]').forEach(input => {
        configuration[input.dataset.themeColor] = input.value;
      });
      configuration.font_family = form.elements.font_family.value;
      configuration.footer_style = form.elements.footer_style.value;
      try {
        await api(`/pdf-template-themes/${theme.id}/`, {
          method: 'PUT',
          body: {
            name: form.elements.name.value.trim(),
            category: form.elements.category.value,
            description: form.elements.description.value.trim(),
            module_compatibility: theme.module_compatibility,
            configuration
          }
        });
        close();
        toast('Theme updated.', 'success');
        await reload();
      } catch (error) { toast(error.message || 'Failed to update the theme.', 'error'); }
    });
  }

  async function saveActiveTemplateAsTheme() {
    const module = container.querySelector('#pdfThemeModule')?.value || 'invoices';
    const source = templates.find(item => item.module_type === module && item.is_default)
      || templates.find(item => item.module_type === module);
    if (!source) {
      toast('Create a template for this document type first.', 'error');
      return;
    }
    const name = window.prompt('Name for the saved theme:', `${source.name} Theme`);
    if (!name) return;
    const keys = [
      'primary_color', 'secondary_color', 'accent_color', 'body_color', 'heading_color',
      'header_background', 'header_text_color', 'table_header_background',
      'table_header_text_color', 'table_border_color', 'alternate_row_background',
      'page_background', 'page_border_enabled', 'page_border_color', 'font_family',
      'font_size', 'heading_size', 'table_padding', 'section_spacing_mm',
      'header_alignment', 'logo_width_mm', 'logo_position', 'footer_style',
      'logo_height_mm', 'logo_alignment', 'logo_offset_x_mm',
      'logo_offset_y_mm', 'document_title'
    ];
    const configuration = Object.fromEntries(keys
      .filter(key => key in source.configuration)
      .map(key => [key, source.configuration[key]]));
    try {
      await api('/pdf-template-themes/', {
        method: 'POST',
        body: {
          name,
          category: 'professional',
          description: `Saved from the ${source.name} template.`,
          configuration,
          module_compatibility: [module]
        }
      });
      toast('Theme saved from the selected template style.', 'success');
      await reload();
    } catch (error) { toast(error.message || 'Failed to save the theme.', 'error'); }
  }

  function openThemeApplyDialog(theme) {
    const overlay = document.createElement('div');
    overlay.className = 'pdf-template-preview-overlay pdf-theme-apply-overlay';
    const allowedModules = theme.module_compatibility.filter(module =>
      PDF_TEMPLATE_UI_MODULES.some(item => item.key === module)
    );
    const initialModule = compatibleModule(theme);
    overlay.innerHTML = `
      <form class="pdf-theme-apply-dialog">
        <h2>Apply ${esc(theme.name)}</h2>
        <label>Document type<select class="form-control" name="module">${allowedModules.map(module => `<option value="${module}" ${module === initialModule ? 'selected' : ''}>${esc(PDF_TEMPLATE_MODULES.find(item => item.key === module)?.label || module)}</option>`).join('')}</select></label>
        <label>Apply to<select class="form-control" name="mode"><option value="existing">Update an existing template</option><option value="new">Create a new template</option></select></label>
        <label class="pdf-theme-apply-existing">Template<select class="form-control" name="template"></select></label>
        <label class="pdf-theme-apply-name is-hidden">New template name<input class="form-control" name="name" maxlength="120" value="${esc(theme.name)}"></label>
        <label class="pdf-theme-apply-source is-hidden">Start from<select class="form-control" name="source"><option value="">Use the standard layout</option></select></label>
        <div class="pdf-theme-apply-actions"><button type="button" class="btn" data-close>Cancel</button><button type="submit" class="btn-primary">Apply Theme</button></div>
      </form>
    `;
    document.body.appendChild(overlay);
    const form = overlay.querySelector('form');
    const moduleSelect = form.elements.module;
    const modeSelect = form.elements.mode;
    function refreshTemplateOptions() {
      const moduleTemplates = templates.filter(item => item.module_type === moduleSelect.value);
      form.elements.template.innerHTML = moduleTemplates.map(item => `<option value="${item.id}">${esc(item.name)}${item.is_default ? ' (Default)' : ''}</option>`).join('');
      form.elements.source.innerHTML = `<option value="">Use the standard layout</option>${moduleTemplates.map(item => `<option value="${item.id}">${esc(item.name)}</option>`).join('')}`;
    }
    function refreshModeOptions() {
      const isNew = modeSelect.value === 'new';
      form.querySelector('.pdf-theme-apply-existing').classList.toggle('is-hidden', isNew);
      form.querySelector('.pdf-theme-apply-name').classList.toggle('is-hidden', !isNew);
      form.querySelector('.pdf-theme-apply-source').classList.toggle('is-hidden', !isNew);
    }
    const close = () => overlay.remove();
    refreshTemplateOptions();
    modeSelect.addEventListener('change', refreshModeOptions);
    moduleSelect.addEventListener('change', refreshTemplateOptions);
    overlay.addEventListener('click', event => { if (event.target === overlay || event.target.closest('[data-close]')) close(); });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      try {
        const asNew = modeSelect.value === 'new';
        const result = await api(`/pdf-template-themes/${theme.id}/apply/`, {
          method: 'POST',
          body: {
            module_type: moduleSelect.value,
            apply_as_new: asNew,
            template_id: asNew ? undefined : form.elements.template.value,
            source_template_id: asNew ? (form.elements.source.value || undefined) : undefined,
            name: asNew ? form.elements.name.value.trim() : undefined
          }
        });
        close();
        if (asNew) {
          await reload();
          editor = { ...result.template, configuration: pdfTemplateConfig(result.template.configuration) };
          await renderEditor();
        } else {
          toast('Theme applied to the template.', 'success');
          await reload();
        }
      } catch (error) { toast(error.message || 'Failed to apply the theme.', 'error'); }
    });
  }

  async function loadSavedTemplateThumbnail(template, holder, canvas) {
    let task;
    let pdf;
    let documentId;
    try {
      const documents = await loadDocuments(template.module_type);
      const documentRecord = documents.find(item => item.id || item.pk);
      if (!documentRecord) throw new Error('No saved transaction is available for this preview.');
      documentId = documentRecord.id || documentRecord.pk;
    } catch (error) {
      holder.classList.add('is-error');
      holder.querySelector('span').textContent = error.message || 'Unable to load a saved transaction.';
      return;
    }
    const cacheKey = `${template.id}:${template.version || template.updated_at || ''}:${documentId}`;
    const cached = savedTemplateThumbnailCache.get(cacheKey);
    if (cached) {
      const image = new Image();
      image.onload = () => {
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        canvas.getContext('2d').drawImage(image, 0, 0);
        holder.querySelector('span').textContent = 'PDF preview';
      };
      image.src = cached;
      return;
    }
    try {
      const response = await fetch(pdfTemplateRenderUrl(template.module_type, documentId, template.id), {
        credentials: 'same-origin',
        headers: { Accept: 'application/pdf' }
      });
      if (!response.ok || !(response.headers.get('content-type') || '').toLowerCase().includes('application/pdf')) {
        throw new Error('Template preview unavailable.');
      }
      const bytes = await response.arrayBuffer();
      if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') throw new Error('Invalid template preview.');
      const pdfjs = await loadPdfJs();
      task = pdfjs.getDocument({
        data: new Uint8Array(bytes),
        cMapUrl: '/static/books/vendor/pdfjs/cmaps/',
        cMapPacked: true,
        standardFontDataUrl: '/static/books/vendor/pdfjs/standard_fonts/',
        wasmUrl: '/static/books/vendor/pdfjs/wasm/',
        isEvalSupported: false
      });
      pdf = await task.promise;
      const page = await pdf.getPage(1);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(290 / base.width, 245 / base.height) });
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.ceil(viewport.width * ratio);
      canvas.height = Math.ceil(viewport.height * ratio);
      canvas.style.width = `${Math.ceil(viewport.width)}px`;
      canvas.style.height = `${Math.ceil(viewport.height)}px`;
      const context = canvas.getContext('2d', { alpha: false });
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      await page.render({ canvasContext: context, viewport }).promise;
      savedTemplateThumbnailCache.set(cacheKey, canvas.toDataURL('image/png'));
      holder.querySelector('span').textContent = 'PDF preview';
    } catch (error) {
      holder.classList.add('is-error');
      holder.querySelector('span').textContent = error.message || 'Preview unavailable.';
    } finally {
      await safeDisposePdfDocument(pdf, task);
    }
  }

  function renderSavedTemplateGallery() {
    const grid = container.querySelector('#pdfTemplateGallery');
    if (!grid) return;
    const filtered = templates.filter(template =>
      template.module_type === selectedModule
      && (templateStatusFilter === 'all'
        || (templateStatusFilter === 'active' ? template.is_active !== false : template.is_active === false))
      && (!templateSearch || `${template.name} ${template.description || ''}`.toLowerCase().includes(templateSearch))
    );
    if (!filtered.length) {
      grid.innerHTML = `<div class="pdf-template-empty-state"><strong>No templates found</strong><span>${templateSearch || templateStatusFilter !== 'all' ? 'Try another search or status filter.' : 'Create a template from a PDF layout to get started.'}</span></div>`;
      return;
    }
    grid.innerHTML = filtered.map(templateCard).join('');
    grid.querySelectorAll('[data-template-menu-toggle]').forEach(button => {
      button.addEventListener('click', event => {
        event.stopPropagation();
        const menu = grid.querySelector(`[data-template-menu="${button.dataset.templateMenuToggle}"]`);
        const open = menu.hidden;
        grid.querySelectorAll('[data-template-menu]').forEach(item => { item.hidden = true; });
        grid.querySelectorAll('[data-template-menu-toggle]').forEach(item => item.setAttribute('aria-expanded', 'false'));
        menu.hidden = !open;
        button.setAttribute('aria-expanded', String(open));
      });
    });
    if (typeof IntersectionObserver !== 'function') {
      grid.querySelectorAll('[data-template-thumbnail]').forEach(holder => {
        const template = filtered.find(item => String(item.id) === holder.dataset.templateThumbnail);
        if (template) loadSavedTemplateThumbnail(template, holder, holder.querySelector('canvas'));
      });
      return;
    }
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        observer.unobserve(entry.target);
        const template = filtered.find(item => String(item.id) === entry.target.dataset.templateThumbnail);
        if (template) loadSavedTemplateThumbnail(template, entry.target, entry.target.querySelector('canvas'));
      });
    }, { rootMargin: '180px' });
    grid.querySelectorAll('[data-template-thumbnail]').forEach(holder => observer.observe(holder));
  }

  function renderList() {
    if (showThemeGallery) {
      container.innerHTML = `
        <div class="pdf-template-chooser-header">
          <div><button type="button" class="btn" id="pdfThemeBack">← Templates</button><h1>Choose a Template</h1><p>Choose an original PDF layout, preview it, then create a module-specific template.</p></div>
          <button type="button" class="btn" id="pdfThemeCreate">Create Custom Style</button>
        </div>
        <section class="pdf-theme-gallery pdf-template-chooser">
          <div class="pdf-theme-filters">
            <label>Search<input class="form-control" id="pdfThemeSearch" type="search" placeholder="Search template styles"></label>
            <label>Category<select class="form-control" id="pdfThemeCategory"><option value="">All categories</option>${PDF_TEMPLATE_CATEGORIES.map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}</select></label>
            <label>Document type<select class="form-control" id="pdfThemeModule">${PDF_TEMPLATE_UI_MODULES.map(item => `<option value="${item.key}" ${item.key === selectedModule ? 'selected' : ''}>${esc(item.label)}</option>`).join('')}</select></label>
            <label>Sort<select class="form-control" id="pdfThemeSort"><option value="recommended">Recommended</option><option value="recent">Recently viewed</option><option value="name">Name</option></select></label>
            <label class="pdf-theme-recommended-filter"><input type="checkbox" id="pdfThemeRecommendedOnly"> Recommended only</label>
          </div>
          <div class="pdf-theme-gallery-grid" id="pdfThemeGalleryGrid"></div>
        </section>`;
      container.querySelector('#pdfThemeBack').addEventListener('click', () => {
        showThemeGallery = false;
        renderList();
      });
      container.querySelector('#pdfThemeCreate').addEventListener('click', createCustomTheme);
      ['#pdfThemeSearch', '#pdfThemeCategory', '#pdfThemeModule', '#pdfThemeSort', '#pdfThemeRecommendedOnly'].forEach(selector => {
        container.querySelector(selector).addEventListener('input', renderThemeGallery);
        container.querySelector(selector).addEventListener('change', () => {
          if (selector === '#pdfThemeModule') selectedModule = container.querySelector(selector).value;
          renderThemeGallery();
        });
      });
      renderThemeGallery();
      return;
    }

    const moduleLabel = PDF_TEMPLATE_MODULES.find(item => item.key === selectedModule)?.label || 'Templates';
    container.innerHTML = `
      <div class="pdf-template-workspace">
        <aside class="pdf-template-module-sidebar" aria-label="Template categories">
          <h2>Templates</h2>
          <nav>${PDF_TEMPLATE_UI_MODULES.map(item => `<button type="button" class="${item.key === selectedModule ? 'is-selected' : ''}" data-template-module="${item.key}">${esc(item.label)}</button>`).join('')}</nav>
        </aside>
        <section class="pdf-template-module-content">
          <header class="pdf-template-module-header">
            <h1>${esc(moduleLabel)} Templates</h1>
            <div class="pdf-template-header-actions">
              <button type="button" class="btn pdf-template-export-name" id="pdfTemplateExportName"><i class="fa-solid fa-gear"></i> Configure Export File Name</button>
              <button type="button" class="btn-primary" id="pdfTemplateCreate">＋ New</button>
              <button type="button" class="btn" id="pdfTemplateCustomize">Customize Layout</button>
            </div>
          </header>
          <div class="pdf-template-filter-row">
            <label class="pdf-template-search"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input id="pdfTemplateSearch" type="search" placeholder="Enter the Template Name" value="${esc(templateSearch)}" aria-label="Search templates by name"></label>
            <label class="pdf-template-status-filter">Status:
              <select id="pdfTemplateStatus"><option value="all" ${templateStatusFilter === 'all' ? 'selected' : ''}>All</option><option value="active" ${templateStatusFilter === 'active' ? 'selected' : ''}>Active</option><option value="inactive" ${templateStatusFilter === 'inactive' ? 'selected' : ''}>Inactive</option></select>
            </label>
          </div>
          <div class="pdf-template-gallery" id="pdfTemplateGallery"></div>
        </section>
      </div>`;
    container.querySelectorAll('[data-template-module]').forEach(button => {
      button.addEventListener('click', () => {
        selectedModule = button.dataset.templateModule;
        localStorage.setItem('pdf-template-selected-module', selectedModule);
        templateStatusFilter = 'all';
        renderList();
      });
    });
    container.querySelector('#pdfTemplateSearch').addEventListener('input', event => {
      templateSearch = event.target.value.trim().toLowerCase();
      renderSavedTemplateGallery();
    });
    container.querySelector('#pdfTemplateStatus').addEventListener('change', event => {
      templateStatusFilter = event.target.value;
      renderSavedTemplateGallery();
    });
    container.querySelector('#pdfTemplateCreate').addEventListener('click', () => {
      showThemeGallery = true;
      renderList();
    });
    container.querySelector('#pdfTemplateExportName').addEventListener('click', openExportFilenameDialog);
    container.querySelector('#pdfTemplateCustomize').addEventListener('click', async () => {
      const target = templates.find(item => item.module_type === selectedModule && item.is_default && item.is_active)
        || templates.find(item => item.module_type === selectedModule && item.is_active);
      if (!target) {
        toast('Create or activate a template for this document type first.', 'error');
        return;
      }
      try {
        const detailed = await fetchTemplateDetail(target.id);
        editor = { ...detailed, configuration: pdfTemplateConfig(detailed.configuration) };
        await renderEditor();
      } catch (error) {
        toast(error.message || 'Unable to load the selected PDF template.', 'error');
      }
    });
    container.querySelector('#pdfTemplateGallery').addEventListener('click', handleTemplateAction);
    renderSavedTemplateGallery();
  }

  async function handleTemplateAction(event) {
    const button = event.target.closest('[data-template-action]');
    if (!button) return;
    const template = templates.find(item => String(item.id) === button.dataset.templateId);
    if (!template) return;
    const action = button.dataset.templateAction;
    if (action === 'preview') {
      openPdfCanvasViewer({
        title: `${template.name} · Preview`,
        subtitle: `${PDF_TEMPLATE_MODULES.find(item => item.key === template.module_type)?.label || template.module_type} · Sample transaction`,
        getUrl: () => `/api/pdf-templates/${template.id}/sample-preview/`
      });
    } else if (action === 'edit') {
      try {
        const detailed = await fetchTemplateDetail(template.id);
        editor = { ...detailed, configuration: pdfTemplateConfig(detailed.configuration) };
        await renderEditor();
      } catch (error) {
        toast(error.message || 'Unable to load the selected PDF template.', 'error');
      }
    } else if (action === 'default') {
      try {
        await api(`/pdf-templates/${template.id}/default/`, { method: 'POST', body: {} });
        toast('Default template updated.', 'success');
        await reload();
      } catch (error) { toast(error.message || 'Failed to set the default template.', 'error'); }
    } else if (action === 'active') {
      try {
        await api(`/pdf-templates/${template.id}/`, {
          method: 'PATCH',
          body: { is_active: !template.is_active }
        });
        toast(template.is_active ? 'Template deactivated.' : 'Template activated.', 'success');
        await reload();
      } catch (error) { toast(error.message || 'Failed to update template status.', 'error'); }
    } else if (action === 'rename') {
      const name = window.prompt('Template name', template.name);
      if (!name || name.trim() === template.name) return;
      try {
        await api(`/pdf-templates/${template.id}/`, { method: 'PATCH', body: { name: name.trim() } });
        toast('Template renamed.', 'success');
        await reload();
      } catch (error) { toast(error.message || 'Failed to rename the template.', 'error'); }
    } else if (action === 'duplicate') {
      const name = window.prompt('Name for the template copy', `Copy of ${template.name}`);
      if (!name) return;
      try {
        const response = await api(`/pdf-templates/${template.id}/duplicate/`, { method: 'POST', body: { name: name.trim() } });
        toast('Template cloned.', 'success');
        await loadTemplates();
        editor = { ...response.template, configuration: pdfTemplateConfig(response.template.configuration) };
        await renderEditor();
      } catch (error) { toast(error.message || 'Failed to clone the template.', 'error'); }
    } else if (action === 'use-for') {
      openUseTemplateForDialog(template);
    } else if (action === 'delete') {
      if (!window.confirm(`Delete "${template.name}"?`)) return;
      try {
        await api(`/pdf-templates/${template.id}/`, { method: 'DELETE' });
        toast('Template deleted.', 'success');
        await reload();
      } catch (error) { toast(error.message || 'Failed to delete the template.', 'error'); }
    }
  }

  function openExportFilenameDialog() {
    const moduleLabel = PDF_TEMPLATE_MODULES.find(item => item.key === selectedModule)?.label || selectedModule;
    const overlay = document.createElement('div');
    overlay.className = 'pdf-template-preview-overlay pdf-export-filename-overlay';
    const placeholders = [
      ['{document}', 'Document Type'], ['{number}', 'Transaction Number'],
      ['{date}', 'Transaction Date'], ['{due date}', 'Due Date'],
      ['{customer}', 'Customer Name'], ['{vendor}', 'Vendor Name'],
      ['{organization}', 'Organization Name'], ['{start date}', 'Start Date'],
      ['{end date}', 'End Date']
    ];
    overlay.innerHTML = `
      <form class="pdf-export-filename-dialog">
        <header><h2>Configure Export File Name</h2><button type="button" class="btn" data-close aria-label="Close">×</button></header>
        <label>File Name<input class="form-control" name="pattern" maxlength="240" required value="{document}-{number}"></label>
        <label>Insert Placeholders<select name="placeholder"><option value="">Choose a placeholder</option>${placeholders.map(([value, label]) => `<option value="${esc(value)}">${esc(label)}</option>`).join('')}</select></label>
        <div class="pdf-export-presets"><span>Pre-defined Formats</span><button type="button" data-pattern="{document}-{number}">Document - Number</button><button type="button" data-pattern="{number}-{customer}">Number - Customer</button><button type="button" data-pattern="{organization}-{document}-{number}">Organization - Document - Number</button></div>
        <p class="pdf-export-filename-preview">Preview: <strong data-preview>—</strong>.pdf</p>
        <footer><button type="button" class="btn" data-close>Cancel</button><button type="submit" class="btn-primary">Save</button></footer>
      </form>`;
    document.body.appendChild(overlay);
    const form = overlay.querySelector('form');
    const input = form.elements.pattern;
    const preview = overlay.querySelector('[data-preview]');
    const close = () => overlay.remove();
    const updatePreview = () => {
      const sample = input.value
        .replace(/\{\{?document\}?\}/gi, moduleLabel)
        .replace(/\{\{?number\}?\}/gi, 'INV-0001')
        .replace(/\{\{?date\}?\}/gi, '2026-12-05')
        .replace(/\{\{?due date\}?\}/gi, '2027-01-04')
        .replace(/\{\{?customer\}?\}/gi, 'Sample Customer')
        .replace(/\{\{?vendor\}?\}/gi, 'Sample Vendor')
        .replace(/\{\{?organization\}?\}/gi, 'Convosis')
        .replace(/\{\{?start date\}?\}/gi, '2026-12-01')
        .replace(/\{\{?end date\}?\}/gi, '2026-12-31')
        .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
      preview.textContent = sample || 'document';
    };
    api(`/pdf-templates/export-filename/?module=${encodeURIComponent(selectedModule)}`)
      .then(result => { input.value = result.pattern || '{document}-{number}'; updatePreview(); })
      .catch(error => toast(error.message || 'Unable to load export filename settings.', 'error'));
    input.addEventListener('input', updatePreview);
    form.elements.placeholder.addEventListener('change', event => {
      if (!event.target.value) return;
      const start = input.selectionStart;
      input.setRangeText(event.target.value, start, input.selectionEnd, 'end');
      event.target.value = '';
      updatePreview();
      input.focus();
    });
    overlay.querySelectorAll('[data-pattern]').forEach(button => button.addEventListener('click', () => {
      input.value = button.dataset.pattern;
      updatePreview();
    }));
    overlay.addEventListener('click', event => {
      if (event.target === overlay || event.target.closest('[data-close]')) close();
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      try {
        await api('/pdf-templates/export-filename/', {
          method: 'PUT',
          body: { module_type: selectedModule, pattern: input.value.trim() }
        });
        close();
        toast(`${moduleLabel} export filename saved.`, 'success');
      } catch (error) { toast(error.message || 'Unable to save export filename settings.', 'error'); }
    });
  }

  function openUseTemplateForDialog(template) {
    const overlay = document.createElement('div');
    overlay.className = 'pdf-template-preview-overlay';
    overlay.innerHTML = `
      <form class="pdf-export-filename-dialog">
        <header><h2>Use This Template For…</h2><button type="button" class="btn" data-close aria-label="Close">×</button></header>
        <label>Module<select class="form-control" name="module">${PDF_TEMPLATE_UI_MODULES.map(module => `<option value="${esc(module.key)}" ${module.key === selectedModule ? 'selected' : ''}>${esc(module.label)}</option>`).join('')}</select></label>
        <label>Template Name<input class="form-control" name="name" maxlength="120" required value="${esc(`${template.name} - Copy`)}"></label>
        <footer><button type="button" class="btn" data-close>Cancel</button><button type="submit" class="btn-primary">Create Copy</button></footer>
      </form>`;
    document.body.appendChild(overlay);
    const close = () => overlay.remove();
    overlay.addEventListener('click', event => {
      if (event.target === overlay || event.target.closest('[data-close]')) close();
    });
    overlay.querySelector('form').addEventListener('submit', async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const module = form.elements.module.value;
      const name = form.elements.name.value.trim();
      if (!name) return;
      try {
        await api(`/pdf-templates/${template.id}/duplicate/`, {
          method: 'POST',
          body: { name, module_type: module }
        });
        selectedModule = module;
        localStorage.setItem('pdf-template-selected-module', module);
        toast('Template copied to the selected module.', 'success');
        close();
        await reload();
      } catch (error) {
        toast(error.message || 'Failed to use this template for the selected module.', 'error');
      }
    });
  }

  async function loadDocuments(module) {
    if (moduleDocumentsCache.has(module)) return moduleDocumentsCache.get(module);
    const endpoint = module === 'customer-statements' ? 'customers' : module;
    const query = module === 'customer-statements'
      ? '?page_size=100'
      : '?page_size=100&ordering=-date';
    const request = api(`${endpoint}/${query}`)
      .then(response => Array.isArray(response) ? response : (response.results || []))
      .catch(error => {
        moduleDocumentsCache.delete(module);
        throw error;
      });
    moduleDocumentsCache.set(module, request);
    return request;
  }

  function readConfiguration() {
    const sectionList = container.querySelector('#pdfTemplateSections');
    const columnList = container.querySelector('#pdfTemplateColumns');
    const visibility = {};
    container.querySelectorAll('[data-section-visible]').forEach(input => {
      visibility[input.dataset.sectionVisible] = input.checked;
    });
    const columns = Array.from(container.querySelectorAll('[data-column-visible]:checked'))
      .map(input => input.dataset.columnVisible);
    const columnLabels = {};
    container.querySelectorAll('[data-column-label]').forEach(input => {
      if (input.value.trim()) columnLabels[input.dataset.columnLabel] = input.value.trim();
    });
    return {
      layout_mode: container.querySelector('#pdfTemplateLayoutMode').value,
      canvas_elements: Object.fromEntries(PDF_TEMPLATE_CANVAS_ELEMENTS.map(([key]) => [
        key,
        { ...editor.configuration.canvas_elements[key] }
      ])),
      page_size: container.querySelector('#pdfTemplatePageSize').value,
      custom_page_size: {
        width: Number(container.querySelector('#pdfTemplateCustomWidth').value),
        height: Number(container.querySelector('#pdfTemplateCustomHeight').value)
      },
      orientation: container.querySelector('#pdfTemplateOrientation').value,
      margins: {
        top: Number(container.querySelector('#pdfTemplateMarginTop').value),
        right: Number(container.querySelector('#pdfTemplateMarginRight').value),
        bottom: Number(container.querySelector('#pdfTemplateMarginBottom').value),
        left: Number(container.querySelector('#pdfTemplateMarginLeft').value)
      },
      font_family: container.querySelector('#pdfTemplateFont').value,
      font_size: Number(container.querySelector('#pdfTemplateFontSize').value),
      heading_size: Number(container.querySelector('#pdfTemplateHeadingSize').value),
      table_padding: Number(container.querySelector('#pdfTemplateTablePadding').value),
      section_spacing_mm: Number(container.querySelector('#pdfTemplateSectionSpacing').value),
      primary_color: container.querySelector('#pdfTemplateColor').value,
      secondary_color: container.querySelector('#pdfTemplateSecondaryColor').value,
      accent_color: container.querySelector('#pdfTemplateAccentColor').value,
      body_color: container.querySelector('#pdfTemplateBodyColor').value,
      heading_color: container.querySelector('#pdfTemplateHeadingColor').value,
      header_background: container.querySelector('#pdfTemplateHeaderBackground').value,
      header_text_color: container.querySelector('#pdfTemplateHeaderTextColor').value,
      table_header_background: container.querySelector('#pdfTemplateTableHeaderBackground').value,
      table_header_text_color: container.querySelector('#pdfTemplateTableHeaderTextColor').value,
      table_border_color: container.querySelector('#pdfTemplateTableBorderColor').value,
      alternate_row_background: container.querySelector('#pdfTemplateAlternateRowColor').value,
      page_background: container.querySelector('#pdfTemplateBackground').value,
      page_background_image: container.querySelector('#pdfTemplateBackgroundImageData').value,
      page_background_image_mode: container.querySelector('#pdfTemplateBackgroundImageMode').value,
      page_border_enabled: container.querySelector('#pdfTemplateBorderEnabled').checked,
      page_border_color: container.querySelector('#pdfTemplateBorderColor').value,
      header_alignment: container.querySelector('#pdfTemplateHeaderAlignment').value,
      show_logo: container.querySelector('#pdfTemplateShowLogo').checked,
      logo_source: container.querySelector('#pdfTemplateLogoSource')?.value || 'organization',
      logo_data: container.querySelector('#pdfTemplateLogoData')?.value || '',
      logo_width_mm: Number(container.querySelector('#pdfTemplateLogoWidth').value),
      logo_height_mm: Number(container.querySelector('#pdfTemplateLogoHeight')?.value || 22),
      logo_position: container.querySelector('#pdfTemplateLogoPosition').value,
      logo_alignment: container.querySelector('#pdfTemplateLogoAlignment')?.value || 'left',
      logo_offset_x_mm: Number(container.querySelector('#pdfTemplateLogoOffsetX')?.value || 0),
      logo_offset_y_mm: Number(container.querySelector('#pdfTemplateLogoOffsetY')?.value || 0),
      logo_placement_mode: container.querySelector('#pdfTemplateLogoPlacement')?.value || 'header',
      logo_x_mm: Number(container.querySelector('#pdfTemplateLogoX')?.value || 12),
      logo_y_mm: Number(container.querySelector('#pdfTemplateLogoY')?.value || 12),
      logo_maintain_aspect_ratio: container.querySelector('#pdfTemplateLogoAspectRatio')?.checked !== false,
      show_company_name: container.querySelector('#pdfTemplateShowCompanyName').checked,
      show_company_details: container.querySelector('#pdfTemplateShowCompanyDetails').checked,
      language: container.querySelector('#pdfTemplateLanguage').value,
      header_text: container.querySelector('#pdfTemplateHeader').value,
      header_font_size: Number(container.querySelector('#pdfTemplateHeaderFontSize').value),
      header_bold: container.querySelector('#pdfTemplateHeaderBold').checked,
      header_page_mode: container.querySelector('#pdfTemplateHeaderPageMode').value,
      footer_text: container.querySelector('#pdfTemplateFooter').value,
      footer_style: container.querySelector('#pdfTemplateFooterStyle').value,
      footer_font_size: Number(container.querySelector('#pdfTemplateFooterFontSize').value),
      footer_alignment: container.querySelector('#pdfTemplateFooterAlignment').value,
      footer_page_number: container.querySelector('#pdfTemplatePageNumber').checked,
      footer_page_number_format: container.querySelector('#pdfTemplatePageNumberFormat').value,
      address_format: container.querySelector('#pdfTemplateAddressFormat').value,
      payment_stub_enabled: container.querySelector('#pdfTemplatePaymentStubEnabled').checked,
      payment_stub_title: container.querySelector('#pdfTemplatePaymentStubTitle').value,
      payment_stub_note: container.querySelector('#pdfTemplatePaymentStubNote').value,
      advanced_tracking_enabled: container.querySelector('#pdfTemplateTrackingEnabled').checked,
      tracking_label: container.querySelector('#pdfTemplateTrackingLabel').value,
      batch_details_enabled: container.querySelector('#pdfTemplateBatchEnabled').checked,
      batch_fields: Object.fromEntries(
        Array.from(container.querySelectorAll('[data-batch-field-visible]')).map(input => [
          input.dataset.batchFieldVisible,
          {
            visible: input.checked,
            label: container.querySelector(`[data-batch-field-label="${input.dataset.batchFieldVisible}"]`).value
          }
        ])
      ),
      serial_details_enabled: container.querySelector('#pdfTemplateSerialEnabled').checked,
      serial_label: container.querySelector('#pdfTemplateSerialLabel').value,
      serial_view: container.querySelector('#pdfTemplateSerialView').value,
      annexure_enabled: container.querySelector('#pdfTemplateAnnexureEnabled').checked,
      annexure_content: container.querySelector('#pdfTemplateAnnexureContent').value,
      annexure_pdf_data: container.querySelector('#pdfTemplateAnnexurePdfData').value,
      annexure_pdf_filename: container.querySelector('#pdfTemplateAnnexurePdfFilename').value,
      document_title: container.querySelector('#pdfTemplateDocumentTitle').value,
      layout_variant: container.querySelector('#pdfTemplateLayoutVariant')?.value || 'standard',
      watermark_text: container.querySelector('#pdfTemplateWatermark')?.value || '',
      custom_text: container.querySelector('#pdfTemplateCustomText').value,
      section_order: Array.from(sectionList.querySelectorAll('[data-sort-section]')).map(row => row.dataset.sortSection),
      visibility,
      columns: Array.from(columnList.querySelectorAll('[data-sort-column]'))
        .filter(row => row.querySelector('[data-column-visible]').checked)
        .map(row => row.dataset.sortColumn)
        .filter(key => columns.includes(key)),
      column_labels: columnLabels,
      column_widths: Object.fromEntries(
        Array.from(container.querySelectorAll('[data-column-width]'))
          .map(input => [input.dataset.columnWidth, Number(input.value)])
      ),
      column_alignments: Object.fromEntries(
        Array.from(container.querySelectorAll('[data-column-alignment]'))
          .map(select => [select.dataset.columnAlignment, select.value])
      ),
      totals_visibility: Object.fromEntries(
        Array.from(container.querySelectorAll('[data-total-visible]'))
          .map(input => [input.dataset.totalVisible, input.checked])
      ),
      totals_labels: Object.fromEntries(
        Array.from(container.querySelectorAll('[data-total-label]'))
          .filter(input => input.value.trim())
          .map(input => [input.dataset.totalLabel, input.value.trim()])
      )
    };
  }

  function currentLogoData(config) {
    if (config.logo_mode === 'custom') return config.logo_data || '';
    if (config.logo_mode === 'organization') return window.APP?.org?.logo_data || '';
    return '';
  }

  function updateLogoStage() {
    renderCanvasStage();
    const stage = container.querySelector('#pdfTemplateLogoStage');
    if (!stage) return;
    const config = readConfiguration();
    const [pageWidth, pageHeight] = pdfTemplatePageDimensions(config);
    stage.style.aspectRatio = `${pageWidth} / ${pageHeight}`;
    const stageWidth = stage.clientWidth;
    if (!stageWidth) return;
    const scale = stageWidth / pageWidth;
    const box = stage.querySelector('[data-logo-drag-box]');
    const image = stage.querySelector('#pdfTemplateLogoStageImage');
    const empty = stage.querySelector('[data-logo-stage-empty]');
    const data = currentLogoData(config);
    const visible = Boolean(config.show_logo && data);
    const width = Math.min(config.logo_width_mm, pageWidth);
    const height = Math.min(config.logo_height_mm, pageHeight);
    let x = config.logo_x_mm;
    let y = config.logo_y_mm;
    if (config.logo_placement_mode === 'header') {
      x = config.logo_alignment === 'right'
        ? pageWidth - config.margins.right - width
        : config.logo_alignment === 'center'
          ? (pageWidth - width) / 2
          : config.margins.left;
      y = config.margins.top;
    }
    x = Math.max(0, Math.min(x, pageWidth - width));
    y = Math.max(0, Math.min(y, pageHeight - height));
    const xInput = container.querySelector('#pdfTemplateLogoX');
    const yInput = container.querySelector('#pdfTemplateLogoY');
    if (Number(xInput.value) !== x) xInput.value = x.toFixed(1);
    if (Number(yInput.value) !== y) yInput.value = y.toFixed(1);
    const company = stage.querySelector('.pdf-template-logo-stage-company');
    let companyLeft = config.margins.left;
    let companyTop = config.margins.top;
    let companyWidth = pageWidth - config.margins.left - config.margins.right;
    if (config.logo_placement_mode === 'header' && visible) {
      if (config.logo_alignment === 'left') {
        companyLeft = x + width + 7;
        companyWidth = Math.max(20, pageWidth - companyLeft - config.margins.right);
      } else if (config.logo_alignment === 'right') {
        companyWidth = Math.max(20, x - config.margins.left - 7);
      } else {
        companyTop = y + height + 5;
      }
    }
    company.style.left = `${companyLeft * scale}px`;
    company.style.top = `${companyTop * scale}px`;
    company.style.width = `${companyWidth * scale}px`;
    box.hidden = !visible;
    empty.hidden = visible;
    if (!visible) {
      empty.textContent = config.show_logo ? 'Choose or upload a logo to position it.' : 'Logo is hidden. Enable Show logo to preview it.';
      return;
    }
    if (image.src !== data) image.src = data;
    box.style.left = `${x * scale}px`;
    box.style.top = `${y * scale}px`;
    box.style.width = `${width * scale}px`;
    box.style.height = `${height * scale}px`;
    image.style.objectFit = config.logo_aspect_ratio_locked ? 'contain' : 'fill';
  }

  function markEditorDirty() {
    editorDirty = true;
  }

  function scheduleInlinePreview() {
    if (inlinePreviewTimer) clearTimeout(inlinePreviewTimer);
    inlinePreviewTimer = setTimeout(() => {
      inlinePreviewTimer = null;
      updateInlinePreview();
    }, 350);
  }

  function canvasElementSnapshot() {
    return JSON.stringify(editor.configuration.canvas_elements);
  }

  function storeCanvasHistory(snapshot = canvasElementSnapshot()) {
    canvasUndoStack.push(snapshot);
    if (canvasUndoStack.length > 50) canvasUndoStack.shift();
    canvasRedoStack = [];
  }

  function canvasElementValues(element) {
    const config = pdfTemplateConfig(editor.configuration);
    editor.configuration = config;
    const [pageWidth, pageHeight] = pdfTemplatePageDimensions(config);
    const [key, label, sample] = PDF_TEMPLATE_CANVAS_ELEMENTS.find(([itemKey]) => itemKey === element);
    const item = editor.configuration.canvas_elements[key];
    return { key, label, sample, item, pageWidth, pageHeight };
  }

  function renderCanvasStage() {
    const stage = container.querySelector('#pdfTemplateFreeCanvasStage');
    if (!stage || !editor) return;
    const config = pdfTemplateConfig(editor.configuration);
    const [pageWidth, pageHeight] = pdfTemplatePageDimensions(config);
    stage.style.aspectRatio = `${pageWidth} / ${pageHeight}`;
    stage.classList.toggle(
      'is-snap-active',
      Boolean(container.querySelector('#pdfTemplateCanvasSnap')?.checked),
    );
    PDF_TEMPLATE_CANVAS_ELEMENTS.forEach(([key, _label, sample]) => {
      const node = stage.querySelector(`[data-canvas-element="${key}"]`);
      if (!node) return;
      const item = config.canvas_elements[key];
      const visible = item.visible && (key !== 'logo' || config.show_logo);
      node.classList.toggle('is-hidden', !visible);
      node.classList.toggle('is-selected', key === selectedCanvasElement);
      node.style.left = `${item.x * 100}%`;
      node.style.top = `${item.y * 100}%`;
      node.style.width = `${item.width * 100}%`;
      node.style.height = `${item.height * 100}%`;
      node.style.textAlign = item.alignment;
      node.style.fontSize = `${item.font_size}px`;
      node.style.fontWeight = item.bold ? '700' : '400';
      node.style.color = item.color;
      const content = node.querySelector('span');
      if (key === 'logo') {
        const data = currentLogoData(config);
        content.innerHTML = data ? `<img src="${esc(data)}" alt="">` : esc(sample);
      }
    });
  }

  function syncCanvasElementControls() {
    const select = container.querySelector('#pdfTemplateCanvasElement');
    if (!select) return;
    select.value = selectedCanvasElement;
    const { item } = canvasElementValues(selectedCanvasElement);
    container.querySelector('#pdfTemplateCanvasX').value = (item.x * 100).toFixed(1);
    container.querySelector('#pdfTemplateCanvasY').value = (item.y * 100).toFixed(1);
    container.querySelector('#pdfTemplateCanvasWidth').value = (item.width * 100).toFixed(1);
    container.querySelector('#pdfTemplateCanvasHeight').value = (item.height * 100).toFixed(1);
    container.querySelector('#pdfTemplateCanvasFontSize').value = item.font_size;
    container.querySelector('#pdfTemplateCanvasAlignment').value = item.alignment;
    container.querySelector('#pdfTemplateCanvasColor').value = item.color;
    container.querySelector('#pdfTemplateCanvasVisible').checked = item.visible;
    container.querySelector('#pdfTemplateCanvasBold').checked = item.bold;
  }

  function syncCanvasLogoToLegacyFields() {
    const { item } = canvasElementValues('logo');
    const widthMm = pdfTemplatePageDimensions(pdfTemplateConfig(editor.configuration))[0];
    const heightMm = pdfTemplatePageDimensions(pdfTemplateConfig(editor.configuration))[1];
    container.querySelector('#pdfTemplateLogoX').value = (item.x * widthMm).toFixed(1);
    container.querySelector('#pdfTemplateLogoY').value = (item.y * heightMm).toFixed(1);
    container.querySelector('#pdfTemplateLogoWidth').value = (item.width * widthMm).toFixed(1);
    container.querySelector('#pdfTemplateLogoHeight').value = (item.height * heightMm).toFixed(1);
    editor.configuration.logo_placement_mode = 'free';
  }

  function wireCanvasEditor() {
    const stage = container.querySelector('#pdfTemplateFreeCanvasStage');
    if (!stage) return;
    canvasUndoStack = [];
    canvasRedoStack = [];
    syncCanvasElementControls();
    renderCanvasStage();
    let pointerState = null;
    let controlStartSnapshot = null;
    stage.addEventListener('pointerdown', event => {
      const node = event.target.closest('[data-canvas-element]');
      if (!node || (event.button !== undefined && event.button !== 0)) return;
      const key = node.dataset.canvasElement;
      const item = editor.configuration.canvas_elements[key];
      if (!item.visible) return;
      selectedCanvasElement = key;
      syncCanvasElementControls();
      const rect = stage.getBoundingClientRect();
      pointerState = {
        key,
        startX: event.clientX,
        startY: event.clientY,
        stageWidth: rect.width,
        stageHeight: rect.height,
        item: { ...item },
        corner: event.target.closest('[data-canvas-resize]')?.dataset.canvasResize || ''
      };
      storeCanvasHistory();
      node.setPointerCapture(event.pointerId);
      event.preventDefault();
      renderCanvasStage();
    });
    stage.addEventListener('pointermove', event => {
      if (!pointerState) return;
      const { key, item: start, stageWidth, stageHeight, corner } = pointerState;
      const selected = editor.configuration.canvas_elements[key];
      const snap = container.querySelector('#pdfTemplateCanvasSnap').checked;
      const snapValue = value => snap ? Math.round(value * 100) / 100 : value;
      const deltaX = (event.clientX - pointerState.startX) / stageWidth;
      const deltaY = (event.clientY - pointerState.startY) / stageHeight;
      let x = start.x;
      let y = start.y;
      let width = start.width;
      let height = start.height;
      if (!corner) {
        x = snapValue(start.x + deltaX);
        y = snapValue(start.y + deltaY);
      } else {
        if (corner.endsWith('w')) {
          x = snapValue(start.x + deltaX);
          width = start.width - (x - start.x);
        } else {
          width = snapValue(start.width + deltaX);
        }
        if (corner.startsWith('n')) {
          y = snapValue(start.y + deltaY);
          height = start.height - (y - start.y);
        } else {
          height = snapValue(start.height + deltaY);
        }
      }
      width = Math.max(0.01, Math.min(width, 1 - x));
      height = Math.max(0.01, Math.min(height, 1 - y));
      x = Math.max(0, Math.min(x, 1 - width));
      y = Math.max(0, Math.min(y, 1 - height));
      Object.assign(selected, { x, y, width, height });
      if (key === 'logo') syncCanvasLogoToLegacyFields();
      markEditorDirty();
      syncCanvasElementControls();
      renderCanvasStage();
    });
    const stopDrag = () => {
      if (!pointerState) return;
      pointerState = null;
      scheduleInlinePreview();
    };
    stage.addEventListener('pointerup', stopDrag);
    stage.addEventListener('pointercancel', stopDrag);
    container.querySelector('#pdfTemplateCanvasElement').addEventListener('change', event => {
      selectedCanvasElement = event.target.value;
      syncCanvasElementControls();
      renderCanvasStage();
    });
    const canvasInputs = [
      '#pdfTemplateCanvasX', '#pdfTemplateCanvasY', '#pdfTemplateCanvasWidth',
      '#pdfTemplateCanvasHeight', '#pdfTemplateCanvasFontSize',
      '#pdfTemplateCanvasAlignment', '#pdfTemplateCanvasColor',
      '#pdfTemplateCanvasVisible', '#pdfTemplateCanvasBold'
    ].map(selector => container.querySelector(selector));
    canvasInputs.forEach(input => {
      input.addEventListener('focus', () => { controlStartSnapshot = canvasElementSnapshot(); });
      const update = () => {
        const { item } = canvasElementValues(selectedCanvasElement);
        item.x = Number(container.querySelector('#pdfTemplateCanvasX').value) / 100;
        item.y = Number(container.querySelector('#pdfTemplateCanvasY').value) / 100;
        item.width = Number(container.querySelector('#pdfTemplateCanvasWidth').value) / 100;
        item.height = Number(container.querySelector('#pdfTemplateCanvasHeight').value) / 100;
        item.font_size = Number(container.querySelector('#pdfTemplateCanvasFontSize').value);
        item.alignment = container.querySelector('#pdfTemplateCanvasAlignment').value;
        item.color = container.querySelector('#pdfTemplateCanvasColor').value;
        item.visible = container.querySelector('#pdfTemplateCanvasVisible').checked;
        item.bold = container.querySelector('#pdfTemplateCanvasBold').checked;
        if (selectedCanvasElement === 'logo') syncCanvasLogoToLegacyFields();
        markEditorDirty();
        renderCanvasStage();
      };
      input.addEventListener('input', () => {
        update();
        scheduleInlinePreview();
      });
      input.addEventListener('change', () => {
        if (controlStartSnapshot && controlStartSnapshot !== canvasElementSnapshot()) {
          storeCanvasHistory(controlStartSnapshot);
        }
        controlStartSnapshot = null;
        update();
        scheduleInlinePreview();
      });
    });
    container.querySelector('#pdfTemplateCanvasSnap').addEventListener('change', renderCanvasStage);
    container.querySelector('#pdfTemplateCanvasUndo').addEventListener('click', () => {
      if (!canvasUndoStack.length) return;
      canvasRedoStack.push(canvasElementSnapshot());
      editor.configuration.canvas_elements = JSON.parse(canvasUndoStack.pop());
      syncCanvasElementControls();
      renderCanvasStage();
      markEditorDirty();
      scheduleInlinePreview();
    });
    container.querySelector('#pdfTemplateCanvasRedo').addEventListener('click', () => {
      if (!canvasRedoStack.length) return;
      canvasUndoStack.push(canvasElementSnapshot());
      editor.configuration.canvas_elements = JSON.parse(canvasRedoStack.pop());
      syncCanvasElementControls();
      renderCanvasStage();
      markEditorDirty();
      scheduleInlinePreview();
    });
    container.querySelector('#pdfTemplateCanvasReset').addEventListener('click', () => {
      if (!window.confirm('Reset all free-position elements to the default layout?')) return;
      storeCanvasHistory();
      editor.configuration.canvas_elements = JSON.parse(JSON.stringify(PDF_TEMPLATE_DEFAULT_CONFIG.canvas_elements));
      syncCanvasElementControls();
      renderCanvasStage();
      markEditorDirty();
      scheduleInlinePreview();
    });
    if (window.ResizeObserver) {
      canvasStageObserver = new ResizeObserver(renderCanvasStage);
      canvasStageObserver.observe(stage);
    }
  }

  function clampLogoSize(value) {
    return Math.max(1, Math.min(80, Number(value) || 1));
  }

  function updateLockedLogoDimensions(targetId) {
    const widthInput = container.querySelector('#pdfTemplateLogoWidth');
    const heightInput = container.querySelector('#pdfTemplateLogoHeight');
    if (!container.querySelector('#pdfTemplateLogoAspectRatio').checked) return;
    const aspectRatio = Number(editor.configuration.logo_aspect_ratio) || 35 / 22;
    if (targetId === 'pdfTemplateLogoHeight') {
      widthInput.value = clampLogoSize(Number(heightInput.value) * aspectRatio).toFixed(1);
    } else {
      heightInput.value = clampLogoSize(Number(widthInput.value) / aspectRatio).toFixed(1);
    }
  }

  function wireLogoEditor() {
    const logoStage = container.querySelector('#pdfTemplateLogoStage');
    if (!logoStage) return;
    let pointerState = null;
    logoStage.addEventListener('pointerdown', event => {
      const box = event.target.closest('[data-logo-drag-box]');
      if (!box || box.hidden || (event.button !== undefined && event.button !== 0)) return;
      const config = readConfiguration();
      const [pageWidth, pageHeight] = pdfTemplatePageDimensions(config);
      const rect = logoStage.getBoundingClientRect();
      pointerState = {
        startX: event.clientX,
        startY: event.clientY,
        scale: rect.width / pageWidth,
        x: config.logo_x_mm,
        y: config.logo_y_mm,
        width: config.logo_width_mm,
        height: config.logo_height_mm,
        ratio: Number(editor.configuration.logo_aspect_ratio) || 35 / 22,
        corner: event.target.closest('[data-logo-resize]')?.dataset.logoResize || ''
      };
      box.setPointerCapture(event.pointerId);
      event.preventDefault();
    });
    logoStage.addEventListener('pointermove', event => {
      if (!pointerState) return;
      const config = readConfiguration();
      const [pageWidth, pageHeight] = pdfTemplatePageDimensions(config);
      const deltaX = (event.clientX - pointerState.startX) / pointerState.scale;
      const deltaY = (event.clientY - pointerState.startY) / pointerState.scale;
      let x = pointerState.x;
      let y = pointerState.y;
      let width = pointerState.width;
      let height = pointerState.height;
      const corner = pointerState.corner;
      if (!corner) {
        x += deltaX;
        y += deltaY;
      } else if (config.logo_aspect_ratio_locked) {
        const horizontalDelta = corner.endsWith('e') ? deltaX : -deltaX;
        const verticalDelta = corner.startsWith('s') ? deltaY : -deltaY;
        if (Math.abs(horizontalDelta) >= Math.abs(verticalDelta * pointerState.ratio)) {
          width = Math.max(
            Math.max(1, pointerState.ratio),
            Math.min(Math.min(80, 80 * pointerState.ratio), pointerState.width + horizontalDelta)
          );
          height = width / pointerState.ratio;
        } else {
          height = Math.max(
            Math.max(1, 1 / pointerState.ratio),
            Math.min(Math.min(80, 80 / pointerState.ratio), pointerState.height + verticalDelta)
          );
          width = height * pointerState.ratio;
        }
        if (corner.endsWith('w')) x += pointerState.width - width;
        if (corner.startsWith('n')) y += pointerState.height - height;
      } else {
        if (corner.endsWith('w')) {
          width -= deltaX;
          x += deltaX;
        } else {
          width += deltaX;
        }
        if (corner.startsWith('n')) {
          height -= deltaY;
          y += deltaY;
        } else {
          height += deltaY;
        }
        width = clampLogoSize(width);
        height = clampLogoSize(height);
      }
      width = Math.min(width, pageWidth);
      height = Math.min(height, pageHeight);
      x = Math.max(0, Math.min(x, pageWidth - width));
      y = Math.max(0, Math.min(y, pageHeight - height));
      container.querySelector('#pdfTemplateLogoX').value = x.toFixed(1);
      container.querySelector('#pdfTemplateLogoY').value = y.toFixed(1);
      container.querySelector('#pdfTemplateLogoWidth').value = width.toFixed(1);
      container.querySelector('#pdfTemplateLogoHeight').value = height.toFixed(1);
      editor.configuration.logo_placement_mode = 'free';
      markEditorDirty();
      updateLogoStage();
    });
    const stopLogoDrag = () => {
      if (!pointerState) return;
      pointerState = null;
      scheduleInlinePreview();
    };
    logoStage.addEventListener('pointerup', stopLogoDrag);
    logoStage.addEventListener('pointercancel', stopLogoDrag);
    updateLogoStage();
    if (window.ResizeObserver) {
      logoStageObserver = new ResizeObserver(updateLogoStage);
      logoStageObserver.observe(logoStage);
    }

    container.querySelector('#pdfTemplateLogoUpload').addEventListener('click', () => {
      container.querySelector('#pdfTemplateLogoFile').click();
    });
    container.querySelector('#pdfTemplateLogoReplace').addEventListener('click', () => {
      container.querySelector('#pdfTemplateLogoFile').click();
    });
    container.querySelector('#pdfTemplateLogoRemove').addEventListener('click', () => {
      editor.configuration.logo_data = '';
      container.querySelector('#pdfTemplateLogoMode').value = 'none';
      markEditorDirty();
      updateLogoStage();
      scheduleInlinePreview();
    });
    container.querySelector('#pdfTemplateLogoFile').addEventListener('change', async event => {
      const file = event.target.files?.[0];
      if (!file) return;
      try {
        const logo = await readPdfTemplateLogo(file);
        const widthInput = container.querySelector('#pdfTemplateLogoWidth');
        const heightInput = container.querySelector('#pdfTemplateLogoHeight');
        editor.configuration = {
          ...editor.configuration,
          logo_data: logo.data,
          logo_mode: 'custom',
          logo_aspect_ratio: logo.aspectRatio,
          logo_aspect_ratio_locked: true,
          logo_placement_mode: editor.configuration.logo_placement_mode || 'header'
        };
        container.querySelector('#pdfTemplateLogoMode').value = 'custom';
        container.querySelector('#pdfTemplateShowLogo').checked = true;
        container.querySelector('#pdfTemplateLogoAspectRatio').checked = true;
        if (editor.configuration.layout_mode === 'canvas') {
          const [pageWidth, pageHeight] = pdfTemplatePageDimensions(readConfiguration());
          const logoElement = editor.configuration.canvas_elements.logo;
          logoElement.width = Number(widthInput.value) / pageWidth;
          logoElement.height = Number(heightInput.value) / pageHeight;
          syncCanvasElementControls();
        }
        markEditorDirty();
        updateLogoStage();
        scheduleInlinePreview();
        toast('Logo added to this template. Save the template to keep it.', 'success');
      } catch (error) {
        toast(error.message || 'The logo could not be uploaded.', 'error');
      } finally {
        event.target.value = '';
      }
    });
    container.querySelector('#pdfTemplateLogoReset').addEventListener('click', () => {
      container.querySelector('#pdfTemplateLogoX').value = '14';
      container.querySelector('#pdfTemplateLogoY').value = '14';
      editor.configuration.logo_placement_mode = 'header';
      markEditorDirty();
      updateLogoStage();
      scheduleInlinePreview();
    });

    container.querySelectorAll('.pdf-template-editor-meta input, .pdf-template-editor-meta select, .pdf-template-properties input, .pdf-template-properties select, .pdf-template-properties textarea').forEach(input => {
      const handleChange = () => {
        markEditorDirty();
        if (input.id === 'pdfTemplateLogoWidth' || input.id === 'pdfTemplateLogoHeight') {
          updateLockedLogoDimensions(input.id);
        }
        if (input.id === 'pdfTemplateLogoX' || input.id === 'pdfTemplateLogoY') {
          editor.configuration.logo_placement_mode = 'free';
        }
        if (input.id === 'pdfTemplateLogoAspectRatio') {
          editor.configuration.logo_aspect_ratio_locked = input.checked;
          if (input.checked) updateLockedLogoDimensions('pdfTemplateLogoWidth');
        }
        if (
          editor.configuration.layout_mode === 'canvas'
          && ['pdfTemplateLogoX', 'pdfTemplateLogoY', 'pdfTemplateLogoWidth', 'pdfTemplateLogoHeight'].includes(input.id)
        ) {
          const [pageWidth, pageHeight] = pdfTemplatePageDimensions(readConfiguration());
          const logoElement = editor.configuration.canvas_elements.logo;
          logoElement.x = Number(container.querySelector('#pdfTemplateLogoX').value) / pageWidth;
          logoElement.y = Number(container.querySelector('#pdfTemplateLogoY').value) / pageHeight;
          logoElement.width = Number(container.querySelector('#pdfTemplateLogoWidth').value) / pageWidth;
          logoElement.height = Number(container.querySelector('#pdfTemplateLogoHeight').value) / pageHeight;
          syncCanvasElementControls();
        }
        updateLogoStage();
        scheduleInlinePreview();
      };
      input.addEventListener('input', handleChange);
      input.addEventListener('change', handleChange);
    });
  }

  async function updateInlinePreview() {
    const holder = container.querySelector('#pdfTemplateInlinePreview');
    const record = container.querySelector('#pdfTemplateDocument');
    if (inlinePreviewController) inlinePreviewController.abort();
    if (inlinePreviewRenderTask) inlinePreviewRenderTask.cancel();
    if (inlinePreviewLoadingTask) {
      await safeDisposePdfLoadingTask(inlinePreviewLoadingTask);
      inlinePreviewLoadingTask = null;
    }
    if (!holder) return;
    const canvas = holder.querySelector('canvas');
    const status = holder.querySelector('[data-inline-preview-status]');
    const requestId = ++inlinePreviewRequest;
    if (!record || !record.value) {
      status.textContent = 'Choose a saved transaction to preview the current template settings.';
      status.classList.remove('is-hidden', 'is-error');
      return;
    }
    inlinePreviewController = new AbortController();
    status.textContent = 'Loading generated PDF preview…';
    status.classList.remove('is-hidden', 'is-error');
    try {
      const unsavedConfiguration = readConfiguration();
      const previewConfiguration = { ...unsavedConfiguration, show_logo: false };
      const response = await fetch(pdfTemplateRenderUrl(editor.module_type, record.value, editor.id), {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Accept': 'application/pdf',
          'Content-Type': 'application/json',
          'X-CSRFToken': csrf()
        },
        body: JSON.stringify({ configuration: previewConfiguration }),
        signal: inlinePreviewController.signal
      });
      if (!response.ok) throw new Error(`Preview request failed (${response.status}).`);
      if (!(response.headers.get('content-type') || '').toLowerCase().includes('application/pdf')) {
        throw new Error('The preview endpoint did not return a PDF document.');
      }
      const bytes = await response.arrayBuffer();
      if (requestId !== inlinePreviewRequest) return;
      if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') throw new Error('The preview response is not a valid PDF file.');
      const pdfjs = await loadPdfJs();
      if (requestId !== inlinePreviewRequest) return;
      inlinePreviewLoadingTask = pdfjs.getDocument({
        data: new Uint8Array(bytes),
        cMapUrl: '/static/books/vendor/pdfjs/cmaps/',
        cMapPacked: true,
        standardFontDataUrl: '/static/books/vendor/pdfjs/standard_fonts/',
        wasmUrl: '/static/books/vendor/pdfjs/wasm/',
        isEvalSupported: false
      });
      const pdf = await inlinePreviewLoadingTask.promise;
      if (requestId !== inlinePreviewRequest) return;
      const page = await pdf.getPage(1);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(1.25, Math.max(.3, (holder.clientWidth - 24) / base.width));
      const viewport = page.getViewport({ scale });
      const pixelRatio = window.devicePixelRatio || 1;
      canvas.width = Math.ceil(viewport.width * pixelRatio);
      canvas.height = Math.ceil(viewport.height * pixelRatio);
      canvas.style.width = `${Math.ceil(viewport.width)}px`;
      canvas.style.height = `${Math.ceil(viewport.height)}px`;
      const context = canvas.getContext('2d', { alpha: false });
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      inlinePreviewRenderTask = page.render({ canvasContext: context, viewport });
      await inlinePreviewRenderTask.promise;
      const logoBox = holder.querySelector('#pdfTemplateInlineLogoBox');
      const logoImage = holder.querySelector('#pdfTemplateInlineLogo');
      if (logoBox && logoImage) {
        const [pageWidthMm, pageHeightMm] = pdfTemplatePageDimensions(unsavedConfiguration);
        const widthPerMm = canvas.clientWidth / pageWidthMm;
        const heightPerMm = canvas.clientHeight / pageHeightMm;
        const logoSource = unsavedConfiguration.logo_source === 'custom'
          ? unsavedConfiguration.logo_data
          : unsavedConfiguration.logo_source === 'organization'
            ? (window.APP?.org?.logo_data || '')
            : '';
        if (!unsavedConfiguration.show_logo || !logoSource) {
          logoBox.classList.remove('is-visible');
          logoImage.removeAttribute('src');
        } else {
          logoImage.src = logoSource;
          logoBox.classList.add('is-visible');
          logoBox.classList.toggle('is-aspect-locked', unsavedConfiguration.logo_maintain_aspect_ratio);
          const position = unsavedConfiguration.logo_position || 'top-left';
          const anchoredX = position.includes('right')
            ? pageWidthMm - unsavedConfiguration.logo_width_mm - 12
            : position.includes('center')
              ? (pageWidthMm - unsavedConfiguration.logo_width_mm) / 2
              : 12;
          const anchoredY = position.includes('top') ? 12 : 25;
          const logoX = unsavedConfiguration.logo_placement_mode === 'free'
            ? unsavedConfiguration.logo_x_mm
            : anchoredX + unsavedConfiguration.logo_offset_x_mm;
          const logoY = unsavedConfiguration.logo_placement_mode === 'free'
            ? unsavedConfiguration.logo_y_mm
            : anchoredY - unsavedConfiguration.logo_offset_y_mm;
          let displayWidth = unsavedConfiguration.logo_width_mm;
          let displayHeight = unsavedConfiguration.logo_height_mm;
          if (unsavedConfiguration.logo_maintain_aspect_ratio
            && logoImage.naturalWidth && logoImage.naturalHeight) {
            const fitScale = Math.min(
              displayWidth / logoImage.naturalWidth,
              displayHeight / logoImage.naturalHeight
            );
            displayWidth = logoImage.naturalWidth * fitScale;
            displayHeight = logoImage.naturalHeight * fitScale;
          }
          logoBox.style.left = `${logoX * widthPerMm}px`;
          logoBox.style.top = `${logoY * heightPerMm}px`;
          logoBox.style.width = `${displayWidth * widthPerMm}px`;
          logoBox.style.height = `${displayHeight * heightPerMm}px`;
          if (!logoBox.dataset.interactionBound) {
            logoBox.dataset.interactionBound = '1';
            let gesture = null;
            logoBox.addEventListener('pointerdown', event => {
              if (!logoBox.classList.contains('is-visible')) return;
              event.preventDefault();
              const handle = event.target.closest('[data-logo-resize]');
              const boxRect = logoBox.getBoundingClientRect();
              const canvasRect = canvas.getBoundingClientRect();
              const current = readConfiguration();
              const [currentPageWidth, currentPageHeight] = pdfTemplatePageDimensions(current);
              const currentWidthPerMm = canvas.clientWidth / currentPageWidth;
              const currentHeightPerMm = canvas.clientHeight / currentPageHeight;
              let currentWidth = current.logo_width_mm;
              let currentHeight = current.logo_height_mm;
              if (current.logo_maintain_aspect_ratio
                && logoImage.naturalWidth && logoImage.naturalHeight) {
                const fitScale = Math.min(
                  currentWidth / logoImage.naturalWidth,
                  currentHeight / logoImage.naturalHeight
                );
                currentWidth = logoImage.naturalWidth * fitScale;
                currentHeight = logoImage.naturalHeight * fitScale;
                container.querySelector('#pdfTemplateLogoWidth').value = String(currentWidth);
                container.querySelector('#pdfTemplateLogoHeight').value = String(currentHeight);
              }
              const currentX = current.logo_placement_mode === 'free'
                ? current.logo_x_mm
                : (boxRect.left - canvasRect.left) / currentWidthPerMm;
              const currentY = current.logo_placement_mode === 'free'
                ? current.logo_y_mm
                : (boxRect.top - canvasRect.top) / currentHeightPerMm;
              container.querySelector('#pdfTemplateLogoPlacement').value = 'free';
              container.querySelector('#pdfTemplateLogoX').value = String(currentX);
              container.querySelector('#pdfTemplateLogoY').value = String(currentY);
              gesture = {
                type: handle ? 'resize' : 'move',
                corner: handle?.dataset.logoResize || '',
                pointerX: event.clientX,
                pointerY: event.clientY,
                x: currentX,
                y: currentY,
                width: currentWidth,
                height: currentHeight,
                pageWidth: currentPageWidth,
                pageHeight: currentPageHeight,
                widthPerMm: currentWidthPerMm,
                heightPerMm: currentHeightPerMm,
              };
              logoBox.setPointerCapture(event.pointerId);
            });
            logoBox.addEventListener('pointermove', event => {
              if (!gesture) return;
              const current = readConfiguration();
              const deltaX = (event.clientX - gesture.pointerX) / gesture.widthPerMm;
              const deltaY = (event.clientY - gesture.pointerY) / gesture.heightPerMm;
              let x = gesture.x;
              let y = gesture.y;
              let width = gesture.width;
              let height = gesture.height;
              if (gesture.type === 'move') {
                x += deltaX;
                y += deltaY;
              } else {
                const west = gesture.corner.includes('w');
                const north = gesture.corner.includes('n');
                if (current.logo_maintain_aspect_ratio) {
                  const widthFactor = (west ? -deltaX : deltaX) / gesture.width;
                  const heightFactor = (north ? -deltaY : deltaY) / gesture.height;
                  const minimumFactor = Math.max(10 / gesture.width, 5 / gesture.height);
                  const maximumFactor = Math.min(80 / gesture.width, 60 / gesture.height);
                  const factor = Math.max(minimumFactor, Math.min(
                    maximumFactor,
                    1 + (Math.abs(widthFactor) >= Math.abs(heightFactor) ? widthFactor : heightFactor)
                  ));
                  width = gesture.width * factor;
                  height = gesture.height * factor;
                } else {
                  width = Math.max(10, Math.min(80, gesture.width + (west ? -deltaX : deltaX)));
                  height = Math.max(5, Math.min(60, gesture.height + (north ? -deltaY : deltaY)));
                }
                if (west) x += gesture.width - width;
                if (north) y += gesture.height - height;
              }
              width = Math.min(width, gesture.pageWidth);
              height = Math.min(height, gesture.pageHeight);
              x = Math.max(0, Math.min(gesture.pageWidth - width, x));
              y = Math.max(0, Math.min(gesture.pageHeight - height, y));
              container.querySelector('#pdfTemplateLogoWidth').value = String(Math.round(width * 10) / 10);
              container.querySelector('#pdfTemplateLogoHeight').value = String(Math.round(height * 10) / 10);
              container.querySelector('#pdfTemplateLogoX').value = String(Math.round(x * 10) / 10);
              container.querySelector('#pdfTemplateLogoY').value = String(Math.round(y * 10) / 10);
              logoBox.style.left = `${x * gesture.widthPerMm}px`;
              logoBox.style.top = `${y * gesture.heightPerMm}px`;
              logoBox.style.width = `${width * gesture.widthPerMm}px`;
              logoBox.style.height = `${height * gesture.heightPerMm}px`;
            });
            logoBox.addEventListener('pointerup', event => {
              if (!gesture) return;
              gesture = null;
              logoBox.releasePointerCapture(event.pointerId);
              updateInlinePreview();
            });
            logoBox.addEventListener('pointercancel', () => { gesture = null; });
          }
        }
      }
      if (requestId === inlinePreviewRequest) status.classList.add('is-hidden');
      await safeDisposePdfDocument(pdf, inlinePreviewLoadingTask);
      inlinePreviewLoadingTask = null;
    } catch (error) {
      if (error?.name === 'AbortError' || requestId !== inlinePreviewRequest) return;
      status.textContent = error.message || 'Unable to load the PDF preview.';
      status.classList.remove('is-hidden');
      status.classList.add('is-error');
    }
  }

  async function renderEditor() {
    if (logoStageObserver) {
      logoStageObserver.disconnect();
      logoStageObserver = null;
    }
    if (canvasStageObserver) {
      canvasStageObserver.disconnect();
      canvasStageObserver = null;
    }
    editorDirty = false;
    inlinePreviewRequest++;
    if (inlinePreviewController) inlinePreviewController.abort();
    if (inlinePreviewRenderTask) inlinePreviewRenderTask.cancel();
    if (inlinePreviewLoadingTask) {
      await safeDisposePdfLoadingTask(inlinePreviewLoadingTask);
      inlinePreviewLoadingTask = null;
    }
    const config = pdfTemplateConfig(editor.configuration);
    editor.configuration = config;
    const canvasLogoData = currentLogoData(config);
    const isExpenseLegacyEditor = editor.module_type === 'expenses';
    const order = [...config.section_order, ...PDF_TEMPLATE_SECTIONS.map(([key]) => key)]
      .filter((key, index, list) => PDF_TEMPLATE_SECTIONS.some(([section]) => section === key) && list.indexOf(key) === index);
    const editorHeader = isExpenseLegacyEditor
      ? `<div class="settings-page-header">
          <div class="settings-page-header-left">
            <h1>${editor.id ? 'Edit PDF Template' : 'Create PDF Template'}</h1>
            <p>Arrange sections, set visibility and adjust page and item-table properties.</p>
          </div>
          <div class="settings-page-header-right">
            <button type="button" class="btn" id="pdfTemplateBack">Back to Templates</button>
            <button type="button" class="btn" id="pdfTemplateReset">Reset to Default</button>
            <button type="button" class="btn-primary" id="pdfTemplateSave">Save Template</button>
          </div>
        </div>`
      : `<header class="pdf-template-editor-topbar">
          <h1>${editor.id ? 'Edit Template' : 'New Template'}</h1>
          <div class="pdf-template-editor-topbar-actions">
            <button type="button" class="btn" id="pdfTemplateRefreshPreview">⟳ <span>Refresh Preview</span></button>
            <button type="button" class="btn-primary" id="pdfTemplateSave">Save</button>
            <button type="button" class="pdf-template-editor-close" id="pdfTemplateBack" aria-label="Close editor">×</button>
          </div>
        </header>`;
    container.innerHTML = `
      ${editorHeader}
      <div class="pdf-template-editor-meta">
        <label>Template Name<input class="form-control" id="pdfTemplateName" maxlength="120" value="${esc(editor.name)}" required></label>
        <label>Description<input class="form-control" id="pdfTemplateDescription" maxlength="2000" value="${esc(editor.description || '')}"></label>
        <label>Document Type<select class="form-control" id="pdfTemplateModule">${(isExpenseLegacyEditor ? PDF_TEMPLATE_MODULES : PDF_TEMPLATE_UI_MODULES).map(item => `<option value="${item.key}" ${item.key === editor.module_type ? 'selected' : ''}>${esc(item.label)}</option>`).join('')}</select></label>
        <label>Layout Mode<select class="form-control" id="pdfTemplateLayoutMode"><option value="flow" ${config.layout_mode === 'flow' ? 'selected' : ''}>Classic flow layout</option><option value="canvas" ${config.layout_mode === 'canvas' ? 'selected' : ''}>Free-position canvas</option></select></label>
        <label class="pdf-template-default-toggle"><input type="checkbox" id="pdfTemplateDefault" ${editor.is_default ? 'checked' : ''}> Set as module default</label>
      </div>
      <nav class="pdf-template-editor-nav" aria-label="Template editor sections">
        ${[
          ['General', '#pdfTemplateName'],
          ['Header & Footer', '#pdfTemplateHeader'],
          ['Transaction Details', '#pdfTemplateDocumentTitle'],
          ['Table', '#pdfTemplateColumns'],
          ['Total', '[data-total-visible]'],
          ['Other Details', '#pdfTemplateCustomText'],
          ['Advanced Tracking', '#pdfTemplateTracking'],
          ['Annexure', '#pdfTemplateAnnexure'],
          ['Preview', '#pdfTemplateDocument']
        ].map(([label, target], index) => `<button type="button" class="${index === 0 ? 'is-active' : ''}" data-editor-jump="${target}">${label}</button>`).join('')}
      </nav>
      <div class="pdf-template-editor-grid">
        <section class="pdf-template-editor-panel">
          <h2>Elements</h2>
          <p>Drag sections to rearrange them. Use the checkbox to show or hide each section.</p>
          <div class="pdf-template-sort-list" id="pdfTemplateSections">
            ${order.map(key => {
              const label = PDF_TEMPLATE_SECTIONS.find(([section]) => section === key)[1];
              return `<div class="pdf-template-sort-row" draggable="true" data-sort-section="${key}"><span class="pdf-template-drag-handle" aria-hidden="true">⋮⋮</span><label><input type="checkbox" data-section-visible="${key}" ${config.visibility[key] ? 'checked' : ''}> ${esc(label)}</label></div>`;
            }).join('')}
          </div>
        </section>
        <section class="pdf-template-editor-canvas">
          <div class="pdf-template-canvas-toolbar">
            <label>Preview real transaction
              <select class="form-control" id="pdfTemplateDocument"><option value="">Select a saved transaction</option></select>
            </label>
            <button type="button" class="btn" id="pdfTemplatePreview">Open PDF Preview</button>
            <button type="button" class="btn" id="pdfTemplateDownload">Download PDF</button>
          </div>
          <div class="pdf-template-logo-stage-wrap ${config.layout_mode === 'canvas' ? 'is-hidden' : ''}" id="pdfTemplateFlowStage">
            <p>Drag the logo to position it. Resize from any corner; save to apply it to generated PDFs.</p>
            <div class="pdf-template-logo-stage" id="pdfTemplateLogoStage" aria-label="PDF page logo placement preview">
              <div class="pdf-template-logo-stage-company">
                <strong>${esc(window.APP?.org?.name || 'Organization Name')}</strong>
                <span>Organization details and address</span>
              </div>
              <div class="pdf-template-logo-stage-document">Document title · Transaction number</div>
              <div class="pdf-template-logo-drag-box" data-logo-drag-box hidden>
                <img id="pdfTemplateLogoStageImage" alt="Logo placement preview" draggable="false">
                ${['nw', 'ne', 'sw', 'se'].map(corner => `<button type="button" class="pdf-template-logo-resize" data-logo-resize="${corner}" aria-label="Resize logo from ${corner} corner"></button>`).join('')}
              </div>
              <div class="pdf-template-logo-stage-empty" data-logo-stage-empty>Choose or upload a logo to position it.</div>
            </div>
          </div>
          <div class="pdf-template-free-canvas-wrap ${config.layout_mode === 'canvas' ? '' : 'is-hidden'}" id="pdfTemplateFreeCanvasWrap">
            <p>Drag or resize individual elements. Use snapping to align them; the PDF preview below shows the rendered result.</p>
            <div class="pdf-template-free-canvas-stage" id="pdfTemplateFreeCanvasStage" aria-label="Free-position PDF layout">
              ${PDF_TEMPLATE_CANVAS_ELEMENTS.map(([key, label, sample]) => {
                const element = config.canvas_elements[key];
                const content = key === 'logo' && canvasLogoData
                  ? `<img src="${esc(canvasLogoData)}" alt="">`
                  : esc(sample);
                return `<div class="pdf-template-canvas-element${element.visible ? '' : ' is-hidden'}" data-canvas-element="${key}" tabindex="0" aria-label="${esc(label)}"><span>${content}</span>${['nw', 'ne', 'sw', 'se'].map(corner => `<button type="button" class="pdf-template-canvas-resize" data-canvas-resize="${corner}" aria-label="Resize ${esc(label)} from ${corner} corner"></button>`).join('')}</div>`;
              }).join('')}
            </div>
            <div class="pdf-template-canvas-controls">
              <label>Selected element<select class="form-control" id="pdfTemplateCanvasElement">${PDF_TEMPLATE_CANVAS_ELEMENTS.map(([key, label]) => `<option value="${key}">${esc(label)}</option>`).join('')}</select></label>
              <label>X (%)<input type="number" class="form-control" id="pdfTemplateCanvasX" min="0" max="100" step="0.5"></label>
              <label>Y (%)<input type="number" class="form-control" id="pdfTemplateCanvasY" min="0" max="100" step="0.5"></label>
              <label>Width (%)<input type="number" class="form-control" id="pdfTemplateCanvasWidth" min="1" max="100" step="0.5"></label>
              <label>Height (%)<input type="number" class="form-control" id="pdfTemplateCanvasHeight" min="1" max="100" step="0.5"></label>
              <label>Font Size<input type="number" class="form-control" id="pdfTemplateCanvasFontSize" min="6" max="36" step="1"></label>
              <label>Alignment<select class="form-control" id="pdfTemplateCanvasAlignment"><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label>
              <label>Text Color<input type="color" class="form-control pdf-template-color" id="pdfTemplateCanvasColor"></label>
              <label><input type="checkbox" id="pdfTemplateCanvasVisible"> Visible</label>
              <label><input type="checkbox" id="pdfTemplateCanvasBold"> Bold</label>
              <label><input type="checkbox" id="pdfTemplateCanvasSnap" checked> Snap to grid</label>
              <button type="button" class="btn" id="pdfTemplateCanvasUndo">Undo</button>
              <button type="button" class="btn" id="pdfTemplateCanvasRedo">Redo</button>
              <button type="button" class="btn" id="pdfTemplateCanvasReset">Reset Layout</button>
            </div>
          </div>
          ${editor.id || !isExpenseLegacyEditor ? '<div id="pdfTemplateInlinePreview" class="pdf-template-inline-preview"><div data-inline-preview-status role="status">Choose a saved transaction to preview the generated PDF.</div><div class="pdf-template-logo-drag-layer"><canvas aria-label="Generated PDF page preview"></canvas><div id="pdfTemplateInlineLogoBox" aria-label="Movable PDF logo"><img id="pdfTemplateInlineLogo" alt="" draggable="false"><button class="pdf-template-logo-resize-handle nw" type="button" data-logo-resize="nw" aria-label="Resize logo from top left"></button><button class="pdf-template-logo-resize-handle ne" type="button" data-logo-resize="ne" aria-label="Resize logo from top right"></button><button class="pdf-template-logo-resize-handle sw" type="button" data-logo-resize="sw" aria-label="Resize logo from bottom left"></button><button class="pdf-template-logo-resize-handle se" type="button" data-logo-resize="se" aria-label="Resize logo from bottom right"></button></div></div></div>' : '<div class="pdf-template-preview-empty">Save this template, then choose a saved transaction to preview the generated PDF.</div>'}
        </section>
        <section class="pdf-template-editor-panel pdf-template-properties">
          <h2>Properties</h2>
          <div class="pdf-template-property-grid">
            <label>Page Size<select class="form-control" id="pdfTemplatePageSize">${['A4', 'A5', 'Letter', 'Legal', 'Custom'].map(size => `<option ${config.page_size === size ? 'selected' : ''}>${size}</option>`).join('')}</select></label>
            <label>Orientation<select class="form-control" id="pdfTemplateOrientation"><option value="portrait" ${config.orientation === 'portrait' ? 'selected' : ''}>Portrait</option><option value="landscape" ${config.orientation === 'landscape' ? 'selected' : ''}>Landscape</option></select></label>
            <label>Search fonts<input class="form-control" id="pdfTemplateFontSearch" type="search" placeholder="Search fonts"></label>
            <label>Font<select class="form-control" id="pdfTemplateFont">${['Helvetica', 'Times-Roman', 'Courier', 'Vera'].map(font => `<option value="${font}" ${config.font_family === font ? 'selected' : ''}>${font}</option>`).join('')}</select></label>
            <label>Font Size<input type="number" class="form-control" id="pdfTemplateFontSize" min="7" max="16" value="${config.font_size}"></label>
            <label>Heading Size<input type="number" class="form-control" id="pdfTemplateHeadingSize" min="10" max="28" value="${config.heading_size}"></label>
            <label>Table Padding (pt)<input type="number" class="form-control" id="pdfTemplateTablePadding" min="1" max="12" step="0.5" value="${config.table_padding}"></label>
            <label>Section Spacing (mm)<input type="number" class="form-control" id="pdfTemplateSectionSpacing" min="2" max="20" step="1" value="${config.section_spacing_mm}"></label>
          </div>
          <div class="pdf-template-property-grid">
            <label>Custom Width (mm)<input type="number" class="form-control" id="pdfTemplateCustomWidth" min="100" max="500" value="${config.custom_page_size.width}"></label>
            <label>Custom Height (mm)<input type="number" class="form-control" id="pdfTemplateCustomHeight" min="100" max="500" value="${config.custom_page_size.height}"></label>
            <label>Template Language<select class="form-control" id="pdfTemplateLanguage" title="Indian languages use a script-compatible server font">${[['en', 'English'], ['hi', 'Hindi'], ['ml', 'Malayalam'], ['ta', 'Tamil'], ['kn', 'Kannada']].map(([value, label]) => `<option value="${value}" ${config.language === value ? 'selected' : ''}>${label}</option>`).join('')}</select><small>Indian languages use script-compatible fonts.</small></label>
            <label>Header Alignment<select class="form-control" id="pdfTemplateHeaderAlignment">${['left', 'center', 'right'].map(value => `<option value="${value}" ${config.header_alignment === value ? 'selected' : ''}>${value[0].toUpperCase() + value.slice(1)}</option>`).join('')}</select></label>
          </div>
          <h3>Margins (mm)</h3>
          <div class="pdf-template-property-grid pdf-template-margins">
            ${['top', 'right', 'bottom', 'left'].map(edge => `<label>${edge[0].toUpperCase() + edge.slice(1)}<input type="number" class="form-control" id="pdfTemplateMargin${edge[0].toUpperCase() + edge.slice(1)}" min="5" max="40" step="1" value="${config.margins[edge]}"></label>`).join('')}
          </div>
          <label>Primary Color<input type="color" class="form-control pdf-template-color" id="pdfTemplateColor" value="${esc(config.primary_color)}"></label>
          <div class="pdf-template-property-grid">
            <label>Body Text Color<input type="color" class="form-control pdf-template-color" id="pdfTemplateBodyColor" value="${esc(config.body_color)}"></label>
            <label>Heading Color<input type="color" class="form-control pdf-template-color" id="pdfTemplateHeadingColor" value="${esc(config.heading_color)}"></label>
            <label>Page Background<input type="color" class="form-control pdf-template-color" id="pdfTemplateBackground" value="${esc(config.page_background)}"></label>
            <label>Background Fit<select class="form-control" id="pdfTemplateBackgroundImageMode">${[['cover', 'Cover'], ['contain', 'Contain'], ['stretch', 'Stretch']].map(([value, label]) => `<option value="${value}" ${config.page_background_image_mode === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
            <label>Page Border Color<input type="color" class="form-control pdf-template-color" id="pdfTemplateBorderColor" value="${esc(config.page_border_color)}"></label>
          </div>
          <div class="pdf-template-background-upload">
            <input type="hidden" id="pdfTemplateBackgroundImageData" value="${esc(config.page_background_image)}">
            <input type="file" id="pdfTemplateBackgroundImageFile" accept="image/png,image/jpeg,image/webp" hidden>
            <button type="button" class="btn" id="pdfTemplateBackgroundImageUpload">Upload Background Image</button>
            <button type="button" class="btn" id="pdfTemplateBackgroundImageRemove">Remove Background Image</button>
            <span id="pdfTemplateBackgroundImagePreview">${config.page_background_image ? 'Background image selected' : 'No background image'}</span>
          </div>
          <div class="pdf-template-property-grid">
            <label>Secondary Color<input type="color" class="form-control pdf-template-color" id="pdfTemplateSecondaryColor" value="${esc(config.secondary_color)}"></label>
            <label>Accent Color<input type="color" class="form-control pdf-template-color" id="pdfTemplateAccentColor" value="${esc(config.accent_color)}"></label>
            <label>Header Background<input type="color" class="form-control pdf-template-color" id="pdfTemplateHeaderBackground" value="${esc(config.header_background)}"></label>
            <label>Header Text<input type="color" class="form-control pdf-template-color" id="pdfTemplateHeaderTextColor" value="${esc(config.header_text_color)}"></label>
            <label>Table Header<input type="color" class="form-control pdf-template-color" id="pdfTemplateTableHeaderBackground" value="${esc(config.table_header_background)}"></label>
            <label>Table Header Text<input type="color" class="form-control pdf-template-color" id="pdfTemplateTableHeaderTextColor" value="${esc(config.table_header_text_color)}"></label>
            <label>Table Border<input type="color" class="form-control pdf-template-color" id="pdfTemplateTableBorderColor" value="${esc(config.table_border_color)}"></label>
            <label>Alternate Row<input type="color" class="form-control pdf-template-color" id="pdfTemplateAlternateRowColor" value="${esc(config.alternate_row_background)}"></label>
          </div>
          <label><input type="checkbox" id="pdfTemplateBorderEnabled" ${config.page_border_enabled ? 'checked' : ''}> Show page border</label>
          <div class="pdf-template-property-grid">
            <label><input type="checkbox" id="pdfTemplateShowLogo" ${config.show_logo ? 'checked' : ''}> Show company logo</label>
            <label>Logo Source<select class="form-control" id="pdfTemplateLogoSource">${[['organization', 'Organization Logo'], ['custom', 'Template Logo'], ['none', 'No Logo']].map(([value, label]) => `<option value="${value}" ${config.logo_source === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
            <label>Logo Width (mm)<input type="number" class="form-control" id="pdfTemplateLogoWidth" min="10" max="80" value="${config.logo_width_mm}"></label>
            <label>Logo Height (mm)<input type="number" class="form-control" id="pdfTemplateLogoHeight" min="5" max="60" value="${config.logo_height_mm}"></label>
            <label>Logo Placement<select class="form-control" id="pdfTemplateLogoPlacement"><option value="header" ${config.logo_placement_mode === 'header' ? 'selected' : ''}>Header</option><option value="free" ${config.logo_placement_mode === 'free' ? 'selected' : ''}>Free on page</option></select></label>
            <label><input type="checkbox" id="pdfTemplateLogoAspectRatio" ${config.logo_maintain_aspect_ratio ? 'checked' : ''}> Maintain aspect ratio</label>
            <label>Position X (mm)<input type="number" class="form-control" id="pdfTemplateLogoX" min="0" step="0.1" value="${config.logo_x_mm}"></label>
            <label>Position Y (mm)<input type="number" class="form-control" id="pdfTemplateLogoY" min="0" step="0.1" value="${config.logo_y_mm}"></label>
            <label>Logo Position<select class="form-control" id="pdfTemplateLogoPosition">${['top-left', 'top-center', 'top-right', 'header-left', 'header-center', 'header-right', 'left', 'center', 'right'].map(value => `<option value="${value}" ${config.logo_position === value ? 'selected' : ''}>${value.replace('-', ' ').replace(/\b\w/g, char => char.toUpperCase())}</option>`).join('')}</select></label>
            <label>Logo Alignment<select class="form-control" id="pdfTemplateLogoAlignment">${['left', 'center', 'right'].map(value => `<option value="${value}" ${config.logo_alignment === value ? 'selected' : ''}>${value[0].toUpperCase() + value.slice(1)}</option>`).join('')}</select></label>
            <label>Horizontal Offset (mm)<input type="number" class="form-control" id="pdfTemplateLogoOffsetX" min="-100" max="100" value="${config.logo_offset_x_mm}"></label>
            <label>Vertical Offset (mm)<input type="number" class="form-control" id="pdfTemplateLogoOffsetY" min="-100" max="100" value="${config.logo_offset_y_mm}"></label>
            <label><input type="checkbox" id="pdfTemplateShowCompanyName" ${config.show_company_name ? 'checked' : ''}> Show company name</label>
            <label><input type="checkbox" id="pdfTemplateShowCompanyDetails" ${config.show_company_details ? 'checked' : ''}> Show company details</label>
          </div>
          <div class="pdf-template-property-grid">
            <label>Template Layout<select class="form-control" id="pdfTemplateLayoutVariant">${[['standard', 'Standard Layout'], ['convosis_invoice', 'Convosis Template']].map(([value, label]) => `<option value="${value}" ${config.layout_variant === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
            <label>Watermark Text<input class="form-control" id="pdfTemplateWatermark" maxlength="80" value="${esc(config.watermark_text)}" placeholder="PARTIAL"></label>
          </div>
          <div class="pdf-template-logo-controls">
            <input type="hidden" id="pdfTemplateLogoData" value="${esc(config.logo_data)}">
            <input type="file" id="pdfTemplateLogoUpload" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,.svg" style="display:none">
            <button type="button" class="btn" id="pdfTemplateAddLogo">Add / Replace Logo</button>
            <button type="button" class="btn" id="pdfTemplateRemoveLogo">Remove Template Logo</button>
            <button type="button" class="btn" id="pdfTemplateResetLogoPosition">Reset Logo Position</button>
            <span id="pdfTemplateLogoPreview"></span>
          </div>
          <label>Document Title<input class="form-control" id="pdfTemplateDocumentTitle" maxlength="120" value="${esc(config.document_title)}" placeholder="{document} {number}"></label>
          <label>Header Text<input class="form-control" id="pdfTemplateHeader" maxlength="240" value="${esc(config.header_text)}"></label>
          <div class="pdf-template-property-grid">
            <label>Header Font Size<input class="form-control" id="pdfTemplateHeaderFontSize" type="number" min="8" max="24" value="${config.header_font_size}"></label>
            <label>Header Display<select class="form-control" id="pdfTemplateHeaderPageMode">${[['all', 'Every page'], ['first', 'First page only'], ['except_first', 'All except first page']].map(([value, label]) => `<option value="${value}" ${config.header_page_mode === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
            <label><input type="checkbox" id="pdfTemplateHeaderBold" ${config.header_bold ? 'checked' : ''}> Bold header text</label>
          </div>
          <label>Footer Text<input class="form-control" id="pdfTemplateFooter" maxlength="500" value="${esc(config.footer_text)}"></label>
          <div class="pdf-template-property-grid">
            <label>Footer Style<select class="form-control" id="pdfTemplateFooterStyle">${[['minimal', 'Minimal'], ['line', 'Line'], ['band', 'Band']].map(([value, label]) => `<option value="${value}" ${config.footer_style === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
            <label>Footer Font Size<input class="form-control" id="pdfTemplateFooterFontSize" type="number" min="6" max="14" value="${config.footer_font_size}"></label>
            <label>Footer Alignment<select class="form-control" id="pdfTemplateFooterAlignment">${['left', 'center', 'right'].map(value => `<option value="${value}" ${config.footer_alignment === value ? 'selected' : ''}>${value[0].toUpperCase() + value.slice(1)}</option>`).join('')}</select></label>
            <label>Address Format<select class="form-control" id="pdfTemplateAddressFormat">${[['multiline', 'Multi-line'], ['single_line', 'Single line'], ['compact', 'Compact']].map(([value, label]) => `<option value="${value}" ${config.address_format === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
            <label>Page Number Format<select class="form-control" id="pdfTemplatePageNumberFormat">${[['page', 'Page 1'], ['number', '1'], ['fraction', '1/3'], ['page_of_total', 'Page 1 of 3'], ['document_page_of_total', 'Invoice INV-1 - Page 1 of 3']].map(([value, label]) => `<option value="${value}" ${config.footer_page_number_format === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
          </div>
          <label><input type="checkbox" id="pdfTemplatePageNumber" ${config.footer_page_number ? 'checked' : ''}> Show page numbers</label>
          <fieldset class="pdf-template-payment-stub">
            <legend>Payment Stub</legend>
            <label><input type="checkbox" id="pdfTemplatePaymentStubEnabled" ${config.payment_stub_enabled ? 'checked' : ''}> Add detachable payment stub to invoices and bills</label>
            <label>Stub Title<input class="form-control" id="pdfTemplatePaymentStubTitle" maxlength="80" value="${esc(config.payment_stub_title)}"></label>
            <label>Stub Note<input class="form-control" id="pdfTemplatePaymentStubNote" maxlength="240" value="${esc(config.payment_stub_note)}"></label>
          </fieldset>
          <fieldset class="pdf-template-payment-stub" id="pdfTemplateTracking">
            <legend>Advanced Tracking Details</legend>
            <label><input type="checkbox" id="pdfTemplateTrackingEnabled" ${config.advanced_tracking_enabled ? 'checked' : ''}> Include batch and serial details on a separate invoice page</label>
            <label class="pdf-template-field-block">Section Label<input class="form-control" id="pdfTemplateTrackingLabel" maxlength="80" value="${esc(config.tracking_label)}"></label>
            <label><input type="checkbox" id="pdfTemplateBatchEnabled" ${config.batch_details_enabled ? 'checked' : ''}> Batch Details</label>
            <div class="pdf-template-tracking-fields">
              ${Object.entries(config.batch_fields).map(([key, field]) => `<div class="pdf-template-column-row"><input type="checkbox" data-batch-field-visible="${key}" ${field.visible ? 'checked' : ''}><input class="form-control" data-batch-field-label="${key}" value="${esc(field.label)}" aria-label="${esc(field.label)} label"></div>`).join('')}
            </div>
            <label><input type="checkbox" id="pdfTemplateSerialEnabled" ${config.serial_details_enabled ? 'checked' : ''}> Serial Number Details</label>
            <div class="pdf-template-property-grid">
              <label class="pdf-template-field-block">Serial Number Label<input class="form-control" id="pdfTemplateSerialLabel" maxlength="60" value="${esc(config.serial_label)}"></label>
              <label>Serial Number View<select class="form-control" id="pdfTemplateSerialView">${[['auto', 'Auto'], ['grid', 'Grid'], ['table', 'Table']].map(([value, label]) => `<option value="${value}" ${config.serial_view === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
            </div>
          </fieldset>
          <fieldset class="pdf-template-payment-stub" id="pdfTemplateAnnexure">
            <legend>Annexure</legend>
            <label><input type="checkbox" id="pdfTemplateAnnexureEnabled" ${config.annexure_enabled ? 'checked' : ''}> Include annexure in generated documents</label>
            <label class="pdf-template-field-block">Annexure Content<textarea class="form-control" id="pdfTemplateAnnexureContent" maxlength="10000" rows="5">${esc(config.annexure_content)}</textarea></label>
            <div class="pdf-template-annexure-placeholder-row">
              <select class="form-control" id="pdfTemplateAnnexurePlaceholder">${[['{organization}', 'Organization'], ['{website}', 'Website'], ['{document}', 'Document Type'], ['{number}', 'Document Number'], ['{date}', 'Date'], ['{due_date}', 'Due Date'], ['{customer}', 'Customer'], ['{email}', 'Email'], ['{phone}', 'Phone']].map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select>
              <button type="button" class="btn" id="pdfTemplateInsertAnnexurePlaceholder">Insert Placeholder</button>
            </div>
            <label class="pdf-template-field-block">Upload Annexure as Document<input class="form-control" type="file" id="pdfTemplateAnnexureFile" accept="application/pdf,.pdf"></label>
            <input type="hidden" id="pdfTemplateAnnexurePdfData" value="${esc(config.annexure_pdf_data)}">
            <input type="hidden" id="pdfTemplateAnnexurePdfFilename" value="${esc(config.annexure_pdf_filename)}">
            <div class="pdf-template-annexure-file-row">
              <span id="pdfTemplateAnnexureFileStatus">${esc(config.annexure_pdf_filename || 'No annexure PDF attached')}</span>
              <button type="button" class="btn" id="pdfTemplateRemoveAnnexureFile" ${config.annexure_pdf_data ? '' : 'hidden'}>Remove PDF</button>
            </div>
          </fieldset>
          <label>Custom Text<textarea class="form-control" id="pdfTemplateCustomText" maxlength="2000" rows="3">${esc(config.custom_text)}</textarea></label>
          <h3>Totals</h3>
          <div class="pdf-template-sort-list">
            ${[['subtotal', 'Subtotal'], ['discount', 'Discount'], ['taxable_amount', 'Taxable Amount'], ['cgst', 'CGST'], ['sgst', 'SGST / UTGST'], ['igst', 'IGST'], ['total_gst', 'Total GST'], ['tcs_amount', 'TCS'], ['tds_amount', 'TDS'], ['adjustment', 'Adjustment'], ['gross_total', 'Grand Total'], ['net_settlement', 'Net Settlement'], ['total', 'Total'], ['balance_due', 'Balance Due']].map(([key, label]) => `<div class="pdf-template-column-row"><input type="checkbox" data-total-visible="${key}" ${config.totals_visibility[key] !== false ? 'checked' : ''}><input class="form-control" data-total-label="${key}" value="${esc(config.totals_labels[key] || label)}" aria-label="${label} label"></div>`).join('')}
          </div>
          <h3>Item Table Columns</h3>
          <p>Drag to reorder columns. Toggle visibility, edit labels, set relative widths, and choose alignment.</p>
          <div class="pdf-template-sort-list" id="pdfTemplateColumns">
            ${[...config.columns, ...PDF_TEMPLATE_COLUMNS.map(([key]) => key)].filter((key, index, list) => PDF_TEMPLATE_COLUMNS.some(([column]) => column === key) && list.indexOf(key) === index).map(key => {
              const label = PDF_TEMPLATE_COLUMNS.find(([column]) => column === key)[1];
              return `<div class="pdf-template-column-row pdf-template-column-settings-row" draggable="true" data-sort-column="${key}"><span class="pdf-template-drag-handle" aria-hidden="true">⋮⋮</span><input type="checkbox" data-column-visible="${key}" ${config.columns.includes(key) ? 'checked' : ''}><input class="form-control" data-column-label="${key}" value="${esc(config.column_labels[key] || label)}" aria-label="${esc(label)} label"><input class="form-control" type="number" data-column-width="${key}" min="5" max="80" step="1" value="${esc(config.column_widths[key])}" title="Relative width" aria-label="${esc(label)} width"><select class="form-control" data-column-alignment="${key}" title="Text alignment" aria-label="${esc(label)} alignment">${['left', 'center', 'right'].map(alignment => `<option value="${alignment}" ${config.column_alignments[key] === alignment ? 'selected' : ''}>${alignment}</option>`).join('')}</select></div>`;
            }).join('')}
          </div>
        </section>
      </div>
    `;

    if (!isExpenseLegacyEditor) {
    const topbar = container.querySelector('.pdf-template-editor-topbar');
    const meta = container.querySelector('.pdf-template-editor-meta');
    const oldNav = container.querySelector('.pdf-template-editor-nav');
    const grid = container.querySelector('.pdf-template-editor-grid');
    const elementsPanel = grid.querySelector('.pdf-template-editor-panel:not(.pdf-template-properties)');
    const previewPanel = grid.querySelector('.pdf-template-editor-canvas');
    const properties = grid.querySelector('.pdf-template-properties');
    const editorShell = document.createElement('div');
    editorShell.className = 'pdf-template-editor-shell';
    const workspace = document.createElement('div');
    workspace.className = 'pdf-template-editor-workspace';
    const sectionNav = document.createElement('nav');
    sectionNav.className = 'pdf-template-editor-rail';
    sectionNav.setAttribute('aria-label', 'Template settings');
    const settingsPanel = document.createElement('section');
    settingsPanel.className = 'pdf-template-settings-panel';
    const previewWorkspace = document.createElement('section');
    previewWorkspace.className = 'pdf-template-preview-workspace';
    const hiddenControls = document.createElement('div');
    hiddenControls.className = 'pdf-template-editor-hidden-controls';
    hiddenControls.setAttribute('aria-hidden', 'true');

    const sectionDefinitions = [
      ['general', 'General', 'fa-sliders'],
      ['header', 'Header & Footer', 'fa-file-lines'],
      ['transaction', 'Transaction Details', 'fa-receipt'],
      ['table', 'Table', 'fa-table-cells'],
      ['total', 'Total', 'fa-calculator'],
      ['other', 'Other Details', 'fa-file-circle-plus']
    ];
    const sectionPanels = {};
    sectionDefinitions.forEach(([key, label, icon], index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `pdf-template-editor-rail-item${index === 0 ? ' is-active' : ''}`;
      button.dataset.pdfTemplateSection = key;
      button.setAttribute('aria-pressed', String(index === 0));
      button.innerHTML = `<i class="fa-solid ${icon}" aria-hidden="true"></i><span>${label}</span>`;
      sectionNav.appendChild(button);

      const panel = document.createElement('div');
      panel.className = 'pdf-template-editor-section-panel';
      panel.dataset.pdfTemplateSectionPanel = key;
      panel.hidden = index !== 0;
      sectionPanels[key] = panel;
      settingsPanel.appendChild(panel);
    });

    function createEditorAccordion(section, title, open) {
      const details = document.createElement('details');
      details.className = 'pdf-template-editor-accordion';
      details.open = Boolean(open);
      const summary = document.createElement('summary');
      summary.textContent = title;
      const body = document.createElement('div');
      body.className = 'pdf-template-editor-accordion-body';
      details.append(summary, body);
      section.appendChild(details);
      return body;
    }

    const generalProperties = createEditorAccordion(sectionPanels.general, 'Template Properties', true);
    const generalFont = createEditorAccordion(sectionPanels.general, 'Font', false);
    const generalBackground = createEditorAccordion(sectionPanels.general, 'Background', false);
    const headerSettings = createEditorAccordion(sectionPanels.header, 'Header', true);
    const headerBackground = createEditorAccordion(sectionPanels.header, 'Background Image', true);
    const footerSettings = createEditorAccordion(sectionPanels.header, 'Footer', false);
    const transactionSettings = createEditorAccordion(sectionPanels.transaction, 'Transaction Details', true);
    const tableSettings = createEditorAccordion(sectionPanels.table, 'Table Properties', true);
    const totalSettings = createEditorAccordion(sectionPanels.total, 'Total Section', true);
    const documentSummary = createEditorAccordion(sectionPanels.other, 'Document Summary', true);
    const trackingSettings = createEditorAccordion(sectionPanels.other, 'Advanced Tracking Details', false);
    const annexureSettings = createEditorAccordion(sectionPanels.other, 'Annexure', false);

    function moveEditorControl(selector, destination) {
      const control = container.querySelector(selector);
      if (!control) return;
      let unit = control.closest('fieldset');
      if (!unit) {
        unit = control.closest(
          '.pdf-template-background-upload, .pdf-template-logo-controls, ' +
          '.pdf-template-annexure-placeholder-row, .pdf-template-annexure-file-row'
        );
      }
      if (!unit && control.matches('[data-total-visible], [data-section-visible]')) {
        unit = control.closest('.pdf-template-sort-list');
      }
      if (!unit && (control.id === 'pdfTemplateColumns' || control.id === 'pdfTemplateSections')) {
        unit = control;
      }
      if (!unit) unit = control.closest('label') || control;
      if (unit.parentElement !== destination) destination.appendChild(unit);
    }

    [
      '#pdfTemplateName', '#pdfTemplateDescription', '#pdfTemplateModule',
      '#pdfTemplateDefault', '#pdfTemplatePageSize', '#pdfTemplateOrientation',
      '#pdfTemplateCustomWidth', '#pdfTemplateCustomHeight', '#pdfTemplateMarginTop',
      '#pdfTemplateMarginRight', '#pdfTemplateMarginBottom', '#pdfTemplateMarginLeft'
    ].forEach(selector => moveEditorControl(selector, generalProperties));
    [
      '#pdfTemplateFontSearch', '#pdfTemplateFont', '#pdfTemplateFontSize',
      '#pdfTemplateHeadingSize', '#pdfTemplateTablePadding', '#pdfTemplateSectionSpacing',
      '#pdfTemplateColor', '#pdfTemplateBodyColor', '#pdfTemplateHeadingColor'
    ].forEach(selector => moveEditorControl(selector, generalFont));
    [
      '#pdfTemplateBackground', '#pdfTemplateBackgroundImageMode',
      '#pdfTemplateBorderColor', '#pdfTemplateBorderEnabled',
      '#pdfTemplateSecondaryColor', '#pdfTemplateAccentColor',
      '#pdfTemplateAlternateRowColor'
    ].forEach(selector => moveEditorControl(selector, generalBackground));
    [
      '#pdfTemplateHeaderAlignment', '#pdfTemplateShowLogo', '#pdfTemplateLogoSource',
      '#pdfTemplateLogoWidth', '#pdfTemplateLogoHeight', '#pdfTemplateLogoPlacement',
      '#pdfTemplateLogoAspectRatio', '#pdfTemplateLogoX', '#pdfTemplateLogoY',
      '#pdfTemplateLogoPosition', '#pdfTemplateLogoAlignment', '#pdfTemplateLogoOffsetX',
      '#pdfTemplateLogoOffsetY', '#pdfTemplateShowCompanyName',
      '#pdfTemplateShowCompanyDetails', '#pdfTemplateDocumentTitle',
      '#pdfTemplateHeader', '#pdfTemplateHeaderFontSize', '#pdfTemplateHeaderPageMode',
      '#pdfTemplateHeaderBold', '#pdfTemplateHeaderBackground', '#pdfTemplateHeaderTextColor',
      '#pdfTemplateLogoData'
    ].forEach(selector => moveEditorControl(selector, headerSettings));
    moveEditorControl('#pdfTemplateBackgroundImageData', headerBackground);
    [
      '#pdfTemplateFooter', '#pdfTemplateFooterStyle', '#pdfTemplateFooterFontSize',
      '#pdfTemplateFooterAlignment', '#pdfTemplatePageNumberFormat',
      '#pdfTemplatePageNumber'
    ].forEach(selector => moveEditorControl(selector, footerSettings));
    ['#pdfTemplateLanguage', '#pdfTemplateAddressFormat', '#pdfTemplateSections']
      .forEach(selector => moveEditorControl(selector, transactionSettings));
    [
      '#pdfTemplateColumns', '#pdfTemplateTableHeaderBackground',
      '#pdfTemplateTableHeaderTextColor', '#pdfTemplateTableBorderColor'
    ].forEach(selector => moveEditorControl(selector, tableSettings));
    moveEditorControl('[data-total-visible]', totalSettings);
    [
      '#pdfTemplateCustomText', '#pdfTemplatePaymentStubEnabled'
    ].forEach(selector => moveEditorControl(selector, documentSummary));
    moveEditorControl('#pdfTemplateTrackingEnabled', trackingSettings);
    moveEditorControl('#pdfTemplateAnnexureEnabled', annexureSettings);

    const hiddenLayoutLabel = meta.querySelector('#pdfTemplateLayoutMode')?.closest('label');
    if (hiddenLayoutLabel) hiddenControls.appendChild(hiddenLayoutLabel);
    ['#pdfTemplateLayoutVariant', '#pdfTemplateWatermark']
      .forEach(selector => moveEditorControl(selector, hiddenControls));
    const legacyStages = [
      previewPanel.querySelector('#pdfTemplateFlowStage'),
      previewPanel.querySelector('#pdfTemplateFreeCanvasWrap')
    ];
    legacyStages.filter(Boolean).forEach(stage => hiddenControls.appendChild(stage));

    const remainingProperties = Array.from(properties.children);
    remainingProperties.forEach(node => {
      if (node.querySelector('input, select, textarea')) {
        documentSummary.appendChild(node);
      } else {
        node.remove();
      }
    });
    const remainingMeta = Array.from(meta.children);
    remainingMeta.forEach(node => {
      if (node.querySelector('#pdfTemplateLayoutMode')) return;
      if (node.querySelector('input, select, textarea')) {
        generalProperties.appendChild(node);
      } else {
        node.remove();
      }
    });

    const originalToolbar = previewPanel.querySelector('.pdf-template-canvas-toolbar');
    const inlinePreview = previewPanel.querySelector('#pdfTemplateInlinePreview');
    const openPreviewButton = previewPanel.querySelector('#pdfTemplatePreview');
    const downloadButton = previewPanel.querySelector('#pdfTemplateDownload');
    if (openPreviewButton) openPreviewButton.hidden = true;
    if (downloadButton) downloadButton.hidden = true;
    previewWorkspace.append(originalToolbar, inlinePreview);

    const sectionList = elementsPanel.querySelector('#pdfTemplateSections');
    if (sectionList && !transactionSettings.contains(sectionList)) {
      transactionSettings.appendChild(sectionList);
    }
    editorShell.append(topbar, workspace, hiddenControls);
    workspace.append(sectionNav, settingsPanel, previewWorkspace);
    container.replaceChildren(editorShell);
    oldNav.remove();

    sectionNav.addEventListener('click', event => {
      const button = event.target.closest('[data-pdf-template-section]');
      if (!button) return;
      const key = button.dataset.pdfTemplateSection;
      sectionNav.querySelectorAll('[data-pdf-template-section]').forEach(item => {
        const active = item === button;
        item.classList.toggle('is-active', active);
        item.setAttribute('aria-pressed', String(active));
      });
      Object.entries(sectionPanels).forEach(([panelKey, panel]) => {
        panel.hidden = panelKey !== key;
      });
    });
    }

    const annexureFileInput = container.querySelector('#pdfTemplateAnnexureFile');
    const annexureFileData = container.querySelector('#pdfTemplateAnnexurePdfData');
    const annexureFileName = container.querySelector('#pdfTemplateAnnexurePdfFilename');
    const annexureFileStatus = container.querySelector('#pdfTemplateAnnexureFileStatus');
    const removeAnnexureFile = container.querySelector('#pdfTemplateRemoveAnnexureFile');
    container.querySelector('#pdfTemplateInsertAnnexurePlaceholder').addEventListener('click', () => {
      const textarea = container.querySelector('#pdfTemplateAnnexureContent');
      const placeholder = container.querySelector('#pdfTemplateAnnexurePlaceholder').value;
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      textarea.setRangeText(placeholder, start, end, 'end');
      textarea.focus();
    });
    annexureFileInput.addEventListener('change', () => {
      const file = annexureFileInput.files && annexureFileInput.files[0];
      if (!file) return;
      if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
        toast('Upload an annexure document in PDF format.', 'error');
        annexureFileInput.value = '';
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        toast('Annexure PDFs must be 5 MB or smaller.', 'error');
        annexureFileInput.value = '';
        return;
      }
      const saveButton = container.querySelector('#pdfTemplateSave');
      saveButton.disabled = true;
      const reader = new FileReader();
      reader.onerror = () => {
        saveButton.disabled = false;
        toast('Could not read the annexure PDF.', 'error');
      };
      reader.onload = () => {
        saveButton.disabled = false;
        if (typeof reader.result !== 'string') {
          toast('Could not read the annexure PDF.', 'error');
          return;
        }
        annexureFileData.value = reader.result;
        annexureFileName.value = file.name;
        annexureFileStatus.textContent = file.name;
        removeAnnexureFile.hidden = false;
      };
      reader.readAsDataURL(file);
    });
    removeAnnexureFile.addEventListener('click', () => {
      annexureFileData.value = '';
      annexureFileName.value = '';
      annexureFileInput.value = '';
      annexureFileStatus.textContent = 'No annexure PDF attached';
      removeAnnexureFile.hidden = true;
    });
    wireCanvasEditor();
    const fontSearch = container.querySelector('#pdfTemplateFontSearch');
    container.querySelectorAll('[data-editor-jump]').forEach(button => {
      button.addEventListener('click', () => {
        const target = container.querySelector(button.dataset.editorJump);
        if (!target) return;
        container.querySelectorAll('[data-editor-jump]').forEach(item => item.classList.remove('is-active'));
        button.classList.add('is-active');
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (target.matches('input, select, textarea')) target.focus({ preventScroll: true });
      });
    });
    const fontSelect = container.querySelector('#pdfTemplateFont');
    fontSearch.addEventListener('input', () => {
      const query = fontSearch.value.trim().toLowerCase();
      Array.from(fontSelect.options).forEach(option => {
        option.hidden = Boolean(query) && !option.textContent.toLowerCase().includes(query);
      });
    });
    container.querySelector('#pdfTemplateBack').addEventListener('click', () => {
      if (editorDirty && !window.confirm('Discard unsaved PDF template changes?')) return;
      editor = null;
      renderList();
    });
    container.querySelector('#pdfTemplateReset')?.addEventListener('click', () => {
      if (!window.confirm('Reset this template to the default configuration?')) return;
      editor.configuration = pdfTemplateConfig(PDF_TEMPLATE_DEFAULT_CONFIG);
      renderEditor();
    });
    container.querySelector('#pdfTemplateModule').addEventListener('change', async event => {
      editor.module_type = event.target.value;
      previewDocuments = [];
      await refreshDocumentOptions();
    });
    container.querySelector('#pdfTemplateLayoutMode').addEventListener('change', event => {
      if (event.target.value === 'canvas') {
        const [pageWidth, pageHeight] = pdfTemplatePageDimensions(readConfiguration());
        const logoElement = editor.configuration.canvas_elements.logo;
        logoElement.x = Number(container.querySelector('#pdfTemplateLogoX').value) / pageWidth;
        logoElement.y = Number(container.querySelector('#pdfTemplateLogoY').value) / pageHeight;
        logoElement.width = Number(container.querySelector('#pdfTemplateLogoWidth').value) / pageWidth;
        logoElement.height = Number(container.querySelector('#pdfTemplateLogoHeight').value) / pageHeight;
      }
      editor.configuration.layout_mode = event.target.value;
      if (event.target.value === 'canvas') editor.configuration.logo_placement_mode = 'free';
      container.querySelector('#pdfTemplateFlowStage').classList.toggle('is-hidden', event.target.value === 'canvas');
      container.querySelector('#pdfTemplateFreeCanvasWrap').classList.toggle('is-hidden', event.target.value !== 'canvas');
      renderCanvasStage();
      markEditorDirty();
      scheduleInlinePreview();
    });

    container.querySelectorAll('[data-sort-section], [data-sort-column]').forEach(row => {
      row.addEventListener('dragstart', event => {
        event.dataTransfer.setData('text/plain', row.dataset.sortSection || row.dataset.sortColumn);
        event.dataTransfer.effectAllowed = 'move';
      });
      row.addEventListener('dragover', event => { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; });
      row.addEventListener('drop', event => {
        event.preventDefault();
        const draggedKey = event.dataTransfer.getData('text/plain');
        const dragged = container.querySelector(`[data-sort-section="${draggedKey}"], [data-sort-column="${draggedKey}"]`);
        if (dragged && dragged !== row && dragged.parentElement === row.parentElement) {
          row.parentElement.insertBefore(dragged, row);
          markEditorDirty();
          scheduleInlinePreview();
        }
      });
    });

    async function refreshDocumentOptions() {
      const select = container.querySelector('#pdfTemplateDocument');
      if (!select) return;
      select.innerHTML = '<option value="">Loading transactions…</option>';
      try {
        previewDocuments = await loadDocuments(editor.module_type);
        select.innerHTML = '<option value="">Select a saved transaction</option>' + previewDocuments.map(doc => {
          const title = doc.number || doc.profile_name
            || (editor.module_type === 'customer-statements' ? doc.name : `#${doc.id}`);
          const party = doc.customer_name || doc.vendor_name || doc.party || '';
          return `<option value="${doc.id}">${esc(title)}${party ? ` · ${esc(party)}` : ''}</option>`;
        }).join('');
        if (!previewDocuments.length) select.innerHTML = '<option value="">No saved transactions available</option>';
        await updateInlinePreview();
      } catch (error) {
        select.innerHTML = '<option value="">Unable to load transactions</option>';
        toast(error.message || 'Failed to load transactions for preview.', 'error');
      }
    }

    const logoUpload = container.querySelector('#pdfTemplateLogoUpload');
    const logoDataInput = container.querySelector('#pdfTemplateLogoData');
    const logoPreview = container.querySelector('#pdfTemplateLogoPreview');
    const logoSource = container.querySelector('#pdfTemplateLogoSource');
    function readLogoFile(file, method) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('The template logo could not be read.'));
        reader[method](file);
      });
    }
    function loadLogoImage(source) {
      return new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('The selected logo is not a valid image.'));
        image.src = source;
      });
    }
    async function prepareLogo(file) {
      if (file.size > 2 * 1024 * 1024) throw new Error('Template logo must be 2 MB or smaller.');
      const isSvg = file.type.toLowerCase() === 'image/svg+xml' || /\.svg$/i.test(file.name);
      const acceptedTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
      if (!isSvg && !acceptedTypes.includes(file.type.toLowerCase())) {
        throw new Error('Logo must be PNG, JPG, JPEG, WebP, GIF, or SVG.');
      }
      if (!isSvg) {
        const data = await readLogoFile(file, 'readAsDataURL');
        const image = await loadLogoImage(data);
        if (image.naturalWidth * image.naturalHeight > 20000000) {
          throw new Error('Template logo dimensions are too large.');
        }
        return data;
      }
      const svgDocument = new DOMParser().parseFromString(
        await readLogoFile(file, 'readAsText'),
        'image/svg+xml'
      );
      const svg = svgDocument.documentElement;
      if (svg.tagName.toLowerCase() !== 'svg' || svgDocument.querySelector('parsererror')) {
        throw new Error('The selected SVG logo is not valid.');
      }
      if (svgDocument.doctype) svgDocument.doctype.remove();
      Array.from(svgDocument.childNodes).forEach(node => {
        if (node.nodeType === 7) node.remove();
      });
      svgDocument.querySelectorAll('script,foreignObject,iframe,object,embed,image,style').forEach(element => element.remove());
      svgDocument.querySelectorAll('*').forEach(element => {
        Array.from(element.attributes).forEach(attribute => {
          const name = attribute.name.toLowerCase();
          const value = attribute.value.trim();
          if (name.startsWith('on')
            || (name === 'href' || name.endsWith(':href')) && !value.startsWith('#')
            || name === 'style' && /url\s*\(|@import/i.test(value)
            || /url\s*\(\s*['"]?(?!#)/i.test(value)) {
            element.removeAttribute(attribute.name);
          }
        });
      });
      const viewBox = (svg.getAttribute('viewBox') || '').trim().split(/[ ,]+/).map(Number);
      const parseDimension = value => {
        const match = String(value || '').match(/^\s*(\d+(?:\.\d+)?)/);
        return match ? Number(match[1]) : 0;
      };
      const sourceWidth = parseDimension(svg.getAttribute('width')) || viewBox[2] || 300;
      const sourceHeight = parseDimension(svg.getAttribute('height')) || viewBox[3] || 150;
      if (!Number.isFinite(sourceWidth) || !Number.isFinite(sourceHeight) || sourceWidth <= 0 || sourceHeight <= 0) {
        throw new Error('The SVG logo must have valid dimensions.');
      }
      const pixelScale = Math.min(1, Math.sqrt(20000000 / (sourceWidth * sourceHeight)));
      const width = Math.max(1, Math.round(sourceWidth * pixelScale));
      const height = Math.max(1, Math.round(sourceHeight * pixelScale));
      svg.setAttribute('width', String(width));
      svg.setAttribute('height', String(height));
      const svgUrl = URL.createObjectURL(new Blob(
        [new XMLSerializer().serializeToString(svgDocument)],
        { type: 'image/svg+xml' }
      ));
      try {
        const image = await loadLogoImage(svgUrl);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('SVG logos cannot be converted in this browser.');
        context.drawImage(image, 0, 0, width, height);
        const png = await new Promise((resolve, reject) => {
          canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('The SVG logo could not be converted.')), 'image/png');
        });
        if (png.size > 2 * 1024 * 1024) throw new Error('Converted SVG logo must be 2 MB or smaller.');
        return await readLogoFile(png, 'readAsDataURL');
      } finally {
        URL.revokeObjectURL(svgUrl);
      }
    }
    if (logoDataInput?.value) {
      logoPreview.innerHTML = `<img src="${esc(logoDataInput.value)}" alt="Template logo preview" style="max-height:48px;max-width:180px;object-fit:contain;">`;
    }
    container.querySelector('#pdfTemplateAddLogo')?.addEventListener('click', () => logoUpload?.click());
    logoUpload?.addEventListener('change', async () => {
      const file = logoUpload.files?.[0];
      if (!file) return;
      try {
        logoDataInput.value = await prepareLogo(file);
        logoSource.value = 'custom';
        logoPreview.innerHTML = `<img src="${esc(logoDataInput.value)}" alt="Template logo preview" style="max-height:48px;max-width:180px;object-fit:contain;">`;
        updateInlinePreview();
      } catch (error) {
        toast(error.message || 'The template logo could not be uploaded.', 'error');
      } finally {
        logoUpload.value = '';
      }
    });
    container.querySelector('#pdfTemplateRemoveLogo')?.addEventListener('click', () => {
      if (!window.confirm('Remove the template-specific logo? The organization logo will remain unchanged.')) return;
      logoDataInput.value = '';
      logoUpload.value = '';
      logoPreview.innerHTML = '';
      logoSource.value = 'organization';
      updateInlinePreview();
    });
    const backgroundImageInput = container.querySelector('#pdfTemplateBackgroundImageData');
    const backgroundImageFile = container.querySelector('#pdfTemplateBackgroundImageFile');
    const backgroundImageStatus = container.querySelector('#pdfTemplateBackgroundImagePreview');
    container.querySelector('#pdfTemplateBackgroundImageUpload')?.addEventListener('click', () => backgroundImageFile?.click());
    backgroundImageFile?.addEventListener('change', async () => {
      const file = backgroundImageFile.files?.[0];
      if (!file) return;
      try {
        if (file.size > 2 * 1024 * 1024) throw new Error('Page background image must be 2 MB or smaller.');
        if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type.toLowerCase())) {
          throw new Error('Page background image must be PNG, JPEG, or WebP.');
        }
        const data = await readLogoFile(file, 'readAsDataURL');
        const image = await loadLogoImage(data);
        if (image.naturalWidth * image.naturalHeight > 20000000) {
          throw new Error('Page background image dimensions are too large.');
        }
        backgroundImageInput.value = data;
        backgroundImageStatus.textContent = file.name;
        updateInlinePreview();
      } catch (error) {
        toast(error.message || 'The page background image could not be uploaded.', 'error');
      } finally {
        backgroundImageFile.value = '';
      }
    });
    container.querySelector('#pdfTemplateBackgroundImageRemove')?.addEventListener('click', () => {
      backgroundImageInput.value = '';
      backgroundImageStatus.textContent = 'No background image';
      updateInlinePreview();
    });
    container.querySelector('#pdfTemplateResetLogoPosition')?.addEventListener('click', () => {
      container.querySelector('#pdfTemplateLogoPosition').value = 'top-left';
      container.querySelector('#pdfTemplateLogoAlignment').value = 'left';
      container.querySelector('#pdfTemplateLogoOffsetX').value = '0';
      container.querySelector('#pdfTemplateLogoOffsetY').value = '0';
      container.querySelector('#pdfTemplateLogoPlacement').value = 'free';
      container.querySelector('#pdfTemplateLogoX').value = '12';
      container.querySelector('#pdfTemplateLogoY').value = '12';
      updateInlinePreview();
    });
    ['#pdfTemplateLogoWidth', '#pdfTemplateLogoHeight'].forEach(selector => {
      container.querySelector(selector).addEventListener('change', event => {
        const image = logoPreview.querySelector('img') || container.querySelector('#pdfTemplateInlineLogo');
        if (!container.querySelector('#pdfTemplateLogoAspectRatio').checked
          || !image?.naturalWidth || !image?.naturalHeight) return;
        const ratio = image.naturalWidth / image.naturalHeight;
        if (selector === '#pdfTemplateLogoWidth') {
          container.querySelector('#pdfTemplateLogoHeight').value = String(
            Math.max(5, Math.min(60, Number(event.target.value) / ratio))
          );
        } else {
          container.querySelector('#pdfTemplateLogoWidth').value = String(
            Math.max(10, Math.min(80, Number(event.target.value) * ratio))
          );
        }
      });
    });
    container.querySelectorAll('.pdf-template-properties input, .pdf-template-properties select, .pdf-template-properties textarea, .pdf-template-settings-panel input, .pdf-template-settings-panel select, .pdf-template-settings-panel textarea').forEach(control => {
      control.addEventListener('change', () => updateInlinePreview());
    });

    container.querySelector('#pdfTemplateRefreshPreview')?.addEventListener('click', updateInlinePreview);
    await refreshDocumentOptions();
    container.querySelector('#pdfTemplateDocument').addEventListener('change', async event => {
      await updateInlinePreview();
    });
    container.querySelector('#pdfTemplateDownload').addEventListener('click', async () => {
      const documentId = container.querySelector('#pdfTemplateDocument').value;
      if (!documentId) {
        toast('Select a saved transaction.', 'error');
        return;
      }
      try {
        const response = await fetch(pdfTemplateRenderUrl(editor.module_type, documentId), {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRFToken': window.csrf?.() || ''
          },
          body: JSON.stringify({ configuration: readConfiguration() })
        });
        if (!response.ok) throw new Error(`PDF download failed (${response.status}).`);
        if (!(response.headers.get('content-type') || '').toLowerCase().includes('application/pdf')) {
          throw new Error('The download endpoint did not return a PDF document.');
        }
        const url = URL.createObjectURL(await response.blob());
        const link = document.createElement('a');
        link.href = url;
        link.download = `${editor.module_type}-${documentId}.pdf`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch (error) {
        toast(error.message || 'Unable to download the PDF preview.', 'error');
      }
    });
    container.querySelector('#pdfTemplatePreview').addEventListener('click', () => {
      const documentId = container.querySelector('#pdfTemplateDocument').value;
      if (!documentId) {
        toast('Select a saved transaction.', 'error');
        return;
      }
      const moduleLabel = PDF_TEMPLATE_MODULES.find(item => item.key === editor.module_type)?.label || editor.module_type;
      openPdfCanvasViewer({
        title: 'PDF Preview',
        subtitle: `${moduleLabel} · ${documentId} · Unsaved settings`,
        getUrl: () => pdfTemplateRenderUrl(editor.module_type, documentId),
        getRequest: () => ({
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRFToken': window.csrf?.() || ''
          },
          body: JSON.stringify({ configuration: readConfiguration() })
        })
      });
    });

    container.querySelector('#pdfTemplateSave').addEventListener('click', async () => {
      const name = container.querySelector('#pdfTemplateName').value.trim();
      if (!name) {
        toast('Template name is required.', 'error');
        return;
      }
      const payload = {
        name,
        description: container.querySelector('#pdfTemplateDescription').value.trim(),
        module_type: container.querySelector('#pdfTemplateModule').value,
        is_default: container.querySelector('#pdfTemplateDefault').checked,
        configuration: readConfiguration()
      };
      try {
        const response = await api(editor.id ? `/pdf-templates/${editor.id}/` : '/pdf-templates/', {
          method: editor.id ? 'PUT' : 'POST',
          body: payload
        });
        editor = { ...response.template, configuration: pdfTemplateConfig(response.template.configuration) };
        toast('PDF template saved.', 'success');
        await loadTemplates();
        await renderEditor();
      } catch (error) {
        toast(error.message || 'Failed to save the PDF template.', 'error');
      }
    });
  }

  async function reload() {
    try {
      await loadTemplates();
      renderList();
    } catch (error) {
      container.innerHTML = `<div class="settings-page-header"><div><h1>PDF Templates</h1><p class="error">${esc(error.message || 'Unable to load PDF templates.')}</p></div></div>`;
    }
  }

  const requestedId = window.__pdfTemplateEditId;
  window.__pdfTemplateEditId = null;
  try {
    await loadTemplates();
    if (requestedId) {
      const requestedTemplate = templates.find(item =>
        String(item.id) === String(requestedId)
        && PDF_TEMPLATE_UI_MODULES.some(module => module.key === item.module_type)
      );
      if (requestedTemplate) {
        const detailed = await fetchTemplateDetail(requestedTemplate.id);
        editor = { ...detailed, configuration: pdfTemplateConfig(detailed.configuration) };
        await renderEditor();
        return;
      }
    }
    renderList();
  } catch (error) {
    container.innerHTML = `<div class="settings-page-header"><div><h1>PDF Templates</h1><p class="error">${esc(error.message || 'Unable to load PDF templates.')}</p></div></div>`;
  }
};
