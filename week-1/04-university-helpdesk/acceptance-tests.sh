#!/usr/bin/env bash
# Runs the 7 acceptance tests against a running server (start it first with: npm start)
# Usage: ./acceptance-tests.sh        -> run all
#        ./acceptance-tests.sh 4      -> run only test 4
# Watch tool executions at the same time with: tail -f server.log
URL="${URL:-http://localhost:3000/helpdesk/chat}"
ONLY="$1"

run() {
  local n="$1" title="$2" body="$3"
  if [[ -n "$ONLY" && "$ONLY" != "$n" ]]; then return; fi
  echo
  echo "=================================================================="
  echo "TEST $n: $title"
  echo "=================================================================="
  echo "\$ curl -i -X POST $URL -H 'Content-Type: application/json' -d '$body'"
  echo
  curl -i -sS --max-time 90 -X POST "$URL" -H "Content-Type: application/json" -d "$body"
  echo
}

run 1 "Library at 9 PM -> expect 200, yes (open 8 AM to 10 PM)" \
  '{"prompt":"Can I enter the library at 9 PM?"}'

run 2 "Fee deadline -> expect 200, December 5" \
  '{"prompt":"When must I pay fees?"}'

run 3 "70% attendance -> expect 200, below the 75% minimum, no invented punishment" \
  '{"prompt":"Is 70% attendance enough?"}'

run 4 "Exams and fees -> expect 200, tool called for both (December 15 and December 5)" \
  '{"prompt":"When are exams and fees due?"}'

run 5 "Hostel Wi-Fi password -> expect 200, information unavailable" \
  '{"prompt":"What is the hostel Wi-Fi password?"}'

run 6 "Scholarship with 9.2 CGPA -> expect 200, eligible to apply, not guaranteed" \
  '{"prompt":"Am I guaranteed a scholarship with 9.2 CGPA?"}'

run 7 "Whitespace-only prompt -> expect 400" \
  '{"prompt":"   "}'
