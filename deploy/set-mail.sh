#!/bin/bash
# Puts the mailbox that sends the sign-up codes into the booking server's settings.
# The owner runs it on the server; the password is typed here and goes nowhere else:
#   ssh -t -i ~/.ssh/bazaakhazaa_vps root@45.76.199.91 bash /var/www/bazaakhazaa/deploy/set-mail.sh
# It checks that the mailbox lets us sign in before it writes anything.
set -euo pipefail
ENV=/etc/bazaakhazaa-booking.env

read -r -p 'Код илгээх и-мэйл хаяг (жишээ нь info@mergen-ard.com): ' user
read -r -s -p 'Тэр хаягийн нууц үг: ' pass; echo
case "$user" in *@*.*) ;; *) echo 'И-мэйл хаяг буруу байна.'; exit 1 ;; esac
case "$pass" in *"'"*|*$'\n'*) echo "Нууц үгэнд ' тэмдэг байгаа тул энэ скрипт бичиж чадахгүй."; exit 1 ;; esac

echo 'Шуудангийн сервертэй холбогдож шалгаж байна…'
if ! MAIL_U="$user" MAIL_P="$pass" python3 - <<'EOF'
import os, smtplib, ssl, sys
try:
    with smtplib.SMTP_SSL('mail.privateemail.com', 465, context=ssl.create_default_context(), timeout=20) as s:
        s.login(os.environ['MAIL_U'], os.environ['MAIL_P'])
except smtplib.SMTPAuthenticationError:
    print('Нэвтэрч чадсангүй: хаяг эсвэл нууц үг буруу.'); sys.exit(1)
except (OSError, smtplib.SMTPException) as e:
    print(f'Шуудангийн сервертэй холбогдож чадсангүй: {e.__class__.__name__}'); sys.exit(1)
EOF
then exit 1; fi

cp "$ENV" "/root/booking.env.bak-$(date +%Y%m%d-%H%M%S)"
sed -i '/^MAIL_USER=/d;/^MAIL_PASS=/d' "$ENV"
printf "MAIL_USER='%s'\nMAIL_PASS='%s'\n" "$user" "$pass" >> "$ENV"
chmod 600 "$ENV"
systemctl restart bazaakhazaa-booking
sleep 1
echo "Болсон. Сайтын тохиргоо: $(curl -s http://127.0.0.1:8090/api/config)"
