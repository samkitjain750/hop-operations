#!/usr/bin/env bash
# CI gate: typecheck, build, design detector and house-style greps.
# Usage: npm run check
set -euo pipefail
cd "$(dirname "$0")/.."

step() { printf '\n\033[1m== %s\033[0m\n' "$1"; }
fail=0

step "Backend typecheck"
npx tsc --noEmit -p backend

step "Frontend typecheck"
npx tsc --noEmit -p frontend

step "Backend tests"
npm test -w backend >/dev/null

step "Frontend build"
npm run build -w frontend >/dev/null

step "Design detector"
if [ -x .cursor/skills/impeccable/scripts/impeccable ]; then
  .cursor/skills/impeccable/scripts/impeccable detect frontend/src || fail=1
else
  echo "detector not installed, skipped"
fi

step "House-style greps"
# Each rule: label | pattern (PCRE) . The design canon forbids these in components and pages.
rules=(
  "tracked all-caps eyebrows|\buppercase\b|tracking-(wide|wider|widest)\b"
  "zinc palette (use hop.* tokens)|\bzinc-[0-9]"
  "opaque black surface (overlays like bg-black/80 are fine)|\bbg-black(?![/\w-])"
)
for rule in "${rules[@]}"; do
  label="${rule%%|*}"
  pattern="${rule#*|}"
  if hits=$(rg -n -P "$pattern" frontend/src --glob '!**/styles/**' 2>/dev/null); then
    echo "FAIL: $label"; echo "$hits"; fail=1
  else
    echo "ok:   $label"
  fi
done

# font-mono is reserved for codes (IBAN, OTP) and must stay on an explicit allow-list.
mono_allowed='frontend/src/pages/SettingsPage.tsx|frontend/src/components/auth/auth-otp.tsx'
if hits=$(rg -n '\bfont-mono\b' frontend/src --glob '!**/styles/**' | rg -v "$mono_allowed"); then
  echo "FAIL: font-mono outside the allow-list"; echo "$hits"; fail=1
else
  echo "ok:   font-mono allow-list"
fi

exit $fail
