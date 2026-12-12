#!/bin/bash
# Run the UI test suites against a test server with a fake docker.
#
#   tests/e2e/run.sh              all suites (about 25 minutes)
#   tests/e2e/run.sh settings git only these
#   tests/e2e/run.sh --group 2    one of the four groups (CI runs them side by side)
#
# Each run starts from a fresh work folder (tests/e2e/.work): fixture stacks,
# a new database with the test admin, fake images, volumes and networks, a
# fake registry and a local Git server. Screenshots land there too.
# Needs port 5001 free: stop `npm run dev` first.
set -u

E2E="$(cd "$(dirname "$0")" && pwd)"
export E2E_REPO="$(cd "$E2E/../.." && pwd)"
export E2E_WORK="$E2E/.work"
W="$E2E_WORK"
# Registry logins of the test server and the fake docker, never your own
export DOCKER_CONFIG="$W/docker-config"
# Threat feeds of the Security page, served by the fake registry
export KONTAMA_KEV_URL="http://localhost:5055/kev.json"
export KONTAMA_EPSS_URL="http://localhost:5055/epss"

# Four groups of about the same length, in the order of a full run. A new
# suite goes into one of them.
GROUP1="auto git area details editor mobile5 stack palette dash interact theme logs8 images"
GROUP2="volumes update picker files bugs networks transfer fixes16 gitint templates csp"
GROUP3="arcane rowactions voldetail history settings registries scans security sbom imagedetail updates"
GROUP4="signatures enforcement activity logs jobs backups hints health users tlsca oidc review"
ALL="$GROUP1 $GROUP2 $GROUP3 $GROUP4"
if [ "${1:-}" = "--group" ]; then
    case "${2:-}" in
        1) SUITES="$GROUP1" ;;
        2) SUITES="$GROUP2" ;;
        3) SUITES="$GROUP3" ;;
        4) SUITES="$GROUP4" ;;
        *) echo "Groups: 1 to 4"; exit 2 ;;
    esac
else
    SUITES="${*:-$ALL}"
fi

for s in $SUITES; do
    [ -f "$E2E/suites/$s.js" ] || { echo "No suite named $s. Suites: $ALL"; exit 2; }
done
for cmd in node python3 git; do
    command -v "$cmd" > /dev/null || { echo "$cmd is needed"; exit 2; }
done
# Start the browser once: the full Chromium or only its headless shell will do
if ! (cd "$E2E_REPO" && node -e 'require("playwright").chromium.launch().then(b => b.close()).then(() => process.exit(0), () => process.exit(1))') 2> /dev/null; then
    echo "The Playwright browser is missing. Install it once with: npx playwright install chromium"
    exit 2
fi
if (exec 3<> /dev/tcp/127.0.0.1/5001) 2> /dev/null; then
    echo "Port 5001 is in use. Stop the dev server (npm run dev) first."
    exit 2
fi
if [ ! -f "$E2E_REPO/frontend-dist/index.html" ]; then
    echo "Building the frontend..."
    (cd "$E2E_REPO" && npm run build:frontend > /dev/null) || exit 1
fi

stop_all() {
    pkill -f "$W/seed-start.mts" 2> /dev/null
    pkill -f "$W/registry.js" 2> /dev/null
    pkill -f "$W/oidc.js" 2> /dev/null
    pkill -f "$W/gitsrv/server.js" 2> /dev/null
    pkill -f "http.server 8060" 2> /dev/null
}
trap stop_all EXIT
stop_all
sleep 1

# Fresh work folder
rm -rf "$W"
mkdir -p "$W/dk-data"
cp -r "$E2E/env/." "$W/"
mv "$W/stacks" "$W/dk-stacks" || { echo "The fixture stacks are missing from tests/e2e/env/stacks"; exit 1; }
chmod +x "$W/fakebin/docker" "$W/gitreset.sh"
cp "$W/images.seed" "$W/images.jsonl"
cp "$W/networks.seed" "$W/networks.jsonl"
rm -f "$W/feed-calls.log"
cp "$W/volumes.seed" "$W/volumes.jsonl"
cp -r "$W/fakevols.seed" "$W/fakevols"
if [[ " $SUITES " == *" arcane "* ]]; then
    node "$W/arcane-mirror.js" "$E2E/.cache/arcane"
    mkdir -p "$W/arcane"
    [ -d "$E2E/.cache/arcane" ] && cp -r "$E2E/.cache/arcane" "$W/arcane/mirror"
