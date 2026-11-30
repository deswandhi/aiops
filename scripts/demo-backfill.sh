#!/usr/bin/env bash
# Backfill N days of demo history into the local ClickHouse (otel schema) by
# replaying a recent window of real telemetry from the demo services.
#
#   scripts/demo-backfill.sh            # 7 days, template = last 10 minutes
#   DAYS=3 scripts/demo-backfill.sh
#   scripts/demo-backfill.sh --purge    # delete previously backfilled rows only
#
# Shape: traffic follows a day/night curve peaking ~13:00 WIB (Asia/Jakarta),
# lower on weekends. Counters are rebuilt as integrals of that curve so rate
# charts stay realistic. Two incidents are injected for the AI pages:
#   A) payment latency spike  : 2 days ago, 14:00–14:40 WIB (spans x6, node_load1 x3)
#   B) inventory error burst  : 4 days ago, 20:00–20:30 WIB (≈50% inventory spans Error)
# Backfilled trace ids end in the slot number and carry the resource attribute
# demo.backfill=true, so they never collide with live data and can be purged.
set -euo pipefail
cd "$(dirname "$0")/.."
CONTAINER=${CONTAINER:-aiops-clickhouse-1}
DAYS=${DAYS:-7}
PASS="${CLICKHOUSE_PASSWORD:-$(python3 -c "import json;print(json.load(open('compose.recovered.json'))['services']['aiops-backend']['environment']['CLICKHOUSE_PASSWORD'])")}"
ch() { docker exec -i "$CONTAINER" clickhouse-client -u admin --password "$PASS" --multiquery "$@"; }

MARK="ResourceAttributes['demo.backfill'] = 'true'"
if [[ "${1:-}" == "--purge" ]]; then
  for t in otel_traces otel_logs otel_metrics_gauge otel_metrics_sum otel_metrics_histogram; do
    ch -q "ALTER TABLE otel.$t DELETE WHERE $MARK SETTINGS mutations_sync = 1"
  done
  echo "purged backfilled rows"; exit 0
fi

ch -q "SELECT count() FROM otel.otel_traces WHERE $MARK" | grep -qx 0 \
  || { echo "backfill already present; run with --purge first" >&2; exit 1; }

# Template: the last full 10 minutes of live traces/logs, and the latest metric scrape.
T0=$(ch -q "SELECT toUnixTimestamp(now()) - 660")
SLOTS=$(( DAYS * 24 * 6 ))      # 10-minute slots for traces/logs
MINUTES=$(( DAYS * 24 * 60 ))   # 1-minute points for metrics
NOW=$(( T0 + 600 ))
START=$(( NOW - DAYS * 86400 ))
echo "template [$T0, $NOW) -> history from $(date -u -d @$START '+%F %T') UTC"

# Diurnal factor f(t) in (0.15, 0.95); peak 06:00 UTC = 13:00 WIB. Weekend x0.7 for traces/logs.
F="(0.55 + 0.4 * sin(2 * pi() * (toUnixTimestamp(t) % 86400) / 86400))"
WEEKEND="if(toDayOfWeek(t, 0, 'Asia/Jakarta') >= 6, 0.7, 1.0)"
# Integral of f from START to x (x in unix seconds).
I="(0.55 * (x - $START) + 0.4 * 86400 / (2 * pi()) * (cos(2 * pi() * ($START % 86400) / 86400) - cos(2 * pi() * (x % 86400) / 86400)))"
FNOW=$(ch -q "WITH toDateTime($NOW) AS t SELECT $F")
# Incident windows (unix seconds).
A0=$(ch -q "SELECT toUnixTimestamp(toDateTime(concat(toString(toDate(now(), 'Asia/Jakarta') - 2), ' 14:00:00'), 'Asia/Jakarta'))"); A1=$(( A0 + 2400 ))
B0=$(ch -q "SELECT toUnixTimestamp(toDateTime(concat(toString(toDate(now(), 'Asia/Jakarta') - 4), ' 20:00:00'), 'Asia/Jakarta'))"); B1=$(( B0 + 1800 ))
TID="if(TraceId = '', '', concat(substring(TraceId, 1, 20), lower(leftPad(hex(toUInt32(k)), 12, '0'))))"
KEEP="cityHash64(TraceId, k) % 1000 < 1000 * $F * $WEEKEND"
# Background checkout failures (per mille of traces), so history is not an implausible 0%.
BASE_ERR_PER_MILLE=${BASE_ERR_PER_MILLE:-5}
BGERR="(ServiceName IN ('payment-service', 'order-service') AND SpanName IN ('POST /orders', 'POST /charge', 'payment-gateway-call') AND cityHash64(TraceId, k, 7) % 1000 < $BASE_ERR_PER_MILLE)"

