"""Infrastructure monitoring: host CPU, memory, disk, load, and network from node-exporter."""
from fastapi import APIRouter, HTTPException, Query
from db import ro_rows
from routers.apm import counter_rate_sql, step_seconds

router = APIRouter()
HOST = "ResourceAttributes['service.instance.id']"


def _gauge(metric: str, host: str, minutes: int, step: int, extra: str = "") -> dict[str, float]:
    rows = ro_rows(f"""
        SELECT toString(toStartOfInterval(TimeUnix, INTERVAL {{s:UInt32}} SECOND)) AS ts, avg(Value) AS v
        FROM otel.otel_metrics_gauge
        WHERE MetricName = {{metric:String}} AND {HOST} = {{host:String}}
          AND TimeUnix >= now() - INTERVAL {{m:UInt32}} MINUTE {extra}
        GROUP BY ts ORDER BY ts
    """, {"metric": metric, "host": host, "m": minutes, "s": step})
    return {r["ts"]: float(r["v"]) for r in rows}


def _counter_rate(metric: str, host: str, minutes: int, step: int, extra: str = "") -> dict[str, float]:
    where = (f"MetricName = {{metric:String}} AND {HOST} = {{host:String}} "
             f"AND TimeUnix >= now() - INTERVAL {{m:UInt32}} MINUTE {extra}")
    rows = ro_rows(counter_rate_sql("otel_metrics_sum", where),
                   {"metric": metric, "host": host, "m": minutes, "s": step})
    return {r["ts"]: float(r["value"]) for r in rows}


def _cpu(host: str, minutes: int, step: int) -> dict[str, float]:
    rows = ro_rows(f"""
        SELECT toString(b) AS ts, 100 * (1 - sumIf(inc, mode = 'idle') / nullIf(sum(inc), 0)) AS v FROM (
            SELECT toStartOfInterval(TimeUnix, INTERVAL {{s:UInt32}} SECOND) AS b, Attributes['mode'] AS mode,
                   greatest(max(Value) - min(Value), 0) AS inc
            FROM otel.otel_metrics_sum
            WHERE MetricName = 'node_cpu_seconds_total' AND {HOST} = {{host:String}}
              AND TimeUnix >= now() - INTERVAL {{m:UInt32}} MINUTE
            GROUP BY b, mode, Attributes['cpu']
        ) GROUP BY b ORDER BY b
    """, {"host": host, "m": minutes, "s": step})
    return {r["ts"]: float(r["v"]) for r in rows if r["v"] is not None}


def _ratio(num: dict, den: dict, used: bool = True) -> dict[str, float]:
    out = {}
    for ts, d in den.items():
        if ts in num and d:
            pct = num[ts] / d * 100
            out[ts] = 100 - pct if used else pct
    return out


def _series(values: dict[str, float]) -> list[dict]:
    return [{"ts": ts, "value": round(v, 3)} for ts, v in sorted(values.items())]


def _last(values: dict[str, float]):
    return round(values[max(values)], 2) if values else None


def _host_metrics(host: str, minutes: int, step: int) -> dict:
    root = "AND Attributes['mountpoint'] = '/'"
    nic = "AND Attributes['device'] NOT IN ('lo') AND Attributes['device'] NOT LIKE 'veth%' AND Attributes['device'] NOT LIKE 'br-%' AND Attributes['device'] NOT LIKE 'docker%'"
    return {
        "cpu_pct": _cpu(host, minutes, step),
        "memory_used_pct": _ratio(_gauge("node_memory_MemAvailable_bytes", host, minutes, step),
                                  _gauge("node_memory_MemTotal_bytes", host, minutes, step)),
        "disk_used_pct": _ratio(_gauge("node_filesystem_avail_bytes", host, minutes, step, root),
                                _gauge("node_filesystem_size_bytes", host, minutes, step, root)),
        "load1": _gauge("node_load1", host, minutes, step),
        "net_rx_bytes_per_s": _counter_rate("node_network_receive_bytes_total", host, minutes, step, nic),
        "net_tx_bytes_per_s": _counter_rate("node_network_transmit_bytes_total", host, minutes, step, nic),
        "disk_read_bytes_per_s": _counter_rate("node_disk_read_bytes_total", host, minutes, step),
        "disk_write_bytes_per_s": _counter_rate("node_disk_written_bytes_total", host, minutes, step),
    }


@router.get("/hosts")
def list_hosts(minutes: int = Query(15, ge=5, le=1440)):
    """Hosts reporting node-exporter metrics, with their latest utilisation."""
    hosts = ro_rows(f"""
        SELECT {HOST} AS host, ResourceAttributes['service.name'] AS source,
               toString(max(TimeUnix)) AS last_seen
        FROM otel.otel_metrics_gauge
        WHERE MetricName = 'node_load1' AND TimeUnix >= now() - INTERVAL {{m:UInt32}} MINUTE
        GROUP BY host, source ORDER BY host
    """, {"m": minutes})
    step = step_seconds(minutes, 15)
    for h in hosts:
        m = _host_metrics(h["host"], minutes, step)
        h.update({k: _last(v) for k, v in m.items()})
        cores = ro_rows(f"""SELECT uniqExact(Attributes['cpu']) AS n FROM otel.otel_metrics_sum
            WHERE MetricName = 'node_cpu_seconds_total' AND {HOST} = {{host:String}}
              AND TimeUnix >= now() - INTERVAL 10 MINUTE""", {"host": h["host"]})
        h["cpu_cores"] = cores[0]["n"] if cores else None
        worst = max(h.get("cpu_pct") or 0, h.get("memory_used_pct") or 0, h.get("disk_used_pct") or 0)
        h["status"] = "critical" if worst >= 90 else "warning" if worst >= 75 else "ok"
    return {"hosts": hosts}


@router.get("/hosts/{host}")
def host_detail(host: str, minutes: int = Query(60, ge=5, le=4320)):
    step = step_seconds(minutes)
    metrics = _host_metrics(host, minutes, step)
    if not any(metrics.values()):
        raise HTTPException(404, f"No node metrics for host '{host}'")
    return {"host": host, "minutes": minutes, "step_seconds": step,
            "series": {k: _series(v) for k, v in metrics.items()}}
