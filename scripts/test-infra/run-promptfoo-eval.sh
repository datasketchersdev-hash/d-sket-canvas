#!/bin/bash
# Promptfoo Grid Eval Runner (#1281)
# Usage: scripts/test-infra/run-promptfoo-eval.sh
# Requires: ANTHROPIC_API_KEY (or OPENAI_API_KEY) for judge model

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
CONFIG="$ROOT_DIR/packages/prompts/promptfooconfig.yaml"
RESULTS_DIR="$ROOT_DIR/test-results"

mkdir -p "$RESULTS_DIR"

echo "=== Promptfoo Grid Eval ==="
echo "Config: $CONFIG"

# Run promptfoo eval
pnpm dlx promptfoo eval \
  --config "$CONFIG" \
  --output "$RESULTS_DIR/promptfoo-eval.json" \
  --no-cache \
  --share false \
  2>&1 || EVAL_EXIT=$?

# Generate markdown summary
if [ -f "$RESULTS_DIR/promptfoo-eval.json" ]; then
  python3 -c "
import json, sys

try:
    data = json.load(open('$RESULTS_DIR/promptfoo-eval.json'))
except Exception as e:
    print(f'Failed to parse results: {e}', file=sys.stderr)
    sys.exit(0)

results = data.get('results', [])
total = len(results)
passed = sum(1 for r in results if r.get('success', False))
failed = total - passed

lines = []
lines.append('## Promptfoo Grid Eval Report')
lines.append('')
lines.append(f'**Status:** {\"✅ PASS\" if failed == 0 else \"❌ FAIL\"} ({passed}/{total})')
lines.append('')
lines.append('| Fixture | Provider | Pass | Score |')
lines.append('|---------|----------|------|-------|')

for r in results:
    fixture = r.get('vars', {}).get('fixture_id', 'N/A')
    provider = r.get('provider', {}).get('label', 'N/A') if isinstance(r.get('provider'), dict) else str(r.get('provider', 'N/A'))
    success = '✅' if r.get('success', False) else '❌'
    score = r.get('score', 0)
    lines.append(f'| {fixture} | {provider} | {success} | {score:.2f} |')

print('\n'.join(lines))
with open('$RESULTS_DIR/promptfoo-eval.md', 'w') as f:
    f.write('\n'.join(lines))
" 2>&1 || true
fi

exit ${EVAL_EXIT:-0}
