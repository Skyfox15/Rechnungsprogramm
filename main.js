const path = require('path');
const fs = require('fs/promises');
const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const { InvoiceService } = require('@e-invoice-eu/core');
const {
  buildEInvoiceData,
  buildPrintableHtml,
  createEmptyCustomer,
  createEmptyInvoice,
  exportMissingFields,
  normalizeCustomer,
  normalizeInvoice,
  normalizeSettings,
  padNumber,
} = require('./src/invoice-utils');

const storeDir = path.join(app.getPath('userData'), 'data');
const settingsPath = path.join(storeDir, 'settings.json');
const invoicesPath = path.join(storeDir, 'invoices.json');
const customersPath = path.join(storeDir, 'customers.json');

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1520,
    height: 960,
    minWidth: 1180,
    minHeight: 760,
    backgroundColor: '#e9f0f6',
    title: 'Rechnungsprogramm',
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

  try {
    await fs.access(settingsPath);
  } catch {
    await fs.writeFile(settingsPath, JSON.stringify(normalizeSettings(), null, 2), 'utf8');
  }

  try {
    await fs.access(invoicesPath);
  } catch {
    await fs.writeFile(invoicesPath, JSON.stringify([], null, 2), 'utf8');
  }

  try {
    await fs.access(customersPath);
  } catch {
    await fs.writeFile(customersPath, JSON.stringify([], null, 2), 'utf8');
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
  const customers = await readJson(customersPath, []);
  return Array.isArray(customers) ? customers.map((customer) => normalizeCustomer(customer)) : [];
}

async function writeCustomers(customers) {
  await writeJson(customersPath, customers);
}

function sanitizeFilename(value) {
  return String(value || 'rechnung').replace(/[<>:"/\\|?*]+/g, '_');
}

function inferMimeType(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  if (extension === '.png') return 'image/png';
  if (extension === '.jpg' || extension === '.jpeg') return 'image/jpeg';
  if (extension === '.svg') return 'image/svg+xml';
  if (extension === '.webp') return 'image/webp';
  return 'application/octet-stream';
}

function parseNextCounter(invoiceNumber, prefix, currentCounter) {
  if (!invoiceNumber || !prefix || !invoiceNumber.startsWith(prefix)) {
    return currentCounter;
  }

  const numericPart = invoiceNumber.slice(prefix.length).match(/(\d+)$/);
  if (!numericPart) {
    return currentCounter;
  }

  const parsed = Number(numericPart[1]);
  if (!Number.isFinite(parsed)) {
    return currentCounter;
  }

  return Math.max(currentCounter, parsed + 1);
}

async function getState() {
  const settings = await readSettings();
  const invoices = await readInvoices();
  const customers = await readCustomers();
  invoices.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  customers.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'de'));
  return { settings, invoices, customers };
}

async function buildPdfBuffer(invoice, settings) {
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

  const pdfBuffer = await previewWindow.webContents.printToPDF({
    printBackground: true,
    preferCSSPageSize: true,
    margins: {
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
    },
  });

  previewWindow.destroy();
  return pdfBuffer;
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

  if (result.canceled || !result.filePath) {
    return null;
  }

  return result.filePath;
}

function ensureExportReady(invoice, settings, mode) {
  const missing = exportMissingFields(invoice, settings, mode);
  if (missing.length) {
    const exportLabel = mode === 'pdf' ? 'dem PDF-Export' : 'dem E-Rechnungs-Export';
    throw new Error(`Bitte erg\u00e4nze vor ${exportLabel}: ${missing.join(', ')}.`);
  }
}

ipcMain.handle('state:get', async () => getState());

ipcMain.handle('invoice:new', async () => {
  const settings = await readSettings();
  return createEmptyInvoice(settings);
});

ipcMain.handle('customer:new', async () => createEmptyCustomer());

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

  if (!normalized.number) {
    normalized.number = `${settings.invoicePrefix || 'RE-'}${padNumber(settings.nextInvoiceNumber)}`;
  }

  normalized.updatedAt = now;
  settings.nextInvoiceNumber = parseNextCounter(
    normalized.number,
    settings.invoicePrefix || 'RE-',
    settings.nextInvoiceNumber,
  );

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
  const nextInvoices = invoices.filter((invoice) => invoice.id !== invoiceId);
  await writeInvoices(nextInvoices);
  return true;
});

