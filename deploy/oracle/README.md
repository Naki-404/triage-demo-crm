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
   git archive --format=tar HEAD | ssh ubuntu@<ip> 'sudo mkdir -p /opt/qazaq-crm && sudo tar -x -C /opt/qazaq-crm'
   ```

3. On the VM, with the host name for the certificate (no own domain: `crm.<ip-with-dashes>.sslip.io`):

   ```bash
   cd /opt/qazaq-crm/deploy/oracle && sudo ./setup.sh crm.<ip-with-dashes>.sslip.io
   ```

`setup.sh` adds 4 GB of swap, installs Docker, opens ports 80 and 443 in the host firewall, writes the secrets to
`crm.conf` (mode 600, not in git), builds and starts the stack, then seeds the users and the demo year. The user
passwords are written to `/root/qazaq-crm-credentials.txt` and are never printed.

## Update

Copy the new code over `/opt/qazaq-crm` the same way and run `sudo ./setup.sh <host>` again: it rebuilds the image
and restarts the containers; `crm.conf`, the database and the uploads stay.

## Useful commands

```bash
cd /opt/qazaq-crm/deploy/oracle
sudo docker compose ps
sudo docker compose logs -f app
sudo docker compose exec db pg_dump -U crm crm > backup.sql
```
