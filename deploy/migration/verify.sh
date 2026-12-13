#!/usr/bin/env bash
# Usage : verify.sh <domaine> [IP pour --resolve]
d=${1:?domaine}; r=${2:+--resolve $d:443:$2}
curl -fsS $r -o /dev/null -w "HTTPS %{http_code}\n" "https://$d/" && echo "OK"
