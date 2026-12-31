# Remote Forge and CI

## Remote Forge

`forge:` may be a git URL — `https://…`, `ssh://…`, `file://…`, or the SCP-like `git@host:org/forge.git` (any SSH user) — with an optional `ref`: a branch (followed: its tip at each fetch), a tag or a full 40-hex SHA (fixed); `refs/heads/<x>` / `refs/tags/<x>` when a name is both; no `ref` follows the remote's default branch. Abbreviated SHAs are refused. A `ref` next to a path `forge:` is ignored, with a warning.

- **The cache.** Each machine keeps one copy per URL in `$CRAFTAR_HOME/forges/` (`~/.craftar` by default): a bare repository and one tree per resolved commit, never written by Craftar, shared by every workspace on the machine. Each tree holds the commit's bytes on every platform: the host's `core.autocrlf`, `core.eol` and global attributes file do not apply to it; the Forge's own `.gitattributes` does. Trees unused for 14 days are removed after a fetch. `craftar cache prune` removes whole entries nothing uses and old trees on demand (see [*Commands*](commands.md)). The cache and the workspace registry ([its page](workspace-registry.md)) are the two places, both under `$CRAFTAR_HOME`, where Craftar writes outside a workspace and a Forge on its own.
- **The network.** `sync` (with `--check` and `--dry-run`) and `diff --exit-code` fetch first and exit 1 when they cannot; `status`, `diff`, `explain`, `ls`, `recipes`, `ingredients`, `add recipe`, `remove recipe`, `forge variants` and `forge diff` fall back to the cached copy with a warning; `--offline` uses the cached copy on purpose; with no cached copy every one of them exits 1. `targets` never fetches: it reads the cached copy, and without one prints the matrix unmarked, with a warning. A full SHA already cached is not fetched again.
- **Authentication belongs to git** (credential helper, SSH agent). A URL holding credentials (`https://user:token@…`, a password in any scheme) is refused in `craftar.yaml` and `craftar.local.yaml`, naming the file and never the value. In CI, see [*In CI*](#in-ci), or configure git (e.g. a credential helper or an SSH deploy key), never a token in `forge:`; without a terminal, git does not prompt.
- **Writing into the Forge** stays local: `import`, `forge unify` and `forge promote` need a clone passed as `--forge <dir>`; Craftar never pushes. After importing into the clone, push it for `sync` to see the import.
- **`craftar.local.yaml`** may override `forge:` (a local clone while you work on the Forge); every planning command then warns not to commit `craftar.lock` or the generated files.

## In CI

Two thin files in this repository make a pull request fail when a workspace's generated harness is out of step with its Forge. `craftar sync --check` is the verdict, and its exit code is the step's; they write nothing to the workspace and ask for no write permission. They add annotations (at most ten) and a job summary naming each file and its state, never a file's content, and an output `result`: `in-sync`, `out-of-sync` or `error`, unset when the install itself failed. The action was run on GitHub's `ubuntu-latest` and `windows-latest` runners; the Azure template has not run on a real agent.

GitHub Actions:

```yaml
- uses: actions/checkout@<full commit SHA>
- uses: llima/craftar-cli/ci/github@<full commit SHA or v-tag>
  with:
    version: <exact craftar version>
    forge-origin: https://github.com          # only for a private Forge
    forge-token: ${{ secrets.FORGE_READ_TOKEN }}
```

Azure Pipelines, a step template read through a GitHub service connection:

```yaml
resources:
  repositories:
    - repository: craftar
      type: github
      name: llima/craftar-cli
      ref: <full commit SHA>
      endpoint: <a GitHub service connection>
steps:
  - checkout: self
  - template: ci/azure/check.yml@craftar
    parameters:
      version: <exact craftar version>
      forgeOrigin: https://dev.azure.com      # only for a private Forge
      forgeToken: $(System.AccessToken)
```

- **Inputs.** `version` is required and exact: no default, no range. `workspace` defaults to `.`; a second use in one Azure job needs its own `stepName`. `setup-node` changes the job's `node` for later steps too, and `node-version` (`nodeVersion`) is there for that; it must be 22 or above.
- **Pinning.** Pin the wrapper to a full commit SHA or a `v<version>` tag; a change under `ci/` reaches a moving reference the moment it merges. An Azure task can be pinned by its major only (`UseNode@1`). `craftar` is installed exactly, but what it depends on floats within its `^` ranges.
- **A private Forge's token.** `forge-token` (`forgeToken`) needs `forge-origin` (`forgeOrigin`), `https://<host>[:port]` in lowercase, written in the workflow and never read from `craftar.yaml`, which a pull request controls. The token travels as an HTTP header for that origin, in the environment of the check alone, with redirects off, and its Base64 form is masked too. A repository on the same host is reached with it, so scope it as narrowly as the host allows. A pull request from a fork receives no secret, and the step says so. The checkout's own credential is not read: a private Forge on the same host still needs `forge-token`. On Azure the header carries `forgeTokenUser` (empty by default) and the token in HTTP Basic, the form a PAT takes; whether `$(System.AccessToken)` works in that form was not verified.
- **The Forge moved.** With a `ref` that follows a branch, a pull request unrelated to the Forge fails once the Forge moves: that is what `sync --check` means. Where that is unwanted, pin `ref` to a tag or a SHA, or run the job on a schedule instead of on pull requests.
- **What it does not prove.** A pull request that edits `craftar.yaml` and `craftar.lock` together can pass: the check proves consistency, not that the Forge is the right one. Protect those files with `CODEOWNERS` if that matters. A `craftar.local.yaml` in the checkout is refused, and a failed fetch fails, since each run has its own `CRAFTAR_HOME` and no cached copy to fall back on.
- **Another CI system.** Install Node 22 or above; in a directory outside the checkout, with a `package.json` of its own, run `npm install --ignore-scripts craftar@<exact version>`, so that a project `.npmrc` is not read; run `craftar sync --check --workspace <dir>` from outside the checkout. Exit 0 is in sync; exit 1 is out of sync or could not check. `NO_COLOR=1` removes the colour. Give git a credential by its own means, never in `forge:`.
