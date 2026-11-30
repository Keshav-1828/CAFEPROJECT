# Marmalade Cafe — Bengaluru

A full-stack neighbourhood cafe web application set in **Indiranagar, Bengaluru**, featuring Indian rupee (`₹`) pricing with **5% GST**, zero external Node dependencies, **SQLite** persistence (`node:sqlite`), a **local Ollama** ordering concierge (**Nib**), **browser-cookie customer tracking**, real-time **SSE** synchronization, and a **PIN-protected Cafe HQ** dashboard.

---

## Features

- **Indian Cafe Menu & Pricing (`₹` + 5% GST)**
  - Single source of truth in `menu-data.js` (`MARMALADE_CONFIG` and `MARMALADE_MENU`) shared across the Node server and browser.
  - 12 curated items across 4 categories (`Coffee`, `Chai & Coolers`, `Bakery`, `All-day`), stored in SQLite in paise (`100 paise = ₹1`) and formatted via `Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })`.
  - Cafe details synchronized everywhere: **14 Gulmohar Lane, Indiranagar, Bengaluru 560038**, open **8am — 9pm** daily (`+91 80 4123 2021`).

- **Local Ollama Chat Concierge (`Nib`)**
  - Powered by your locally installed **Ollama** daemon (`http://127.0.0.1:11434/api/chat`, defaulting to `llama3.2:latest`).
  - Uses structured JSON schema outputs grounded strictly against SQLite `menu_items`, live tray totals, and the customer's real orders.
  - Supports natural-language ordering, removals, tray inspection, order placement, order tracking, recommendations, and switching between installed local chat models directly in the chat header.

- **Browser-Cookie Customer Tracking & Persistence**
  - Each visitor browser automatically receives a persistent `marmalade_customer` cookie.
  - Orders (`GET /api/orders`), order lookups (`GET /api/orders/:id`), Nib order tracking (`POST /api/chat/reply`), chat history (`GET/POST/DELETE /api/chat`), and SSE updates are scoped to that browser cookie.
  - Active cart items, customer name, and preferred Ollama model are persisted in `localStorage`.

- **PIN-Protected Cafe HQ & Live Kitchen Queue**
  - Access to `sales.html` (`GET /api/stats` and `PATCH /api/orders/:id/status`) is protected by a 4-digit **Admin PIN** (default: **`2580`**) using an `HttpOnly` session cookie (`marmalade_admin`).
  - Displays live INR revenue (14-day chart & today), order counts, average order value, top-selling items, category mix, hourly traffic (`8am — 9pm`), and data-backed insights — with zero mock/demo seed data.
  - Features large action buttons below each order card (`Start Preparing`, `Mark Ready`, `Complete Order`, `Cancel`, `Reopen as Ready`, `Restore Order`) that immediately sync status updates back to customers via **Server-Sent Events** (`/api/events`) and `BroadcastChannel`.

---

## Requirements

- **Node.js `>= 22`** (uses built-in `node:sqlite`, `node:http`, `node:crypto` — no `npm install` needed)
- **Ollama** installed and running locally with at least one chat/completion model (e.g., `llama3.2:latest`)

Verify Ollama is running and has a model available:

```bash
ollama list
# Start Ollama if not already running:
ollama serve
# Pull the default model if needed:
ollama pull llama3.2
```

---

## Quick Start

```bash
npm start
```

Open **`http://localhost:3000`** in your browser.

---

## Pages

| Page | Path | Purpose |
| :--- | :--- | :--- |
| **Home** | `/` ([index.html](index.html)) | Cafe showcase, live filterable menu, featured dish, and live order counter (`/api/public/summary`) |
| **Chat & Order** | `/chat.html` | Chat with Nib (local Ollama), pick a local model, manage tray, and place orders |
| **My Orders** | `/orders.html` | Browser-cookie-scoped order history, live kitchen progress bar, and 1-tap reorder |
| **Cafe HQ** | `/sales.html` | PIN-protected (`2580`) owner dashboard with live charts, insights, and big order-status buttons |

