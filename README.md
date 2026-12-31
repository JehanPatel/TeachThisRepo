# TeachThisRepo

A local-first, zero-database web app that turns any public GitHub repository URL into an interactive, guided crash course — teaching how the repo works, what languages and tools it uses (and why), and the exact order to read the code.

No database, no account, and **no `.env` or terminal key setup required** — paste your free-tier API key right inside the website.

## Features

- **In-app API keys & models:** Click **API Keys** in the header to add keys for Gemini, Groq, Cerebras, OpenRouter, or Mistral. Test keys live against `/models`, override model names, and let requests automatically fail over on `429`/`503`/`413`. Keys stay in your browser's `localStorage`.
- **1-request repo ingestion (`server/github.ts`):** Downloads the GitHub tarball in a single HTTP request, unpacks in memory, and filters out noise (`node_modules`, `.git`, lockfiles, binaries, minified bundles, oversized files).
- **Zero-token deterministic pass (`server/analyze.ts`):** Extracts manifests, dependencies, scripts, languages, and entry points before calling any LLM.
- **Real-time progress (SSE):** Live progress bar showing tarball fetch, noise filtering, token estimate, and active provider/model calls.
- **Interactive course views:**
  - **Architecture Flow & File Tree:** Clickable diagram strip and collapsible file tree highlighting the entry point and tour stops.
  - **Reading Tour:** Numbered stops with monochrome syntax highlighting, `←`/`→` keyboard navigation, **Open on GitHub** line links, **Copy**, and **Click to Explain Line**.
  - **Stack X-Ray:** Languages used (and why), core/glue/tooling breakdown, what alternatives were skipped, key modules, detected manifest packages, and official docs links.
  - **Execution Trace:** Step-by-step `input → transform → output` walkthrough with GitHub links.
  - **Quiz & Challenge:** Active recall questions with instant feedback and a tailored mini-challenge (with copy button).
  - **Rebuild Smaller:** Minimal 3-file weekend rebuild checklist.
- **Ask This Repo:** Follow-up Q&A drawer grounded strictly in the already-ingested repository context (no re-downloading).
- **Difficulty Dial with per-level caching:** Switch between **Beginner**, **Builder**, and **Architect**. Each generated level is cached separately in `localStorage` so revisiting is instant with zero extra API calls.
- **Command Palette (`Ctrl+K` / `Cmd+K`):** Jump quickly between tabs, tour stops, recent repos, exports, and settings.
- **Zero-database sharing:** Export any course as standalone `.html`, `.md`, or shareable `.teachthisrepo.json` — and **Import** JSON bundles offline with zero API keys.

## Using the App (Hosted / Local)

1. Open the app in your browser (e.g. `http://localhost:3001` or your deployed URL).
2. Click **API Keys** in the top bar.
3. Paste at least one free-tier API key (Gemini, Groq, Cerebras, OpenRouter, or Mistral), optionally click **Test**, and click **Save Keys**.
4. Paste any public GitHub repository URL and click **Teach Me** — or pick one of the starter buttons.

## Running Locally

Requires Node.js 18+.

```bash
git clone https://github.com/JehanPatel/TeachThisRepo.git
cd TeachThisRepo
npm install
npm run dev
```

- Web UI: `http://localhost:5173`
- API server: `http://localhost:3001`
- On Windows, you can also double-click `start.bat`.

## Production Deployment

### Single-process Node.js

```bash
npm ci
npm run build
npm start
```

Serves both the built web app (`web/dist/`) and `/api/*` on `http://localhost:3001` (override with `PORT`).

### Docker

```bash
docker build -t teachthisrepo .
docker run -p 3001:3001 teachthisrepo
```

## Optional: `@jehanpatel/free-tier-cascade`

By default, `server/llm.ts` uses a built-in `fetch` adapter targeting OpenAI-compatible `/chat/completions` endpoints (no GitHub Packages auth required). To opt in to `@jehanpatel/free-tier-cascade`:

1. Copy `.npmrc.example` to `.npmrc` (never commit `.npmrc` or tokens):
   ```ini
   @jehanpatel:registry=https://npm.pkg.github.com
   //npm.pkg.github.com/:_authToken=${GITHUB_PACKAGES_TOKEN}
   ```
2. Set `GITHUB_PACKAGES_TOKEN` in your environment and install as an optional dependency:
   ```bash
   npm install --save-optional @jehanpatel/free-tier-cascade
   ```
3. Set `FREE_TIER_CASCADE_PACKAGE=@jehanpatel/free-tier-cascade` in `.env` (or your host's environment variables) and restart. The **ProviderBadge** in the header will show `cascade` mode automatically.

## Available npm Scripts

- `npm run dev` — Run backend API and Vite dev server together
- `npm run dev:server` — Run only the backend (`tsx watch server/index.ts`)
- `npm run dev:web` — Run only the Vite dev client (`web/`)
- `npm run typecheck` — Typecheck both `server/` and `web/`
- `npm run build` — Build frontend (`web/dist/`) and compile server (`dist-server/`)
- `npm start` — Run the compiled single-process production server
