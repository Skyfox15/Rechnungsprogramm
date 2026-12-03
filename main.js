const path = require('path');
const fs = require('fs/promises');
const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const { InvoiceService } = require('@e-invoice-eu/core');
const {
  buildEInvoiceData,
  buildInvoicesCsv,
  buildPrintableHtml,
  createEmptyCustomer,
  createEmptyInvoice,
  createEmptyProduct,
  documentPrefix,
  exportMissingFields,
  getDocumentMeta,
  normalizeCustomer,
  normalizeDocumentType,
  normalizeInvoice,
  normalizeProduct,
  normalizeSettings,
  padNumber,
  todayIso,
} = require('./src/invoice-utils');

const storeDir = path.join(app.getPath('userData'), 'data');
const settingsPath = path.join(storeDir, 'settings.json');
const invoicesPath = path.join(storeDir, 'invoices.json');
const customersPath = path.join(storeDir, 'customers.json');
const productsPath = path.join(storeDir, 'products.json');

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1120,
    minHeight: 720,
    backgroundColor: '#f6f7f9',
    title: 'Angebote & Rechnungen',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, 'src', 'index.html'));
}

async function ensureStore() {
  await fs.mkdir(storeDir, { recursive: true });

  const defaults = [
    [settingsPath, normalizeSettings()],
    [invoicesPath, []],
    [customersPath, []],
    [productsPath, []],
  ];

  for (const [filePath, fallback] of defaults) {
    try {
      await fs.access(filePath);
    } catch {
      await fs.writeFile(filePath, JSON.stringify(fallback, null, 2), 'utf8');
    }
  }
}

async function readJson(filePath, fallback) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

async function writeJson(filePath, value) {
  await fs.writeFile(filePath, JSON.stringify(value, null, 2), 'utf8');
}

async function readSettings() {
  return normalizeSettings(await readJson(settingsPath, normalizeSettings()));
}

async function writeSettings(settings) {
  const normalized = normalizeSettings(settings);
  await writeJson(settingsPath, normalized);
  return normalized;
}

async function readInvoices() {
  const settings = await readSettings();
  const invoices = await readJson(invoicesPath, []);
  return Array.isArray(invoices)
    ? invoices.map((invoice) => normalizeInvoice(invoice, settings))
    : [];
}

async function writeInvoices(invoices) {
  await writeJson(invoicesPath, invoices);
}

async function readCustomers() {
  const settings = await readSettings();
  const customers = await readJson(customersPath, []);
  return Array.isArray(customers)
    ? customers.map((customer) => normalizeCustomer(customer, settings))
    : [];
}

async function writeCustomers(customers) {
  await writeJson(customersPath, customers);
}

async function readProducts() {
  const settings = await readSettings();
  const products = await readJson(productsPath, []);
  return Array.isArray(products)
    ? products.map((product) => normalizeProduct(product, settings))
    : [];
}

async function writeProducts(products) {
  await writeJson(productsPath, products);
}

function sanitizeFilename(value) {
  return String(value || 'beleg').replace(/[<>:"/\\|?*]+/g, '_');
}

function inferMimeType(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  if (extension === '.png') return 'image/png';
  if (extension === '.jpg' || extension === '.jpeg') return 'image/jpeg';
  if (extension === '.svg') return 'image/svg+xml';
  if (extension === '.webp') return 'image/webp';
  return 'application/octet-stream';
}

function parseNextCounter(code, prefix, currentCounter) {
  if (!code || !prefix || !code.startsWith(prefix)) {
    return currentCounter;
  }
  const numericPart = code.slice(prefix.length).match(/(\d+)$/);
  if (!numericPart) return currentCounter;
  const parsed = Number(numericPart[1]);
  if (!Number.isFinite(parsed)) return currentCounter;
  return Math.max(currentCounter, parsed + 1);
}

async function getState() {
  const settings = await readSettings();
  const invoices = await readInvoices();
  const customers = await readCustomers();
  const products = await readProducts();

  invoices.sort((a, b) => {
    const byDate = String(b.issueDate || '').localeCompare(String(a.issueDate || ''));
    if (byDate !== 0) return byDate;
    return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
  });
  customers.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'de'));
  products.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'de'));

  return { settings, invoices, customers, products };
}

