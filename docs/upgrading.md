# Upgrading

What each release changed, newest first.

## to 1.11.0

- With a Forge given as a local folder inside a git work tree, a file inside a skill's folder that the Forge's git ignores is no longer rendered; `sync` names it in a warning, the files it wrote before become orphans (`sync --check` fails until the next `sync`, which removes them; a hand edited one stays as `orphan-drift`). `ingredient.yaml`, `SKILL.md` and every file of the other ingredient types read as before. Importing a workspace synced by an earlier version leaves such a file out of the import and names it in a warning, so the skill is reused rather than turned into a variant. Untracked files git does not ignore, a Forge that is no repository, a Forge folder git ignores whole and a Forge given by URL read as before.

## to 1.10.1

- `craftar mcp allow-writes` asks `Let craftar mcp --allow-writes write here [yes/no]: `. The answers it takes are unchanged: Enter alone, `n`, `no` and an ended input still answer no. No byte `sync` writes, no lock and no exit code changes.

## to 1.10.0

- `craftar doctor` gains the check `hook-command`, after `hooks-registered`: a `warn` per `claude-code` hook registration whose command starts a bare program name that is on no absolute `PATH` entry (on Windows a `.exe`, `.com`, `.cmd` or `.bat` there counts). A path, a variable, a quoted word, a shell builtin, a `shell: powershell` entry and an environment with no `PATH` are not judged. The check is additive and never above `warn`, so only `doctor --strict` can exit 1 where it did not.
- A Forge fetch that git refuses as not found or with no access (for example `Repository not found`, `Authentication failed`, `Permission denied (publickey)`, an HTTP 401 or 403) adds, after git's words, that the repository was not found or the git account this machine uses has no access to it, and to check which account the credential helper or SSH key answers with. Every other failure keeps its words. `doctor`'s fix for a remote Forge read offline names `craftar doctor --fetch`.
- `craftar mcp allow-writes` asks `Let craftar mcp --allow-writes write here? Type yes or no [no]: `. The answers it takes are unchanged.
- `craftar drift promote`: the refusals for something the Forge shares (D10, D16 for another profile, D17, D17 under a parent, D19) say that only the Forge's maintainers change it, and give the ways out: edit it in a clone of the Forge and open a pull request there, or `craftar drift discard <path>`. A recipe the workspace adds through `recipes.add` offers taking it out of `recipes.add` first. No exit code changes.
- The Claude Code plugin (0.1.4) README says how a `craftar` and a `node` from nvm reach the server, and that a git worktree without its own `craftar.yaml` reads as a failed server.

## to 1.9.0

- `status --json` gains `forge.newerTag`, always present and last in `forge`: the remote Forge's highest `vX.Y.Z` tag above a workspace `ref` that is itself a `vX.Y.Z` tag, else `null`. The `status` tool of `craftar mcp` and `craftar ui`'s workspace answer carry it too. A reader that compares `forge`'s keys exactly needs the new one. The text of `status` gains one line when there is such a tag. No byte `sync` writes, no lock, no exit code and no network call changes: the tags come from the fetch `status` already makes, or from the cached copy without one.

## to 1.8.0

- The `agents-md` warning `N <type> ingredient(s) have no AGENTS.md equivalent — skipped: …` is no longer printed for an ingredient another target of the workspace writes (it is aimed there and that target's cell is not unsupported), since nothing is lost: in a workspace whose targets are `claude-code` and `agents-md`, an agent, a command, a skill or an MCP server says nothing. It still names every ingredient no other target writes. `Plan.warnings` — `status --json`'s `warnings`, the tools of `craftar mcp`, `doctor`'s `plan` lines — loses those lines, so `doctor --strict` can now exit 0 where that warning was its only `warn`. No byte, key or other exit code changes.
- `opencode`: a remote MCP server whose `headers` is not an object is still dropped, now with a warning naming the server (never the value); an empty `headers` or `null` is left out silently, as before.
- `craftar drift promote`: a new variant whose base a recipe in the profile's own folder cites no longer refuses (`… local to this profile — promote does not edit a local recipe`): when the profile itself resolves that recipe, it is repointed in place to the variant, behind the same git gate and proof as a root recipe the profile alone resolves, and listed among the edited files (`--json`'s keys unchanged, `outcome` `variant`). One a workspace brings in through `recipes.add` is refused as D17, as is any local recipe when the profile does not resolve on its own; one this workspace removes (`recipes.remove`) that cites the base or reaches it through `extends` is still refused, and one a parent profile lists by name is refused, since no command writes a parent. A local recipe that reaches the base only through `extends` of a root recipe now follows that root recipe's rules (an edit in place, or D17); a parent's local recipe is still refused. Once a local recipe cites the variant, `forge unify` of that variant refuses until the recipe is edited back by hand, as for any local recipe citing a variant.
- `craftar setup`: the README of a new Forge gains *Where this Forge lives*, which advises keeping the Forge out of a workspace's git repository. A Forge already written keeps its README.

## to 1.7.0

