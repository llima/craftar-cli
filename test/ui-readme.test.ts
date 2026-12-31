import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Spec 36 §9: the docs say what `craftar ui` is — one row, loopback, the run token — and no longer lists it as unbuilt.

const page = (name: string): string => readFileSync(path.resolve(__dirname, "../docs", name), "utf8").replace(/\r\n/g, "\n");
const COMMANDS = page("commands.md");
const ROADMAP = page("development.md");
const UPGRADING = page("upgrading.md");
const count = (text: string, needle: string): number => text.split(needle).length - 1;

describe("docs/ — craftar ui", () => {
  it("one Commands row; loopback and the run token said once", () => {
    expect(count(COMMANDS, "| `craftar ui [--port <n>] [--allow-writes]` |")).toBe(1);
    expect(count(COMMANDS, "it listens on `127.0.0.1`")).toBe(1);
    expect(count(COMMANDS, "needs a token generated for that run")).toBe(1);
    // Spec 37 moved Phase 1's `Next:` item to its shipped list, so the entry is no longer followed by `. Next:`.
    expect(count(ROADMAP, "`craftar ui` (a local, read-only dashboard of the registered workspaces, on `127.0.0.1` only)")).toBe(1);
    expect(count(UPGRADING, "## to 0.30.0\n")).toBe(1);
  });

  it("no longer listed as not built, nor under Later", () => {
    // Since spec 37 no line says what is not built; whatever line says it again must not name craftar ui.
    for (const l of ROADMAP.split("\n").filter((x) => x.includes("is not built yet."))) expect(l.slice(l.lastIndexOf("Everything else"))).not.toContain("craftar ui");
    const later = ROADMAP.split("\n").filter((l) => l.startsWith("Later:"));
    expect(later).toHaveLength(1);
    expect(later[0]).not.toContain("craftar ui");
  });
});

// Spec 37 §9: the two repos rows, the Repositories paragraph, the roadmap item shipped, the status line's last sentence.
describe("docs/ — init --clone and craftar repos", () => {
  it("one row each, one Repositories paragraph, the roadmap item shipped, no `Next: cloning`", () => {
    expect(count(COMMANDS, "| `craftar repos [--workspace .] [--offline] [--json]` |")).toBe(1);
    expect(count(COMMANDS, "| `craftar repos clone [<name>…] [--workspace .]` |")).toBe(1);
    expect(count(COMMANDS, "[--clone \\| --no-clone]")).toBe(1);
    expect(count(page("forge-layout.md"), "**Repositories.** A profile's `repos`")).toBe(1);
    // Since 0.50.1 Phase 1's list goes on past the CI wrappers (test/roadmap-readme.test.ts).
    expect(count(ROADMAP, "; cloning a profile's repositories (`init --clone`, `craftar repos`); a new profile from `craftar init` (`--new-profile`, `--like`); writing tools for `craftar mcp` (`--allow-writes`: `sync`, `add_recipe`, `remove_recipe`, behind a consent typed per workspace); writing actions in `craftar ui` (`--allow-writes`: Sync and Discard edit, confirmed in the page); the Claude Code plugin of `craftar mcp` (`plugins/craftar/`: a `/craftar` skill and the reading tools); the CI wrappers (`ci/github/action.yml`, `ci/azure/check.yml`: `sync --check` as a pull request's gate); ")).toBe(1);
    expect(count(ROADMAP, "Next: cloning")).toBe(0);
    expect(count(ROADMAP, "Everything else in the spec (cloning a profile's repositories at init) is not built yet.")).toBe(0);
  });
});

// Spec 45 §9: the plugin is shipped, so of the plugin packaging Later keeps only the Agent Plugin.
describe("docs/ — the Claude Code plugin", () => {
  it("Later names the Agent Plugin alone, and the install commands appear once", () => {
    const later = ROADMAP.split("\n").filter((l) => l.startsWith("Later:"));
    expect(later).toHaveLength(1);
    expect(later[0]).toContain("the Agent Plugin packaging of `craftar mcp`");
    expect(later[0]).not.toContain("Claude Code");
    expect(count(page("ai-coder.md"), "/plugin marketplace add llima/craftar-cli")).toBe(1);
    expect(count(page("ai-coder.md"), "/plugin install craftar@craftar")).toBe(1);
  });
});

// Spec 40 §6: craftar ui --allow-writes
describe("docs/ — craftar ui --allow-writes", () => {
  it("the new text for --allow-writes appears once each", () => {
    expect(count(COMMANDS, "**Read-only unless `--allow-writes`**")).toBe(1);
    // Since 1.0.0 the status line is a short paragraph (the user's ruling of 2026-11-06); the fact lives in the Commands row.
    expect(count(COMMANDS, "With `--allow-writes` (typing it is the consent) the page also offers **Sync** for a workspace and **Discard edit**")).toBe(1);
    expect(count(UPGRADING, "## to 0.37.0\n")).toBe(1);
  });
});
