#!/usr/bin/env bash
# Host hardening for the Qazaq CRM VM (Ubuntu 24.04 on Oracle Cloud). Safe to re-run.
# Run as root from this directory:  sudo ./harden.sh
# It does not reboot; it prints REBOOT REQUIRED when a new kernel waits.
set -euo pipefail
cd "$(dirname "$0")"
DEPLOY_DIR=$(pwd)
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a

# 1. Updates now, security updates every night, reboot for a new kernel at 04:00 Almaty (23:00 UTC)
apt-get update -q
apt-get -y -q -o Dpkg::Options::=--force-confold full-upgrade
apt-get -y -q install fail2ban unattended-upgrades
apt-get -y -q autoremove
cat > /etc/apt/apt.conf.d/52qazaq-unattended <<'EOF'
Unattended-Upgrade::Remove-Unused-Kernel-Packages "true";
Unattended-Upgrade::Remove-Unused-Dependencies "true";
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "23:00";
EOF
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
EOF

# 2. SSH: keys only, only the ubuntu user, no root, no forwarding. Checked before reload, so a typo cannot lock us out.
cat > /etc/ssh/sshd_config.d/10-qazaq-hardening.conf <<'EOF'
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
AuthenticationMethods publickey
AllowUsers ubuntu
X11Forwarding no
AllowTcpForwarding no
AllowAgentForwarding no
PermitTunnel no
MaxAuthTries 3
MaxSessions 4
LoginGraceTime 20
ClientAliveInterval 300
ClientAliveCountMax 2
EOF
sshd -t
systemctl reload ssh

# 3. fail2ban: ban an address for an hour after 5 failed SSH logins in 10 minutes; repeat offenders for a week
cat > /etc/fail2ban/jail.d/qazaq.local <<'EOF'
[DEFAULT]
backend = systemd
banaction = iptables-multiport
bantime = 1h
findtime = 10m
maxretry = 5

[sshd]
enabled = true

[recidive]
enabled = true
logpath = /var/log/fail2ban.log
backend = auto
bantime = 7d
findtime = 1d
maxretry = 3
EOF
systemctl enable --now fail2ban
systemctl restart fail2ban

# 4. Services nothing here uses: rpcbind (NFS) listens on port 111
systemctl disable --now rpcbind.socket rpcbind.service 2>/dev/null || true
systemctl mask rpcbind.socket rpcbind.service >/dev/null 2>&1 || true

# 5. Kernel and network settings (IP forwarding stays on: Docker needs it)
cat > /etc/sysctl.d/90-qazaq-hardening.conf <<'EOF'
kernel.kptr_restrict = 2
kernel.dmesg_restrict = 1
kernel.unprivileged_bpf_disabled = 1
net.core.bpf_jit_harden = 2
kernel.yama.ptrace_scope = 1
fs.protected_fifos = 2
fs.protected_regular = 2
fs.suid_dumpable = 0
net.ipv4.tcp_syncookies = 1
net.ipv4.conf.all.send_redirects = 0
net.ipv4.conf.default.send_redirects = 0
net.ipv4.conf.all.accept_redirects = 0
net.ipv4.conf.default.accept_redirects = 0
net.ipv4.conf.all.secure_redirects = 0
net.ipv4.conf.all.accept_source_route = 0
net.ipv4.conf.default.accept_source_route = 0
net.ipv4.conf.all.log_martians = 1
net.ipv4.icmp_echo_ignore_broadcasts = 1
net.ipv4.icmp_ignore_bogus_error_responses = 1
net.ipv6.conf.all.accept_redirects = 0
net.ipv6.conf.default.accept_redirects = 0
vm.swappiness = 10
EOF
sysctl -q --system

# 6. journald: at most 200 MB of system logs
mkdir -p /etc/systemd/journald.conf.d
cat > /etc/systemd/journald.conf.d/qazaq.conf <<'EOF'
[Journal]
SystemMaxUse=200M
EOF
systemctl restart systemd-journald

# 7. Docker daemon: rotated logs, no privilege gain, containers survive a daemon restart
cat > /etc/docker/daemon.json.new <<'EOF'
{
  "log-driver": "json-file",
  "log-opts": {"max-size": "10m", "max-file": "3"},
  "live-restore": true,
  "no-new-privileges": true,
  "icc": false
}
EOF
if ! cmp -s /etc/docker/daemon.json.new /etc/docker/daemon.json 2>/dev/null; then
  mv /etc/docker/daemon.json.new /etc/docker/daemon.json
  systemctl restart docker
else
  rm /etc/docker/daemon.json.new
fi

# 8. Containers may not reach the instance metadata service (credentials, SSH keys); DNS on the same address stays open.
cat > /usr/local/sbin/qazaq-docker-egress <<'EOF'
#!/bin/sh
# Re-applied after every Docker start (Docker rebuilds its chains)
set -e
iptables -N DOCKER-USER 2>/dev/null || true
for rule in "-d 169.254.0.0/16 -j DROP" \
            "-d 169.254.169.254/32 -p tcp --dport 53 -j RETURN" \
            "-d 169.254.169.254/32 -p udp --dport 53 -j RETURN"; do
  # shellcheck disable=SC2086
  iptables -C DOCKER-USER $rule 2>/dev/null || iptables -I DOCKER-USER 1 $rule
done
EOF
chmod 755 /usr/local/sbin/qazaq-docker-egress
cat > /etc/systemd/system/qazaq-docker-egress.service <<'EOF'
[Unit]
Description=Block containers from the instance metadata service
After=docker.service
PartOf=docker.service

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/qazaq-docker-egress

[Install]
WantedBy=docker.service
EOF

# 9. Nightly backup at 03:30 Almaty (22:30 UTC): database dump and uploaded files, the last 14 kept, root only
cat > /usr/local/sbin/qazaq-crm-backup <<EOF
#!/bin/sh
set -eu
dir=/var/backups/qazaq-crm
stamp=\$(date -u +%Y%m%d-%H%M)
umask 077
mkdir -p "\$dir"
cd "$DEPLOY_DIR"
docker compose exec -T db sh -c 'pg_dump -U "\$POSTGRES_USER" -d "\$POSTGRES_DB" -Fc' > "\$dir/crm-\$stamp.dump.part"
mv "\$dir/crm-\$stamp.dump.part" "\$dir/crm-\$stamp.dump"
tar -C /var/lib/docker/volumes/qazaq-crm_uploads/_data -czf "\$dir/uploads-\$stamp.tar.gz" .
ls -1t "\$dir"/crm-*.dump | tail -n +15 | xargs -r rm -f
ls -1t "\$dir"/uploads-*.tar.gz | tail -n +15 | xargs -r rm -f
EOF
chmod 700 /usr/local/sbin/qazaq-crm-backup
cat > /etc/systemd/system/qazaq-crm-backup.service <<'EOF'
[Unit]
Description=Back up the Qazaq CRM database and uploads
Requires=docker.service
After=docker.service

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/qazaq-crm-backup
EOF
cat > /etc/systemd/system/qazaq-crm-backup.timer <<'EOF'
[Unit]
Description=Nightly Qazaq CRM backup

[Timer]
OnCalendar=*-*-* 22:30:00 UTC
Persistent=true
RandomizedDelaySec=10m

[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
systemctl enable --now qazaq-docker-egress.service qazaq-crm-backup.timer
systemctl restart qazaq-docker-egress.service

echo "hardening applied"
[ -f /var/run/reboot-required ] && echo "REBOOT REQUIRED" || true
