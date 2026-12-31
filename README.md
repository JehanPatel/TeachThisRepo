# TeachThisRepo

A local-first, zero-database web app that ingests any public GitHub repository URL in **one HTTP request** and turns it into an interactive, guided crash course — teaching how the repo works, what tools it uses (and why), and the exact order to read the code.

## Features

- **Zero database:** Courses and progress are cached in browser `localStorage`, with one-click export to standalone `.html` or `.md`.
- **1-request tarball ingestion (`server/github.ts`):** Fetches `https://api.github.com/repos/{owner}/{repo}/tarball/{ref}` once, unpacks in memory, and filters out noise (`node_modules`, `.git`, lockfiles, binaries, minified bundles, oversized files).
- **Zero-token deterministic pass (`server/analyze.ts`):** Extracts manifests, dependencies, scripts, languages, and entry points before calling any LLM.
- **Difficulty Dial:** Re-level explanations between **Beginner**, **Builder**, and **Architect** without re-downloading the repository (`POST /api/relevel`).
- **Interactive Views:** Reading Tour (arrow keys + line-numbered snippets), Stack X-Ray (core/glue/tooling + what was skipped), Execution Trace (input → transform → output), Active Recall quiz + mini-challenge, and a 3-file Rebuild Smaller checklist.
- **Optional `free-tier-cascade` backend:** Works immediately with zero GitHub Packages auth via the built-in direct `fetch` adapter, or automatically uses `@<username>/free-tier-cascade` if installed.

## Quick Start (Windows / macOS / Linux)

1. Install dependencies (no GitHub Packages token required):
   ```powershell
   npm install
   ```

2. Copy `.env.example` to `.env` and add at least one free-tier API key:
   ```powershell
   Copy-Item .env.example .env
   ```
   Supported keys (tried in order, with automatic failover on `429`/`503`):
   - `GEMINI_API_KEY`
   - `GROQ_API_KEY`
   - `CEREBRAS_API_KEY`
   - `OPENROUTER_API_KEY`
   - `MISTRAL_API_KEY`

3. Start both server (`http://localhost:3001`) and web client (`http://localhost:5173`):
   ```powershell
   npm run dev
   ```
   On Windows, you can also double-click `start.bat`.

## Optional: Wire Up `@<username>/free-tier-cascade`

By default, `server/llm.ts` uses a built-in `fetch` adapter targeting OpenAI-compatible `/chat/completions` endpoints. To opt in to `@<username>/free-tier-cascade` from GitHub Packages:

1. Copy `.npmrc.example` to `.npmrc` and replace `<username>` with your lowercase GitHub username:
   ```ini
   @<username>:registry=https://npm.pkg.github.com
   //npm.pkg.github.com/:_authToken=${GITHUB_PACKAGES_TOKEN}
   ```
2. Set `GITHUB_PACKAGES_TOKEN` in your shell environment (never commit tokens or `.npmrc`).
3. Install the package as an optional dependency:
   ```powershell
   npm install --save-optional @<username>/free-tier-cascade
   ```
4. Set `FREE_TIER_CASCADE_PACKAGE=@<username>/free-tier-cascade` in `.env`.
5. Restart `npm run dev` — the **ProviderBadge** in the header will show `cascade` mode automatically.

## Scripts

- `npm run dev` — Run backend API and Vite dev server concurrently
- `npm run dev:server` — Run only the Hono backend (`tsx watch server/index.ts`)
- `npm run dev:web` — Run only the Vite client (`web/`)
- `npm run typecheck` — Typecheck both `server/` and `web/`
- `npm run build` — Build both the frontend (`web/dist/`) and compiled server (`dist-server/`)
- `npm start` — Run the single-process production server serving both `/api/*` and `web/dist/`

## Production Deployment

### Single-process Node.js
```powershell
npm ci
npm run build
npm start
```
The server automatically serves `web/dist/` and `/api/*` on `http://localhost:3001` (override with `PORT`).

### Docker
```bash
docker build -t teachthisrepo .
docker run -p 3001:3001 teachthisrepo
```
API keys can be entered directly in the browser UI (**API Keys** button, saved in `localStorage`) — no server-side secrets required.
