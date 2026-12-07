#!/usr/bin/env bash
# Runs the 8 acceptance tests against a running server (start it first with: npm start)
# Usage: ./acceptance-tests.sh          -> run all (8s pause between tests)
#        ./acceptance-tests.sh 5        -> run only test 5
#        DELAY=0 ./acceptance-tests.sh  -> run all with no pause
# Watch tool executions at the same time with: tail -f server.log
URL="${URL:-http://localhost:3000/shopping/chat}"
ONLY="$1"
# Pause between tests when running all of them, to stay under the free-tier
# Gemini per-minute rate limit.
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

run 1 "MacBook Air price -> expect 200, INR 90,000 from the store, NO web search" \
  '{"prompt":"Price of MacBook Air?"}'

run 2 "Laptops <= INR 60,000 -> expect 200, Lenovo, ASUS, Dell (Dell out of stock)" \
  '{"prompt":"Laptops under or equal to INR 60,000?"}'

run 3 "Dell Inspiron availability -> expect 200, out of stock (0 units)" \
  '{"prompt":"Is Dell Inspiron available?"}'

run 4 "Available 16GB laptop within INR 60,000 -> expect 200, ASUS Vivobook INR 55,000 (Dell out of stock)" \
  '{"prompt":"Recommend an available 16GB laptop within INR 60,000"}'

run 5 "ASUS Vivobook vs online prices -> expect 200, store tool + web search, real URLs, config caveat" \
  '{"prompt":"Compare ASUS Vivobook with online prices in India"}'

run 6 "Laptop + accessories within INR 60,000 -> expect 200, budget-checked bundle in INR" \
  '{"prompt":"I want a laptop and accessories within INR 60,000 total. What can I buy?"}'

run 7 "General question -> expect 200, direct answer, NO tools" \
  '{"prompt":"What is an operating system?"}'

run 8 "Whitespace-only prompt -> expect 400" \
  '{"prompt":"   "}'
