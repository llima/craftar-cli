/**
 * Import leaves out only a skill file the Forge's git would ignore and does not track in any folder of that skill,
 * says once when git cannot answer, and `forge unify --plan` refuses an ignored file in either folder before any
 * section check reads it. Real `git`, temp dirs.
 */
import { execFileSync } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { importClaudeCode } from "../src/importers/claude-code.js";
import { CLI_SPAWN_TIMEOUT, runCli } from "./helpers/cli.js";
import { profile, recipe, scenario, tmpDir, writeFiles } from "./helpers/forge.js";
import { removeWithRetry } from "./helpers/fs.js";
import { hermeticGit } from "./helpers/hermetic-git.js";

hermeticGit();
const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});
const git = (cwd: string, ...a: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...a], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const SKILL = (t: string) => `---\nname: deploy\ndescription: Use when deploying\n---\n${t}\n`;
const changes = (root: string) => git(root, "status", "--porcelain", "--ignored", "--untracked-files=all");

async function baseOnly(files: Record<string, string>, wsFiles: Record<string, string>) {
  const s = await scenario(
    {
      ingredients: [{ meta: { type: "skill", name: "deploy", layout: "dir" }, files }],
      recipes: [recipe("base", ["skill/deploy"])],
      profiles: [profile("acme", ["base"], ["claude-code"])],
    },
    { config: { profile: "acme" }, files: wsFiles },
  );
  cleanups.push(s.cleanup);
  return s;
}

describe("import leaves out only what git ignores and does not track", () => {
  it("a file the base tracks is imported and the skill reused, though the rule matches it in folders that do not exist", async () => {
    const s = await baseOnly(
      { "SKILL.md": SKILL("Steps."), "kept.log": "kept\n" },
      { ".claude/skills/deploy/SKILL.md": SKILL("Steps."), ".claude/skills/deploy/kept.log": "kept\n" },
    );
    await writeFiles(s.forgeRoot, { ".gitignore": "*.log\n" });
    git(s.forgeRoot, "init", "-q", "-b", "main");
    git(s.forgeRoot, "add", "-A");
    git(s.forgeRoot, "add", "-f", "ingredients/skills/deploy/kept.log");
    git(s.forgeRoot, "commit", "-qm", "init");
    const r = await importClaudeCode({ workspaceRoot: s.wsRoot, forgeRoot: s.forgeRoot, profileName: "acme" });
    expect(r.reused).toContain("skill/deploy");
    expect(r.variants).toEqual([]);
    expect(r.warnings.join("\n")).not.toMatch(/git ignores/);
    expect(changes(s.forgeRoot)).toBe("");
  });

  it("says once when git cannot answer, and imports every file", async () => {
    const s = await baseOnly(
      { "SKILL.md": SKILL("Steps.") },
      { ".claude/skills/deploy/SKILL.md": SKILL("Steps."), ".claude/skills/deploy/x.pyc": "\u0000\u0001" },
    );
    await writeFiles(s.forgeRoot, { ".gitignore": "*.pyc\n" });
    git(s.forgeRoot, "init", "-q", "-b", "main");
    git(s.forgeRoot, "add", "-A");
    git(s.forgeRoot, "commit", "-qm", "init");
    // A garbage index: `rev-parse --is-inside-work-tree` still answers true, `ls-files` and `check-ignore` exit 128.
    await fs.writeFile(path.join(s.forgeRoot, ".git", "index"), "garbage\n");
    const r = await importClaudeCode({ workspaceRoot: s.wsRoot, forgeRoot: s.forgeRoot, profileName: "acme" });
    expect(r.warnings.filter((w) => /could not ask git which Forge files it ignores/.test(w))).toEqual([
      "could not ask git which Forge files it ignores; every file is imported",
    ]);
    expect(r.warnings.join("\n")).not.toMatch(/git ignores (is|are) not imported/);
  });
});

describe("forge unify --plan with a file the Forge's git ignores", () => {
  async function unifyWith(ignoredIn: "deploy" | "deploy--acme") {
    const s = await scenario(
      {
        ingredients: [
          { meta: { type: "skill", name: "deploy", layout: "dir" }, files: { "SKILL.md": SKILL("Steps.") } },
          { meta: { type: "skill", name: "deploy--acme", as: "deploy", layout: "dir" }, files: { "SKILL.md": SKILL("Steps.\nAcme block one.\nAcme block two.") } },
        ],
        recipes: [recipe("base", ["skill/deploy"]), recipe("base--acme", ["skill/deploy--acme"])],
        profiles: [profile("acme", ["base--acme"], ["claude-code"]), profile("globex", ["base"], ["claude-code"])],
      },
      { config: { profile: "acme" } },
    );
    cleanups.push(s.cleanup);
    await fs.writeFile(path.join(s.forgeRoot, "craftar.forge.yaml"), "name: test-forge\nschema: 2\n");
    await writeFiles(s.forgeRoot, { ".gitignore": "__pycache__/\n" });
    git(s.forgeRoot, "init", "-q", "-b", "main");
    git(s.forgeRoot, "add", "-A");
    git(s.forgeRoot, "commit", "-qm", "init");
    const home = await tmpDir("craftar-home-");
    cleanups.push(() => removeWithRetry(home));
    const planFile = path.join(s.root, "plan.yaml");
    const saved = runCli(["forge", "unify", "skill/deploy", "--profile", "acme", "--forge", s.forgeRoot, "--save-plan", planFile], { env: { CRAFTAR_HOME: home } });
    expect(saved.code).toBe(0);
    const text = await fs.readFile(planFile, "utf8");
    expect(text).toMatch(/name: section-1\n/);
    await fs.writeFile(planFile, text.replace(/take: \S+/g, "take: section"));
    await writeFiles(s.forgeRoot, { [`ingredients/skills/${ignoredIn}/__pycache__/notes.md`]: "<!-- craftar:section section-1 -->\nx\n<!-- /craftar:section -->\n" });
    const applied = runCli(["forge", "unify", "skill/deploy", "--profile", "acme", "--forge", s.forgeRoot, "--plan", planFile, "--no-impact"], { env: { CRAFTAR_HOME: home } });
    return { applied, rel: `ingredients/skills/${ignoredIn}/__pycache__/notes.md` };
  }

  it("in the base: refused for git, not for a section the ignored file declares", async () => {
    const { applied, rel } = await unifyWith("deploy");
    expect(applied.code).not.toBe(0);
    expect(applied.stderr).toContain(`${rel} is not held by git (ignored)`);
    expect(applied.stderr).not.toContain("already declared");
  }, 2 * CLI_SPAWN_TIMEOUT);

  it("in the variant: refused for git, not for a section marker the ignored file holds", async () => {
    const { applied, rel } = await unifyWith("deploy--acme");
    expect(applied.code).not.toBe(0);
    expect(applied.stderr).toContain(`${rel} is not held by git (ignored)`);
    expect(applied.stderr).not.toContain("holds a section marker");
  }, 2 * CLI_SPAWN_TIMEOUT);
});
