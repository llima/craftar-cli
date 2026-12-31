# Forge layout

```
forge/
├── craftar.forge.yaml
├── ingredients/
│   ├── rules/<name>/{ingredient.yaml, rule.md}
│   ├── agents/<name>/{ingredient.yaml, agent.md}
│   ├── commands/<name>/{ingredient.yaml, command.md}
│   ├── skills/<name>/{ingredient.yaml, SKILL.md, …}
│   ├── scripts/<name>/{ingredient.yaml, <file>…}
│   ├── hooks/<name>/{ingredient.yaml, <file>…}
│   ├── mcp/<name>/ingredient.yaml           # server definition (its declared params rendered at schema 4)
│   ├── steerings/<name>/{ingredient.yaml, steering.md}   # Kiro-only, no Claude counterpart
│   └── services/<name>/{ingredient.yaml, compose.yaml, …}   # a Compose fragment and its files — no AI coder's; see Local services
├── recipes/<name>.yaml
└── profiles/<name>/
    ├── profile.yaml
    ├── ingredients/<type-plural>/<name>/…   # schema 8: this profile's own ingredients
    └── recipes/<name>.yaml                  # schema 8: this profile's own recipes
```

An ingredient's `as` and a script's or hook's `files` entries become part of the paths `sync` writes, so one that climbs out of its folder with `..` (`as: ../x`, `files: [../x.sh]`) fails the Forge load. A leading `/` anchors nothing (`/../x` is refused too). A spelling that stays inside (`./run.sh`, `a/../run.sh`) is kept as written.

`craftar.forge.yaml`:

```yaml
name: forge
schema: 2          # 1 (the default), 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17 or 18; 2 is required for section markers, 3 for integrations, 4 for params in an MCP server, 5 for agents-md.primary, 6 for target-scoped sections, 7 for the rules index, 8 for profile-local ingredients and recipes, 9 for params in metadata, 10 for sections in a recipe, 11 for section values held in files, 12 for a local that overrides a root base, 13 for a profile that extends a profile, 14 for list params, 15 for the native targets (`cursor`, `copilot`, `agent-skills`), 16 for `codex` and `antigravity`, 17 is still read but allows no target since 1.4.0 (it allowed `gemini`), 18 for `opencode` — each includes the ones below it
description: Craftar Forge — shared harness ingredients, recipes and client profiles.
```

`ingredient.yaml` (rule):

```yaml
type: rule
name: frontend-angular
inclusion: fileMatch                 # always | fileMatch | manual | auto  (Kiro steering modes)
fileMatchPattern: projects/acme-portal-front/**
targets: "*"                         # or [claude-code, kiro]
tags: []
origin: { workspace: acme-portal-workspace, path: .claude/rules/frontend-angular.md }
params:                              # optional: {{deploy.api}} in the body renders "acme-portal-api" unless a stronger layer sets it
  deploy.api: { default: acme-portal-api, description: The API repository }
```

The keys above are the whole vocabulary (`params` declares the ingredient's own parameters: each `default` is a string, number or boolean, and fills only this ingredient's placeholders): an `ingredient.yaml` with a key the schema does not declare (a typo such as `incluson`, or a field no command reads) fails to load, and the error names the file and every unknown key at once. The one exception is an MCP server, which is the tool's own configuration: `command`, `args`, `url`, `env` and `type` are checked, and every other key is kept and emitted as it is, in the order the Forge holds it.

`ingredient.yaml` (mcp):

```yaml
type: mcp
name: acme-docs
authEnv: [ACME_DOCS_TOKEN]           # names only, never a value
targets: "*"
tags: []
server:
  type: http
  url: https://mcp.acme.dev/docs
  headers: { X-Team: acme }          # not declared by Craftar: passed through to both MCP files
  timeout: 30
```

`authEnv` names the environment variables the server needs — names only, never a value. It is a declaration: below `schema: 4` the server is emitted exactly as written, and at 4 only the params it declares are rendered into it — see *Server params* (how the server receives the variable is yours to write: a `${NAME}` reference where the tool expands one, or nothing at all for a server that inherits the environment — Craftar never expands it). An item that is a token of a known format fails the load.

<a id="server-params"></a>**Server params.** In a Forge that declares `schema: 4`, an MCP ingredient can hold one server for every client and take the part that differs from a param it declares:

```yaml
# ingredients/mcp/idp/ingredient.yaml          # profiles/acme/profile.yaml
type: mcp                                       recipes: [base]        # base lists mcp/idp
name: idp                                       integrations:
params:                                           idp:
  integrations.idp.url: {}                          url: https://idp.example.com/mcp
server:
  type: http
  url: "{{integrations.idp.url}}"
```

