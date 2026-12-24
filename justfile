set shell := ["bash", "-euo", "pipefail", "-c"]

# List the recipes
default:
    @just --list

# Install what a fresh clone needs
setup:
    npm ci
    cd raycast && npm ci
    cd extension && npm ci

# Run the command from source: just dev <link or ID> [options]
[positional-arguments]
dev *args:
    node src/cli.ts "$@"

# Run the Raycast extension in development mode
raycast-dev:
    cd raycast && npm run dev

# Build the browser extension into extension/dist/chrome and extension/dist/firefox
extension-build:
    cd extension && npm run build

# Rebuild the browser extension whenever a source file changes
extension-dev:
    cd extension && npm run dev

# Build the browser extension and zip each build for its store, into extension/dist
extension-zip:
    cd extension && npm run zip

# Run every check: the command's types, tests and lint, the Raycast extension's tests, build, types and lint, then the browser extension's types, tests and build
check:
    npm run typecheck && npm test && npm run lint
    # The build comes before the type check, because it writes raycast-env.d.ts.
    cd raycast && node --test test/*.test.ts && npm run build && npm run typecheck && npm run lint
    cd extension && npm run typecheck && npm test && npm run build

# Push the committed raycast/ folder to the Raycast store fork: just publish-raycast "<commit message>" [branch]
[positional-arguments]
publish-raycast *args:
    ./scripts/publish-raycast.sh "$@"
