#!/usr/bin/env bash
# dechiffrer.sh <clé privée> <base.json.gz.cms> > base.json
set -euo pipefail
openssl cms -decrypt -binary -inform DER -inkey "$1" -in "$2" | gunzip