(The block has no `kind` here, so it only gives the param. With `kind: generic` the Forge would also need a recipe `idp-generic`.) At schema 4 every **string value** of `server` — `url`, `command`, each item of `args`, each value of `env` and `headers`, any key the tool defines, at any depth — has `{{key}}` replaced **for the keys the ingredient declares in its own `params`**, with the value the layers give (the ingredient's default, recipe defaults, the profile's `integrations` and `params`, the workspace's `overrides.params`). Never a key (a server name, a variable name, a header name), never a number or a boolean; the result is always a string (`port: "{{port}}"` renders `"8080"`), and substituted text is not substituted again. `${NAME}` and a tool's own `{{ … }}` are left alone. Both `.mcp.json` and `.kiro/settings/mcp.json` get the same rendered server. Below `schema: 4` a server is written exactly as the Forge holds it, braces included, with no warning. Schema 4 includes 3 and 2: a Forge that moves from 2 to 4 also gets its `integrations` blocks read.

What `sync` does with a `{{key}}` in a server, at schema 4:

| The key is | Result |
|---|---|
| declared by the ingredient, and some layer gives it a value | substituted |
| declared, with no value in any layer | left as written, and **the sync is refused** — a server is a file `sync` writes, so this is the unset declared-parameter refusal (`sync`, `sync --check`, `status`, `diff --exit-code` exit 1) |
| not declared by the ingredient, while some layer gives the key a value | left as written, with one warning per ingredient and key: `mcp/idp: server cites {{org}}, which has a value but is not declared in the ingredient's params — left verbatim` |
| not declared, and no layer gives it a value | left as written, silently: braces that belong to the tool |

<a id="the-credential-check"></a>**The credential check.** `.mcp.json` is generated and committed, and a param's value can come from any hand-written layer — the gitignored `craftar.local.yaml` among them. This is not the check on a `forge:` URL (see [*Remote Forge*](remote-forge-and-ci.md#remote-forge)): the two read a URL by different rules. So at schema 4 every **substituted** value of every server a target writes is checked before a plan is returned:

- a URL with credentials (`url-credentials`), as the whole value or inside it, or a token of a known format (its kind, such as `github-token`) **fails the plan**: `sync` (also `--check` and `--dry-run`), `status`, `diff`, `ls` and `explain` exit 1 and write nothing, the `drift` commands fail the same way, `add recipe`, `remove recipe` and `init` refuse before they write, `doctor` reports it under `plan`, `craftar workspaces` and `forge impact` show `error`;
- a high-entropy value under `env` or `args` (`high-entropy-value`) **warns**, and the plan stands — organisation and project names in `args` can look like one. (A warning fails `doctor --strict`.)

The message names the ingredient, the field and the kind — `mcp/idp: the value rendered into server.headers.Authorization looks like a credential (github-token) — …` — and never the value. The way out is to keep the secret out of a param: have the server read it from the environment, and declare the variable in `authEnv` so `doctor` and the example settings file name it. A URL whose userinfo is made only of `${NAME}` references, such as `https://${IDP_USER}:${IDP_TOKEN}@idp.example.com/`, is let through. `doctor`'s `mcp-env` checks the names it finds in the rendered server's `env` and in `authEnv`; it reads no other field.

The check narrows the road; it does not close it. **Still passes, though it is a secret:** a token of an unknown format (outside `env` and `args` nothing looks for it; inside them it can only warn, and only when the whole value is letters, digits and `+ / = _ -`) — so `Bearer <token>`, `KEY: <token>` and a `…;Password=…` connection string pass when the token's format is not a known one; a secret in a URL's path or query (`https://idp.example.com/mcp?api_key=<token>`); a URL userinfo holding `/`, `?`, `#`, a quote, `,` or `;`, or white space other than a tab or a line break directly before the `@` — so a token followed by a space (`https://<token> @host/`) passes, and so does a tab inside the userinfo; a quote, `,` or `;` directly after the `://`; a user-only token whose scheme is broken by a space (`ht<SPACE>tps://<token>@host/` — it no longer reads as `http(s)`; with a password it is still refused; a tab or a line break inside the scheme or its `://` is read past since 0.32.1); credentials with no `://` (`user:<secret>@host`); a user-only token on a scheme that is not `http(s)`, `ws(s)` or `<x>+` one of them (`ssh://<token>@host/`); anything that is neither a URL with a userinfo nor a token of a known format. Since 0.56.0 `doctor`'s `mcp-env` no longer reads a value a param was substituted into (the whole value, a `${NAME}` the Forge wrote beside the placeholder included), so a param value written as `${<something>}` under `env` is no longer printed as the name of a variable it expects. **Refused, though it is not a secret:** a URL on `http(s)`, `ws(s)` or `<x>+` one of them with a user and no password (`https://acme@dev.azure.com/acme/Portal`); a userinfo that is not made only of plain references — a literal mixed with one (`postgres://acme:${DB_PASS}@db.example.com/app`; write `${DB_USER}:${DB_PASS}`) or a reference with a default (`https://${A:-x}@host/`); a URL with no path followed, with none of `/ ? #`, white space, a quote, `,` or `;` between, by text holding an `@` (`https://a.example.com&cc=ops@example.com`); a URL on any scheme but `file` written with an empty authority — extra `/`, `\` or white space after the `://` — when what follows then reads as a userinfo (`sqlite:///a:b@c.db`; on `http(s)`, `ws(s)` or `<x>+` one of them an `@` alone is enough: `https:///ops@example.com`; in prose, `see :// a:b@c`); a URL with no path, query or fragment followed by a tab or by line breaks — a blank line between too — and then an `@` (`https://registry.npmjs.org`, then `@acme/pkg` on the next line; a markdown link or an unquoted CSS `url(…)` followed by a line that starts with `@`), since a tab, a line feed or a carriage return directly before an `@` is read past — on a scheme that is not `http(s)`, `ws(s)` or `<x>+` one of them, only when the text before the `@` holds a `:`, such as a port; a standalone run of 52 lowercase letters and digits that holds a digit. The only way round a refusal is to keep the value out of a param: write it literally in the ingredient, or have the server read the environment. A literal the Forge author wrote in a server, with no placeholder in it, is **not** checked, at any schema: it is emitted as written, and `craftar import`'s scan stays the guard on what enters a Forge.

**Hook registration.** A hook ingredient writes its files under `.claude/hooks/` and nothing else. What makes Claude Code run one — an entry under `hooks.<Event>[]` with a `matcher` and a `command` — is written by hand, into a settings file. A hook's `ingredient.yaml` can declare a `registration` to have `sync` write that entry into `.claude/settings.craftar.example.json`, beside `env`:

```yaml
# ingredients/hooks/guard-path/ingredient.yaml
type: hook
name: guard-path
files: [guard-path.py]
params:
  hooks.python:
    default: python3        # Linux and macOS; Windows overrides it below
registration:
  - event: PreToolUse
    matcher: "Bash|PowerShell"
    command: "{{hooks.python}}"
    args: ["${CLAUDE_PROJECT_DIR}/.claude/hooks/guard-path.py"]
    timeout: 10
```

On a Windows machine, in `craftar.local.yaml` (personal, gitignored):

```yaml
overrides:
  params:
    hooks.python: python      # python.exe on Windows
```

The user runs `npx craftar@<version> settings apply`, which merges the `hooks` block into `.claude/settings.json`, or copies it there (or into `~/.claude/settings.json`) by hand; `sync`, `diff` and `doctor` tell them when it changes.

Since 1.3.0 the same registration also reaches the `codex` and `antigravity` targets, when the workspace names them: `.codex/hooks.json` and `.agents/hooks.json` (see [*Targets*](targets.md)). Neither has an argv form, so an entry with `args` — as in the example above — is skipped there with a warning, and neither is documented to set `${CLAUDE_PROJECT_DIR}`, which is warned too: a hook meant for several targets writes its interpreter and script in `command` alone (`command: "python3 .claude/hooks/guard-path.py"`). The hook's files are still written by `claude-code` only.

| Field | Required | Shape | Written as |
|---|---|---|---|
| `event` | yes | `^[A-Z][A-Za-z]*$`, at most 64 characters | the key under `hooks` |
| `matcher` | no | a non-empty string, at most 512 characters | the group's `matcher`; omitted when absent |
| `command` | yes | a non-empty string, at most 1024 characters | the handler's `command` |
| `args` | no | a list of strings, at most 64, each at most 1024 characters | the handler's `args` — exec form |
| `timeout` | no | an integer from 1 to 3600 | the handler's `timeout` (seconds) |
| `shell` | no | `bash` or `powershell`; refused with `args` | the handler's `shell` — shell form |

A `{{key}}` in `command`, `args` or `matcher` is replaced **only for keys the hook ingredient declares in its own `params`**, as for an MCP server — a declared key with no value refuses the sync, an undeclared key a layer values warns, and `${…}` is left for Claude Code. A substituted value is checked for credentials and known token patterns. A literal token in a registration fails the Forge load.

**The example file in a repository.** A per-machine value (the interpreter) makes the file differ between machines. Two choices: keep it out of the repository (`.gitignore`, and list it under `mayBeIgnored` in `craftar.yaml`, or `sync` warns and `doctor --strict` exits 1), or give the param a shared default every machine keeps. craftar picks neither and writes no `.gitignore`.

**Sections.** A body (its **body files**: the `file` of a rule, agent, command or steering — `rule.md` etc. by default; `SKILL.md` of a file-layout skill; every `.md`, `.txt`, `.json`, `.yaml` or `.yml` file of a dir-layout skill; the text files listed in `files` of a script or hook — a body file stays inside the ingredient directory; one declared outside it, or behind a symlinked directory, or spelled differently from the file on disk (letter case, on a case-insensitive file system), fails `sync`, `status`, `diff`, `explain` and `ls`, naming it) can hold blocks a profile or a workspace replaces. A file no target emits (a `notes.md` beside `rule.md`) is ignored — for sections and for `{{param}}` citations alike; a file a target emits but does not render as text is copied (see below). A block sits between two marker lines, and its content is the default:

```markdown
Dispatch reviewers after every commit.

<!-- craftar:section flavors -->
| Repo | Reviewer |
|---|---|
| `acme-api` | backend-reviewer |
<!-- /craftar:section -->

Never edit what a reviewer reads.
```

A marker is a whole line starting at column 0, with single spaces (trailing spaces or tabs are tolerated). Sections do not nest, a name is declared once per ingredient, and a line that looks almost like a marker is an error. An indented marker is plain text — indent it to show the syntax in a rule. The parser is line-based and not Markdown-aware, so a column-0 marker inside a fenced block is still a marker. Markers are read only in body files; in a file a target emits but does not render as text (a skill's `.sh`, an image) they are copied as they are, with a warning; in a file no target emits they are ignored. Agent and command frontmatter lives in `ingredient.yaml` and is never expanded; a rule's or skill's frontmatter is part of its body file, so a column-0 marker there is read like any other. A Forge whose bodies hold a marker must declare `schema: 2` or higher in `craftar.forge.yaml` (`3` includes it), so that craftar 0.6.2 and older refuse it instead of emitting the markers; `import` sets it to 2 when it relies on markers and the manifest is below 2. A section can also be extracted from a variant with `forge unify` (`take: section`), not only added by hand and re-imported.

**A section for some targets only.** In a Forge that declares `schema: 6` (which includes 5 and below), an opening marker can name the targets that receive the block: `<!-- craftar:section <name> targets=<target>[,<target>…] -->`, the targets among `claude-code`, `kiro` and `agents-md` — and, in a Forge at `schema: 15`, `cursor`, `copilot` and `agent-skills`, at `schema: 16`, `codex` and `antigravity`, and at `schema: 18`, `opencode` — comma-separated with no space, each once. A target the marker names gets the section as any other — the workspace's value, else the profile's, else the default; a target it does not name gets nothing of it, whatever a profile or the workspace sets; a marker with no `targets=` is read as before, for every target. Where a section is left out, the texts around it join, and when the line before it and the line after it are both blank, one of the two blank lines goes with it. A `targets=` that is empty, names an unknown target, repeats one or ends with a comma fails the plan, naming the file, the line and the section, never the value; below `schema: 6` the attribute is not read and the line fails the plan as a near miss, saying the Forge must declare `schema: 6`. A `service` file is written for no target, so a section there with `targets=` fails the plan. A section that reaches no target writing its ingredient — `targets=kiro` in a rule whose `targets` is `[claude-code]`, or a section for `claude-code` in a rule `agents-md.primary` writes to `AGENTS.md` alone, or `targets=cursor` in an always-on rule left to `AGENTS.md` because `agents-md` is among the workspace's targets — is a warning, so whether it warns can depend on the workspace's targets. `import` and `drift promote` infer a value only for a section the source file's target receives (`claude-code` for `.claude/`, `kiro` for a rule taken with `--prefer-kiro`). A variant `import` or `drift promote` makes from one target's file holds that target's text only: a section for other targets is left out of it — `import` says which, `drift promote` lists every section of the base among those it flattened — and `import` also says when a section for that target, but not for all, is kept in it as plain text, which every other target the workspace writes it to then receives. `forge unify` refuses a merge that changes a section's targets, and the marker `take: section` writes never holds `targets=` — add it by hand.

Profile `profile.yaml`, with section values keyed by `<type>/<name>` (the output name: a variant's values are its base's), then by section name:

```yaml
name: globex
recipes: [base]
targets: [claude-code, kiro]
params: {}
sections:
  rule/review-posture:
    flavors: |
      | Repo | Reviewer |
      |---|---|
      | `globex-api` | backend-reviewer |
  rule/repo-discovery:
    desktop-client: ""               # empty: the section renders nothing for globex
```

A value is a string. It replaces the section's lines; a value without a final newline gets one, and `""` empties the section. The blank lines around the markers stay when a section is emptied, so put a separating blank line inside the section when an emptied section should leave none extra. A value may cite `{{param}}`: sections are expanded before params are substituted.

**The rules index placeholder.** In a Forge that declares `schema: 7` (which includes 6 and below), a line of a rule or steering body that holds `{{craftar.rules.index}}` alone is replaced by `sync` with the list of the rules the profile resolves, as each target names them (see [*Targets*](targets.md)): up to three groups — `Always on:`, `Scoped:`, `On request:` — each present only when it holds a rule, one line per rule, `- <ref> — <description>`, a scoped rule adding `` (applies to `<glob>`) `` from its `fileMatchPattern`, and `- (no rules)` when nothing is listed. The description is the rule's `description`, folded to one line; a rule with none is listed by its reference alone and the plan warns once, `craftar.rules.index: no description for rule <a>, <b> — listed by name only`; a description holding `<!-- craftar:` fails the plan. The placeholder anywhere else — not alone on its line, in an agent, a command or a skill, in a description or a raw frontmatter, in a script, a hook or a service — is left as written and warned, naming each file; an MCP server's and a hook `registration`'s are left silently. Below `schema: 7` it is left as written and warned too (`{{craftar.rules.index}} needs a Forge at schema: 7 — left as written in <ref> (<file>), …`), so `doctor --strict` exits 1 there. `craftar.rules.index` is generated, never a parameter: at `schema: 7` a value a recipe, the profile, the workspace or an ingredient gives it is ignored with a warning that does not print it, and a declaration of it never refuses a sync. Every key starting with `craftar.` is reserved, at every schema: `forge unify` never extracts into one and `import` never infers one.

**Profile-local ingredients and recipes.** In a Forge that declares `schema: 8` (which includes 7 and below), a profile's folder may hold its own `ingredients/<type-plural>/<name>/` and `recipes/<name>.yaml`, with the root's schemas. Only that profile sees them: its view is its locals over the root, so its `recipes`, `integrations` and a workspace's `recipes.add` may name a local recipe, a local recipe may extend and cite the root, and a local renders exactly as the same ingredient would at the root — `craftar.lock` records no new key. A local is read against its profile's folder, so a link out of that folder, into another profile's or the root's, is refused. The load fails, naming the files and never a value, on: a local with the ref of a root ingredient or of its own profile's root variant (L1); a local recipe with a root recipe's name (L2); a root recipe that cites or extends a local (L3); any recipe — used or not — that cites or extends what does not exist, another profile's local included (L4); an `extends` cycle (L5); a local whose name holds `--` or that declares `as` (L6); a folder of locals with no `profile.yaml`, or whose name is not its profile's `name` (L7); a linked `ingredients`, `recipes`, `sections` or type folder (L8); two locals of one profile with one ref or one recipe name, compared without case (L9). Two profiles may each hold a local of the same name. Such a load error stops every workspace of the Forge; `doctor`, `workspaces` and `craftar ui` show its first finding and how many follow. Below `schema: 8` the folders are not read, and a workspace whose profile holds one says `profiles/<p>/ingredients: ignored below schema 8`. At `schema: 8`, a directory skill's text file that Kiro copies as bytes (a `.sh`, a `.py`…) has its sections expanded for `claude-code`, while Kiro keeps the bytes, with a warning, in a workspace that writes `kiro`, when the file holds a section or a parameter the ingredient declares or a layer sets. `craftar forge localize` moves a root ingredient only one profile resolves into that profile's folder, with the root recipes that cite it, and `craftar forge share` moves a local back to the root, each proved to change no byte any profile or registered workspace plans; `craftar import --local=auto|always` writes a profile's new sources there and wires them into the recipe `<p>-local`; and `craftar drift promote` edits a local in place (see [*Commands*](commands.md)).

**A local that overrides a root base** (`schema: 12`, which includes 11 and below). A profile's local may carry the ref of a root **base** (an ingredient with no `as`): it is that profile's *override*. In its view the local replaces the root base wherever a recipe it resolves cites the ref — root or local — so its recipes, its `AGENTS.md` order and its file names stay; every other profile sees the root. L1 still refuses a local with the ref of a root variant (one that declares `as`) and a local `<name>` beside its own profile's root `<name>--<p>`, and L6 is unchanged. A profile that resolves its override and also a root variant whose `as` names the same output refuses its sync, as a declared parameter with no value does, naming both refs. `craftar forge localize <name>--<p>` turns the profile's own variant whose base is at the root into its override (moving no recipe, rewiring in place the recipes that cite the variant), `craftar forge promote <base> --variant <ref>` makes a variant several profiles share the base, and `craftar forge share` refuses an override. `explain` names the root base an override stands over (`source  profile <p> (<dir>), over <root dir>`); with a profile's context the catalogue lists its view — the override in place of the root row, marked `(local to <p>, overrides the root)` — and with `--forge` alone both rows, each `ingredients --json` row gaining `overrides` (the root folder an override stands over, else `null`). `forge promote` and `forge unify` on a root base a profile overrides warn that the profile does not change. `craftar import --local=always` writes a source that differs from a root base as the profile's override, which the root recipes already reach. A section key is `<type>/<output name>`, so a section value a root recipe the profile resolves gives to the root base (*Sections in a recipe*) reaches the override too, as it reached the variant `<name>--<p>` an override replaces: an override that declares the section renders that value, and one that does not keeps its text while the plan warns `recipe <r> sets section <s> of <ref>, which has no such marker` (so `doctor --strict` exits 1); the profile's own `sections` win over the recipe's. Below `schema: 12` an override fails the load (L1), as before.

<a id="docs-block"></a>**Docs block.** A profile's `docs` block declares how its workspaces' `docs/` is laid out, for `craftar docs validate`:

```yaml
# profiles/acme/profile.yaml
docs:
  categories:
    - path: architecture
      frontmatter: [title, date, status]   # top-level keys each file must hold, non-empty
    - path: specs
    - path: tech-debt
      name: dated                          # YYYY-MM-DD-<kebab-case>.md, a real date
    - path: plans
      frontmatter: [title, {status: [active, shipped, superseded]}]   # status must be one of these
      paths:
        spec: {base: workspace, sentinel: none}   # spec, when present, names a file that exists, or is none
  uncovered: error                         # a file under docs/ no category covers is a finding (default: ignore)
  related: resolve                         # off (default) | resolve | symmetric
  relatedBase: workspace                   # file (default): related: entries from the file's folder | workspace: from the root
  cited:                                   # opt-in: workspace paths cited in .claude/ must exist
    roots: [docs, .claude, local-stack]
    exempt: [.claude/settings.craftar.example.json]
```

A category's `path` is a relative POSIX path under `docs/` (segments of letters, digits and `. _ @ + -`, no `.` or `..`); the longest matching one covers a file, a `README.md` is exempt from `frontmatter` and `name`, and `docs/README.md` itself — the root index, that exact path — is never `uncovered`. A `frontmatter` entry is a key name or a key mapped to a list of values: the key is then required, its value a string from the list (exact, with case), and the fix names the declared values — values are names, as key names are. `paths` declares a frontmatter key that holds a workspace path: `base` (`file` or `workspace`, required) is where it is resolved from, a `sentinel` value is accepted as is, an empty value is left to `frontmatter`, and the path is never followed through a link nor out of the workspace; a key cannot have both a value list and a `paths` entry. With `relatedBase: workspace` every `related:` entry is read from the workspace root; a leading `/` means the root under either base. `cited` reads the `.md` files under `.claude/` — prose, code spans and `<code>` elements, never fences, `<pre>`, comments, frontmatter or links — for a run of path characters that starts with one of `roots` followed by `/` and ends in `.md`, `.yaml`, `.yml`, `.json`, `.sh`, `.ps1`, `.ts`, `.js`, `.mjs`, `.txt` or `.toml`; a word holding `<`, `>`, `*`, `{`, `}`, `$`, `…`, `...` or `://` is a placeholder, a glob or a URL and is left alone, and `exempt` lists exact paths never reported. A cited path that does not exist or whose case differs is an `error` unless git ignores it (asked only for those); one reached through a link is a `warn`; when git cannot say, none is reported and one `warn` says so. `name` is a closed vocabulary — `any` or `dated` — never a pattern. `related:` entries are read in files under `docs/`, resolved from the file holding them under `relatedBase: file` (the default), from the workspace root under `relatedBase: workspace`; `symmetric` also asks each target under `docs/` to list the file back. Frontmatter is read strictly here: a block YAML refuses is one finding, worded by its error code and position. The key is not validated at load — a block in another shape never stops `sync` — and is read by `craftar docs validate` alone; a refused block is one `policy` line, `docs block: <position> — <rule>`, naming no value. An older craftar ignores the key, so no `schema:` is needed.

**Params in metadata.** In a Forge that declares `schema: 9` (which includes 8 and below), `sync` renders `{{key}}` in these fields of `ingredient.yaml`, with the map a body gets (any key a layer sets, an ingredient's own declared defaults under them): a rule's `frontmatterRaw` (its `paths:`), `fileMatchPattern` (each element of a list) and `description` (which reaches the rules index); an agent's `frontmatterRaw` and `description`; a command's `frontmatterRaw`, `description` and `argumentHint`. Every other field — `tools`, `allowedTools`, `model`, `resources`, `targets`, `as`, `name`, a skill's or a steering's `description` — keeps its literal text, with no warning, as below the gate. A citation there counts as a body's — in any of these fields, also one no target of the workspace writes (a rule's `description` with no rules index, an agent's typed `description` beside its raw block): a declared key with no value cited only in metadata refuses the sync, on every surface that decides it. The plan fails, naming the ingredient, the field and the key and never the value, when a substituted value would break the file it lands in: a line break, `: `, ` #` or a final `:` in a raw block or in an agent's or a command's `description` or `argumentHint` — which are checked as the one line the emitter writes — or a `: ` or ` #` the value forms with the text beside the placeholder; a quote in a raw block, or a backslash inside one of its double-quoted values; a value that starts with one of `" ' [ ] { } , * & ! | > % @ # `` ` `` or with `- ` or `? ` where the placeholder opens an unquoted scalar once the text beside it is rendered, leading spaces skipped, and a flow indicator (`, [ ] { }`) inside a flow collection (`*` is let through at the start of a `paths:` block value or item, not of a flow element) — a tab counts as a space throughout; in a raw block, a citation under the top-level `tools`, `allowed-tools` or `model`, where a key is written or on a flow-mapping line, and, in a block strict YAML reads, any value that, once rendered, changes which keys the block holds or what its `tools`, `allowed-tools` or `model` read, however it is spelled (an alias, a merge key, an explicit key), or leaves the block unreadable — a block holding an unquoted `**` is read by lines, where only the line checks hold; a line break in, or an empty render of, `fileMatchPattern`. The test reads each line as a one-line scalar, so inside a `|` or `>` block it also refuses a value holding `: ` or ` #`. A literal in the Forge is never tested. At the gate `forge diff` adds an entry per differing field, `ingredient.yaml#<field>` — a raw block by lines, a list pattern by element, a field on one side only against nothing — with the same suggested classes; `forge variants`' distance leaves them out (a real file spelled so, which the plan refuses, still counts there). `forge unify` takes `take: base`, `take: variant` or `take: param` on such an entry (`take: section` is refused), writes the base's `ingredient.yaml` once with the declarations, and proves the new metadata renders without breaking a file under every profile that resolves the base or the variant before its first write (a workspace's `overrides.params` is not proved: such a workspace's next `sync` refuses instead, and the impact pass names it); a field the plan names and leaves at `keep` counts as an undecided hunk. A real file of an ingredient named `ingredient.yaml#<field>` fails the plan and `forge diff` at the gate. `import` compares a base's metadata as `sync` renders it and infers no value from metadata; `drift promote` refuses a hand edit that changes a field the Forge renders from a parameter, and `drift show` gives it the reason `metadata renders a parameter`. A `{{craftar.rules.index}}` in a metadata field is left as written. Below `schema: 9` no field is read for placeholders. Every craftar before the one that reads it refuses a `schema: 9` Forge.

<a id="sections-in-a-recipe"></a>**Sections in a recipe.** In a Forge that declares `schema: 10` (which includes 9 and below), a recipe may hold `sections`, the shape a profile's take (`<type>/<name>` → section name → text). Weakest → strongest, a section's value comes from the body's default → each recipe the profile resolves, in application order (a recipe's `extends` before it, the last one that sets a section winning) → the profile → `craftar.yaml` → `craftar.local.yaml`, merged per section. A recipe's section applies to any ingredient the profile resolves, not only to the ones that recipe lists, so a recipe an `integrations` block selects can carry the text its executor needs:

```yaml
# recipes/executor-kiro.yaml — selected by integrations.executor.kind: kiro
name: executor-kiro
sections:
  command/open-pr:
    execution: "Run the checks through Kiro.\n"
```

A profile that does not resolve the recipe gets the body's default. A key that names no ingredient in the Forge is warned, naming the recipe. `craftar explain` names the layer (`execution (recipe executor-kiro)`), and at `schema: 10` the `explain` tool of `craftar mcp` gives a section's `layer` as `{"recipe": "<name>"}` or `{"profile": "<name>"}`. `import` and `drift promote` render a base with the recipes' sections, resolved as `sync` resolves them (the workspace's `recipes.add` and `recipes.remove` included), and do not write into the profile a value equal to what the recipes give where the profile sets none; a split of a shared recipe into an owned one (`<recipe>--<profile>`) keeps the shared recipe's `sections`. Where the importing profile does not resolve and a recipe it sees holds sections, `import` refuses with the Forge untouched. No command edits a recipe's `sections`, and `forge unify` refuses a `take: param` whose key a recipe's section value already cites (`unify: recipe <r> section <s> of <key> already uses {{k}}`, or `… also uses {{k}} under profile <p> — its text would change`). Below `schema: 10` a recipe that holds `sections` — at the root or in a profile's folder — fails the load: `<recipe file>: sections in a recipe needs schema: 10 in craftar.forge.yaml`.

**List params.** In a Forge that declares `schema: 14` (which includes 13 and below), an ingredient's or a recipe's `params.<key>` may say `type: list`; its `default`, a profile's `params.<key>` and a workspace's `overrides.params.<key>` are then a YAML list of strings, the strongest layer's list replacing the others whole. A list key is cited with one filter, each writing a complete literal so an empty list stays valid:

| Filter | Items `A`, `B` | Empty | Quoting |
|---|---|---|---|
| `{{ key \| py }}` | `["A", "B"]` | `[]` | `\` and `"` escaped |
| `{{ key \| ps }}` | `@('A', 'B')` | `@()` | `'`, `‘`, `’`, `‚`, `‛` each doubled |
| `{{ key \| sh }}` | `'A' 'B'` | *(nothing)* | `'` → `'\''` |
| `{{ key \| json }}` | `["A","B"]` | `[]` | JSON |
| `{{ key \| join: ", " }}` | `A, B` | *(nothing)* | none — the separator takes `\"`, `\\`, `\n`, `\t` and no brace |
| `- {{ key \| yaml-items }}`, alone on its line | one `- "<item>"` line per item, each with the line's own ending | the line removed | JSON strings |

An item holding a line break or another control character fails the plan with every filter but `json`, naming the ingredient, the file, the line, the key and the item's index — never the item. A list key cited with no filter (`{{ key }}`), with a filter craftar does not have, or with a malformed one, fails the plan the same way; a `{{ a | b }}` whose key is not a list key is left as written, so an Angular `{{ value | date: 'short' }}` keeps every byte. A value that is not a list, an item that is not a string, and a key one ingredient or recipe declares `type: list` and another declares without, fail the plan, naming the key, the layer and the index. A YAML list given to a key nothing declares a list renders as before (`a,b`) and is warned, naming the layer. `join` quotes nothing, by design: inside code — a script, a command line — use a named format, which quotes every item; the quoting corrects quoting, it does not make a value trustworthy. In metadata (*Params in metadata*) only `join` (tested by spec 50's checks as one value) and `yaml-items` are accepted — `yaml-items` alone after `- ` in a raw block, never under `tools`, `allowed-tools` or `model`, refused when its list is empty under `paths:` (Claude Code may load such a rule always), or as a whole element of a list `fileMatchPattern`, which splices one element per item. A list key in an MCP `server` or a hook's `registration` fails the plan. `import` renders a base's list keys with the profile's lists and infers no list; `forge unify` refuses a `take: param` onto a list key (P21); `drift show` gives a file whose ingredient cites a list key `promote: no (cites a list param)`, and `drift promote` refuses it (D25). Below `schema: 14` a filtered placeholder is left as written, and a `type: list` declaration fails the load, naming the file and `schema: 14`. Every craftar before the one that reads it refuses a `schema: 14` Forge.

