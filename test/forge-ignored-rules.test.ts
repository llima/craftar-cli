/**
 * Import decides by the Forge's ignore rules, not by which files the Forge holds; and a saved unify plan stays fresh
 * across a file the Forge's git ignores. Real `git`, temp dirs.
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
const PYC = Buffer.from([0, 1, 2]);
const commit = (root: string) => {
  git(root, "init", "-q", "-b", "main");
  git(root, "add", "-A");
  git(root, "commit", "-qm", "init");
};
/** Every change in the Forge, ignored files included: an import that writes an ignored file shows here. */
const changes = (root: string) => git(root, "status", "--porcelain", "--ignored", "--untracked-files=all");

describe("import decides by the Forge's ignore rules", () => {
  it("a workspace synced by 1.10.1 re-imports as the base when the Forge no longer holds the ignored file", async () => {
    const s = await scenario(
      {
        ingredients: [{ meta: { type: "skill", name: "deploy", layout: "dir" }, files: { "SKILL.md": SKILL("Steps."), "run.sh": "echo\n" } }],
        recipes: [recipe("base", ["skill/deploy"])],
        profiles: [profile("acme", ["base"], ["claude-code"])],
      },
      { config: { profile: "acme" }, files: { ".claude/skills/deploy/SKILL.md": SKILL("Steps."), ".claude/skills/deploy/run.sh": "echo\n", ".claude/skills/deploy/__pycache__/x.pyc": PYC } },
    );
    cleanups.push(s.cleanup);
    await writeFiles(s.forgeRoot, { ".gitignore": "__pycache__/\n" });
    commit(s.forgeRoot); // a fresh clone: no __pycache__ in the Forge
    const r = await importClaudeCode({ workspaceRoot: s.wsRoot, forgeRoot: s.forgeRoot, profileName: "acme" });
    expect(r.reused).toContain("skill/deploy");
    expect(r.variants).toEqual([]);
    expect(changes(s.forgeRoot)).toBe("");
    expect(r.warnings).toContain("skill deploy: 1 file the Forge's git ignores is not imported: .claude/skills/deploy/__pycache__/x.pyc");
  });

  it("a rule that ignores the file only in the profile's variant folder leaves it out, and does not write it there", async () => {
    const s = await scenario(
      {
        ingredients: [
          { meta: { type: "skill", name: "deploy", layout: "dir" }, files: { "SKILL.md": SKILL("base") } },
          { meta: { type: "skill", name: "deploy--acme", as: "deploy", layout: "dir" }, files: { "SKILL.md": SKILL("acme") } },
        ],
        recipes: [recipe("base", ["skill/deploy"]), recipe("base--acme", ["skill/deploy--acme"])],
        profiles: [profile("acme", ["base--acme"], ["claude-code"]), profile("globex", ["base"], ["claude-code"])],
      },
      { config: { profile: "acme" }, files: { ".claude/skills/deploy/SKILL.md": SKILL("acme"), ".claude/skills/deploy/x.pyc": PYC } },
    );
    cleanups.push(s.cleanup);
    await writeFiles(s.forgeRoot, { ".gitignore": "ingredients/skills/deploy--acme/*.pyc\n" });
    commit(s.forgeRoot);
    const r = await importClaudeCode({ workspaceRoot: s.wsRoot, forgeRoot: s.forgeRoot, profileName: "acme" });
    expect(r.warnings).toContain("skill deploy: 1 file the Forge's git ignores is not imported: .claude/skills/deploy/x.pyc");
    expect(changes(s.forgeRoot)).not.toContain("x.pyc");
  });

  it("a rule that ignores the file only in the profile's own skill folder leaves it out", async () => {
    const s = await scenario(
      { ingredients: [], recipes: [], profiles: [profile("acme", ["acme-local"], ["claude-code"])] },
      { config: { profile: "acme" }, files: { ".claude/skills/deploy/SKILL.md": SKILL("Steps."), ".claude/skills/deploy/x.pyc": PYC } },
    );
    cleanups.push(s.cleanup);
    await writeFiles(s.forgeRoot, {
      "craftar.forge.yaml": "name: test-forge\nschema: 8\n",
      "profiles/acme/ingredients/skills/deploy/ingredient.yaml": "type: skill\nname: deploy\nlayout: dir\n",
      "profiles/acme/ingredients/skills/deploy/SKILL.md": SKILL("Steps."),
      "profiles/acme/recipes/acme-local.yaml": "name: acme-local\ningredients:\n  - skill/deploy\n",
      ".gitignore": "profiles/acme/ingredients/skills/deploy/*.pyc\n",
    });
    commit(s.forgeRoot);
    const r = await importClaudeCode({ workspaceRoot: s.wsRoot, forgeRoot: s.forgeRoot, profileName: "acme" });
    expect(r.warnings).toContain("skill deploy: 1 file the Forge's git ignores is not imported: .claude/skills/deploy/x.pyc");
    expect(changes(s.forgeRoot)).toBe("");
  });

  it("a Forge folder an enclosing repository ignores whole imports every file, as before", async () => {
    const s = await scenario(
      {
        ingredients: [{ meta: { type: "skill", name: "deploy", layout: "dir" }, files: { "SKILL.md": SKILL("Steps.") } }],
        recipes: [recipe("base", ["skill/deploy"])],
        profiles: [profile("acme", ["base"], ["claude-code"])],
      },
      { config: { profile: "acme" }, files: { ".claude/skills/deploy/SKILL.md": SKILL("Steps."), ".claude/skills/deploy/notes.txt": "n\n" } },
    );
    cleanups.push(s.cleanup);
    await writeFiles(s.root, { ".gitignore": "forge/\n" });
    commit(s.root);
    const r = await importClaudeCode({ workspaceRoot: s.wsRoot, forgeRoot: s.forgeRoot, profileName: "acme" });
    expect(r.warnings.join("\n")).not.toMatch(/git ignores/);
    expect(r.warnings.join("\n")).not.toMatch(/could not ask git/);
    expect(r.reused).not.toContain("skill/deploy"); // notes.txt is new: the workspace differs from the base, as on 1.10.1
  });
});

