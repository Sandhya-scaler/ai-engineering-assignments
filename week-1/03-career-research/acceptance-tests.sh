#!/usr/bin/env bash
# Runs the 6 acceptance tests against a running server (start it first with: npm start)
# Usage: ./acceptance-tests.sh        -> run all
#        ./acceptance-tests.sh 3      -> run only test 3
# Watch the server terminal at the same time to see the Tavily tool calls being logged.
URL="${URL:-http://localhost:3000/career/analyze}"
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

run 1 "Frontend Developer, React skills, Fresher, India -> expect 200, frontend roadmap + real URLs" \
  '{"targetRole":"Frontend Developer","currentSkills":["HTML","CSS","JavaScript","React"],"experienceLevel":"Fresher","location":"India"}'

run 2 "Backend Developer, Node.js skills, Fresher, India -> expect 200, backend roadmap + real URLs" \
  '{"targetRole":"Backend Developer","currentSkills":["JavaScript","Node.js","Express","MongoDB"],"experienceLevel":"Fresher","location":"India"}'

run 3 "AI Engineer, no skills, Beginner, India, weeksAvailable 6 -> expect 200, beginner 6-week plan" \
  '{"targetRole":"AI Engineer","currentSkills":[],"experienceLevel":"Beginner","location":"India","weeksAvailable":6}'

run 4 "Cloud Engineer, Linux + Python, Junior, Germany -> expect 200, Germany-specific research" \
  '{"targetRole":"Cloud Engineer","currentSkills":["Linux","Python"],"experienceLevel":"Junior","location":"Germany"}'

run 5 "Missing targetRole -> expect 400" \
  '{"currentSkills":["Node.js"],"experienceLevel":"Fresher","location":"India"}'

run 6 "currentSkills is a string, not an array -> expect 400" \
  '{"targetRole":"Backend Developer","currentSkills":"Node.js","experienceLevel":"Fresher","location":"India"}'
