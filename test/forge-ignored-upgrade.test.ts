/**
 * The upgrade from a workspace synced by 1.10.1: a profile-local skill, unify's comparison,
 * and the warning said only for a skill whose folder a target writes. Real `git`, temp dirs.
 */
import { execFileSync } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadForge } from "../src/core/forge.js";
import { loadWorkspace, plan } from "../src/core/sync.js";
import { planFrom } from "../src/core/unify.js";
import { diffIngredients } from "../src/core/variants.js";
import { importClaudeCode } from "../src/importers/claude-code.js";
import { profile, recipe, scenario, writeFiles } from "./helpers/forge.js";
import { hermeticGit } from "./helpers/hermetic-git.js";

hermeticGit();
const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});
const git = (cwd: string, ...a: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...a], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const SKILL = "---\nname: deploy\ndescription: Use when deploying\n---\nSteps.\n";
const commit = (root: string) => {
  git(root, "init", "-q", "-b", "main");
  git(root, "add", "-A");
  git(root, "commit", "-qm", "init");
};

describe("the upgrade from a workspace synced by 1.10.1", () => {
  it("import reuses the base when the workspace holds the file the Forge's git ignores, and says it left it out", async () => {
    const s = await scenario(
      {
        ingredients: [{ meta: { type: "skill", name: "deploy", layout: "dir" }, files: { "SKILL.md": SKILL, "run.sh": "echo\n" } }],
        recipes: [recipe("base", ["skill/deploy"])],
        profiles: [profile("acme", ["base"], ["claude-code"])],
      },
      // What 1.10.1 wrote: the ignored file copied into the workspace, next to the files the Forge holds.
      { config: { profile: "acme" }, files: { ".claude/skills/deploy/SKILL.md": SKILL, ".claude/skills/deploy/run.sh": "echo\n", ".claude/skills/deploy/__pycache__/x.pyc": Buffer.from([0, 1, 2]) } },
    );
    cleanups.push(s.cleanup);
    await writeFiles(s.forgeRoot, { ".gitignore": "__pycache__/\n" });
    commit(s.forgeRoot);
    await writeFiles(s.forgeRoot, { "ingredients/skills/deploy/__pycache__/x.pyc": Buffer.from([0, 1, 2]) });
    const r = await importClaudeCode({ workspaceRoot: s.wsRoot, forgeRoot: s.forgeRoot, profileName: "acme" });
    expect(r.reused).toContain("skill/deploy");
    expect(r.variants).toEqual([]);
    expect(git(s.forgeRoot, "status", "--porcelain", "--ignored", "--untracked-files=all")).toBe("!! ingredients/skills/deploy/__pycache__/x.pyc\n");
    expect(r.warnings.filter((w) => w.includes("__pycache__/x.pyc") && /git ignores/.test(w))).toHaveLength(1);
  });
});

describe("a profile-local skill", () => {
  it("leaves out the file the Forge's git ignores, and says so", async () => {
    const s = await scenario({ ingredients: [], recipes: [], profiles: [profile("acme", ["acme-local"], ["claude-code"])] }, { config: { profile: "acme" } });
    cleanups.push(s.cleanup);
    await writeFiles(s.forgeRoot, {
      "craftar.forge.yaml": "name: test-forge\nschema: 8\n",
      "profiles/acme/ingredients/skills/deploy/ingredient.yaml": "type: skill\nname: deploy\nlayout: dir\n",
      "profiles/acme/ingredients/skills/deploy/SKILL.md": SKILL,
      "profiles/acme/recipes/acme-local.yaml": "name: acme-local\ningredients:\n  - skill/deploy\n",
      ".gitignore": "*.pyc\n",
    });
    commit(s.forgeRoot);
    await writeFiles(s.forgeRoot, { "profiles/acme/ingredients/skills/deploy/x.pyc": Buffer.from([0, 1, 2]) });
    const p = await plan(await loadWorkspace(s.wsRoot));
    expect(p.files.map((f) => f.path)).toContain(".claude/skills/deploy/SKILL.md");
    expect(p.files.map((f) => f.path)).not.toContain(".claude/skills/deploy/x.pyc");
    expect(p.warnings.filter((w) => w.includes("profiles/acme/ingredients/skills/deploy/x.pyc"))).toHaveLength(1);
  });
});

