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
Object.defineProperty(exports, "__esModule", { value: true });
exports.getInputsFromArgs = getInputsFromArgs;
exports.getInputs = getInputs;
const core = __importStar(require("@actions/core"));
function parseBool(value, defaultValue) {
    if (!value)
        return defaultValue;
    return value.toLowerCase() === "true";
}
function parseNumber(value, defaultValue) {
    const num = Number(value);
    return Number.isFinite(num) ? num : defaultValue;
}
function parseCsv(value) {
    if (!value)
        return [];
    return value
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
}
function getInput(name, fallback) {
    const viaCore = core.getInput(name);
    if (viaCore)
        return viaCore;
    const envKey = `INPUT_${name.replace(/ /g, "_").toUpperCase()}`;
    return process.env[envKey] || fallback;
}
function getInputsFromArgs(argv) {
    const inputs = {};
    for (let i = 0; i < argv.length; i += 1) {
        const token = argv[i];
        if (!token.startsWith("--"))
            continue;
        const key = token.slice(2);
        const value = argv[i + 1];
        if (!value || value.startsWith("--"))
            continue;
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
function getInputs(argv) {
    const fromArgs = getInputsFromArgs(argv);
    const publishDir = fromArgs.publishDir ?? getInput("publish_dir", "site");
    const prBackfillLimit = fromArgs.prBackfillLimit ?? parseNumber(getInput("pr_backfill_limit", "200"), 200);
    const docsTitle = fromArgs.docsTitle ?? getInput("docs_title", "Docs");
    const includeLabels = fromArgs.includeLabels ?? parseCsv(getInput("include_labels", ""));
    const excludeLabels = fromArgs.excludeLabels ?? parseCsv(getInput("exclude_labels", ""));
    const aiEnabled = fromArgs.aiEnabled ?? parseBool(getInput("ai_enabled", "true"), true);
    const aiProvider = fromArgs.aiProvider ?? getInput("ai_provider", "openai");
    const aiModel = fromArgs.aiModel ?? getInput("ai_model", "gpt-4.1-mini");
    const aiMaxFiles = fromArgs.aiMaxFiles ?? parseNumber(getInput("ai_max_files", "80"), 80);
    const aiTemperature = fromArgs.aiTemperature ?? parseNumber(getInput("ai_temperature", "0.2"), 0.2);
    const failOnAiError = fromArgs.failOnAiError ?? parseBool(getInput("fail_on_ai_error", "false"), false);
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