async function createHiddenDocumentWindow(invoice, settings) {
  const previewWindow = new BrowserWindow({
    width: 1240,
    height: 1754,
    show: false,
    backgroundColor: '#ffffff',
    webPreferences: {
      sandbox: true,
    },
  });

  const html = buildPrintableHtml(invoice, settings);
  await previewWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  await previewWindow.webContents.executeJavaScript(
    'document.fonts ? document.fonts.ready.then(() => true) : Promise.resolve(true)',
    true,
  );
  return previewWindow;
}

async function buildPdfBuffer(invoice, settings) {
  const previewWindow = await createHiddenDocumentWindow(invoice, settings);
  try {
    return await previewWindow.webContents.printToPDF({
      printBackground: true,
      preferCSSPageSize: true,
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
    });
  } finally {
    previewWindow.destroy();
  }
}

async function ensureExportDirectory() {
  const exportDir = path.join(app.getPath('documents'), 'Rechnungsprogramm Exporte');
  await fs.mkdir(exportDir, { recursive: true });
  return exportDir;
}

async function askSavePath(defaultFileName, filters) {
  const exportDir = await ensureExportDirectory();
  const result = await dialog.showSaveDialog(mainWindow, {
    defaultPath: path.join(exportDir, defaultFileName),
    filters,
  });

  if (result.canceled || !result.filePath) return null;
  return result.filePath;
}

function ensureExportReady(invoice, settings, mode) {
  const missing = exportMissingFields(invoice, settings, mode);
  if (missing.length) {
    const exportLabel = mode === 'pdf' ? 'dem PDF-Export' : 'dem E-Rechnungs-Export';
    throw new Error(`Bitte ergänze vor ${exportLabel}: ${missing.join(', ')}.`);
  }
}

function prepareInvoiceForElectronicExport(invoiceInput, settingsInput, mode) {
  const settings = normalizeSettings(settingsInput);
  const invoice = normalizeInvoice(invoiceInput, settings);

  if (!invoice.customerEndpointId && invoice.customerEmail) {
    invoice.customerEndpointId = invoice.customerEmail;
    invoice.customerEndpointScheme = invoice.customerEndpointScheme || 'EM';
  }

  if (mode === 'xrechnung' && !invoice.buyerReference && !invoice.orderReference) {
    invoice.orderReference = invoice.number || 'RECHNUNG';
  }

  return { invoice, settings };
}

