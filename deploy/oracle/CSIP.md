# Connecting the Oracle CRM to CSIP

The CRM at `https://crm.<ip-with-dashes>.sslip.io` can feed CSIP through two channels. Both use what the CRM
already emits; nothing in the CRM code changes.

| Channel | Direction | What CSIP gets | Needs |
|---|---|---|---|
| Sentry | CRM pushes to CSIP | unhandled exceptions, 5xx answers, business warnings (`auth.login_failed`, failed checks, `ml.*`, `suspicious_input`) | CSIP reachable from the internet over HTTPS |
| Elasticsearch | CSIP polls an index | one ECS line per request (`crm-logs`), including attacks the CRM answered with 200 when the source has `scan_requests` | an Elasticsearch the CRM writes to and CSIP can read |

## 1. Sentry channel (ready on the server)

In CSIP (admin): **Sources → New source**

| Field | Value |
|---|---|
| Type | `sentry` |
| Name | `Qazaq CRM (Oracle)` |
| Services | the `qazaq-crm` service, so events are matched to it |

CSIP shows the source's **DSN**: `https://<public key>@<CSIP host>/<source id>`. The CRM sends to
`POST https://<CSIP host>/api/<source id>/envelope/` with the key in `X-Sentry-Auth`. CSIP's `BASE_URL` must be the
public HTTPS address, because the DSN host is taken from it.

On the CRM server:

```bash
ssh -i ~/.ssh/oracle_crm_ed25519 ubuntu@<ip>
cd /opt/qazaq-crm/deploy/oracle
sudo ./connect-csip.sh          # asks for the DSN without echo, restarts the app, sends a test warning
sudo ./connect-csip.sh --test   # one more test event: a failed sign-in -> auth.login_failed
sudo ./connect-csip.sh --off    # disconnect
```

The DSN is stored in `crm.conf` (mode 600) as `SENTRY_DSN`, with `SENTRY_ENVIRONMENT=oracle`. Personal data is not
sent (`SEND_DEFAULT_PII` stays off in production).

## 2. Elasticsearch channel (not deployed yet)

CSIP source settings once an Elasticsearch is available:

| Field | Value |
|---|---|
| Type | `elasticsearch` |
| URL | the Elasticsearch address CSIP can reach; its host must be in CSIP's `SOURCE_API_HOSTS` |
| Index | `crm-logs` |
| Service | `qazaq-crm` |
| Levels | `error`, `warning` (or `scan_requests` in the source config to read every line) |
| Poll interval | 30 s |
| API key | a read-only Elasticsearch API key for `crm-logs` |

CRM side: `LOG_SHIPPER=elasticsearch`, `ELASTICSEARCH_URL=<url>` (basic auth may go in the URL),
`ELASTICSEARCH_INDEX=crm-logs`. Until then the same lines are written to `/app/logs/crm-ecs.jsonl` in the `logs`
volume.

Fields of each request line: `@timestamp`, `trace.id`, `http.request.method`, `url.path`, `url.query` (masked),
`http.response.status_code`, `event.duration`, `client.ip`, `user.id`, `user_agent.original`, `log.level`
(error for 5xx, warning for 4xx, else info), `service.name=qazaq-crm`, `service.environment`, `message`; for 4xx/5xx
also the masked request body; `event.action`, `event.outcome`, `error.type`, `error.message` when the app recorded an
event; `http.request.headers.suspicious` for headers that look like injections.
