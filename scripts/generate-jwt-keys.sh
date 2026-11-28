#!/usr/bin/env bash
set -euo pipefail

TMP_KEY=$(mktemp)
trap 'rm -f "$TMP_KEY"' EXIT

openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$TMP_KEY" 2>/dev/null

echo "Add these two lines to your .env (single line each):"
echo ""
echo "JWT_PRIVATE_KEY=$(openssl pkcs8 -topk8 -nocrypt -in "$TMP_KEY" -outform DER | base64 -w0)"
echo "JWT_PUBLIC_KEY=$(openssl pkey -in "$TMP_KEY" -pubout -outform DER | base64 -w0)"
