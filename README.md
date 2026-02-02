# doc-agent

Reusable GitHub Action to generate a documentation website and publish it to GitHub Pages.

## What it does
- Builds a static site with MkDocs + Material
- Generates an AI project overview (optional)
- Renders README verbatim
- Builds PR history grouped by month and label
- Publishes to GitHub Pages

## Usage
Create a workflow like this in your repo:

```yaml
name: Docs Site
on:
  push:
    branches: ["main"]
  workflow_dispatch: {}

permissions:
  contents: read
  pull-requests: read
  pages: write
  id-token: write

jobs:
  docs:
    runs-on: ubuntu-latest
    steps:
      - uses: 20apaumier/doc-agent@v1.0.1
        with:
          docs_title: ${{ github.repository }} Docs
        env:
          OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}
```

## GitHub Pages setup
In the target repo, go to **Settings → Pages** and set **Build and deployment → Source** to **GitHub Actions**.

## Inputs
| Name | Default | Description |
| --- | --- | --- |
| `publish_dir` | `site` | Directory for mkdocs site output |
| `pr_backfill_limit` | `200` | Max merged PRs to backfill |
| `docs_title` | `${{ github.repository }} Docs` | Site title |
| `include_labels` | empty | Comma-separated labels to include |
| `exclude_labels` | empty | Comma-separated labels to exclude |
| `ai_enabled` | `true` | Enable AI overview generation |
| `ai_provider` | `openai` | AI provider name |
| `ai_model` | `gpt-4.1-mini` | AI model |
| `ai_max_files` | `80` | Max files to sample for AI |
| `ai_temperature` | `0.2` | AI temperature |
| `fail_on_ai_error` | `false` | Fail if AI generation fails |

## Secrets
- `OPENAI_API_KEY` (required only when `ai_enabled=true`)

## Notes
- The action runs on `push` to `main` and `workflow_dispatch` by default.
- No repo write permission is required.