ipcMain.handle('customer:save', async (_event, customerInput) => {
  const customers = await readCustomers();
  const normalized = normalizeCustomer(customerInput);
  const now = new Date().toISOString();
  const existingIndex = customers.findIndex((customer) => customer.id === normalized.id);

  if (!normalized.id) {
    normalized.id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    normalized.createdAt = now;
  } else if (existingIndex >= 0) {
    normalized.createdAt = customers[existingIndex].createdAt || now;
  }

  normalized.updatedAt = now;

  if (existingIndex >= 0) {
    customers.splice(existingIndex, 1, normalized);
  } else {
    customers.push(normalized);
  }

  await writeCustomers(customers);
  return normalized;
});

ipcMain.handle('customer:delete', async (_event, customerId) => {
  const customers = await readCustomers();
  const nextCustomers = customers.filter((customer) => customer.id !== customerId);
  await writeCustomers(nextCustomers);
  return true;
});

ipcMain.handle('dialog:pick-logo', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'],
    filters: [
      { name: 'Bilder', extensions: ['png', 'jpg', 'jpeg', 'svg', 'webp'] },
    ],
  });

  if (result.canceled || !result.filePaths[0]) {
    return null;
  }

  const filePath = result.filePaths[0];
  const fileBuffer = await fs.readFile(filePath);
  const dataUrl = `data:${inferMimeType(filePath)};base64,${fileBuffer.toString('base64')}`;

  return {
    path: filePath,
    dataUrl,
  };
});

ipcMain.handle('export:pdf', async (_event, invoiceInput) => {
  const settings = await readSettings();
  const invoice = normalizeInvoice(invoiceInput, settings);
  ensureExportReady(invoice, settings, 'pdf');

  const filePath = await askSavePath(`${sanitizeFilename(invoice.number)}.pdf`, [
    { name: 'PDF', extensions: ['pdf'] },
  ]);

  if (!filePath) {
    return null;
  }

  const pdfBuffer = await buildPdfBuffer(invoice, settings);
  await fs.writeFile(filePath, pdfBuffer);
  return { filePath };
});

ipcMain.handle('export:xrechnung', async (_event, invoiceInput) => {
  const settings = await readSettings();
  const invoice = normalizeInvoice(invoiceInput, settings);
  ensureExportReady(invoice, settings, 'xrechnung');

  const filePath = await askSavePath(`${sanitizeFilename(invoice.number)}-xrechnung.xml`, [
    { name: 'XML', extensions: ['xml'] },
  ]);

  if (!filePath) {
    return null;
  }

  const invoiceService = new InvoiceService(console);
  const eInvoiceData = buildEInvoiceData(invoice, settings);
  const xml = await invoiceService.generate(eInvoiceData, {
    format: 'XRECHNUNG-UBL',
    lang: 'de-DE',
  });

  await fs.writeFile(filePath, typeof xml === 'string' ? xml : Buffer.from(xml));
  return { filePath };
});

ipcMain.handle('export:zugferd', async (_event, invoiceInput) => {
  const settings = await readSettings();
  const invoice = normalizeInvoice(invoiceInput, settings);
  ensureExportReady(invoice, settings, 'zugferd');

  const filePath = await askSavePath(`${sanitizeFilename(invoice.number)}-zugferd.pdf`, [
    { name: 'PDF', extensions: ['pdf'] },
  ]);

  if (!filePath) {
    return null;
  }

  const invoiceService = new InvoiceService(console);
  const eInvoiceData = buildEInvoiceData(invoice, settings);
  const pdfBuffer = await buildPdfBuffer(invoice, settings);
  const hybridPdf = await invoiceService.generate(eInvoiceData, {
    format: 'Factur-X-EN16931',
    lang: 'de-DE',
    pdf: {
      buffer: pdfBuffer,
      filename: `${sanitizeFilename(invoice.number)}.pdf`,
      mimetype: 'application/pdf',
    },
  });

  await fs.writeFile(filePath, Buffer.from(hybridPdf));
  return { filePath };
});

ipcMain.handle('email:open', async (_event, invoiceInput) => {
  const settings = await readSettings();
  const invoice = normalizeInvoice(invoiceInput, settings);
  const recipient = encodeURIComponent(invoice.customerEmail || '');
  const subject = encodeURIComponent(`Rechnung ${invoice.number || ''}`);
  const body = encodeURIComponent(
    `Hallo,\n\nanbei die Rechnung ${invoice.number || ''}.\n\nViele Gr\u00fc\u00dfe\n${settings.companyName || ''}`,
  );
  await shell.openExternal(`mailto:${recipient}?subject=${subject}&body=${body}`);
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
