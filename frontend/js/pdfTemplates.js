const PDF_TEMPLATE_MODULES = [
  { key: 'quotes', label: 'Quotes' },
  { key: 'sales-orders', label: 'Sales Orders' },
  { key: 'invoices', label: 'Invoices' },
  { key: 'recurring-invoices', label: 'Recurring Invoices' },
  { key: 'retainer-invoices', label: 'Retainer Invoices' },
  { key: 'delivery-challans', label: 'Delivery Challans' },
  { key: 'credit-notes', label: 'Credit Notes' },
  { key: 'payments-received', label: 'Payments Received' },
  { key: 'purchase-orders', label: 'Purchase Orders' },
  { key: 'bills', label: 'Bills' },
  { key: 'expenses', label: 'Expenses' },
  { key: 'vendor-credits', label: 'Vendor Credits' },
  { key: 'payments-made', label: 'Payments Made' }
];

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
  ['signature', 'Signature']
];

const PDF_TEMPLATE_COLUMNS = [
  ['description', 'Description'],
  ['hsn_sac', 'HSN/SAC'],
  ['quantity', 'Quantity'],
  ['unit', 'Unit'],
  ['rate', 'Rate'],
  ['discount', 'Discount'],
  ['tax', 'Tax'],
  ['total', 'Amount']
];

const PDF_TEMPLATE_DEFAULT_CONFIG = {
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
  page_border_enabled: false,
  page_border_color: '#e2e8f0',
  header_alignment: 'left',
  show_logo: true,
  logo_width_mm: 35,
  logo_height_mm: 22,
  logo_position: 'left',
  logo_mode: 'organization',
  logo_data: '',
  logo_x_mm: 14,
  logo_y_mm: 14,
  logo_alignment: 'left',
  logo_aspect_ratio: 35 / 22,
  logo_aspect_ratio_locked: true,
  logo_placement_mode: 'header',
  show_company_name: true,
  show_company_details: true,
  language: 'en',
  header_text: '',
  footer_text: 'Thank you for your business.',
  footer_style: 'line',
  footer_page_number: true,
  document_title: '',
  section_order: PDF_TEMPLATE_SECTIONS.map(([key]) => key),
  visibility: Object.fromEntries(PDF_TEMPLATE_SECTIONS.map(([key]) => [key, true])),
  columns: PDF_TEMPLATE_COLUMNS.map(([key]) => key),
  column_labels: {},
  column_widths: {
    description: 35, hsn_sac: 10, quantity: 7, unit: 6,
    rate: 12, discount: 10, tax: 8, total: 12
  },
  column_alignments: {
    description: 'left', hsn_sac: 'center', quantity: 'right',
    unit: 'center', rate: 'right', discount: 'right', tax: 'right', total: 'right'
  },
  totals_visibility: {
    subtotal: true, cgst: true, sgst: true, igst: true,
    tax_amount: true, tds_amount: true, total: true, balance_due: true
  },
  totals_labels: {},
  custom_text: ''
};

