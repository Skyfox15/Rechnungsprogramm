const U = window.invoiceUtils;
const API = window.desktopApi;
const ICONS = window.appIcons;

const state = {
  view: 'home',
  settings: U.defaultSettings(),
  settingsDraft: U.defaultSettings(),
  settingsTab: 'company',
  invoices: [],
  customers: [],
  products: [],
  currentInvoice: null,
  currentCustomer: U.createEmptyCustomer(),
  currentProduct: U.createEmptyProduct(),
  invoiceFilter: 'all',
  invoiceYear: 'all',
  invoiceSearch: '',
  customerSearch: '',
  productSearch: '',
  previewZoom: 'fit',
  dirtyEditor: false,
  toastTimer: null,
};

const appEl = document.getElementById('app');
const pageTitleEl = document.getElementById('page-title');
const pageSubtitleEl = document.getElementById('page-subtitle');
const topbarActionsEl = document.getElementById('topbar-actions');
const toastEl = document.getElementById('toast');
const modalRootEl = document.getElementById('modal-root');

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function icon(name) {
  return ICONS[name] || '';
}

function hydrateStaticIcons() {
  document.querySelectorAll('[data-icon]').forEach((el) => {
    const key = el.dataset.icon;
    if (ICONS[key]) el.innerHTML = ICONS[key];
  });
}

function injectDocumentSheetStyles() {
  if (document.getElementById('doc-sheet-styles')) return;
  const style = document.createElement('style');
  style.id = 'doc-sheet-styles';
  style.textContent = U.getDocumentSheetCss();
  document.head.appendChild(style);
}

function showToast(message, action = null) {
  toastEl.innerHTML = `
    <span>${escapeHtml(message)}</span>
    ${action ? `<button class="toast-action" id="toast-action-btn">${escapeHtml(action.label)}</button>` : ''}
  `;
  if (action) {
    document.getElementById('toast-action-btn')?.addEventListener('click', () => {
      action.onClick();
      toastEl.classList.remove('is-visible');
    });
  }
  toastEl.classList.add('is-visible');
  window.clearTimeout(state.toastTimer);
  state.toastTimer = window.setTimeout(() => {
    toastEl.classList.remove('is-visible');
  }, action ? 5200 : 3000);
}

function cleanError(error) {
  const raw = error?.message || String(error || 'Es ist ein Fehler aufgetreten.');
  return raw
    .replace(/^Error invoking remote method '[^']+':\s*/i, '')
    .replace(/^Error:\s*/i, '');
}

function confirmDialog({ title, message, confirmLabel = 'Bestätigen', danger = false }) {
  return new Promise((resolve) => {
    modalRootEl.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h3>${escapeHtml(title)}</h3>
          <button class="btn btn-ghost btn-icon-only" data-modal-close>${icon('x')}</button>
        </div>
        <div class="modal-body">${escapeHtml(message)}</div>
        <div class="modal-footer">
          <button class="btn btn-secondary" data-modal-close>Abbrechen</button>
          <button class="btn ${danger ? 'btn-danger-solid' : 'btn-primary'}" data-modal-confirm>${escapeHtml(confirmLabel)}</button>
        </div>
      </div>
    `;
    modalRootEl.hidden = false;

    const cleanup = (result) => {
      modalRootEl.hidden = true;
      modalRootEl.innerHTML = '';
      resolve(result);
    };

    modalRootEl.querySelectorAll('[data-modal-close]').forEach((btn) => {
      btn.addEventListener('click', () => cleanup(false));
    });
    modalRootEl.querySelector('[data-modal-confirm]').addEventListener('click', () => cleanup(true));
    modalRootEl.addEventListener('click', (e) => {
      if (e.target === modalRootEl) cleanup(false);
    }, { once: true });
  });
}

function updateSidebarBrand() {
  const name = state.settings.companyName || 'Angebote & Rechnungen';
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('') || 'AR';

  document.getElementById('sidebar-company-mark').textContent = initials;
  document.getElementById('sidebar-company-name').textContent = name;
  document.getElementById('sidebar-company-sub').textContent = state.settings.smallBusiness
    ? 'Kleinunternehmer (§ 19)'
    : 'Fakturierung';

  const openCount = state.invoices.filter((inv) => inv.documentType === 'invoice' && inv.status === 'offen').length;
  const badge = document.getElementById('nav-badge-open');
  if (openCount > 0) {
    badge.textContent = String(openCount);
    badge.hidden = false;
  } else {
    badge.hidden = true;
  }
}

function setActiveNav(view) {
  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.nav === view);
  });
}

function statusBadgeHtml(invoice) {
  const eff = U.getEffectiveStatus(invoice);
  const map = {
    bezahlt: { cls: 'badge--paid', label: 'Bezahlt' },
    angenommen: { cls: 'badge--accepted', label: 'Angenommen' },
    abgerechnet: { cls: 'badge--paid', label: 'Abgerechnet' },
    offen: { cls: 'badge--open', label: 'Offen' },
    'überfällig': { cls: 'badge--overdue', label: 'Überfällig' },
    entwurf: { cls: 'badge--draft', label: 'Entwurf' },
    storniert: { cls: 'badge--cancelled', label: 'Storniert' },
    abgelehnt: { cls: 'badge--cancelled', label: 'Abgelehnt' },
  };
  const info = map[eff] || { cls: 'badge--neutral', label: eff };
  return `<span class="badge ${info.cls}">${escapeHtml(info.label)}</span>`;
}

function typeTagHtml(documentType) {
  const meta = U.getDocumentMeta(documentType);
  const cls = documentType === 'offer'
    ? 'type-tag--offer'
    : (documentType === 'credit_note' ? 'type-tag--credit' : '');
  return `<span class="type-tag ${cls}">${escapeHtml(meta.label)}</span>`;
}

function copyCustomerToInvoice(customer, invoice) {
  if (!customer || !invoice) return;
  invoice.customerId = customer.id || '';
  invoice.customerNumber = customer.customerNumber || '';
  invoice.customerSalutation = customer.salutation || '';
  invoice.customerContact = customer.contactPerson || '';
  invoice.customerName = customer.name || '';
  invoice.customerStreet = customer.street || '';
  invoice.customerStreet2 = customer.street2 || '';
  invoice.customerPostalCode = customer.postalCode || '';
  invoice.customerCity = customer.city || '';
  invoice.customerCountry = customer.country || 'DE';
  invoice.customerEmail = customer.email || '';
  invoice.customerVatId = customer.vatId || '';
  invoice.customerEndpointId = customer.endpointId || '';
  invoice.customerEndpointScheme = customer.endpointScheme || 'EM';

  if (invoice.documentType === 'invoice' && customer.defaultDueDays) {
    invoice.dueDate = U.addDaysIso(invoice.issueDate, Number(customer.defaultDueDays));
  }
}

async function refreshState({ keepInvoiceId = null, keepCustomerId = null, keepProductId = null } = {}) {
  const next = await API.getState();
  state.settings = U.normalizeSettings(next.settings);
  state.invoices = next.invoices.map((i) => U.normalizeInvoice(i, state.settings));
  state.customers = next.customers.map((c) => U.normalizeCustomer(c, state.settings));
  state.products = (next.products || []).map((p) => U.normalizeProduct(p, state.settings));

  if (keepInvoiceId) {
    const found = state.invoices.find((i) => i.id === keepInvoiceId);
    if (found) state.currentInvoice = U.normalizeInvoice(found, state.settings);
  }
  if (keepCustomerId) {
    const found = state.customers.find((c) => c.id === keepCustomerId);
    if (found) state.currentCustomer = U.normalizeCustomer(found, state.settings);
  }
  if (keepProductId) {
    const found = state.products.find((p) => p.id === keepProductId);
    if (found) state.currentProduct = U.normalizeProduct(found, state.settings);
  }
  updateSidebarBrand();
}

async function createNewInvoice(documentType = 'invoice', prefillCustomer = null) {
  const fresh = await API.newInvoice(documentType);
  if (prefillCustomer) copyCustomerToInvoice(prefillCustomer, fresh);
  state.currentInvoice = U.normalizeInvoice(fresh, state.settings);
  state.dirtyEditor = false;
  state.view = 'editor';
  render();
}

async function createNewCustomer() {
  state.currentCustomer = await API.newCustomer();
  state.view = 'customers';
  render();
}

async function createNewProduct() {
  state.currentProduct = await API.newProduct();
  state.view = 'products';
  render();
}

function setView(view) {
  state.view = view;
  if (view === 'settings') {
    state.settingsDraft = { ...state.settings };
  }
  if (view === 'editor' && !state.currentInvoice) {
    createNewInvoice('invoice');
    return;
  }
  if (view === 'customers' && !state.currentCustomer) {
    state.currentCustomer = U.createEmptyCustomer(state.settings);
  }
  if (view === 'products' && !state.currentProduct) {
    state.currentProduct = U.createEmptyProduct(state.settings);
  }
  render();
}

/* ==================== DASHBOARD (HOME) ==================== */
function buildMonthlyRevenueChart(year) {
  const months = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
  const paid = new Array(12).fill(0);
  const open = new Array(12).fill(0);

  state.invoices.forEach((inv) => {
    if (inv.documentType === 'offer' || inv.status === 'storniert' || inv.status === 'entwurf') return;
    const invYear = Number(String(inv.issueDate || '').slice(0, 4));
    const invMonth = Number(String(inv.issueDate || '').slice(5, 7)) - 1;
    if (invYear !== year || invMonth < 0 || invMonth > 11) return;

    const total = U.calculateInvoice(inv, state.settings).grossTotal;
    const sign = inv.documentType === 'credit_note' ? -1 : 1;
    if (inv.status === 'bezahlt') {
      paid[invMonth] = Math.max(0, paid[invMonth] + sign * total);
    } else {
      open[invMonth] = Math.max(0, open[invMonth] + sign * total);
    }
  });

  const maxVal = Math.max(100, ...paid.map((v, i) => v + open[i]));
  const chartW = 580;
  const chartH = 162;
  const padL = 8;
  const padR = 8;
  const padT = 14;
  const padB = 24;
  const plotH = chartH - padT - padB;
  const step = (chartW - padL - padR) / 12;
  const barW = Math.min(24, step * 0.56);

  const gridLines = [0, 0.5, 1].map((ratio) => {
    const y = padT + plotH * (1 - ratio);
    return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${chartW - padR}" y2="${y.toFixed(1)}" stroke="#eef0f3" stroke-width="1" />`;
  }).join('');

  const bars = months.map((label, idx) => {
    const x = padL + idx * step + (step - barW) / 2;
    const totalVal = paid[idx] + open[idx];
    const paidH = (paid[idx] / maxVal) * plotH;
    const openH = (open[idx] / maxVal) * plotH;
    const yPaid = padT + plotH - paidH;
    const yOpen = yPaid - openH;
    const tooltip = `${label} ${year}: Bezahlt ${U.formatCurrency(paid[idx])}, Offen ${U.formatCurrency(open[idx])}`;

    return `
      <g>
        <title>${escapeHtml(tooltip)}</title>
        ${openH > 0.5 ? `<rect x="${x.toFixed(1)}" y="${yOpen.toFixed(1)}" width="${barW.toFixed(1)}" height="${openH.toFixed(1)}" rx="2" fill="#cbd5e1" />` : ''}
        ${paidH > 0.5 ? `<rect x="${x.toFixed(1)}" y="${yPaid.toFixed(1)}" width="${barW.toFixed(1)}" height="${paidH.toFixed(1)}" rx="2" fill="#1d4ed8" />` : ''}
        ${totalVal === 0 ? `<rect x="${x.toFixed(1)}" y="${(padT + plotH - 2).toFixed(1)}" width="${barW.toFixed(1)}" height="2" rx="1" fill="#e5e7eb" />` : ''}
        <text x="${(x + barW / 2).toFixed(1)}" y="${chartH - 6}" text-anchor="middle" font-size="11" fill="#6b7280">${label}</text>
      </g>
    `;
  }).join('');

  return `
    <svg class="revenue-svg" viewBox="0 0 ${chartW} ${chartH}" preserveAspectRatio="none">
      ${gridLines}
      ${bars}
    </svg>
  `;
}

