(function (root) {
  'use strict';
  function validParts(year, month, day) {
    const date = new Date(0);
    date.setUTCHours(0, 0, 0, 0);
    date.setUTCFullYear(year, month - 1, day);
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? { year, month, day } : null;
  }
  function dateParts(value) {
    if (value == null || value === '') return null;
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : { year: value.getFullYear(), month: value.getMonth() + 1, day: value.getDate() };
    const text = String(value).trim();
    let match = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T)/);
    if (match) {
      const parts = validParts(Number(match[1]), Number(match[2]), Number(match[3]));
      if (!parts) return null;
      if (text.length === 10) return parts;
      const parsed = new Date(text);
      return Number.isNaN(parsed.getTime()) ? null : { year: parsed.getFullYear(), month: parsed.getMonth() + 1, day: parsed.getDate() };
    }
    match = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (match) return validParts(Number(match[3]), Number(match[2]), Number(match[1]));
    const parsed = new Date(text);
    return Number.isNaN(parsed.getTime()) ? null : { year: parsed.getFullYear(), month: parsed.getMonth() + 1, day: parsed.getDate() };
  }
  function formatDate(value, empty = '—') {
    const p = dateParts(value);
    return p ? `${String(p.day).padStart(2, '0')}/${String(p.month).padStart(2, '0')}/${String(p.year).padStart(4, '0')}` : empty;
  }
  function formatDateTime(value, options = {}) {
    if (value == null || value === '') return '—';
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return formatDate(value);
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    const dateOpts = { day: '2-digit', month: '2-digit', year: 'numeric' };
    if (options.timeZone) dateOpts.timeZone = options.timeZone;
    const dateText = new Intl.DateTimeFormat('en-GB', dateOpts).format(date);
    const timeOpts = { hour: '2-digit', minute: '2-digit', hour12: false };
    if (options.timeZone) timeOpts.timeZone = options.timeZone;
    return `${dateText} ${new Intl.DateTimeFormat('en-GB', timeOpts).format(date)}`;
  }
  function toISODate(value) {
    const p = dateParts(value);
    return p ? `${String(p.year).padStart(4, '0')}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}` : '';
  }
  root.formatDate = formatDate;
  root.formatDateTime = formatDateTime;
  root.parseAppDate = dateParts;
  root.toISODate = toISODate;
  function markInputs(scope) {
    if (scope?.querySelectorAll) scope.querySelectorAll('input[type="date"]').forEach(input => input.setAttribute('lang', 'en-GB'));
  }
  if (typeof document !== 'undefined') {
    const init = () => markInputs(document);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true }); else init();
    if (typeof MutationObserver !== 'undefined' && document.documentElement) new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(node => {
      if (node.nodeType !== 1) return;
      if (node.matches?.('input[type="date"]')) node.setAttribute('lang', 'en-GB');
      markInputs(node);
    }))).observe(document.documentElement, { childList: true, subtree: true });
  }
})(typeof window === 'undefined' ? globalThis : window);
