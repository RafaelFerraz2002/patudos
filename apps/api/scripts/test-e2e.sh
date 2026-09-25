#!/usr/bin/env bash
# Starts the throwaway test database, runs the e2e suite, and leaves the DB running for re-runs.
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose -f ../../docker-compose.test.yml up -d --wait
pnpm exec vitest run --config ./vitest.e2e.config.ts "$@"
