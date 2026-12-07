#!/usr/bin/env bash
# Runs the 9 acceptance tests against a running server (start it first with: npm start)
# Usage: ./acceptance-tests.sh        -> run all
#        ./acceptance-tests.sh 8      -> run only test 8
#        DELAY=0 ./acceptance-tests.sh -> run all with no pause between tests
# Watch tool executions at the same time with: tail -f server.log
URL="${URL:-http://localhost:3000/expenses/chat}"
ONLY="$1"
# Pause between tests when running all of them, to stay under the free-tier
# Gemini per-minute rate limit (each test makes about 2 model calls).
DELAY="${DELAY:-8}"
FIRST=1

run() {
  local n="$1" title="$2" body="$3"
  if [[ -n "$ONLY" && "$ONLY" != "$n" ]]; then return; fi
  if [[ -z "$ONLY" && $FIRST -eq 0 && "$DELAY" != "0" ]]; then sleep "$DELAY"; fi
  FIRST=0
  echo
  echo "=================================================================="
  echo "TEST $n: $title"
  echo "=================================================================="
  echo "\$ curl -i -X POST $URL -H 'Content-Type: application/json' -d '$body'"
  echo
  curl -i -sS --max-time 90 -X POST "$URL" -H "Content-Type: application/json" -d "$body"
  echo
}

run 1 "Total spent -> expect 200, INR 13,500" \
  '{"prompt":"How much have I spent?"}'

run 2 "Food spending -> expect 200, INR 2,200" \
  '{"prompt":"How much did I spend on food?"}'

run 3 "Highest category -> expect 200, Shopping at INR 5,500" \
  '{"prompt":"Which category is highest?"}'

run 4 "Remaining budget -> expect 200, INR 6,500" \
  '{"prompt":"How much budget remains?"}'

run 5 "Afford INR 8,000? -> expect 200, exceeds budget by INR 1,500" \
  '{"prompt":"Can I spend another INR 8,000?"}'

run 6 "Reduce expenses -> expect 200, suggestions grounded in the actual breakdown" \
  '{"prompt":"How can I reduce expenses?"}'

run 7 "Rent (unknown category) -> expect 200, no recorded rent expenses" \
  '{"prompt":"How much did I spend on rent?"}'

run 8 "Combined question -> expect 200, Shopping INR 5,500 + INR 6,500 remaining (two tools)" \
  '{"prompt":"Where am I spending the most money and how much budget is left?"}'

run 9 "Whitespace-only prompt -> expect 400" \
  '{"prompt":"   "}'
