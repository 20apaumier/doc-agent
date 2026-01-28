import { Dirent, promises as fs } from "fs";
import path from "path";
import { readFileLimited, toPosix } from "../utils/fs";

export type RepoFile = {
  path: string;
  content: string;
};

export type RepoSnapshot = {
  readme: string | null;
  files: RepoFile[];
  treeSummary: string;
  detectedStack: string[];
  keyFiles: string[];
};

const EXCLUDE_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  "build",
  "vendor",
  ".venv",
  ".next",
  ".cache",
  "target",
]);

const TOP_DIRS = ["src", "app", "server", "api", "backend", "frontend"];
const KEY_FILE_PATTERNS = [
  /^main\./i,
  /^index\./i,
  /^app\./i,
  /^program\.cs$/i,
  /^server\./i,
  /^routes\./i,
];

const CONFIG_FILES = [
  "package.json",
  "requirements.txt",
  "pyproject.toml",
  "pom.xml",
  "build.gradle",
  "Dockerfile",
  "docker-compose.yml",
  "docker-compose.yaml",
  "terraform",
];

async function walkDir(root: string, maxFiles: number): Promise<string[]> {
  const results: string[] = [];
  const queue: string[] = [root];

  while (queue.length && results.length < maxFiles * 5) {
    const current = queue.shift();
    if (!current) break;
    let entries: Dirent[] = [];
    try {
      entries = await fs.readdir(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (EXCLUDE_DIRS.has(entry.name)) continue;
        queue.push(fullPath);
      } else if (entry.isFile()) {
        results.push(fullPath);
        if (results.length >= maxFiles * 5) break;
      }
    }
  }
  return results;
}

function rankFile(filePath: string, repoRoot: string): number {
  const rel = toPosix(path.relative(repoRoot, filePath));
  const base = path.basename(filePath);
  if (CONFIG_FILES.includes(base)) return 100;
  if (KEY_FILE_PATTERNS.some((re) => re.test(base))) return 90;
  if (TOP_DIRS.some((d) => rel.startsWith(`${d}/`))) return 80;
  if (rel.startsWith("docs/")) return 60;
  return 10;
}

async function detectStack(repoRoot: string): Promise<string[]> {
  const hits: string[] = [];
  const files = [
    "package.json",
    "requirements.txt",
    "pyproject.toml",
    "pom.xml",
    "build.gradle",
  ];
  for (const file of files) {
    const fullPath = path.join(repoRoot, file);
    try {
      await fs.access(fullPath);
    } catch {
      continue;
    }
    if (file === "package.json") hits.push("Node.js");
    if (file === "requirements.txt" || file === "pyproject.toml") hits.push("Python");
    if (file === "pom.xml" || file === "build.gradle") hits.push("Java");
  }
  return hits;
}

async function readReadme(repoRoot: string): Promise<string | null> {
  const candidates = ["README.md", "README.MD", "README"];
  for (const name of candidates) {
    const fullPath = path.join(repoRoot, name);
    const content = await readFileLimited(fullPath, 200_000);
    if (content) return content;
  }
  return null;
}

export async function buildRepoSnapshot(
  repoRoot: string,
  maxFiles: number,
  maxBytesPerFile: number,
  totalCharsLimit: number,
): Promise<RepoSnapshot> {
  const readme = await readReadme(repoRoot);
  const allFiles = await walkDir(repoRoot, maxFiles);
  const ranked = allFiles
    .map((filePath) => ({
      filePath,
      score: rankFile(filePath, repoRoot),
    }))
    .sort((a, b) => b.score - a.score);

  const selected: RepoFile[] = [];
  const keyFiles: string[] = [];
  let totalChars = 0;

  for (const item of ranked) {
    if (selected.length >= maxFiles) break;
    const content = await readFileLimited(item.filePath, maxBytesPerFile);
    if (!content) continue;
    const rel = toPosix(path.relative(repoRoot, item.filePath));
    if (totalChars + content.length > totalCharsLimit) break;
    selected.push({ path: rel, content });
    keyFiles.push(rel);
    totalChars += content.length;
  }

  const treeSummary = selected
    .slice(0, 40)
    .map((file) => `- ${file.path}`)
    .join("\n");

  return {
    readme,
    files: selected,
    treeSummary,
    detectedStack: await detectStack(repoRoot),
    keyFiles,
  };
}