function formatInvoiceServiceError(error, fallbackMessage) {
  if (Array.isArray(error?.errors) && error.errors.length) {
    const details = error.errors
      .map((entry) => entry.instancePath || entry.message || '')
      .filter(Boolean)
      .map((value) => value.replace(/^\/ubl:Invoice\//, '').replaceAll('/', ' > '))
      .join(', ');
    return new Error(`${fallbackMessage}: ${details || 'Validierung fehlgeschlagen'}.`);
  }
  if (error?.message) {
    return new Error(`${fallbackMessage}: ${error.message}`);
  }
  return new Error(fallbackMessage);
}

ipcMain.handle('state:get', async () => getState());

ipcMain.handle('invoice:new', async (_event, documentType) => {
  const settings = await readSettings();
  return createEmptyInvoice(settings, documentType);
});

ipcMain.handle('customer:new', async () => {
  const settings = await readSettings();
  return createEmptyCustomer(settings);
});

ipcMain.handle('product:new', async () => {
  const settings = await readSettings();
  return createEmptyProduct(settings);
});

ipcMain.handle('settings:save', async (_event, settingsInput) => writeSettings(settingsInput));

ipcMain.handle('invoice:save', async (_event, invoiceInput) => {
  const settings = await readSettings();
  const invoices = await readInvoices();
  const normalized = normalizeInvoice(invoiceInput, settings);
  const now = new Date().toISOString();
  const existingIndex = invoices.findIndex((invoice) => invoice.id === normalized.id);

  if (!normalized.id) {
    normalized.id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    normalized.createdAt = now;
  } else if (existingIndex >= 0) {
    normalized.createdAt = invoices[existingIndex].createdAt || now;
  }

  const docType = normalizeDocumentType(normalized.documentType);
  const prefix = documentPrefix(settings, docType);

  if (!normalized.number) {
    const counter = docType === 'offer'
      ? settings.nextOfferNumber
      : (docType === 'credit_note' ? settings.nextCreditNoteNumber : settings.nextInvoiceNumber);
    normalized.number = `${prefix}${padNumber(counter)}`;
  }

  if (normalized.status === 'bezahlt' && !normalized.paidAt) {
    normalized.paidAt = todayIso();
  } else if (normalized.status !== 'bezahlt') {
    normalized.paidAt = '';
  }

  normalized.updatedAt = now;

  if (docType === 'offer') {
    settings.nextOfferNumber = parseNextCounter(normalized.number, prefix, settings.nextOfferNumber);
  } else if (docType === 'credit_note') {
    settings.nextCreditNoteNumber = parseNextCounter(normalized.number, prefix, settings.nextCreditNoteNumber);
  } else {
    settings.nextInvoiceNumber = parseNextCounter(normalized.number, prefix, settings.nextInvoiceNumber);
  }

  if (existingIndex >= 0) {
    invoices.splice(existingIndex, 1, normalized);
  } else {
    invoices.push(normalized);
  }

  await Promise.all([writeInvoices(invoices), writeSettings(settings)]);
  return normalized;
});

ipcMain.handle('invoice:delete', async (_event, invoiceId) => {
  const invoices = await readInvoices();
  await writeInvoices(invoices.filter((invoice) => invoice.id !== invoiceId));
  return true;
});

ipcMain.handle('customer:save', async (_event, customerInput) => {
  const settings = await readSettings();
  const customers = await readCustomers();
  const normalized = normalizeCustomer(customerInput, settings);
  const now = new Date().toISOString();
  const existingIndex = customers.findIndex((customer) => customer.id === normalized.id);

  if (!normalized.id) {
    normalized.id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    normalized.createdAt = now;
  } else if (existingIndex >= 0) {
    normalized.createdAt = customers[existingIndex].createdAt || now;
  }

  const prefix = settings.customerPrefix || 'KD-';
  if (!normalized.customerNumber) {
    normalized.customerNumber = `${prefix}${padNumber(settings.nextCustomerNumber, 4)}`;
  }
  settings.nextCustomerNumber = parseNextCounter(normalized.customerNumber, prefix, settings.nextCustomerNumber);
  normalized.updatedAt = now;

  if (existingIndex >= 0) {
    customers.splice(existingIndex, 1, normalized);
  } else {
    customers.push(normalized);
  }

  await Promise.all([writeCustomers(customers), writeSettings(settings)]);
  return normalized;
});

ipcMain.handle('customer:delete', async (_event, customerId) => {
  const customers = await readCustomers();
  await writeCustomers(customers.filter((customer) => customer.id !== customerId));
  return true;
});

ipcMain.handle('product:save', async (_event, productInput) => {
  const settings = await readSettings();
  const products = await readProducts();
  const normalized = normalizeProduct(productInput, settings);
  const now = new Date().toISOString();
  const existingIndex = products.findIndex((product) => product.id === normalized.id);

  if (!normalized.id) {
    normalized.id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    normalized.createdAt = now;
  } else if (existingIndex >= 0) {
    normalized.createdAt = products[existingIndex].createdAt || now;
  }

  normalized.updatedAt = now;

  if (existingIndex >= 0) {
    products.splice(existingIndex, 1, normalized);
  } else {
    products.push(normalized);
  }

  await writeProducts(products);
  return normalized;
});

ipcMain.handle('product:delete', async (_event, productId) => {
  const products = await readProducts();
  await writeProducts(products.filter((product) => product.id !== productId));
  return true;
});

ipcMain.handle('dialog:pick-logo', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'],
    filters: [{ name: 'Bilder', extensions: ['png', 'jpg', 'jpeg', 'svg', 'webp'] }],
  });

  if (result.canceled || !result.filePaths[0]) return null;

  const filePath = result.filePaths[0];
  const fileBuffer = await fs.readFile(filePath);
  const dataUrl = `data:${inferMimeType(filePath)};base64,${fileBuffer.toString('base64')}`;
  return { path: filePath, dataUrl };
});

