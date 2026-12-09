#!/usr/bin/env bash
# =============================================================================
# Dev Preview 컨테이너 entrypoint
# =============================================================================
# - 모노레포 루트(/app)의 node_modules가 없거나 핵심 workspace 링크가 없으면
#   pnpm install --frozen-lockfile로 설치.
#   prepare 훅(install-hooks.sh)은 git 없을 때 자동 스킵하므로 --ignore-scripts 불필요.
#   네이티브 모듈(bcrypt 등)은 pnpm.onlyBuiltDependencies 화이트리스트로 빌드된다.
# - 컨테이너의 WORKDIR은 변경하지 않음 (compose의 working_dir 존중).
# - Plan-8 (2026-05-10): npm ci → pnpm install --frozen-lockfile.
# =============================================================================
set -e

needs_install=false

if [ ! -d "/app/node_modules" ] || [ -z "$(ls -A /app/node_modules 2>/dev/null)" ]; then
  echo "[dev-entrypoint] /app/node_modules 없음 → pnpm install 필요"
  needs_install=true
elif [ -f "/app/packages/frontend/package.json" ] && [ ! -e "/app/packages/frontend/node_modules/@d-sket/design-system" ]; then
  echo "[dev-entrypoint] frontend workspace 링크 누락(@d-sket/design-system) → pnpm install 필요"
  needs_install=true
elif [ -f "/app/packages/frontend/package.json" ] && [ ! -e "/app/packages/frontend/node_modules/zustand" ]; then
  echo "[dev-entrypoint] frontend dependency 링크 누락(zustand) → pnpm install 필요"
  needs_install=true
fi

if [ "$needs_install" = "true" ]; then
  (cd /app && corepack pnpm install --frozen-lockfile --prefer-offline --store-dir /app/node_modules/.pnpm-store)
else
  echo "[dev-entrypoint] node_modules와 workspace 링크 정상 → 설치 스킵"
fi

echo "[dev-entrypoint] cwd=$(pwd), exec: $*"
exec "$@"
