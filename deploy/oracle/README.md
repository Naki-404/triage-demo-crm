# Deploy on an Oracle Cloud VM

One small VM runs three containers with Docker Compose: the CRM image (built from the repository `Dockerfile`),
PostgreSQL 17 and Caddy, which gets a Let's Encrypt certificate and proxies HTTPS to the app.

The CRM runs as production: `CRM_MODE=clean`, the stand API off, its own secrets. Vulnerable and experiment
modes are not for a server reachable from the internet.

## First deploy

1. A VM with Ubuntu 24.04 (Always Free: `VM.Standard.A1.Flex`, or `VM.Standard.E2.1.Micro` when Ampere capacity
   is out), a public IPv4 address and ingress rules for TCP 22, 80 and 443 in the subnet's security list.
2. Copy the repository to `/opt/qazaq-crm` on the VM, for example from a clean checkout:

   ```bash
   git archive --format=tar HEAD | ssh ubuntu@<ip> 'sudo mkdir -p /opt/qazaq-crm && sudo tar --no-same-owner -x -C /opt/qazaq-crm'
   ```

3. Harden the host (updates, SSH, fail2ban, backups; see below), then reboot if it prints `REBOOT REQUIRED`:

   ```bash
   cd /opt/qazaq-crm/deploy/oracle && sudo ./harden.sh
   ```

4. On the VM, with the host name for the certificate (no own domain: `crm.<ip-with-dashes>.sslip.io`):

   ```bash
   cd /opt/qazaq-crm/deploy/oracle && sudo ./setup.sh crm.<ip-with-dashes>.sslip.io
   ```

`setup.sh` adds 4 GB of swap, installs Docker, opens ports 80 and 443 in the host firewall, writes the secrets to
`crm.conf` (mode 600, not in git) and derives `db.env` and `site.env` from it, so PostgreSQL and Caddy see only
their own settings, builds and starts the stack, then seeds the users and the demo year. The user
passwords are written to `/root/qazaq-crm-credentials.txt` and are never printed.

## Protection

**Oracle Cloud.** The security list lets in only TCP 22, 80 and 443. The instance serves metadata only through
IMDS version 2, and the Cloud Guard workload protection plugin of the Oracle Cloud Agent is on.

**Host** (`harden.sh`, safe to re-run):

- all updates installed; security updates every night, reboot for a new kernel at 04:00 Almaty (23:00 UTC);
- SSH: keys only, only the `ubuntu` user, no root login, no forwarding, 3 attempts per connection;
- fail2ban: 5 failed SSH logins in 10 minutes ban the address for an hour, repeat offenders for a week;
- rpcbind (port 111) off; kernel and network sysctl hardening; system journal capped at 200 MB;
- Docker: rotated logs, `no-new-privileges`, `live-restore`; containers cannot reach the instance metadata
  service (`169.254.0.0/16`), except DNS.

**Containers** (`compose.yml`): read-only root file systems, all Linux capabilities dropped except the few the
database and Caddy need, no privilege gain, memory and process limits, rotated logs. Only Caddy publishes ports.

**Caddy** (`Caddyfile`): HTTPS only (HSTS from the app), a Content Security Policy that allows only the site's own
scripts, styles, fonts and API, no `Server`/`Via` headers, header and body timeouts against slow clients, a 6 MB
request limit, and a 404 at the edge for scanner probes (`/.env`, `/.git`, `*.php`, `/wp-*` and similar).

**Application**: API docs and the OpenAPI schema are off in production; unknown `/api/*` paths and dotfiles get
404 instead of the SPA page. `ENVIRONMENT=production` also turns on the strict rules (`settings.strict_rules`) that the
lab stand leaves loose: contract links are signed with `SECRET_KEY` and expire after 30 days, leads sort only by known
columns, a document's type comes from its content, refunds of one payment are counted together. Passwords and tokens are
masked in the request log.

## Backups

Every night at 03:30 Almaty a systemd timer (`qazaq-crm-backup.timer`) writes a database dump (`pg_dump -Fc`) and
an archive of the uploaded files to `/var/backups/qazaq-crm` (root only) and keeps the last 14 of each. They stay
on the VM's boot volume, so copy them elsewhere for protection against losing the VM:

```bash
ssh ubuntu@<ip> 'sudo ls -1t /var/backups/qazaq-crm | head -2'
ssh ubuntu@<ip> 'sudo cat /var/backups/qazaq-crm/<file>' > <file>
```

Restore a dump into an empty database. `pg_restore --clean` alone would leave the tables of newer migrations behind, and
the next update would stop at a migration that finds its table already there.

```bash
cd /opt/qazaq-crm/deploy/oracle
sudo systemctl start qazaq-crm-backup.service   # save the present state: dropdb deletes it
sudo docker compose stop app
sudo docker compose exec -T db sh -c 'dropdb -U "$POSTGRES_USER" --force "$POSTGRES_DB" && createdb -U "$POSTGRES_USER" "$POSTGRES_DB"'
sudo cat /var/backups/qazaq-crm/crm-<stamp>.dump |
  sudo docker compose exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --exit-on-error'
sudo docker compose start app
```

## Update

Try the version in the [test environment](../test/README.md) first; it runs next to production on the same VM.

Copy the new code over `/opt/qazaq-crm` the same way and run `sudo ./setup.sh <host>` again: it rebuilds the image
and restarts the containers; `crm.conf`, the database and the uploads stay.

## Useful commands

```bash
cd /opt/qazaq-crm/deploy/oracle
sudo docker compose ps
sudo docker compose logs -f app
sudo systemctl start qazaq-crm-backup.service   # a backup now
sudo fail2ban-client status sshd                # banned addresses
```