function renderHomeView() {
  const currentYear = new Date().getFullYear();
  const s = state.settings;
  const missingSetup = [];
  if (!s.companyName) missingSetup.push('Firmenname');
  if (!s.companyStreet || !s.companyCity) missingSetup.push('Adresse');
  if (!s.taxNumber && !s.vatId) missingSetup.push('Steuernummer / USt-IdNr.');
  if (!s.iban) missingSetup.push('IBAN');

  let revenueYear = 0;
  let paidYearCount = 0;
  let openTotal = 0;
  let openCount = 0;
  let overdueTotal = 0;
  let overdueCount = 0;
  let openOffersTotal = 0;
  let openOffersCount = 0;

  state.invoices.forEach((inv) => {
    const sum = U.calculateInvoice(inv, s).grossTotal;
    const invYear = Number(String(inv.issueDate || '').slice(0, 4));
    if (inv.documentType === 'invoice') {
      if (inv.status === 'bezahlt' && invYear === currentYear) {
        revenueYear += sum;
        paidYearCount += 1;
      }
      if (inv.status === 'offen') {
        openTotal += sum;
        openCount += 1;
        if (U.isInvoiceOverdue(inv)) {
          overdueTotal += sum;
          overdueCount += 1;
        }
      }
    } else if (inv.documentType === 'credit_note') {
      if (inv.status === 'bezahlt' && invYear === currentYear) {
        revenueYear -= sum;
      }
    } else if (inv.documentType === 'offer' && inv.status === 'offen') {
      openOffersTotal += sum;
      openOffersCount += 1;
    }
  });

  const recentDocs = state.invoices.slice(0, 8);

  return `
    ${missingSetup.length ? `
      <div class="setup-banner">
        <div class="setup-banner-left">
          ${icon('alert')}
          <span><strong>Firmendaten unvollständig:</strong> Bitte ergänzen Sie ${escapeHtml(missingSetup.join(', '))} für rechtskonforme Rechnungen.</span>
        </div>
        <button class="btn btn-secondary btn-sm" data-action="open-settings">Jetzt einrichten</button>
      </div>
    ` : ''}

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Umsatz ${currentYear} (bezahlt)</div>
        <div class="kpi-value">${escapeHtml(U.formatCurrency(revenueYear))}</div>
        <div class="kpi-sub">${paidYearCount} bezahlte Rechnungen</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Offene Forderungen</div>
        <div class="kpi-value">${escapeHtml(U.formatCurrency(openTotal))}</div>
        <div class="kpi-sub">${openCount} offene Rechnungen</div>
      </div>
      <div class="kpi-card ${overdueCount > 0 ? 'kpi-card--alert' : ''}">
        <div class="kpi-label">Überfällig</div>
        <div class="kpi-value">${escapeHtml(U.formatCurrency(overdueTotal))}</div>
        <div class="kpi-sub">${overdueCount > 0 ? `${overdueCount} überfällige Rechnungen` : 'Keine überfälligen Posten'}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Offene Angebote</div>
        <div class="kpi-value">${escapeHtml(U.formatCurrency(openOffersTotal))}</div>
        <div class="kpi-sub">${openOffersCount} ausstehende Angebote</div>
      </div>
    </div>

    <div class="dashboard-grid">
      <section class="panel">
        <div class="panel-header">
          <div>
            <h2>Umsatzentwicklung ${currentYear}</h2>
            <p>Monatliche Rechnungsbeträge (Brutto)</p>
          </div>
          <div class="chart-legend">
            <span><span class="legend-dot legend-dot--paid"></span>Bezahlt</span>
            <span><span class="legend-dot legend-dot--open"></span>Offen</span>
          </div>
        </div>
        <div class="chart-wrap">
          ${buildMonthlyRevenueChart(currentYear)}
        </div>
      </section>

      <section class="panel">
        <div class="panel-header">
          <div>
            <h2>Letzte Belege</h2>
            <p>Direkt öffnen oder Status prüfen</p>
          </div>
          <button class="btn btn-ghost btn-sm" data-action="open-invoices">Alle anzeigen</button>
        </div>
        <div class="panel-body panel-body--flush">
          ${recentDocs.length ? `
            <table class="data-table">
              <tbody>
                ${recentDocs.map((inv) => {
                  const total = U.calculateInvoice(inv, s).grossTotal;
                  return `
                    <tr class="is-clickable" data-action="edit-invoice" data-id="${inv.id}">
                      <td>
                        <div class="cell-primary">${escapeHtml(inv.number)}</div>
                        <div class="cell-sub">${escapeHtml(inv.customerName || 'Ohne Kunde')} · ${escapeHtml(U.formatDateDisplay(inv.issueDate))}</div>
                      </td>
                      <td>${statusBadgeHtml(inv)}</td>
                      <td class="text-right cell-primary">${escapeHtml(U.formatCurrency(total))}</td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          ` : `
            <div class="empty-state">
              <strong>Noch keine Belege erstellt</strong>
              <p>Starten Sie mit Ihrer ersten Rechnung oder einem Angebot.</p>
              <div class="btn-group">
                <button class="btn btn-primary btn-sm" data-action="new-invoice">Neue Rechnung</button>
                <button class="btn btn-secondary btn-sm" data-action="new-offer">Neues Angebot</button>
              </div>
            </div>
          `}
        </div>
      </section>
    </div>
  `;
}

/* ==================== BELEGE (INVOICES LIST) ==================== */
function getFilteredInvoices() {
  const query = state.invoiceSearch.trim().toLowerCase();
  return state.invoices.filter((inv) => {
    const eff = U.getEffectiveStatus(inv);
    if (state.invoiceFilter === 'invoice' && inv.documentType !== 'invoice') return false;
    if (state.invoiceFilter === 'offer' && inv.documentType !== 'offer') return false;
    if (state.invoiceFilter === 'credit_note' && inv.documentType !== 'credit_note') return false;
    if (state.invoiceFilter === 'open' && eff !== 'offen' && eff !== 'überfällig') return false;
    if (state.invoiceFilter === 'overdue' && eff !== 'überfällig') return false;
    if (state.invoiceFilter === 'paid' && inv.status !== 'bezahlt' && inv.status !== 'angenommen') return false;
    if (state.invoiceFilter === 'draft' && inv.status !== 'entwurf') return false;

    if (state.invoiceYear !== 'all') {
      if (String(inv.issueDate || '').slice(0, 4) !== state.invoiceYear) return false;
    }

    if (query) {
      const total = U.calculateInvoice(inv, state.settings).grossTotal;
      const hay = [
        U.getDocumentMeta(inv.documentType).label,
        inv.number,
        inv.customerName,
        inv.customerCity,
        inv.orderReference,
        eff,
        U.formatCurrency(total),
      ].join(' ').toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });
}

function renderInvoicesTableRows(list) {
  if (!list.length) {
    return `
      <tr>
        <td colspan="7">
          <div class="empty-state">
            <strong>Keine Belege gefunden</strong>
            <p>Passen Sie Filter oder Suchbegriff an oder erstellen Sie einen neuen Beleg.</p>
          </div>
        </td>
      </tr>
    `;
  }

  return list.map((inv) => {
    const total = U.calculateInvoice(inv, state.settings).grossTotal;
    const isOffer = inv.documentType === 'offer';
    const isPaid = inv.status === 'bezahlt';

    return `
      <tr>
        <td>${typeTagHtml(inv.documentType)}</td>
        <td>
          <div class="cell-primary">${escapeHtml(inv.number)}</div>
          ${inv.orderReference ? `<div class="cell-sub">Ref: ${escapeHtml(inv.orderReference)}</div>` : ''}
        </td>
        <td>
          <div>${escapeHtml(inv.customerName || '–')}</div>
          ${inv.customerCity ? `<div class="cell-sub">${escapeHtml(inv.customerCity)}</div>` : ''}
        </td>
        <td>
          <div>${escapeHtml(U.formatDateDisplay(inv.issueDate))}</div>
          ${inv.dueDate ? `<div class="cell-sub">Fällig: ${escapeHtml(U.formatDateDisplay(inv.dueDate))}</div>` : ''}
        </td>
        <td>${statusBadgeHtml(inv)}</td>
        <td class="text-right cell-primary">${escapeHtml(U.formatCurrency(total))}</td>
        <td class="text-right">
          <div class="btn-group" style="justify-content: flex-end;">
            <button class="btn btn-secondary btn-sm" data-action="edit-invoice" data-id="${inv.id}">Öffnen</button>
            <button class="btn btn-ghost btn-sm" data-action="list-export-pdf" data-id="${inv.id}" title="PDF speichern">PDF</button>
            ${isOffer
              ? `<button class="btn btn-ghost btn-sm" data-action="convert-offer" data-id="${inv.id}" title="In Rechnung umwandeln">→ Rechnung</button>`
              : `<button class="btn btn-ghost btn-sm" data-action="toggle-status" data-id="${inv.id}" title="${isPaid ? 'Als offen markieren' : 'Als bezahlt markieren'}">${isPaid ? 'Offen' : 'Bezahlt'}</button>`}
            <button class="btn btn-ghost btn-icon-only" data-action="duplicate-invoice" data-id="${inv.id}" title="Duplizieren">${icon('copy')}</button>
            <button class="btn btn-ghost btn-icon-only" data-action="delete-invoice" data-id="${inv.id}" title="Löschen">${icon('trash')}</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function renderInvoicesView() {
  const list = getFilteredInvoices();
  const years = Array.from(new Set(
    state.invoices.map((i) => String(i.issueDate || '').slice(0, 4)).filter((y) => /^\d{4}$/.test(y)),
  )).sort((a, b) => b.localeCompare(a));

  const tabs = [
    ['all', 'Alle'],
    ['invoice', 'Rechnungen'],
    ['offer', 'Angebote'],
    ['credit_note', 'Gutschriften'],
    ['open', 'Offen'],
    ['overdue', 'Überfällig'],
    ['paid', 'Bezahlt'],
  ];

  const sumGross = list.reduce((acc, inv) => {
    const t = U.calculateInvoice(inv, state.settings).grossTotal;
    return acc + (inv.documentType === 'credit_note' ? -t : t);
  }, 0);

  return `
    <section class="panel">
      <div class="toolbar">
        <div class="filter-tabs" role="tablist">
          ${tabs.map(([key, label]) => `
            <button class="filter-tab ${state.invoiceFilter === key ? 'is-active' : ''}" data-action="set-invoice-filter" data-value="${key}">
              ${label}
            </button>
          `).join('')}
        </div>

        <div class="btn-group">
          <div class="search-box">
            <span class="search-box-icon">${icon('search')}</span>
            <input id="invoice-search" type="search" placeholder="Nummer, Kunde, Betrag..." value="${escapeHtml(state.invoiceSearch)}" />
          </div>
          ${years.length ? `
            <select id="invoice-year-filter" class="btn btn-secondary" style="padding: 0 8px;">
              <option value="all" ${state.invoiceYear === 'all' ? 'selected' : ''}>Alle Jahre</option>
              ${years.map((y) => `<option value="${y}" ${state.invoiceYear === y ? 'selected' : ''}>${y}</option>`).join('')}
            </select>
          ` : ''}
          <button class="btn btn-secondary" data-action="export-csv" title="Für Steuerberater als CSV exportieren">
            ${icon('download')} CSV
          </button>
        </div>
      </div>

      <table class="data-table">
        <thead>
          <tr>
            <th>Typ</th>
            <th>Nummer</th>
            <th>Kunde</th>
            <th>Datum</th>
            <th>Status</th>
            <th class="text-right">Brutto</th>
            <th class="text-right">Aktionen</th>
          </tr>
        </thead>
        <tbody id="invoices-tbody">
          ${renderInvoicesTableRows(list)}
        </tbody>
      </table>

      ${list.length ? `
        <div class="pos-footer" style="font-size: 12.5px; color: var(--ink-muted);">
          <span>${list.length} ${list.length === 1 ? 'Beleg' : 'Belege'} angezeigt</span>
          <strong class="tabular" style="color: var(--ink);">Summe: ${escapeHtml(U.formatCurrency(sumGross))}</strong>
        </div>
      ` : ''}
    </section>
  `;
}

/* ==================== BELEG-EDITOR ==================== */
function renderEditorTotalsHtml(invoice, summary) {
  return `
    <div class="editor-totals-inner">
      ${!invoice.smallBusiness ? `
        <div class="totals-line">
          <span>Summe Netto</span>
          <span>${escapeHtml(U.formatCurrency(summary.netTotal))}</span>
        </div>
        ${summary.taxBreakdown.map((t) => `
          <div class="totals-line">
            <span>USt ${escapeHtml(U.formatQuantity(t.rate))}%</span>
            <span>${escapeHtml(U.formatCurrency(t.vat))}</span>
          </div>
        `).join('')}
      ` : `
        <div class="totals-line">
          <span>Kleinunternehmer (§ 19 UStG)</span>
          <span>0,00 € USt</span>
        </div>
      `}
      <div class="totals-line totals-line--grand">
        <span>Gesamtbetrag</span>
        <span>${escapeHtml(U.formatCurrency(summary.grossTotal))}</span>
      </div>
    </div>
  `;
}

function renderComplianceStrip(invoice) {
  const isOffer = invoice.documentType === 'offer';
  const pdfMissing = U.exportMissingFields(invoice, state.settings, 'pdf');
  const eInvMissing = isOffer ? [] : U.exportMissingFields(invoice, state.settings, 'zugferd');

  if (!pdfMissing.length && (isOffer || !eInvMissing.length)) {
    return `
      <div class="compliance-strip compliance-strip--ok">
        <span><strong>Prüfung bestanden:</strong> ${isOffer ? 'Bereit für PDF-Export.' : 'Bereit für PDF, ZUGFeRD & XRechnung.'}</span>
        ${icon('check')}
      </div>
    `;
  }

  const issues = pdfMissing.length ? pdfMissing : eInvMissing;
  const scope = pdfMissing.length ? 'Für PDF fehlt' : 'Für E-Rechnung fehlt';
  return `
    <div class="compliance-strip compliance-strip--warn">
      <span><strong>${scope}:</strong> ${escapeHtml(issues.slice(0, 4).join(', '))}${issues.length > 4 ? ` (+${issues.length - 4})` : ''}</span>
    </div>
  `;
}

function renderEditorView() {
  const invoice = U.normalizeInvoice(state.currentInvoice, state.settings);
  const summary = U.calculateInvoice(invoice, state.settings);
  const meta = U.getDocumentMeta(invoice.documentType);
  const isOffer = invoice.documentType === 'offer';
  const statusOptions = isOffer
    ? [
      ['entwurf', 'Entwurf'],
      ['offen', 'Offen'],
      ['angenommen', 'Angenommen'],
      ['abgerechnet', 'Abgerechnet'],
      ['abgelehnt', 'Abgelehnt'],
    ]
    : [
      ['entwurf', 'Entwurf'],
      ['offen', 'Offen'],
      ['bezahlt', 'Bezahlt'],
      ['storniert', 'Storniert'],
    ];

  return `
    <div class="editor-grid">
      <div class="editor-form-col">
        <section class="panel">
          <div class="panel-header">
            <div>
              <h2>Belegdaten</h2>
            </div>
            <div class="btn-group">
              ${isOffer ? `<button class="btn btn-secondary btn-sm" data-action="convert-current-offer">${icon('arrowRight')} In Rechnung umwandeln</button>` : ''}
              ${invoice.documentType === 'invoice' && invoice.id ? `<button class="btn btn-ghost btn-sm" data-action="create-credit-note">Gutschrift erstellen</button>` : ''}
              <button class="btn btn-ghost btn-sm" data-action="duplicate-current">${icon('copy')} Duplizieren</button>
            </div>
          </div>
          <div class="panel-body">
            <div class="form-grid form-grid--3">
              <div class="field">
                <label>Belegtyp</label>
                <select data-model="invoice" data-field="documentType">
                  <option value="invoice" ${invoice.documentType === 'invoice' ? 'selected' : ''}>Rechnung</option>
                  <option value="offer" ${invoice.documentType === 'offer' ? 'selected' : ''}>Angebot</option>
                  <option value="credit_note" ${invoice.documentType === 'credit_note' ? 'selected' : ''}>Gutschrift</option>
                </select>
              </div>
              <div class="field">
                <label>${escapeHtml(meta.numberLabel)}</label>
                <input data-model="invoice" data-field="number" value="${escapeHtml(invoice.number)}" />
              </div>
              <div class="field">
                <label>Status</label>
                <select data-model="invoice" data-field="status">
                  ${statusOptions.map(([val, lbl]) => `<option value="${val}" ${invoice.status === val ? 'selected' : ''}>${lbl}</option>`).join('')}
                </select>
              </div>
              <div class="field">
                <label>${escapeHtml(meta.dateLabel)}</label>
                <input type="date" data-model="invoice" data-field="issueDate" value="${escapeHtml(invoice.issueDate)}" />
              </div>
              ${!isOffer ? `
                <div class="field">
                  <label>Leistungsdatum</label>
                  <input type="date" data-model="invoice" data-field="serviceDate" value="${escapeHtml(invoice.serviceDate)}" />
                </div>
              ` : ''}
              <div class="field">
                <label>${escapeHtml(meta.dueLabel)}</label>
                <input type="date" data-model="invoice" data-field="dueDate" value="${escapeHtml(invoice.dueDate)}" />
              </div>
              <div class="field">
                <label>Bestellnummer / Referenz</label>
                <input data-model="invoice" data-field="orderReference" value="${escapeHtml(invoice.orderReference)}" placeholder="Optional" />
              </div>
              ${invoice.status === 'bezahlt' ? `
                <div class="field">
                  <label>Bezahlt am</label>
                  <input type="date" data-model="invoice" data-field="paidAt" value="${escapeHtml(invoice.paidAt || U.todayIso())}" />
                </div>
              ` : ''}
            </div>

            ${!isOffer ? `
              <details class="collapsible-section" ${(invoice.buyerReference || invoice.supplierNumber || invoice.relatedDocumentNumber) ? 'open' : ''}>
                <summary>E-Rechnung & Referenzen (Leitweg-ID, Lieferantennr.)</summary>
                <div class="collapsible-body form-grid form-grid--3">
                  <div class="field">
                    <label>Leitweg-ID / Buyer Reference</label>
                    <input data-model="invoice" data-field="buyerReference" value="${escapeHtml(invoice.buyerReference)}" placeholder="z. B. 991-12345-67" />
                  </div>
                  <div class="field">
                    <label>Lieferantennummer</label>
                    <input data-model="invoice" data-field="supplierNumber" value="${escapeHtml(invoice.supplierNumber)}" placeholder="Optional" />
                  </div>
                  <div class="field">
                    <label>Bezugsbeleg</label>
                    <input data-model="invoice" data-field="relatedDocumentNumber" value="${escapeHtml(invoice.relatedDocumentNumber)}" placeholder="z. B. AN-0001" />
                  </div>
                </div>
              </details>
            ` : ''}
          </div>
        </section>

        <section class="panel">
          <div class="panel-header">
            <div>
              <h2>Empfänger</h2>
            </div>
            <div class="btn-group">
              <button class="btn btn-ghost btn-sm" data-action="save-customer-from-invoice">Als Kunde speichern</button>
              <button class="btn btn-ghost btn-sm" data-action="clear-customer">Leeren</button>
            </div>
          </div>
          <div class="panel-body">
            <div class="form-grid form-grid--3">
              <div class="field field--full">
                <label>Aus Kundenstamm übernehmen</label>
                <select id="customer-picker">
                  <option value="">— Gespeicherten Kunden wählen —</option>
                  ${state.customers.map((c) => `
                    <option value="${c.id}" ${invoice.customerId === c.id ? 'selected' : ''}>
                      ${escapeHtml(c.customerNumber ? `${c.customerNumber} · ` : '')}${escapeHtml(c.name)}${c.city ? ` (${escapeHtml(c.city)})` : ''}
                    </option>
                  `).join('')}
                </select>
              </div>
              <div class="field field--span-2">
                <label>Firma / Name</label>
                <input data-model="invoice" data-field="customerName" value="${escapeHtml(invoice.customerName)}" placeholder="Muster GmbH" />
              </div>
              <div class="field">
                <label>Kundennummer</label>
                <input data-model="invoice" data-field="customerNumber" value="${escapeHtml(invoice.customerNumber)}" placeholder="Optional" />
              </div>
              <div class="field">
                <label>Anrede</label>
                <select data-model="invoice" data-field="customerSalutation">
                  <option value="" ${!invoice.customerSalutation ? 'selected' : ''}>Damen und Herren</option>
                  <option value="Herr" ${invoice.customerSalutation === 'Herr' ? 'selected' : ''}>Herr</option>
                  <option value="Frau" ${invoice.customerSalutation === 'Frau' ? 'selected' : ''}>Frau</option>
                  <option value="Team" ${invoice.customerSalutation === 'Team' ? 'selected' : ''}>Team</option>
                  <option value="Hallo" ${invoice.customerSalutation === 'Hallo' ? 'selected' : ''}>Hallo (Du)</option>
                </select>
              </div>
              <div class="field field--span-2">
                <label>Ansprechpartner</label>
                <input data-model="invoice" data-field="customerContact" value="${escapeHtml(invoice.customerContact)}" placeholder="Optional (z. B. Nachname für Anrede)" />
              </div>
              <div class="field field--span-2">
                <label>Straße & Hausnummer</label>
                <input data-model="invoice" data-field="customerStreet" value="${escapeHtml(invoice.customerStreet)}" />
              </div>
              <div class="field">
                <label>Adresszusatz</label>
                <input data-model="invoice" data-field="customerStreet2" value="${escapeHtml(invoice.customerStreet2)}" placeholder="Optional" />
              </div>
              <div class="field">
                <label>PLZ</label>
                <input data-model="invoice" data-field="customerPostalCode" value="${escapeHtml(invoice.customerPostalCode)}" />
              </div>
              <div class="field">
                <label>Ort</label>
                <input data-model="invoice" data-field="customerCity" value="${escapeHtml(invoice.customerCity)}" />
              </div>
              <div class="field">
                <label>Land (ISO)</label>
                <input data-model="invoice" data-field="customerCountry" value="${escapeHtml(invoice.customerCountry)}" />
              </div>
              <div class="field field--span-2">
                <label>E-Mail (auch für E-Rechnung & Versand)</label>
                <input type="email" data-model="invoice" data-field="customerEmail" value="${escapeHtml(invoice.customerEmail)}" />
              </div>
              <div class="field">
                <label>USt-IdNr. Kunde</label>
                <input data-model="invoice" data-field="customerVatId" value="${escapeHtml(invoice.customerVatId)}" placeholder="Optional" />
              </div>
            </div>

            <details class="collapsible-section" ${invoice.customerEndpointId ? 'open' : ''}>
              <summary>Abweichende E-Rechnungs-Adresse (Peppol / Leitweg)</summary>
              <div class="collapsible-body form-grid">
                <div class="field">
                  <label>Endpoint-ID</label>
                  <input data-model="invoice" data-field="customerEndpointId" value="${escapeHtml(invoice.customerEndpointId)}" placeholder="Leer = Kunden-E-Mail" />
                </div>
                <div class="field">
                  <label>Schema</label>
                  <select data-model="invoice" data-field="customerEndpointScheme">
                    <option value="EM" ${invoice.customerEndpointScheme === 'EM' ? 'selected' : ''}>EM (E-Mail)</option>
                    <option value="0204" ${invoice.customerEndpointScheme === '0204' ? 'selected' : ''}>0204 (Leitweg-ID)</option>
                    <option value="0088" ${invoice.customerEndpointScheme === '0088' ? 'selected' : ''}>0088 (GLN)</option>
                  </select>
                </div>
              </div>
            </details>
          </div>
        </section>

        <section class="panel">
          <div class="panel-header">
            <div>
              <h2>Positionen</h2>
            </div>
            <label style="display:flex; align-items:center; gap:6px; font-size:12.5px; color:var(--ink-secondary); cursor:pointer;">
              <input type="checkbox" data-model="invoice" data-field="smallBusiness" ${invoice.smallBusiness ? 'checked' : ''} style="accent-color:var(--accent);" />
              § 19 UStG (ohne MwSt)
            </label>
          </div>

          <div class="pos-list">
            ${invoice.positions.map((pos, idx) => `
              <div class="pos-item">
                <div class="pos-item-top">
                  <span class="pos-num">${idx + 1}.</span>
                  <div class="field">
                    <input data-model="position" data-index="${idx}" data-field="description" value="${escapeHtml(pos.description)}" placeholder="Leistung oder Artikelbezeichnung..." />
                  </div>
                  <div class="btn-group">
                    <button class="btn btn-ghost btn-icon-only" data-action="move-position-up" data-index="${idx}" title="Nach oben" ${idx === 0 ? 'disabled' : ''}>${icon('arrowUp')}</button>
                    <button class="btn btn-ghost btn-icon-only" data-action="move-position-down" data-index="${idx}" title="Nach unten" ${idx === invoice.positions.length - 1 ? 'disabled' : ''}>${icon('arrowDown')}</button>
                    <button class="btn btn-ghost btn-icon-only" data-action="remove-position" data-index="${idx}" title="Position entfernen">${icon('trash')}</button>
                  </div>
                </div>

                <div class="field">
                  <textarea class="pos-details-input" data-model="position" data-index="${idx}" data-field="details" placeholder="Optionale Detailbeschreibung...">${escapeHtml(pos.details || '')}</textarea>
                </div>

                <div class="pos-item-metrics">
                  <div class="field">
                    <label>Menge</label>
                    <input type="number" step="0.01" min="0" data-model="position" data-index="${idx}" data-field="quantity" value="${escapeHtml(pos.quantity)}" />
                  </div>
                  <div class="field">
                    <label>Einheit</label>
                    <select data-model="position" data-index="${idx}" data-field="unitCode">
                      ${U.UNIT_OPTIONS.map((u) => `<option value="${u.code}" ${pos.unitCode === u.code ? 'selected' : ''}>${escapeHtml(u.label)}</option>`).join('')}
                    </select>
                  </div>
                  <div class="field">
                    <label>Einzelpreis (€)</label>
                    <input type="number" step="0.01" data-model="position" data-index="${idx}" data-field="price" value="${escapeHtml(pos.price)}" />
                  </div>
                  <div class="field">
                    <label>Rabatt %</label>
                    <input type="number" step="0.5" min="0" max="100" data-model="position" data-index="${idx}" data-field="discount" value="${escapeHtml(pos.discount || 0)}" />
                  </div>
                  <div class="field">
                    <label>USt %</label>
                    <select data-model="position" data-index="${idx}" data-field="vatRate" ${invoice.smallBusiness ? 'disabled' : ''}>
                      ${[19, 7, 0].map((r) => `<option value="${r}" ${Number(pos.vatRate) === r ? 'selected' : ''}>${r}%</option>`).join('')}
                    </select>
                  </div>
                  <div class="field">
                    <label style="text-align:right;">Gesamt netto</label>
                    <div class="pos-line-total" data-line-total="${idx}">${escapeHtml(U.formatCurrency(summary.positions[idx]?.net || 0))}</div>
                  </div>
                </div>
              </div>
            `).join('')}
          </div>

          <div class="pos-footer">
            <button class="btn btn-secondary btn-sm" data-action="add-position">${icon('plus')} Position hinzufügen</button>
            ${state.products.length ? `
              <div class="catalog-picker-row">
                <select id="catalog-picker">
                  <option value="">Aus Leistungskatalog einfügen...</option>
                  ${state.products.map((p) => `<option value="${p.id}">${escapeHtml(p.name)} (${escapeHtml(U.formatCurrency(p.price))})</option>`).join('')}
                </select>
                <button class="btn btn-secondary btn-sm" data-action="insert-product">Einfügen</button>
              </div>
            ` : ''}
          </div>

          <div class="editor-totals" id="editor-totals">
            ${renderEditorTotalsHtml(invoice, summary)}
          </div>
        </section>

        <section class="panel">
          <div class="panel-header">
            <div><h2>Texte & Zahlungsbedingungen</h2></div>
          </div>
          <div class="panel-body">
            <div class="form-grid">
              ${!isOffer ? `
                <div class="field field--full">
                  <label>Zahlungstext</label>
                  <textarea data-model="invoice" data-field="paymentText">${escapeHtml(invoice.paymentText)}</textarea>
                </div>
              ` : ''}
              <div class="field field--full">
                <label>Einleitungstext (leer = Standard aus Einstellungen)</label>
                <textarea data-model="invoice" data-field="introText" placeholder="Standard-Einleitungstext wird verwendet...">${escapeHtml(invoice.introText || '')}</textarea>
              </div>
              <div class="field field--full">
                <label>Zusätzliche Hinweise / Notizen (erscheinen auf dem Beleg)</label>
                <textarea data-model="invoice" data-field="notes" placeholder="Optional">${escapeHtml(invoice.notes)}</textarea>
              </div>
            </div>
          </div>
        </section>
      </div>

      <aside class="editor-preview-col">
        <div id="compliance-strip-wrap">${renderComplianceStrip(invoice)}</div>
        <div class="preview-frame">
          <div class="preview-bar">
            <span>DIN 5008 Vorschau (A4)</span>
            <select id="preview-zoom-select" class="btn btn-ghost btn-sm" style="height:24px; padding:0 6px;">
              <option value="fit" ${state.previewZoom === 'fit' ? 'selected' : ''}>Einpassen</option>
              <option value="0.65" ${state.previewZoom === '0.65' ? 'selected' : ''}>65%</option>
              <option value="0.8" ${state.previewZoom === '0.8' ? 'selected' : ''}>80%</option>
              <option value="1" ${state.previewZoom === '1' ? 'selected' : ''}>100%</option>
            </select>
          </div>
          <div class="preview-viewport" id="preview-viewport">
            <div class="preview-scaler" id="invoice-preview">
              ${U.buildInvoiceMarkup(invoice, state.settings)}
            </div>
          </div>
        </div>
      </aside>
    </div>
  `;
}

function applyPreviewScale() {
  const viewport = document.getElementById('preview-viewport');
  const scaler = document.getElementById('invoice-preview');
  if (!viewport || !scaler) return;

  const sheetWidthPx = 794; // 210mm at 96dpi
  const sheetHeightPx = 1123; // 297mm at 96dpi
  let scale = 1;
  if (state.previewZoom === 'fit') {
    const avail = Math.max(300, viewport.clientWidth - 32);
    scale = Math.min(1, avail / sheetWidthPx);
  } else {
    scale = Number(state.previewZoom) || 0.7;
  }

  scaler.style.width = `${sheetWidthPx}px`;
  scaler.style.transform = `scale(${scale.toFixed(4)})`;
  scaler.style.marginBottom = `-${Math.round(sheetHeightPx * (1 - scale))}px`;
}

function updateEditorLiveSurface() {
  if (state.view !== 'editor' || !state.currentInvoice) return;
  const invoice = U.normalizeInvoice(state.currentInvoice, state.settings);
  state.currentInvoice = invoice;
  const summary = U.calculateInvoice(invoice, state.settings);

  summary.positions.forEach((pos, idx) => {
    const cell = document.querySelector(`[data-line-total="${idx}"]`);
    if (cell) cell.textContent = U.formatCurrency(pos.net);
  });

  const totalsEl = document.getElementById('editor-totals');
  if (totalsEl) totalsEl.innerHTML = renderEditorTotalsHtml(invoice, summary);

  const previewEl = document.getElementById('invoice-preview');
  if (previewEl) previewEl.innerHTML = U.buildInvoiceMarkup(invoice, state.settings);

  const compEl = document.getElementById('compliance-strip-wrap');
  if (compEl) compEl.innerHTML = renderComplianceStrip(invoice);

  applyPreviewScale();
}

/* ==================== KUNDEN ==================== */
function getFilteredCustomers() {
  const q = state.customerSearch.trim().toLowerCase();
  if (!q) return state.customers;
  return state.customers.filter((c) => [
    c.customerNumber, c.name, c.contactPerson, c.city, c.email, c.endpointId,
  ].join(' ').toLowerCase().includes(q));
}

function getCustomerStats(customer) {
  const docs = state.invoices.filter((inv) => (
    (customer.id && inv.customerId === customer.id)
    || (customer.name && inv.customerName === customer.name)
  ));
  const revenue = docs
    .filter((i) => i.documentType !== 'offer' && i.status !== 'storniert')
    .reduce((sum, i) => {
      const t = U.calculateInvoice(i, state.settings).grossTotal;
      return sum + (i.documentType === 'credit_note' ? -t : t);
    }, 0);
  return { docs, revenue };
}

function renderCustomerListHtml(list) {
  if (!list.length) {
    return `<div class="empty-state"><strong>Keine Kunden gefunden</strong><p>Legen Sie Ihren ersten Kunden an.</p></div>`;
  }
  return list.map((c) => {
    const stats = getCustomerStats(c);
    const active = state.currentCustomer?.id && state.currentCustomer.id === c.id;
    return `
      <button class="list-row ${active ? 'is-selected' : ''}" data-action="edit-customer" data-id="${c.id}">
        <div class="list-row-main">
          <strong>${escapeHtml(c.name || 'Ohne Name')}</strong>
          <span>${escapeHtml([c.customerNumber, c.city, c.email].filter(Boolean).join(' · ') || 'Keine weiteren Angaben')}</span>
        </div>
        <div class="list-row-meta">
          <strong>${escapeHtml(U.formatCurrency(stats.revenue))}</strong>
          <span>${stats.docs.length} ${stats.docs.length === 1 ? 'Beleg' : 'Belege'}</span>
        </div>
      </button>
    `;
  }).join('');
}

function renderCustomersView() {
  const customer = U.normalizeCustomer(state.currentCustomer, state.settings);
  const list = getFilteredCustomers();
  const stats = customer.id ? getCustomerStats(customer) : { docs: [], revenue: 0 };

  return `
    <div class="split-grid">
      <section class="panel">
        <div class="toolbar">
          <div class="search-box" style="flex:1;">
            <span class="search-box-icon">${icon('search')}</span>
            <input id="customer-search" type="search" style="width:100%;" placeholder="Kunde suchen..." value="${escapeHtml(state.customerSearch)}" />
          </div>
          <button class="btn btn-primary btn-sm" data-action="new-customer">${icon('plus')} Neu</button>
        </div>
        <div class="list-scroll" id="customer-list-body">
          ${renderCustomerListHtml(list)}
        </div>
      </section>

      <div style="display:flex; flex-direction:column; gap:14px;">
        <section class="panel">
          <div class="panel-header">
            <div>
              <h2>${customer.id ? escapeHtml(customer.name || 'Kunde bearbeiten') : 'Neuer Kunde'}</h2>
              <p>${customer.customerNumber ? escapeHtml(customer.customerNumber) : 'Kundendaten erfassen'}</p>
            </div>
            <div class="btn-group">
              ${customer.id ? `
                <button class="btn btn-secondary btn-sm" data-action="use-customer-invoice" data-id="${customer.id}">+ Rechnung</button>
                <button class="btn btn-secondary btn-sm" data-action="use-customer-offer" data-id="${customer.id}">+ Angebot</button>
                <button class="btn btn-danger btn-icon-only" data-action="delete-customer" data-id="${customer.id}" title="Löschen">${icon('trash')}</button>
              ` : ''}
              <button class="btn btn-primary btn-sm" data-action="save-customer">${icon('save')} Speichern</button>
            </div>
          </div>
          <div class="panel-body">
            <div class="form-grid form-grid--3">
              <div class="field field--span-2">
                <label>Firma / Name *</label>
                <input data-model="customer" data-field="name" value="${escapeHtml(customer.name)}" placeholder="Muster GmbH oder Max Mustermann" />
              </div>
              <div class="field">
                <label>Kundennummer</label>
                <input data-model="customer" data-field="customerNumber" value="${escapeHtml(customer.customerNumber)}" />
              </div>
              <div class="field">
                <label>Anrede</label>
                <select data-model="customer" data-field="salutation">
                  <option value="" ${!customer.salutation ? 'selected' : ''}>Damen und Herren</option>
                  <option value="Herr" ${customer.salutation === 'Herr' ? 'selected' : ''}>Herr</option>
                  <option value="Frau" ${customer.salutation === 'Frau' ? 'selected' : ''}>Frau</option>
                  <option value="Team" ${customer.salutation === 'Team' ? 'selected' : ''}>Team</option>
                  <option value="Hallo" ${customer.salutation === 'Hallo' ? 'selected' : ''}>Hallo (Du)</option>
                </select>
              </div>
              <div class="field field--span-2">
                <label>Ansprechpartner</label>
                <input data-model="customer" data-field="contactPerson" value="${escapeHtml(customer.contactPerson)}" placeholder="Optional" />
              </div>
              <div class="field field--span-2">
                <label>Straße & Hausnummer</label>
                <input data-model="customer" data-field="street" value="${escapeHtml(customer.street)}" />
              </div>
              <div class="field">
                <label>Adresszusatz</label>
                <input data-model="customer" data-field="street2" value="${escapeHtml(customer.street2)}" />
              </div>
              <div class="field">
                <label>PLZ</label>
                <input data-model="customer" data-field="postalCode" value="${escapeHtml(customer.postalCode)}" />
              </div>
              <div class="field">
                <label>Ort</label>
                <input data-model="customer" data-field="city" value="${escapeHtml(customer.city)}" />
              </div>
              <div class="field">
                <label>Land (ISO)</label>
                <input data-model="customer" data-field="country" value="${escapeHtml(customer.country)}" />
              </div>
              <div class="field">
                <label>E-Mail</label>
                <input type="email" data-model="customer" data-field="email" value="${escapeHtml(customer.email)}" />
              </div>
              <div class="field">
                <label>Telefon</label>
                <input data-model="customer" data-field="phone" value="${escapeHtml(customer.phone)}" />
              </div>
              <div class="field">
                <label>USt-IdNr.</label>
                <input data-model="customer" data-field="vatId" value="${escapeHtml(customer.vatId)}" placeholder="Optional" />
              </div>
              <div class="field">
                <label>Zahlungsziel (Tage)</label>
                <input type="number" min="0" data-model="customer" data-field="defaultDueDays" value="${escapeHtml(customer.defaultDueDays)}" placeholder="${state.settings.defaultDueDays} (Standard)" />
              </div>
              <div class="field">
                <label>E-Rechnungs-Adresse</label>
                <input data-model="customer" data-field="endpointId" value="${escapeHtml(customer.endpointId)}" placeholder="Leitweg-ID / E-Mail" />
              </div>
              <div class="field">
                <label>Schema</label>
                <select data-model="customer" data-field="endpointScheme">
                  <option value="EM" ${customer.endpointScheme === 'EM' ? 'selected' : ''}>EM (E-Mail)</option>
                  <option value="0204" ${customer.endpointScheme === '0204' ? 'selected' : ''}>0204 (Leitweg-ID)</option>
                  <option value="0088" ${customer.endpointScheme === '0088' ? 'selected' : ''}>0088 (GLN)</option>
                </select>
              </div>
              <div class="field field--full">
                <label>Interne Notiz</label>
                <textarea data-model="customer" data-field="notes">${escapeHtml(customer.notes)}</textarea>
              </div>
            </div>
          </div>
        </section>

        ${customer.id ? `
          <section class="panel">
            <div class="panel-header">
              <div>
                <h3>Beleghistorie (${stats.docs.length})</h3>
                <p>Gesamtumsatz: ${escapeHtml(U.formatCurrency(stats.revenue))}</p>
              </div>
            </div>
            <div class="panel-body panel-body--flush">
              ${stats.docs.length ? `
                <table class="data-table">
                  <tbody>
                    ${stats.docs.slice(0, 10).map((inv) => `
                      <tr class="is-clickable" data-action="edit-invoice" data-id="${inv.id}">
                        <td>${typeTagHtml(inv.documentType)}</td>
                        <td class="cell-primary">${escapeHtml(inv.number)}</td>
                        <td class="text-muted">${escapeHtml(U.formatDateDisplay(inv.issueDate))}</td>
                        <td>${statusBadgeHtml(inv)}</td>
                        <td class="text-right cell-primary">${escapeHtml(U.formatCurrency(U.calculateInvoice(inv, state.settings).grossTotal))}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              ` : '<div class="empty-state"><p style="margin:0;">Noch keine Belege für diesen Kunden.</p></div>'}
            </div>
          </section>
        ` : ''}
      </div>
    </div>
  `;
}

/* ==================== LEISTUNGSKATALOG (PRODUCTS) ==================== */
function getFilteredProducts() {
  const q = state.productSearch.trim().toLowerCase();
  if (!q) return state.products;
  return state.products.filter((p) => [p.sku, p.name, p.description].join(' ').toLowerCase().includes(q));
}

function renderProductListHtml(list) {
  if (!list.length) {
    return `<div class="empty-state"><strong>Keine Leistungen angelegt</strong><p>Speichern Sie wiederkehrende Leistungen oder Artikel für schnelles Einfügen.</p></div>`;
  }
  return list.map((p) => {
    const active = state.currentProduct?.id && state.currentProduct.id === p.id;
    return `
      <button class="list-row ${active ? 'is-selected' : ''}" data-action="edit-product" data-id="${p.id}">
        <div class="list-row-main">
          <strong>${escapeHtml(p.name || 'Ohne Bezeichnung')}</strong>
          <span>${escapeHtml([p.sku, p.description].filter(Boolean).join(' · ') || U.getUnitLabel(p.unitCode))}</span>
        </div>
        <div class="list-row-meta">
          <strong>${escapeHtml(U.formatCurrency(p.price))}</strong>
          <span>je ${escapeHtml(U.getUnitLabel(p.unitCode))} · ${escapeHtml(String(p.vatRate))}% USt</span>
        </div>
      </button>
    `;
  }).join('');
}

function renderProductsView() {
  const product = U.normalizeProduct(state.currentProduct, state.settings);
  const list = getFilteredProducts();

  return `
    <div class="split-grid">
      <section class="panel">
        <div class="toolbar">
          <div class="search-box" style="flex:1;">
            <span class="search-box-icon">${icon('search')}</span>
            <input id="product-search" type="search" style="width:100%;" placeholder="Leistung suchen..." value="${escapeHtml(state.productSearch)}" />
          </div>
          <button class="btn btn-primary btn-sm" data-action="new-product">${icon('plus')} Neu</button>
        </div>
        <div class="list-scroll" id="product-list-body">
          ${renderProductListHtml(list)}
        </div>
      </section>

      <section class="panel">
        <div class="panel-header">
          <div>
            <h2>${product.id ? escapeHtml(product.name || 'Leistung bearbeiten') : 'Neue Leistung / Artikel'}</h2>
            <p>Kann mit einem Klick in Rechnungen und Angebote übernommen werden.</p>
          </div>
          <div class="btn-group">
            ${product.id ? `<button class="btn btn-danger btn-icon-only" data-action="delete-product" data-id="${product.id}" title="Löschen">${icon('trash')}</button>` : ''}
            <button class="btn btn-primary btn-sm" data-action="save-product">${icon('save')} Speichern</button>
          </div>
        </div>
        <div class="panel-body">
          <div class="form-grid form-grid--3">
            <div class="field field--span-2">
              <label>Bezeichnung *</label>
              <input data-model="product" data-field="name" value="${escapeHtml(product.name)}" placeholder="z. B. Beratung, Webentwicklung, Wartungspauschale" />
            </div>
            <div class="field">
              <label>Artikelnummer</label>
              <input data-model="product" data-field="sku" value="${escapeHtml(product.sku)}" placeholder="Optional" />
            </div>
            <div class="field">
              <label>Einzelpreis netto (€)</label>
              <input type="number" step="0.01" data-model="product" data-field="price" value="${escapeHtml(product.price)}" />
            </div>
            <div class="field">
              <label>Einheit</label>
              <select data-model="product" data-field="unitCode">
                ${U.UNIT_OPTIONS.map((u) => `<option value="${u.code}" ${product.unitCode === u.code ? 'selected' : ''}>${escapeHtml(u.label)} (${escapeHtml(u.name)})</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label>MwSt-Satz</label>
              <select data-model="product" data-field="vatRate">
                ${[19, 7, 0].map((r) => `<option value="${r}" ${Number(product.vatRate) === r ? 'selected' : ''}>${r}%</option>`).join('')}
              </select>
            </div>
            <div class="field field--full">
              <label>Standard-Detailbeschreibung</label>
              <textarea data-model="product" data-field="description" placeholder="Optionaler Beschreibungstext für die Rechnung...">${escapeHtml(product.description)}</textarea>
            </div>
          </div>
        </div>
      </section>
    </div>
  `;
}

/* ==================== EINSTELLUNGEN ==================== */
function renderSettingsView() {
  const s = state.settingsDraft;
  const tab = state.settingsTab;

  return `
    <div class="settings-tabs">
      <button class="settings-tab ${tab === 'company' ? 'is-active' : ''}" data-action="set-settings-tab" data-value="company">Unternehmen</button>
      <button class="settings-tab ${tab === 'tax' ? 'is-active' : ''}" data-action="set-settings-tab" data-value="tax">Steuer & Bank</button>
      <button class="settings-tab ${tab === 'templates' ? 'is-active' : ''}" data-action="set-settings-tab" data-value="templates">Nummern, Texte & Design</button>
      <button class="settings-tab ${tab === 'backup' ? 'is-active' : ''}" data-action="set-settings-tab" data-value="backup">Datensicherung</button>
    </div>

    ${tab === 'company' ? `
      <section class="panel">
        <div class="panel-header">
          <div>
            <h2>Unternehmensdaten</h2>
            <p>Erscheinen im Briefkopf, in der DIN 5008 Fußzeile und in E-Rechnungen.</p>
          </div>
        </div>
        <div class="panel-body">
          <div class="form-grid form-grid--3">
            <div class="field field--full">
              <label>Firmenlogo</label>
              <div class="logo-drop">
                <div class="logo-box">
                  ${s.logoDataUrl ? `<img src="${escapeHtml(s.logoDataUrl)}" alt="Logo" />` : '<span>Kein Logo</span>'}
                </div>
                <div class="btn-group">
                  <button class="btn btn-secondary btn-sm" data-action="pick-logo">Logo auswählen</button>
                  ${s.logoDataUrl ? `<button class="btn btn-ghost btn-sm" data-action="clear-logo">Entfernen</button>` : ''}
                </div>
              </div>
            </div>
            <div class="field field--span-2">
              <label>Firmenname / Unternehmensbezeichnung *</label>
              <input data-model="settingsDraft" data-field="companyName" value="${escapeHtml(s.companyName)}" />
            </div>
            <div class="field">
              <label>Inhaber / Absendername</label>
              <input data-model="settingsDraft" data-field="senderName" value="${escapeHtml(s.senderName)}" />
            </div>
            <div class="field field--span-2">
              <label>Straße & Hausnummer *</label>
              <input data-model="settingsDraft" data-field="companyStreet" value="${escapeHtml(s.companyStreet)}" />
            </div>
            <div class="field">
              <label>Adresszusatz</label>
              <input data-model="settingsDraft" data-field="companyStreet2" value="${escapeHtml(s.companyStreet2)}" />
            </div>
            <div class="field">
              <label>PLZ *</label>
              <input data-model="settingsDraft" data-field="companyPostalCode" value="${escapeHtml(s.companyPostalCode)}" />
            </div>
            <div class="field">
              <label>Ort *</label>
              <input data-model="settingsDraft" data-field="companyCity" value="${escapeHtml(s.companyCity)}" />
            </div>
            <div class="field">
              <label>Land (ISO)</label>
              <input data-model="settingsDraft" data-field="companyCountry" value="${escapeHtml(s.companyCountry)}" />
            </div>
            <div class="field">
              <label>E-Mail *</label>
              <input type="email" data-model="settingsDraft" data-field="email" value="${escapeHtml(s.email)}" />
            </div>
            <div class="field">
              <label>Telefon</label>
              <input data-model="settingsDraft" data-field="phone" value="${escapeHtml(s.phone)}" />
            </div>
            <div class="field">
              <label>Website</label>
              <input data-model="settingsDraft" data-field="website" value="${escapeHtml(s.website)}" placeholder="www.beispiel.de" />
            </div>
            <div class="field field--span-2">
              <label>Handelsregister (optional, z. B. Amtsgericht München, HRB 12345)</label>
              <input data-model="settingsDraft" data-field="commercialRegister" value="${escapeHtml(s.commercialRegister)}" />
            </div>
            <div class="field">
              <label>Geschäftsführer (optional)</label>
              <input data-model="settingsDraft" data-field="managingDirector" value="${escapeHtml(s.managingDirector)}" />
            </div>
          </div>
        </div>
      </section>
    ` : ''}

    ${tab === 'tax' ? `
      <section class="panel">
        <div class="panel-header">
          <div>
            <h2>Steuerangaben & Bankverbindung</h2>
            <p>Pflichtangaben nach § 14 UStG sowie für ZUGFeRD / XRechnung.</p>
          </div>
        </div>
        <div class="panel-body">
          <div class="form-grid form-grid--3">
            <div class="field field--full">
              <label class="checkbox-row">
                <input type="checkbox" data-model="settingsDraft" data-field="smallBusiness" ${s.smallBusiness ? 'checked' : ''} />
                <div>
                  <strong>Kleinunternehmerregelung (§ 19 UStG)</strong>
                  <span>Neue Belege werden automatisch mit 0% MwSt und dem gesetzlichen § 19 UStG Hinweis erstellt.</span>
                </div>
              </label>
            </div>
            <div class="field">
              <label>Steuernummer</label>
              <input data-model="settingsDraft" data-field="taxNumber" value="${escapeHtml(s.taxNumber)}" placeholder="z. B. 123/456/78901" />
            </div>
            <div class="field">
              <label>USt-IdNr.</label>
              <input data-model="settingsDraft" data-field="vatId" value="${escapeHtml(s.vatId)}" placeholder="z. B. DE123456789" />
            </div>
            <div class="field">
              <label>Standard-MwSt (%)</label>
              <select data-model="settingsDraft" data-field="standardVat" ${s.smallBusiness ? 'disabled' : ''}>
                ${[19, 7, 0].map((r) => `<option value="${r}" ${Number(s.standardVat) === r ? 'selected' : ''}>${r}%</option>`).join('')}
              </select>
            </div>

            <div class="field">
              <label>Bankname</label>
              <input data-model="settingsDraft" data-field="bankName" value="${escapeHtml(s.bankName)}" />
            </div>
            <div class="field">
              <label>Kontoinhaber (falls abweichend)</label>
              <input data-model="settingsDraft" data-field="accountHolder" value="${escapeHtml(s.accountHolder)}" />
            </div>
            <div class="field">
              <label>BIC</label>
              <input data-model="settingsDraft" data-field="bic" value="${escapeHtml(s.bic)}" />
            </div>
            <div class="field field--span-2">
              <label>IBAN *</label>
              <input data-model="settingsDraft" data-field="iban" value="${escapeHtml(s.iban)}" placeholder="DE00 0000 0000 0000 0000 00" />
            </div>
            <div class="field"></div>
            <div class="field field--span-2">
              <label>E-Rechnungs-Adresse (leer = Firmen-E-Mail)</label>
              <input data-model="settingsDraft" data-field="endpointId" value="${escapeHtml(s.endpointId)}" placeholder="E-Mail, Leitweg-ID oder Peppol-ID" />
            </div>
            <div class="field">
              <label>Schema</label>
              <select data-model="settingsDraft" data-field="endpointScheme">
                <option value="EM" ${s.endpointScheme === 'EM' ? 'selected' : ''}>EM (E-Mail)</option>
                <option value="0204" ${s.endpointScheme === '0204' ? 'selected' : ''}>0204 (Leitweg-ID)</option>
                <option value="0088" ${s.endpointScheme === '0088' ? 'selected' : ''}>0088 (GLN)</option>
              </select>
            </div>
          </div>
        </div>
      </section>
    ` : ''}

    ${tab === 'templates' ? `
      <section class="panel">
        <div class="panel-header">
          <div>
            <h2>Nummernkreise & Zahlungsziele</h2>
          </div>
        </div>
        <div class="panel-body">
          <div class="form-grid form-grid--4">
            <div class="field">
              <label>Rechnung Präfix</label>
              <input data-model="settingsDraft" data-field="invoicePrefix" value="${escapeHtml(s.invoicePrefix)}" />
            </div>
            <div class="field">
              <label>Nächste Nr.</label>
              <input type="number" min="1" data-model="settingsDraft" data-field="nextInvoiceNumber" value="${escapeHtml(s.nextInvoiceNumber)}" />
            </div>
            <div class="field">
              <label>Angebot Präfix</label>
              <input data-model="settingsDraft" data-field="offerPrefix" value="${escapeHtml(s.offerPrefix)}" />
            </div>
            <div class="field">
              <label>Nächste Nr.</label>
              <input type="number" min="1" data-model="settingsDraft" data-field="nextOfferNumber" value="${escapeHtml(s.nextOfferNumber)}" />
            </div>
            <div class="field">
              <label>Gutschrift Präfix</label>
              <input data-model="settingsDraft" data-field="creditNotePrefix" value="${escapeHtml(s.creditNotePrefix)}" />
            </div>
            <div class="field">
              <label>Nächste Nr.</label>
              <input type="number" min="1" data-model="settingsDraft" data-field="nextCreditNoteNumber" value="${escapeHtml(s.nextCreditNoteNumber)}" />
            </div>
            <div class="field">
              <label>Kunde Präfix</label>
              <input data-model="settingsDraft" data-field="customerPrefix" value="${escapeHtml(s.customerPrefix)}" />
            </div>
            <div class="field">
              <label>Nächste Nr.</label>
              <input type="number" min="1" data-model="settingsDraft" data-field="nextCustomerNumber" value="${escapeHtml(s.nextCustomerNumber)}" />
            </div>
            <div class="field field--span-2">
              <label>Standard-Zahlungsziel (Tage)</label>
              <input type="number" min="0" data-model="settingsDraft" data-field="defaultDueDays" value="${escapeHtml(s.defaultDueDays)}" />
            </div>
            <div class="field field--span-2">
              <label>Angebotsgültigkeit (Tage)</label>
              <input type="number" min="1" data-model="settingsDraft" data-field="defaultOfferValidDays" value="${escapeHtml(s.defaultOfferValidDays)}" />
            </div>
          </div>
        </div>
      </section>

      <section class="panel">
        <div class="panel-header">
          <div>
            <h2>PDF-Layout & Standardtexte</h2>
          </div>
        </div>
        <div class="panel-body">
          <div class="form-grid">
            <div class="field">
              <label>Dokument-Vorlage</label>
              <select data-model="settingsDraft" data-field="pdfTemplate">
                <option value="din5008" ${s.pdfTemplate === 'din5008' ? 'selected' : ''}>Klassisch DIN 5008</option>
                <option value="modern" ${s.pdfTemplate === 'modern' ? 'selected' : ''}>Modern Minimal (DIN 5008)</option>
              </select>
            </div>
            <div class="field">
              <label>Akzentfarbe auf PDF</label>
              <div class="color-swatches">
                ${U.PDF_ACCENT_PRESETS.map((p) => `
                  <button type="button" class="swatch ${s.pdfAccentColor === p.color ? 'is-active' : ''}" data-action="pick-accent" data-value="${p.color}">
                    <span class="swatch-dot" style="background:${p.color};"></span>
                    ${escapeHtml(p.label)}
                  </button>
                `).join('')}
              </div>
            </div>
            <div class="field field--full">
              <label>Standard-Einleitung (Rechnung)</label>
              <textarea data-model="settingsDraft" data-field="defaultInvoiceIntro">${escapeHtml(s.defaultInvoiceIntro)}</textarea>
            </div>
            <div class="field field--full">
              <label>Standard-Einleitung (Angebot)</label>
              <textarea data-model="settingsDraft" data-field="defaultOfferText">${escapeHtml(s.defaultOfferText)}</textarea>
            </div>
            <div class="field field--full">
              <label>Standard-Zahlungstext</label>
              <div class="btn-group" style="margin-bottom:4px;">
                <button type="button" class="btn btn-ghost btn-sm" data-action="payment-template" data-value="Bitte überweisen Sie den Rechnungsbetrag innerhalb von 14 Tagen ohne Abzug unter Angabe der Rechnungsnummer.">14 Tage</button>
                <button type="button" class="btn btn-ghost btn-sm" data-action="payment-template" data-value="Bitte überweisen Sie den Rechnungsbetrag innerhalb von 7 Tagen ohne Abzug unter Angabe der Rechnungsnummer.">7 Tage</button>
                <button type="button" class="btn btn-ghost btn-sm" data-action="payment-template" data-value="Bitte überweisen Sie den Rechnungsbetrag innerhalb von 30 Tagen ohne Abzug unter Angabe der Rechnungsnummer.">30 Tage</button>
                <button type="button" class="btn btn-ghost btn-sm" data-action="payment-template" data-value="Der Rechnungsbetrag ist sofort ohne Abzug fällig.">Sofort</button>
              </div>
              <textarea data-model="settingsDraft" data-field="defaultPaymentText">${escapeHtml(s.defaultPaymentText)}</textarea>
            </div>
            <div class="field field--full">
              <label>Standard-Schlussformel</label>
              <textarea data-model="settingsDraft" data-field="defaultClosingText">${escapeHtml(s.defaultClosingText)}</textarea>
            </div>
          </div>
        </div>
      </section>
    ` : ''}

    ${tab === 'backup' ? `
      <section class="panel">
        <div class="panel-header">
          <div>
            <h2>Datensicherung & Ordner</h2>
            <p>Alle Daten werden lokal auf diesem Computer gespeichert. Erstellen Sie regelmäßig eine Sicherung.</p>
          </div>
        </div>
        <div class="panel-body">
          <div class="btn-group">
            <button class="btn btn-primary" data-action="export-backup">${icon('download')} Sicherung exportieren (JSON)</button>
            <button class="btn btn-secondary" data-action="import-backup">${icon('upload')} Sicherung wiederherstellen</button>
            <button class="btn btn-ghost" data-action="open-export-dir">${icon('folder')} Export-Ordner öffnen</button>
            <button class="btn btn-ghost" data-action="open-data-dir">${icon('folder')} Daten-Ordner öffnen</button>
          </div>
        </div>
      </section>
    ` : ''}
  `;
}

/* ==================== TOPBAR & MAIN RENDER ==================== */
function renderTopbar() {
  if (state.view === 'home') {
    pageTitleEl.textContent = 'Übersicht';
    pageSubtitleEl.textContent = new Date().toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
    topbarActionsEl.innerHTML = `
      <button class="btn btn-secondary" data-action="new-offer">${icon('plus')} Neues Angebot</button>
      <button class="btn btn-primary" data-action="new-invoice">${icon('plus')} Neue Rechnung</button>
    `;
    return;
  }

  if (state.view === 'invoices') {
    pageTitleEl.textContent = 'Belege';
    pageSubtitleEl.textContent = `${state.invoices.length} gespeicherte Dokumente`;
    topbarActionsEl.innerHTML = `
      <button class="btn btn-secondary" data-action="new-offer">${icon('plus')} Angebot</button>
      <button class="btn btn-primary" data-action="new-invoice">${icon('plus')} Rechnung</button>
    `;
    return;
  }

  if (state.view === 'editor') {
    const inv = state.currentInvoice || U.createEmptyInvoice(state.settings);
    const meta = U.getDocumentMeta(inv.documentType);
    const isOffer = inv.documentType === 'offer';
    pageTitleEl.textContent = `${meta.label} ${inv.number || ''}`.trim();
    pageSubtitleEl.textContent = state.dirtyEditor ? 'Ungespeicherte Änderungen' : (inv.id ? 'Gespeichert' : 'Neuer Beleg');
    topbarActionsEl.innerHTML = `
      <button class="btn btn-secondary btn-sm" data-action="export-pdf" title="Als PDF speichern">${icon('download')} PDF</button>
      <button class="btn btn-secondary btn-sm" data-action="print-invoice" title="Drucken">${icon('printer')} Drucken</button>
      ${!isOffer ? `
        <button class="btn btn-secondary btn-sm" data-action="export-zugferd" title="ZUGFeRD Hybrid-PDF exportieren">ZUGFeRD</button>
        <button class="btn btn-secondary btn-sm" data-action="export-xrechnung" title="XRechnung XML exportieren">XRechnung</button>
      ` : ''}
      <button class="btn btn-ghost btn-sm" data-action="send-email" title="E-Mail-Entwurf öffnen">${icon('mail')}</button>
      <button class="btn btn-primary btn-sm" data-action="save-invoice">${icon('save')} Speichern</button>
    `;
    return;
  }

  if (state.view === 'customers') {
    pageTitleEl.textContent = 'Kunden';
    pageSubtitleEl.textContent = `${state.customers.length} gespeicherte Kunden`;
    topbarActionsEl.innerHTML = `
      <button class="btn btn-primary" data-action="new-customer">${icon('plus')} Neuer Kunde</button>
    `;
    return;
  }

  if (state.view === 'products') {
    pageTitleEl.textContent = 'Leistungen';
    pageSubtitleEl.textContent = `${state.products.length} Einträge im Katalog`;
    topbarActionsEl.innerHTML = `
      <button class="btn btn-primary" data-action="new-product">${icon('plus')} Neue Leistung</button>
    `;
    return;
  }

  pageTitleEl.textContent = 'Einstellungen';
  pageSubtitleEl.textContent = 'Firmendaten, Steuern, Vorlagen & Sicherung';
  topbarActionsEl.innerHTML = state.settingsTab !== 'backup'
    ? `<button class="btn btn-primary" data-action="save-settings">${icon('save')} Einstellungen speichern</button>`
    : '';
}

function render() {
  setActiveNav(state.view);
  renderTopbar();

  if (state.view === 'home') {
    appEl.innerHTML = renderHomeView();
  } else if (state.view === 'invoices') {
    appEl.innerHTML = renderInvoicesView();
  } else if (state.view === 'editor') {
    appEl.innerHTML = renderEditorView();
    window.requestAnimationFrame(applyPreviewScale);
  } else if (state.view === 'customers') {
    appEl.innerHTML = renderCustomersView();
  } else if (state.view === 'products') {
    appEl.innerHTML = renderProductsView();
  } else if (state.view === 'settings') {
    appEl.innerHTML = renderSettingsView();
  }
}

/* ==================== PERSISTENCE & ACTIONS ==================== */
async function persistCurrentInvoice() {
  if (!state.currentInvoice) throw new Error('Kein Beleg geöffnet.');
  const saved = await API.saveInvoice(state.currentInvoice);
  await refreshState({ keepInvoiceId: saved.id });
  state.currentInvoice = U.normalizeInvoice(saved, state.settings);
  state.dirtyEditor = false;
  return saved;
}

async function persistCurrentCustomer() {
  const c = U.normalizeCustomer(state.currentCustomer, state.settings);
  if (!c.name || !c.name.trim()) throw new Error('Bitte einen Kundennamen eintragen.');
  const saved = await API.saveCustomer(c);
  await refreshState({ keepCustomerId: saved.id });
  state.currentCustomer = U.normalizeCustomer(saved, state.settings);
  return saved;
}

async function persistCurrentProduct() {
  const p = U.normalizeProduct(state.currentProduct, state.settings);
  if (!p.name || !p.name.trim()) throw new Error('Bitte eine Bezeichnung eintragen.');
  const saved = await API.saveProduct(p);
  await refreshState({ keepProductId: saved.id });
  state.currentProduct = U.normalizeProduct(saved, state.settings);
  return saved;
}

async function runExport(kind, invoice) {
  let result = null;
  if (kind === 'pdf') result = await API.exportPdf(invoice);
  if (kind === 'xrechnung') result = await API.exportXRechnung(invoice);
  if (kind === 'zugferd') result = await API.exportZugferd(invoice);

  if (result?.filePath) {
    const fileName = result.filePath.split(/[\\/]/).pop();
    showToast(`Export gespeichert: ${fileName}`, {
      label: 'Im Ordner zeigen',
      onClick: () => API.showItemInFolder(result.filePath),
    });
  }
}

async function convertOfferToInvoice(offer) {
  const fresh = await API.newInvoice('invoice');
  const converted = {
    ...offer,
    id: '',
    documentType: 'invoice',
    number: fresh.number,
    issueDate: U.todayIso(),
    serviceDate: U.todayIso(),
    dueDate: U.addDaysIso(U.todayIso(), state.settings.defaultDueDays),
    status: 'offen',
    paidAt: '',
    relatedDocumentNumber: offer.number,
    paymentText: state.settings.defaultPaymentText || '',
    positions: offer.positions.map((p) => ({ ...p })),
  };

  if (offer.id) {
    await API.saveInvoice({ ...offer, status: 'abgerechnet' });
  }
  await refreshState();
  state.currentInvoice = U.normalizeInvoice(converted, state.settings);
  state.dirtyEditor = true;
  state.view = 'editor';
  render();
  showToast(`Rechnung ${converted.number} aus Angebot ${offer.number} erstellt.`);
}

async function createCreditNoteFromInvoice(invoice) {
  const fresh = await API.newInvoice('credit_note');
  const credit = {
    ...invoice,
    id: '',
    documentType: 'credit_note',
    number: fresh.number,
    issueDate: U.todayIso(),
    serviceDate: invoice.serviceDate || U.todayIso(),
    dueDate: U.addDaysIso(U.todayIso(), state.settings.defaultDueDays),
    status: 'offen',
    paidAt: '',
    relatedDocumentNumber: invoice.number,
    positions: invoice.positions.map((p) => ({ ...p })),
  };
  state.currentInvoice = U.normalizeInvoice(credit, state.settings);
  state.dirtyEditor = true;
  state.view = 'editor';
  render();
  showToast(`Gutschrift ${credit.number} zu ${invoice.number} vorbereitet.`);
}

async function duplicateInvoice(source) {
  const fresh = await API.newInvoice(source.documentType);
  const copy = {
    ...source,
    id: '',
    number: fresh.number,
    issueDate: U.todayIso(),
    serviceDate: U.todayIso(),
    dueDate: fresh.dueDate,
    status: 'entwurf',
    paidAt: '',
    positions: source.positions.map((p) => ({ ...p })),
  };
  state.currentInvoice = U.normalizeInvoice(copy, state.settings);
  state.dirtyEditor = true;
  state.view = 'editor';
  render();
  showToast(`Beleg dupliziert (${copy.number}).`);
}

async function withErrors(fn) {
  try {
    await fn();
  } catch (err) {
    showToast(cleanError(err));
  }
}

/* ==================== EVENT BINDING ==================== */
function handleBoundInput(target, isChangeEvent = false) {
  const model = target.dataset.model;
  const field = target.dataset.field;
  if (!model || !field) return;

  const value = target.type === 'checkbox' ? target.checked : target.value;

  if (model === 'settingsDraft') {
    state.settingsDraft[field] = value;
    if (field === 'smallBusiness') {
      if (value) state.settingsDraft.standardVat = 0;
      render();
    }
    return;
  }

  if (model === 'invoice' && state.currentInvoice) {
    state.dirtyEditor = true;

    if (field === 'documentType') {
      const prevType = U.normalizeDocumentType(state.currentInvoice.documentType);
      const nextType = U.normalizeDocumentType(value);
      const prevPrefix = U.documentPrefix(state.settings, prevType);
      const nextPrefix = U.documentPrefix(state.settings, nextType);
      state.currentInvoice.documentType = nextType;
      if (!state.currentInvoice.id && (!state.currentInvoice.number || state.currentInvoice.number.startsWith(prevPrefix) || state.currentInvoice.number.startsWith(nextPrefix))) {
        state.currentInvoice.number = U.suggestDocumentNumber(state.settings, nextType);
      }
      if (nextType === 'offer' && ['bezahlt', 'storniert'].includes(state.currentInvoice.status)) {
        state.currentInvoice.status = 'offen';
      }
      if (nextType !== 'offer' && ['angenommen', 'abgelehnt', 'abgerechnet'].includes(state.currentInvoice.status)) {
        state.currentInvoice.status = 'offen';
      }
      render();
      return;
    }

    if (field === 'smallBusiness') {
      state.currentInvoice.smallBusiness = Boolean(value);
      state.currentInvoice.positions.forEach((p) => {
        p.vatRate = value ? 0 : state.settings.standardVat;
      });
      render();
      return;
    }

    if (field === 'status' && isChangeEvent) {
      state.currentInvoice.status = value;
      if (value === 'bezahlt' && !state.currentInvoice.paidAt) {
        state.currentInvoice.paidAt = U.todayIso();
      }
      render();
      return;
    }

    state.currentInvoice[field] = value;
    if (field === 'number') {
      const meta = U.getDocumentMeta(state.currentInvoice.documentType);
      pageTitleEl.textContent = `${meta.label} ${value}`.trim();
    }
    pageSubtitleEl.textContent = 'Ungespeicherte Änderungen';
    updateEditorLiveSurface();
    return;
  }

  if (model === 'position' && state.currentInvoice) {
    const idx = Number(target.dataset.index);
    if (!Number.isFinite(idx) || !state.currentInvoice.positions[idx]) return;
    state.dirtyEditor = true;
    state.currentInvoice.positions[idx][field] = value;
    pageSubtitleEl.textContent = 'Ungespeicherte Änderungen';
    updateEditorLiveSurface();
    return;
  }

  if (model === 'customer' && state.currentCustomer) {
    state.currentCustomer[field] = value;
    return;
  }

  if (model === 'product' && state.currentProduct) {
    state.currentProduct[field] = value;
  }
}

document.addEventListener('input', (event) => {
  const t = event.target;
  if (t.id === 'invoice-search') {
    state.invoiceSearch = t.value;
    const tbody = document.getElementById('invoices-tbody');
    if (tbody) tbody.innerHTML = renderInvoicesTableRows(getFilteredInvoices());
    return;
  }
  if (t.id === 'customer-search') {
    state.customerSearch = t.value;
    const body = document.getElementById('customer-list-body');
    if (body) body.innerHTML = renderCustomerListHtml(getFilteredCustomers());
    return;
  }
  if (t.id === 'product-search') {
    state.productSearch = t.value;
    const body = document.getElementById('product-list-body');
    if (body) body.innerHTML = renderProductListHtml(getFilteredProducts());
    return;
  }
  handleBoundInput(t, false);
});

document.addEventListener('change', (event) => {
  const t = event.target;
  if (t.id === 'invoice-year-filter') {
    state.invoiceYear = t.value;
    render();
    return;
  }
  if (t.id === 'preview-zoom-select') {
    state.previewZoom = t.value;
    applyPreviewScale();
    return;
  }
  if (t.id === 'customer-picker' && state.currentInvoice) {
    const c = state.customers.find((entry) => entry.id === t.value);
    if (c) {
      copyCustomerToInvoice(c, state.currentInvoice);
      state.dirtyEditor = true;
      render();
      showToast(`Kunde „${c.name}“ übernommen.`);
    }
    return;
  }
  handleBoundInput(t, true);
});

document.addEventListener('click', (event) => {
  const navBtn = event.target.closest('[data-nav]');
  if (navBtn) {
    setView(navBtn.dataset.nav);
    return;
  }

  const actionEl = event.target.closest('[data-action]');
  if (!actionEl) return;

  const action = actionEl.dataset.action;
  const id = actionEl.dataset.id;
  const val = actionEl.dataset.value;

  withErrors(async () => {
    if (action === 'new-invoice') return createNewInvoice('invoice');
    if (action === 'new-offer') return createNewInvoice('offer');
    if (action === 'new-customer') return createNewCustomer();
    if (action === 'new-product') return createNewProduct();
    if (action === 'open-settings') return setView('settings');
    if (action === 'open-invoices') return setView('invoices');

    if (action === 'set-invoice-filter') {
      state.invoiceFilter = val || 'all';
      render();
      return;
    }

    if (action === 'set-settings-tab') {
      state.settingsTab = val || 'company';
      render();
      return;
    }

    if (action === 'pick-accent') {
      state.settingsDraft.pdfAccentColor = val;
      render();
      return;
    }

    if (action === 'pick-logo') {
      const res = await API.pickLogo();
      if (res?.dataUrl) {
        state.settingsDraft.logoDataUrl = res.dataUrl;
        render();
        showToast('Logo übernommen.');
      }
      return;
    }

    if (action === 'clear-logo') {
      state.settingsDraft.logoDataUrl = '';
      render();
      return;
    }

    if (action === 'payment-template') {
      state.settingsDraft.defaultPaymentText = val || '';
      render();
      return;
    }

    if (action === 'save-settings') {
      state.settings = await API.saveSettings(state.settingsDraft);
      state.settingsDraft = { ...state.settings };
      updateSidebarBrand();
      render();
      showToast('Einstellungen gespeichert.');
      return;
    }

    if (action === 'save-invoice') {
      const saved = await persistCurrentInvoice();
      render();
      showToast(`${U.getDocumentMeta(saved.documentType).label} ${saved.number} gespeichert.`);
      return;
    }

    if (action === 'export-pdf' || action === 'export-xrechnung' || action === 'export-zugferd') {
      const saved = await persistCurrentInvoice();
      render();
      const kind = action.replace('export-', '');
      await runExport(kind, saved);
      return;
    }

    if (action === 'print-invoice') {
      const saved = await persistCurrentInvoice();
      render();
      await API.printInvoice(saved);
      return;
    }

    if (action === 'send-email') {
      const saved = await persistCurrentInvoice();
      await API.openEmail(saved);
      return;
    }

    if (action === 'list-export-pdf') {
      const inv = state.invoices.find((i) => i.id === id);
      if (inv) await runExport('pdf', inv);
      return;
    }

    if (action === 'export-csv') {
      const list = getFilteredInvoices();
      if (!list.length) throw new Error('Keine Belege zum Exportieren vorhanden.');
      const res = await API.exportCsv(list);
      if (res?.filePath) {
        showToast('CSV-Export erstellt.', {
          label: 'Im Ordner zeigen',
          onClick: () => API.showItemInFolder(res.filePath),
        });
      }
      return;
    }

    if (action === 'add-position') {
      state.currentInvoice.positions.push(U.createLine({ ...state.settings, smallBusiness: state.currentInvoice.smallBusiness }));
      state.dirtyEditor = true;
      render();
      return;
    }

    if (action === 'insert-product') {
      const picker = document.getElementById('catalog-picker');
      const prod = state.products.find((p) => p.id === picker?.value);
      if (!prod) throw new Error('Bitte zuerst eine Leistung auswählen.');
      const line = U.createLine({ ...state.settings, smallBusiness: state.currentInvoice.smallBusiness });
      line.description = prod.name;
      line.details = prod.description || '';
      line.price = prod.price;
      line.unitCode = prod.unitCode || U.DEFAULT_UNIT_CODE;
      line.vatRate = state.currentInvoice.smallBusiness ? 0 : prod.vatRate;
      const isSingleBlank = state.currentInvoice.positions.length === 1
        && !state.currentInvoice.positions[0].description
        && Number(state.currentInvoice.positions[0].price) === 0;
      if (isSingleBlank) {
        state.currentInvoice.positions[0] = line;
      } else {
        state.currentInvoice.positions.push(line);
      }
      state.dirtyEditor = true;
      render();
      return;
    }

    if (action === 'remove-position') {
      const idx = Number(actionEl.dataset.index);
      if (!Number.isFinite(idx)) return;
      state.currentInvoice.positions.splice(idx, 1);
      if (!state.currentInvoice.positions.length) {
        state.currentInvoice.positions.push(U.createLine({ ...state.settings, smallBusiness: state.currentInvoice.smallBusiness }));
      }
      state.dirtyEditor = true;
      render();
      return;
    }

    if (action === 'move-position-up' || action === 'move-position-down') {
      const idx = Number(actionEl.dataset.index);
      const targetIdx = action === 'move-position-up' ? idx - 1 : idx + 1;
      const arr = state.currentInvoice.positions;
      if (targetIdx < 0 || targetIdx >= arr.length) return;
      [arr[idx], arr[targetIdx]] = [arr[targetIdx], arr[idx]];
      state.dirtyEditor = true;
      render();
      return;
    }

    if (action === 'clear-customer') {
      Object.assign(state.currentInvoice, {
        customerId: '', customerNumber: '', customerSalutation: '', customerContact: '',
        customerName: '', customerStreet: '', customerStreet2: '', customerPostalCode: '',
        customerCity: '', customerCountry: 'DE', customerEmail: '', customerVatId: '',
        customerEndpointId: '', customerEndpointScheme: 'EM',
      });
      state.dirtyEditor = true;
      render();
      return;
    }

    if (action === 'save-customer-from-invoice') {
      const inv = state.currentInvoice;
      if (!inv?.customerName?.trim()) throw new Error('Bitte zuerst einen Kundennamen eintragen.');
      const saved = await API.saveCustomer({
        id: inv.customerId || '',
        customerNumber: inv.customerNumber || '',
        salutation: inv.customerSalutation || '',
        name: inv.customerName,
        contactPerson: inv.customerContact || '',
        street: inv.customerStreet || '',
        street2: inv.customerStreet2 || '',
        postalCode: inv.customerPostalCode || '',
        city: inv.customerCity || '',
        country: inv.customerCountry || 'DE',
        email: inv.customerEmail || '',
        vatId: inv.customerVatId || '',
        endpointId: inv.customerEndpointId || '',
        endpointScheme: inv.customerEndpointScheme || 'EM',
      });
      inv.customerId = saved.id;
      inv.customerNumber = saved.customerNumber;
      await refreshState();
      render();
      showToast(`Kunde „${saved.name}“ gespeichert.`);
      return;
    }

    if (action === 'edit-invoice') {
      const inv = state.invoices.find((i) => i.id === id);
      if (!inv) return;
      state.currentInvoice = U.normalizeInvoice(inv, state.settings);
      state.dirtyEditor = false;
      setView('editor');
      return;
    }

    if (action === 'toggle-status') {
      const inv = state.invoices.find((i) => i.id === id);
      if (!inv) return;
      const nextStatus = inv.status === 'bezahlt' ? 'offen' : 'bezahlt';
      await API.saveInvoice({
        ...inv,
        status: nextStatus,
        paidAt: nextStatus === 'bezahlt' ? U.todayIso() : '',
      });
      await refreshState();
      render();
      showToast(nextStatus === 'bezahlt' ? `${inv.number} als bezahlt markiert.` : `${inv.number} wieder auf offen gesetzt.`);
      return;
    }

    if (action === 'convert-offer') {
      const offer = state.invoices.find((i) => i.id === id);
      if (offer) await convertOfferToInvoice(offer);
      return;
    }

    if (action === 'convert-current-offer') {
      if (state.currentInvoice) await convertOfferToInvoice(state.currentInvoice);
      return;
    }

    if (action === 'create-credit-note') {
      if (state.currentInvoice) await createCreditNoteFromInvoice(state.currentInvoice);
      return;
    }

    if (action === 'duplicate-invoice') {
      const inv = state.invoices.find((i) => i.id === id);
      if (inv) await duplicateInvoice(inv);
      return;
    }

    if (action === 'duplicate-current') {
      if (state.currentInvoice) await duplicateInvoice(state.currentInvoice);
      return;
    }

    if (action === 'delete-invoice') {
      const inv = state.invoices.find((i) => i.id === id);
      if (!inv) return;
      const ok = await confirmDialog({
        title: 'Beleg löschen',
        message: `Möchten Sie ${U.getDocumentMeta(inv.documentType).label} „${inv.number}“ wirklich dauerhaft löschen?`,
        confirmLabel: 'Löschen',
        danger: true,
      });
      if (!ok) return;
      await API.deleteInvoice(id);
      if (state.currentInvoice?.id === id) state.currentInvoice = null;
      await refreshState();
      render();
      showToast(`Beleg ${inv.number} gelöscht.`);
      return;
    }

    if (action === 'edit-customer') {
      const c = state.customers.find((entry) => entry.id === id);
      if (!c) return;
      state.currentCustomer = U.normalizeCustomer(c, state.settings);
      render();
      return;
    }

    if (action === 'save-customer') {
      const saved = await persistCurrentCustomer();
      render();
      showToast(`Kunde „${saved.name}“ gespeichert.`);
      return;
    }

    if (action === 'delete-customer') {
      const c = state.customers.find((entry) => entry.id === id);
      if (!c) return;
      const ok = await confirmDialog({
        title: 'Kunde löschen',
        message: `Möchten Sie den Kunden „${c.name}“ wirklich löschen? Bestehende Rechnungen bleiben erhalten.`,
        confirmLabel: 'Löschen',
        danger: true,
      });
      if (!ok) return;
      await API.deleteCustomer(id);
      state.currentCustomer = U.createEmptyCustomer(state.settings);
      await refreshState();
      render();
      showToast('Kunde gelöscht.');
      return;
    }

    if (action === 'use-customer-invoice' || action === 'use-customer-offer') {
      const c = state.customers.find((entry) => entry.id === id);
      if (!c) return;
      await createNewInvoice(action === 'use-customer-offer' ? 'offer' : 'invoice', c);
      return;
    }

    if (action === 'edit-product') {
      const p = state.products.find((entry) => entry.id === id);
      if (!p) return;
      state.currentProduct = U.normalizeProduct(p, state.settings);
      render();
      return;
    }

    if (action === 'save-product') {
      const saved = await persistCurrentProduct();
      render();
      showToast(`Leistung „${saved.name}“ gespeichert.`);
      return;
    }

    if (action === 'delete-product') {
      const p = state.products.find((entry) => entry.id === id);
      if (!p) return;
      const ok = await confirmDialog({
        title: 'Leistung löschen',
        message: `Möchten Sie „${p.name}“ aus dem Katalog entfernen?`,
        confirmLabel: 'Löschen',
        danger: true,
      });
      if (!ok) return;
      await API.deleteProduct(id);
      state.currentProduct = U.createEmptyProduct(state.settings);
      await refreshState();
      render();
      showToast('Leistung gelöscht.');
      return;
    }

    if (action === 'export-backup') {
      const res = await API.exportBackup();
      if (res?.filePath) {
        showToast('Datensicherung erstellt.', {
          label: 'Im Ordner zeigen',
          onClick: () => API.showItemInFolder(res.filePath),
        });
      }
      return;
    }

    if (action === 'import-backup') {
      const ok = await confirmDialog({
        title: 'Datensicherung wiederherstellen',
        message: 'Beim Wiederherstellen werden Ihre aktuellen lokalen Daten durch die Sicherungsdatei ersetzt. Fortfahren?',
        confirmLabel: 'Wiederherstellen',
        danger: true,
      });
      if (!ok) return;
      const res = await API.importBackup();
      if (res) {
        await refreshState();
        state.settingsDraft = { ...state.settings };
        state.currentInvoice = null;
        render();
        showToast(`Wiederhergestellt: ${res.invoicesCount} Belege, ${res.customersCount} Kunden.`);
      }
      return;
    }

    if (action === 'open-data-dir') return API.openDataDir();
    if (action === 'open-export-dir') return API.openExportDir();
  });
});

document.getElementById('sidebar-new-invoice').addEventListener('click', () => {
  withErrors(() => createNewInvoice('invoice'));
});

window.addEventListener('resize', () => {
  if (state.view === 'editor') applyPreviewScale();
});

window.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
    event.preventDefault();
    withErrors(async () => {
      if (state.view === 'editor' && state.currentInvoice) {
        const saved = await persistCurrentInvoice();
        render();
        showToast(`${U.getDocumentMeta(saved.documentType).label} ${saved.number} gespeichert.`);
      } else if (state.view === 'customers') {
        const saved = await persistCurrentCustomer();
        render();
        showToast(`Kunde „${saved.name}“ gespeichert.`);
      } else if (state.view === 'products') {
        const saved = await persistCurrentProduct();
        render();
        showToast(`Leistung „${saved.name}“ gespeichert.`);
      } else if (state.view === 'settings' && state.settingsTab !== 'backup') {
        state.settings = await API.saveSettings(state.settingsDraft);
        state.settingsDraft = { ...state.settings };
        updateSidebarBrand();
        render();
        showToast('Einstellungen gespeichert.');
      }
    });
  }
});

async function init() {
  hydrateStaticIcons();
  injectDocumentSheetStyles();
  await refreshState();
  render();
}

init();