describe("unify compares what the loader reads", () => {
  it("planFrom does not refuse a base and a variant that differ only in an ignored binary file", async () => {
    const s = await scenario(
      {
        ingredients: [
          { meta: { type: "skill", name: "deploy", layout: "dir" }, files: { "SKILL.md": SKILL } },
          { meta: { type: "skill", name: "deploy--acme", as: "deploy", layout: "dir" }, files: { "SKILL.md": "---\nname: deploy\ndescription: Use when deploying\n---\nSteps for acme.\n" } },
        ],
        recipes: [recipe("base", ["skill/deploy"])],
        profiles: [profile("acme", ["base"], ["claude-code"])],
      },
      { config: { profile: "acme" } },
    );
    cleanups.push(s.cleanup);
    await writeFiles(s.forgeRoot, { ".gitignore": "__pycache__/\n" });
    commit(s.forgeRoot);
    // Not valid UTF-8 and different on the two sides: assertTextMergeable refuses such a pair when it reads it.
    await writeFiles(s.forgeRoot, {
      "ingredients/skills/deploy/__pycache__/x.pyc": Buffer.from([0xff, 0xfe, 0x01]),
      "ingredients/skills/deploy--acme/__pycache__/x.pyc": Buffer.from([0xff, 0xfe, 0x02]),
    });
    const forge = await loadForge(s.forgeRoot);
    const base = forge.ingredients.get("skill/deploy")!;
    const variant = forge.ingredients.get("skill/deploy--acme")!;
    const diff = await diffIngredients(base, variant, forge.manifest.schema);
    const p = await planFrom(base, variant, diff, "acme", forge.manifest.schema);
    expect(p.files.map((f) => f.file)).not.toContain("__pycache__/x.pyc");
  });
});

describe("the warning is said only where a file would have been written", () => {
  it("a layout: file skill with an ignored sibling is not warned about", async () => {
    const s = await scenario(
      {
        ingredients: [{ meta: { type: "skill", name: "deploy", layout: "file" }, files: { "SKILL.md": SKILL } }],
        recipes: [recipe("base", ["skill/deploy"])],
        profiles: [profile("acme", ["base"], ["claude-code"])],
      },
      { config: { profile: "acme" } },
    );
    cleanups.push(s.cleanup);
    await writeFiles(s.forgeRoot, { ".gitignore": "*.pyc\n" });
    commit(s.forgeRoot);
    await writeFiles(s.forgeRoot, { "ingredients/skills/deploy/x.pyc": Buffer.from([0, 1, 2]) });
    const p = await plan(await loadWorkspace(s.wsRoot));
    expect(p.warnings.join("\n")).not.toMatch(/git ignores/);
  });

  it("a dir skill for a target that writes no skill folder (agents-md) is not warned about", async () => {
    const s = await scenario(
      {
        ingredients: [{ meta: { type: "skill", name: "deploy", layout: "dir" }, files: { "SKILL.md": SKILL } }],
        recipes: [recipe("base", ["skill/deploy"])],
        profiles: [profile("acme", ["base"], ["agents-md"])],
      },
      { config: { profile: "acme" } },
    );
    cleanups.push(s.cleanup);
    await writeFiles(s.forgeRoot, { ".gitignore": "*.pyc\n" });
    commit(s.forgeRoot);
    await writeFiles(s.forgeRoot, { "ingredients/skills/deploy/x.pyc": Buffer.from([0, 1, 2]) });
    const p = await plan(await loadWorkspace(s.wsRoot));
    expect(p.warnings.join("\n")).not.toMatch(/git ignores/);
  });

  it("the wording: one file is, two files are", async () => {
    const s = await scenario(
      {
        ingredients: [{ meta: { type: "skill", name: "deploy", layout: "dir" }, files: { "SKILL.md": SKILL } }],
        recipes: [recipe("base", ["skill/deploy"])],
        profiles: [profile("acme", ["base"], ["claude-code"])],
      },
      { config: { profile: "acme" } },
    );
    cleanups.push(s.cleanup);
    await writeFiles(s.forgeRoot, { ".gitignore": "*.pyc\n" });
    commit(s.forgeRoot);
    await writeFiles(s.forgeRoot, { "ingredients/skills/deploy/a.pyc": Buffer.from([0]) });
    const one = await plan(await loadWorkspace(s.wsRoot));
    expect(one.warnings).toContain("skill/deploy: 1 file git ignores in the Forge is not read: ingredients/skills/deploy/a.pyc");
    await writeFiles(s.forgeRoot, { "ingredients/skills/deploy/b.pyc": Buffer.from([0]) });
    const two = await plan(await loadWorkspace(s.wsRoot));
    expect(two.warnings).toContain("skill/deploy: 2 files git ignores in the Forge are not read: ingredients/skills/deploy/a.pyc, ingredients/skills/deploy/b.pyc");
  });
});