**Section values held in files.** In a Forge that declares `schema: 11` (which includes 10 and below), a section value in a `profile.yaml` may be `{ file: <path> }` in place of a string — no other key — and the value is that file's text:

```yaml
sections:
  rule/review-posture:
    tone: "Short paragraphs.\n"
    checklist: { file: sections/rule/review-posture/checklist.md }
```

The path is relative to the folder that holds the `profile.yaml` (`profiles/<folder>/`), starts with `sections/`, ends with `.md` and has segments of letters, digits, `.`, `_` and `-` that do not start with `.` — so no `..`, no absolute path, no backslash — and no segment Windows cannot hold (a device name such as `con.md`, or one ending in `.`). The file is read once, at load, against that folder: a leading byte-order mark is dropped and nothing else changes, so a file renders the bytes the same string renders (CRLF and a missing final newline included; an empty file empties the section). The load fails, naming the `profile.yaml`, the key and the section and never a value or a file's content, on a path out of that rule, a missing file, one reached through a symbolic link out of the folder (or into `.git`, or leading nowhere), anything not a regular file, a file that is not valid UTF-8, and two values naming one file (compared without case). A file under the folder's `sections/` that no value names is warned, `profiles/<folder>/sections/<path>: no section value names this file`, so `doctor --strict` exits 1. A workspace's `overrides.sections` (`craftar.yaml`, `craftar.local.yaml`) stays strings only. `explain` names the file on its `sections` line (`checklist (profile acme, sections/rule/review-posture/checklist.md)`); the `explain` tool of `craftar mcp` gains no key. `drift promote` and `import`, writing a new value for a section the profile holds in a file, write that file whole, LF with no byte-order mark, and leave `profile.yaml` as it is; a value the profile does not hold yet is written into `profile.yaml` as a string, as before, and no writer turns a string into a file or a file into a string — `craftar forge sections extract` is the one way to move values to files. Below `schema: 11` a `{ file: }` value fails the load, `… a section value held in a file needs schema: 11 in craftar.forge.yaml`, and the folder's `sections/` is not read. Every craftar before the one that reads it refuses a `schema: 11` Forge. A recipe's `sections` take `{ file: }` the same way, at the same schema, relative to the folder that holds the recipe file — `recipes/` for a root recipe (`recipes/sections/…`), `profiles/<p>/recipes/` for a profile's own — with the same refusals, the recipe file named in place of the `profile.yaml`; `explain` names the file inside the recipe layer's parenthesis (`execution (recipe executor-kiro, sections/command/open-pr/execution.md)`), and no unnamed-file warning is given for a recipe's folder. `craftar forge localize` refuses to move a recipe that holds such a value, since its path would no longer resolve, and `import`, splitting a shared recipe into an owned one beside it, carries the value as its `{ file: }` (a shared recipe that is a profile's local, whose owned recipe lands at the root, has the value carried as its text).

<a id="profiles-that-extend-a-profile"></a>**Profiles that extend a profile.** In a Forge that declares `schema: 13` (which includes 12 and below), a profile may say `extends: <parent>`, and the parent says `abstract: true`: a client with several workspaces writes once, in the parent, what its profiles share — `params`, `sections`, `integrations`, `recipes` and the locals in `profiles/<parent>/` — and each child writes only what differs:

```yaml
# profiles/acme/profile.yaml
name: acme
abstract: true
recipes: [base, acme-base]          # acme-base may be a local recipe of acme's folder
params: {ticket.prefix: ACME}
integrations: {executor: {kind: kiro}}
---
# profiles/acme-portal/profile.yaml
name: acme-portal
extends: acme
recipes: [stack-angular]
targets: [claude-code, kiro]
```

A child resolves as its family: weakest → strongest, a param comes from the ingredient's declared default → the recipes' defaults → the farthest parent → … → the child → `craftar.yaml` → `craftar.local.yaml`, each profile's own `params` over its own `integrations` scalars, so a child's `integrations` value beats a parent's explicit param; a section from the body's default → the recipes → the parents → the child → the workspace. `params` and `sections` merge by key; an `integrations` slot the child writes replaces the parent's whole, so a child that changes a `kind` inherits nothing of the other kind's block (a parent's explicit `params` entry of that key still reaches it); `recipes` are the parent's list then the child's, a duplicate kept at its first place (a child cannot drop a parent's recipe — a workspace can, with `recipes.remove`); `targets`, `repos`, `templates` and `docs` are the nearest written one, read from what the YAML holds, so a child that writes no `targets` inherits its parent's; the other blocks merge by key; `name`, `description`, `abstract` and `extends` are never inherited. A parent may extend another abstract profile. A child sees its own locals, then its parents', then the root's; a sibling and another client see none of them. A parent's local that overrides a root base (`schema: 12`) is the override of every profile that extends it: the children write it, refuse a sync that also resolves a root variant of its name, and the Forge writers' warning on that base names them. The load fails, in the one error with L1–L9: `extends` naming no profile (E1) or one that is not abstract (E2), an `extends` cycle (E3), a child's local or local recipe with the name of a parent's (L1′, L2′), and a parent's local recipe that cites or extends what only a child holds (L3′). An abstract profile is no workspace's: `profile:` in `craftar.yaml`, `init --profile`, `import --profile` and `init --new-profile --like` refuse it (`profile acme is abstract — a workspace uses a profile that extends it: …`, after `import: ` for `import`; `--like` says `start from a profile that extends it, or write extends: acme in the new profile by hand`; `--like` a child copies the child's own lists only and says so, `acme-portal extends acme — <new> gets none of acme's recipes, values or locals; write extends: acme in it by hand for them`), the interactive `init` does not offer it, and the Forge writers prove their edits through its children. `explain` names the parent that gave a value or holds a local (`ticket.prefix (profile acme)`, `source      profile acme (profiles/acme/ingredients/rules/house)`), and the catalogue lists a parent's locals under their owner (`(local to acme)`, `"profile": "acme"`) — with `--profile acme` it lists the parent's view and warns `profile acme is abstract — no workspace uses it, so nothing is marked as in use`; a refused `templates` block a child inherits names the parent's `profile.yaml`; `ingredients --profile <another client>` lists none. **No command writes a parent**: `import`, `drift promote` and `forge unify take: param | section` write the child's `profile.yaml` only — `import` and `drift promote` never a value its family or its recipes already give, while `forge unify` compares with the child's own `params` and `sections` only (a param a parent sets to another value is refused; a section is proved against the child's values alone); `forge unify` refuses an abstract `--profile`, and `--prune-recipes` keeps a recipe an abstract profile lists; `forge promote` refuses a recipe a child reaches only through a parent's list; `import` reuses a source equal to a parent's local and refuses one that differs, under every `--local`, and refuses, the Forge untouched, a source whose variant or local would write the same file as what a parent's recipe brings, base or root variant (the two would sit side by side) — an unchanged re-import included when the parent brings a root variant; `drift promote` and `forge promote` refuse to edit or fork a recipe a parent reaches — listed, selected by its `integrations` block, or extended — whether the child lists it too or not; `drift promote` refuses a hand edit of a file from a parent's local (D24), a value edit included, and `drift show` gives such a file `promotable: false` (`local to acme, which this profile extends`); it also refuses a variant a parent's local recipe would leave naming the base. `forge localize <ref> --profile <parent>` moves a root ingredient only the parent's children resolve into the parent's folder, and `forge share` moves a parent's local back. A parent's `{ file: }` section values are relative to the parent's folder, and a file under a parent's `sections/` that no value names is warned in every child's plan (so `doctor --strict` exits 1 there). Moving the values both children wrote into their parent is a hand edit: `sync --check` in each workspace and `forge impact` prove it renders the same. Below `schema: 13` a `profile.yaml` that holds `extends` or `abstract` fails the load, `profiles/<folder>/profile.yaml: extends in a profile needs schema: 13 in craftar.forge.yaml` (`abstract in a profile …` for a file that holds only `abstract`).

