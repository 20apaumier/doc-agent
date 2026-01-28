import { getOctokit } from "@actions/github";

export type PullRequestInfo = {
  number: number;
  title: string;
  author: string;
  mergedAt: string;
  labels: string[];
  url: string;
};

export type RepoInfo = { owner: string; repo: string };

export function getRepoInfo(): RepoInfo {
  const repoFull = process.env.GITHUB_REPOSITORY;
  if (!repoFull) {
    throw new Error("GITHUB_REPOSITORY is not set");
  }
  const [owner, repo] = repoFull.split("/");
  return { owner, repo };
}

export function getOctokitClient(token: string) {
  return getOctokit(token);
}

export async function getPagesBaseUrl(token: string, owner: string, repo: string): Promise<string> {
  const octokit = getOctokitClient(token);
  try {
    const res = await octokit.rest.repos.getPages({ owner, repo });
    if (res.data.html_url) return res.data.html_url.replace(/\/$/, "");
  } catch {
    // ignore
  }
  return `https://${owner}.github.io/${repo}`;
}

export async function listMergedPullRequests(options: {
  token: string;
  owner: string;
  repo: string;
  limit: number;
  since?: string | null;
  includeLabels: string[];
  excludeLabels: string[];
}): Promise<PullRequestInfo[]> {
  const { token, owner, repo, limit, since, includeLabels, excludeLabels } = options;
  const octokit = getOctokitClient(token);

  const results: PullRequestInfo[] = [];
  let page = 1;
  const sinceDate = since ? new Date(since) : null;

  while (results.length < limit) {
    const res = await octokit.rest.pulls.list({
      owner,
      repo,
      state: "closed",
      per_page: 100,
      page,
      sort: "updated",
      direction: "desc",
    });

    if (!res.data.length) break;

    for (const pr of res.data) {
      if (!pr.merged_at) continue;
      const mergedAt = new Date(pr.merged_at);
      if (sinceDate && mergedAt <= sinceDate) continue;

      const labels = pr.labels
        .map((label) => (typeof label === "string" ? label : label.name || ""))
        .filter(Boolean);

      if (includeLabels.length && !labels.some((label) => includeLabels.includes(label))) {
        continue;
      }
      if (excludeLabels.length && labels.some((label) => excludeLabels.includes(label))) {
        continue;
      }

      results.push({
        number: pr.number,
        title: pr.title,
        author: pr.user?.login || "unknown",
        mergedAt: pr.merged_at,
        labels,
        url: pr.html_url,
      });

      if (results.length >= limit) break;
    }

    page += 1;
    if (page > 20) break;
  }

  return results;
}