function pdfTemplateConfig(source) {
  const config = source || {};
  const logoWidth = Number(config.logo_width_mm || PDF_TEMPLATE_DEFAULT_CONFIG.logo_width_mm);
  const logoHeight = Number(config.logo_height_mm || PDF_TEMPLATE_DEFAULT_CONFIG.logo_height_mm);
  return {
    ...PDF_TEMPLATE_DEFAULT_CONFIG,
    ...config,
    custom_page_size: { ...PDF_TEMPLATE_DEFAULT_CONFIG.custom_page_size, ...(config.custom_page_size || {}) },
    margins: { ...PDF_TEMPLATE_DEFAULT_CONFIG.margins, ...(config.margins || {}) },
    visibility: { ...PDF_TEMPLATE_DEFAULT_CONFIG.visibility, ...(config.visibility || {}) },
    totals_visibility: { ...PDF_TEMPLATE_DEFAULT_CONFIG.totals_visibility, ...(config.totals_visibility || {}) },
    totals_labels: { ...PDF_TEMPLATE_DEFAULT_CONFIG.totals_labels, ...(config.totals_labels || {}) },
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
  const dimensions = config.page_size === 'Custom'
    ? [Number(config.custom_page_size.width), Number(config.custom_page_size.height)]
    : ({
      A4: [210, 297],
      A5: [148, 210],
      Letter: [215.9, 279.4],
      Legal: [215.9, 355.6]
    }[config.page_size] || [210, 297]);
  if (config.orientation === 'landscape' && dimensions[1] > dimensions[0]) {
    return [dimensions[1], dimensions[0]];
  }
  if (config.orientation === 'portrait' && dimensions[0] > dimensions[1]) {
    return [dimensions[1], dimensions[0]];
  }
  return dimensions;
}

async function readPdfTemplateLogo(file) {
  if (!file) throw new Error('Choose a logo image to upload.');
  if (file.size > 1024 * 1024) throw new Error('Logo images must be 1 MB or smaller.');
  const extension = file.name.split('.').pop().toLowerCase();
  const type = file.type || ({
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    svg: 'image/svg+xml'
  }[extension] || '');
  if (!['image/png', 'image/jpeg', 'image/svg+xml'].includes(type)) {
    throw new Error('Upload a PNG, JPG, JPEG, or SVG logo.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise((resolve, reject) => {
      const loaded = new Image();
      loaded.onload = () => resolve(loaded);
      loaded.onerror = () => reject(new Error('The selected logo could not be decoded.'));
      loaded.src = objectUrl;
    });
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    if (!width || !height || width > 5000 || height > 5000 || width * height > 16000000) {
      throw new Error('Logo dimensions must be at most 5000 px per side and 16 megapixels.');
    }
    if (width / height < 0.1 || width / height > 10) {
      throw new Error('Logo aspect ratio must be between 0.1 and 10.');
    }

    let data;
    if (type === 'image/svg+xml') {
      const scale = Math.min(1, 2048 / Math.max(width, height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('The browser could not prepare the SVG logo.');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      data = canvas.toDataURL('image/png');
    } else {
      data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result !== 'string') {
            reject(new Error('The selected logo could not be read.'));
            return;
          }
          const mime = type === 'image/png' ? 'image/png' : 'image/jpeg';
          resolve(reader.result.replace(/^data:[^;]+;/, `data:${mime};`));
        };
        reader.onerror = () => reject(new Error('The selected logo could not be read.'));
        reader.readAsDataURL(file);
      });
    }
    const encoded = data.slice(data.indexOf(',') + 1);
    if (!/^data:image\/(png|jpeg);base64,/.test(data) || Math.ceil(encoded.length * 3 / 4) > 1024 * 1024) {
      throw new Error('The processed logo must be a PNG or JPEG no larger than 1 MB.');
    }
    return { data, aspectRatio: width / height };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function pdfTemplateRenderUrl(module, documentId, templateId, download = false) {
  const params = new URLSearchParams();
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

function openPdfCanvasViewer({ title, subtitle, options = [], selectedId = '', getUrl, onCustomize }) {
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
    if (loadingTask) loadingTask.destroy();
    if (currentObjectUrl) URL.revokeObjectURL(currentObjectUrl);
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
      await loadingTask.destroy();
      loadingTask = null;
    }
    pageDocument = null;
    downloadLink.removeAttribute('href');
    status.textContent = 'Loading PDF preview…';
    status.classList.remove('is-error');
    controller = new AbortController();
    try {
      const activeId = overlay.querySelector('#pdfPreviewTemplateSelect')?.value || selectedId;
      const response = await fetch(getUrl(activeId), {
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

window.openPdfTemplatePreview = async function openPdfTemplatePreview(module, documentId, templateId) {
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
      selectedTemplateId || selected.id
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
  let editorDirty = false;
  let previewDocuments = [];
  let inlinePreviewController = null;
  let inlinePreviewRequest = 0;
  let inlinePreviewLoadingTask = null;
  let inlinePreviewRenderTask = null;
  let themeThumbnailObserver = null;
  let logoStageObserver = null;
  const themeThumbnailCache = new Map();
  const themeRecentKey = 'pdf-template-recent-themes';

  function displayDate(value) {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString();
  }

  async function loadTemplates() {
    const response = await api('/pdf-templates/');
    templates = response.templates || [];
    const themeResponse = await api('/pdf-template-themes/');
    themes = themeResponse.themes || [];
  }

  function templateCard(template) {
    const moduleLabel = PDF_TEMPLATE_MODULES.find(item => item.key === template.module_type)?.label || template.module_type;
    const color = template.configuration?.primary_color || '#1a56db';
    return `
      <article class="pdf-template-card">
        <div class="pdf-template-card-swatch" style="--template-color:${esc(color)}"></div>
        <div class="pdf-template-card-content">
          <div class="pdf-template-card-title">
            <h3>${esc(template.name)}</h3>
            ${template.is_default ? '<span class="pdf-template-default-badge">Default</span>' : ''}
          </div>
          <p>${esc(template.description || 'No description')}</p>
          <div class="pdf-template-card-meta">
            <span>${esc(moduleLabel)}</span>
            <span>${template.is_system ? 'System template' : 'Custom template'}</span>
            <span>Modified ${esc(displayDate(template.updated_at))}</span>
            <span>Created ${esc(displayDate(template.created_at))}</span>
          </div>
        </div>
        <div class="pdf-template-card-actions">
          <button type="button" class="btn" data-template-action="preview" data-template-id="${template.id}">Preview / Edit</button>
          <button type="button" class="btn" data-template-action="duplicate" data-template-id="${template.id}">Duplicate</button>
          ${!template.is_default ? `<button type="button" class="btn" data-template-action="default" data-template-id="${template.id}">Set Default</button>` : ''}
          <button type="button" class="btn" data-template-action="export" data-template-id="${template.id}">Export</button>
          ${!template.is_system ? `<button type="button" class="btn danger" data-template-action="delete" data-template-id="${template.id}">Delete</button>` : ''}
        </div>
      </article>
    `;
  }

  function compatibleModule(theme) {
    const filterModule = container.querySelector('#pdfThemeModule')?.value || '';
    return filterModule && theme.module_compatibility.includes(filterModule)
      ? filterModule
      : theme.module_compatibility[0];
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
      (!search || `${theme.name} ${theme.description} ${theme.category}`.toLowerCase().includes(search))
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
      const task = pdfjs.getDocument({
        data: new Uint8Array(bytes),
        cMapUrl: '/static/books/vendor/pdfjs/cmaps/',
        cMapPacked: true,
        standardFontDataUrl: '/static/books/vendor/pdfjs/standard_fonts/',
        wasmUrl: '/static/books/vendor/pdfjs/wasm/',
        isEvalSupported: false
      });
      const documentPreview = await task.promise;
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
      await task.destroy();
    } catch (error) {
      holder.classList.add('is-error');
      holder.querySelector('span').textContent = error.message || 'Preview unavailable';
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
          module_compatibility: PDF_TEMPLATE_MODULES.map(item => item.key)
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
      'document_title'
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
    const allowedModules = theme.module_compatibility;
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

  function renderList() {
    container.innerHTML = `
      <div class="settings-page-header">
        <div class="settings-page-header-left">
          <h1>PDF Templates</h1>
          <p>Manage templates by document type. Preview and download use generated PDFs from saved transactions.</p>
        </div>
        <div class="settings-page-header-right">
          <button type="button" class="btn" id="pdfThemeSaveActive">Save Active Style as Theme</button>
          <button type="button" class="btn-primary" id="pdfTemplateCreate">+ Create New</button>
        </div>
      </div>
      <section class="pdf-theme-gallery">
        <div class="pdf-theme-gallery-heading">
          <div><h2>PDF Theme Gallery</h2><p>Browse original styles, preview them with sample transaction data, and apply them to your document templates.</p></div>
          <button type="button" class="btn" id="pdfThemeCreate">+ Create Custom Theme</button>
        </div>
        <div class="pdf-theme-filters">
          <label>Search<input class="form-control" id="pdfThemeSearch" type="search" placeholder="Search themes"></label>
          <label>Category<select class="form-control" id="pdfThemeCategory"><option value="">All categories</option>${PDF_TEMPLATE_CATEGORIES.map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}</select></label>
          <label>Document type<select class="form-control" id="pdfThemeModule"><option value="">All compatible modules</option>${PDF_TEMPLATE_MODULES.map(item => `<option value="${item.key}">${esc(item.label)}</option>`).join('')}</select></label>
          <label>Sort<select class="form-control" id="pdfThemeSort"><option value="recommended">Recommended</option><option value="recent">Recently viewed</option><option value="name">Name</option></select></label>
          <label class="pdf-theme-recommended-filter"><input type="checkbox" id="pdfThemeRecommendedOnly"> Recommended only</label>
        </div>
        <div class="pdf-theme-gallery-grid" id="pdfThemeGalleryGrid"></div>
      </section>
      <h2 class="pdf-template-list-heading">Your PDF Templates</h2>
      <div class="pdf-template-list">
        ${templates.length ? templates.map(templateCard).join('') : '<div class="settings-form-card">No PDF templates found.</div>'}
      </div>
    `;
    container.querySelector('#pdfTemplateCreate').addEventListener('click', () => {
      editor = {
        id: null, name: '', description: '', module_type: 'invoices',
        is_default: false, configuration: pdfTemplateConfig()
      };
      renderEditor();
    });
    container.querySelector('#pdfThemeCreate').addEventListener('click', createCustomTheme);
    container.querySelector('#pdfThemeSaveActive').addEventListener('click', saveActiveTemplateAsTheme);
    ['#pdfThemeSearch', '#pdfThemeCategory', '#pdfThemeModule', '#pdfThemeSort', '#pdfThemeRecommendedOnly'].forEach(selector => {
      container.querySelector(selector).addEventListener('input', renderThemeGallery);
      container.querySelector(selector).addEventListener('change', renderThemeGallery);
    });
    renderThemeGallery();
    container.querySelectorAll('[data-template-action]').forEach(button => {
      button.addEventListener('click', async () => {
        const template = templates.find(item => String(item.id) === button.dataset.templateId);
        if (!template) return;
        const action = button.dataset.templateAction;
        if (action === 'preview') {
          try {
            const response = await api(`/pdf-templates/${template.id}/`);
            editor = { ...response.template, configuration: pdfTemplateConfig(response.template.configuration) };
            await renderEditor();
          } catch (error) {
            toast(error.message || 'Failed to load the template.', 'error');
          }
        } else if (action === 'default') {
          try {
            await api(`/pdf-templates/${template.id}/default/`, { method: 'POST', body: {} });
            toast('Default template updated.', 'success');
            await reload();
          } catch (error) { toast(error.message || 'Failed to set the default template.', 'error'); }
        } else if (action === 'duplicate') {
          let name = `Copy of ${template.name}`;
          let suffix = 2;
          while (templates.some(item => item.module_type === template.module_type && item.name === name)) {
            name = `Copy of ${template.name} (${suffix++})`;
          }
          try {
            const response = await api(`/pdf-templates/${template.id}/duplicate/`, { method: 'POST', body: { name } });
            toast('Template duplicated.', 'success');
            await loadTemplates();
            editor = { ...response.template, configuration: pdfTemplateConfig(response.template.configuration) };
            await renderEditor();
          } catch (error) { toast(error.message || 'Failed to duplicate the template.', 'error'); }
        } else if (action === 'delete') {
          if (!window.confirm(`Delete "${template.name}"?`)) return;
          try {
            await api(`/pdf-templates/${template.id}/`, { method: 'DELETE' });
            toast('Template deleted.', 'success');
            await reload();
          } catch (error) { toast(error.message || 'Failed to delete the template.', 'error'); }
        } else if (action === 'export') {
          try {
            const response = await api(`/pdf-templates/${template.id}/`);
            const blob = new Blob([JSON.stringify(response.template, null, 2)], { type: 'application/json' });
            const link = document.createElement('a');
            link.href = URL.createObjectURL(blob);
            link.download = `${template.name.replace(/[^a-z0-9_-]+/gi, '-')}-template.json`;
            link.click();
            URL.revokeObjectURL(link.href);
          } catch (error) {
            toast(error.message || 'Failed to export the template.', 'error');
          }
        }
      });
    });
  }

  async function loadDocuments(module) {
    const response = await api(`${module}/?page_size=100&ordering=-date`);
    return Array.isArray(response) ? response : (response.results || []);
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
      page_border_enabled: container.querySelector('#pdfTemplateBorderEnabled').checked,
      page_border_color: container.querySelector('#pdfTemplateBorderColor').value,
      header_alignment: container.querySelector('#pdfTemplateHeaderAlignment').value,
      show_logo: container.querySelector('#pdfTemplateShowLogo').checked,
      logo_width_mm: Number(container.querySelector('#pdfTemplateLogoWidth').value),
      logo_height_mm: Number(container.querySelector('#pdfTemplateLogoHeight').value),
      logo_x_mm: Number(container.querySelector('#pdfTemplateLogoX').value),
      logo_y_mm: Number(container.querySelector('#pdfTemplateLogoY').value),
      logo_alignment: container.querySelector('#pdfTemplateLogoAlignment').value,
      logo_position: container.querySelector('#pdfTemplateLogoAlignment').value === 'right' ? 'right' : 'left',
      logo_mode: container.querySelector('#pdfTemplateLogoMode').value,
      logo_data: editor.configuration.logo_data || '',
      logo_aspect_ratio: Number(editor.configuration.logo_aspect_ratio) || 35 / 22,
      logo_aspect_ratio_locked: container.querySelector('#pdfTemplateLogoAspectRatio').checked,
      logo_placement_mode: editor.configuration.logo_placement_mode || 'header',
      show_company_name: container.querySelector('#pdfTemplateShowCompanyName').checked,
      show_company_details: container.querySelector('#pdfTemplateShowCompanyDetails').checked,
      language: container.querySelector('#pdfTemplateLanguage').value,
      header_text: container.querySelector('#pdfTemplateHeader').value,
      footer_text: container.querySelector('#pdfTemplateFooter').value,
      footer_style: container.querySelector('#pdfTemplateFooterStyle').value,
      footer_page_number: container.querySelector('#pdfTemplatePageNumber').checked,
      document_title: container.querySelector('#pdfTemplateDocumentTitle').value,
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
    logoStage.addEventListener('pointerup', () => { pointerState = null; });
    logoStage.addEventListener('pointercancel', () => { pointerState = null; });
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
    });
    container.querySelector('#pdfTemplateLogoFile').addEventListener('change', async event => {
      const file = event.target.files?.[0];
      if (!file) return;
      try {
        const logo = await readPdfTemplateLogo(file);
        const widthInput = container.querySelector('#pdfTemplateLogoWidth');
        const heightInput = container.querySelector('#pdfTemplateLogoHeight');
        let width = clampLogoSize(Number(widthInput.value));
        let height = width / logo.aspectRatio;
        if (height > 80) {
          height = 80;
          width = clampLogoSize(height * logo.aspectRatio);
        }
        if (height < 1) {
          height = 1;
          width = clampLogoSize(logo.aspectRatio);
        }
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
        widthInput.value = width.toFixed(1);
        heightInput.value = height.toFixed(1);
        markEditorDirty();
        updateLogoStage();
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
        updateLogoStage();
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
      inlinePreviewLoadingTask.destroy();
      inlinePreviewLoadingTask = null;
    }
    if (!holder) return;
    const canvas = holder.querySelector('canvas');
    const status = holder.querySelector('[data-inline-preview-status]');
    const requestId = ++inlinePreviewRequest;
    if (!record || !editor.id || !record.value) {
      status.textContent = 'Save this template, then choose a saved transaction to preview the generated PDF.';
      status.classList.remove('is-hidden', 'is-error');
      return;
    }
    inlinePreviewController = new AbortController();
    status.textContent = 'Loading generated PDF preview…';
    status.classList.remove('is-hidden', 'is-error');
    try {
      const response = await fetch(pdfTemplateRenderUrl(editor.module_type, record.value, editor.id), {
        credentials: 'same-origin',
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
      if (requestId === inlinePreviewRequest) status.classList.add('is-hidden');
      await inlinePreviewLoadingTask.destroy();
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
    editorDirty = false;
    inlinePreviewRequest++;
    if (inlinePreviewController) inlinePreviewController.abort();
    if (inlinePreviewRenderTask) inlinePreviewRenderTask.cancel();
    if (inlinePreviewLoadingTask) {
      inlinePreviewLoadingTask.destroy();
      inlinePreviewLoadingTask = null;
    }
    const config = pdfTemplateConfig(editor.configuration);
    const order = [...config.section_order, ...PDF_TEMPLATE_SECTIONS.map(([key]) => key)]
      .filter((key, index, list) => PDF_TEMPLATE_SECTIONS.some(([section]) => section === key) && list.indexOf(key) === index);
    container.innerHTML = `
      <div class="settings-page-header">
        <div class="settings-page-header-left">
          <h1>${editor.id ? 'Edit PDF Template' : 'Create PDF Template'}</h1>
          <p>Arrange sections, set visibility and adjust page and item-table properties.</p>
        </div>
        <div class="settings-page-header-right">
          ${editor.id ? '<button type="button" class="btn" id="pdfTemplateReset">Reset to Default</button>' : ''}
          <button type="button" class="btn" id="pdfTemplateBack">Back to Templates</button>
          <button type="button" class="btn-primary" id="pdfTemplateSave">Save Template</button>
        </div>
      </div>
      <div class="pdf-template-editor-meta">
        <label>Template Name<input class="form-control" id="pdfTemplateName" maxlength="120" value="${esc(editor.name)}" required></label>
        <label>Description<input class="form-control" id="pdfTemplateDescription" maxlength="2000" value="${esc(editor.description || '')}"></label>
        <label>Document Type<select class="form-control" id="pdfTemplateModule">${PDF_TEMPLATE_MODULES.map(item => `<option value="${item.key}" ${item.key === editor.module_type ? 'selected' : ''}>${esc(item.label)}</option>`).join('')}</select></label>
        <label class="pdf-template-default-toggle"><input type="checkbox" id="pdfTemplateDefault" ${editor.is_default ? 'checked' : ''}> Set as module default</label>
      </div>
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
            <button type="button" class="btn" id="pdfTemplatePreview" ${editor.id ? '' : 'disabled'}>Open PDF Preview</button>
            ${editor.id ? `<a class="btn" id="pdfTemplateDownload">Download PDF</a>` : ''}
          </div>
          <div class="pdf-template-logo-stage-wrap">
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
          ${editor.id ? '<div id="pdfTemplateInlinePreview" class="pdf-template-inline-preview"><div data-inline-preview-status role="status">Choose a saved transaction to preview the generated PDF.</div><canvas aria-label="Generated PDF page preview"></canvas></div>' : '<div class="pdf-template-preview-empty">Save this template, then choose a saved transaction to preview the generated PDF.</div>'}
        </section>
        <section class="pdf-template-editor-panel pdf-template-properties">
          <h2>Properties</h2>
          <div class="pdf-template-property-grid">
            <label>Page Size<select class="form-control" id="pdfTemplatePageSize">${['A4', 'A5', 'Letter', 'Legal', 'Custom'].map(size => `<option ${config.page_size === size ? 'selected' : ''}>${size}</option>`).join('')}</select></label>
            <label>Orientation<select class="form-control" id="pdfTemplateOrientation"><option value="portrait" ${config.orientation === 'portrait' ? 'selected' : ''}>Portrait</option><option value="landscape" ${config.orientation === 'landscape' ? 'selected' : ''}>Landscape</option></select></label>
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
            <label>Page Border Color<input type="color" class="form-control pdf-template-color" id="pdfTemplateBorderColor" value="${esc(config.page_border_color)}"></label>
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
          <h3>Logo</h3>
          <div class="pdf-template-logo-actions">
            <button type="button" class="btn" id="pdfTemplateLogoUpload">Upload Logo</button>
            <button type="button" class="btn" id="pdfTemplateLogoReplace">Replace Logo</button>
            <button type="button" class="btn" id="pdfTemplateLogoRemove">Remove Logo</button>
            <input type="file" id="pdfTemplateLogoFile" accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml" hidden>
          </div>
          <div class="pdf-template-property-grid">
            <label>Logo Source<select class="form-control" id="pdfTemplateLogoMode">${[['organization', 'Organization logo'], ['custom', 'Template logo'], ['none', 'No logo']].map(([value, label]) => `<option value="${value}" ${config.logo_mode === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
            <label><input type="checkbox" id="pdfTemplateShowLogo" ${config.show_logo ? 'checked' : ''}> Show logo</label>
            <label>Logo Width (mm)<input type="number" class="form-control" id="pdfTemplateLogoWidth" min="1" max="80" step="0.5" value="${config.logo_width_mm}"></label>
            <label>Logo Height (mm)<input type="number" class="form-control" id="pdfTemplateLogoHeight" min="1" max="80" step="0.5" value="${config.logo_height_mm}"></label>
            <label>Position X (mm)<input type="number" class="form-control" id="pdfTemplateLogoX" min="0" max="500" step="0.5" value="${config.logo_x_mm}"></label>
            <label>Position Y (mm)<input type="number" class="form-control" id="pdfTemplateLogoY" min="0" max="500" step="0.5" value="${config.logo_y_mm}"></label>
            <label>Alignment<select class="form-control" id="pdfTemplateLogoAlignment">${['left', 'center', 'right'].map(value => `<option value="${value}" ${config.logo_alignment === value ? 'selected' : ''}>${value[0].toUpperCase() + value.slice(1)}</option>`).join('')}</select></label>
            <label><input type="checkbox" id="pdfTemplateLogoAspectRatio" ${config.logo_aspect_ratio_locked ? 'checked' : ''}> Maintain aspect ratio</label>
            <button type="button" class="btn" id="pdfTemplateLogoReset">Reset Position</button>
            <label><input type="checkbox" id="pdfTemplateShowCompanyName" ${config.show_company_name ? 'checked' : ''}> Show company name</label>
            <label><input type="checkbox" id="pdfTemplateShowCompanyDetails" ${config.show_company_details ? 'checked' : ''}> Show company details</label>
          </div>
          <label>Document Title<input class="form-control" id="pdfTemplateDocumentTitle" maxlength="120" value="${esc(config.document_title)}" placeholder="{document} {number}"></label>
          <label>Header Text<input class="form-control" id="pdfTemplateHeader" maxlength="240" value="${esc(config.header_text)}"></label>
          <label>Footer Text<input class="form-control" id="pdfTemplateFooter" maxlength="500" value="${esc(config.footer_text)}"></label>
          <label>Footer Style<select class="form-control" id="pdfTemplateFooterStyle">${[['minimal', 'Minimal'], ['line', 'Line'], ['band', 'Band']].map(([value, label]) => `<option value="${value}" ${config.footer_style === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
          <label><input type="checkbox" id="pdfTemplatePageNumber" ${config.footer_page_number ? 'checked' : ''}> Show page numbers</label>
          <label>Custom Text<textarea class="form-control" id="pdfTemplateCustomText" maxlength="2000" rows="3">${esc(config.custom_text)}</textarea></label>
          <h3>Totals</h3>
          <div class="pdf-template-sort-list">
            ${[['subtotal', 'Subtotal'], ['cgst', 'CGST'], ['sgst', 'SGST'], ['igst', 'IGST'], ['tax_amount', 'Tax'], ['tds_amount', 'TDS'], ['adjustment', 'Adjustment'], ['total', 'Total'], ['balance_due', 'Balance Due']].map(([key, label]) => `<div class="pdf-template-column-row"><input type="checkbox" data-total-visible="${key}" ${config.totals_visibility[key] !== false ? 'checked' : ''}><input class="form-control" data-total-label="${key}" value="${esc(config.totals_labels[key] || label)}" aria-label="${label} label"></div>`).join('')}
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

    wireLogoEditor();
    container.querySelector('#pdfTemplateBack').addEventListener('click', () => {
      if (editorDirty && !window.confirm('Discard unsaved PDF template changes?')) return;
      editor = null;
      renderList();
    });
    const resetButton = container.querySelector('#pdfTemplateReset');
    if (resetButton) {
      resetButton.addEventListener('click', async () => {
        if (!window.confirm("Reset this template's layout and logo settings to the defaults? Save to apply the reset.")) return;
        editor.configuration = pdfTemplateConfig();
        editor.theme = null;
        editor.clearTheme = true;
        await renderEditor();
        editorDirty = true;
        toast('Template settings reset in the editor. Save to apply the reset.', 'success');
      });
    }
    container.querySelector('#pdfTemplateModule').addEventListener('change', async event => {
      editor.module_type = event.target.value;
      editorDirty = true;
      previewDocuments = [];
      await refreshDocumentOptions();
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
          const title = doc.number || doc.profile_name || `#${doc.id}`;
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

    if (editor.id) {
      await refreshDocumentOptions();
      container.querySelector('#pdfTemplateDocument').addEventListener('change', async event => {
        await updateInlinePreview();
        const download = container.querySelector('#pdfTemplateDownload');
        if (download && event.target.value) {
          download.href = pdfTemplateRenderUrl(editor.module_type, event.target.value, editor.id, true);
        }
      });
      container.querySelector('#pdfTemplatePreview').addEventListener('click', () => {
        const documentId = container.querySelector('#pdfTemplateDocument').value;
        if (!documentId) {
          toast('Select a saved transaction to preview.', 'error');
          return;
        }
        window.openPdfTemplatePreview(editor.module_type, documentId, editor.id);
      });
    }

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
      if (editor.clearTheme) payload.theme_id = null;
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
      const requestedTemplate = templates.find(item => String(item.id) === String(requestedId));
      if (requestedTemplate) {
        const detail = await api(`/pdf-templates/${requestedTemplate.id}/`);
        editor = { ...detail.template, configuration: pdfTemplateConfig(detail.template.configuration) };
        await renderEditor();
        return;
      }
    }
    renderList();
  } catch (error) {
    container.innerHTML = `<div class="settings-page-header"><div><h1>PDF Templates</h1><p class="error">${esc(error.message || 'Unable to load PDF templates.')}</p></div></div>`;
  }
};