describe("a saved unify plan across a file the Forge's git ignores", () => {
  it("is not stale when applied: both fingerprints leave the ignored file out", async () => {
    const s = await scenario(
      {
        ingredients: [
          { meta: { type: "skill", name: "deploy", layout: "dir" }, files: { "SKILL.md": SKILL("base") } },
          { meta: { type: "skill", name: "deploy--acme", as: "deploy", layout: "dir" }, files: { "SKILL.md": SKILL("acme") } },
        ],
        recipes: [recipe("base", ["skill/deploy"]), recipe("base--acme", ["skill/deploy--acme"])],
        profiles: [profile("acme", ["base--acme"], ["claude-code"]), profile("globex", ["base"], ["claude-code"])],
      },
      { config: { profile: "acme" } },
    );
    cleanups.push(s.cleanup);
    await writeFiles(s.forgeRoot, { ".gitignore": "__pycache__/\n" });
    commit(s.forgeRoot);
    await writeFiles(s.forgeRoot, { "ingredients/skills/deploy/__pycache__/x.pyc": PYC, "ingredients/skills/deploy--acme/__pycache__/y.pyc": PYC });
    const home = await tmpDir("craftar-home-");
    cleanups.push(() => removeWithRetry(home));
    const planFile = path.join(s.root, "plan.yaml");
    const saved = runCli(["forge", "unify", "skill/deploy", "--profile", "acme", "--forge", s.forgeRoot, "--save-plan", planFile], { env: { CRAFTAR_HOME: home } });
    expect(saved.code).toBe(0);
    await fs.access(planFile);
    const applied = runCli(["forge", "unify", "skill/deploy", "--profile", "acme", "--forge", s.forgeRoot, "--plan", planFile, "--no-impact"], { env: { CRAFTAR_HOME: home } });
    expect(applied.stderr).not.toContain("the plan is stale");
  }, 2 * CLI_SPAWN_TIMEOUT);

  it("names a new section without counting a name declared only in a file git ignores", async () => {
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
    commit(s.forgeRoot);
    await writeFiles(s.forgeRoot, { "ingredients/skills/deploy/__pycache__/notes.md": "<!-- craftar:section section-1 -->\nx\n<!-- /craftar:section -->\n" });
    const home = await tmpDir("craftar-home-");
    cleanups.push(() => removeWithRetry(home));
    const planFile = path.join(s.root, "plan.yaml");
    const saved = runCli(["forge", "unify", "skill/deploy", "--profile", "acme", "--forge", s.forgeRoot, "--save-plan", planFile], { env: { CRAFTAR_HOME: home } });
    expect(saved.code).toBe(0);
    const text = await fs.readFile(planFile, "utf8");
    expect(text).toMatch(/name: section-1\n/);
    expect(text).not.toContain("section-1-2");
  }, CLI_SPAWN_TIMEOUT);
});

describe("import's F9 reads what the loader reads", () => {
  it("a {{key}} cited only in a skill's file git ignores does not block inferring the key", async () => {
    const root = await tmpDir("craftar-import-");
    cleanups.push(() => removeWithRetry(root));
    const forge = path.join(root, "forge");
    await writeFiles(path.join(root, "a"), { ".claude/rules/deploy.md": "use globex-api here\n" });
    await importClaudeCode({ workspaceRoot: path.join(root, "a"), forgeRoot: forge, profileName: "a" });
    await fs.writeFile(path.join(forge, "ingredients/rules/deploy/rule.md"), "use {{deploy.api}} here\n");
    const meta = path.join(forge, "ingredients/rules/deploy/ingredient.yaml");
    await fs.writeFile(meta, (await fs.readFile(meta, "utf8")) + "params:\n  deploy.api:\n    default: globex-api\n");
    await writeFiles(forge, {
      "ingredients/skills/notes/ingredient.yaml": "type: skill\nname: notes\nlayout: dir\n",
      "ingredients/skills/notes/SKILL.md": "---\nname: notes\ndescription: Use when taking notes\n---\nNotes.\n",
      ".gitignore": "__pycache__/\n",
    });
    commit(forge);
    await writeFiles(forge, { "ingredients/skills/notes/__pycache__/cached.md": "see {{deploy.api}}\n" });
    await writeFiles(path.join(root, "b"), { ".claude/rules/deploy.md": "use initech-api here\n" });
    const r = await importClaudeCode({ workspaceRoot: path.join(root, "b"), forgeRoot: forge, profileName: "b" });
    expect(r.variants).toEqual([]);
    expect(r.inferred).toEqual([{ name: "rule/deploy", values: { "deploy.api": "initech-api" } }]);
  });
});
