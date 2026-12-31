# Project templates

`craftar templates list` shows what the profile declares; `craftar templates install` runs the installs. **Nothing installs implicitly** — not `sync`, not `init`, not `doctor`.

A profile can list templates to install:

```yaml
# profiles/acme/profile.yaml
templates:
  - kind: dotnet-new
    source: https://pkgs.example.com/acme/nuget/v3/index.json
    packages:
      - Acme.Templates.Api
      - Acme.Templates.Front::2.1.0
```

A `kind` is a lowercase name (`dotnet-new`); a package is a NuGet ID, optionally with a version (`<id>::<version>`). A `source` is an `https://` URL with a host, in printable ASCII, and no user or password. There is no workspace layer: `craftar.yaml` and `craftar.local.yaml` cannot add or remove a template.

- **The store is the user's** — one per machine user, shared by every workspace; the last install of a package ID wins. Remove one with `dotnet new uninstall <package>`.
- **Feeds are additive** — a declared `source` is added to the feeds `dotnet` already uses, so an ID nobody reserved on a public feed can be served from there. Pin it with the team's own `NuGet.Config` at the workspace root (craftar looks there only, and generates none). `install` and `doctor` — the command, or the `doctor` tool of `craftar mcp` — warn when an entry declares a `source` and the root has no `NuGet.Config`.
- **Private feeds** — authentication is NuGet's (`NuGet.Config`, a credential provider, `--interactive`); craftar holds no token, and a `source` carrying a user or a password is refused and never printed. A `source` is printed as written by `list`, `--dry-run` and `install`: craftar refuses a user or a password in it, not a token in its path or query — keep those out of the profile.
- **`dotnet` comes from `PATH`** — craftar looks for it itself, in the absolute entries of `PATH` only (on Windows, a `dotnet.exe` or `dotnet.com` in an entry with a drive or a UNC host), and never in the workspace root unless `PATH` names it: a `dotnet` committed in a repository is not run by `install`, which runs there, or by `doctor`'s probe (the command's, or that of the `doctor` tool of `craftar mcp`), which runs in a temporary directory of its own. An empty or relative entry, an unset `PATH` and a `.cmd` / `.bat` shim are not used, and neither is a `node_modules/.bin` of the directory craftar is started in or of a directory above it — the entries `npx` and `npm` put first. The same lookup finds `git` and `docker`.
- **`global.json`** — the `dotnet` host honours the first `global.json` going up from its working directory and loads the SDK its `sdk.paths` names, so a repository could choose what `dotnet` runs. craftar reads that file as data first: `install` refuses (under `--dry-run` too) when it sets `sdk.paths` to anything but `"$host$"` or does not read as JSON, and `doctor`'s `dotnet` check warns. craftar reads comments as the host does (it also accepts trailing commas, which the host rejects — that only refuses more), and counts as not reading as JSON any form the two could read differently — a carriage return outside a CRLF, a `\u` escape, an unterminated comment, a control character inside a string, text after the root, the word `paths` somewhere it did not read a key or a value — and a file over 1 MiB. A `global.json` that only pins `sdk.version` is honoured by `install` as before; `doctor` probes in a directory of its own, so it reports the SDK on `PATH`, not the one the workspace pins.
- **Unknown kind** — an entry of a kind this craftar cannot install (`npm-create`, `nx`) is listed, skipped and warned; `install` then exits 1 (`--dry-run` still exits 0).