- A new command, `craftar setup`: creates a Forge from scratch (or by importing a workspace's `.claude/`), makes it a git repository with one initial commit, and starts workspaces on it. It is the one craftar command that commits, only in the directory it creates or finds empty, never pushes. See [*Commands*](commands.md) and [*Quick start: no Forge yet*](getting-started.md#quick-start-no-forge-yet).
- `craftar` with no arguments, in a terminal, on a machine with no registered workspace, ends its help with `new here? run craftar setup`; `craftar --help`, `craftar help` and every run off a terminal keep their output.
- The interactive `craftar init`, when a Forge answer names a missing directory or one with no `craftar.forge.yaml`, adds `no Forge yet? run craftar setup to create one` before asking again; its flags form, exit codes and outputs are unchanged.
- No other command changes; no byte changes for a workspace already in sync.

## to 1.6.0

- A new target, `opencode` (`mvp`, OpenCode 2 or later): agents to `.opencode/agents/<name>.md` with `permissions` derived from their `tools`, commands to `.opencode/commands/<name>.md`, MCP servers to `.opencode/opencode.json` (`$schema` and `mcp.servers` only, `${NAME}` written `{env:NAME}`); rules reach OpenCode through `agents-md`, skills through `agent-skills` or, in folder form, `claude-code`. See [*Targets*](targets.md).
- A Forge file that names `opencode` in `targets` (an ingredient, a profile, a section's `targets=`) needs `schema: 18`; below it the load (or, for a section, the plan) fails naming that schema. A workspace may name it in `craftar.yaml` at any Forge schema.
- `craftar.lock` is written at schema 7 exactly when its `targets` or one of its entries names `opencode`; every craftar before 1.6.0 refuses that lock (`declares schema 7 … upgrade craftar`) and a `craftar.yaml` naming `opencode`. A lock at schema 6 now holds the 1.5.0 target names, `services` and the removed `gemini` only.
- `craftar targets`, `targets --json` and the `targets` tool of `craftar mcp` gain one row; `init`'s targets question and `--targets` list `opencode`.
- A workspace that does not name `opencode` sees no change: no byte, lock, warning or exit code.

## to 1.5.0

- **`copilot` writes `.github/mcp.json` — a change to the bytes `sync` writes.** A workspace that names `copilot` and resolves an MCP ingredient gets a new file at its next `sync`: `.github/mcp.json`, the servers under `mcpServers` with `${NAME}` kept, for the Copilot CLI; `.vscode/mcp.json` keeps its bytes. `sync --check` fails until it is synced and committed. A `.github/mcp.json` already written by hand is kept: it reads `collision` (unless it already holds the planned servers, when it is adopted), `sync` skips it and `sync --check` fails until it is removed or made equal to the plan. Like the other MCP files, a hand edit of it is refused by `drift promote`, and the `diff` tool of `craftar mcp` withholds it; `doctor`'s `mcp-launcher` names it beside `.vscode/mcp.json`.
- **`claude-code` leaves out an empty `tools` — a change to the bytes `sync` writes.** An agent with no `tools` and no raw frontmatter (one written in a Forge by hand; an imported agent keeps its frontmatter as it was) was written with a `tools: ` line, which the Copilot CLI rejects when it reads `.claude/agents/`; `.claude/agents/<name>.md` reads `update` at the next `sync`, the line removed.
- `targets --json` and the `targets` tool of `craftar mcp`: the `copilot` `mcp` cell's `output` lists `.github/mcp.json` too, and the `copilot` `command` and `mcp` notes change.
- The README says, per target, what was validated in each tool ([*Validated in each tool*](targets.md#validated-in-each-tool)); no other byte, lock or exit code changes.

## to 1.4.0

- **The `gemini` target is removed** — the declared exception in [*Compatibility*](compatibility.md): the Gemini CLI no longer accepts Google login for individuals. `GEMINI.md`, `.gemini/agents/` and `.gemini/commands/` are no longer written.
- The name `gemini` is refused in a workspace's `targets` (`craftar.yaml`, `craftar.local.yaml`), an ingredient's or a profile's `targets`, a section marker's `targets=` and `init --targets`, with the words `the gemini target was removed in craftar 1.4.0 (the Gemini CLI no longer accepts Google login for individuals) — remove gemini from targets; the antigravity target covers the same use`. A Forge whose profile or ingredient names it stops loading for every workspace that reads it until the name is removed.
- **A workspace that used `gemini`:** remove `gemini` from its `targets` (and from the Forge's), then run `craftar sync`. Every file the lock recorded for `gemini` is an orphan: one as craftar wrote it is removed, with the reason `orphan: the gemini target was removed in craftar 1.4.0`; one edited by hand is kept and listed as `orphan-drift`, and `sync --check` fails until it is deleted. The lock stays at schema 6 while such a file is kept, then is written at the schema its targets need. For the same use, `antigravity` reads `.agents/skills/` and `AGENTS.md` — add it to `targets` if you want a target there.
- A Forge at `schema: 17` still loads; the level allows no target. A lock at schema 6 is still read.
- `craftar targets`, `targets --json` and the `targets` tool of `craftar mcp` lose the `gemini` row (eight targets). `init`'s targets question and `--targets` no longer list it.
- A workspace that never named `gemini` sees no change in its bytes, lock or exit codes.

## to 1.3.0

- **Hooks for `codex` and `antigravity` — a change to the bytes `sync` writes.** A workspace that names `codex` or `antigravity` and resolves a `hook` ingredient with a `registration` gets a new file at its next `sync`: `.codex/hooks.json` (Claude Code's shape and names) or `.agents/hooks.json` (one named hook per ingredient, events and matchers translated); `sync --check` fails until it is synced and committed. Their hook skip warnings go, and new warnings say what a registration cannot express there (an event, a matcher, `args`, `shell`), a hook with no registration, a registration naming `CLAUDE_PROJECT_DIR`, and a hook whose files `claude-code` will not write. Codex reviews each hook in `/hooks` before running it; Antigravity's trust is not documented.
- `cursor` and `copilot` read hooks through `claude-code`: they run the hooks `.claude/settings.json` holds (`craftar settings apply`), so no file of theirs is written, and their hook skip warning goes when `claude-code` is among the targets and the hook is aimed at it.
- A new target, `gemini`: `GEMINI.md` (importing `AGENTS.md` when `agents-md` is a target), agents to `.gemini/agents/<name>.md`, commands to `.gemini/commands/<name>.toml`; skills through `agent-skills`; MCP servers and hooks not written (`.gemini/settings.json` is shared).
- A Forge file that names `gemini` in `targets` (an ingredient, a profile, a section's `targets=`) needs `schema: 17`; below it the load (or, for a section, the plan) fails naming that schema. A workspace may name it in `craftar.yaml` at any Forge schema.
- `craftar.lock` is written at schema 6 exactly when its `targets` or one of its entries names `gemini`; every craftar before 1.3.0 refuses that lock (`declares schema 6 … upgrade craftar`) and a `craftar.yaml` naming it. A lock at schema 5 now holds the 1.2.0 target names only.
- `targets --json` and the `targets` tool of `craftar mcp` gain one row, and the hook cells of `cursor`, `copilot`, `codex` and `antigravity` change.
- `drift promote` on `.codex/hooks.json` or `.agents/hooks.json` refuses: the file holds every hook ingredient's registration.
- The `diff` tool of `craftar mcp` withholds a hand-edited `.codex/hooks.json` or `.agents/hooks.json` (`content not shown: a hooks file may hold a value typed by hand`), as it withholds the MCP files; `craftar diff` shows it.
- A workspace that names neither `gemini`, `codex` nor `antigravity` sees no change in its bytes, lock or exit codes. What changes for every workspace is human-readable: `targets` and `targets --json` (above), and a hook in a workspace naming `cursor` or `copilot` is no longer warned when `claude-code` among the targets carries it (it is warned as before otherwise).

## to 1.2.0

- A new target, `codex`: agents to `.codex/agents/<name>.toml` (`name`, `description`, `developer_instructions`); rules reach Codex through `agents-md`, commands and skills through `agent-skills`; its MCP servers live in the shared `.codex/config.toml` and are not written.
- A new target, `antigravity`: rules to `.agents/rules/<name>.md`, always with a `trigger`; agents to `.agents/agents/<name>.md` (`model` written `inherit` unless Antigravity names it, `tools` dropped with a warning); MCP servers to `.agents/mcp_config.json` (a remote server's `url` as `serverUrl`); commands and skills through `agent-skills`. With `agents-md` among the targets, an always-on rule whose `targets` is the default is left to `AGENTS.md`, as for `cursor` and `copilot`: `craftar explain` on its `.agents/rules/` file names `AGENTS.md`, and the file a `[antigravity]` workspace stops writing when it adds `agents-md` is removed as `orphan: written to AGENTS.md only`.
- A Forge file that names `codex` or `antigravity` in `targets` (an ingredient, a profile, a section's `targets=`) needs `schema: 16`; below it the load (or, for a section, the plan) fails naming that schema. A workspace may name them in `craftar.yaml` at any Forge schema.
- `craftar.lock` is written at schema 5 exactly when its `targets` or one of its entries names `codex` or `antigravity`; every craftar before 1.2.0 refuses that lock (`declares schema 5 … upgrade craftar`) and a `craftar.yaml` naming them. A lock at schema 4 now holds the 1.1.0 target names only.
- `targets --json` and the `targets` tool of `craftar mcp` gain two rows.
- A Markdown link to a rule in a `cursor` or `copilot` body that names a rule the workspace does not have — or any rule link in a `codex` body — failed the plan in 1.1.0; it now resolves like the token form (`<x> (rule not in this workspace)`, with the warning).
- A workspace that names neither new target sees no change: no byte, lock, warning or exit code.

## to 1.1.0

- A new target, `cursor`: rules to `.cursor/rules/<name>.mdc`, agents to `.cursor/agents/<name>.md`, MCP servers to `.cursor/mcp.json`; commands and skills reach Cursor through the `agent-skills` target, hooks not yet.
- A new target, `copilot`: scoped rules to `.github/instructions/<name>.instructions.md` (`applyTo`), every always-on rule joined into `.github/copilot-instructions.md`, agents to `.github/agents/<name>.agent.md` (tools mapped to Copilot's aliases), commands to `.github/prompts/<name>.prompt.md`, MCP servers to `.vscode/mcp.json` (`servers`); a manual or an auto rule has no Copilot equivalent and is skipped with a warning; skills reach Copilot through the `agent-skills` target, hooks not yet; with `claude-code` also on, VS Code loads a scoped rule twice (it reads `.claude/rules/` too).
- A new target, `agent-skills`: the standard `.agents/skills/` folder read by Cursor, Copilot, Codex, Antigravity and others — skills copied there (a single-file skill in folder form), and commands written as skills only a person invokes (`disable-model-invocation: true`); a command and a skill with one name fail the plan.
- What a tool already reads in another target's file is not written twice: with `agents-md` among the targets, an always-on rule whose `targets` is the default is left to `AGENTS.md` by `cursor` and `copilot`; with `agent-skills`, a command whose `targets` is the default is left to `.agents/skills/` by `copilot`. `craftar explain` on such a file names the file that holds it (`AGENTS.md`, or `.agents/skills/<name>/SKILL.md`) and exits 0 — the `explain` tool of `craftar mcp` and `craftar ui` answer `{path, writtenTo, ingredient}` for it (the tool adds `warnings`) where they answered an error and a 404 — and a file one of these skips stops writing is removed as `orphan: written to AGENTS.md only` (or `.agents/skills/ only`). A "through `agent-skills`" cell is warned unless `agent-skills` is among the targets and the ingredient is aimed at it.
- A Forge file that names a new target in `targets` (an ingredient, a profile, a section's `targets=`) needs `schema: 15`; a workspace may name it in `craftar.yaml` at any Forge schema.
- `craftar.lock` is written at schema 4 when it names a new target; every craftar before 1.1.0 refuses that lock and a `craftar.yaml` naming a new target.
- A workspace that names no new target sees no change: no byte, lock, warning or exit code.

## to 1.0.0

- **Nothing changes**: no generated byte, lock, Forge schema, `--json` key, command, flag or exit code. 1.0.0 states the compatibility promise (see [*Compatibility*](compatibility.md)): from here on, breaking a command, a flag, an exit code, a tooling contract, the loading of a Forge schema or the reading of the lock needs a major version, and a change to generated bytes comes in a minor with an *Upgrading* line.

## to 0.64.0

- **A `docs:` block may use the mapping form of a `frontmatter` entry, `paths`, `relatedBase` and `cited`** ([*Forge layout › Docs block*](forge-layout.md#docs-block)). A Forge whose block uses one of them needs this release's `craftar docs validate` in every workspace that runs it: an older one (0.46.0 to 0.63.x) refuses the block with one `policy` line and exits 1. No other command reads the block, so `sync` and the rest are unchanged, and no Forge `schema:` moves.
- **`docs/README.md` under `uncovered: error` is no longer a finding** — one `error` less for a workspace that had it.
- **Four refusal texts of the block are reworded** to name the new keys: `docs block: docs — the docs block is a mapping with categories, uncovered, related, relatedBase and cited`, the two unknown-key texts (the block's and a category's, which now names `paths`) and `frontmatter is a list of key names and one-key mappings to value lists`.
- **`docs validate --json` may hold the id `cited`**; no key changes.

## to 0.63.0

- **A Kiro file is now written with the line endings of the file it replaces, LF when new, never a BOM.** A workspace already in sync changes no byte and no file reads `update` (hashes are EOL-normalized). A `.kiro/` file craftar wrote CRLF keeps CRLF. To turn tracked ones to what git holds, first make sure `.kiro/` is clean — commit or stash every uncommitted change, a hand-written steering file included, since the next step discards uncommitted edits to tracked `.kiro/` files — then `git ls-files -z -- .kiro | xargs -0 rm -f` and `git checkout -- .kiro` (with `core.autocrlf=input` they come back LF and `sync` keeps them so). kiro-cli 2.37.1 reads LF and CRLF alike (measured on Linux).

## to 0.62.0

- **`craftar import` no longer makes a variant of a rule only because its Forge base has a `description`**, which no target writes into a file: an otherwise equal source reuses the base, which keeps it. So a re-import can reuse a base where it made `rule/<name>--<profile>` — at `schema: 7`, one whose list the variant froze; a variant made that way before stays until you remove it.
- **`craftar import --prefer-kiro` given more than once takes every value**, where it kept the last; a name given twice across the flags is refused as within one (`--prefer-kiro: <name> is named twice`).

## to 0.61.0

- **`craftar services up` refuses a `.craftar/.env` when the workspace root has no `.env`**: Compose would have read it, unrecorded, in place of a root `.env`. Move it to `.env` at the workspace root, or remove it. `down` and `status` are unchanged.
- **Compose now runs in the workspace**: `services up`, `down` and `status` start `docker compose` with the workspace's real path as working directory, where they used the directory craftar was started in — which differed under `--workspace`.
- **More placeholders left as written are warned** in a Forge at `schema: 7`: `{{craftar.rules.index}}` in a description, a raw frontmatter (a rule's included), a script, a hook, a service or any file of a skill joins the one warning `… is expanded in rule and steering bodies only — left as written in <paths>`, so `doctor --strict` can exit 1 where it exited 0. No byte changes.
- **Under `agents-md.primary`, the Kiro resources check reads more**: a hand-written entry spelled with `\` is now checked, so one the plan does not write fails `sync --check`, `status` and `diff --exit-code` where it passed; an entry naming a `manual` steering file the plan writes is a new plan warning and a `warn` of `doctor`'s `kiro-resources`, so `doctor --strict` can exit 1. No byte changes.

## to 0.60.0

- **`craftar import` refuses to rewrite whole a Forge file git does not hold**: a `<name>--<profile>` variant, a local rewritten under `--local=auto` or `always`, or a section value held in a file, whose bytes would change and which has an uncommitted or untracked edit — or lies in a Forge that is not a git repository — is refused, naming each path, with the Forge untouched (exit 1); commit the Forge, or discard the edit, and re-run. A path the import only creates needs nothing, so a first import into a new directory works as before.
- **Every command that writes into a Forge replaces a file instead of writing into it** (`import`, `forge unify` and its `--prune-recipes`, `forge promote`, `forge localize`, `forge share`, `forge sections extract`, `drift promote`): the new content goes to a temporary sibling (`.<name>.craftar-<pid>-<hex>.tmp`) renamed over the file, so a failure never leaves a file half-written — a run killed between the two can leave that sibling behind: delete it — and a hard link to a file outside the Forge is replaced, no longer written through. A file keeps its mode — not its owner, ACLs or extended attributes, since it is a new file — a read-only file is still refused, and a symbolic link inside the Forge is still written through. A file `forge promote`, `forge localize` and `forge share` copy or move now keeps its source's mode, so a script keeps its exec bit. On Windows a file another program holds open is retried for two seconds before the command fails. No generated byte changes.

## to 0.59.0

- **A Forge can declare `schema: 14`**, which includes 13 and below, and there a param can be a list, `type: list`, cited through a filter — `py`, `ps`, `sh`, `json`, `yaml-items` or `join: "<sep>"` ([*Forge layout*](forge-layout.md)). Every craftar before 0.59.0 refuses a `schema: 14` Forge. No command raises the schema; below it no byte, warning, `--json` value or exit code changes, except that a `type: list` declaration, which failed the load before as an unknown key, now fails it naming `schema: 14`, and that the refusal of an unknown manifest schema lists 14 among the values it expected.

## to 0.58.0

- **A recipe's section value can be held in a file** too, `{ file: sections/….md }` relative to the recipe file's folder, at Forge `schema: 11` ([*Forge layout*](forge-layout.md)); at `schema: 10` such a value fails the load naming `schema: 11`, and below 10 a recipe's `sections` fail it naming `schema: 10`, as before. `craftar forge localize` now refuses to move a recipe that holds one. Every craftar before 0.58.0 refuses a Forge whose recipe holds such a value. No byte changes for a Forge that holds none.

## to 0.57.0

- **A Forge can declare `schema: 13`**, which includes 12 and below, and there a profile can say `extends: <parent>` and a parent `abstract: true` ([*Forge layout › Profiles that extend a profile*](forge-layout.md#profiles-that-extend-a-profile)). Every craftar before 0.57.0 refuses a `schema: 13` Forge, so every workspace of such a Forge needs this one. No command raises the schema.
- **Below `schema: 13`, a `profile.yaml` that holds `extends` or `abstract` now fails the load** (`profiles/<folder>/profile.yaml: extends in a profile needs schema: 13 in craftar.forge.yaml`), where an older craftar loaded it and dropped the key silently — the child then lost its parent's recipes, and `sync` removed their files as orphans. Remove the keys, or raise the Forge to `schema: 13`. The refusal of an unknown manifest schema lists 13 among the values it expected.
- **`craftar drift promote` gains D24**, the refusal of a hand edit of a file from a parent's local, and `drift show` gives such a file `promotable: false` with the reason `local to <parent>, which this profile extends`; neither `--json` shape changes.
- **`craftar forge unify` refuses an abstract `--profile`**, and **`--prune-recipes` keeps a recipe an abstract profile lists**, with a new `reason` in `forge unify --json`'s `recipes.kept` (`profile <p> lists it and is abstract — no command writes a parent`, or `profiles <p>, <q> list it and are abstract — …` for several); no key changes. Below `schema: 13` no profile is abstract, so neither can happen there.

## to 0.56.0

- **`craftar templates install` refuses a `global.json` that sets `sdk.paths`.** Before any `dotnet` starts — under `--dry-run` too — it reads the first `global.json` going up from the workspace root, the one the `dotnet` host honours, as data, and exits 1 when it sets `sdk.paths` to anything but `"$host$"` (`global.json sets sdk.paths: dotnet would load the SDK it names — craftar templates install does not run dotnet here; remove sdk.paths from that global.json, or run dotnet new install by hand in a repository you trust`, or `a global.json above the workspace …`) or does not read as JSON (`… does not read as JSON: craftar cannot tell which SDK dotnet would load — …`). A `paths` element is never printed. Remove the key, or install by hand where you trust the repository.
- **`craftar doctor` gains `lock-credential`**: a `warn`, present only when `craftar.lock` records a Forge URL with credentials — a lock written before 0.27.1 — reading `craftar.lock records a Forge URL with credentials (not shown)`, never the value. So `doctor --strict` exits 1 for such a workspace. Rotate the credential, set `forge:` to a URL without it and run `craftar sync`; the old value stays in git history.
- **`craftar doctor` runs `dotnet --version` in a temporary directory of its own**, the typed command as well as the `doctor` tool of `craftar mcp` (since 0.40.1), so a `global.json` in the workspace or above it no longer decides what the probe starts. The `dotnet` check now reports the SDK on `PATH`, not the one the workspace pins; its missing-SDK fix reads `install the .NET SDK and check PATH`; and it gains a `warn` for a `global.json` that sets `sdk.paths` or does not read as JSON (the refusal above), so `doctor --strict` can exit 1 there.
- **`mcp-env` no longer reads a parameter's value**: in a Forge at `schema: 4`, a `${NAME}` that a substituted value brings into a server's `env` is no longer reported, so no part of the value reaches `doctor`'s output (`--json` and the `doctor` tool of `craftar mcp` included). The whole value a param was substituted into is left unread, so a `${NAME}` written beside a `{{param}}` in that same value is no longer reported either; every other `${NAME}` the Forge wrote — a passthrough such as `FOO: ${FOO}` included — is checked as before.
- **Two fix lines read differently**: `kiro-resources` for an entry whose file is on disk only adds `— if sync removes that file as an orphan, this entry becomes an error`, and `skill-layout` names the folder that holds the ingredient (a folder named otherwise, a profile-local skill under `profiles/<p>/ingredients/skills/`) instead of building it from the ingredient's name.

## to 0.55.0

- **A Forge can declare `schema: 12`**, which includes 11 and below, and there a profile's local may override a root base of the same ref ([*Forge layout*](forge-layout.md)). Every craftar before 0.55.0 refuses a `schema: 12` Forge, so every workspace of such a Forge needs this one; no command raises the schema. Below it nothing changes but two refusals' text: `forge localize` of a profile's own variant whose base is at the root now ends `; at schema 12 in craftar.forge.yaml it becomes profile <p>'s override of <base>`; and the refusal of an unknown manifest schema lists 12 among the values it expected.
- **`craftar forge promote --variant <type/name>`** (new) names the variant that becomes the base; `--profile` is no longer required, and exactly one of the two is. `forge promote --json`'s `profile` is `null` when `--variant` names a variant not spelled `<name>--<p>`.
- **At `schema: 12`, `ingredients --json` with `--forge` alone gains `overrides`** on every row (the root folder a local overrides, else `null`); with a context the listing is the profile's view, an overridden root row left out. After a `forge localize` that makes an override, `craftar.lock` records the override's ref as the `ingredient` of its files at the next `sync`; every file stays `unchanged`.

## to 0.54.0

- **`sync` can skip a file with a new line**: a file edited between the moment `sync` (or `drift discard`, the `sync` tool of `craftar mcp`, Sync and Discard edit in `craftar ui`) read it and the moment it would write or remove it is kept and listed as `changed while craftar was writing — kept; run craftar sync again`; the `sync` tool's `skipped[].reason` can hold that text. No key or exit code changes; the next run reads such a file as `drift`, `collision` or `orphan-drift` — or as `new`, or not at all, when it was deleted.
- **`craftar add recipe` / `remove recipe` and the `add_recipe` / `remove_recipe` tools refuse** with `craftar.yaml changed while craftar was reading it — run again` when the file changed while they planned, leaving it as it is.

## to 0.53.0

- **A Forge can declare `schema: 11`**, which includes 10 and below, and there a profile's section value can be held in a file, `{ file: sections/….md }` ([*Forge layout*](forge-layout.md)). Every craftar before 0.53.0 refuses a `schema: 11` Forge, so every workspace of such a Forge needs this one. No command raises the schema; below it no byte, warning, `--json` value or exit code changes, except that a `{ file: }` value, which failed the load before as a value of the wrong type, now fails it naming `schema: 11`, and that the refusal of an unknown manifest schema lists 11 among the values it expected.
- **`craftar forge sections extract`** (new) moves a profile's long section values into files, proved first against every registered workspace ([*Commands*](commands.md)).
- **`craftar doctor` gains `skill-trigger`**, a `warn` per skill whose `SKILL.md` description does not say when to use it, so **`doctor --strict` exits 1** for a workspace with such a skill, at every schema; `doctor --json` and the `doctor` tool of `craftar mcp` gain the id. `sync`, `status` and every other surface are unchanged, and no byte changes.

## to 0.52.0

- **`craftar import` scans UTF-16 saved without a byte-order mark**, recognised by where its NUL bytes sit; such a file holding a token is now **rejected** where it was imported. A UTF-16 source import reads as text — with a mark or without — is still read as UTF-8, now with the warning `<file> is UTF-16 text; import reads it as UTF-8, so what the Forge holds for it does not keep its bytes — save it as UTF-8`.
- **Under `agents-md.primary`**, a script, hook or copied file saved as UTF-16 without a mark is no longer read as binary: it is scanned for `.claude/rules/` references like any text, so the `claude-code:` or `kiro:` warning naming references left as written can list it (and `doctor --strict` then exits 1).
- **`import --report`** also writes as `"…"` every value of the workspace's `overrides.params` and `overrides.sections`, and writes a value of 8 characters or more as `…` where it stands bare; it gains a *Kiro plan warnings* section when the plan for the imported profile warns. The terminal summary does not change.
- **The generated banner is read only at the start of its line.** A hand-written `.kiro/steering/` file whose first lines merely mention `<!-- GENERATED from` is now imported as steering where it was skipped as a generated mirror; `--prefer-kiro` keeps such a first line in the rule's text; and `--report` counts such a line.
- **The gate's `git` commands in a Forge** (`git status`, `ls-files` and `check-ignore` before `forge unify`, `forge promote`, `forge localize` / `share`, `drift promote` and `init --new-profile` write) no longer run a `filter.<x>.clean` or `.process` whose name the Forge's own configuration sets (its repository's `config` and, under `extensions.worktreeConfig`, the checkout's own `config.worktree` — a Forge with linked worktrees is read the same way — an included file counting as the file that includes it): they pass it blank, with `filter.<x>.required=false`, whatever level set its command. A filter whose name the Forge's own configuration does not set — a global LFS setup — still runs. A Forge whose tracked files only read clean through such a filter now reads modified, and those commands refuse to write until it is committed through git or the filter is set globally.
- **The root's `.git` is known by what it is**, not only by its name: a path whose first segment is that same directory under another spelling (a short name, a trailing dot or space, or a stream name on Windows, read by git's own rule for NTFS; another case on macOS, a folder a `.git` link points at) is refused as leading into `.git`, as `.git` itself is.
- **An ingredient, ingredient-type or profile folder that is a symbolic link** to a directory or leading nowhere (a junction on Windows) is still not read, and is now warned: `<path> is a symbolic link — the Forge does not read through it, so what it holds is not loaded; replace it with the folder`, one line per link, never its target. The warning is in the plan's warnings, so `doctor --strict` exits 1 for such a Forge.

## to 0.51.0

- **A Forge can declare `schema: 10`**, which includes 9 and below, and there a recipe may hold `sections` ([*Sections in a recipe*](forge-layout.md#sections-in-a-recipe)). Every craftar before 0.51.0 refuses such a Forge at load; a Forge below it sees no change.
- **Below `schema: 10`, a recipe that holds `sections` now fails the load** (`<recipe file>: sections in a recipe needs schema: 10 in craftar.forge.yaml`, the file Forge-relative), where it loaded and the key was ignored. Remove the key, or raise the Forge to `schema: 10` — no command raises the schema. The refusal of an unknown manifest schema now lists 10.
- **At `schema: 10`, a section's `layer` in the `explain` tool of `craftar mcp` is an object for a profile's or a recipe's value** — `{"profile": "<name>"}` where it read `"profile"`, `{"recipe": "<name>"}` for a recipe's; `"default"` and `"workspace"` stay strings. `craftar explain`'s text keeps its words for a profile's value and reads `(recipe <name>)` for a recipe's. Below `schema: 10` nothing changes.

## to 0.50.2

- **A path under craftar's Forge cache is named by where it lands.** A refusal or an error that names such a path — a Forge writer's `… is a tree of craftar's Forge cache` and its cause when a part cannot be resolved, `--report` / `--save-plan`'s refusal and its cause, `not a Forge: …` and `Forge not found at …` — shows `$CRAFTAR_HOME` as given and `(a cache entry name — not shown)` in place of the entry, whatever spelling reached it: a link to the home, a relative path, a part that does not resolve. `not a Forge` and `Forge not found` printed such a path as typed, and a cause reached through a link to the home printed the home's real path; a path elsewhere, a folder named `forges` outside the cache included, is printed as before. No exit code, `--json` key or emitted byte changes.
- **On macOS `--report` and `--save-plan` compare with the Forge without case**, as on Windows: a target in the Forge spelled in another case is refused as inside it.

## to 0.50.0

- **`craftar settings apply`** (new) writes `.claude/settings.json` — only when a person types it — merging the generated `hooks` and the `env` names, keeping `env` values, `permissions`, every other key and local hooks. It is the one craftar writer of that file; it reverses, for this command only, 0.38.0's "craftar never writes `.claude/settings.json`".
- **`registry.json` may hold a `settingsApplied` list** (hashes of the handlers the last `settings apply` wrote, per workspace); `craftar workspaces forget` and `prune` drop it with the workspace, and `prune` also drops one whose workspace is no longer registered. An older craftar keeps the list and does not drop it.
- **`craftar doctor`'s `hooks-registered` fix** now reads `run craftar settings apply (or copy it from .claude/settings.craftar.example.json into .claude/settings.json)`; its id, level and message are unchanged.

## to 0.49.0

- **Every `.kiro/agents/*.json` gains `permissions.rules`**, after `resources`, derived from the agent's tools as kiro-cli 2.37 derives them ([*Targets*](targets.md)); `tools`, `allowedTools` and every other key keep their bytes, and no `kiroUpgrade` is written. kiro-cli 2.37 rewrites an agent file without `permissions` at every session and leaves a `<agent>.json.bak` beside it; with the key present it leaves the file alone.
- **A workspace Kiro has not rewritten** sees `update` on those files: run `craftar sync`.
- **A workspace Kiro already rewrote** reads `drift` on them, which `sync` skips: run `craftar drift discard .kiro/agents/<agent>.json …` (or `git checkout -- .kiro/agents` and then `craftar sync`), then `git clean -f -- '.kiro/agents/*.json.bak'` (`-x` too if a `.bak` is ignored; one that was committed is removed with `git rm`). A `.bak` file is not in `craftar.lock`, so craftar never removes it.
- **A tool with no Kiro permission capability** (`todo_list`, a Claude Code MCP name such as `mcp__server__tool`) gets no rule and the warning `kiro: agent "<a>": tool "<t>" has no Kiro permission capability; no rule written`; the tool stays in `tools`. The warning is in the plan's warnings (`status --json`, `workspaces`, `craftar mcp`, `craftar ui`), and `doctor` reports it, so `doctor --strict` exits 1 for such a workspace — map the tool to a Kiro one, or drop it from the agent.

## to 0.48.0

- **`craftar forge localize` and `craftar forge share`** (new) move an ingredient into a profile's folder and back, in a Forge at `schema: 8`, proved against every profile and registered workspace; they need the registry `read`. After a `forge localize` of a base-less variant, `craftar.lock` records the local's ref as the `ingredient` of its files at the next `sync`; every file stays `unchanged`.
- **`craftar import --local=never|auto|always`** (new). Without it nothing changes but two refusals' text: a source that differs from the profile's local now ends `— edit the local in the Forge and re-run, or re-run with --local=auto to rewrite it`, and I14 ends `…; rename the source in the workspace, or re-run with --local=auto to keep it local to this profile`. `--report` gains three sections, only when they hold something.
- **`drift promote` carries a hand edit of a profile-local file** (D22 is gone): a value inference proves goes to the profile, otherwise the local is edited in place with the new outcome `local` in `drift promote --json` — a new value of `outcome`. **`drift show` no longer gives such a file `promotable: false` and the reason `profile-local`**: it reads `promotable: true`, `reason: null`, in `--json` and in the text.

## to 0.47.0

- **A Forge can declare `schema: 9`**, which includes 8 and below, and there an ingredient's metadata takes `{{param}}` ([*Forge layout*](forge-layout.md)). Every craftar before 0.47.0 refuses a `schema: 9` Forge, so every workspace of such a Forge needs this one. No command raises the schema; below it no byte, warning, `--json` value or exit code changes.
- **At `schema: 9`, `forge diff --json` gains `ingredient.yaml#<field>` entries in `files`**, and `forge unify` reads them from a plan; a plan saved by an earlier craftar for such a Forge cannot exist, since that craftar refuses the Forge. A real file named `ingredient.yaml#<field>` in an ingredient fails the plan there.
- **At `schema: 9`, `drift show` can give a file the reason `metadata renders a parameter`**, and `drift promote` refuses it. The refusal of an unknown manifest schema now lists 9 among the values it expected.

## to 0.46.0

- **A profile may hold a `docs:` key**, read by the new `craftar docs validate` alone. It is not validated at load, so a block in any shape never stops `sync`, `status` or any other command, and no emitted byte changes. Every older craftar ignores the key (a profile strips keys it does not know), so a Forge that holds it needs no `schema:` and loads everywhere.
- **`craftar docs validate` is a new command** ([*Commands*](commands.md)): it writes nothing and changes no other command's output, `--json` or exit code; `doctor` does not call it. Its output names files and, in `--json`, the workspace's absolute path — a public pipeline's log publishes them.

## to 0.45.1

- **`doctor`'s `agents-md-primary` looks above the workspace for `CLAUDE.local.md` and `.claude/CLAUDE.md` too**, beside `CLAUDE.md`, in every directory up to the file-system root — by `lstat`, never read; the user's own `~/.claude/CLAUDE.md` (or `$CLAUDE_CONFIG_DIR/CLAUDE.md`) is left out. Each one found is a `warn` naming its path, so `doctor --strict` exits 1 for a workspace under `agents-md.primary` with such a file above it and no import at the root. `sync --check`, `status` and `diff --exit-code` do not change exit.
- **A root `CLAUDE.local.md` holding a line `@AGENTS.md` (or `@./AGENTS.md`) now counts as an import**, as Claude Code reads it (measured with 2.1.316): the plan's warning naming it goes away — `warnings` is shorter — and `doctor --strict` can exit 0 where it exited 1.
- **The `ok` line names the file that imports** — `AGENTS.md arrives through the import in <file>` — where it read `AGENTS.md is imported by CLAUDE.md`, and the warning for a file above reads `… may keep Claude Code from reading AGENTS.md — Claude Code 2.1.277+ reads this file instead, and the always-on rules do not arrive`, with a longer fix.
- **`doctor --json` adds `case` (`imports` or `blocking`) after `fix`** on an `agents-md-primary` line that names a file; the `doctor` tool of `craftar mcp` carries it too. Additive: no key moves.

## to 0.45.0

- **A Forge can declare `schema: 8`**, which includes 7 and below, and there a profile's folder holds its own ingredients and recipes ([*Forge layout*](forge-layout.md)). Every craftar before 0.45.0 refuses a `schema: 8` Forge — which is why the gate exists: an older one would plan without the locals and remove their files as orphans. No command raises the schema.
- **Raising a Forge to `schema: 8` makes every broken recipe reference a load error**, in a recipe no profile uses too (L4), and a load error stops every workspace of the Forge. It also rewrites, for `claude-code`, a directory skill's shell file that holds a section (its files read `update`), adds a warning for Kiro's byte copy of a shell file holding a section or such a parameter, in a workspace that writes `kiro` (so `doctor --strict` exits 1), and fails the plan for a section declared both in `SKILL.md` and in such a file.
- **At `schema: 8`, `recipes --json` and `ingredients --json` give each row `scope` (`forge` or `profile`) and `profile`**, `explain` prints a `source` line, and the `explain` tool of `craftar mcp` gains `scope` and `dir`. With a workspace or `--profile`, the catalogue lists the root and that profile's locals; with `--forge` alone, every profile's.
- **Below `schema: 8`**, a profile folder holding `ingredients/` or `recipes/` now gives its workspace one warning per folder, `ignored below schema 8` — so `doctor --strict` exits 1 there. Nothing else changes; the refusal of an unknown manifest schema now lists 8 among the values it expected.
- **`forge promote`, `forge unify` and `drift promote`'s variant outcome refuse an edit a profile's local recipe would not follow**, naming its file; `drift promote` refuses a local's file (D22) and `drift show` gives it `promotable: false` with the reason `profile-local`. `init --new-profile` refuses a recipe local to any profile in the new profile's list, naming the recipe and its profile.
- **`import` into a Forge at `schema: 8`** reuses a source equal to the profile's local there, never at the root, and refuses one that differs (with the Forge untouched); refuses a reused local no resolved recipe cites, a new root ingredient named after another profile's local (I14), a `.mcp.json` mixing local and root servers in an order the recipes cannot express, and a linked `profiles/<p>`; places its computed recipe lists by location; and proves, on a scratch copy, that the Forge it would write loads.

## to 0.44.1

- **`forge unify`, `import`, `drift promote`, `forge promote` and `add recipe` / `remove recipe` accept a YAML file holding a double-quoted string with `\n` over 40 characters**, which they refused as not round-tripping. A file they accepted before is written exactly as before, and only the lines an edit adds or changes move.
- **The refusal says where:** `it does not round-trip unchanged through the YAML writer: line 12, under sections › rule/x › a`, and for a double-quoted value the fix reads `write that value as a | block or without its escape, commit, and re-run`. A string with an escape the writer does not reproduce (`\u00e9`, `\/`) is still refused. `forge unify`'s `the edit does not read back as exactly the new values` (and `… the new declarations`) also names the key and the kind of difference (`changed`, `changed, whitespace only`, `missing`, `added`). No message carries a value. A tool that matches the old text of either message changes, including `reason` in `forge unify --json`'s `recipes.kept`, whose keys do not. No emitted byte changes.

## to 0.44.0

- **`craftar doctor` gains `git-hooks`**, present only when a marked hook is installed; a `warn` when no `craftar` is on `PATH`, since the hook then checks nothing, or when a marked hook names another workspace, so `doctor --strict` exits 1 there. Nothing else changes for a workspace with no hook.

## to 0.43.0

- **A symbolic link no longer carries craftar out of the tree it works on.** A Forge file the plan reads through a link that leaves the Forge, or that leads into its `.git`, now fails the plan: replace it with a file. A path of a workspace that leaves it through a link now refuses `sync` and is reported by `status`, `diff --exit-code`, `sync --check` and `doctor` (`workspace-links`, an `error`, so plain `doctor` exits 1): replace the link with a directory or a file inside the workspace. `craftar.lock`, and `craftar.yaml` when craftar would write it, are held to the same rule. There is no flag, and no Forge `schema:` gate.
- **A link that stays inside either tree works as before**, but for a link into the Forge's `.git` or the workspace's `.git`, and a dangling link where craftar would write, which are refused. A dangling `ingredient.yaml` or `profile.yaml` fails the load where it was skipped.
- **`forge variants`, `forge diff`, `forge unify`, `forge promote` and `import` fail on a link out of the Forge in a directory they read**, emitted by a target or not, which `sync` does not refuse when nothing reads it. `forge promote` and `drift promote` no longer refuse an unread dangling link or file link out; a root `ingredients`, `recipes` or `profiles` link that leaves with files in it now fails the load, in these words.
- **`services status --json` can report a `pending[].reason` of `link`**, and `drift show` gives such a file `promotable: false`; `drift promote` refuses an ingredient holding one.
- **`import` rejects a file that leaves the workspace or leads into its `.git`, where it adopted it**, an exception to *Adopt, don't collide*; on a re-import it leaves the profile's recipes. It refuses the run on a source directory or `.mcp.json` that leaves, and refuses to write through a link out of the Forge, into its `.git` or leading nowhere.

## to 0.42.0

- **Every `git` craftar starts ignores the repository its caller was in**: `GIT_DIR`, `GIT_WORK_TREE`, `GIT_INDEX_FILE` and the other location variables leave its environment, while `GIT_CONFIG*` stays. It changes something only for a run with them set, such as from inside a git hook, where in a linked worktree `git -C <forge>` answered for the workspace. Whoever set `GIT_DIR` by hand to aim craftar at a Forge's repository now gets the Forge's own.

## to 0.41.0

- **`craftar doctor --strict` exits 1 for a workspace holding a generated file git ignores**, through the new check `generated-ignored`, where it exited 0; so does a workspace whose generated folder is a symbolic link, since git then cannot answer for every path, and a `mayBeIgnored` entry that names nothing generated. List a path you keep out of git on purpose under `mayBeIgnored` in `craftar.yaml`, as a list of strings: any other shape refuses the configuration, as a wrong-shaped key does. An older craftar strips that key. `sync` and `sync --check` print a `warn` line for such a file, with no change to their exit codes; the `sync` tool of `craftar mcp` and `craftar ui --allow-writes` carry it in `warnings`, with no new key.
- **The warning quotes the rule**: its file and line, then its pattern, with control characters removed (and left out when it holds a token of a known format). It therefore reaches a terminal, a CI log and an AI coder.

## to 0.40.1

- **`craftar import --report` and `craftar forge unify --save-plan`** exit 1 for a path under `$CRAFTAR_HOME/forges`, where the write used to pass. The message names the place with `(a cache entry name — not shown)`.
- **A re-import reuses a script or hook base whose `targets` is the default**, where it made a `<name>--<profile>` variant. The workspace then gets the skip warning from each target that cannot write it, in `status`, `doctor` and `--json` `warnings`, so `doctor --strict` exits 1 for such a workspace.
- **At `schema: 7` a value for `craftar.rules.index` no longer reaches a re-import**: no spurious variant, no frozen list, no refusal of an unchanged variant. `craftar drift promote` no longer refuses over such a value (D12, D16) or lists the key under `flattened`.
- **The `doctor` tool of `craftar mcp` runs `dotnet --version` in a new temporary directory**, created for that run with only a `global.json` holding `{}` and removed afterwards, so no `global.json` of the workspace or above it is read, and its answer can differ from a typed `craftar doctor` when one pins the version. If the directory cannot be prepared, the `dotnet` check is a `warn` saying it was not checked. It is the one file the server writes without `--allow-writes`, the Forge cache aside. A typed `craftar doctor` still honoured that file and loaded what its `sdk.paths` names until 0.56.0, which probes in a directory of its own there too (*to 0.56.0*).
- **The `git status` and `git check-ignore` craftar runs in a Forge** no longer run the Forge's `core.fsmonitor` command or `post-index-change` hook. A `filter.<x>.clean` set in its `.git/config` still runs.
- **`craftar forge promote`** refuses in words a link to a directory inside an ingredient, an unreadable directory in the base, the variant or the path a new variant takes, and an unwritable temporary directory, exit 1 as before; under `--dry-run` two more lines read in the conditional.
- **`craftar import`** now also says what `integrations` warns about the importing profile (a value that is not a scalar).

## to 0.40.0

- **A Forge can declare `schema: 7`**, which includes 6 and below, and there `{{craftar.rules.index}}` alone on a line of a rule or steering body becomes the list of the profile's rules (see [*Forge layout*](forge-layout.md)). Every craftar before `0.40.0` refuses such a Forge at `craftar.forge.yaml`. Upgrade every machine and CI that reads the Forge before setting it.
- **A Forge that writes no `{{craftar.rules.index}}` and sets no `craftar.` key sees no change from the index**, at `schema: 7` too: no emitted byte, lock entry, warning, `--json` value or exit code. Below `schema: 7` a body that already holds the placeholder alone on a line is written as before and now warned, so `doctor --strict` exits 1 there.
- **A key starting with `craftar.` is reserved**, at every schema: `forge unify` refuses a `take: param` into one and `import` never infers one.
- **A skill written as one file is warned**, at every schema: Claude Code (measured with `2.1.310`) does not list `.claude/skills/<name>.md`. The plan warns once, `claude-code: Claude Code does not list a skill written as one file — <paths>; set layout: dir in each ingredient.yaml`, and `craftar doctor` reports it as the new check `skill-layout` (`warn` per skill, with the fix), so `doctor --strict` exits 1 for such a workspace; `doctor --json` and the `doctor` tool of `craftar mcp` gain the id. No byte changes: the file is still written. `craftar import` (and `--report`) warns the same way, `import:` first.
- **`craftar explain`** adds the `index` line for an indexed file; the `explain` tool of `craftar mcp` gains no key.
- **`craftar drift promote`** refuses a hand edit of an indexed file (D21), and `drift show` gives it `promotable: false` with the reason `holds the rules index`.
- **`craftar import --prefer-kiro`** refuses a rule whose ingredient the profile resolves holds the placeholder (PK6), and a re-import at `schema: 7` compares a base with its list expanded, so a workspace `sync` laid out reuses it when nothing else differs (a rule with a `description` still becomes a variant, since `import` writes none). When a rule or a steering ingredient import compares — the base, or the importing profile's own variant — holds the placeholder and that profile does not resolve on its own, `import` fails with the Forge untouched.
- **A re-import at `schema: 7` never writes the generated list over a placeholder silently.** A variant of a rule or a steering ingredient that holds the placeholder is compared as `sync` writes it, list expanded: unchanged, it is left as it is; different in the workspace, `import` refuses — `<ref> holds {{craftar.rules.index}} and the workspace's <path> differs from what sync writes from it` — with the Forge untouched.
- **When a base that holds the placeholder becomes a new variant** (a rule with a `description` always does, since `import` writes none), the variant holds the list as the workspace had it, and `import` warns `<variant> holds the generated list of <base> — {{craftar.rules.index}} is frozen there`.

## to 0.39.0

- **A Forge can declare `schema: 6`**, which includes 5 and below, and there a section's opening marker can carry `targets=` (see [*Forge layout*](forge-layout.md)). Every craftar before `0.39.0` refuses such a Forge at `craftar.forge.yaml`, so no older craftar writes a section to a target it was not meant for. Upgrade every machine and CI that reads the Forge before setting it. Below `schema: 6` a `targets=` marker still fails the plan, now with a message that names `schema: 6`; nothing else changes for a Forge at 1 to 5.
- **A Forge that writes no `targets=` sees no change**, at `schema: 6` too: no emitted byte, lock entry, warning, `--json` value or exit code, `doctor --strict` included.

## to 0.38.0

- **A Forge whose hook holds `registration` is refused by every craftar before 0.38.0** (strict schema) — upgrade every workspace that reads it. No Forge schema bump: no existing Forge holds the key.
- **`.claude/settings.craftar.example.json` gains `hooks`** only when a written hook declares `registration`. The file's `env` block stays as it was. A Forge with no registration plans the same bytes as 0.37.1.
- **`craftar targets --json`** (and the `targets` tool of `craftar mcp`) shows the `claude-code` × `hook` cell's new `output` (`.claude/settings.craftar.example.json` beside `.claude/hooks/<file>`) and `note` (`the registration is written to .claude/settings.craftar.example.json, to copy`).
- **`craftar doctor` gains the check `hooks-registered`**, present when the plan writes a registration: `ok` when every planned handler is in a settings file Claude Code reads, `warn` otherwise. Settings files are named by label, never by an absolute path. It never goes above `warn`, so **`doctor --strict` exits 1 where it exited 0** until the block is copied. `doctor --json` gains the id; the `doctor` tool of `craftar mcp` returns it too.
- No emitted byte, lock, registry entry or `--json` shape changes for a Forge that declares no registration, and no exit code but `doctor --strict`'s.

## to 0.37.1

- **`craftar doctor` gains the check `mcp-launcher`**, present when the plan writes an MCP server: `ok`, or a `warn` per server whose command is `cmd` (or a path to `cmd.exe`) and whose first argument is `/c` or `/k` (it starts on Windows only — see [*MCP servers on Windows and Linux*](targets.md#mcp-servers-on-windows-and-linux)). A workspace that writes such a server now has a warning, so **`doctor --strict` exits 1 where it exited 0**; move the server to the portable form in the Forge. `doctor --json` gains the id; the `doctor` tool of `craftar mcp` returns it too.
- **`craftar import` warns** when it reads such a server from `.mcp.json`, and writes it as read.
- No emitted byte, lock, registry entry or `--json` shape changes, and no exit code but `doctor --strict`'s.

## to 0.37.0

- **New flag: `craftar ui --allow-writes`** (see [*Commands*](commands.md)). Without it, `craftar ui` is the read-only dashboard — the page, its script and stylesheet and the three terminal lines byte for byte, and every answer too except one: `GET /api/workspaces` gains the key `writes` (`false`). With it the terminal's first line reads `writes allowed` in place of `read-only`, a second line names the two actions, and the page offers Sync and Discard edit for a workspace with a path Forge.
- **The `ui` command's `--help` description now reads `Reads only unless --allow-writes`.**
- No emitted byte, lock, registry entry, `--json` shape or exit code of an existing command changes.

## to 0.36.0

- **A Forge can declare `schema: 5`**, which includes 4, 3 and 2. Every craftar before `0.36.0` refuses such a Forge at `craftar.forge.yaml`, so no older craftar writes the three copies of a rule the mode keeps in `AGENTS.md` alone. Upgrade every machine and CI that reads the Forge before setting it. Nothing changes for a Forge at 1 to 4.
- **`agents-md.primary` is opt-in.** A workspace that does not set it sees no change: no byte, no lock entry, no warning, no exit code, `doctor --strict` included. Turning it on changes bytes by design: the `.claude/rules/` and `.kiro/steering/` files of the always-on rules with default targets become orphans that `sync` removes; the `.claude/`, `.kiro/` and `AGENTS.md` texts citing them are reworded; generated Kiro `resources` name only the steering files the plan writes.
- **`doctor --json` gains the check ids `agents-md-primary` and `kiro-resources`** (additive, present only under the mode). `drift show --json` can give the reason `reworded by agents-md.primary`. The `sync` tool of `craftar mcp` can give the `removed` reason `orphan: written to AGENTS.md only (agents-md.primary)`, the words `craftar sync` prints.
- **The key `agents-md.primary` is reserved** at every schema: `forge unify` never extracts a profile value into it and `import` never infers it.

## to 0.35.0

- **New flag: `craftar mcp --allow-writes`**, and two commands, `craftar mcp allow-writes` and `craftar mcp revoke-writes` (see [*Commands*](commands.md) and [*Craftar inside the AI coder*](ai-coder.md)). Without the flag, `craftar mcp` answers byte for byte as before — `initialize`, `tools/list` and every tool. Its `--help` description now reads `Reads only unless --allow-writes`.
- **`registry.json` may hold a top-level `writeConsent` list** (the consents of `craftar mcp allow-writes`); the registry stays `schema: 1`. A craftar from `0.12.0` on keeps the key when it rewrites the registry, and a registry that never held a consent is written as before (an empty list is omitted). `craftar workspaces --json` gains no key.
- **A Forge may register the server with `--allow-writes`**: every workspace that syncs it then lists the writing tools, which refuse every call until a person in that workspace runs `craftar mcp allow-writes`. On a craftar before `0.35.0` the flag is an unknown option and the server fails to start — upgrade every machine before adding it to a shared Forge.
- No emitted byte, lock, `--json` shape or exit code of an existing command changes.

## to 0.34.2

- **`import` now creates one script/hook ingredient per base name**, listing every file that shares that name (e.g., `run-x.ps1` and `run-x.sh` become one `script/run-x` with `files: ["run-x.ps1", "run-x.sh"]`). A Forge imported before keeps its shape (a base with one file and a `<name>--<profile>` variant with the other); a re-import rewrites that variant with both files. Two files that differ only in case (on a case-insensitive checkout they would collide) are rejected and named; the rest of the import proceeds. A file left in a variant directory after a re-import that grouped it is warned. No emitted byte changes; a Forge with the old shape may be fixed with `forge promote` or by hand.
- **An unresolved `{{key}}` is now warned only when some ingredient declares the key under `params`** (with or without a default — a default reaches only its own ingredient's files), or, at Forge schema 3 or above, when it is under `integrations.`. Any other `{{…}}` is left verbatim silently. This affects `sync`, `status` (their `warnings` arrays in `--json` may be shorter; the keys stay the same), `diff`, `workspaces`, `forge impact`, `craftar mcp` and `craftar ui`. `doctor`'s `plan` check may go from `warn` to `ok` for an undeclared key, so **`doctor --strict` may exit 0 where it exited 1**. A typo in an undeclared placeholder key is no longer reported — only declared keys that have no value are.

## to 0.34.1

- **`forge unify`, `forge promote`, `drift promote` and `import` refuse a tree of craftar's Forge cache** passed as the Forge directory (`--forge <dir>`, or — for the first three — a workspace's `forge:` path), as `init --new-profile` has since 0.34.0. A cache tree is a clean, tracked git repository with a commit, so the git gates of the first three passed (`import` has none) and the edit landed in the tree that every workspace reading that Forge at that commit plans from. `import` also refuses a `--forge` it would create inside the cache. `drift promote` gets it before the `--forge` match, whose messages print the paths they compare. `forge unify --save-plan` still reads a tree.
- **The refusal names the tree by its place in the cache, with the entry's name as `(a cache entry name — not shown)`**: `<home>/forges/(a cache entry name — not shown)/trees/<commit> is a tree of craftar's Forge cache — nothing is written there; clone the Forge and pass that directory`. `init --new-profile` printed the directory's full path, and an entry named after a URL with credentials (recorded before 0.27.1) held them.
- **A `forge:` URL that starts with `-` is refused** (the scp form, `-x@host:path`; a path Forge is not) before git runs, under `--offline` too (`a Forge URL that starts with "-" is refused — git would read it as an option`), where it reached `git ls-remote` and `git fetch` as an option; both calls now put `--` before the URL.
- No emitted byte, lock, registry entry or `--json` key changes.

## to 0.32.1

- **A cache entry no clean registry row vouches for is printed by a label.** An entry an earlier release named after a URL with credentials keeps that name on disk, and once no registry row names it — right after a re-sync without the credentials — `craftar doctor` and `craftar cache prune` printed it, the user and the password with it. Now a cache entry's name is printed only when a registry row with a clean URL, or the checked workspace, names it; every other one — an orphan, and every entry when `CRAFTAR_NO_REGISTRY` is set or the registry cannot be read — reads `(a cache entry name — not shown)`: `doctor`'s `nothing names it` and `a fetch never completed` lines, and `cache prune`'s rows, its `--json` `path` (`forges/(a cache entry name — not shown)`, `forges/~removing-(a cache entry name — not shown)-<pid>`) and its warnings. Two such rows read the same; each keeps its kind, reason and size, and nothing on disk is renamed. An entry a registry row with credentials names keeps `(a URL with credentials — not shown)`, as since 0.28.1. Where there is no snapshot of the cache — `doctor`'s `cannot read the Forge cache: …` and `cache prune`'s `cannot read …/forges: …` — the name that follows `forges/` in the error is that label whoever names it, a key labelled `(a URL with credentials — not shown)` since 0.28.1 included.
- **More `forge:` spellings are refused as a URL with credentials**: a scheme followed by a single `/` (`https:/<user>:<password>@host/…`, or `https:/<user>@host/…`), and a tab, a line feed or a carriage return inside the scheme or its `://` (`https:<TAB>//…`, `ht<TAB>tps://<user>@…`) — read before as a path, and printed whole by `Forge not found at …`. They now get `… › forge holds credentials in the URL — remove them and let git authenticate`, in `craftar.yaml` and `craftar.local.yaml`, `init --forge` and its questions, `import --write-config` — which replaced such a value with the clone's path and exited 0, and now exits 1 and leaves it — a remote of a Forge clone and a template `source`; the exit code is 1 as before — and 1, where it was 0, when a directory of that name existed and loaded. A `ref:` spelled that way is named by the label and refused as an answer of the interactive `craftar init`, which also no longer offers a Forge recorded as a path whose spelling holds a credential. A `missing` or `error` row the registry recorded with such a spelling now reads `(a URL with credentials — not shown)` as its `forge.source`, with `forge.key: null`, in `craftar workspaces --json` and in the `craftar ui` table. A `forge:` that is a drive path holding `@` and a second `:` (`C:/x:y@z`) is refused too (fail-closed).
- **In a Forge at `schema: 4` or above, a server param whose rendered value holds a credential behind a tab or a line break inside the scheme or its `://` now fails the plan**, as one behind a plain `://` did: a workspace that synced with such a value stops syncing until the value leaves the param — a refusal, no byte written.
- No emitted byte, lock, registry entry or cache layout changes, and no `--json` key is added or removed.

## to 0.32.0

- **A workspace whose `AGENTS.md` is above 32768 bytes now gets a warning on every plan.** `sync --check`, `status` and `diff --exit-code` fail only when `agents-md.maxBytes` is set explicitly; a writing `sync` still writes.
- **`doctor --json` gains the check id `agents-md-size`** (additive): `ok` when within budget or budget is off (0), `warn` when over the default budget (not explicit), `error` when over an explicit budget.
- **`status --json` keeps its keys**: over a set budget it exits 1, printing nothing on stderr; the reason is the budget line in `warnings` (`…; sync --check fails`). `craftar workspaces`, the `status` tool of `craftar mcp` and `craftar ui` (its workspaces table and its status view) show the budget as that warning, and the `doctor` tool as the check.
- **`doctor --strict` now exits 1 for a workspace whose `AGENTS.md` is above 32768 bytes**: the new `agents-md-size` check is a `warn` there. Set `agents-md.maxBytes` (or `0`) to decide it.

## to 0.31.0

- **A Forge written by `import` or `drift promote` may hold `frontmatterRaw` on a rule**, which an older craftar refuses (strict ingredient schema) — upgrade every workspace that reads it.
- **A Forge imported before this fix keeps a scoped rule as `inclusion: always`** with the `paths:` block inside `rule.md`; a re-import does NOT correct it (import never rewrites a base — it writes a variant `rule/<name>--<profile>`). The re-import also moves the scoped rule into a recipe of the profile's own, `stack-<name>--<profile>`, and gives the profile its own `base--<profile>` (the shared `base` still lists the old rule); a base that was already `fileMatch` but holds the fence inside `rule.md` is turned into a variant the same way. Correct it either with `craftar forge promote rule/<name> --profile <p>` after that re-import — which corrects that profile only: every other profile that resolved the old base gets it back as its own variant `rule/<name>--<q>`, still always-on — or by hand, for every profile at once: move the frontmatter out of `rule.md` into `frontmatterRaw`, set `inclusion: fileMatch` and `fileMatchPattern`, then `craftar sync` — whose next run updates `.kiro/steering/<name>.md`, `AGENTS.md` and the `.kiro/agents/*.json` of agents bound to that rule, while `.claude/rules/<name>.md` keeps its bytes.
- **A Forge `fileMatch` rule without `frontmatterRaw`** is still written to `.claude/rules/` without a `paths:` block, as before.
- **No emitted byte changes** for a Forge nobody re-imports, promotes or edits: a rule without `frontmatterRaw` is written exactly as before by every target.

## to 0.30.1

- **`craftar import` no longer imports a rule's Kiro mirror a second time.** When a rule is decided as a variant (`rule/<name>--<profile>`) and its `.kiro/steering/<name>.md` has no generated banner, import used to also create `steering/<name>` and list it in `<profile>-steering`, so the profile resolved two ingredients for one file (`two ingredients write .kiro/steering/<name>.md … (last wins)`) and the file read `adopt` against the steering copy. It is now the rule's mirror only: in a workspace with no lock entry for it the file reads `collision` (`sync` skips it, and `sync --check` exits 1 until it is edited to match, or deleted and written by a `sync`), and a workspace that already synced from such a Forge sees `update` on it at the next `sync` after a re-import — the rule variant's render, banner included. A re-import into a Forge an earlier import gave the duplicate takes `steering/<name>` out of `<profile>-steering` when the workspace has other hand-written steering files, and otherwise takes `<profile>-steering` out of the profile and leaves its recipe file as it was; `ingredients/steerings/<name>/` stays either way — remove what is left by hand.
- **`craftar import --report`** no longer marks `steering bigger than the rule` on a rule `--prefer-kiro` took from that steering file; the collision row stays.
- **`craftar forge promote`** warns about a `recipes.remove` of a recipe it copied only for a workspace whose profile the copy was made for — wherever `profile` and `recipes.remove` sit, `craftar.yaml` or `craftar.local.yaml`. A workspace of another profile is no longer named.
- **`craftar drift promote`'s D19** has a second wording when the only other profile in question does not resolve (`… and profile <q> does not resolve, so promote cannot tell whether it also uses it — …; fix profile <q>, …`). It refuses exactly as before; only the text differs.
- **A malformed `integrations` block no longer echoes a key that is not shaped like a name.** A slot or a key name that fails its grammar is still named in the refusal when it looks like a name (letters, digits, `_`, `-` and `.`, at most 64 characters: `my-slot`, `api-url`) and is not a token of a known format; any other is named by its position instead — `profile <p>: integrations key #<n> is not a slot name — …`, `profile <p>: integrations.<slot> key #<n> is not a key name — …`, each ending `(not shown: not shaped like a name)` — so a URL with a user and a password pasted where a key goes is never printed. The refusal is the same, and so is its exit code.
- No exit code, `--json` key or emitted byte of a workspace whose Forge is unchanged moves.

## to 0.30.0

- **New command: `craftar ui [--port <n>]`**, a local, read-only dashboard in a browser (see [*Commands*](commands.md)). It writes nothing to a workspace, its lock, the registry or a Forge — the Forge cache is used as every reader uses it — reaches no network (a remote Forge is read from the cached copy), and never runs `sync`: it prints the command to copy. It takes no `--workspace`, and exits 1 when `CRAFTAR_NO_REGISTRY` is set or the registry cannot be read.
- **Nothing that exists changes**: no emitted byte, no lock, no Forge schema, no `--json` key and no exit code; `workspaces`, `doctor`, `status --json`, `diff`, `drift show` and `explain` print what they printed before — `workspaces` and `doctor` pinned by tests, the others untouched. The page's routes are not a tooling contract: only `--port`, the refusals before the server starts and the exit codes are.
- **The first craftar command that listens on a socket.** It binds `127.0.0.1` only (no `--host`; `localhost` and every other name are refused) and answers `GET` only. The default port is `4747`: a second `craftar ui` on the same machine, or another tool on that port, needs `--port` (`0` takes a free one) — a taken port is refused, never replaced.
- **Whoever holds the printed address can read what the reading commands print**: every registered workspace's absolute path, its Forge's source, its profile and file states, and the on-disk side of a file that is not in sync — `.mcp.json` and `.kiro/settings/mcp.json` included, as `craftar diff` shows them and unlike `craftar mcp`. The address stays in the terminal's scrollback, in redirected output and possibly in the browser's history, and is worth nothing once the command stops; open it only in a browser of the same user on the same machine.
- **A Forge URL the registry recorded with credentials** is shown as `(a URL with credentials — not shown)` with no cache key, as `craftar workspaces --json` gives it since `0.28.1`; the page checks every row of its table itself, and a recorded `ref` that holds a URL with credentials gets the same label there.

## to 0.29.0

- **New command: `craftar mcp`**, a read-only MCP server over stdin and stdout, started by an AI coder (see [*Commands*](commands.md) and [*Craftar inside the AI coder*](ai-coder.md)). It writes nothing to a workspace, its lock or `craftar.yaml`, the registry or the Forge — the Forge cache is used as every reader uses it — and there is no `sync` tool.
- **Nothing that exists changes**: no emitted byte, no lock, no Forge schema; `status`, `diff`, `explain`, `recipes`, `ingredients`, `targets` and `drift show` print what they printed before, with the same `--json` keys and exit codes — their builders moved into the core, and their output is pinned by tests.
- **New tooling contracts**: the seven tool names and their arguments; the `diff` tool's result (`{files: [{path, state, added, removed, diff, note}], warnings, unsetParams}`); the `explain` tool's (`{path, target, ingredient, origin, via, sections, params, profile, recipes, hash, warnings}`); and the `doctor` tool's, which is `doctor --json` narrowed to the workspace's checks plus `node` and `git`, its summary recounted. The `status`, `recipes`, `ingredients` and `targets` tools answer with the shapes of those commands' `--json`, which now bind the tools too.
- **Upgrade every machine before adding the server to a shared Forge.** A Forge can register `craftar mcp` as an ordinary `mcp` ingredient, and `sync` on any version that reads the Forge writes it to `.mcp.json` / `.kiro/settings/mcp.json` for the targets a workspace uses (its workspaces see `new` or `update` on those files); an AI coder on a machine with a craftar before `0.29.0` then starts `craftar mcp`, an unknown command, and the server fails to start.
- **The server runs in its client's environment**: the programs it runs (`git`, and for the `doctor` tool `docker` and `dotnet`) are looked for in the `PATH` the client gives it, by the lookup of *to 0.28.2*, and the `forge`, `ref` and `profile` it was started with stay fixed: after one of them changes, every tool but `targets` answers with an error until it is restarted.
- **A result can carry what the reading commands print** — the names of the Forge's profiles and of the workspace an ingredient was imported from, absolute paths, and the parameter values a generated file holds (at Forge `schema: 4`, also those rendered into an MCP server; a value that looks like a credential still refuses the plan, and the tool then answers with the plan's line, never the value). Register the server only where that is acceptable.

## to 0.28.2

- **A program is no longer looked for in a `node_modules/.bin` of the current directory or of a directory above it.** `npx craftar` — and an `npm` script — puts those entries first on `PATH`, as absolute ones, so a `git`, a `dotnet` or a `docker` committed there was the program craftar ran. They are now skipped, in the lookup and in the `PATH` the program gets, so what it starts in turn (`ssh`, a credential helper) is not found there either. The current directory is the one craftar is started in, whatever `--workspace` names. The entries are compared as written — `.`, `..` and repeated separators resolved, no link followed, without case on Windows. A `node_modules/.bin` anywhere else on `PATH` (npx's own cache, a global prefix) is looked in as before.
- **`docker` is now found as `git` and `dotnet` are** (see *to 0.27.2*): in the absolute entries of `PATH` only, never in the directory craftar runs in; on Windows only `docker.exe` / `docker.com`, in an entry with a drive or a UNC host — a `docker.cmd` shim is not a program. `docker` gets the same reduced `PATH` (what `docker` then does with it when it starts a credential helper was not measured). This holds for `craftar services up | down | status` and for the `docker` check of `craftar doctor`.
- **A program reachable only that way is no longer found**, and craftar then behaves as on a machine without it: for `git`, what *to 0.27.2* describes — a path Forge whose `git` is no longer found is read without its commit, and its next writing `sync` rewrites `craftar.lock` once with `forge.commit: null`; for `dotnet`, `craftar templates install` and `craftar doctor` say the .NET SDK is not available; for `docker`, `craftar services up` and `down` stop with `docker not found — install Docker with the Compose plugin 2.20.0 or later`, `services status` warns the same, shows every declared service as `not created` and exits 1 (`docker.available` is `false` under `--json`), and `doctor` warns `docker not found`. A toolchain that lives only in such a `node_modules/.bin` has to be installed in another directory that `PATH` names: an entry written by hand for that same `node_modules/.bin` is skipped like the one `npx` adds.
- **No generated file changes**, and no lock changes for a workspace whose programs are found as before.

## to 0.28.1

- **A Forge URL with credentials that an earlier release recorded is no longer printed from the registry.** A release before `0.27.1` could record such a URL (see *to 0.27.1*). For a `missing` or an `error` row whose recorded URL holds credentials, `craftar workspaces --json` now gives `(a URL with credentials — not shown)` as `forge.source` and `null` as `forge.key`. `craftar cache prune` — its lines and, under `--json`, `kept[].path`, `removed[].path` and `warnings` — and the `cache` check of `craftar doctor` put the same label where the name of the cache entry such a row names would be: `path` then reads `forges/(a URL with credentials — not shown)`, `forges/(a URL with credentials — not shown)/trees/<commit>` or `forges/~removing-(a URL with credentials — not shown)-<pid>`, which is not a path, and two such entries read the same; a failure either command reports with a path inside such an entry names it the same way. No `--json` key is added, removed or renamed, and no type changes: `forge.key` could already be `null` (a path Forge that cannot be resolved); a `remote` row can now carry it too. A row that loads gives what `craftar.yaml` holds, as before.
- **A cache entry that no registered workspace names any more is still printed by its name** — until 0.32.1, which prints it by a label (see *to 0.32.1*). Once every workspace that named the URL has synced again without the credentials, the registry no longer records it, and nothing in the cache says which entry was named after a refused URL. `craftar doctor` (`<name> — nothing names it`, `<name> — a fetch never completed`) and `craftar cache prune` (the line of the entry it removes or keeps, of a tree of one it keeps, and a warning about it) then print that name, which holds the user and the password. With `CRAFTAR_NO_REGISTRY` set or a registry that cannot be read, `cache prune` names every entry that way, and `doctor` every one whose fetch never completed. Run `craftar cache prune` right after the re-sync, in a terminal rather than where the output is kept (a CI log, a file) — and rotate the credential either way.
- **A `forge:` that holds credentials behind a `\` in place of the `//` is refused** — `https:\\user:token@host\…`, or any run of `/` and `\` after the scheme that holds a `\`. It was read as a path, and `Forge not found at …` printed it whole. It is now refused wherever a URL with credentials is (`… › forge holds credentials in the URL — remove them and let git authenticate`): `craftar.yaml` and `craftar.local.yaml`, `init --forge` and its questions, `import --write-config`, a remote of a Forge clone. As with `://`, what counts is any user on `http(s)` and a `user:password` on another scheme, and `file:` is left alone. A drive path (`C:\…`) is read as before — a name there cannot hold the `:` of a `user:password` — and so is such a spelling with no user and no password.
- **A `ref:` that holds a URL with credentials is not quoted.** The messages that name a ref — `ref "…" is ignored: the Forge is a path`, `ref "…" not found in <url>`, `ref "…" is both a branch and a tag` (which then gives no `write refs/heads/…` hint) and `… the cached copy cannot resolve …` — read `ref (a URL with credentials — not shown)` for such a value, as the whole of it or inside it. The interactive `craftar init` says `Ref: (a URL with credentials — not shown) (from craftar.local.yaml)` for one it reads there, and refuses one typed as an answer (`the answer holds credentials in a URL — a ref is a branch, a tag or a full SHA`), where it offered it back as the next default. Every other ref is printed as before.
- **No byte change**: no emitter changed, no lock changes and no workspace sees `update`. No exit code changes for a workspace whose `forge:` is still accepted. In one whose `forge:` is spelled with the `\` and holds credentials, the commands that load it failed before (`Forge not found at …`) and fail now with the refusal; `craftar import --write-config`, which replaced the value, now exits 1 with the Forge untouched, where it exited 0; `craftar cache prune` run there, or with `--workspace` naming it, keeps every whole entry (`unchecked`: the checked `craftar.yaml` does not read) where it pruned; and the `cache` check of `craftar doctor` there no longer reports an orphan — its line, or lines, end `(orphans not checked: the checked craftar.yaml does not read)`.

## to 0.28.0

- **A Forge can declare `schema: 4`**, which includes 3 and 2. Every craftar before `0.28.0` refuses such a Forge at `craftar.forge.yaml` — `0.27.0` to `0.27.2`, which read a Forge at `schema: 3`, included — so none can write a templated server with its braces. Upgrade every machine and CI that reads the Forge before setting it. Nothing changes for a Forge at 1, 2 or 3.
- **Moving a Forge to 4** renders every server placeholder that is declared and valued: its workspaces see `update` on `.mcp.json` / `.kiro/settings/mcp.json` at their next `sync`. An undeclared placeholder whose key has a value becomes a plan warning (and fails `doctor --strict`); a declared one with no value refuses the sync. A Forge that moves to 4 from 1 or 2 also gets its profiles' `integrations` blocks read — 4 includes 3; see *to 0.27.0*.
- **At schema 4, a param value that looks like a credential stops the plan** when it is rendered into a server (see [*The credential check*](forge-layout.md#the-credential-check)): `sync`, `status` and `diff` exit 1 and write nothing.
- **At schema 4, `craftar import` compares an MCP base as `sync` renders it**: a workspace whose server equals the rendered base reuses it, where it was a variant before; `forge unify` refuses a `take: param` plan that would write a profile param a server cites as a declared key.
- **`forge unify --json`**: `metaDiffers` can hold `params` for an MCP pair at schema 4 — a value in the list, not a key.
- **The message for an invalid manifest `schema` value** now lists `expected 4` among its alternatives.

## to 0.27.2

- **`git` is looked for in the absolute entries of `PATH` only** — never in the directory craftar runs in, which is a workspace or a Forge, unless `PATH` names that directory by an absolute entry: a `git` committed in a repository is not run through an empty or a relative entry. `npx craftar` is the case to know: npm puts `<cwd>/node_modules/.bin`, and every ancestor's, first on `PATH` as absolute entries, so a `git` committed there is still run, as before. (Since `0.28.2` those entries are skipped: see *to 0.28.2*.) An empty entry (a leading or a trailing `:`, `::`), a relative one (`.`, `bin`, an unexpanded `~/bin`) and an unset `PATH` are not looked in. On Windows only `git.exe` / `git.com` in an entry with a drive or a UNC host count.
- **A `git` reachable only that way is no longer found**, and craftar then behaves as on a machine without git: `craftar doctor` says `git not found` (an `error` when the workspace names a remote Forge, a `warn` otherwise); a remote Forge fails; `forge unify` (a `--save-plan` run aside), `forge promote` and `drift promote` refuse, since git is their undo; `forge impact` no longer matches a workspace through a clone's remotes; and a path Forge is read without its commit — headers read `no git`, and `craftar workspaces` cannot say whether that Forge moved.
- **No generated file changes; `craftar.lock` does, once, for a path Forge whose `git` is no longer found**: the next writing `sync` rewrites it with `forge.commit: null`, and the machine's registry records the same; `status` and `sync --check` stay as they were, and the commit comes back with the first writing `sync` that finds `git` again. No lock changes for a workspace whose `git` is found as before.
- **`git` and `dotnet` get a `PATH` of absolute entries only** — every `git` craftar runs, and `dotnet` for `craftar templates install` and for `doctor`'s probe; `docker` is started as before (until `0.28.2`) — so what they start in turn (`ssh`, a credential helper) is not looked for in the working directory either (measured on Linux for the `ssh` that `git` starts; on Windows what `git` itself searches was not measured, and what `dotnet` starts was not measured on either). By the same filter, a helper, a `git-remote-*` or `git-lfs` that lives only on a relative `PATH` entry — an unexpanded `~/bin` is one — is no longer on the `PATH` that `git` searches (not measured).

## to 0.27.1

- **A URL whose credentials sit behind an empty authority is refused, like any other URL holding credentials.** `https:///user:token@host/…` — extra slashes after the scheme, or a `\` among them — passed the check, though a client reads past them and uses the user and the password: curl past up to three slashes, a WHATWG URL parser past a `\` too. It is now refused wherever a URL with credentials is: `forge:` in `craftar.yaml` and `craftar.local.yaml` (`… › forge holds credentials in the URL — remove them and let git authenticate`), `init --forge` and its questions, and a remote of a Forge clone, which `forge impact` then does not match. For a profile's template `source` only the spelling with a `\` changes (`a source must not carry a user or a password`); the one with slashes was refused already. Every scheme but `file` is read that way; a URL with no user and no password behind the extra slashes (`https:///host/…`) is still accepted, and so is `ssh:///git@host/…`.
- **If a workspace named its Forge that way, the credential is already written down — rotate it.** craftar recorded the URL as given in `craftar.lock` (`forge.source`; the lock is a committed file) and in `$CRAFTAR_HOME/registry.json`, and the cache entry under `$CRAFTAR_HOME/forges/` carries it in its name; a template `source` spelled with the `\` was printed by `templates list` and `templates install`. Take the credential out of the URL, let git (or NuGet) authenticate, and `sync` again in every workspace that named it: the lock and the registry then record the new URL, and `craftar cache prune` removes the entry of the old one once no registered workspace names it (a `missing` one counts until `craftar workspaces prune`). Until then `craftar workspaces`, `craftar doctor` and `craftar cache prune` can still print what was recorded — the URL, or the name of the cache entry. Since `0.28.1` they print a fixed label for what the registry still records (see *to 0.28.1*).
- **No byte change**: no emitter changed, and no lock changes for a workspace whose `forge:` is still accepted. No workspace sees `update`; no exit code changes for a workspace whose `forge:` and whose profile's template `source`s are still accepted, and no `--json` key changes.

## to 0.27.0

- **A Forge can declare `schema: 3`.** craftar before `0.27.0` refuses such a Forge: every command that loads it fails on `craftar.forge.yaml`, naming the file; `doctor` and `craftar workspaces` report it as an `error`. Upgrade every machine and CI that reads the Forge before setting it. Nothing changes for a Forge at 1 or 2, whatever its profiles' `integrations` hold.
- **In a schema 3 Forge, `integrations.` is a reserved param prefix** for `forge unify` and for import's inference: `forge unify` no longer extracts into such a key and import no longer infers it; a `params` entry under `integrations.` still renders, and wins over the block's value of the same key.
- **In a schema 3 Forge, `craftar import` exits 1** for a profile whose block is malformed or selects a recipe and does not resolve.
- **In a schema 3 Forge, `drift promote` refuses to fork a recipe the block selects** when it is not that profile's alone — another profile resolves it, or does not resolve at all; edit the ingredient in the Forge, or `craftar drift discard`.
- **`--prefer-kiro` on a rule left to an integration recipe** warns and skips the rule; its steering file is not used, since the rule is not imported.
- **`drift show --json`'s `reason`** (a string exactly when a file is not promotable) can read `provided by integrations.<slot>` in a schema 3 Forge.
- **The `import --report` file can hold a new section**, `## Left to an integration recipe (<n>)`, only when something was left; a report that left nothing keeps its bytes.
- **The message for an invalid manifest `schema` value** now lists `expected 3` among its alternatives.

## to 0.26.0

- **A profile's `templates:` key is now kept at load and read by `craftar templates` and by `craftar doctor`.** Nothing else reads it: `sync`, `status` and every other command behave exactly as before, whatever the key holds.
- **`craftar doctor` gains two check ids, `templates` and `dotnet`**: `templates` when the profile declares a `templates` block (an empty `templates:` line declares none); `dotnet` when that block is accepted and declares a `dotnet-new` entry (the .NET SDK answering `dotnet --version` at the workspace root); neither goes above `warn`, so no exit code changes without `--strict`. **With `--strict`, four new causes exit 1**: a refused block (a mapping, as older examples showed, is one), an entry of an unknown kind, a `source` with no `NuGet.Config` at the workspace root, and the .NET SDK not being available.
- **No byte change**: no emitter and no lock changed. No workspace sees `update`.

## to 0.25.0

- **A Forge that holds a `service` ingredient is read only by this version and later.** An older craftar loads every ingredient of a Forge and does not know the type: in **every** workspace of that Forge — also one whose recipes bring no service — `status`, `sync` and every other command that loads the Forge stop with a validation error naming `ingredients/services/<name>/ingredient.yaml`, and write nothing. `craftar workspaces`, which reads each workspace on its own, shows a workspace stopped this way as an `error` row. **Add the first service to a shared Forge only once every workspace of it — every member and the CI — runs this version.** With a remote Forge, a workspace pinned by `ref` to a commit from before the service does not read it.
- **A workspace that syncs a service gets a `craftar.lock` of `schema: 3`** — schema 2 plus one thing: a file entry's `target` can be `"services"`. Where the Forge still loads (the service was removed from it again, say), every craftar from 0.11.0 up to the release before this one refuses that lock by name (`craftar.lock declares schema 3, which this craftar does not read — upgrade craftar`) and writes nothing — `workspaces` and `forge impact` show the workspace as an `error` row, with that line. A workspace with no service keeps its schema 2 lock, byte for byte, and one that drops its last service goes back to schema 2 on the sync that removes the files — unless a hand-edited file under `.craftar/` is kept, which keeps the lock at 3 until it is deleted or discarded (`craftar drift discard`).
- **New ingredient type `service`**, new folder `ingredients/services/`, new generated folder `.craftar/` (see [*Local services*](local-services.md)). `craftar targets` has a `service` row, `unsupported` in every target; `targets --json`: `ingredientTypes` gains `"service"` and each target's `capabilities` a `service` key — no new `state`.
- **`"target": "services"`** can now appear in `status --json` and `drift show --json`, for a file under `.craftar/` and for its lock entry — and in any other output that carries a file's target. A script that maps `target` to an AI coder needs a case for it. `drift show --json` gives such a file `promotable: false` with the new reason `service file`; `craftar drift promote` refuses it.
- **New commands** `craftar services up | down | status`. `services status --json` is a tooling contract (its shape is in [*Commands*](commands.md)).
- **`craftar doctor`** has two more checks, both `workspace` scope and present only in a workspace with a service: `docker` (`warn` when Docker or its Compose plugin is missing or older than 2.20.0) and `services-env` (`warn` per variable a fragment needs that is not set; it appears only when the plan succeeds). `doctor --json` gains those two ids; no existing id changes.
- **Two text outputs changed for everyone**: `craftar targets` prints one more line under its paths block (`service: written by sync under .craftar/ for no target; see craftar services`), and `craftar ingredients` prints `targets none` for an ingredient aimed at no target. No `--json` shape changed beyond what is listed above.
- **No byte change** for a workspace without a service: no emitter changed, and its lock is written as before.

## to 0.24.0

- **`craftar forge promote <type/name> --profile <p>` is new**: it makes a profile's variant the base, and gives the old base back to every other profile that resolved it as a variant of its own. `forge promote --json` is a new tooling contract. Nothing to do for a Forge or a workspace that does not run it.
- **No byte change**: no emitter, no import decision and no lock changed; `forge unify` prints what it printed. No workspace sees `update`.

## to 0.23.0

- **`craftar import --prefer-kiro <rule,…>` is new** and additive: without the flag, `import` reads, decides, writes and prints what it did before. Nothing to do.
- **No byte change**: no emitter, no import decision without the flag and no lock changed. No workspace sees `update`.

## to 0.22.1

- **A file the schema refuses is reported on one line, and never with a value it holds.** `invalid <file>: <key>: <what was expected>; <key>: …` replaces zod's JSON list of issues, which quoted the refused value — so a credential written where one of a fixed set of words is expected reached the terminal. A key is still named, as a path (`overrides.sections.<key>`) or as an unrecognized key, and so is the *type* received (`Expected string, received number`) — never the value. It holds for a Forge file, `craftar.yaml` (merged with `craftar.local.yaml`), the registry (`invalid <file>: …`), a `forge unify --plan` file (`<file>: <key>: …`, with no `invalid`), and the refusals of `import` and `drift promote` (`does not fit the ingredient schema: …`, `does not load (…)`), `forge unify` (`the edit no longer loads: …`), and `add recipe`, `remove recipe` and `import --write-config` (`it no longer loads: …`).
- **A `craftar.lock` or a registry that does not read is named, and nothing of it is quoted.** `craftar.lock is not valid JSON` and `craftar.lock is not a valid lock: <key>: …` replace the raw parser and zod messages; a registry that is not valid JSON reads `cannot read <file>: not valid JSON`. `declares schema <n>, which this craftar does not read` prints the schema only when it is a whole number, and `(not a whole number)` otherwise.
- **`craftar doctor`**: the `config`, `lock` and `registry` messages carry the same text — `<what> (<key>: <what was expected>, and N more)` keeps its shape, without `received '<value>'`; `craftar.lock is not valid JSON` no longer ends with the parser's message in parentheses.
- **No exit code and no `--json` key changes**; the text of an error string inside `--json` follows the new wording — among them `doctor --json` `checks[].message`; the `warnings` of `workspaces --json`, `targets --json`, `forge unify --json` and `drift promote --json`; `forge impact --json` `error`; `impact[].error` of `forge unify --json` and `impact.workspaces[].error` of `drift promote --json`; and `forge unify --json` `recipes.kept[].reason`.
- **No byte change**: no emitter and no lock changed. No workspace sees `update`.

## to 0.22.0

- **New commands `craftar drift show`, `craftar drift discard` and `craftar drift promote`**: list hand-edited files, discard their edits, or carry one into the Forge. `drift show --json` and `drift promote --json` are new tooling contracts. The `sync` skip lines for `drift` and `orphan-drift` were reworded (prose, not a contract).

## to 0.21.1

- **A YAML syntax error no longer prints the offending lines.** In a Forge file — a manifest, a recipe, a profile, an `ingredient.yaml` — the message is now `invalid <file>: <code> at line N, column M`, or `invalid <file>: YAML syntax error` when the parser gives no code (it was the yaml parser's message, source lines included, so a credential on a broken line reached the terminal). yaml warnings — an unresolved tag, a collection used as a key — are no longer printed either, frontmatter included. `forge unify --plan` reports a plan that is not valid YAML the same way; a plan that cannot be read or does not match its schema still reads `<file>: <error>`. No exit code and no `--json` shape changes; no generated byte changes.
- **No byte change**: no emitter and no lock changed. No workspace sees `update`.

## to 0.21.0

- **`craftar import --report <file.md>` is new** and additive: without the flag, `import` reads, writes and prints what it did before. Nothing to do.
- **No byte change**: no emitter, no import decision and no lock changed. No workspace sees `update`.

## to 0.20.0

- **A declared parameter with no value now stops `sync`.** If an ingredient declares a key under `params` with no `default`, a file cites `{{key}}`, and no layer sets it, `craftar sync`, `sync --check`, `status` and `diff --exit-code` exit 1 and `sync` writes nothing. Before, the file was written with `{{key}}` in it and a warning. Run `craftar doctor` to list the keys; set each in the profile's `params` or in `overrides.params`. A `{{key}}` no ingredient declares is left verbatim with its warning, as before.
- **`craftar doctor` reports such a key as `error`** (it was `warn`), so its exit code is 1 without `--strict`. A declared key no file cites stays a `warn`.
- **`craftar workspaces` and `craftar forge impact` show such a workspace as `error`, with the reason.** Neither `--json` gains a key or a value.
- **`craftar init`** on such a profile writes `craftar.yaml`, runs no sync and exits 1; `init --no-sync`, `add recipe` and `remove recipe` exit 0 and say `next sync: refused — …`.
- **`status --json` gains `unsetParams`** (always present, after `warnings`); `craftar explain` gains a `params` line.
- **No byte change**: no emitter and no lock changed. No workspace sees `update`.

## to 0.19.0

- **A Forge that declares `authEnv` needs this version** — an older craftar refuses the unknown key, naming the file.
- **`craftar targets` lists one more path for `claude-code · mcp`**: `.claude/settings.craftar.example.json` next to `.mcp.json`.

## to 0.18.0

- **In a terminal, `craftar init` with `--forge` or `--profile` missing asks instead of failing.** Off a terminal (stdin or stdout is not a TTY) it still exits 1 on stderr, but the line changed: commander's `required option '--profile <name>' not specified` became `--profile is required when craftar init does not run in a terminal — pass it, or run craftar init in a terminal to be asked` (and the `--forge` / both forms). A script matching the old text must match the new.
- **The check moved.** An existing `craftar.yaml`, a `--workspace` that is a file and a bad flag value are now reported before the missing flag.
- **`craftar init --workspace <dir>` under a path that is a file** is refused with `cannot use <path> as a workspace: it is not a directory` instead of a raw `ENOTDIR` error.
- **No byte change**: no emitter, `plan`, `status`, `sync` or lock changed. No workspace sees `update`.

## to 0.17.4

- **A change confined to bytes that are not valid UTF-8 is now seen.** The content hash decoded every file as UTF-8, which folds each invalid byte into the same replacement character, so two files differing only there hashed the same: `sync` reported a raw-copied file (a script or hook outside the text extensions, a binary in a skill directory) `unchanged` after its Forge copy changed and never wrote it, `forge variants` called such a pair identical, and `forge diff` showed no hunk. A file that is not valid UTF-8 is now hashed as its bytes, with line endings and a leading UTF-8 BOM normalized as for any other file; valid UTF-8 hashes exactly as before.
- **No generated file changes; `craftar.lock` does, once, for a workspace holding such a file.** Its lock entry was written with the old hash. While the file equals what the Forge produces, `status` and `sync --check` read it `unchanged`, and the next writing `sync` rewrites that entry's `hash` (and the lock's `generatedAt`) and nothing else. A workspace whose generated files and files on disk are all valid UTF-8 sees no change at all.
- **Until that sync, a file that differs from the Forge reads `drift` whenever the old lock cannot say who changed it.** The old hash recorded such a file without its invalid bytes. So when the Forge's copy still matches the lock under the old hash and the workspace file differs from it — the Forge changed only in those bytes (the very change 0.17.3 never delivered), the file was hand-edited there, or an editor re-saved it as UTF-8 — craftar cannot tell a Forge change from a hand edit: the file reads `drift`, `sync --check` fails and the file is kept until `sync --overwrite-drift` takes the Forge's bytes. A Forge change the old hash could record still reads `update`, and a file that left the Forge `orphan`, as in 0.17.3.
- **A file restored by hand to bytes that are not valid UTF-8 reads `drift`, where it read `unchanged`.** A text file saved in a legacy encoding is emitted with replacement characters (the limit below); a workspace copy put back to the original bytes equalled the generated one under the old hash, so 0.17.3 called it `unchanged`. It differs, and now reads `drift`: kept, reported by `sync --check`, overwritten only by `sync --overwrite-drift`. Two cases are as in 0.17.3, because a lock entry does not say which hash wrote it: when the Forge then changes that file in a way the old hash could record, such a copy reads `update` and is rewritten; and once the file leaves the Forge, it reads `orphan` and is removed.
- **A workspace file not yet in the lock that equals the Forge's copy only under the old hash reads `collision`, where it read `adopt`** and was then rewritten: a text file (`.md`, `.ps1`, `.sh`…) that is not valid UTF-8 is still emitted with replacement characters — a known limit, unchanged — so the two copies do differ. A `.json` file is the exception, as before: one that parses to the planned value is still adopted and rewritten.
- **Fingerprints of ingredients holding a file that is not valid UTF-8 move**: a `forge unify` plan saved for one before 0.17.4 is refused as stale — save it again.
- **`forge diff` and `forge variants` report a difference in a file that is not valid UTF-8 as one hunk of kind `binary`**, with no lines and no line position, counted as a `block`; in `--json` it is a hunk whose `kind` is `binary` and whose `a.lines` and `b.lines` are empty — a new `kind` value beside `block` and `inline`. A pair that differs only in line endings or a BOM has no hunk, as for any other file. `forge unify` still refuses to merge such a file, as before.
- **A `__proto__` key is refused instead of dropped.** In a profile's `params`, `integrations` or `repos`, a recipe's or an ingredient's `params`, or a workspace's `overrides.params` (the top-level keys of each), a key named `__proto__` used to vanish with no message; the file now fails to load with `a __proto__ key is not allowed`, and `craftar import` refuses such a `craftar.yaml` the same way. An MCP `server` keeps such a key, as before.

## to 0.17.3

- **`sync` no longer writes or removes anything outside the workspace through a `..` path.** An ingredient whose `as`, or a script or hook whose `files` entry, climbs out of its folder with `..` used to be written where the path led — outside its own folder (`.claude/scripts/`, `.claude/rules/`, `.kiro/steering/`…), or outside the workspace — and a `craftar.lock` entry holding such a path was removed there once it became an orphan. Now a Forge holding one fails to load (`as must not climb out of its folder with a .. segment`, `a files entry must not climb out of the ingredient directory with a .. segment`), and a lock holding one is refused (`craftar.lock: entry <path> is outside the workspace`): fix the ingredient, or remove the entry from the lock and delete the stray file by hand. `craftar import` never wrote such a spelling.
- **No generated byte changes**: a spelling that does not climb out (`./run.sh`, `/run.sh`, `a/../run.sh`, an `as` with a `/`) keeps the path it had. No workspace sees `update`.

## to 0.17.2

- **Documentation only**: the README status reads phase 1 (phase 0, the foundations, done). No emitter, `plan`, `status`, `sync` or lock changed. No workspace sees `update`.

## to 0.17.1

- **`forge unify --prune-recipes` no longer exits 1 when the Forge stops loading between the recipe cascade's reload and the prune's own reload** (something else edited the Forge during the run): every candidate is kept with the reload's message (`the Forge no longer loads when the prune reloads it: …`). A Forge that `unify`'s own writes leave unloadable still fails `unify` through the recipe cascade's reload, naming the paths written and the `git` commands that restore them. No emitter, `plan`, `status`, `sync` or lock changed. No workspace sees `update`.

## to 0.17.0

- **New command `craftar cache prune`**: removes the Forge cache entries nothing uses, entries whose first fetch never completed, and trees unused for 14 days. Its `--json` output is a tooling contract.
- **`craftar doctor`'s `cache` fix is now `craftar cache prune`** (it was "remove `<dir>` by hand (craftar cache prune is planned)"): a value change of `fix` in `doctor --json`. A `~removing-*` directory under `forges/` (an interrupted prune's leftover) is no longer reported or counted as an entry.
- **A process waiting on a cache entry's lock re-creates the entry** when another process removed it meanwhile, instead of failing with `ENOENT`.
- **No byte change**: no emitter, `plan`, `status`, `sync` or lock changed. No workspace sees `update`.

## to 0.16.0

- **New command `craftar forge impact`**: lists every workspace registered on this machine that reads a Forge with what its next sync would do against it. Its `--json` output is a tooling contract.
- **`forge unify` plans the registered workspaces of the Forge before and after writing**: `impact:` lines replace the `next:` hint when at least one workspace was checked; `--no-impact` restores the previous output except the identical-to-sibling warning's new ending; the three "unify cannot reach workspaces" warnings name the concerned workspaces, vanish when none is concerned and every workspace was checked, or gain the reason in parentheses.
- **`forge unify --json` gains `impact` and `recipes.pruned` / `recipes.kept`** (additive; always present).
- **New flag `--prune-recipes`**: deletes a recipe left identical to its sibling and repoints the profiles that name it, only when every registered workspace plans the same files.
- **No byte change**: no emitter, `plan`, `status`, `sync` or lock changed. No workspace sees `update`. A prune changes `craftar.lock`'s `recipes` at the next `sync` of a workspace on that profile, and that workspace's registry entry (`recipes`, `stack`) with it.

## to 0.15.0

- **New command `craftar doctor`**: reports, one line per finding, what is off on this machine and in this workspace. Its `--json` output is a tooling contract, like `status --json`.
- **No byte change**: no emitter, `plan` output, `status` or lock changed. No workspace sees `update`.

## to 0.14.0

- **New command `craftar init`**: writes `craftar.yaml` in a workspace that has none, then runs the first `sync`. It never edits an existing `craftar.yaml`.
- **A missing `craftar.yaml`** is now reported with `craftar init --workspace "<dir>" --forge <dir> --profile <name>` first and `craftar import … --write-config` second, by every command that reads the workspace. Only the message changes; the exit code does not.
- **No byte change**: no emitter, `plan`, `status`, `sync` or lock changed. No workspace sees `update`.

## to 0.13.0

- **New commands `craftar add recipe` and `craftar remove recipe`**: they edit `recipes.add` / `recipes.remove` in `craftar.yaml` and nothing else; they never sync.
- **A `recipes.add` name the Forge does not hold** now fails every resolving command with `recipe "<x>" not found (referenced by craftar.yaml recipes.add)` instead of `… (referenced by profile <name>)`, and `recipes` / `ingredients` show that text in their warnings (`--json` included). Only the message changes; the exit code does not.
- **No byte change**: no emitter, `plan`, `status`, `sync` or lock changed. No workspace sees `update`.

## to 0.12.0

- **A writing `sync` now writes outside the workspace**: `$CRAFTAR_HOME/registry.json` (`~/.craftar` by default) gains or updates the workspace's entry. On CI runners and throwaway checkouts set `CRAFTAR_NO_REGISTRY=1`. A registry that cannot be written is a warning; the exit code of `sync` does not change.
- **New command `craftar workspaces`** (with `forget` and `prune`). Its `--json` output is a tooling contract, like `status --json`.
- **No byte change**: no emitter, `plan`, `status` or lock changed. No workspace sees `update`.

## to 0.11.0

- **`craftar.lock` is schema 2**, written by the next `sync` of every workspace, path Forge or remote: it adds `forge.ref`, `recipes` and `targets`. **Once a schema 2 lock is committed, every craftar up to 0.10.1 stops on it** (a zod error on `schema`) until upgraded — upgrade the whole team, and CI, before committing it. This craftar reads schema 1 and 2, and refuses a later one by name.
- **The lock is rewritten only when its content changes** (`generatedAt` is when it last did): a `sync` that changes nothing no longer touches it. The first `sync` after upgrading rewrites it once.
- **A `user@host:path` value of `forge:` is a URL** now (any SSH user, not only `git@`); before, it was read as a relative path.
- A `forge:` value holding credentials is refused; a `ref` next to a path `forge:` is ignored with a warning; `forge:` from `craftar.local.yaml` adds a do-not-commit warning.
- `status --json` gains a `forge` key (additive). `diff`, `explain`, `ls`, `forge variants` and `forge diff` print warnings about loading the workspace on stderr. A missing path Forge reads `Forge not found at <path>`.

## to 0.10.0

- **`craftar diff` shows orphans.** A file the Forge no longer produces is printed as the removal of the whole file (`+++ <path> (forge: no longer produced — sync removes it)`), and a hand-edited one as a header and one line, since `sync` keeps it. Output changes only in a workspace that has an `orphan` or an `orphan-drift` — one whose only pending change was an orphan used to print `no differences`; elsewhere it is byte for byte 0.9.0's.
- **`craftar diff --exit-code`** exits 1 when there are differences — exactly when `sync --check` would — and refuses a `[path]` that names no file craftar manages. Without the flag `diff` still exits 0.
- **No byte change**: no emitter, `plan`, `status` or `sync` changed. No workspace sees `update`.

## to 0.9.0

- **Three new read-only commands**: `craftar recipes`, `craftar ingredients` and `craftar targets`. They write nothing — no generated file, no lock, no Forge file.
- **No byte change**: no emitter changed, and `craftar ls` prints what it printed before. No workspace sees `update`.
- Their `--json` output is a tooling contract, like `status --json`: removing or renaming a key, changing a value's type, or adding a capability state will be announced here.

## to 0.8.6

- **A rule reference inside the text of a Markdown link is now resolved like any other**, in `AGENTS.md` and in the kiro files. Before, the text of a link that `AGENTS.md` or kiro rewrote was copied as the Forge held it, or blanket-rewritten to `.kiro/steering/`.
  - A link whose target reads "rule not in this workspace" and whose text is exactly its own path — `[.claude/rules/x.md](.claude/rules/x.md)`, backticks or not — becomes `x (rule not in this workspace)`, backticks kept. Any other text keeps the link's usual wording, with its references resolved.
  - In a link kiro keeps for `claude-code`, only the references in the text move; the rest of the text stays as written.
- **No byte change** for the `.kiro/` files of a workspace whose kiro texts cite only rules kiro writes or names that are no rule, nor for an `AGENTS.md` written with `claude-code` whose links cite only rules `claude-code` writes or names that are neither a rule nor a `steering` file kiro writes — a workspace `craftar import` produced keeps its `.kiro/` bytes, and its `AGENTS.md` bytes unless a link's text names one of its hand-written steering files. An `AGENTS.md` written without `claude-code` updates wherever a link's text holds a `.claude/rules/<x>.md` reference, known rule or not. In a kiro file, a link's text that cites an unknown name now adds an entry to the `kiro:` warning; its bytes do not change, except in a link kept for `claude-code`, where that name moves to `.kiro/steering/`.
- An affected workspace shows `AGENTS.md` or the `.kiro/` files as `update`, and `craftar sync --check` exits 1 until it syncs.

## to 0.8.5

- **The kiro target stops turning a reference to a rule it does not write into a `.kiro/steering/` path that does not exist.** Only files under `.kiro/` change; no other generated file and no lock field.
  - **No byte change:** a workspace in which every rule a kiro text cites is one kiro writes, and whose hand-written commands cite no `.claude/rules/` path in their `description`. Every workspace `craftar import` produced is in this case. A cited unknown name now adds a warning.
  - **A cited rule kiro does not write:** the reference goes back to `.claude/rules/<x>.md` when `claude-code` writes the rule, becomes `AGENTS.md (rule: <x>)` when only `AGENTS.md` holds it, or else `<x> (rule not in this workspace)`.
  - **A command written by hand in the Forge (no raw frontmatter):** its `description` is now resolved like its body, and that includes the directory rewrite.
- **At most one `kiro:` warning about rule references per plan.** It names every reference reworded to "rule not in this workspace", and every unknown name, which is still rewritten to `.kiro/steering/`. It never changes an exit code.
- An affected workspace shows those `.kiro/` files as `update`, and `craftar sync --check` exits 1 until it syncs.
- An agent's `resources` do not change.

## to 0.8.4

- **A `.claude/rules/<x>.md` reference inside a rule body that goes into `AGENTS.md` is resolved by the rule it names.** Only `AGENTS.md` changes; no other generated file and no lock field.
  - **No change, no warning:** a workspace whose cited rules are all written by `claude-code` — every workspace `craftar import` produced — and one whose bodies cite no `.claude/rules/` path and, without `claude-code`, no other `.claude/` path either. Without `claude-code`, a body citing other `.claude/` files keeps its bytes but gets the warning.
  - **No `claude-code`:** each reference moves. It becomes `.kiro/steering/<x>.md` (kiro writes it), `AGENTS.md (rule: <x>)` (its text is in the file) or `<x> (rule not in this workspace)`.
  - **With `claude-code`:** only a reference to a rule `claude-code` does not write, or to a `steering` ingredient `kiro` writes, moves. An unknown name is left as written.
- **At most one warning per `AGENTS.md`** names every reference turned into `<x> (rule not in this workspace)` (a reference made to point at `.kiro/steering/` or into `AGENTS.md` is not reported). Without `claude-code`, it also names references to other `.claude/` files (agents, commands, skills, scripts, hooks), which are left as written. It repeats on every run until the body, the cited rule's `targets` or the workspace's targets change, and it never changes an exit code.
- An affected workspace shows `AGENTS.md` as `update`, and `craftar sync --check` exits 1 until it syncs.
- The kiro emitter still rewrites every `.claude/rules/` to `.kiro/steering/`; 0.8.5 addresses it in part — see *to 0.8.5*.

## to 0.8.3

- **`AGENTS.md` lists a scoped rule (`fileMatch`, `manual`, `auto`) only at a file a target of the workspace really writes, and embeds it when none does.** Only `AGENTS.md` changes; no other generated file and no lock field.
  - A workspace with `claude-code` whose scoped rules keep the default `targets` — every workspace `craftar import` produced — sees **no change**, and neither does one with no scoped rule aimed at `agents-md`.
  - With `kiro` and `agents-md` but no `claude-code`, each scoped line moves from `.claude/rules/` to `.kiro/steering/`.
  - With `agents-md` alone, each scoped line becomes the embedded rule, and the file grows.
  - A scoped rule whose own `targets` exclude `claude-code` moves to `.kiro/steering/`, or is embedded when no file-writing target of the workspace admits it.
- An affected workspace shows `AGENTS.md` as `update`, and `craftar sync --check` exits 1 until it syncs. To keep a scoped rule's text out of `AGENTS.md`, take `agents-md` out of that rule's `targets`.
- References to `.claude/rules/…` inside a rule body are emitted as the Forge holds them. In a workspace without `claude-code` such a reference points at no file; a later release (0.8.4) addresses it.

## to 0.8.2

- **A file no target emits (e.g. notes beside `rule.md`) is no longer read for sections or `{{param}}` citations** — a malformed marker there no longer fails `sync`/`status`/`diff`/`explain`/`ls`/`import` or trips the `schema: 1` gate, and a `{{key}}` there no longer makes `unify`/`import` refuse. No emitted byte changes.
- **`take: param` and `take: section` on such a file are now refused** (`… is not emitted by any target`). 0.8.1 accepted both there, so a plan saved under 0.8.1 that extracts from such a file no longer applies. A Forge that already ran such a `take: section` under 0.8.1 has markers in that file and a value in the profile's `sections`; 0.8.2 ignores those markers and warns on every `sync` and `status` that the profile sets a section with no such marker — delete the value from the profile, or move the section into the body file. A `take: param` run under 0.8.1 on such a file left a default in `ingredient.yaml` and a value in the profile's `params`; both are inert now — remove them by hand.

## to 0.8.1

- **No behaviour change.** This is a documentation and test-only release.
- **The README now states that adopting a JSON file rewrites it on the first sync** — by design. `claude-code`'s `.mcp.json` becomes two-space JSON and keeps its BOM and line endings; Kiro's JSON files become CRLF without a BOM. Only differences `JSON.parse` erases are adopted; a different key order is a `collision`.
- **Test-only CI fix**: the test suite no longer reads `.git/` in its Forge snapshots, and its test repositories turn git's automatic maintenance off (`maintenance.auto`, `gc.auto`), ending a flake where that background maintenance raced the snapshots.

## to 0.8.0

- **`forge unify` can write `sections` into a profile and set `schema: 2` in `craftar.forge.yaml`.** craftar 0.6.2 and older then refuse that Forge, as after an import that relies on markers.
- **A plan that uses `take: section` is refused by craftar 0.7.x**, which does not know the value; a plan saved by 0.8.0 with every decision still `keep` loads in 0.7.x.
- **U1's advice now ends `take base for the marker lines, or take: section to fill the section`.**

## to 0.7.0

- **A Forge with section markers declares `schema: 2`.** 0.7.0 refuses to sync a workspace that resolves a marked body while `craftar.forge.yaml` says `schema: 1` (or nothing), and `import` sets `schema: 2` itself when it writes a section value or compares a workspace file with a marked base. craftar 0.6.2 and older refuse a `schema: 2` Forge at load, so upgrade every workspace that uses the Forge before its first marker, and when you add markers by hand, set `schema: 2` in the same commit — an older CLI syncing a `schema: 1` Forge with markers writes the marker lines into every target.
- **`sections` and `overrides.sections` are validated.** A key of the wrong shape (`review-posture.flavors` instead of `rule/review-posture: { flavors: … }`) or a value that is not a string fails the load. A key naming no ingredient, or a section that an ingredient the workspace resolves does not declare, is a warning.
- **`import` may refuse more, and write more.** It refuses a workspace file holding a section marker at column 0, a Forge base with malformed markers, and a `craftar.forge.yaml` it cannot bump in place. It may write `sections` into a profile and bump the manifest.
- **Recipe and profile bytes can differ from 0.6.2's on re-import.** A re-import that swaps a profile's `<name>--<profile>` variant for its base — in any Forge, with markers or not — now keeps the base in the variant's place: the profile moves to the shared recipe when that orders the base where the variant was (`profile.yaml` `recipes`), otherwise its owned recipe gets the base in the variant's slot (`recipes/<recipe>--<profile>.yaml`). 0.6.2 appended the base, so `AGENTS.md` changed order at the next sync; 0.7.0 keeps it.
- **An in-place profile edit keeps untouched empty fields.** 0.6.2 rewrote an untouched `params: {}` (or `targets: []`) as a block on every import that edited `profile.yaml`; 0.7.0 leaves it on its line and switches only the collection it fills. A profile 0.6.2 already rewrote stays as it is.
- **`forge unify` refuses a merge that changes section markers** — take `base` for the marker lines.

## to 0.6.1

- **`import` refuses a recipe it writes whose file and `name` disagree.** With `recipes/shared.yaml` declaring `name: base`, 0.6.0 wrote a second `base` next to it and the Forge then loaded only one of the two; with `recipes/base.yaml` declaring another name, it read that recipe as `base`. Rename the file after the `name` it declares and re-run. In a Forge with no manifest yet, a recipe that does not load refuses the import too, even one import does not write, and a profile that does not load now names its file.
- **A key a run already relied on renders at its current value.** Import no longer infers it again, so a line that was ambiguous only through it can now be reused.
- **Some sources 0.6.0 reused become variants.** A profile value is no longer set when it would move a Forge ingredient whose workspace copy was skipped or rejected for a secret, nor over a default an earlier ingredient of the run rendered with (0.6.0 set it; when another earlier ingredient rendered the key at a different default, that one changed at the next `sync`).

## to 0.6.0

- **Re-import is template-aware.** A workspace whose text an extracted base renders (through its defaults or the profile's `params`) is reused instead of becoming a variant, and a new client's values are inferred into its profile.
- **A second client no longer widens `base`.** A profile whose ingredients differ from a shared recipe gets its own `<recipe>--<profile>`. Profiles that already resolve a widened `base` keep it until their next re-import.
- **An existing profile, owned recipe and `craftar.yaml` are edited in place.** Their comments and every other field survive, but the lists import computes are set to this workspace's: an owned recipe's `ingredients`, the import-owned entries of the profile's `recipes` (`base`, `stack-*`, their `--<profile>` recipes and `<profile>-steering`) and `craftar.yaml`'s `forge`, `profile` and `targets`. A file that does not round-trip through the YAML writer is refused (reformat it and re-run). The `created` count no longer lists an existing profile.
- **A profile value can change on re-import.** When a workspace shows another value for a key its profile sets, the profile is updated and the report says `param <key>: <old> → <new>` — every workspace on that profile renders it at its next sync.
- **`import` now loads an existing Forge first**, and refuses one that does not load.

## to 0.5.0

- **A Forge edited by `forge unify` with `take: param` needs 0.5.0 everywhere.** The base's `ingredient.yaml` gains `params`, which `craftar` 0.4.0 and older refuse as an unknown key. Upgrade every workspace that syncs that Forge.
- **`import` is not template-aware yet.** Re-importing a workspace into a Forge whose base now holds `{{key}}` creates a new variant of it and rewrites the profile's `profile.yaml` without the extracted `params`. Avoid re-importing over an extracted base until 0.6.0.
- **`{{constructor}}`, `{{toString}}` and `{{__proto__}}` stay literal.** `substitute` used to resolve them to built-in JavaScript members; a body holding one now keeps it verbatim (and `status` warns that it has no value).

## to 0.3.0

- **Unknown `ingredient.yaml` keys are refused.** A Forge with a key the schema does not declare stops loading; the error names the file and every unknown key. Rename or remove the key and commit the Forge (`forge unify` refuses paths git does not hold), then re-run. MCP `server` keys are the exception: they pass through.
- **MCP files may show `update`.** `.mcp.json` and `.kiro/settings/mcp.json` now carry every key of a server as the Forge holds it (`headers`, `timeout`, `disabled`…) in its own key order. Workspaces whose servers have undeclared keys, or keys stored out of `command`/`args`/`url`/`env`/`type` order, see `update` on those files once; an unlocked `.mcp.json` that read `collision` because of undeclared keys or `type` first now adopts.
- **Saved `forge unify` plans may go stale.** Fingerprints now hash validated metadata, so a hand-written `ingredient.yaml` that omits defaulted fields fingerprints differently. `--plan` refuses a stale plan; re-run `--save-plan`.
- **`import` is stricter and reuses more.** An ingredient that would not load back (a non-string MCP `env` value, a name that is not slug-like) refuses the import, naming its source, and so does an existing Forge ingredient with an unknown key or a YAML syntax error (0.2.4 made a variant or an error naming no file). A re-import may now reuse an ingredient where it used to create a variant.

## Status, by release

The status paragraph the README opened with, as of 1.11.0.

> Status: **1.11.0** — phases 0, 1 and 2 done: the foundations, the client profile and the environment. `import`, `sync`, `status`, `diff`, `explain` and `ls` work end to end for the `claude-code` and `kiro` targets and are validated byte for byte against a real workspace (see [*Oracle*](development.md#oracle)); `agents-md` is emitted too, since 1.1.0 `cursor`, `copilot` and `agent-skills`, since 1.2.0 `codex` and `antigravity` (see [*Targets*](targets.md)); `gemini`, emitted in 1.3.0, was removed in 1.4.0 (see [*Compatibility*](compatibility.md)); since 1.5.0 `cursor`, `copilot`, `agent-skills`, `codex` and `antigravity` are validated in each tool, opened from its CLI on a synthetic workspace (see [*Validated in each tool*](targets.md#validated-in-each-tool)); since 1.6.0 `opencode` is emitted, `mvp` (see [*Targets*](targets.md)); since 1.7.0 `craftar setup` creates a new Forge, its first commit and the workspaces on it (see [*Commands*](commands.md)); since 1.8.0 `drift promote` repoints a recipe of the profile's own folder that cites the base of a new variant, where it refused (see [*Commands*](commands.md)); since 1.9.0 `status` names a newer `vX.Y.Z` tag of a remote Forge than the workspace's `ref` (see [*Commands*](commands.md)); since 1.10.0 `doctor` warns when a hook's registration starts a program that is not on `PATH` (see [*Commands*](commands.md)); since 1.11.0 a skill's files that a local Forge's git ignores are left out of `sync` and `import` (see *Upgrading*). A Forge declares the `schema:` it needs, from 1 to 18, each level opt-in and refused by an older craftar. Every command is in [*Commands*](commands.md), what each release changed is in *Upgrading*, and what 1.0.0 promises to keep stable is in [*Compatibility*](compatibility.md).
