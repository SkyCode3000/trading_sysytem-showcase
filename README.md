# Trading System — curated showcase

> **Note:** This is a reduced version of the project, shared for viewing selected code examples.

This repository is a curated public snapshot of a larger trading research project. It keeps substantial original application source and development history, alongside a small offline demo.

## What is included

- `frontend/` — the original React/Vite user interface and its assets.
- `backend/pine-api/src/` — selected original API and service source for code review. The complete server dependency set is not part of this snapshot.
- `showcase/` — a self-contained dashboard preview using synthetic data. It needs no account, API key, market connection, or backend.
- `icons/` — project interface assets.

## Open the offline demo

Open `showcase/index.html` in a browser. The replay button, instrument selector, chart, and trade table use fixed synthetic values.

## Run the frontend source

From `frontend/`, install the dependencies with pnpm and run `pnpm dev`. The original interface expects its API service for live product flows; the offline `showcase/` page is the standalone preview.

## What is intentionally omitted

The compiler, intermediate representation, runtime, GPU engine, private strategy data and libraries, test suites, deployment configuration, and browser capture profiles are not included. The backend source in this snapshot is therefore not a complete standalone server release.

The commit history was filtered and rewritten to match the files in this snapshot. Removed paths are absent from the rewritten history as well.

## Public source and copying

Anything published in a public repository can be copied. This snapshot withholds the core engine and private data to make reproducing the complete product substantially harder, but it cannot guarantee that the remaining public source will not be copied or reverse-engineered. Treat every included file as public.
