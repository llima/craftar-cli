# Local services

A workspace's local stack — a queue emulator, a cache — can be an ingredient. A **`service`** ingredient is a Docker Compose fragment plus the files it mounts:

```yaml
# ingredients/services/echo/ingredient.yaml
name: echo
type: service
files: [init/setup.sh]        # every other file written next to the fragment
executable: [init/setup.sh]   # a subset of files, written with mode 0755 (POSIX)
# binary: [init/logo.png]     # a subset of files copied as bytes — list it under files too
# compose: compose.yaml       # the fragment (this is the default)
params:
  greeting: { default: hello }
```

Every declared path — `compose` and each entry of `files`, `executable`, `binary` — is relative to the ingredient directory, with only letters, digits and `. _ @ + -` in each segment, no `.` or `..` segment (a leading `./` aside), and never `ingredient.yaml`. `files` lists neither the compose file nor a path twice — both, like `ingredient.yaml`, compared without regard to case, so `Init.sh` beside `init.sh` is refused. A file may be both `binary` and `executable`.

```yaml
# ingredients/services/echo/compose.yaml — a complete Compose file; paths are relative to it
services:
  echo:
    image: example/echo:1
    ports: ["8080:80"]
    environment:
      GREETING: "{{greeting}}"            # a craftar parameter, filled by sync
      TOKEN: ${ACME_TOKEN:-local}         # Compose's own variable, left for Compose
    volumes:
      - ./init:/init:ro
      - ${CRAFTAR_WORKSPACE}/projects:/src:ro
```

A recipe lists it like any ingredient (`service/echo`). `craftar sync` then writes, and records in `craftar.lock` under the owner `services`:

| Path | Content |
|---|---|
| `.craftar/services/<name>/<compose>` and each of its `files` | the fragment and its files, with sections expanded and `{{param}}` substituted — always written **LF without a BOM**, whatever the Forge holds (an init script with CRLF does not run in a Linux container). A file listed in `binary` is copied as bytes. |
| `.craftar/compose.yaml` | the stack: a Compose `include` of every fragment, in resolution order |
| `.craftar/.gitattributes` | `* -text`, so git never converts those line endings |

They are generated files like any other: `status`, `diff`, `sync --check` and `--overwrite-drift` treat them the same, and removing the last service from the recipes makes the next `sync` delete them. `sync` never runs Docker.

**The plan fails** when a fragment is not a YAML mapping, declares no service, declares a top-level `name` (the project name is craftar's) or `include` (every file of the stack is in the lock) — also when they arrive through a YAML merge key (`<<`): a fragment is checked as Compose reads it; when a service's `extends` names a `file` (it may extend a service of the same fragment), or when two fragments declare the same key under `services`, `volumes`, `networks`, `configs` or `secrets` — Compose would keep one silently. A file not listed in `binary` must be UTF-8 text. **It warns** when two fragments publish the same literal host port, and when a rendered file holds a secret-like value (the kind and the line, never the value): keep values out of the Forge and use `${NAME}`.

**Running it.** `craftar services up` runs `docker compose up -d` on the stack, `services down` stops it and `services status` shows it (see [*Commands*](commands.md)). They need Docker with its Compose plugin, found on `PATH` by the lookup that finds `dotnet` and `git` (see [*Project templates*](project-templates.md)); `up` needs Compose **2.20.0 or later** (the first with `include`), while `down` and `status` work on an older one. `sync` needs no Docker. `up` reads the lock, not the Forge: it comes up on what the last `sync` wrote, and refuses a file that is missing or edited rather than run something the lock does not record. Nothing runs Docker implicitly — not `sync`, not `init`, and `doctor` — the command, or the `doctor` tool of `craftar mcp` — only asks for the version. craftar adds no policy over what a fragment declares: a service runs with your Docker rights, as the hooks and scripts of a Forge run with yours.

- **The project** is `craftar-<slug>-<hash>`: the workspace directory's name, lowercased, every character outside `a-z 0-9 _ -` replaced by `-`, cut at 40, then the first 8 hex digits of the SHA-256 of the workspace's real path. It is computed, never written, so the files under `.craftar/` are the same on every machine and two checkouts are two projects. `services status` prints it. Moving a workspace changes it: stop the old one with `docker compose -p <old name> down`. A name that leaves nothing but dashes gives `craftar--<hash>`.
- **`${CRAFTAR_WORKSPACE}`** is set by `craftar services` to the workspace's real path, so a fragment can mount a repository of the workspace.
- **`.env`** at the workspace root is passed to Compose (`--env-file`) by `up`, and by `down` when it reads the stack, when it exists. With none there, `up` refuses a `.craftar/.env`, which Compose would read in its place; `down` does not. craftar never reads its values; `craftar doctor`'s `services-env` reads only its key names, and warns for each `${NAME}` a fragment uses with no default (`${NAME}`, `${NAME?…}`, `${NAME:?…}`) that is set neither in the environment nor there. Only the braced form is read. A key is read as `NAME=` at the start of a line. `CRAFTAR_WORKSPACE` is never reported.
- **Plain Compose** works too, for `logs`, `exec` and the rest: `CRAFTAR_WORKSPACE="$(pwd -P)" docker compose -p <project> -f .craftar/compose.yaml [--env-file .env] logs -f`.
- **Sections in a fragment.** A section marker is a whole line, so a Forge fragment holding one is not valid YAML until `sync` renders it, and `docker compose config` cannot be run on the Forge copy; `{{param}}` has no such cost.
- **Older craftar.** A Forge with a service ingredient needs this version in every workspace that reads it, whether or not the workspace uses the service — see [*Upgrading*](upgrading.md).