<a id="repositories"></a>**Repositories.** A profile's `repos` lists the client's repositories, for `craftar init --clone` and `craftar repos`:

```yaml
# profiles/acme/profile.yaml
repos:
  - name: portal-api
    url: https://git.example.com/acme/portal-api.git
  - name: portal-web
    url: git@git.example.com:acme/portal-web.git
    path: apps/portal-web            # optional, default: the name — relative to the workspace
    ref: release                     # optional: a branch or a tag
```

`name` is letters, digits, `.`, `_` and `-`, starting with a letter or a digit, not ending in `.`, not a Windows device name, and unique without case. `url` is an `https://`, `ssh://` or `user@host:path` URL made of `A-Z a-z 0-9 . _ ~ : / @ + -` only, its first character after `://` (or its first character, in the `user@host:path` form), its host and (in that form) its path each starting with a letter or a digit, and without credentials — let git authenticate. `path` is `/`-separated segments that each follow `name`'s rule (so no dot-folder), has a first segment that is none of `AGENTS.md`, `craftar.yaml`, `craftar.local.yaml` and `craftar.lock` (compared without case), and no two entries share or nest a destination (compared without case). `ref` is a branch or a tag, never a commit id. No other key. The block is checked only when a command reads it — a Forge whose `repos` holds something else still loads and syncs — and a refusal names the entry's index and key, never a value.