ipcMain.handle('export:pdf', async (_event, invoiceInput) => {
  const settings = await readSettings();
  const invoice = normalizeInvoice(invoiceInput, settings);
  ensureExportReady(invoice, settings, 'pdf');

  const filePath = await askSavePath(`${sanitizeFilename(invoice.number)}.pdf`, [
    { name: 'PDF-Dokument', extensions: ['pdf'] },
  ]);
  if (!filePath) return null;

  const pdfBuffer = await buildPdfBuffer(invoice, settings);
  await fs.writeFile(filePath, pdfBuffer);
  return { filePath };
});

ipcMain.handle('export:print', async (_event, invoiceInput) => {
  const settings = await readSettings();
  const invoice = normalizeInvoice(invoiceInput, settings);
  ensureExportReady(invoice, settings, 'pdf');

  const previewWindow = await createHiddenDocumentWindow(invoice, settings);
  return new Promise((resolve) => {
    previewWindow.webContents.print({ silent: false, printBackground: true }, (success) => {
      previewWindow.destroy();
      resolve({ success });
    });
  });
});

ipcMain.handle('export:xrechnung', async (_event, invoiceInput) => {
  const { invoice, settings } = prepareInvoiceForElectronicExport(invoiceInput, await readSettings(), 'xrechnung');
  if (invoice.documentType === 'offer') {
    throw new Error('Angebote können nicht als XRechnung exportiert werden.');
  }
  ensureExportReady(invoice, settings, 'xrechnung');

  const filePath = await askSavePath(`${sanitizeFilename(invoice.number)}-xrechnung.xml`, [
    { name: 'XRechnung XML', extensions: ['xml'] },
  ]);
  if (!filePath) return null;

  const invoiceService = new InvoiceService(console);
  const eInvoiceData = buildEInvoiceData(invoice, settings);
  let xml;
  try {
    xml = await invoiceService.generate(eInvoiceData, {
      format: 'XRECHNUNG-UBL',
      lang: 'de-DE',
    });
  } catch (error) {
    throw formatInvoiceServiceError(error, 'XRechnung konnte nicht erstellt werden');
  }

  await fs.writeFile(filePath, typeof xml === 'string' ? xml : Buffer.from(xml));
  return { filePath };
});

ipcMain.handle('export:zugferd', async (_event, invoiceInput) => {
  const { invoice, settings } = prepareInvoiceForElectronicExport(invoiceInput, await readSettings(), 'zugferd');
  if (invoice.documentType === 'offer') {
    throw new Error('Angebote können nicht als ZUGFeRD-E-Rechnung exportiert werden.');
  }
  ensureExportReady(invoice, settings, 'zugferd');

  const filePath = await askSavePath(`${sanitizeFilename(invoice.number)}-zugferd.pdf`, [
    { name: 'ZUGFeRD PDF', extensions: ['pdf'] },
  ]);
  if (!filePath) return null;

  const invoiceService = new InvoiceService(console);
  const eInvoiceData = buildEInvoiceData(invoice, settings);
  const pdfBuffer = await buildPdfBuffer(invoice, settings);
  let hybridPdf;
  try {
    hybridPdf = await invoiceService.generate(eInvoiceData, {
      format: 'Factur-X-EN16931',
      lang: 'de-DE',
      pdf: {
        buffer: pdfBuffer,
        filename: `${sanitizeFilename(invoice.number)}.pdf`,
        mimetype: 'application/pdf',
      },
    });
  } catch (error) {
    throw formatInvoiceServiceError(error, 'ZUGFeRD konnte nicht erstellt werden');
  }

  await fs.writeFile(filePath, Buffer.from(hybridPdf));
  return { filePath };
});

