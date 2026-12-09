#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=scripts/lib/dev-stack.sh
source "${REPO_DIR}/scripts/lib/dev-stack.sh"

usage() {
  echo 'Usage: ./dev.sh {local|prodlike} {up|down|stop|ps|logs|restart|health|exec|build|raw} [arguments]'
  exit "${1:-1}"
}

case "${1:-}" in
  local) COMPOSE=dsket_compose_local ;;
  app|prodlike) COMPOSE=dsket_compose_app ;;
  -h|--help|help) usage 0 ;;
  *) usage 1 ;;
esac
shift

case "${1:-}" in
  up)
    shift
    if [ "$#" -eq 0 ]; then
      "$COMPOSE" up -d
    else
      "$COMPOSE" up "$@"
    fi
    ;;
  status|health)
    shift
    "$COMPOSE" ps "$@"
    ;;
  raw)
    shift
    "$COMPOSE" "$@"
    ;;
  down|stop|ps|logs|restart|exec|build)
    "$COMPOSE" "$@"
    ;;
  -h|--help|help) usage 0 ;;
  *) usage 1 ;;
esac
