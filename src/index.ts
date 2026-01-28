import * as core from "@actions/core";
import path from "path";
import { promises as fs } from "fs";
import { getInputs } from "./config/inputs";
import { buildRepoSnapshot } from "./analyze/repo";
import { callOpenAi, AiOverview } from "./ai/openai";
import { renderOverview, renderUpdatesByDate, renderUpdatesByLabel } from "./render/markdown";
import { getRepoInfo, getPagesBaseUrl, listMergedPullRequests, PullRequestInfo } from "./github/prs";
import { writeFileEnsured } from "./utils/fs";
import { sha256 } from "./utils/hash";

const MAX_BYTES_PER_FILE = 50_000;
const TOTAL_CHARS_LIMIT = 200_000;

type StateFile = {
  lastRunAt: string;
  lastMergedAt: string | null;
  backfilled: boolean;
};

type CachedOverview = {
  hash: string;
  overview: AiOverview;
};

async function fetchJson<T>(url: string): Promise<T | null> {
  try {
    const response = await fetch(url, { headers: { "User-Agent": "doc-agent" } });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

async function readTemplate(actionPath: string): Promise<string> {
  const templatePath = path.join(actionPath, "templates", "mkdocs", "mkdocs.yml");
  return await fs.readFile(templatePath, "utf8");
}

function buildPrompt(snapshot: Awaited<ReturnType<typeof buildRepoSnapshot>>): string {
  const filesSection = snapshot.files
    .map((file) => `FILE: ${file.path}\n${file.content}`)
    .join("\n\n");

  return [
    "Generate a concise project overview. Return strict JSON with keys:",
    "project_summary, architecture (array of {component, purpose}), key_flows (array), how_to_run (array), where_to_start (array), gotchas (array).",
    "Do not include markdown or extra keys.",
    "\nREADME:\n" + (snapshot.readme || "(no readme found)"),
    "\nDetected stack: " + (snapshot.detectedStack.join(", ") || "unknown"),
    "\nKey files:\n" + snapshot.treeSummary,
    "\nSelected file contents:\n" + filesSection,
  ].join("\n");
}

function mergePullRequests(existing: PullRequestInfo[], incoming: PullRequestInfo[]): PullRequestInfo[] {
  const map = new Map<number, PullRequestInfo>();
  for (const pr of existing) map.set(pr.number, pr);
  for (const pr of incoming) map.set(pr.number, pr);
  return Array.from(map.values()).sort((a, b) => (a.mergedAt > b.mergedAt ? -1 : 1));
}

async function loadRemoteState(baseUrl: string): Promise<StateFile | null> {
  return await fetchJson<StateFile>(`${baseUrl}/data/state.json`);
}

async function loadRemotePullRequests(baseUrl: string): Promise<PullRequestInfo[] | null> {
  return await fetchJson<PullRequestInfo[]>(`${baseUrl}/data/prs.json`);
}

async function loadRemoteOverview(baseUrl: string): Promise<CachedOverview | null> {
  return await fetchJson<CachedOverview>(`${baseUrl}/data/ai_project_overview.json`);
}

async function ensureDir(dirPath: string) {
  await fs.mkdir(dirPath, { recursive: true });
}

async function main() {
  const inputs = getInputs(process.argv.slice(2));
  const workspace = process.env.GITHUB_WORKSPACE || process.cwd();
  const actionPath = process.env.GITHUB_ACTION_PATH || path.resolve(__dirname, "..");
  const token = process.env.GITHUB_TOKEN;

  if (!token) {
    throw new Error("GITHUB_TOKEN is required");
  }

  const { owner, repo } = getRepoInfo();
  const baseUrl = await getPagesBaseUrl(token, owner, repo);

  const siteSrc = path.join(workspace, "site_src");
  const siteDocs = path.join(siteSrc, "docs");
  const publishDir = path.join(workspace, inputs.publishDir);

  await ensureDir(siteSrc);
  await ensureDir(siteDocs);
  await ensureDir(publishDir);
  await ensureDir(path.join(siteDocs, "updates"));

  const previousState = await loadRemoteState(baseUrl);
  const previousPrs = (await loadRemotePullRequests(baseUrl)) || [];

  const since = previousState?.lastMergedAt || null;
  const backfilled = Boolean(previousState?.backfilled);

  const prLimit = backfilled ? inputs.prBackfillLimit : inputs.prBackfillLimit;
  const mergedPrs = await listMergedPullRequests({
    token,
    owner,
    repo,
    limit: prLimit,
    since,
    includeLabels: inputs.includeLabels,
    excludeLabels: inputs.excludeLabels,
  });

  const combinedPrs = mergePullRequests(previousPrs, mergedPrs);
  const lastMergedAt = combinedPrs.length ? combinedPrs[0].mergedAt : previousState?.lastMergedAt || null;

  const state: StateFile = {
    lastRunAt: new Date().toISOString(),
    lastMergedAt,
    backfilled: true,
  };

  const readmePath = path.join(siteDocs, "readme.md");
  const repoSnapshot = await buildRepoSnapshot(workspace, inputs.aiMaxFiles, MAX_BYTES_PER_FILE, TOTAL_CHARS_LIMIT);
  const readmeContent = repoSnapshot.readme || "# README\n\nNo README found in this repository.";
  await writeFileEnsured(readmePath, readmeContent);

  let overview: AiOverview | null = null;
  if (inputs.aiEnabled) {
    const cached = await loadRemoteOverview(baseUrl);
    const hashSource = [repoSnapshot.readme || "", ...repoSnapshot.files.map((f) => `${f.path}:${f.content}`)].join("\n");
    const hash = sha256(hashSource);

    if (cached && cached.hash === hash) {
      overview = cached.overview;
      await writeFileEnsured(
        path.join(publishDir, "data", "ai_project_overview.json"),
        JSON.stringify(cached, null, 2),
      );
    } else if (inputs.aiProvider === "openai") {
      const apiKey = process.env.OPENAI_API_KEY;
      if (!apiKey) {
        if (inputs.failOnAiError) throw new Error("OPENAI_API_KEY is required for AI generation");
      } else {
        try {
          overview = await callOpenAi({
            model: inputs.aiModel,
            temperature: inputs.aiTemperature,
            apiKey,
            prompt: buildPrompt(repoSnapshot),
          });
        } catch (error) {
          if (inputs.failOnAiError) throw error;
        }
      }

      if (overview) {
        const cachedOverview: CachedOverview = { hash, overview };
        await writeFileEnsured(
          path.join(publishDir, "data", "ai_project_overview.json"),
          JSON.stringify(cachedOverview, null, 2),
        );
      }
    }
  }

  await writeFileEnsured(path.join(siteDocs, "index.md"), renderOverview(overview));
  await writeFileEnsured(path.join(siteDocs, "updates", "index.md"), renderUpdatesByDate(combinedPrs));
  await writeFileEnsured(path.join(siteDocs, "updates", "by-label.md"), renderUpdatesByLabel(combinedPrs));

  const metaContent = [
    "# Meta",
    `Generated at: ${new Date().toISOString()}`,
    `Repository: ${owner}/${repo}`,
    "Action: doc-agent",
    `Pages base URL: ${baseUrl}`,
  ].join("\n\n");
  await writeFileEnsured(path.join(siteDocs, "meta.md"), metaContent);

  await writeFileEnsured(path.join(publishDir, "data", "state.json"), JSON.stringify(state, null, 2));
  await writeFileEnsured(path.join(publishDir, "data", "prs.json"), JSON.stringify(combinedPrs, null, 2));

  const mkdocsTemplate = await readTemplate(actionPath);
  const siteDirRel = path.relative(siteSrc, publishDir).split(path.sep).join("/");
  const mkdocsConfig = mkdocsTemplate
    .replace("{{SITE_NAME}}", inputs.docsTitle)
    .replace("{{SITE_DIR}}", siteDirRel || "../site");
  await writeFileEnsured(path.join(siteSrc, "mkdocs.yml"), mkdocsConfig);

  const mkdocsTarget = path.join(siteSrc, "mkdocs.yml");
  const mkdocsCommand = `mkdocs build -f "${mkdocsTarget}"`;

  core.info(`Running: ${mkdocsCommand}`);
  const { execSync } = await import("child_process");
  execSync(mkdocsCommand, { stdio: "inherit" });

  core.info("Documentation site generated successfully.");
}

main().catch((error) => {
  core.setFailed(error instanceof Error ? error.message : String(error));
});
