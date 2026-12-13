#!/usr/bin/env bash
# Variables communes. Aucun secret ici : hôtes passés par l'environnement.
set -euo pipefail
: "${OLD_HOST:?OLD_HOST (ssh Hostinger) requis}"
: "${NEW_HOST:?NEW_HOST (ssh OVH) requis}"
BASE=/opt/fluxer-jedi
confirm() { read -r -p "$1 Tape OUI pour continuer : " a; [[ "$a" == OUI ]] || { echo "Annulé."; exit 1; }; }
