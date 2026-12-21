#!/usr/bin/env bash
# Every check that CI runs, from a clean checkout. Needs Node.js (see .nvmrc) and Docker.
set -euo pipefail
cd "$(dirname "$0")/.."

# No check needs an install script, so a new dependency cannot run code here.
npm ci --ignore-scripts

# Types and all tests.
npm run check

# Mistakes planted in the engine, one at a time: the tests must catch each.
npm run check:mistakes

# SQL storage and migrations on a real TiDB, the database behind Forge SQL.
npm run test:sql

echo "All checks passed."
