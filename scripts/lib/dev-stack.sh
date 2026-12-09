#!/usr/bin/env bash
# =============================================================================
# Dev stack compose helpers
# =============================================================================
# 모든 compose 호출은 repo root 기준으로 실행되도록 -f 경로를 항상 절대값으로
# 묶어준다. ./dev.sh 디스패처가 모드별로 아래 함수를 골라 쓴다.
#
# 모드 매핑:
#   local : infra + BE/FE dev + Caddy (docker/docker-compose.yml + local + dev)
#   app   : infra + fullstack (+ docker/docker-compose.app.yml)
# =============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DSKT_REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
DSKT_COMPOSE_DIR="${DSKT_REPO_ROOT}/docker"

function dsket_compose_local() {
  docker compose \
    -p "${COMPOSE_PROJECT_NAME:-canvas-dev}" \
    -f "${DSKT_COMPOSE_DIR}/docker-compose.yml" \
    -f "${DSKT_COMPOSE_DIR}/docker-compose.local.yml" \
    -f "${DSKT_COMPOSE_DIR}/docker-compose.dev.yml" \
    --env-file "${DSKT_REPO_ROOT}/.env" \
    "$@"
}

function dsket_compose_app() {
  docker compose \
    -p "${COMPOSE_PROJECT_NAME:-canvas-self-host}" \
    --env-file "${DSKT_REPO_ROOT}/.env" \
    -f "${DSKT_COMPOSE_DIR}/docker-compose.yml" \
    -f "${DSKT_COMPOSE_DIR}/docker-compose.app.yml" \
    "$@"
}