fi

# An extra root certificate, as behind a proxy that inspects HTTPS: Trivy
# and cosign then run through docker create, cp and start
openssl req -x509 -newkey rsa:2048 -nodes -keyout "$W/extra-ca.key" -out "$W/extra-ca.pem" -days 30 -subj "/CN=Kontama Test Inspection CA" 2> /dev/null
rm -rf "$W/created" "$W/tool-ca.log"

# Helpers and the server
node "$W/registry.js" > "$W/registry.log" 2>&1 &
E2E_WORK="$W" node "$W/oidc.js" > "$W/oidc.log" 2>&1 &
rm -f "$W/oidc-calls.log"
cd "$E2E_REPO" || exit 1
PATH="$W/fakebin:$PATH" KONTAMA_DATA_DIR="$W/dk-data" KONTAMA_STACKS_DIR="$W/dk-stacks" \
    NODE_EXTRA_CA_CERTS="$W/extra-ca.pem" nohup npx tsx "$W/seed-start.mts" > "$W/server.log" 2>&1 &
for _ in $(seq 60); do
    grep -aq Listening "$W/server.log" && break
    sleep 1
done
grep -aq Listening "$W/server.log" || { echo "The test server didn't start, see $W/server.log"; exit 1; }
(cd "$W" && NODE_PATH="$E2E_REPO/node_modules" node setup-admin.js) || exit 1

# Suites
failed=""
cd "$W" || exit 1
for t in $SUITES; do
    [ "$t" = git ] && ./gitreset.sh > /dev/null 2>&1
    [ "$t" = gitint ] && ./gitreset.sh > /dev/null 2>&1
    [ "$t" = auto ] && ./gitreset.sh > /dev/null 2>&1
    [ "$t" = networks ] && cp networks.seed networks.jsonl
    # images removes the dangling images, signatures checks one; updates adds some
    [ "$t" = signatures ] && cp images.seed images.jsonl
    [ "$t" = updates ] && cp images.seed images.jsonl
    [ "$t" = enforcement ] && cp images.seed images.jsonl
    [ "$t" = jobs ] && cp images.seed images.jsonl
    started=$SECONDS
    timing=()
    [ "${E2E_TIMING:-}" = 1 ] && timing=(--require "$W/timing.js")
    out=$(NODE_PATH="$E2E_REPO/node_modules" timeout 300 node "${timing[@]}" "$E2E/suites/$t.js" 2>&1)
    code=$?
    took="$((SECONDS - started)) s"
    echo "$out" > "$W/$t.log"
    ok=$(echo "$out" | grep -cE "^(ok|PASS)")
    fl=$(echo "$out" | grep -c "^FAIL")
    [ "$code" -ne 0 ] && fl=$((fl + 1))
    if [ "$fl" -gt 0 ] || [ "$ok" -eq 0 ]; then
        failed="$failed $t"
        echo "✗ $t: $ok passed, $fl failed ($took)"
        # The failed checks and the end of the output, so the CI log shows
        # what went wrong without downloading the artifact
        echo "$out" | grep -E "^FAIL" | head -5 | sed 's/^/    /'
        echo "    --- last lines of $t.log ---"
        echo "$out" | tail -n 25 | sed 's/^/    /'
    else
        echo "✓ $t: $ok passed ($took)"
    fi
done

# Every socket event needs a role in backend/permissions.ts; the server
# warns once about events without one
if grep -aq "Events without a role" "$W/server.log"; then
    failed="$failed permissions"
    echo "✗ permissions: $(grep -a -o "Events without a role.*" "$W/server.log" | head -1)"
fi

# The browser reports what the Content-Security-Policy blocked; the server
# logs each block once. The csp suite's own self-test aside: its page, and
# the frame it embeds Kontama in (reported for the origin only)
if grep -a "CSP blocked" "$W/server.log" | grep -v "/csp-selftest" | grep -vq "(frame-ancestors)"; then
    failed="$failed csp"
    echo "✗ csp: $(grep -a -o "CSP blocked.*" "$W/server.log" | grep -v "/csp-selftest" | grep -v "(frame-ancestors)" | sort -u | head -3 | tr '\n' ' ')"
fi

echo
if [ -n "$failed" ]; then
    echo "Failed:$failed after $((SECONDS / 60)) min (logs and screenshots in $W)"
    exit 1
fi
echo "All passed in $((SECONDS / 60)) min (screenshots in $W)"