ipcMain.handle('export:csv', async (_event, invoicesList) => {
  const settings = await readSettings();
  const list = Array.isArray(invoicesList) ? invoicesList : await readInvoices();
  const filePath = await askSavePath(`belege-export-${todayIso()}.csv`, [
    { name: 'CSV-Tabelle (Buchhaltung)', extensions: ['csv'] },
  ]);
  if (!filePath) return null;

  const csv = buildInvoicesCsv(list, settings);
  await fs.writeFile(filePath, csv, 'utf8');
  return { filePath };
});

ipcMain.handle('backup:export', async () => {
  const fullState = await getState();
  const payload = {
    version: 2,
    exportedAt: new Date().toISOString(),
    ...fullState,
  };
  const filePath = await askSavePath(`rechnungsprogramm-backup-${todayIso()}.json`, [
    { name: 'Datensicherung (JSON)', extensions: ['json'] },
  ]);
  if (!filePath) return null;

  await fs.writeFile(filePath, JSON.stringify(payload, null, 2), 'utf8');
  return { filePath };
});

ipcMain.handle('backup:import', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'],
    filters: [{ name: 'Datensicherung (JSON)', extensions: ['json'] }],
  });
  if (result.canceled || !result.filePaths[0]) return null;

  const raw = await fs.readFile(result.filePaths[0], 'utf8');
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || (!parsed.settings && !Array.isArray(parsed.invoices))) {
    throw new Error('Ungültige Sicherungsdatei.');
  }

  const nextSettings = normalizeSettings(parsed.settings || {});
  const nextInvoices = Array.isArray(parsed.invoices)
    ? parsed.invoices.map((i) => normalizeInvoice(i, nextSettings))
    : [];
  const nextCustomers = Array.isArray(parsed.customers)
    ? parsed.customers.map((c) => normalizeCustomer(c, nextSettings))
    : [];
  const nextProducts = Array.isArray(parsed.products)
    ? parsed.products.map((p) => normalizeProduct(p, nextSettings))
    : [];

  await Promise.all([
    writeSettings(nextSettings),
    writeInvoices(nextInvoices),
    writeCustomers(nextCustomers),
    writeProducts(nextProducts),
  ]);

  return {
    invoicesCount: nextInvoices.length,
    customersCount: nextCustomers.length,
    productsCount: nextProducts.length,
  };
});

ipcMain.handle('email:open', async (_event, invoiceInput) => {
  const settings = await readSettings();
  const invoice = normalizeInvoice(invoiceInput, settings);
  const meta = getDocumentMeta(invoice.documentType);
  const recipient = encodeURIComponent(invoice.customerEmail || '');
  const subject = encodeURIComponent(`${meta.label} ${invoice.number || ''} – ${settings.companyName || ''}`.trim());
  const body = encodeURIComponent(
    `Sehr geehrte Damen und Herren,\n\nanbei erhalten Sie ${invoice.documentType === 'offer' ? 'unser Angebot' : (invoice.documentType === 'credit_note' ? 'unsere Gutschrift' : 'unsere Rechnung')} ${invoice.number || ''}.\n\nMit freundlichen Grüßen\n${settings.senderName || settings.companyName || ''}`,
  );
  await shell.openExternal(`mailto:${recipient}?subject=${subject}&body=${body}`);
  return true;
});

ipcMain.handle('shell:show-item', async (_event, filePath) => {
  if (filePath) shell.showItemInFolder(filePath);
  return true;
});

ipcMain.handle('shell:open-data-dir', async () => {
  await ensureStore();
  await shell.openPath(storeDir);
  return true;
});

ipcMain.handle('shell:open-export-dir', async () => {
  const dir = await ensureExportDirectory();
  await shell.openPath(dir);
  return true;
});

app.whenReady().then(async () => {
  await ensureStore();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
