# Craftar inside the AI coder

An AI coder working in a generated workspace does not know the files are generated. `craftar mcp` tells it: registered as an MCP server, it lets the agent ask what is pending, why a file exists and what the Forge offers — and say "run `craftar sync`" instead of editing a generated file.

**In Claude Code, the plugin.** Install `craftar` first (`npm install -g craftar`, version 0.40.1 or later: an older one connects, but its `doctor` tool can run a repository's code), then:

```text
/plugin marketplace add llima/craftar-cli
/plugin install craftar@craftar
```

The plugin holds a `/craftar` skill and starts the `craftar` found on `PATH` in every project it is enabled for, with the seven reading tools only: never `--allow-writes`, never `--fetch`. In a project with no `craftar.yaml`, or in a subfolder of a workspace, the server reads as failed: it refuses to start, no tool is offered and nothing is written. If `craftar` comes from asdf or volta (or mise, once you trust the project's file), their shim runs first and a project's files can choose what runs when the server starts; a `node` from them was not measured, so assume the same. Claude Code starts the server once you trust the project, and from then on that project's `.claude/settings.json` `env` can choose what runs; a typed `claude mcp list` starts it in a folder you never trusted too, without that `env` (measured with Claude Code 2.1.318 on Linux). See [its README](../plugins/craftar/README.md) for that and for what it reaches before you enable it everywhere.

Register it by hand, in the AI coder's own MCP configuration — a file `sync` does not write (the user's own, not a generated `.mcp.json` or `.kiro/settings/mcp.json`):

```json
{ "mcpServers": { "craftar": { "command": "craftar", "args": ["mcp"] } } }
```

or for a whole team, as an ordinary `mcp` ingredient in the Forge, which `sync` writes to `.mcp.json` and `.kiro/settings/mcp.json` like any other server:

```yaml
# ingredients/mcp/craftar/ingredient.yaml
type: mcp
name: craftar
server:
  command: craftar
  args: [mcp]
```

The server answers for the directory it is started in; a client that starts its servers elsewhere needs `args: [mcp, --workspace, <dir>]`. The server also sees only the environment the client starts it with: `git`, `dotnet` and `docker` are looked for in the absolute entries of that `PATH` (a `node_modules/.bin` of the directory the server is started in, or of one above it, aside — see [*to 0.28.2*](upgrading.md#to-0282)), and the variables `doctor` checks are read there — so a client that starts its servers with a reduced `PATH` gets `git not found` from `doctor` (its `dotnet` and `docker` checks warn too, when the workspace uses them and its Forge loads), no commit for a Forge that is a directory and, when the Forge is a git URL, an error from `status`, `diff`, `explain`, `recipes` and `ingredients` — `targets` then answers the matrix unmarked, with a warning, and `doctor` reports `git` as an `error` and, of the workspace's checks, runs only `lock`.

**Letting it write.** Started with `--allow-writes` (`args: [mcp, --allow-writes]`), the server also lists `sync`, `add_recipe` and `remove_recipe`. The flag grants nothing by itself: each writing call reads this machine's registry and acts only when a person typed `craftar mcp allow-writes` in this workspace, in a terminal, for the Forge, ref and profile the server is pinned to — so a Forge that puts `--allow-writes` in its `craftar` ingredient makes the tools appear in every workspace that syncs it, and write in none until someone there consents. `craftar mcp revoke-writes` takes the consent back. The consent refuses to be recorded outside a terminal; the shell tools of Claude Code and Kiro run without one (measured on 2026-10-23: neither gives a program a terminal on stdin or stdout), so an agent cannot grant it through them — an agent that drives a real terminal could, and could type `craftar sync` there as well. `sync` never overwrites or removes a hand edit: a `drift`, an `orphan-drift` and a `collision` are skipped and listed, and a person resolves them with `craftar drift discard` or `craftar drift promote`. Writes are not locked against a `craftar sync` run at the same moment in a terminal: each writer reads every file again just before it writes or removes it, and a file that changed since it was read is kept and listed (`changed while craftar was writing — kept; run craftar sync again`); `add recipe` / `remove recipe` refuse when `craftar.yaml` changed while they ran.

**What the results hold.** A tool result goes wherever the AI coder sends its context, and the tools return the commands' data with three things left out: `doctor`'s checks about the rest of the machine (`$CRAFTAR_HOME`, the registry, the Forge cache), the on-disk content of a hand-edited MCP configuration file, and — from `diff` without a path — the bodies (it lists counts). Nothing else is filtered. So a result can hold: the content of a generated file with its hand edits, or of a file craftar never wrote that sits where it would write one (`diff` with a path, on a `drift` or a `collision`) — a hand-edited service file under `.craftar/` included; values a profile or `overrides.params` put into a generated file; the Forge's path or URL as `craftar.yaml` names it; the absolute path of the workspace and of a path Forge, the Docker Compose and .NET SDK versions found on this machine and the names of the variables a service fragment expects — names, never values (`doctor`); and **the names of every profile of the Forge and the workspace an ingredient was imported from** — the profiles beside each recipe in `recipes`, the origin in `explain`. In a Forge shared across clients those names can be client names — register the server only where that is acceptable.
