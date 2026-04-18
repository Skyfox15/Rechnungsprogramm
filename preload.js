const { contextBridge, ipcRenderer } = require('electron');
const {
  buildInvoiceMarkup,
  calculateInvoice,
  createEmptyCustomer,
  createEmptyInvoice,
  createLine,
  defaultSettings,
  exportMissingFields,
  formatCurrency,
  normalizeCustomer,
  normalizeInvoice,
  normalizeSettings,
} = require('./src/invoice-utils');

contextBridge.exposeInMainWorld('desktopApi', {
  getState: () => ipcRenderer.invoke('state:get'),
  newInvoice: () => ipcRenderer.invoke('invoice:new'),
  newCustomer: () => ipcRenderer.invoke('customer:new'),
  saveSettings: (settings) => ipcRenderer.invoke('settings:save', settings),
  saveInvoice: (invoice) => ipcRenderer.invoke('invoice:save', invoice),
  deleteInvoice: (invoiceId) => ipcRenderer.invoke('invoice:delete', invoiceId),
  saveCustomer: (customer) => ipcRenderer.invoke('customer:save', customer),
  deleteCustomer: (customerId) => ipcRenderer.invoke('customer:delete', customerId),
  pickLogo: () => ipcRenderer.invoke('dialog:pick-logo'),
  exportPdf: (invoice) => ipcRenderer.invoke('export:pdf', invoice),
  exportXRechnung: (invoice) => ipcRenderer.invoke('export:xrechnung', invoice),
  exportZugferd: (invoice) => ipcRenderer.invoke('export:zugferd', invoice),
  openEmail: (invoice) => ipcRenderer.invoke('email:open', invoice),
});

contextBridge.exposeInMainWorld('invoiceUtils', {
  buildInvoiceMarkup,
  calculateInvoice,
  createEmptyCustomer,
  createEmptyInvoice,
  createLine,
  defaultSettings,
  exportMissingFields,
  formatCurrency,
  normalizeCustomer,
  normalizeInvoice,
  normalizeSettings,
});
