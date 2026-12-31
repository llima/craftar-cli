# Craftar

Write the rules, agents, commands, skills, hooks and MCP servers of your AI coding tools once, and generate the files each tool reads in every workspace you maintain.

Current version: **1.11.0**. Stable since 1.0.0, under [semantic versioning](https://github.com/llima/craftar-cli/blob/main/docs/compatibility.md).

## The idea

AI coding tools read their instructions from files in your project: `.claude/`, `.cursor/`, `.kiro/`, `AGENTS.md` and others. With several projects and several tools, you end up keeping many copies of the same text. Craftar keeps one source and generates the copies.

- The **Forge** is a central repository that holds the source.
- An **ingredient** is one reusable piece in the Forge: a rule, an agent, a command, a skill, an MCP server.
- A **recipe** bundles ingredients, for example `base` or `stack-backend-api`.
- A **profile** describes a client: its recipes, its target tools, and the parameters that differ per client.
- A **workspace** is a project folder with a small `craftar.yaml` that points at the Forge and a profile.

`craftar sync` generates the files for each tool and records what it wrote in `craftar.lock`. You do not edit generated files by hand: you edit the Forge and sync everywhere. If someone does edit one, `sync` keeps the edit and reports it. When a tool has no place for an ingredient, `sync` warns you.

## Install

```bash
npx craftar --help         # run without installing
npm install -g craftar     # or install the craftar command
```

Requires Node ≥ 22. To run it from a clone, see [Development](https://github.com/llima/craftar-cli/blob/main/docs/development.md).

## Quick start

This creates a Forge with one starter rule and a project that uses it. It needs the installed `craftar` command, and `git` with your name and email set.

**1. Create the Forge and sync the first workspace.**

```bash
mkdir craftar-demo
cd craftar-demo
mkdir my-project
craftar setup --forge-dir forge --profile acme --targets claude-code,cursor --starter --workspace my-project
```

The same rule is now in `my-project/.claude/rules/project-conventions.md` for Claude Code and in `my-project/.cursor/rules/project-conventions.mdc` for Cursor.

**2. Change the rule in the Forge.** Open `forge/ingredients/rules/project-conventions/rule.md`, replace one of its lines and save.

**3. See what would change, then sync.**

```bash
cd my-project
craftar status
craftar diff
craftar sync
```

Both files now hold your change. Commit it in the Forge, and commit the generated files, `craftar.yaml` and `craftar.lock` in the project.

`craftar setup` with no flags asks for each answer instead. If you already have a Forge, or a project with a `.claude/` folder to bring in, follow [Getting started](https://github.com/llima/craftar-cli/blob/main/docs/getting-started.md).

## Supported tools

Each tool is a **target**. Name the ones you use in the profile, or in a workspace's `craftar.yaml`.

| Target | What it writes for |
|---|---|
| `claude-code` | Claude Code |
| `kiro` | Kiro |
| `cursor` | Cursor |
| `copilot` | GitHub Copilot, in VS Code and in its CLI |
| `codex` | Codex: agents and hooks; add `agents-md` for rules and `agent-skills` for commands and skills |
| `antigravity` | Antigravity |
| `opencode` | OpenCode 2 or later: agents, commands and MCP servers; the newest target, still marked `mvp` |
| `agents-md` | `AGENTS.md`, the rules file many tools read |
| `agent-skills` | `.agents/skills/`, the skills folder many tools read |

Not every tool has a place for every type of ingredient. `craftar targets` prints the full matrix, and [Targets](https://github.com/llima/craftar-cli/blob/main/docs/targets.md) explains each cell.

## Commands

| Command | Use it to |
|---|---|
| `craftar setup` | create a new Forge and start workspaces on it |
| `craftar init` | start a workspace from an existing Forge |
| `craftar import` | bring the `.claude/` files of an existing project into a Forge |
| `craftar status` | see what the next sync would do |
| `craftar diff` | see it line by line |
| `craftar sync` | generate the files; with `--check`, only verify them, for CI |
| `craftar explain <path>` | find which ingredient produced a file |
| `craftar drift` | list hand edits, then discard them or promote them to the Forge |
| `craftar doctor` | check this machine and the workspace |
| `craftar workspaces` | list every synced workspace on this machine and its state |
| `craftar ui` | serve a local dashboard for your browser |
| `craftar mcp` | let an AI coding tool ask about its workspace |

There are more, for example to compare and merge variants in a Forge or to run local services. See [Commands](https://github.com/llima/craftar-cli/blob/main/docs/commands.md) for every command and flag, or run `craftar <command> --help`.

## Documentation

- [Getting started](https://github.com/llima/craftar-cli/blob/main/docs/getting-started.md): a new Forge, a workspace from a Forge, an existing workspace into a Forge.
- [Commands](https://github.com/llima/craftar-cli/blob/main/docs/commands.md): every command, flag and exit code.
- [Forge layout](https://github.com/llima/craftar-cli/blob/main/docs/forge-layout.md): the files of a Forge, sections, parameters, profiles and `craftar.yaml`.
- [Targets](https://github.com/llima/craftar-cli/blob/main/docs/targets.md): what each target writes, and MCP servers on Windows and Linux.
- [Local services](https://github.com/llima/craftar-cli/blob/main/docs/local-services.md): Docker Compose services that come from the Forge.
- [Project templates](https://github.com/llima/craftar-cli/blob/main/docs/project-templates.md): `dotnet new` templates named in a profile.
- [Workspace registry](https://github.com/llima/craftar-cli/blob/main/docs/workspace-registry.md): the list of workspaces kept on your machine.
- [Compatibility](https://github.com/llima/craftar-cli/blob/main/docs/compatibility.md): what stays stable within 1.x, and the Forge schema levels.
- [Development](https://github.com/llima/craftar-cli/blob/main/docs/development.md): build from source, tests, releases, design rules and roadmap.

### Remote Forge

A Forge can be a folder or a git URL. With a URL, a workspace can stay on a tag or a commit, or follow a branch. See [Remote Forge](https://github.com/llima/craftar-cli/blob/main/docs/remote-forge-and-ci.md#remote-forge) for access and caching, and [In CI](https://github.com/llima/craftar-cli/blob/main/docs/remote-forge-and-ci.md#in-ci) to check generated files in GitHub Actions or Azure Pipelines.

### Craftar inside the AI coder

`craftar mcp` lets an AI coding tool ask why a file exists and what is out of date. It only reads, unless you allow writes. [Craftar inside the AI coder](https://github.com/llima/craftar-cli/blob/main/docs/ai-coder.md) covers the Claude Code plugin, manual setup and what the results can contain.

### Upgrading

[Upgrading](https://github.com/llima/craftar-cli/blob/main/docs/upgrading.md) lists what each release changed and what to do about it.

## License

MIT, see [LICENSE](https://github.com/llima/craftar-cli/blob/main/LICENSE).
