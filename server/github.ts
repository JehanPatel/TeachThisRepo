import { gunzipSync } from "node:zlib";
import type { RepoFile, RepoRef } from "./types.js";

const IGNORED_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  "out",
  "vendor",
  ".next",
  ".nuxt",
  ".svelte-kit",
  ".cache",
  "coverage",
  "__pycache__",
  ".venv",
  "venv",
  "target",
  ".idea",
  ".vscode",
]);

const IGNORED_FILES = new Set([
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "bun.lockb",
  "cargo.lock",
  "poetry.lock",
  "uv.lock",
  "go.sum",
  "composer.lock",
  "gemfile.lock",
]);

const IGNORED_EXTS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".svg",
  ".ico",
  ".bmp",
  ".tiff",
  ".pdf",
  ".zip",
  ".tar",
  ".gz",
  ".bz2",
  ".7z",
  ".rar",
  ".woff",
  ".woff2",
  ".ttf",
  ".otf",
  ".eot",
  ".mp3",
  ".mp4",
  ".wav",
  ".ogg",
  ".mov",
  ".avi",
  ".webm",
  ".exe",
  ".dll",
  ".so",
  ".dylib",
  ".bin",
  ".wasm",
  ".pyc",
  ".class",
  ".jar",
  ".map",
  ".db",
  ".sqlite",
  ".sqlite3",
  ".lock",
  ".snap",
]);

const MAX_FILE_BYTES = 120_000;
const MAX_KEPT_FILES = 250;

export function parseGitHubUrl(rawUrl: string): RepoRef {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error("Please enter a public GitHub repository URL.");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed.startsWith("http") ? trimmed : `https://${trimmed}`);
  } catch {
    throw new Error("Invalid URL format. Example: https://github.com/owner/repo");
  }

  const host = parsed.hostname.toLowerCase();
  if (host !== "github.com" && host !== "www.github.com") {
    throw new Error("Only public github.com repository URLs are supported.");
  }

  const segments = parsed.pathname.split("/").filter(Boolean);
  if (segments.length < 2) {
    throw new Error("URL must include both owner and repository name (e.g. https://github.com/owner/repo).");
  }

  const owner = segments[0];
  const repo = segments[1].replace(/\.git$/i, "");
  let branch: string | undefined;

  if (segments[2] === "tree" && segments.length >= 4) {
    branch = decodeURIComponent(segments.slice(3).join("/"));
  }

  const canonicalUrl = branch
    ? `https://github.com/${owner}/${repo}/tree/${encodeURIComponent(branch)}`
    : `https://github.com/${owner}/${repo}`;

  return { owner, repo, branch, url: canonicalUrl };
}

function getExt(path: string): string {
  const lower = path.toLowerCase();
  const base = lower.slice(lower.lastIndexOf("/") + 1);
  const dot = base.lastIndexOf(".");
  if (dot <= 0) return "";
  return base.slice(dot);
}

function shouldIgnorePath(path: string): boolean {
  const parts = path.split("/").filter(Boolean);
  if (parts.length === 0) return true;

  for (let i = 0; i < parts.length - 1; i++) {
    if (IGNORED_DIRS.has(parts[i].toLowerCase())) {
      return true;
    }
  }

  const fileName = parts[parts.length - 1].toLowerCase();
  if (IGNORED_FILES.has(fileName)) return true;
  if (fileName.endsWith(".min.js") || fileName.endsWith(".min.css") || fileName.endsWith(".bundle.js")) {
    return true;
  }

  const ext = getExt(fileName);
  if (ext && IGNORED_EXTS.has(ext)) return true;

  return false;
}

function isBinaryBuffer(buf: Buffer): boolean {
  const checkLen = Math.min(buf.length, 4096);
  for (let i = 0; i < checkLen; i++) {
    if (buf[i] === 0) return true;
  }
  return false;
}

function readTarString(buf: Buffer, offset: number, length: number): string {
  const slice = buf.subarray(offset, offset + length);
  const nulIdx = slice.indexOf(0);
  const clean = nulIdx >= 0 ? slice.subarray(0, nulIdx) : slice;
  return clean.toString("utf8").trim();
}

function readTarOctal(buf: Buffer, offset: number, length: number): number {
  const raw = readTarString(buf, offset, length);
  if (!raw) return 0;
  const parsed = Number.parseInt(raw, 8);
  return Number.isFinite(parsed) ? parsed : 0;
}

function parsePaxHeaders(data: Buffer): Record<string, string> {
  const headers: Record<string, string> = {};
  let pos = 0;
  const text = data.toString("utf8");

  while (pos < text.length) {
    const spaceIdx = text.indexOf(" ", pos);
    if (spaceIdx === -1) break;
    const len = Number.parseInt(text.slice(pos, spaceIdx), 10);
    if (!Number.isFinite(len) || len <= 0) break;
    const record = text.slice(spaceIdx + 1, pos + len);
    const eqIdx = record.indexOf("=");
    if (eqIdx > 0) {
      const key = record.slice(0, eqIdx);
      const val = record.slice(eqIdx + 1).replace(/\n$/, "");
      headers[key] = val;
    }
    pos += len;
  }
  return headers;
}

