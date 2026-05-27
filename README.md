<div align="center">

# Relay

### The client portal that writes your weekly updates for you.

**One mobile-first app where solo freelancers run every client relationship** — projects, real-time updates, invoices, estimates, contracts, proposals, and AI-written weekly summaries — backed by a clean, white-label portal for the client.

<br/>

![Expo SDK 54](https://img.shields.io/badge/Expo-SDK_54-000020?logo=expo&logoColor=white)
![React Native](https://img.shields.io/badge/React_Native-0.81-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Postgres_·_Auth_·_Realtime-3FCF8E?logo=supabase&logoColor=white)
![Stripe](https://img.shields.io/badge/Stripe-Payments-635BFF?logo=stripe&logoColor=white)
![OpenAI](https://img.shields.io/badge/OpenAI-GPT--4o--mini-412991?logo=openai&logoColor=white)
![Platforms](https://img.shields.io/badge/iOS_·_Android_·_Web-one_codebase-1D9E75)

<br/>

<img src="docs/screenshots/dashboard.png" width="240" alt="Dashboard" />
<img src="docs/screenshots/project-updates.png" width="240" alt="Project update feed" />
<img src="docs/screenshots/contract-signing.png" width="240" alt="Contract e-signature" />

</div>

---

## What is Relay?

Freelancers juggle clients across email threads, spreadsheets, a separate invoicing tool, and a chat app — and still spend Friday afternoons writing "here's what I did this week" updates. Relay puts all of it in one place:

- **Freelancers** get a single app to manage clients, post project updates, send invoices and proposals, sign contracts, and track money.
- **Clients** get a clean, read-only **web portal** — no login, no app to install — where they can follow progress, read updates, pay invoices, and sign documents.
- An **AI assistant** drafts each project's weekly summary from the updates you posted, so the client communication writes itself. You review, tweak, and send.

It's built as **one Expo codebase that ships to iOS, Android, and the web** at the same time.

## Why it stands out

| | |
|---|---|
| 🤖 **AI weekly summaries** | GPT-4o-mini turns the week's raw updates into a client-ready summary. A Supabase cron job generates them every Sunday; you approve before anything is sent. |
| 🌍 **Truly multilingual** | English, Italian, Persian, and Swedish — including full **right-to-left layout** for Persian. Very few tools in this space localize at all. |
| 📱 **Mobile-first** | Most freelancer portals are desktop web apps. Relay is built in React Native and runs natively on a phone, where freelancers actually work. |
| ✍️ **Contracts + e-signature** | Draft from five starter templates, send a signing link, and capture a legally-timestamped client signature (name, time, IP). |
| 💸 **The whole money stack** | Invoices, **Stripe** payment links, recurring retainers, estimates that convert to invoices, expenses, and a year-to-date P&L report. |
| 🎨 **White-label portal** | Your logo, business details, and brand color on the client's portal — even a custom domain. |

---

## Screens

### Run your business

<p>
<img src="docs/screenshots/dashboard.png" width="220" alt="Dashboard" />
<img src="docs/screenshots/clients.png" width="220" alt="Clients" />
<img src="docs/screenshots/client-detail.png" width="220" alt="Client detail" />
</p>
<p>
<img src="docs/screenshots/projects.png" width="220" alt="Projects" />
<img src="docs/screenshots/project-updates.png" width="220" alt="Real-time update feed" />
<img src="docs/screenshots/settings.png" width="220" alt="White-label settings" />
</p>

*Dashboard with live stats · clients with tags & filters · a client's full history · projects · a real-time update feed with per-update "visible to client" control · white-label business settings.*

### Get paid

<p>
<img src="docs/screenshots/invoices.png" width="220" alt="Invoices" />
<img src="docs/screenshots/invoice-detail.png" width="220" alt="Invoice detail" />
<img src="docs/screenshots/reports.png" width="220" alt="Reports" />
</p>
<p>
<img src="docs/screenshots/estimates.png" width="220" alt="Estimates" />
<img src="docs/screenshots/recurring.png" width="220" alt="Recurring invoices" />
<img src="docs/screenshots/expenses.png" width="220" alt="Expenses" />
</p>

*Invoices with Stripe payment links and PDF export · year-to-date revenue, expenses, net, and unpaid-aging reports · estimates that convert to invoices · recurring retainers · expense tracking.*

### Win the work

<p>
<img src="docs/screenshots/contracts.png" width="220" alt="Contracts" />
<img src="docs/screenshots/contract-signing.png" width="220" alt="Public contract signing page" />
<img src="docs/screenshots/proposals.png" width="220" alt="Proposals" />
</p>
<p>
<img src="docs/screenshots/proposal-builder.png" width="220" alt="Proposal builder" />
<img src="docs/screenshots/intake-forms.png" width="220" alt="Intake forms" />
<img src="docs/screenshots/ai-summaries.png" width="220" alt="AI weekly summaries" />
</p>

*Contracts from starter templates and a public **e-signature** page · proposals with a block builder and accept-to-select-a-package pricing · client intake forms · AI weekly summaries awaiting your approval.*

> The **client portal** ties these together: a single read-only link where the client sees updates, files, invoices, and approved summaries — branded as you, with no account required.

---

## Built with

| Layer | Technology | Why |
|---|---|---|
| Mobile + Web | **Expo SDK 54** (React Native 0.81, React 19) | One codebase → iOS, Android, and Web |
| Routing | **Expo Router v6** (file-based) | App Router–style routing, with server output for API routes |
| Styling | **NativeWind v4** (Tailwind for RN) | Consistent design system across platforms |
| Language | **TypeScript** | Typed routes and end-to-end safety |
| Database / Auth / Storage | **Supabase** (PostgreSQL) | Postgres + Row-Level Security, magic-link auth, file storage |
| Real-time | **Supabase Realtime** | Live update feed and messaging over WebSockets |
| Serverless API | **Vercel functions** (via Expo Router API routes) | Stripe links, webhooks, public-portal data, PDF generation |
| Payments | **Stripe** Payment Links + webhooks | Invoicing without embedding card fields in the app |
| AI | **OpenAI GPT-4o-mini** | Cheap, fast weekly-summary generation |
| i18n | **i18next** + **expo-localization** | 4 languages with device-locale detection and RTL |
| Icons | **Lucide** | Clean, consistent icon set |

### Architecture at a glance

```
Expo app  ─────────────►  Supabase (Postgres + RLS, Auth, Storage, Realtime)
(iOS · Android · Web)            ▲
      │                          │  service-role
      │ Expo Router API routes ──┘
      │  (Vercel serverless)
      ├──► Stripe   — payment links + paid webhook
      └──► OpenAI   — weekly summaries (pg_cron, Sundays)

Clients ─────────────►  Public portal & signing pages  (no auth required)
```

- **Auth** is passwordless: Supabase magic-link (6-digit OTP).
- **Row-Level Security** scopes every table to its owner; the public portal reads through a separate service-role API route, never the client key.
- **Realtime** subscriptions drive the update feed and messaging with sub-second latency.
- The **client-facing pages** (portal, contract signing, intake forms) are public routes that bypass the auth gate.

---

## Feature checklist

**Clients & projects**
- Clients with company, contacts, tags, notes, and full history
- Projects with status, tasks, time tracking, files, and messaging
- Real-time update feed; mark each update private or client-visible
- Milestone tracker

**Money**
- Invoices with line items, PDF export, and Stripe payment links
- "Mark paid" automatically via Stripe webhook
- Recurring invoices / retainers
- Estimates → one-tap convert to invoice
- Expense tracking and a YTD P&L + unpaid-aging report

**Sales & docs**
- Contracts with 5 starter templates and public e-signature (name · timestamp · IP)
- Proposals with a block builder and accept-to-select pricing options
- Client intake forms with a public fill-in link

**Intelligence & polish**
- AI weekly summaries (GPT-4o-mini), reviewed before sending
- Push notifications (client messages, invoice paid)
- White-label portal: logo, business details, accent color, custom domain
- 4 languages (EN · IT · FA · SV) with RTL support for Persian

---

## Project status

Relay is a feature-complete build running on device and web. Per the build plan, the remaining work is launch logistics that depend on external accounts:

- ✅ Core app, money suite, contracts/proposals/forms, AI summaries, i18n + RTL
- ⏳ Final app icon & splash art
- ⏳ App Store / Google Play submissions (need developer accounts)
- ⏳ Web deploy to a custom domain on Vercel

---

## Tech notes

- **One codebase, three targets.** `web.output: "server"` lets the same Expo Router project serve the app *and* its serverless API routes.
- **Cross-platform storage.** Sessions persist via `expo-secure-store` on native and AsyncStorage on web, with an SSR-safe no-op so server rendering never touches `window`.
- **Server-only secrets.** The Stripe and OpenAI keys and the Supabase service-role key live behind serverless routes and are never bundled into the client.

---

<div align="center">

Built by **Saeedeh Asal Sarmadi** — Gothenburg, Sweden · [@asalsr](https://github.com/asalsr) · [asal.sr89@gmail.com](mailto:asal.sr89@gmail.com)

<sub>© 2026 — All rights reserved. This repository is shared as a portfolio piece; it is not licensed for reuse.</sub>

</div>
