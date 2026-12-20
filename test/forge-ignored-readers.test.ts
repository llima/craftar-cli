/**
 * Every Forge-side reader of a skill's files sees the same list: a file the ingredient names is
 * always read, and a file written before it was ignored becomes an orphan. Real `git`, temp dirs.
 */
import { execFileSync } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import YAML from "yaml";
import { afterEach, describe, expect, it } from "vitest";
import { leftOutOfIngredient, loadForge } from "../src/core/forge.js";
import { loadWorkspace, plan, readLock, status } from "../src/core/sync.js";
import { listVariants } from "../src/core/variants.js";
import { syncWorkspace } from "../src/core/write-actions.js";
import { importClaudeCode } from "../src/importers/claude-code.js";
import { profile, recipe, rule, scenario, tmpDir, writeFiles } from "./helpers/forge.js";
import { removeWithRetry } from "./helpers/fs.js";
import { hermeticGit } from "./helpers/hermetic-git.js";

hermeticGit();
const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});
const git = (cwd: string, ...a: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...a], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const SKILL = "---\nname: deploy\ndescription: Use when deploying\n---\nSteps.\n";
const PYC = Buffer.from([0, 1, 2]);

async function forgeRepo(ingredients: Parameters<typeof scenario>[0]["ingredients"], ignore: string, targets = ["claude-code"], schema = 1) {
  const s = await scenario(
    { ingredients, recipes: [recipe("base", (ingredients ?? []).map((i) => `${i.meta.type}/${i.meta.name}`))], profiles: [profile("acme", ["base"], targets)] },
    { config: { profile: "acme" } },
  );
  cleanups.push(s.cleanup);
  await fs.writeFile(path.join(s.forgeRoot, "craftar.forge.yaml"), YAML.stringify({ name: "test-forge", schema }));
  await writeFiles(s.forgeRoot, { ".gitignore": ignore });
  git(s.forgeRoot, "init", "-q", "-b", "main");
  git(s.forgeRoot, "add", "-A");
  git(s.forgeRoot, "commit", "-qm", "init");
  return s;
}

async function syncOnce(ws: string) {
  const w = await loadWorkspace(ws);
  const p = await plan(w);
  const lock = await readLock(ws);
  const st = await status(w, p, lock);
  const home = await tmpDir("craftar-home-");
  cleanups.push(() => removeWithRetry(home));
  await syncWorkspace(w, p, st, lock, { home, registryOff: true });
  return p;
}

describe("every reader of a skill's files sees the same list", () => {
  it("re-importing a workspace synced from a Forge with an ignored file reuses the base and writes nothing", async () => {
    const s = await forgeRepo([{ meta: { type: "skill", name: "deploy", layout: "dir" }, files: { "SKILL.md": SKILL, "run.sh": "echo\n" } }], "__pycache__/\n");
    await writeFiles(s.forgeRoot, { "ingredients/skills/deploy/__pycache__/x.pyc": PYC });
    await syncOnce(s.wsRoot);
    const r =await importClaudeCode({ workspaceRoot: s.wsRoot, forgeRoot: s.forgeRoot, profileName: "acme" });
    expect(r.reused).toContain("skill/deploy");
    expect(r.variants).toEqual([]);
    expect(git(s.forgeRoot, "status", "--porcelain", "--ignored", "--untracked-files=all")).toBe("!! ingredients/skills/deploy/__pycache__/x.pyc\n");
  });

  it("forge variants: a base and a variant that differ only in an ignored file are identical", async () => {
    const s = await forgeRepo(
      [
        { meta: { type: "skill", name: "deploy", layout: "dir" }, files: { "SKILL.md": SKILL } },
        { meta: { type: "skill", name: "deploy--acme", as: "deploy", layout: "dir" }, files: { "SKILL.md": SKILL } },
      ],
      "__pycache__/\n",
    );
    await writeFiles(s.forgeRoot, { "ingredients/skills/deploy--acme/__pycache__/x.pyc": PYC });
    const report = await listVariants(await loadForge(s.forgeRoot));
    const entry = report.groups.find((g) => g.base === "skill/deploy")!.variants[0];
    expect(entry.distance.identicalAfterNormalization).toBe(true);
    expect(entry.distance.sameBodyDifferentMeta).toBe(false);
    expect(entry.distance.hunks).toBe(0);
  });
});

