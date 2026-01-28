"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderOverview = renderOverview;
exports.renderUpdatesByDate = renderUpdatesByDate;
exports.renderUpdatesByLabel = renderUpdatesByLabel;
function formatDate(iso) {
    const date = new Date(iso);
    return date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}
function monthKey(iso) {
    const date = new Date(iso);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}
function monthLabel(key) {
    const [year, month] = key.split("-").map((v) => Number(v));
    return new Date(year, month - 1, 1).toLocaleDateString("en-US", {
        year: "numeric",
        month: "long",
    });
}
function renderOverview(overview) {
    if (!overview) {
        return "# Project Overview\n\nAI overview is disabled or unavailable.";
    }
    const architecture = overview.architecture
        .map((item) => `- **${item.component}**: ${item.purpose}`)
        .join("\n");
    const section = (title, items) => items.length ? `## ${title}\n\n${items.map((i) => `- ${i}`).join("\n")}` : "";
    return [
        "# Project Overview",
        overview.project_summary ? `\n${overview.project_summary}` : "",
        architecture ? `\n## Architecture\n\n${architecture}` : "",
        section("Key Flows", overview.key_flows),
        section("How to Run", overview.how_to_run),
        section("Where to Start", overview.where_to_start),
        section("Gotchas", overview.gotchas),
    ]
        .filter(Boolean)
        .join("\n\n")
        .trim();
}
function renderUpdatesByDate(prs) {
    if (!prs.length)
        return "# Updates\n\nNo merged pull requests found.";
    const grouped = new Map();
    for (const pr of prs) {
        const key = monthKey(pr.mergedAt);
        const list = grouped.get(key) || [];
        list.push(pr);
        grouped.set(key, list);
    }
    const sortedKeys = Array.from(grouped.keys()).sort((a, b) => (a > b ? -1 : 1));
    const parts = ["# Updates\n\nMerged pull requests grouped by month and label."];
    for (const key of sortedKeys) {
        const monthPrs = grouped.get(key) || [];
        const labelBuckets = new Map();
        for (const pr of monthPrs) {
            const labels = pr.labels.length ? pr.labels : ["Unlabeled"];
            for (const label of labels) {
                const bucket = labelBuckets.get(label) || [];
                bucket.push(pr);
                labelBuckets.set(label, bucket);
            }
        }
        parts.push(`\n## ${monthLabel(key)}`);
        const labelKeys = Array.from(labelBuckets.keys()).sort();
        for (const label of labelKeys) {
            parts.push(`\n### ${label}`);
            const items = labelBuckets.get(label) || [];
            for (const pr of items.sort((a, b) => (a.mergedAt > b.mergedAt ? -1 : 1))) {
                parts.push(`- [#${pr.number}](${pr.url}) ${pr.title} ? @${pr.author} (${formatDate(pr.mergedAt)})`);
            }
        }
    }
    return parts.join("\n").trim();
}
function renderUpdatesByLabel(prs) {
    if (!prs.length)
        return "# Updates by Label\n\nNo merged pull requests found.";
    const buckets = new Map();
    for (const pr of prs) {
        const labels = pr.labels.length ? pr.labels : ["Unlabeled"];
        for (const label of labels) {
            const list = buckets.get(label) || [];
            list.push(pr);
            buckets.set(label, list);
        }
    }
    const parts = ["# Updates by Label\n\nMerged pull requests grouped by label."];
    const labels = Array.from(buckets.keys()).sort();
    for (const label of labels) {
        parts.push(`\n## ${label}`);
        const items = buckets.get(label) || [];
        for (const pr of items.sort((a, b) => (a.mergedAt > b.mergedAt ? -1 : 1))) {
            parts.push(`- [#${pr.number}](${pr.url}) ${pr.title} ? @${pr.author} (${formatDate(pr.mergedAt)})`);
        }
    }
    return parts.join("\n").trim();
}
