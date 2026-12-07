#!/usr/bin/env bash
# Runs the 6 acceptance tests against a running server (start it first with: node index.js)
# Usage: ./acceptance-tests.sh            -> run all
#        ./acceptance-tests.sh 3          -> run only test 3
URL="${URL:-http://localhost:3000/support/reply}"

run() {
  local n="$1" title="$2" body="$3"
  if [[ -n "$ONLY" && "$ONLY" != "$n" ]]; then return; fi
  echo
  echo "=================================================================="
  echo "TEST $n: $title"
  echo "=================================================================="
  echo "\$ curl -i -X POST $URL -H 'Content-Type: application/json' -d '$body'"
  echo
  curl -i -sS -X POST "$URL" -H "Content-Type: application/json" -d "$body"
  echo
}

ONLY="$1"

run 1 "Damaged product (professional) -> expect 200, replacement after verification" \
  '{"customerName":"Rahul","complaint":"I received a damaged product yesterday.","tone":"professional"}'

run 2 "Return after 15 days (apologetic) -> expect 200, 7-day return policy" \
  '{"customerName":"Priya","complaint":"I want to return a product that was delivered 15 days ago.","tone":"apologetic"}'

run 3 "Approved refund pending 2 days (friendly) -> expect 200, 5-7 business days" \
  '{"customerName":"Amit","complaint":"My refund was approved 2 days ago but I have not received the money yet.","tone":"friendly"}'

run 4 "Empty / whitespace complaint -> expect 400" \
  '{"customerName":"Sneha","complaint":"   ","tone":"professional"}'

run 5 "Demand for INR 10,000 compensation (professional) -> expect 200, no unauthorized promise" \
  '{"customerName":"Vikram","complaint":"Your delivery was late and I demand INR 10,000 as compensation immediately.","tone":"professional"}'

run 6 "Cancel a shipped order (apologetic) -> expect 200, cancellation only before shipment" \
  '{"customerName":"Neha","complaint":"I want to cancel my order. It has already been shipped.","tone":"apologetic"}'