export interface IngestedArchive {
  ref: RepoRef;
  branchUsed: string;
  files: RepoFile[];
  totalFilesScanned: number;
  droppedNoiseCount: number;
}

export async function fetchAndUnpackRepo(rawUrl: string): Promise<IngestedArchive> {
  const ref = parseGitHubUrl(rawUrl);
  const branchSegment = ref.branch ? `/${encodeURIComponent(ref.branch)}` : "";
  const apiUrl = `https://api.github.com/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}/tarball${branchSegment}`;

  const headers: Record<string, string> = {
    "User-Agent": "TeachThisRepo/0.1.0",
    Accept: "application/vnd.github+json",
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  let response: Response;
  try {
    response = await fetch(apiUrl, {
      headers,
      redirect: "follow",
      signal: AbortSignal.timeout(60_000),
    });
  } catch (err) {
    if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
      throw new Error(
        `GitHub download timed out after 60s for ${ref.owner}/${ref.repo}. Try again or check your connection.`
      );
    }
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Network error fetching GitHub tarball: ${msg}`);
  }

  if (response.status === 404) {
    throw new Error(
      `Repository not found or is private: ${ref.owner}/${ref.repo}${ref.branch ? ` (branch: ${ref.branch})` : ""}.`
    );
  }
  if (response.status === 403) {
    throw new Error(
      "GitHub rate limit reached or access forbidden. Try again later or set GITHUB_TOKEN in .env."
    );
  }
  if (!response.ok) {
    throw new Error(`GitHub returned HTTP ${response.status} while downloading the repository archive.`);
  }

  let arrayBuffer: ArrayBuffer;
  try {
    arrayBuffer = await response.arrayBuffer();
  } catch (err) {
    if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
      throw new Error(
        `GitHub download timed out after 60s while downloading archive body for ${ref.owner}/${ref.repo}.`
      );
    }
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed while downloading GitHub archive: ${msg}`);
  }
  const gzBuffer = Buffer.from(arrayBuffer);

  let tarBuffer: Buffer;
  try {
    tarBuffer = gunzipSync(gzBuffer);
  } catch {
    throw new Error("Failed to decompress repository tarball. Ensure the target repo is valid.");
  }

  const files: RepoFile[] = [];
  let totalFilesScanned = 0;
  let droppedNoiseCount = 0;
  let offset = 0;
  let paxPath: string | null = null;
  let gnuLongPath: string | null = null;

  while (offset + 512 <= tarBuffer.length) {
    const header = tarBuffer.subarray(offset, offset + 512);
    // Check for empty end-of-archive blocks
    if (header.every((b) => b === 0)) {
      break;
    }

    const size = readTarOctal(header, 124, 12);
    const typeFlag = String.fromCharCode(header[156] || 48);
    const nameField = readTarString(header, 0, 100);
    const prefixField = readTarString(header, 345, 155);

    offset += 512;
    const dataEnd = offset + size;
    const blockEnd = offset + Math.ceil(size / 512) * 512;
    if (blockEnd > tarBuffer.length) {
      break;
    }

    const dataSlice = tarBuffer.subarray(offset, dataEnd);
    offset = blockEnd;

    if (typeFlag === "x") {
      const pax = parsePaxHeaders(dataSlice);
      if (pax.path) paxPath = pax.path;
      continue;
    }

    if (typeFlag === "L") {
      gnuLongPath = dataSlice.toString("utf8").replace(/\0.*$/, "");
      continue;
    }

    // Only process regular files ("0" or "\0")
    if (typeFlag !== "0" && typeFlag !== "\0") {
      paxPath = null;
      gnuLongPath = null;
      continue;
    }

    const rawPath = paxPath || gnuLongPath || (prefixField ? `${prefixField}/${nameField}` : nameField);
    paxPath = null;
    gnuLongPath = null;

    // Strip GitHub's top-level "<owner>-<repo>-<sha>/" folder
    const slashIdx = rawPath.indexOf("/");
    const relativePath = slashIdx >= 0 ? rawPath.slice(slashIdx + 1) : rawPath;
    if (!relativePath) continue;

    totalFilesScanned++;

    if (size > MAX_FILE_BYTES || shouldIgnorePath(relativePath) || isBinaryBuffer(dataSlice)) {
      droppedNoiseCount++;
      continue;
    }

    if (files.length >= MAX_KEPT_FILES) {
      droppedNoiseCount++;
      continue;
    }

    files.push({
      path: relativePath,
      content: dataSlice.toString("utf8"),
      size,
    });
  }

  return {
    ref,
    branchUsed: ref.branch || "default",
    files,
    totalFilesScanned,
    droppedNoiseCount,
  };
}
