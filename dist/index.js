"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const core = __importStar(require("@actions/core"));
const path_1 = __importDefault(require("path"));
const fs_1 = require("fs");
const inputs_1 = require("./config/inputs");
const repo_1 = require("./analyze/repo");
const openai_1 = require("./ai/openai");
const markdown_1 = require("./render/markdown");
const prs_1 = require("./github/prs");
const fs_2 = require("./utils/fs");
const hash_1 = require("./utils/hash");
const MAX_BYTES_PER_FILE = 50_000;
const TOTAL_CHARS_LIMIT = 200_000;
async function fetchJson(url) {
    try {
        const response = await fetch(url, { headers: { "User-Agent": "doc-agent" } });
        if (!response.ok)
            return null;
        return (await response.json());
    }
    catch {
        return null;
    }
}
async function readTemplate(actionPath) {
    const templatePath = path_1.default.join(actionPath, "templates", "mkdocs", "mkdocs.yml");
    return await fs_1.promises.readFile(templatePath, "utf8");
}
function buildPrompt(snapshot) {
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
function mergePullRequests(existing, incoming) {
    const map = new Map();
    for (const pr of existing)
        map.set(pr.number, pr);
    for (const pr of incoming)
        map.set(pr.number, pr);
    return Array.from(map.values()).sort((a, b) => (a.mergedAt > b.mergedAt ? -1 : 1));
}
async function loadRemoteState(baseUrl) {
    return await fetchJson(`${baseUrl}/data/state.json`);
}
async function loadRemotePullRequests(baseUrl) {
    return await fetchJson(`${baseUrl}/data/prs.json`);
}
async function loadRemoteOverview(baseUrl) {
    return await fetchJson(`${baseUrl}/data/ai_project_overview.json`);
}
async function ensureDir(dirPath) {
    await fs_1.promises.mkdir(dirPath, { recursive: true });
}
async function main() {
    const inputs = (0, inputs_1.getInputs)(process.argv.slice(2));
    const workspace = process.env.GITHUB_WORKSPACE || process.cwd();
    const actionPath = process.env.GITHUB_ACTION_PATH || path_1.default.resolve(__dirname, "..");
    const token = process.env.GITHUB_TOKEN;
    if (!token) {
        throw new Error("GITHUB_TOKEN is required");
    }
    const { owner, repo } = (0, prs_1.getRepoInfo)();
    const baseUrl = await (0, prs_1.getPagesBaseUrl)(token, owner, repo);
    const siteSrc = path_1.default.join(workspace, "site_src");
    const siteDocs = path_1.default.join(siteSrc, "docs");
    const publishDir = path_1.default.join(workspace, inputs.publishDir);
    await ensureDir(siteSrc);
    await ensureDir(siteDocs);
    await ensureDir(publishDir);
    await ensureDir(path_1.default.join(siteDocs, "updates"));
    const previousState = await loadRemoteState(baseUrl);
    const previousPrs = (await loadRemotePullRequests(baseUrl)) || [];
    const since = previousState?.lastMergedAt || null;
    const backfilled = Boolean(previousState?.backfilled);
    const prLimit = backfilled ? inputs.prBackfillLimit : inputs.prBackfillLimit;
    const mergedPrs = await (0, prs_1.listMergedPullRequests)({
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
    const state = {
        lastRunAt: new Date().toISOString(),
        lastMergedAt,
        backfilled: true,
    };
    const readmePath = path_1.default.join(siteDocs, "readme.md");
    const repoSnapshot = await (0, repo_1.buildRepoSnapshot)(workspace, inputs.aiMaxFiles, MAX_BYTES_PER_FILE, TOTAL_CHARS_LIMIT);
    const readmeContent = repoSnapshot.readme || "# README\n\nNo README found in this repository.";
    await (0, fs_2.writeFileEnsured)(readmePath, readmeContent);
    let overview = null;
    if (inputs.aiEnabled) {
        const cached = await loadRemoteOverview(baseUrl);
        const hashSource = [repoSnapshot.readme || "", ...repoSnapshot.files.map((f) => `${f.path}:${f.content}`)].join("\n");
        const hash = (0, hash_1.sha256)(hashSource);
        if (cached && cached.hash === hash) {
            overview = cached.overview;
            await (0, fs_2.writeFileEnsured)(path_1.default.join(publishDir, "data", "ai_project_overview.json"), JSON.stringify(cached, null, 2));
        }
        else if (inputs.aiProvider === "openai") {
            const apiKey = process.env.OPENAI_API_KEY;
            if (!apiKey) {
                if (inputs.failOnAiError)
                    throw new Error("OPENAI_API_KEY is required for AI generation");
            }
            else {
                try {
                    overview = await (0, openai_1.callOpenAi)({
                        model: inputs.aiModel,
                        temperature: inputs.aiTemperature,
                        apiKey,
                        prompt: buildPrompt(repoSnapshot),
                    });
                }
                catch (error) {
                    if (inputs.failOnAiError)
                        throw error;
                }
            }
            if (overview) {
                const cachedOverview = { hash, overview };
                await (0, fs_2.writeFileEnsured)(path_1.default.join(publishDir, "data", "ai_project_overview.json"), JSON.stringify(cachedOverview, null, 2));
            }
        }
    }
    await (0, fs_2.writeFileEnsured)(path_1.default.join(siteDocs, "index.md"), (0, markdown_1.renderOverview)(overview));
    await (0, fs_2.writeFileEnsured)(path_1.default.join(siteDocs, "updates", "index.md"), (0, markdown_1.renderUpdatesByDate)(combinedPrs));
    await (0, fs_2.writeFileEnsured)(path_1.default.join(siteDocs, "updates", "by-label.md"), (0, markdown_1.renderUpdatesByLabel)(combinedPrs));
    const metaContent = [
        "# Meta",
        `Generated at: ${new Date().toISOString()}`,
        `Repository: ${owner}/${repo}`,
        "Action: doc-agent",
        `Pages base URL: ${baseUrl}`,
    ].join("\n\n");
    await (0, fs_2.writeFileEnsured)(path_1.default.join(siteDocs, "meta.md"), metaContent);
    await (0, fs_2.writeFileEnsured)(path_1.default.join(publishDir, "data", "state.json"), JSON.stringify(state, null, 2));
    await (0, fs_2.writeFileEnsured)(path_1.default.join(publishDir, "data", "prs.json"), JSON.stringify(combinedPrs, null, 2));
    const mkdocsTemplate = await readTemplate(actionPath);
    const siteDirRel = path_1.default.relative(siteSrc, publishDir).split(path_1.default.sep).join("/");
    const mkdocsConfig = mkdocsTemplate
        .replace("{{SITE_NAME}}", inputs.docsTitle)
        .replace("{{SITE_DIR}}", siteDirRel || "../site");
    await (0, fs_2.writeFileEnsured)(path_1.default.join(siteSrc, "mkdocs.yml"), mkdocsConfig);
    const mkdocsTarget = path_1.default.join(siteSrc, "mkdocs.yml");
    const mkdocsCommand = `mkdocs build -f "${mkdocsTarget}"`;
    core.info(`Running: ${mkdocsCommand}`);
    const { execSync } = await Promise.resolve().then(() => __importStar(require("child_process")));
    execSync(mkdocsCommand, { stdio: "inherit" });
    core.info("Documentation site generated successfully.");
}
main().catch((error) => {
    core.setFailed(error instanceof Error ? error.message : String(error));
});