---

## Environment Variables

All configuration has sensible defaults and can be overridden via environment variables:

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3000` | HTTP server port |
| `ADMIN_PIN` | `2580` | 4-digit PIN to unlock Cafe HQ (`/api/admin/login`) |
| `OLLAMA_HOST` | `http://127.0.0.1:11434` | Local Ollama server base URL |
| `OLLAMA_MODEL` | `llama3.2:latest` | Preferred local Ollama chat model |
| `DB_PATH` | `data/marmalade.db` | Path to the SQLite database file |

Example:

```bash
PORT=3000 ADMIN_PIN=2580 OLLAMA_MODEL=llama3.2:latest npm start
```

---

## API Overview

| Method & Route | Auth / Scope | Description |
| :--- | :--- | :--- |
| `GET /api/health` | Public | Server, currency, GST, and live Ollama health check |
| `GET /api/config` | Public | Cafe configuration and Ollama availability |
| `GET /api/public/summary` | Public | Total non-cancelled order count for homepage |
| `GET /api/menu` | Public | Active menu items from SQLite + cafe config |
| `GET /api/ollama/models` | Public | Locally installed completion-capable Ollama models |
| `GET /api/events` | Cookie / Admin | Server-Sent Events stream (`order-created`, `order-updated`) |
| `GET /api/orders` | Customer Cookie | Orders belonging to the caller's `marmalade_customer` cookie |
| `POST /api/orders` | Customer Cookie | Place a new order (authoritative INR & 5% GST calculation) |
| `GET /api/orders/:id` | Owner or Admin | Fetch a single order (for reorder/receipts) |
| `GET /api/chat` | Customer Cookie | Load saved chat messages + card metadata (`meta_json`) |
| `POST /api/chat` | Customer Cookie | Persist a chat message |
| `DELETE /api/chat` | Customer Cookie | Clear chat messages for the current browser cookie |
| `POST /api/chat/reply` | Customer Cookie | Send user prompt + tray context to local Ollama |
| `GET /api/admin/session` | Cookie | Check whether Cafe HQ is unlocked |
| `POST /api/admin/login` | PIN (`2580`) | Verify Admin PIN and set `HttpOnly` `marmalade_admin` cookie |
| `POST /api/admin/logout` | Admin Cookie | Lock Cafe HQ and clear admin session |
| `GET /api/stats` | Admin Cookie | Full revenue, daily/hourly stats, top items, and kitchen queue |
| `PATCH /api/orders/:id/status` | Admin Cookie | Update order status (`new`, `preparing`, `ready`, `completed`, `cancelled`) |

---

## Project Structure

```text
.
├── package.json       # Node >=22 entrypoint scripts (no external dependencies)
├── server.js          # HTTP server, static files, REST API, SSE, admin PIN & Ollama proxy
├── db.js              # SQLite connection (node:sqlite), additive migrations & menu sync
├── schema.sql         # SQLite tables: menu_items, orders, order_items, chat_messages
├── menu-data.js       # Shared Indian cafe config, 5% GST, and 12 menu items (paise)
├── index.html         # Landing page
├── chat.html          # Chat & tray ordering interface
├── orders.html        # Customer order history & live status tracking
├── sales.html         # PIN-protected Cafe HQ dashboard & kitchen order buttons
├── app.js             # Shared INR formatter, SSE/BroadcastChannel sync & landing page logic
├── chat.js            # Nib chat UI, localStorage cart sync, Ollama model selector
├── orders.js          # Customer cookie order list, summary stats & live refresh
├── sales.js           # Cafe HQ PIN keypad, charts, insights & big order action buttons
├── styles.css         # Warm cream, terracotta & espresso design system
├── assets/            # Local fonts, favicon & cafe photography
└── data/              # SQLite database files (created automatically on first run)
```
# CAFEPROJECT
