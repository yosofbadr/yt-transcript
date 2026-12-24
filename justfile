set shell := ["bash", "-euo", "pipefail", "-c"]

# List the recipes
default:
    @just --list

# Install what a fresh clone needs
setup:
    npm ci
    cd raycast && npm ci

# Run the command from source: just dev <link or ID> [options]
[positional-arguments]
dev *args:
    node src/cli.ts "$@"

# Run the Raycast extension in development mode
raycast-dev:
    cd raycast && npm run dev

# Run every check: the command's types, tests and lint, then the extension's tests, build, types and lint
check:
    npm run typecheck && npm test && npm run lint
    # The build comes before the type check, because it writes raycast-env.d.ts.
    cd raycast && node --test test/*.test.ts && npm run build && npm run typecheck && npm run lint

# Push the committed raycast/ folder to the Raycast store fork: just publish-raycast "<commit message>" [branch]
[positional-arguments]
publish-raycast *args:
    ./scripts/publish-raycast.sh "$@"