**Integrations.** A profile's `integrations` block can select recipes and give params in a Forge that declares `schema: 3` or above:

```yaml
# profiles/acme/profile.yaml — in a Forge whose craftar.forge.yaml declares schema: 3
name: acme
recipes: [base, stack-dotnet]
integrations:
  pm:
    kind: azure-devops
    org: acme
    project: Platform
  idp:
    kind: mcp
    url: https://idp.example.com/mcp
  browser:                # no kind: values only
    chromeDevtools: "1.7.0"
```

```yaml
# recipes/pm-azure-devops.yaml
name: pm-azure-devops
slot: pm
ingredients: [mcp/azure-devops, rule/stories-azure-devops]
```

```markdown
<!-- ingredients/rules/stories-azure-devops/rule.md -->
Stories live in Azure DevOps, organisation {{integrations.pm.org}}, project
{{integrations.pm.project}}.
```

`integrations.<slot>.kind: <kind>` selects the recipe **named** `<slot>-<kind>` — after the profile's own `recipes`, before the workspace's `recipes.add`; the mapping is by name, so a slot named like an unrelated recipe prefix selects that recipe (a slot `stack` with `kind: dotnet` selects `stack-dotnet`). Every scalar of the block, `kind` included, is the param `integrations.<slot>.<key>`, **under** the profile's own `params` (an explicit `params` entry of that key wins, silently) and under `overrides.params`; an integration with no `kind` gives params only; a mapping or a list is not a param and is warned wherever a resolution warning prints (`sync`, `status`, `recipes`, `doctor`, among others). **Only in a Forge that declares `schema: 3` or above** (what these pages say of a schema 3 Forge holds at 4) — set by hand, never by a command; below 3 the block is ignored **without a warning**: if nothing happens, look at `craftar.forge.yaml`. A `kind` with no recipe, or a malformed block: `sync`, `status`, `diff`, `explain`, `ls` exit 1; `craftar recipes` marks nothing as in use and warns; `doctor` reports it under `plan`; `craftar workspaces` and `forge impact` show `error`; `craftar add recipe`, `craftar remove recipe` and `craftar init` fail (they resolve the profile); `import` into that profile and `drift promote` in any of its workspaces fail; a workspace whose `recipes.remove` names the missing recipe (written by hand: `craftar remove recipe` never adds a name the Forge does not have) resolves and syncs, but `import` and `drift promote` still refuse for that profile (they resolve the profile alone). Malformed: a slot name is letters, digits and `_`, starting with a letter; a key inside a slot is letters, digits and `_`; `kind` is lowercase letters, digits, `.`, `_`, `-`, starting with a letter or digit; a slot whose value is not a mapping — nothing under it (`pm:`), a string (`pm: azure-devops`), a list — is an error; a key with no value is absent. Another profile's malformed block does not fail `craftar recipes` or `forge unify --prune-recipes` run for this one — both read that profile's recipes as written and warn (`profile <q>: … — its recipes are read as written`). An integration param reads `(profile <name>)` in `craftar explain`'s `params` line. `import` never writes or edits a profile's `integrations`, and in a Forge at schema 3 or above never infers an `integrations.*` param. A workspace has no `integrations` of its own: `recipes.remove` takes the recipe out (the params stay), `overrides.params` changes a value; after `add recipe <other> --replace` on the same `slot:` the `{{integrations.<slot>.*}}` params still carry the block's values. Write the block in block style: a flow mapping with padding the YAML writer does not reproduce (`pm:  { kind: azure-devops }`, two spaces after the colon) resolves but `import`, `forge unify` (`take: param`, `take: section`, `--prune-recipes`) and `drift promote` cannot edit that profile file in place, as for any file that does not round-trip. A URL written in the block is rendered into a rule, a generated and committed file — as one written in `params` is; keep credentials out of both.

