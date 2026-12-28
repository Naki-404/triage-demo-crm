# Test environment

A second copy of the CRM on the production VM, for trying a version before it goes live. It runs the commit's own
`deploy/oracle/compose.yml` and `Caddyfile` with production's rules (`ENVIRONMENT=production`, `CRM_MODE=clean`), but with
its own database, secrets, network and images, and a smaller share of the VM. The VM opens no port for it: people reach
`https://crm-test.csip.dev` through a Cloudflare tunnel and sign in with their e-mail first.

The `experiment` and `vuln` modes do not belong here; they stay on the local stand.

## Ship a version

From the root of the repository, in PowerShell:

```powershell
.\deploy\test\ship.ps1                       # the commit checked out here
.\deploy\test\ship.ps1 feat/schedule         # any branch, tag or commit, pushed to GitHub or not
.\deploy\test\ship.ps1 (git stash create)    # with changes to tracked files that are not committed yet
.\deploy\test\ship.ps1 -ResetDb              # with a fresh demo database
```

| Command | Result |
|---|---|
| `.\deploy\test\ship.ps1 -Run status` | running and previous version, state of production, memory |
| `.\deploy\test\ship.ps1 -Run logs` | last 100 lines of the app |
| `.\deploy\test\ship.ps1 -Run rollback` | back to the previous version; run it again to return (see [Database](#database)) |

A release takes about a minute and a half, a few minutes when `requirements.txt` has changed. Until the restart in step 4
the running version keeps working:

1. The frontend is built on this computer from a clean copy of the commit, and sent with the backend over SSH.
2. The server builds the image `qazaq-crm-test:<commit>`.
3. The database is saved to `/var/backups/qazaq-crm-test` (the newest 5 are kept, and the one `rollback` needs).
4. The new version starts and applies its migrations. It has to answer through Caddy with its own version number and to
   find every table and column of its models in the database.
5. If it does not, the previous version comes back with the database it had.

If the connection breaks on the way, the server finishes the release on its own: see `-Run status`. If the server itself
goes down in the middle of a release, `status` says so, and the next release first puts the running version and its
database back; `rollback` does only that.

Ship only branches you trust: building the frontend runs the branch's code on this computer. When a branch changes
`deploy/oracle/compose.yml`, the file that decides what containers may do on the server, `ship.ps1` shows the change and
stops until you add `-AllowComposeChange`.

`/health` shows what is running, for example `0.2.0+feat-schedule.2c321c4b55`.

## Database

One demo database, the same demo year as production. The accounts are `admin`, `manager`, `viewer`, `aliya` and
`daniyar`; their passwords are generated once, survive `-ResetDb` and are kept on the VM:

```bash
sudo cat /root/qazaq-crm-test-credentials.txt
```

Branches with different migrations cannot take turns on one database. When the database has been through a migration that
the version being shipped does not have, or has with other content, the release stops before it changes anything and asks
for `-ResetDb`.

`rollback` keeps the data when both versions have the same migrations. Otherwise the previous version comes back with the
database it had, and the one in use until then is saved.

## Setup, once

1. **This computer.** Copy `ship.conf.example` to `ship.conf` (not in git) and fill in the server.
2. **Server.** The first `ship.ps1` creates everything under `/opt/qazaq-crm-test`.
3. **Cloudflare**, in the account that holds `csip.dev`. In this order, so that the address is never open to everyone:
   1. Zero Trust > Access controls > Applications > Create new application > Self-hosted and private: public hostname
      `crm-test.csip.dev`, an Allow policy with the team's e-mail addresses.
   2. Networking > Tunnels > Create a tunnel, name `qazaq-crm-test`. Nothing has to be installed.
   3. On the tunnel's Overview page copy the tunnel token: click the field to reveal it, Ctrl+A, Ctrl+C. Then
      `.\deploy\test\ship.ps1 -Run tunnel` and Enter: the token goes from the clipboard to the server, which connects.
   4. In the tunnel: Routes > Add route > Published application: `crm-test.csip.dev`, service URL `http://caddy:80`. In
      the same form open Additional application settings > Access and turn on "Protect with Access"; the AUD tag it asks
      for is on the "Additional settings" tab of the application from step 1. The tunnel then refuses requests that did
      not go through the sign-in, even if somebody deletes that application.

A network that asked for the address before it existed may need up to half an hour to find it.

Every `ship.ps1` ends with a look at the address from outside and switches the tunnel off if it opens without the sign-in.

## Production shares this VM

The VM has 1 GB of memory. The test containers have lower limits and a quarter of production's CPU weight, and are the
first to go when memory runs out; a release does not start with less than 200 MB free. To give everything back to
production for a while:

```bash
sudo docker compose -p qazaq-crm-test stop     # and "start" to bring it back
```

## What differs from production

The browser console shows two errors that production does not have: Cloudflare adds its own scripts to every page of
`csip.dev`, and the CRM's Content-Security-Policy blocks them.

A branch whose `deploy/oracle/Caddyfile` has no `CADDY_SERVER_OPTIONS` was made before the test environment. It runs here,
but sees every visitor under the tunnel's address and counts everybody's failed sign-ins together: merge `main` into it
once `main` has the test environment.

A release here does not prove:

- the Let's Encrypt certificate: TLS ends at Cloudflare;
- the `frontend` stage of the `Dockerfile`: CI builds the whole image;
- the request log file: it is off here (`LOG_SHIPPER=null`), because nothing keeps it from filling the shared disk;
- the connection to CSIP: `SENTRY_DSN` is empty, the test needs a CSIP source of its own (see [CSIP.md](../oracle/CSIP.md)).