echo "traces..."
ch -q "
INSERT INTO otel.otel_traces
SELECT Timestamp - toIntervalSecond(600 * k) AS ts, $TID, SpanId, ParentSpanId, TraceState, SpanName, SpanKind, ServiceName,
       mapUpdate(ResourceAttributes, map('demo.backfill', 'true')), ScopeName, ScopeVersion, SpanAttributes,
       toUInt64(Duration * if(toUnixTimestamp(ts) BETWEEN $A0 AND $A1 AND ServiceName IN ('payment-service', 'order-service'), 6, 1)),
       multiIf(toUnixTimestamp(ts) BETWEEN $B0 AND $B1 AND ServiceName = 'inventory-service' AND cityHash64(SpanId) % 2 = 0, 'STATUS_CODE_ERROR',
               $BGERR, 'STATUS_CODE_ERROR', StatusCode),
       multiIf(toUnixTimestamp(ts) BETWEEN $B0 AND $B1 AND ServiceName = 'inventory-service' AND cityHash64(SpanId) % 2 = 0, 'inventory store timeout',
               $BGERR, 'Gateway rejection: issuer_declined', StatusMessage),
       arrayMap(e -> e - toIntervalSecond(600 * k), \`Events.Timestamp\`), \`Events.Name\`, \`Events.Attributes\`,
       \`Links.TraceId\`, \`Links.SpanId\`, \`Links.TraceState\`, \`Links.Attributes\`
FROM otel.otel_traces
CROSS JOIN (SELECT number + 1 AS k FROM numbers($SLOTS)) AS slots
WHERE Timestamp >= toDateTime($T0) AND Timestamp < toDateTime($NOW) AND NOT ($MARK)
  AND (toDateTime($T0 + 300) - toIntervalSecond(600 * k) AS t) IS NOT NULL AND $KEEP"

echo "logs..."
ch -q "
INSERT INTO otel.otel_logs
SELECT Timestamp - toIntervalSecond(600 * k) AS ts, $TID, SpanId, TraceFlags,
       if(toUnixTimestamp(ts) BETWEEN $B0 AND $B1 AND ServiceName = 'inventory-service' AND cityHash64(Body, k) % 2 = 0, 'ERROR', SeverityText),
       if(toUnixTimestamp(ts) BETWEEN $B0 AND $B1 AND ServiceName = 'inventory-service' AND cityHash64(Body, k) % 2 = 0, 17, SeverityNumber),
       ServiceName,
       if(toUnixTimestamp(ts) BETWEEN $B0 AND $B1 AND ServiceName = 'inventory-service' AND cityHash64(Body, k) % 2 = 0, 'Inventory store timeout after 2000 ms', Body),
       ResourceSchemaUrl, mapUpdate(ResourceAttributes, map('demo.backfill', 'true')), ScopeSchemaUrl, ScopeName, ScopeVersion, ScopeAttributes, LogAttributes
FROM otel.otel_logs
CROSS JOIN (SELECT number + 1 AS k FROM numbers($SLOTS)) AS slots
WHERE Timestamp >= toDateTime($T0) AND Timestamp < toDateTime($NOW) AND NOT ($MARK)
  AND (toDateTime($T0 + 300) - toIntervalSecond(600 * k) AS t) IS NOT NULL
  AND if(TraceId = '', cityHash64(Body, k), cityHash64(TraceId, k)) % 1000 < 1000 * $F * $WEEKEND"

# Metrics: the latest scrape of each series, replayed once per minute.
# Map key order varies between scrapes, so series are identified with mapSort().
LATEST="TimeUnix >= toDateTime($T0) AND TimeUnix < toDateTime($NOW) AND NOT ($MARK)
        ORDER BY TimeUnix DESC LIMIT 1 BY MetricName, mapSort(ResourceAttributes), mapSort(Attributes)"

echo "gauges..."
ch -q "
INSERT INTO otel.otel_metrics_gauge
SELECT mapUpdate(ResourceAttributes, map('demo.backfill', 'true')), ResourceSchemaUrl, ScopeName, ScopeVersion, ScopeAttributes, ScopeDroppedAttrCount, ScopeSchemaUrl,
       MetricName, MetricDescription, MetricUnit, Attributes, StartTimeUnix, toDateTime64($NOW, 9) - toIntervalSecond(60 * m) AS ts,
       multiIf(MetricName = 'node_load1' AND toUnixTimestamp(ts) BETWEEN $A0 AND $A1, Value * 3,
               MetricName LIKE 'node_load%', Value * (0.4 + $F) / (0.4 + $FNOW),
               MetricName = 'node_memory_MemAvailable_bytes', Value * (1.08 - 0.1 * $F) / (1.08 - 0.1 * $FNOW),
               Value),
       Flags, [], [], [], [], []
FROM (SELECT * FROM otel.otel_metrics_gauge WHERE ${LATEST//TABLE/otel_metrics_gauge}) AS g
CROSS JOIN (SELECT number + 1 AS m FROM numbers($MINUTES)) AS mins
WHERE (toDateTime($NOW) - toIntervalSecond(60 * m) AS t) IS NOT NULL"

# Counters: rebuild each monotonic series from 0 at START as rate * integral of f.
# CPU idle per core uses busy = 1 - idle so CPU usage follows traffic.
echo "counters..."
ch -q "
INSERT INTO otel.otel_metrics_sum
WITH rates AS (
  SELECT cityHash64(MetricName, toString(mapSort(ResourceAttributes)), toString(mapSort(Attributes))) AS key,
         greatest((argMax(Value, TimeUnix) - argMin(Value, TimeUnix)) / nullIf(dateDiff('second', min(TimeUnix), max(TimeUnix)), 0), 0) AS r
  FROM otel.otel_metrics_sum
  WHERE TimeUnix >= toDateTime($T0) AND TimeUnix < toDateTime($NOW) AND IsMonotonic AND NOT ($MARK)
  GROUP BY key)
SELECT mapUpdate(s.ResourceAttributes, map('demo.backfill', 'true')), ResourceSchemaUrl, ScopeName, ScopeVersion, ScopeAttributes, ScopeDroppedAttrCount, ScopeSchemaUrl,
       MetricName, MetricDescription, MetricUnit, s.Attributes, toDateTime64($START, 9), toDateTime64($NOW, 9) - toIntervalSecond(60 * m) AS ts,
       if(NOT IsMonotonic, Value,
          if(MetricName = 'node_cpu_seconds_total' AND s.Attributes['mode'] = 'idle',
             (x - $START) - least(1 - least(ifNull(r, 0), 1), 1) / $FNOW * $I,
             ifNull(r, 0) / $FNOW * $I)),
       Flags, [], [], [], [], [], AggTemp, IsMonotonic
FROM (SELECT * FROM otel.otel_metrics_sum WHERE ${LATEST//TABLE/otel_metrics_sum}) AS s
LEFT JOIN rates ON rates.key = cityHash64(s.MetricName, toString(mapSort(s.ResourceAttributes)), toString(mapSort(s.Attributes)))
CROSS JOIN (SELECT number + 1 AS m FROM numbers($MINUTES)) AS mins
WHERE (toUnixTimestamp(toDateTime($NOW) - toIntervalSecond(60 * m)) AS x) > 0"

# Histograms (cumulative): scale the latest scrape by the counter curve.
echo "histograms..."
ch -q "
INSERT INTO otel.otel_metrics_histogram
SELECT mapUpdate(ResourceAttributes, map('demo.backfill', 'true')), ResourceSchemaUrl, ScopeName, ScopeVersion, ScopeAttributes, ScopeDroppedAttrCount, ScopeSchemaUrl,
       MetricName, MetricDescription, MetricUnit, Attributes, toDateTime64($START, 9), toDateTime64($NOW, 9) - toIntervalSecond(60 * m) AS ts,
       toUInt64(Count * q), Sum * q * if(x BETWEEN $A0 AND $A1, 6, 1), arrayMap(b -> toUInt64(b * q), BucketCounts), ExplicitBounds,
       [], [], [], [], [], Flags, Min, Max
FROM (SELECT * FROM otel.otel_metrics_histogram WHERE ${LATEST//TABLE/otel_metrics_histogram}) AS h
CROSS JOIN (SELECT number + 1 AS m FROM numbers($MINUTES)) AS mins
WHERE (toUnixTimestamp(toDateTime($NOW) - toIntervalSecond(60 * m)) AS x) > 0
  AND ($I / (0.55 * ($NOW - $START) + 0.4 * 86400 / (2 * pi()) * (cos(2 * pi() * ($START % 86400) / 86400) - cos(2 * pi() * ($NOW % 86400) / 86400))) AS q) >= 0"

ch -q "
SELECT 'traces', count() FROM otel.otel_traces WHERE $MARK UNION ALL
SELECT 'logs', count() FROM otel.otel_logs WHERE $MARK UNION ALL
SELECT 'gauge', count() FROM otel.otel_metrics_gauge WHERE $MARK UNION ALL
SELECT 'sum', count() FROM otel.otel_metrics_sum WHERE $MARK UNION ALL
SELECT 'histogram', count() FROM otel.otel_metrics_histogram WHERE $MARK FORMAT PrettyCompact"
echo "incident A: $(date -u -d @$A0 '+%F %T') UTC  incident B: $(date -u -d @$B0 '+%F %T') UTC"
