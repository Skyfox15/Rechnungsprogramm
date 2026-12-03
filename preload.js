const { contextBridge, ipcRenderer } = require('electron');
const invoiceUtils = require('./src/invoice-utils');

contextBridge.exposeInMainWorld('desktopApi', {
  getState: () => ipcRenderer.invoke('state:get'),
  newInvoice: (documentType) => ipcRenderer.invoke('invoice:new', documentType),
  newCustomer: () => ipcRenderer.invoke('customer:new'),
  newProduct: () => ipcRenderer.invoke('product:new'),
  saveSettings: (settings) => ipcRenderer.invoke('settings:save', settings),
  saveInvoice: (invoice) => ipcRenderer.invoke('invoice:save', invoice),
  deleteInvoice: (invoiceId) => ipcRenderer.invoke('invoice:delete', invoiceId),
  saveCustomer: (customer) => ipcRenderer.invoke('customer:save', customer),
  deleteCustomer: (customerId) => ipcRenderer.invoke('customer:delete', customerId),
  saveProduct: (product) => ipcRenderer.invoke('product:save', product),
  deleteProduct: (productId) => ipcRenderer.invoke('product:delete', productId),
  pickLogo: () => ipcRenderer.invoke('dialog:pick-logo'),
  exportPdf: (invoice) => ipcRenderer.invoke('export:pdf', invoice),
  printInvoice: (invoice) => ipcRenderer.invoke('export:print', invoice),
  exportXRechnung: (invoice) => ipcRenderer.invoke('export:xrechnung', invoice),
  exportZugferd: (invoice) => ipcRenderer.invoke('export:zugferd', invoice),
  exportCsv: (invoices) => ipcRenderer.invoke('export:csv', invoices),
  exportBackup: () => ipcRenderer.invoke('backup:export'),
  importBackup: () => ipcRenderer.invoke('backup:import'),
  openEmail: (invoice) => ipcRenderer.invoke('email:open', invoice),
  showItemInFolder: (filePath) => ipcRenderer.invoke('shell:show-item', filePath),
  openDataDir: () => ipcRenderer.invoke('shell:open-data-dir'),
  openExportDir: () => ipcRenderer.invoke('shell:open-export-dir'),
});

contextBridge.exposeInMainWorld('invoiceUtils', invoiceUtils);
