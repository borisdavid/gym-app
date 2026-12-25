#!/usr/bin/env bash
# Chiffre l'entrée standard pour la clé privée de Boris (AES-256-GCM, clé enveloppée en RSA-OAEP).
exec openssl cms -encrypt -binary -stream -outform DER -aes-256-gcm \
  -recip "$(dirname "$0")/cle-publique.pem" -keyopt rsa_padding_mode:oaep -keyopt rsa_oaep_md:sha256
