# Getting started

## Quick start: no Forge yet

```bash
# In a terminal, craftar setup asks where the new Forge goes, its name, the first profile,
# the workspaces to start, the targets, and whether to add a starter rule.
cd C:/Projects/acme-portal-workspace
craftar setup

# Or pass everything for scripts and CI:
craftar setup --forge-dir C:/Projects/forge --profile acme-portal \
  --targets claude-code,kiro --workspace C:/Projects/acme-portal-workspace
```

`setup` creates the Forge in a directory that does not exist or is empty — `craftar.forge.yaml` at the lowest `schema:` the targets need, a `README.md`, the profile and, unless `--no-starter`, one rule (`project-conventions`) and the recipe `base` that lists it — makes it a git repository with one commit of those files (no remote, never pushed; `--no-git` skips git), then starts each workspace as `craftar init` would. A workspace that already holds `.claude/` can fill the Forge instead (`--import`): the import writes the profile and the ingredients, and the first sync adopts the workspace's files. It never opens an existing Forge — that is `craftar init`.

## Quick start: start an empty workspace from a Forge

```bash
# In a terminal, craftar init asks for what the flags do not give:
# the Forge, the profile, then the recipes and the targets to keep or adjust.
cd C:/Projects/acme-portal-workspace
craftar init

# Or pass everything for scripts and CI:
craftar init --workspace C:/Projects/acme-portal-workspace \
  --forge   C:/Projects/forge \
  --profile acme-portal
```

The workspace follows the profile's recipes and targets; `--add-recipe` / `--remove-recipe` adjust the recipes, and `--targets` writes the targets into `craftar.yaml`. When the directory already holds a harness, files equal to the Forge's are adopted and different ones are left as they are and reported — `craftar import` (below) brings them into the Forge.

A new client's first workspace starts its profile too:

```bash
# Creates profiles/initech/profile.yaml in the Forge directory (not committed), then the workspace on it
craftar init --workspace C:/Projects/initech-portal-workspace \
  --forge       C:/Projects/forge \
  --new-profile initech --like acme-portal
```

## Quick start: bring an existing workspace into a Forge

```bash
# 1. Import the harness of a Claude Code workspace into a (new or existing) Forge
craftar import --from claude-code \
  --workspace C:/Projects/acme-portal-workspace \
  --forge     C:/Projects/forge \
  --profile   acme-portal \
  --write-config          # writes craftar.yaml into the workspace

# 2. See what sync would do. On a freshly imported workspace everything is "adopt":
#    the files already on disk are exactly what the Forge produces, so they just become managed.
#    (A JSON file that differs only in whitespace is also "adopt"; the first sync rewrites it.)
craftar status --workspace C:/Projects/acme-portal-workspace

# 3. Generate + lock
craftar sync --workspace C:/Projects/acme-portal-workspace
```

From then on, change a rule in `forge/ingredients/rules/<name>/rule.md`, run `craftar sync` in each workspace (or `craftar sync --check` in CI) and every target is regenerated.
