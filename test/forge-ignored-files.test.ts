/**
 * A local Forge's files git ignores are not read (agent 33, option A ruled by the user on 2026-12-20): a file inside an
 * ingredient folder that the Forge's git ignores is left out of every render and comparison, and said once per ingredient.
 * Untracked files that git does not ignore are still read; a Forge that is no repository, or whose root git ignores whole,
 * is read as before; a git error is said and changes nothing. The real `git` runs here, in temporary directories.
 */
import { execFileSync } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import YAML from "yaml";
import { afterEach, describe, expect, it } from "vitest";
import { copyForgeForProof, listFiles } from "../src/core/forge.js";
import { loadWorkspace, plan, readLock, status } from "../src/core/sync.js";
import { syncWorkspace } from "../src/core/write-actions.js";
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

const SKILL = "---\nname: deploy\ndescription: Use when deploying\n---\nSteps.\n";

/**
 * A dir skill for claude-code, kiro and agent-skills. `repo`: the Forge is its own repository ("own"), a subfolder of one
 * ("parent"), a folder an enclosing repository ignores whole ("ignored-parent"), or no repository ("none"). The rules are
 * `__pycache__/` and `*.log`; `kept.log` is force-added, so tracked. After the commit: `__pycache__/x.pyc` (ignored) and
 * `notes.txt` (untracked, not ignored).
 */
async function acme(repo: "own" | "parent" | "ignored-parent" | "none", extra: Record<string, string | Buffer> = {}) {
  const s = await scenario(
    {
      ingredients: [{ meta: { type: "skill", name: "deploy", layout: "dir" }, files: { "SKILL.md": SKILL, "run.sh": "echo\n" } }],
      recipes: [recipe("base", ["skill/deploy"])],
      profiles: [profile("acme", ["base"], ["claude-code", "kiro", "agent-skills"])],
    },
    { config: { profile: "acme" } },
  );
  cleanups.push(s.cleanup);
  await fs.writeFile(path.join(s.forgeRoot, "craftar.forge.yaml"), YAML.stringify({ name: "test-forge", schema: 15 }));
  await writeFiles(s.forgeRoot, { "ingredients/skills/deploy/kept.log": "kept\n" });
  if (repo !== "none") {
    const top = repo === "own" ? s.forgeRoot : s.root;
    await writeFiles(top, { ".gitignore": repo === "ignored-parent" ? "forge/\n" : "__pycache__/\n*.log\n" });
    git(top, "init", "-q", "-b", "main");
    git(top, "add", "-A");
    if (repo !== "ignored-parent") git(top, "add", "-f", "--", path.relative(top, path.join(s.forgeRoot, "ingredients/skills/deploy/kept.log")).split(path.sep).join("/"));
    git(top, "commit", "-qm", "init");
  }
  await writeFiles(s.forgeRoot, {
    "ingredients/skills/deploy/__pycache__/x.pyc": Buffer.from([0, 1, 2]),
    "ingredients/skills/deploy/notes.txt": "notes\n",
    ...extra,
  });
  return s;
}

const planned = async (ws: string) => {
  const p = await plan(await loadWorkspace(ws));
  return { paths: p.files.map((f) => f.path).sort(), warnings: p.warnings };
};
const each = (rel: string) => [`.agents/skills/deploy/${rel}`, `.claude/skills/deploy/${rel}`, `.kiro/skills/deploy/${rel}`];
const PYC = "ingredients/skills/deploy/__pycache__/x.pyc";

