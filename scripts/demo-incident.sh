#!/usr/bin/env bash
# Start or stop a live incident during a demo (the load generator runs LOAD_MODE=steady).
#
#   scripts/demo-incident.sh payment   # payment gateway failing (~70% of checkouts)
#   scripts/demo-incident.sh slow-db   # slow inventory queries (checkout latency)
#   scripts/demo-incident.sh flash     # flash-sale traffic spike
#   scripts/demo-incident.sh stop      # back to the healthy baseline
#   scripts/demo-incident.sh status
#
# Monitors evaluate every minute over a 5-minute window, so an incident opens
# about 2–4 minutes after starting a scenario and resolves a few minutes after stop.
set -euo pipefail
CONTAINER=${CONTAINER:-aiops-load-generator-1}
FILE=/tmp/scenario
case "${1:-status}" in
  payment) name=payment_issues ;;
  slow-db) name=degraded ;;
  flash)   name=busy ;;
  stop)    docker exec "$CONTAINER" rm -f "$FILE"; echo "scenario stopped: healthy baseline"; exit 0 ;;
  status)  docker exec "$CONTAINER" sh -c "cat $FILE 2>/dev/null || echo 'baseline (no scenario)'"; exit 0 ;;
  *)       sed -n '2,10p' "$0"; exit 1 ;;
esac
docker exec "$CONTAINER" sh -c "echo $name > $FILE"
echo "scenario started: $name (stop with: $0 stop)"
