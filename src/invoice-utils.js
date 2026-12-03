const DEFAULT_CURRENCY = 'EUR';
const DEFAULT_UNIT_CODE = 'H87';

const UNIT_OPTIONS = [
  { code: 'H87', label: 'Stk.', name: 'Stück' },
  { code: 'HUR', label: 'Std.', name: 'Stunde' },
  { code: 'LS', label: 'Psch.', name: 'Pauschale' },
  { code: 'DAY', label: 'Tag', name: 'Tag' },
  { code: 'MON', label: 'Mon.', name: 'Monat' },
  { code: 'MTR', label: 'm', name: 'Meter' },
  { code: 'MTK', label: 'm²', name: 'Quadratmeter' },
  { code: 'KGM', label: 'kg', name: 'Kilogramm' },
  { code: 'KMT', label: 'km', name: 'Kilometer' },
];

const DOCUMENT_TYPES = {
  invoice: {
    key: 'invoice',
    label: 'Rechnung',
    plural: 'Rechnungen',
    numberLabel: 'Rechnungsnummer',
    dateLabel: 'Rechnungsdatum',
    dueLabel: 'Fällig am',
    defaultPrefix: 'RE-',
    ublTypeCode: '380',
  },
  offer: {
    key: 'offer',
    label: 'Angebot',
    plural: 'Angebote',
    numberLabel: 'Angebotsnummer',
    dateLabel: 'Angebotsdatum',
    dueLabel: 'Gültig bis',
    defaultPrefix: 'AN-',
    ublTypeCode: null,
  },
  credit_note: {
    key: 'credit_note',
    label: 'Gutschrift',
    plural: 'Gutschriften',
    numberLabel: 'Gutschriftnummer',
    dateLabel: 'Gutschriftdatum',
    dueLabel: 'Fällig am',
    defaultPrefix: 'GS-',
    ublTypeCode: '381',
  },
};

const PDF_ACCENT_PRESETS = [
  { id: 'slate', label: 'Anthrazit', color: '#1e293b' },
  { id: 'cobalt', label: 'Stahlblau', color: '#1d4ed8' },
  { id: 'forest', label: 'Tannengrün', color: '#166534' },
  { id: 'burgundy', label: 'Bordeaux', color: '#881337' },
  { id: 'bronze', label: 'Bronze', color: '#92400e' },
];

function todayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysIso(dateString, days) {
  const base = new Date(`${dateString || todayIso()}T12:00:00`);
  if (Number.isNaN(base.getTime())) return todayIso();
  base.setDate(base.getDate() + Number(days || 0));
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, '0');
  const d = String(base.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function padNumber(value, length = 4) {
  return String(Math.max(1, Math.floor(safeNumber(value) || 1))).padStart(length, '0');
}

function safeNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const cleaned = String(value ?? '').trim().replace(',', '.');
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

function roundCurrency(value) {
  return Math.round((safeNumber(value) + Number.EPSILON) * 100) / 100;
}

function amountString(value) {
  return roundCurrency(value).toFixed(2);
}

function formatQuantity(value) {
  const num = safeNumber(value);
  return new Intl.NumberFormat('de-DE', {
    minimumFractionDigits: Number.isInteger(num) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(num);
}

function formatCurrency(value) {
  return new Intl.NumberFormat('de-DE', {
    style: 'currency',
    currency: DEFAULT_CURRENCY,
  }).format(roundCurrency(value));
}

function formatDateDisplay(value) {
  if (!value) return '–';
  const [year, month, day] = String(value).split('-');
  if (!year || !month || !day) return String(value);
  return `${day}.${month}.${year}`;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function hasValue(value) {
  return String(value ?? '').trim() !== '';
}

function cryptoRandomId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function getUnitLabel(unitCode) {
  const found = UNIT_OPTIONS.find((u) => u.code === unitCode);
  return found ? found.label : 'Stk.';
}

function normalizeDocumentType(type) {
  if (type === 'offer' || type === 'credit_note') return type;
  return 'invoice';
}

function getDocumentMeta(type) {
  return DOCUMENT_TYPES[normalizeDocumentType(type)];
}

function defaultSettings() {
  return {
    companyName: '',
    senderName: '',
    companyStreet: '',
    companyStreet2: '',
    companyPostalCode: '',
    companyCity: '',
    companyCountry: 'DE',
    taxNumber: '',
    vatId: '',
    smallBusiness: false,
    commercialRegister: '',
    managingDirector: '',
    website: '',
    iban: '',
    bic: '',
    bankName: '',
    accountHolder: '',
    email: '',
    phone: '',
    endpointId: '',
    endpointScheme: 'EM',
    logoDataUrl: '',
    standardVat: 19,
    defaultPaymentText: 'Bitte überweisen Sie den Rechnungsbetrag innerhalb von 14 Tagen ohne Abzug unter Angabe der Rechnungsnummer.',
    defaultOfferText: 'Vielen Dank für Ihre Anfrage. Gerne unterbreiten wir Ihnen folgendes Angebot:',
    defaultInvoiceIntro: 'Für unsere erbrachten Leistungen erlauben wir uns, Ihnen folgenden Betrag in Rechnung zu stellen:',
    defaultCreditNoteIntro: 'Hiermit schreiben wir Ihnen folgende Positionen gut:',
    defaultClosingText: 'Vielen Dank für Ihr Vertrauen. Bei Rückfragen stehen wir Ihnen jederzeit gerne zur Verfügung.',
    defaultDueDays: 14,
    defaultOfferValidDays: 30,
    invoicePrefix: 'RE-',
    offerPrefix: 'AN-',
    creditNotePrefix: 'GS-',
    customerPrefix: 'KD-',
    nextInvoiceNumber: 1,
    nextOfferNumber: 1,
    nextCreditNoteNumber: 1,
    nextCustomerNumber: 1001,
    pdfTemplate: 'din5008',
    pdfAccentColor: '#1e293b',
  };
}

function normalizeSettings(input = {}) {
  const settings = { ...defaultSettings(), ...input };
  settings.smallBusiness = Boolean(settings.smallBusiness);
  settings.standardVat = settings.smallBusiness ? 0 : safeNumber(settings.standardVat);
  settings.defaultDueDays = Math.max(0, Math.floor(safeNumber(settings.defaultDueDays ?? 14)));
  settings.defaultOfferValidDays = Math.max(1, Math.floor(safeNumber(settings.defaultOfferValidDays ?? 30) || 30));
  settings.nextInvoiceNumber = Math.max(1, Math.floor(safeNumber(settings.nextInvoiceNumber) || 1));
  settings.nextOfferNumber = Math.max(1, Math.floor(safeNumber(settings.nextOfferNumber) || 1));
  settings.nextCreditNoteNumber = Math.max(1, Math.floor(safeNumber(settings.nextCreditNoteNumber) || 1));
  settings.nextCustomerNumber = Math.max(1, Math.floor(safeNumber(settings.nextCustomerNumber) || 1001));
  settings.pdfTemplate = settings.pdfTemplate === 'modern' ? 'modern' : 'din5008';
  if (!hasValue(settings.pdfAccentColor)) settings.pdfAccentColor = '#1e293b';
  return settings;
}

function documentPrefix(settingsInput, documentType = 'invoice') {
  const settings = normalizeSettings(settingsInput);
  const type = normalizeDocumentType(documentType);
  if (type === 'offer') return settings.offerPrefix || 'AN-';
  if (type === 'credit_note') return settings.creditNotePrefix || 'GS-';
  return settings.invoicePrefix || 'RE-';
}

function documentCounter(settingsInput, documentType = 'invoice') {
  const settings = normalizeSettings(settingsInput);
  const type = normalizeDocumentType(documentType);
  if (type === 'offer') return settings.nextOfferNumber;
  if (type === 'credit_note') return settings.nextCreditNoteNumber;
  return settings.nextInvoiceNumber;
}

function suggestDocumentNumber(settingsInput, documentType = 'invoice') {
  return `${documentPrefix(settingsInput, documentType)}${padNumber(documentCounter(settingsInput, documentType) || 1)}`;
}

function suggestCustomerNumber(settingsInput) {
  const settings = normalizeSettings(settingsInput);
  return `${settings.customerPrefix || 'KD-'}${padNumber(settings.nextCustomerNumber || 1001, 4)}`;
}

function createLine(settings) {
  const normalized = normalizeSettings(settings);
  return {
    id: cryptoRandomId(),
    description: '',
    details: '',
    quantity: 1,
    price: 0,
    discount: 0,
    vatRate: normalized.smallBusiness ? 0 : safeNumber(normalized.standardVat ?? 19),
    unitCode: DEFAULT_UNIT_CODE,
  };
}

function createEmptyInvoice(settings = defaultSettings(), documentType = 'invoice') {
  const normalizedSettings = normalizeSettings(settings);
  const currentDate = todayIso();
  const type = normalizeDocumentType(documentType);
  const dueDays = type === 'offer' ? normalizedSettings.defaultOfferValidDays : normalizedSettings.defaultDueDays;

  return {
    id: '',
    documentType: type,
    number: suggestDocumentNumber(normalizedSettings, type),
    issueDate: currentDate,
    serviceDate: currentDate,
    dueDate: addDaysIso(currentDate, dueDays),
    paidAt: '',
    relatedDocumentNumber: '',
    buyerReference: '',
    orderReference: '',
    supplierNumber: '',
    customerId: '',
    customerNumber: '',
    customerSalutation: '',
    customerContact: '',
    customerName: '',
    customerStreet: '',
    customerStreet2: '',
    customerPostalCode: '',
    customerCity: '',
    customerCountry: 'DE',
    customerEmail: '',
    customerVatId: '',
    customerEndpointId: '',
    customerEndpointScheme: 'EM',
    status: 'offen',
    smallBusiness: normalizedSettings.smallBusiness,
    introText: '',
    paymentText: type === 'offer' ? '' : (normalizedSettings.defaultPaymentText || ''),
    notes: '',
    positions: [createLine(normalizedSettings)],
  };
}

function createEmptyCustomer(settings = defaultSettings()) {
  return {
    id: '',
    customerNumber: suggestCustomerNumber(settings),
    salutation: '',
    name: '',
    contactPerson: '',
    street: '',
    street2: '',
    postalCode: '',
    city: '',
    country: 'DE',
    email: '',
    phone: '',
    vatId: '',
    defaultDueDays: '',
    endpointId: '',
    endpointScheme: 'EM',
    notes: '',
  };
}

function createEmptyProduct(settings = defaultSettings()) {
  const normalized = normalizeSettings(settings);
  return {
    id: '',
    sku: '',
    name: '',
    description: '',
    unitCode: DEFAULT_UNIT_CODE,
    price: 0,
    vatRate: normalized.smallBusiness ? 0 : safeNumber(normalized.standardVat ?? 19),
  };
}

function normalizeInvoice(input, settings = defaultSettings()) {
  const normalizedSettings = normalizeSettings(settings);
  const type = normalizeDocumentType(input?.documentType);
  const base = createEmptyInvoice(normalizedSettings, type);
  const invoice = {
    ...base,
    ...input,
    documentType: type,
  };

  if (input && typeof input.smallBusiness === 'boolean') {
    invoice.smallBusiness = input.smallBusiness;
  } else if (!input?.id) {
    invoice.smallBusiness = normalizedSettings.smallBusiness;
  } else {
    invoice.smallBusiness = Boolean(input.smallBusiness);
  }

  invoice.positions = Array.isArray(input?.positions) && input.positions.length
    ? input.positions.map((position) => ({
      ...createLine(normalizedSettings),
      ...position,
      quantity: safeNumber(position.quantity),
      price: safeNumber(position.price),
      discount: Math.min(100, Math.max(0, safeNumber(position.discount))),
      vatRate: invoice.smallBusiness ? 0 : safeNumber(position.vatRate ?? normalizedSettings.standardVat),
      unitCode: position.unitCode || DEFAULT_UNIT_CODE,
    }))
    : [createLine(normalizedSettings)];

  return invoice;
}

function normalizeCustomer(input = {}, settings = defaultSettings()) {
  return {
    ...createEmptyCustomer(settings),
    ...input,
  };
}

function normalizeProduct(input = {}, settings = defaultSettings()) {
  const normalized = normalizeSettings(settings);
  const product = {
    ...createEmptyProduct(normalized),
    ...input,
  };
  product.price = safeNumber(product.price);
  product.vatRate = safeNumber(product.vatRate ?? normalized.standardVat);
  product.unitCode = product.unitCode || DEFAULT_UNIT_CODE;
  return product;
}

function isInvoiceOverdue(invoice) {
  if (!invoice) return false;
  if (invoice.documentType !== 'invoice') return false;
  if (invoice.status !== 'offen') return false;
  if (!hasValue(invoice.dueDate)) return false;
  return String(invoice.dueDate) < todayIso();
}

function getEffectiveStatus(invoice) {
  if (isInvoiceOverdue(invoice)) return 'überfällig';
  return invoice?.status || 'offen';
}

function calculateInvoice(inputInvoice, settingsInput) {
  const invoice = normalizeInvoice(inputInvoice, settingsInput);
  const taxBreakdownMap = new Map();

  const positions = invoice.positions.map((position) => {
    const quantity = safeNumber(position.quantity);
    const price = safeNumber(position.price);
    const discount = Math.min(100, Math.max(0, safeNumber(position.discount)));
    const vatRate = invoice.smallBusiness ? 0 : safeNumber(position.vatRate);
    const grossLineBeforeDiscount = quantity * price;
    const net = roundCurrency(grossLineBeforeDiscount * (1 - discount / 100));
    const vat = invoice.smallBusiness ? 0 : roundCurrency(net * (vatRate / 100));
    const gross = roundCurrency(net + vat);

    const taxKey = amountString(vatRate);
    const currentTax = taxBreakdownMap.get(taxKey) || {
      rate: vatRate,
      net: 0,
      vat: 0,
    };

    currentTax.net = roundCurrency(currentTax.net + net);
    currentTax.vat = roundCurrency(currentTax.vat + vat);
    taxBreakdownMap.set(taxKey, currentTax);

    return {
      ...position,
      quantity,
      price,
      discount,
      vatRate,
      net,
      vat,
      gross,
    };
  });

  const netTotal = roundCurrency(positions.reduce((sum, p) => sum + p.net, 0));
  const vatTotal = invoice.smallBusiness ? 0 : roundCurrency(positions.reduce((sum, p) => sum + p.vat, 0));
  const grossTotal = roundCurrency(netTotal + vatTotal);
  const taxBreakdown = Array.from(taxBreakdownMap.values()).sort((a, b) => a.rate - b.rate);
  const hasDiscounts = positions.some((p) => p.discount > 0);

  return {
    positions,
    netTotal,
    vatTotal,
    grossTotal,
    taxBreakdown,
    hasDiscounts,
  };
}

function companyAddressLines(settings) {
  return [
    settings.companyStreet,
    settings.companyStreet2,
    [settings.companyPostalCode, settings.companyCity].filter(Boolean).join(' '),
    settings.companyCountry && settings.companyCountry !== 'DE' ? settings.companyCountry : '',
  ].filter(Boolean);
}

function invoiceAddressLines(invoice) {
  return [
    invoice.customerContact,
    invoice.customerStreet,
    invoice.customerStreet2,
    [invoice.customerPostalCode, invoice.customerCity].filter(Boolean).join(' '),
    invoice.customerCountry && invoice.customerCountry !== 'DE' ? invoice.customerCountry : '',
  ].filter(Boolean);
}

function taxCategoryCode(rate, smallBusiness = false) {
  if (smallBusiness) return 'E';
  return safeNumber(rate) > 0 ? 'S' : 'Z';
}

function isBeforeIso(left, right) {
  if (!left || !right) return false;
  return String(left) < String(right);
}

function generalInvoiceIssues(invoiceInput, settingsInput) {
  const invoice = normalizeInvoice(invoiceInput, settingsInput);
  const settings = normalizeSettings(settingsInput);
  const sellerName = settings.companyName || settings.senderName;
  const missing = [];

  if (!hasValue(sellerName)) missing.push('Firmenname');
  if (!hasValue(settings.companyStreet)) missing.push('Firmenstraße');
  if (!hasValue(settings.companyPostalCode)) missing.push('Firmen-PLZ');
  if (!hasValue(settings.companyCity)) missing.push('Firmenort');

  if (!hasValue(invoice.customerName)) missing.push('Kundenname');
  if (!hasValue(invoice.customerStreet)) missing.push('Kundenstraße');
  if (!hasValue(invoice.customerPostalCode)) missing.push('Kunden-PLZ');
  if (!hasValue(invoice.customerCity)) missing.push('Kundenort');

  if (!hasValue(invoice.number)) missing.push('Belegnummer');
  if (!hasValue(invoice.issueDate)) missing.push('Belegdatum');
  if (invoice.documentType !== 'offer' && !hasValue(invoice.serviceDate)) {
    missing.push('Leistungsdatum');
  }

  const describedPositions = invoice.positions.filter((p) => hasValue(p.description));
  if (!describedPositions.length) {
    missing.push('mindestens eine Position');
  } else {
    const invalidQuantity = describedPositions.some((p) => safeNumber(p.quantity) <= 0);
    if (invalidQuantity) missing.push('Menge größer 0');
  }

  if (invoice.documentType !== 'offer' && !hasValue(invoice.dueDate) && !hasValue(invoice.paymentText)) {
    missing.push('Zahlungsziel oder Zahlungstext');
  }

  if (isBeforeIso(invoice.dueDate, invoice.issueDate)) {
    missing.push('Fälligkeit nach dem Belegdatum');
  }

  return missing;
}

function exportMissingFields(invoiceInput, settingsInput, mode = 'zugferd') {
  const invoice = normalizeInvoice(invoiceInput, settingsInput);
  const settings = normalizeSettings(settingsInput);
  const missing = [...generalInvoiceIssues(invoice, settings)];

  if (mode !== 'pdf') {
    if (!hasValue(settings.taxNumber) && !hasValue(settings.vatId)) {
      missing.push('Steuernummer oder USt-IdNr.');
    }
    if (!hasValue(settings.endpointId) && !hasValue(settings.email)) {
      missing.push('E-Mail oder E-Rechnungs-Adresse (Firma)');
    }
    if (!hasValue(settings.iban)) missing.push('IBAN');
    if (!hasValue(invoice.customerEndpointId) && !hasValue(invoice.customerEmail)) {
      missing.push('Kunden-E-Mail oder E-Rechnungs-Adresse');
    }
  }

  if (mode === 'xrechnung') {
    if (!hasValue(invoice.buyerReference) && !hasValue(invoice.orderReference)) {
      missing.push('Leitweg-ID oder Bestellnummer');
    }
  }

  return Array.from(new Set(missing));
}

function buildPaymentTermsLabel(invoice) {
  if (hasValue(invoice.paymentText)) return invoice.paymentText;
  if (hasValue(invoice.dueDate)) {
    return `Bitte überweisen Sie den Betrag bis zum ${formatDateDisplay(invoice.dueDate)} ohne Abzug.`;
  }
  return '';
}

function buildSalutation(invoice) {
  const salutation = String(invoice.customerSalutation || '').trim();
  const contact = String(invoice.customerContact || '').trim();
  if (salutation === 'Herr' && contact) return `Sehr geehrter Herr ${contact},`;
  if (salutation === 'Frau' && contact) return `Sehr geehrte Frau ${contact},`;
  if (salutation === 'Team' && invoice.customerName) return `Sehr geehrtes Team von ${invoice.customerName},`;
  if (salutation === 'Hallo' && contact) return `Hallo ${contact},`;
  return 'Sehr geehrte Damen und Herren,';
}

function buildEInvoiceData(invoiceInput, settingsInput) {
  const settings = normalizeSettings(settingsInput);
  const invoice = normalizeInvoice(invoiceInput, settings);
  const summary = calculateInvoice(invoice, settings);
  const paymentTerms = buildPaymentTermsLabel(invoice);
  const buyerEndpoint = invoice.customerEndpointId || invoice.customerEmail;
  const sellerName = settings.companyName || settings.senderName;
  const meta = getDocumentMeta(invoice.documentType);

  const taxSchemes = [];
  if (settings.vatId) {
    taxSchemes.push({
      'cbc:CompanyID': settings.vatId,
      'cac:TaxScheme': { 'cbc:ID': 'VAT' },
    });
  }
  if (settings.taxNumber) {
    taxSchemes.push({
      'cbc:CompanyID': settings.taxNumber,
      'cac:TaxScheme': { 'cbc:ID': 'FC' },
    });
  }

  const sellerParty = {
    ...(hasValue(settings.endpointId) || hasValue(settings.email)
      ? {
        'cbc:EndpointID': settings.endpointId || settings.email,
        'cbc:EndpointID@schemeID': settings.endpointId ? (settings.endpointScheme || 'EM') : 'EM',
      }
      : {}),
    ...(hasValue(invoice.supplierNumber)
      ? {
        'cac:PartyIdentification': [{ 'cbc:ID': invoice.supplierNumber }],
      }
      : {}),
    'cac:PartyName': { 'cbc:Name': sellerName },
    'cac:PostalAddress': {
      ...(settings.companyStreet ? { 'cbc:StreetName': settings.companyStreet } : {}),
      ...(settings.companyStreet2 ? { 'cbc:AdditionalStreetName': settings.companyStreet2 } : {}),
      ...(settings.companyCity ? { 'cbc:CityName': settings.companyCity } : {}),
      ...(settings.companyPostalCode ? { 'cbc:PostalZone': settings.companyPostalCode } : {}),
      'cac:Country': { 'cbc:IdentificationCode': settings.companyCountry || 'DE' },
    },
    ...(taxSchemes.length ? { 'cac:PartyTaxScheme': taxSchemes } : {}),
    'cac:PartyLegalEntity': {
      'cbc:RegistrationName': sellerName,
      ...(settings.commercialRegister ? { 'cbc:CompanyLegalForm': settings.commercialRegister } : {}),
    },
    ...(settings.senderName || settings.email || settings.phone
      ? {
        'cac:Contact': {
          ...(settings.senderName ? { 'cbc:Name': settings.senderName } : {}),
          ...(settings.email ? { 'cbc:ElectronicMail': settings.email } : {}),
          ...(settings.phone ? { 'cbc:Telephone': settings.phone } : {}),
        },
      }
      : {}),
  };

  const buyerParty = {
    'cbc:EndpointID': buyerEndpoint,
    'cbc:EndpointID@schemeID': invoice.customerEndpointId ? (invoice.customerEndpointScheme || 'EM') : 'EM',
    'cac:PartyName': { 'cbc:Name': invoice.customerName },
    'cac:PostalAddress': {
      ...(invoice.customerStreet ? { 'cbc:StreetName': invoice.customerStreet } : {}),
      ...(invoice.customerStreet2 ? { 'cbc:AdditionalStreetName': invoice.customerStreet2 } : {}),
      ...(invoice.customerCity ? { 'cbc:CityName': invoice.customerCity } : {}),
      ...(invoice.customerPostalCode ? { 'cbc:PostalZone': invoice.customerPostalCode } : {}),
      'cac:Country': { 'cbc:IdentificationCode': invoice.customerCountry || 'DE' },
    },
    ...(invoice.customerVatId
      ? {
        'cac:PartyTaxScheme': [
          {
            'cbc:CompanyID': invoice.customerVatId,
            'cac:TaxScheme': { 'cbc:ID': 'VAT' },
          },
        ],
      }
      : {}),
    'cac:PartyLegalEntity': {
      'cbc:RegistrationName': invoice.customerName,
    },
    ...(invoice.customerEmail || invoice.customerContact
      ? {
        'cac:Contact': {
          ...(invoice.customerContact ? { 'cbc:Name': invoice.customerContact } : {}),
          ...(invoice.customerEmail ? { 'cbc:ElectronicMail': invoice.customerEmail } : {}),
        },
      }
      : {}),
  };

  const notesList = [];
  if (invoice.smallBusiness) {
    notesList.push('Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.');
  }
  if (hasValue(invoice.notes)) {
    notesList.push(invoice.notes);
  }

  return {
    'ubl:Invoice': {
      'cbc:ID': invoice.number,
      'cbc:IssueDate': invoice.issueDate,
      ...(invoice.dueDate ? { 'cbc:DueDate': invoice.dueDate } : {}),
      'cbc:InvoiceTypeCode': meta.ublTypeCode || '380',
      ...(notesList.length ? { 'cbc:Note': notesList } : {}),
      'cbc:DocumentCurrencyCode': DEFAULT_CURRENCY,
      ...(invoice.buyerReference ? { 'cbc:BuyerReference': invoice.buyerReference } : {}),
      ...(invoice.orderReference
        ? {
          'cac:OrderReference': {
            'cbc:ID': invoice.orderReference,
          },
        }
        : {}),
      ...(invoice.serviceDate
        ? {
          'cac:InvoicePeriod': {
            'cbc:StartDate': invoice.serviceDate,
            'cbc:EndDate': invoice.serviceDate,
          },
          'cac:Delivery': {
            'cbc:ActualDeliveryDate': invoice.serviceDate,
          },
        }
        : {}),
      'cac:AccountingSupplierParty': {
        'cac:Party': sellerParty,
      },
      'cac:AccountingCustomerParty': {
        'cac:Party': buyerParty,
      },
      ...(settings.iban
        ? {
          'cac:PaymentMeans': [
            {
              'cbc:PaymentMeansCode': '58',
              'cbc:PaymentID': invoice.number,
              'cac:PayeeFinancialAccount': {
                'cbc:ID': settings.iban.replace(/\s+/g, ''),
                ...(settings.accountHolder || settings.bankName
                  ? { 'cbc:Name': settings.accountHolder || settings.bankName }
                  : {}),
                ...(settings.bic
                  ? {
                    'cac:FinancialInstitutionBranch': {
                      'cbc:ID': settings.bic.replace(/\s+/g, ''),
                    },
                  }
                  : {}),
              },
            },
          ],
        }
        : {}),
      ...(paymentTerms
        ? {
          'cac:PaymentTerms': {
            'cbc:Note': paymentTerms,
          },
        }
        : {}),
      'cac:TaxTotal': [
        {
          'cbc:TaxAmount': amountString(summary.vatTotal),
          'cbc:TaxAmount@currencyID': DEFAULT_CURRENCY,
          'cac:TaxSubtotal': summary.taxBreakdown.map((tax) => {
            const catId = taxCategoryCode(tax.rate, invoice.smallBusiness);
            return {
              'cbc:TaxableAmount': amountString(tax.net),
              'cbc:TaxableAmount@currencyID': DEFAULT_CURRENCY,
              'cbc:TaxAmount': amountString(tax.vat),
              'cbc:TaxAmount@currencyID': DEFAULT_CURRENCY,
              'cac:TaxCategory': {
                'cbc:ID': catId,
                ...(catId === 'S' ? { 'cbc:Percent': amountString(tax.rate) } : {}),
                ...(catId === 'E'
                  ? { 'cbc:TaxExemptionReason': 'Kein Ausweis von Umsatzsteuer, da Kleinunternehmer gemäß § 19 UStG.' }
                  : {}),
                'cac:TaxScheme': { 'cbc:ID': 'VAT' },
              },
            };
          }),
        },
      ],
      'cac:LegalMonetaryTotal': {
        'cbc:LineExtensionAmount': amountString(summary.netTotal),
        'cbc:LineExtensionAmount@currencyID': DEFAULT_CURRENCY,
        'cbc:TaxExclusiveAmount': amountString(summary.netTotal),
        'cbc:TaxExclusiveAmount@currencyID': DEFAULT_CURRENCY,
        'cbc:TaxInclusiveAmount': amountString(summary.grossTotal),
        'cbc:TaxInclusiveAmount@currencyID': DEFAULT_CURRENCY,
        'cbc:PayableAmount': amountString(summary.grossTotal),
        'cbc:PayableAmount@currencyID': DEFAULT_CURRENCY,
      },
      'cac:InvoiceLine': summary.positions
        .filter((p) => hasValue(p.description))
        .map((position, index) => {
          const effectiveUnitPrice = position.discount > 0
            ? roundCurrency(position.price * (1 - position.discount / 100))
            : position.price;
          const catId = taxCategoryCode(position.vatRate, invoice.smallBusiness);
          return {
            'cbc:ID': String(index + 1),
            'cbc:InvoicedQuantity': amountString(position.quantity),
            'cbc:InvoicedQuantity@unitCode': position.unitCode || DEFAULT_UNIT_CODE,
            'cbc:LineExtensionAmount': amountString(position.net),
            'cbc:LineExtensionAmount@currencyID': DEFAULT_CURRENCY,
            'cac:Item': {
              'cbc:Name': position.description || `Position ${index + 1}`,
              ...(hasValue(position.details) ? { 'cbc:Description': position.details } : {}),
              'cac:ClassifiedTaxCategory': {
                'cbc:ID': catId,
                ...(catId === 'S' ? { 'cbc:Percent': amountString(position.vatRate) } : {}),
                'cac:TaxScheme': { 'cbc:ID': 'VAT' },
              },
            },
            'cac:Price': {
              'cbc:PriceAmount': amountString(effectiveUnitPrice),
              'cbc:PriceAmount@currencyID': DEFAULT_CURRENCY,
            },
          };
        }),
    },
  };
}

function buildInvoiceMarkup(invoiceInput, settingsInput) {
  const settings = normalizeSettings(settingsInput);
  const invoice = normalizeInvoice(invoiceInput, settings);
  const summary = calculateInvoice(invoice, settings);
  const meta = getDocumentMeta(invoice.documentType);
  const isOffer = invoice.documentType === 'offer';
  const isCreditNote = invoice.documentType === 'credit_note';
  const sellerName = settings.companyName || settings.senderName || 'Ihr Unternehmen';
  const accent = settings.pdfAccentColor || '#1e293b';
  const templateClass = settings.pdfTemplate === 'modern' ? 'doc-sheet--modern' : 'doc-sheet--din5008';

  const returnAddressLine = [
    sellerName,
    settings.companyStreet,
    [settings.companyPostalCode, settings.companyCity].filter(Boolean).join(' '),
  ].filter(Boolean).join(' · ');

  const recipientLines = [
    invoice.customerName,
    ...invoiceAddressLines(invoice),
  ].filter(Boolean);

  const metaRows = [
    [meta.numberLabel, invoice.number || '–'],
    [meta.dateLabel, formatDateDisplay(invoice.issueDate)],
    !isOffer && invoice.serviceDate ? ['Leistungsdatum', formatDateDisplay(invoice.serviceDate)] : null,
    invoice.dueDate ? [meta.dueLabel, formatDateDisplay(invoice.dueDate)] : null,
    invoice.customerNumber ? ['Kundennummer', invoice.customerNumber] : null,
    invoice.relatedDocumentNumber
      ? [isCreditNote ? 'Zu Rechnung' : 'Bezug', invoice.relatedDocumentNumber]
      : null,
    invoice.orderReference ? ['Bestellnummer', invoice.orderReference] : null,
    invoice.buyerReference ? ['Leitweg-ID', invoice.buyerReference] : null,
  ].filter(Boolean);

  const defaultIntro = isOffer
    ? settings.defaultOfferText
    : (isCreditNote ? settings.defaultCreditNoteIntro : settings.defaultInvoiceIntro);
  const introText = hasValue(invoice.introText) ? invoice.introText : defaultIntro;
  const salutation = buildSalutation(invoice);

  const showVatCol = !invoice.smallBusiness;
  const showDiscountCol = summary.hasDiscounts;

  const positionRows = summary.positions
    .map((position, index) => `
      <tr>
        <td class="col-pos">${index + 1}</td>
        <td class="col-desc">
          <div class="pos-title">${escapeHtml(position.description || `Position ${index + 1}`)}</div>
          ${hasValue(position.details) ? `<div class="pos-details">${escapeHtml(position.details).replaceAll('\n', '<br />')}</div>` : ''}
        </td>
        <td class="col-num">${escapeHtml(formatQuantity(position.quantity))}</td>
        <td class="col-unit">${escapeHtml(getUnitLabel(position.unitCode))}</td>
        <td class="col-num">${escapeHtml(formatCurrency(position.price))}</td>
        ${showDiscountCol ? `<td class="col-num">${position.discount > 0 ? `${escapeHtml(formatQuantity(position.discount))}%` : '–'}</td>` : ''}
        ${showVatCol ? `<td class="col-num">${escapeHtml(formatQuantity(position.vatRate))}%</td>` : ''}
        <td class="col-num col-total">${escapeHtml(formatCurrency(position.net))}</td>
      </tr>
    `)
    .join('');

  const taxRows = invoice.smallBusiness
    ? ''
    : summary.taxBreakdown
      .map((tax) => `
        <div class="doc-total-row">
          <span>zzgl. ${escapeHtml(formatQuantity(tax.rate))}% USt (auf ${escapeHtml(formatCurrency(tax.net))})</span>
          <strong>${escapeHtml(formatCurrency(tax.vat))}</strong>
        </div>
      `)
      .join('');

  const paymentNote = isOffer
    ? (invoice.dueDate
      ? `Dieses Angebot ist gültig bis zum ${formatDateDisplay(invoice.dueDate)}.`
      : 'Dieses Angebot ist freibleibend.')
    : buildPaymentTermsLabel(invoice);

  const footerCol1 = [
    sellerName,
    settings.companyStreet,
    settings.companyStreet2,
    [settings.companyPostalCode, settings.companyCity].filter(Boolean).join(' '),
  ].filter(Boolean);

  const footerCol2 = [
    settings.phone ? `Tel.: ${settings.phone}` : '',
    settings.email ? `E-Mail: ${settings.email}` : '',
    settings.website ? `Web: ${settings.website}` : '',
    settings.taxNumber ? `Steuernr.: ${settings.taxNumber}` : '',
    settings.vatId ? `USt-IdNr.: ${settings.vatId}` : '',
    settings.commercialRegister || '',
    settings.managingDirector ? `GF: ${settings.managingDirector}` : '',
  ].filter(Boolean);

  const footerCol3 = [
    settings.bankName || '',
    settings.accountHolder && settings.accountHolder !== sellerName ? `Inh.: ${settings.accountHolder}` : '',
    settings.iban ? `IBAN: ${settings.iban}` : '',
    settings.bic ? `BIC: ${settings.bic}` : '',
  ].filter(Boolean);

  return `
    <article class="doc-sheet ${templateClass}" style="--doc-accent: ${escapeHtml(accent)};">
      <div class="doc-fold-mark doc-fold-mark--top"></div>
      <div class="doc-fold-mark doc-fold-mark--punch"></div>
      <div class="doc-fold-mark doc-fold-mark--bottom"></div>

      <div class="doc-body">
        <header class="doc-header">
          <div class="doc-brand">
            ${settings.logoDataUrl
              ? `<img class="doc-logo" src="${escapeHtml(settings.logoDataUrl)}" alt="Logo" />`
              : `<div class="doc-company-wordmark">${escapeHtml(sellerName)}</div>`}
          </div>
          <div class="doc-sender-compact">
            <strong>${escapeHtml(sellerName)}</strong>
            ${companyAddressLines(settings).map((line) => `<div>${escapeHtml(line)}</div>`).join('')}
            ${settings.phone ? `<div>${escapeHtml(settings.phone)}</div>` : ''}
            ${settings.email ? `<div>${escapeHtml(settings.email)}</div>` : ''}
          </div>
        </header>

        <section class="doc-address-grid">
          <div class="doc-recipient">
            <div class="doc-return-line">${escapeHtml(returnAddressLine || 'Absenderadresse')}</div>
            <div class="doc-recipient-lines">
              ${recipientLines.length
                ? recipientLines.map((line, i) => `<div${i === 0 ? ' class="doc-recipient-name"' : ''}>${escapeHtml(line)}</div>`).join('')
                : '<div class="doc-placeholder">Empfängeradresse eintragen</div>'}
            </div>
          </div>

          <div class="doc-meta-box">
            <table class="doc-meta-table">
              <tbody>
                ${metaRows.map(([label, val]) => `
                  <tr>
                    <th>${escapeHtml(label)}</th>
                    <td>${escapeHtml(val)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </section>

        <section class="doc-subject-block">
          <h1 class="doc-title">${escapeHtml(meta.label)} ${escapeHtml(invoice.number || '')}</h1>
          <p class="doc-salutation">${escapeHtml(salutation)}</p>
          ${hasValue(introText) ? `<p class="doc-intro">${escapeHtml(introText).replaceAll('\n', '<br />')}</p>` : ''}
        </section>

        <section class="doc-table-wrap">
          <table class="doc-positions-table">
            <thead>
              <tr>
                <th class="col-pos">Pos.</th>
                <th class="col-desc">Beschreibung</th>
                <th class="col-num">Menge</th>
                <th class="col-unit">Einh.</th>
                <th class="col-num">Einzelpreis</th>
                ${showDiscountCol ? '<th class="col-num">Rabatt</th>' : ''}
                ${showVatCol ? '<th class="col-num">USt</th>' : ''}
                <th class="col-num col-total">Gesamt</th>
              </tr>
            </thead>
            <tbody>${positionRows}</tbody>
          </table>
        </section>

        <section class="doc-totals-wrap">
          <div class="doc-totals">
            ${!invoice.smallBusiness ? `
              <div class="doc-total-row">
                <span>Summe Netto</span>
                <strong>${escapeHtml(formatCurrency(summary.netTotal))}</strong>
              </div>
              ${taxRows}
            ` : ''}
            <div class="doc-total-row doc-total-row--grand">
              <span>${invoice.smallBusiness ? 'Gesamtbetrag' : 'Gesamtbetrag Brutto'}</span>
              <strong>${escapeHtml(formatCurrency(summary.grossTotal))}</strong>
            </div>
          </div>
        </section>

        ${invoice.smallBusiness ? `
          <p class="doc-legal-note">Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.</p>
        ` : ''}

        ${hasValue(paymentNote) ? `
          <section class="doc-payment-note">
            <p>${escapeHtml(paymentNote).replaceAll('\n', '<br />')}</p>
          </section>
        ` : ''}

        ${hasValue(invoice.notes) ? `
          <section class="doc-extra-notes">
            <p>${escapeHtml(invoice.notes).replaceAll('\n', '<br />')}</p>
          </section>
        ` : ''}

        <section class="doc-closing">
          ${hasValue(settings.defaultClosingText) ? `<p>${escapeHtml(settings.defaultClosingText)}</p>` : ''}
          <p class="doc-signoff">Mit freundlichen Grüßen<br /><strong>${escapeHtml(settings.senderName || sellerName)}</strong></p>
        </section>
      </div>

      <footer class="doc-footer">
        <div class="doc-footer-col">
          ${footerCol1.map((l) => `<div>${escapeHtml(l)}</div>`).join('')}
        </div>
        <div class="doc-footer-col">
          ${footerCol2.map((l) => `<div>${escapeHtml(l)}</div>`).join('')}
        </div>
        <div class="doc-footer-col">
          ${footerCol3.map((l) => `<div>${escapeHtml(l)}</div>`).join('')}
        </div>
      </footer>
    </article>
  `;
}

function getDocumentSheetCss() {
  return `
    .doc-sheet {
      --doc-accent: #1e293b;
      position: relative;
      width: 210mm;
      min-height: 297mm;
      margin: 0 auto;
      padding: 18mm 20mm 16mm 22mm;
      background: #ffffff;
      color: #18181b;
      font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, Arial, sans-serif;
      font-size: 9.5pt;
      line-height: 1.45;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      font-variant-numeric: tabular-nums;
      box-sizing: border-box;
    }
    .doc-sheet * {
      box-sizing: border-box;
    }
    .doc-fold-mark {
      position: absolute;
      left: 5mm;
      width: 4mm;
      height: 0.4pt;
      background: #cbd5e1;
    }
    .doc-fold-mark--top { top: 105mm; }
    .doc-fold-mark--punch { top: 148.5mm; width: 6mm; background: #94a3b8; }
    .doc-fold-mark--bottom { top: 210mm; }

    .doc-body {
      flex: 1 0 auto;
    }
    .doc-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16mm;
      padding-bottom: 6mm;
      margin-bottom: 6mm;
      border-bottom: 1.2pt solid var(--doc-accent);
    }
    .doc-sheet--modern .doc-header {
      border-bottom: none;
      padding-bottom: 4mm;
    }
    .doc-logo {
      max-width: 62mm;
      max-height: 22mm;
      object-fit: contain;
      object-position: left center;
      display: block;
    }
    .doc-company-wordmark {
      font-size: 16pt;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--doc-accent);
    }
    .doc-sender-compact {
      text-align: right;
      font-size: 8.2pt;
      line-height: 1.4;
      color: #52525b;
    }
    .doc-sender-compact strong {
      display: block;
      color: #18181b;
      font-size: 8.8pt;
      margin-bottom: 1pt;
    }
    .doc-address-grid {
      display: grid;
      grid-template-columns: 85mm 1fr;
      gap: 12mm;
      margin-bottom: 12mm;
      min-height: 38mm;
      align-items: start;
    }
    .doc-return-line {
      font-size: 7pt;
      color: #71717a;
      border-bottom: 0.5pt solid #d4d4d8;
      padding-bottom: 2pt;
      margin-bottom: 4pt;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .doc-recipient-lines {
      font-size: 9.8pt;
      line-height: 1.42;
      color: #18181b;
    }
    .doc-recipient-name {
      font-weight: 600;
    }
    .doc-placeholder {
      color: #a1a1aa;
      font-style: italic;
    }
    .doc-meta-box {
      justify-self: end;
      width: 100%;
      max-width: 68mm;
    }
    .doc-sheet--modern .doc-meta-box {
      background: #f8fafc;
      border: 0.6pt solid #e2e8f0;
      border-radius: 3pt;
      padding: 3.5mm 4mm;
    }
    .doc-meta-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 8.5pt;
    }
    .doc-meta-table th {
      text-align: left;
      font-weight: 500;
      color: #71717a;
      padding: 1.5pt 6pt 1.5pt 0;
      white-space: nowrap;
    }
    .doc-meta-table td {
      text-align: right;
      font-weight: 600;
      color: #18181b;
      padding: 1.5pt 0;
      white-space: nowrap;
    }
    .doc-subject-block {
      margin-bottom: 7mm;
    }
    .doc-title {
      margin: 0 0 4.5mm;
      font-size: 14.5pt;
      font-weight: 700;
      color: var(--doc-accent);
      letter-spacing: -0.015em;
    }
    .doc-salutation {
      margin: 0 0 2.5mm;
    }
    .doc-intro {
      margin: 0;
      color: #27272a;
    }
    .doc-table-wrap {
      margin-bottom: 6mm;
    }
    .doc-positions-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 8.8pt;
    }
    .doc-positions-table thead th {
      padding: 2.5mm 2mm;
      border-top: 1pt solid var(--doc-accent);
      border-bottom: 1pt solid var(--doc-accent);
      font-weight: 600;
      color: #18181b;
      text-align: right;
      white-space: nowrap;
    }
    .doc-sheet--modern .doc-positions-table thead th {
      background: var(--doc-accent);
      color: #ffffff;
      border: none;
    }
    .doc-positions-table th.col-pos,
    .doc-positions-table td.col-pos {
      text-align: left;
      width: 9mm;
    }
    .doc-positions-table th.col-desc,
    .doc-positions-table td.col-desc {
      text-align: left;
    }
    .doc-positions-table th.col-unit,
    .doc-positions-table td.col-unit {
      text-align: left;
      width: 12mm;
    }
    .doc-positions-table td {
      padding: 2.6mm 2mm;
      border-bottom: 0.5pt solid #e4e4e7;
      vertical-align: top;
      text-align: right;
    }
    .doc-positions-table td.col-total {
      font-weight: 600;
    }
    .pos-title {
      font-weight: 500;
      color: #18181b;
    }
    .pos-details {
      margin-top: 1.2pt;
      font-size: 8pt;
      color: #52525b;
      line-height: 1.38;
    }
    .doc-totals-wrap {
      display: flex;
      justify-content: flex-end;
      margin-bottom: 6mm;
    }
    .doc-totals {
      width: 78mm;
    }
    .doc-total-row {
      display: flex;
      justify-content: space-between;
      gap: 10pt;
      padding: 1.6mm 0;
      font-size: 9pt;
      color: #3f3f46;
    }
    .doc-total-row strong {
      font-weight: 600;
      color: #18181b;
    }
    .doc-total-row--grand {
      margin-top: 1.5mm;
      padding: 2.6mm 0;
      border-top: 1.2pt solid var(--doc-accent);
      border-bottom: 1.2pt solid var(--doc-accent);
      font-size: 10.5pt;
      color: #18181b;
    }
    .doc-total-row--grand span,
    .doc-total-row--grand strong {
      font-weight: 700;
      color: var(--doc-accent);
    }
    .doc-legal-note {
      margin: 0 0 4mm;
      font-size: 8.5pt;
      font-weight: 500;
      color: #27272a;
    }
    .doc-payment-note,
    .doc-extra-notes {
      margin-bottom: 4.5mm;
    }
    .doc-payment-note p,
    .doc-extra-notes p {
      margin: 0;
      font-size: 9pt;
      color: #27272a;
    }
    .doc-closing {
      margin-top: 5mm;
      margin-bottom: 8mm;
    }
    .doc-closing p {
      margin: 0 0 3mm;
    }
    .doc-signoff {
      margin-top: 4mm;
    }
    .doc-footer {
      flex-shrink: 0;
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 6mm;
      padding-top: 3.5mm;
      border-top: 0.6pt solid #d4d4d8;
      font-size: 7.2pt;
      line-height: 1.42;
      color: #52525b;
    }
  `;
}

function buildPrintableHtml(invoiceInput, settingsInput) {
  const invoice = normalizeInvoice(invoiceInput, settingsInput);
  const meta = getDocumentMeta(invoice.documentType);

  return `<!doctype html>
<html lang="de">
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(meta.label)} ${escapeHtml(invoice.number || '')}</title>
    <style>
      @page {
        size: A4;
        margin: 0;
      }
      html, body {
        margin: 0;
        padding: 0;
        background: #ffffff;
      }
      ${getDocumentSheetCss()}
    </style>
  </head>
  <body>
    ${buildInvoiceMarkup(invoiceInput, settingsInput)}
  </body>
</html>`;
}

function csvCell(value) {
  const str = String(value ?? '').replaceAll('"', '""');
  return `"${str}"`;
}

function germanNumberCsv(value) {
  return roundCurrency(value).toFixed(2).replace('.', ',');
}

function buildInvoicesCsv(invoices, settingsInput) {
  const settings = normalizeSettings(settingsInput);
  const header = [
    'Belegtyp',
    'Belegnummer',
    'Belegdatum',
    'Leistungsdatum',
    'Fälligkeitsdatum',
    'Bezahlt am',
    'Status',
    'Kundennummer',
    'Kunde',
    'Netto (EUR)',
    'MwSt (EUR)',
    'Brutto (EUR)',
    'Bestellnummer',
  ];

  const rows = invoices.map((raw) => {
    const inv = normalizeInvoice(raw, settings);
    const sum = calculateInvoice(inv, settings);
    const meta = getDocumentMeta(inv.documentType);
    return [
      meta.label,
      inv.number,
      formatDateDisplay(inv.issueDate),
      formatDateDisplay(inv.serviceDate),
      formatDateDisplay(inv.dueDate),
      inv.paidAt ? formatDateDisplay(inv.paidAt) : '',
      getEffectiveStatus(inv),
      inv.customerNumber || '',
      inv.customerName || '',
      germanNumberCsv(sum.netTotal),
      germanNumberCsv(sum.vatTotal),
      germanNumberCsv(sum.grossTotal),
      inv.orderReference || '',
    ].map(csvCell).join(';');
  });

  return `\uFEFF${header.map(csvCell).join(';')}\r\n${rows.join('\r\n')}\r\n`;
}

module.exports = {
  DEFAULT_CURRENCY,
  DEFAULT_UNIT_CODE,
  UNIT_OPTIONS,
  DOCUMENT_TYPES,
  PDF_ACCENT_PRESETS,
  todayIso,
  addDaysIso,
  padNumber,
  safeNumber,
  roundCurrency,
  amountString,
  formatQuantity,
  formatCurrency,
  formatDateDisplay,
  getUnitLabel,
  normalizeDocumentType,
  getDocumentMeta,
  defaultSettings,
  normalizeSettings,
  documentPrefix,
  documentCounter,
  suggestDocumentNumber,
  suggestCustomerNumber,
  createLine,
  createEmptyInvoice,
  createEmptyCustomer,
  createEmptyProduct,
  normalizeInvoice,
  normalizeCustomer,
  normalizeProduct,
  isInvoiceOverdue,
  getEffectiveStatus,
  calculateInvoice,
  exportMissingFields,
  buildEInvoiceData,
  buildInvoiceMarkup,
  getDocumentSheetCss,
  buildPrintableHtml,
  buildInvoicesCsv,
};