describe("a local Forge's files git ignores are not read", () => {
  it("own repository: the ignored file is left out of every target and said once, naming it", async () => {
    const s = await acme("own");
    const { paths, warnings } = await planned(s.wsRoot);
    for (const p of each("__pycache__/x.pyc")) expect(paths).not.toContain(p);
    for (const p of [...each("notes.txt"), ...each("kept.log"), ...each("run.sh"), ...each("SKILL.md")]) expect(paths).toContain(p);
    const said = warnings.filter((w) => w.includes(PYC));
    expect(said).toHaveLength(1);
    expect(said[0]).toMatch(/^skill\/deploy: .*git ignores/);
  });

  it("a Forge that is a subfolder of a repository: the parent's rule applies", async () => {
    const s = await acme("parent");
    const { paths, warnings } = await planned(s.wsRoot);
    for (const p of each("__pycache__/x.pyc")) expect(paths).not.toContain(p);
    for (const p of [...each("SKILL.md"), ...each("notes.txt"), ...each("kept.log")]) expect(paths).toContain(p);
    expect(warnings.filter((w) => w.includes(PYC))).toHaveLength(1);
  });

  it("a Forge folder an enclosing repository ignores whole: nothing is left out, nothing said", async () => {
    const s = await acme("ignored-parent");
    const { paths, warnings } = await planned(s.wsRoot);
    for (const p of [...each("SKILL.md"), ...each("__pycache__/x.pyc"), ...each("notes.txt")]) expect(paths).toContain(p);
    expect(warnings.join("\n")).not.toMatch(/git ignores|ask git/);
  });

  it("a Forge folder that is no repository: read as before, nothing said", async () => {
    const s = await acme("none");
    const { paths, warnings } = await planned(s.wsRoot);
    for (const p of [...each("__pycache__/x.pyc"), ...each("notes.txt"), ...each("SKILL.md")]) expect(paths).toContain(p);
    expect(warnings.join("\n")).not.toMatch(/git ignores|ask git/);
  });

  it("git failing on the Forge: every file read as before, and the failure said once", async () => {
    const s = await acme("own");
    // A garbage index: `rev-parse --is-inside-work-tree` still answers true, `ls-files` and `check-ignore` exit 128.
    await fs.writeFile(path.join(s.forgeRoot, ".git", "index"), "garbage\n");
    const { paths, warnings } = await planned(s.wsRoot);
    for (const p of [...each("__pycache__/x.pyc"), ...each("SKILL.md")]) expect(paths).toContain(p);
    expect(warnings.filter((w) => /could not ask git which Forge files it ignores/.test(w))).toHaveLength(1);
  });

  it("a writing sync never records an ignored file, and records the untracked one", async () => {
    const s = await acme("own");
    const w = await loadWorkspace(s.wsRoot);
    const p = await plan(w);
    const lock = await readLock(s.wsRoot);
    const st = await status(w, p, lock);
    const home = await tmpDir("craftar-home-");
    cleanups.push(() => removeWithRetry(home));
    await syncWorkspace(w, p, st, lock, { home, registryOff: true });
    const written = (await readLock(s.wsRoot))!.files.map((f) => f.path);
    expect(written.some((x) => x.includes("__pycache__"))).toBe(false);
    expect(written).toEqual(expect.arrayContaining(each("notes.txt")));
  });

  it("a section marker in an ignored .md is not parsed", async () => {
    // Without the filter, sectionPass parses extra.md and the malformed marker fails the plan.
    const s = await acme("own", { "ingredients/skills/deploy/__pycache__/extra.md": "<!--craftar:section a-->\n" });
    await expect(plan(await loadWorkspace(s.wsRoot))).resolves.toBeDefined();
  });

  it("copyForgeForProof leaves out the files the real Forge's git ignores inside an ingredient, and keeps the rest", async () => {
    const s = await acme("own");
    const scratch = await fs.mkdtemp(path.join(os.tmpdir(), "craftar-proof-"));
    cleanups.push(() => removeWithRetry(scratch));
    await copyForgeForProof(s.forgeRoot, scratch);
    const copied = await listFiles(path.join(scratch, "ingredients/skills/deploy"));
    expect(copied).not.toContain("__pycache__/x.pyc");
    expect(copied).toEqual(expect.arrayContaining(["SKILL.md", "run.sh", "kept.log", "notes.txt", "ingredient.yaml"]));
  });
});