describe("a file the ingredient names is always read", () => {
  it("a rule whose rule.md git ignores still syncs, with no warning", async () => {
    const s = await forgeRepo([rule("style", "Use tabs.\n")], "rule.md\n");
    expect(git(s.forgeRoot, "ls-files")).not.toContain("rule.md");
    const p = await plan(await loadWorkspace(s.wsRoot));
    expect(p.files.map((f) => f.path)).toContain(".claude/rules/style.md");
    expect(p.warnings.join("\n")).not.toMatch(/git ignores/);
  });

  it("a dir skill whose SKILL.md git ignores still writes its SKILL.md", async () => {
    const s = await forgeRepo([{ meta: { type: "skill", name: "deploy", layout: "dir" }, files: { "SKILL.md": SKILL, "run.sh": "echo\n" } }], "SKILL.md\n");
    const p = await plan(await loadWorkspace(s.wsRoot));
    expect(p.files.map((f) => f.path)).toContain(".claude/skills/deploy/SKILL.md");
    expect(p.warnings.join("\n")).not.toMatch(/git ignores/);
  });

  it("a rule with an ignored sibling file is not warned about: nothing of it is written", async () => {
    const s = await forgeRepo([rule("style", "Use tabs.\n")], "*.log\n");
    await writeFiles(s.forgeRoot, { "ingredients/rules/style/notes.log": "x\n" });
    const p = await plan(await loadWorkspace(s.wsRoot));
    expect(p.warnings.join("\n")).not.toMatch(/git ignores/);
  });
});

describe("leftOutOfIngredient", () => {
  const ignoredAll = () => true;
  it("leaves out only a skill's own files, never ingredient.yaml or SKILL.md", () => {
    expect(leftOutOfIngredient("ingredients/skills/deploy/__pycache__/x.pyc", ignoredAll)).toBe(false); // ingredient.yaml ignored too
    const notYaml = (rel: string) => !rel.endsWith("ingredient.yaml");
    expect(leftOutOfIngredient("ingredients/skills/deploy/__pycache__/x.pyc", notYaml)).toBe(true);
    expect(leftOutOfIngredient("profiles/acme/ingredients/skills/deploy/x.pyc", notYaml)).toBe(true);
    expect(leftOutOfIngredient("ingredients/skills/deploy/SKILL.md", notYaml)).toBe(false);
    expect(leftOutOfIngredient("ingredients/skills/deploy/ingredient.yaml", notYaml)).toBe(false);
    expect(leftOutOfIngredient("ingredients/rules/style/notes.log", notYaml)).toBe(false);
    expect(leftOutOfIngredient("ingredients/scripts/fmt/fmt.sh", notYaml)).toBe(false);
    expect(leftOutOfIngredient("recipes/base.yaml", notYaml)).toBe(false);
  });
});

describe("a file written before it was ignored", () => {
  it("becomes an orphan the next sync removes, and a hand-edited copy stays as orphan-drift", async () => {
    const s = await forgeRepo([{ meta: { type: "skill", name: "deploy", layout: "dir" }, files: { "SKILL.md": SKILL } }], "", ["claude-code", "kiro"]);
    await writeFiles(s.forgeRoot, { "ingredients/skills/deploy/x.pyc": PYC });
    await syncOnce(s.wsRoot);
    expect((await readLock(s.wsRoot))!.files.map((f) => f.path)).toEqual(expect.arrayContaining([".claude/skills/deploy/x.pyc", ".kiro/skills/deploy/x.pyc"]));
    await fs.writeFile(path.join(s.wsRoot, ".kiro/skills/deploy/x.pyc"), "edited by hand\n");
    await fs.writeFile(path.join(s.forgeRoot, ".gitignore"), "*.pyc\n");
    const w = await loadWorkspace(s.wsRoot);
    const p = await plan(w);
    const st = await status(w, p, await readLock(s.wsRoot));
    const state = (q: string) => st.find((x) => x.path === q)?.state;
    expect(state(".claude/skills/deploy/x.pyc")).toBe("orphan");
    expect(state(".kiro/skills/deploy/x.pyc")).toBe("orphan-drift");
    await syncOnce(s.wsRoot);
    await expect(fs.access(path.join(s.wsRoot, ".claude/skills/deploy/x.pyc"))).rejects.toThrow();
    expect(await fs.readFile(path.join(s.wsRoot, ".kiro/skills/deploy/x.pyc"), "utf8")).toBe("edited by hand\n");
  });
});
