#!/usr/bin/env bash
# Sets up an Ubuntu 24.04 server for the Versalo landing page. Safe to run again.
#
# From your machine:
#   rsync -a deploy/ root@HOST:/root/versalo-deploy/
#   ssh root@HOST 'SITE_HOSTS="185.233.45.87 versalo.185-233-45-87.sslip.io" \
#     DEPLOY_PUBKEYS="$(cat keys.pub)" bash /root/versalo-deploy/provision.sh'
#
#   SITE_HOSTS      addresses the site answers on; the first is the canonical one.
#                   An IP address gets a short-lived Let's Encrypt IP certificate.
#   DEPLOY_PUBKEYS  SSH public keys allowed to log in as the deploy user (CI, admin).
#
# Result:
#   Caddy (automatic HTTPS, HTTP/3) -> static Astro build + PHP-FPM pool for Laravel
#   users: deploy (uploads releases, no root), versalo (runs PHP, owns the database)
#   ufw (22, 80, 443), fail2ban, unattended security upgrades, key-only SSH, UTC clock
set -euo pipefail

: "${SITE_HOSTS:?set SITE_HOSTS, e.g. \"185.233.45.87\"}"
: "${DEPLOY_PUBKEYS:?set DEPLOY_PUBKEYS to one or more SSH public keys}"
HERE="$(cd "$(dirname "$0")" && pwd)"
CANONICAL="${SITE_HOSTS%% *}"
export DEBIAN_FRONTEND=noninteractive
APT=(apt-get -y -q -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold)

step() { printf '\n== %s\n' "$*"; }

step "Packages"
timedatectl set-timezone UTC
if [ ! -f /etc/apt/sources.list.d/caddy-stable.list ]; then
  "${APT[@]}" install curl gnupg debian-keyring debian-archive-keyring apt-transport-https
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key \
    | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt > /etc/apt/sources.list.d/caddy-stable.list
fi
apt-get update -q
"${APT[@]}" upgrade
"${APT[@]}" install caddy rsync sqlite3 ufw fail2ban unattended-upgrades \
  php8.3-cli php8.3-fpm php8.3-sqlite3 php8.3-mbstring php8.3-xml php8.3-intl php8.3-curl

step "Users and folders"
id deploy >/dev/null 2>&1 || useradd --create-home --shell /bin/bash deploy
id versalo >/dev/null 2>&1 || useradd --system --home-dir /var/lib/versalo --shell /usr/sbin/nologin versalo
usermod -aG versalo deploy # lets deploy read the .env to cache config, nothing more
install -d -o deploy -g deploy -m 755 /srv/versalo /srv/versalo/releases
install -d -o root -g versalo -m 750 /srv/versalo/shared
for dir in storage storage/app storage/logs storage/framework storage/framework/cache \
  storage/framework/cache/data storage/framework/views storage/framework/sessions; do
  install -d -o versalo -g versalo -m 2770 "/srv/versalo/shared/$dir"
done
install -d -o versalo -g versalo -m 750 /var/lib/versalo
install -d -o versalo -g adm -m 750 /var/log/versalo
[ -f /var/lib/versalo/database.sqlite ] || install -o versalo -g versalo -m 640 /dev/null /var/lib/versalo/database.sqlite

step "Laravel environment (/srv/versalo/shared/.env)"
if [ ! -f /srv/versalo/shared/.env ]; then
  key="base64:$(head -c 32 /dev/urandom | base64)"
  sed -e "s|^APP_KEY=.*|APP_KEY=${key}|" -e "s|^APP_URL=.*|APP_URL=https://${CANONICAL}|" \
    "$HERE/env.production" > /srv/versalo/shared/.env
fi
sed -i "s|^APP_URL=.*|APP_URL=https://${CANONICAL}|" /srv/versalo/shared/.env
chown root:versalo /srv/versalo/shared/.env
chmod 640 /srv/versalo/shared/.env

step "Release scripts and permissions"
install -o root -g root -m 755 "$HERE/versalo-activate" /usr/local/bin/versalo-activate
install -o root -g root -m 755 "$HERE/versalo-artisan" /usr/local/bin/versalo-artisan
cat > /etc/sudoers.d/versalo-deploy <<'EOF'
# The deploy user may reload PHP after a release and run migrations as the API user.
deploy ALL=(root) NOPASSWD: /usr/bin/systemctl reload php8.3-fpm
deploy ALL=(versalo) NOPASSWD: /usr/local/bin/versalo-artisan
EOF
chmod 440 /etc/sudoers.d/versalo-deploy
visudo -cf /etc/sudoers.d/versalo-deploy

install -d -o deploy -g deploy -m 700 /home/deploy/.ssh
printf '%s\n' "$DEPLOY_PUBKEYS" | sed '/^\s*$/d; s/^/restrict /' > /home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys

step "PHP-FPM"
install -o root -g root -m 644 "$HERE/php-fpm-pool.conf" /etc/php/8.3/fpm/pool.d/versalo.conf
[ -f /etc/php/8.3/fpm/pool.d/www.conf ] && mv /etc/php/8.3/fpm/pool.d/www.conf /etc/php/8.3/fpm/pool.d/www.conf.disabled
sed -i 's/^;\?expose_php = .*/expose_php = Off/' /etc/php/8.3/fpm/php.ini /etc/php/8.3/cli/php.ini
php-fpm8.3 -t
systemctl enable php8.3-fpm >/dev/null
systemctl restart php8.3-fpm

step "Laravel scheduler (deletes signups older than 30 days)"
cat > /etc/systemd/system/versalo-scheduler.service <<'EOF'
[Unit]
Description=Versalo: Laravel scheduler
ConditionPathExists=/srv/versalo/current/backend/artisan

[Service]
Type=oneshot
User=versalo
Group=versalo
ExecStart=/usr/bin/php /srv/versalo/current/backend/artisan schedule:run --no-interaction
EOF
cat > /etc/systemd/system/versalo-scheduler.timer <<'EOF'
[Unit]
Description=Versalo: run the Laravel scheduler every minute

[Timer]
OnCalendar=*-*-* *:*:00
AccuracySec=1s

[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
systemctl enable --now versalo-scheduler.timer >/dev/null

step "Caddy"
{
  cat "$HERE/Caddyfile"
  for host in $SITE_HOSTS; do
    printf '\n%s {\n' "$host"
    if [[ "$host" =~ ^[0-9.]+$ || "$host" == *:* ]]; then
      # Let's Encrypt issues IP-address certificates only with its short-lived profile.
      printf '\ttls {\n\t\tissuer acme {\n\t\t\tprofile shortlived\n\t\t}\n\t}\n'
    fi
    printf '\timport versalo\n}\n'
  done
} > /etc/caddy/Caddyfile
install -d -o caddy -g caddy -m 750 /var/log/caddy
caddy fmt --overwrite /etc/caddy/Caddyfile
# Validate as the service user: validating opens the log files, and files created
# by root here would be unwritable for Caddy afterwards.
runuser -u caddy -- caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
chown -R caddy:caddy /var/log/caddy
systemctl enable caddy >/dev/null
systemctl reload-or-restart caddy

step "Firewall, fail2ban, automatic security updates"
ufw allow OpenSSH >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw allow 443/udp >/dev/null # HTTP/3
ufw --force enable >/dev/null
systemctl enable --now fail2ban >/dev/null
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
EOF

step "SSH: keys only"
cat > /etc/ssh/sshd_config.d/10-versalo.conf <<'EOF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
EOF
sshd -t
systemctl reload ssh

step "Done"
echo "Canonical address: https://${CANONICAL}"
ufw status | sed -n '1,12p'
