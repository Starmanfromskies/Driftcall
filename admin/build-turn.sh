#!/usr/bin/env bash
# From the repository root on Linux. No elevated privileges required.
set -euo pipefail
out=$(mktemp -d)
trap 'rm -rf -- "$out"' EXIT
cd server/turn
go mod verify
go test -timeout 60s ./...
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -mod=readonly -trimpath -buildvcs=false -ldflags="-s -w" -o "$out/lucid-turn" .
gzip -n -9 -c "$out/lucid-turn" > ../../admin/lucid-turn.gz
(
  printf 'Lucid TURN third-party notices\n'
  cat "$(go env GOROOT)/LICENSE"
  go list -deps -f '{{with .Module}}{{if not .Main}}{{.Path}} {{.Dir}}{{end}}{{end}}' . | sort -u | while read -r name dir; do
    test -n "$name" || continue
    printf '\n%s\n' "$name"
    find "$dir" -maxdepth 2 -type f \( -name "LICENSE*" -o -path "*/LICENSES/*" \) -print0 | sort -z | xargs -0 -r cat
  done
) > ../../admin/turn-notices.txt
