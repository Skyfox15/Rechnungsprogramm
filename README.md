# Angebote & Rechnungen (Rechnungsprogramm v2.0)

Einfaches, schnelles Desktop-Rechnungsprogramm auf **Electron**-Basis für Angebote, Rechnungen, Gutschriften und **E-Rechnungen (ZUGFeRD / XRechnung)**.

## Features
- Erstellen & Verwalten von **Angeboten, Rechnungen und Gutschriften**
- **PDF-Export** (`pdf-lib`) sowie **E-Rechnungen** nach ZUGFeRD / XRechnung (`@e-invoice-eu/core`)
- Native Windows-Desktop-App mit eigenem NSIS-Installer

## Entwicklung & Start

Voraussetzung: **Node.js (LTS)**

```bash
npm install
npm start
```

## Windows-Installer bauen

```bash
npm run build
```

Der fertige Installer wird anschließend im Ordner `dist/` erzeugt. Weitere Hinweise findest du in [INSTALLATION.md](INSTALLATION.md).
