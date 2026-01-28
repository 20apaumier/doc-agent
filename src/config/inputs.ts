import * as core from "@actions/core";

export type Inputs = {
  publishDir: string;
  prBackfillLimit: number;
  docsTitle: string;
  includeLabels: string[];
  excludeLabels: string[];
  aiEnabled: boolean;
  aiProvider: string;
  aiModel: string;
  aiMaxFiles: number;
  aiTemperature: number;
  failOnAiError: boolean;
};

function parseBool(value: string | undefined, defaultValue: boolean): boolean {
  if (!value) return defaultValue;
  return value.toLowerCase() === "true";
}

function parseNumber(value: string | undefined, defaultValue: number): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : defaultValue;
}

function parseCsv(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function getInput(name: string, fallback: string): string {
  const viaCore = core.getInput(name);
  if (viaCore) return viaCore;
  const envKey = `INPUT_${name.replace(/ /g, "_").toUpperCase()}`;
  return process.env[envKey] || fallback;
}

export function getInputsFromArgs(argv: string[]): Partial<Inputs> {
  const inputs: Partial<Inputs> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const value = argv[i + 1];
    if (!value || value.startsWith("--")) continue;
    switch (key) {
      case "publish-dir":
        inputs.publishDir = value;
        break;
      case "pr-backfill-limit":
        inputs.prBackfillLimit = Number(value);
        break;
      case "docs-title":
        inputs.docsTitle = value;
        break;
      case "include-labels":
        inputs.includeLabels = parseCsv(value);
        break;
      case "exclude-labels":
        inputs.excludeLabels = parseCsv(value);
        break;
      case "ai-enabled":
        inputs.aiEnabled = parseBool(value, true);
        break;
      case "ai-provider":
        inputs.aiProvider = value;
        break;
      case "ai-model":
        inputs.aiModel = value;
        break;
      case "ai-max-files":
        inputs.aiMaxFiles = Number(value);
        break;
      case "ai-temperature":
        inputs.aiTemperature = Number(value);
        break;
      case "fail-on-ai-error":
        inputs.failOnAiError = parseBool(value, false);
        break;
      default:
        break;
    }
  }
  return inputs;
}

export function getInputs(argv: string[]): Inputs {
  const fromArgs = getInputsFromArgs(argv);

  const publishDir = fromArgs.publishDir ?? getInput("publish_dir", "site");
  const prBackfillLimit =
    fromArgs.prBackfillLimit ?? parseNumber(getInput("pr_backfill_limit", "200"), 200);
  const docsTitle = fromArgs.docsTitle ?? getInput("docs_title", "Docs");
  const includeLabels = fromArgs.includeLabels ?? parseCsv(getInput("include_labels", ""));
  const excludeLabels = fromArgs.excludeLabels ?? parseCsv(getInput("exclude_labels", ""));
  const aiEnabled = fromArgs.aiEnabled ?? parseBool(getInput("ai_enabled", "true"), true);
  const aiProvider = fromArgs.aiProvider ?? getInput("ai_provider", "openai");
  const aiModel = fromArgs.aiModel ?? getInput("ai_model", "gpt-4.1-mini");
  const aiMaxFiles = fromArgs.aiMaxFiles ?? parseNumber(getInput("ai_max_files", "80"), 80);
  const aiTemperature = fromArgs.aiTemperature ?? parseNumber(getInput("ai_temperature", "0.2"), 0.2);
  const failOnAiError =
    fromArgs.failOnAiError ?? parseBool(getInput("fail_on_ai_error", "false"), false);

  return {
    publishDir,
    prBackfillLimit,
    docsTitle,
    includeLabels,
    excludeLabels,
    aiEnabled,
    aiProvider,
    aiModel,
    aiMaxFiles,
    aiTemperature,
    failOnAiError,
  };
}
