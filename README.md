# Niimbot Studio (`niims-studio`)

A browser-based label design and printing studio for **Niimbot** thermal printers using **Web Bluetooth (BLE)** and **Web Serial (USB)**. Built as a client-side SPA with React Router (`ssr: false`), TypeScript, Tailwind CSS v4, and shadcn/ui.

## Features

- **Dual Transport Connection**: Connect to Niimbot printers (e.g., `N1`, `D110_M`, `D110`, `D11_H`, `D101`, `B1`, `B1 Pro`, `B2 Pro`, `M2-H`) over **Web Bluetooth** or **Web Serial (USB)**.
- **Printer Status & Safety Checks**: Polls battery level, lid/cover state, paper readiness, and blocks printing when the printer is not ready.
- **RFID Roll Auto-Detect**: Reads fitted label roll metadata (barcode, serial, color, remaining count), remembers custom roll mappings in `localStorage`, and supports exporting saved rolls as JSON.
- **Label Content Editor**:
  - **Auto** layout and **Free Drag** canvas mode with snap-to-center guides, element selection, and resize handles.
  - Content modes: **Text**, **QR + Text**, **Barcode + Text**, **QR Only**, and **Barcode Only**.
  - Rich text styling (bold, italic, underline, alignment, font family, auto/manual font size, line spacing), optional live timestamp, symbols, and searchable **Lucide Icons**.
  - Specialized dual-zone layouts for **Round 2-up** and **Cable (37 mm)** labels.
- **Batch & Sequence Printing**: Print multi-line label lists (with `|` separator for Side A / Side B) or generate sequential labels (e.g. `PORT-01` to `PORT-05`).
- **Landscape Preview & Responsive UI**: Displays portrait rolls horizontally in the preview card for easy reading while preserving the exact printer buffer dimensions; responsive across mobile, tablet, and desktop.
- **Driver Log**: Built-in terminal log with debug mode toggle for inspecting BLE/USB packet exchanges.

## Project Structure

```text
niims-studio/
├── app/
│   ├── components/
│   │   ├── studio/              # Modular studio UI cards & header
│   │   │   ├── driver-log-card.tsx
│   │   │   ├── info-tip.tsx
│   │   │   ├── label-content-card.tsx
│   │   │   ├── label-preview-card.tsx
│   │   │   ├── printer-setup-card.tsx
│   │   │   ├── rfid-panel.tsx
│   │   │   └── studio-header.tsx
│   │   └── ui/                  # shadcn/ui primitives
│   ├── lib/
│   │   ├── label-renderer.ts    # Canvas rendering & safe-box helpers
│   │   ├── niimbot-types.ts     # Shared TypeScript interfaces & constants
│   │   └── utils.ts
│   └── routes/
│       └── home.tsx             # Main studio route, state, BLE/USB & print logic
├── public/
│   └── niimbot/
│       ├── niimbot.js           # Niimbot BLE/USB driver & protocol library
│       └── registry.json        # Printer models, label sizes & RFID colors
├── nginx/                       # Reverse proxy for local HTTPS (port 8444)
├── Dockerfile
└── docker-compose.yml
```

## Prerequisites

- **Browser**: Chromium-based browser (Chrome / Edge) with **Web Bluetooth** and/or **Web Serial** support.
- **Secure Context**: Web Bluetooth and Web Serial require **HTTPS** (or `http://localhost`).
- **Node.js 20+** (for local development) or **Docker** (for containerized HTTPS serving).

## Local Development

```bash
npm install
npm run dev
```

Useful scripts:

- `npm run typecheck` — Run React Router typegen and TypeScript check (`tsc`).
- `npm run build` — Build production client and server bundles.
- `npm run start` — Serve the production build (`./build/server/index.js`).
- `npm run format` — Format `.ts` and `.tsx` files with Prettier.

## Static SPA Build & Deployment

Running `npm run build` outputs a pure static SPA bundle into `build/client/` (no Node.js or PM2 required in production). You can deploy `build/client/` to any static host (Nginx, Caddy, Cloudflare Pages, GitHub Pages, Netlify, Vercel) as long as it is served over **HTTPS**.

## Run with Docker (HTTPS)

Docker Compose builds the static SPA and serves `build/client/` via `nginx:alpine` (`niims-studio-https`) over HTTPS on port `8444`:

```bash
docker compose up -d --build
```

Then open:

```text
https://localhost:8444/
```

> Accept the self-signed certificate in your browser if prompted on first visit.