Recipe:

```yaml
name: stack-frontend-angular
extends: []
slot: frontend                       # optional: two recipes on one slot cannot coexist
ingredients: [rule/frontend-angular, agent/frontend-reviewer]
params: { angularVersion: { default: "20" } }
```

Workspace `craftar.yaml`:

```yaml
forge: ../forge # a path, or a git URL (see Remote Forge)
ref: v1.4.0 # optional, with a git URL: a branch, a tag or a full SHA
profile: acme-portal
targets: [claude-code, kiro] # optional, overrides the profile
mayBeIgnored: [.claude/settings.craftar.example.json] # optional: exact generated paths git may ignore here
recipes: {add: [], remove: []} # edited by craftar add recipe / remove recipe
overrides:
  params: {}
  sections: {} # same shape as the profile's sections
  ingredients: {disable: []}
```

Layer precedence, weakest → strongest: the ingredient's declared defaults (scoped to that ingredient) → recipe defaults → profile → `craftar.yaml` → `craftar.local.yaml` (personal, git-ignored); in a Forge that declares `schema: 13` the profile's parents come between the recipe defaults and the profile, farthest first (*Profiles that extend a profile*). Bodies may use `{{param}}` placeholders; a placeholder in a file no target emits is never rendered, and only body files count as a citation for `forge unify` and `import` — plus, in a schema 4 Forge, the keys an MCP server cites **and its ingredient declares** (see *Server params*); a placeholder whose key some ingredient declares under `params` (with or without a default — a default reaches only its own ingredient's files) but has no value in any layer is left untouched, reported as a warning by `status` and `sync`, and refuses the sync when cited (see `sync` in [*Commands*](commands.md)); a placeholder whose key is under `integrations.` in a Forge at schema 3 or above is warned the same way; any other `{{key}}` no ingredient declares is left verbatim **silently**. Between layers, objects merge key by key while arrays and scalars from the stronger layer replace the weaker one — `targets: [kiro]` in `craftar.local.yaml` means exactly `[kiro]`. Omit a key in `craftar.local.yaml` to inherit it — an empty list there means empty.

Sections layer the same way, weakest → strongest: the body's default → the profile's `sections` → `craftar.yaml`'s `overrides.sections` → `craftar.local.yaml`'s, merged per section, so a workspace that sets one section of an ingredient keeps the profile's others. In a Forge that declares `schema: 10`, the recipes the profile resolves form a layer between the body's default and the profile, in application order — see *Sections in a recipe*; in one that declares `schema: 13`, the profile's parents come between the recipes and the profile, farthest first (*Profiles that extend a profile*).
