/**
 * Import asks git about a skill's files in a way that holds for any number of files, ignored or tracked, and asks a Forge folder it
 * creates by its path inside the repository, so a rule anchored there applies and a rule anchored elsewhere does
 * not. Real `git`, temp dirs.
 */
import { execFileSync } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { importClaudeCode } from "../src/importers/claude-code.js";
import { profile, recipe, scenario, tmpDir, writeFiles } from "./helpers/forge.js";
import { removeWithRetry } from "./helpers/fs.js";
import { hermeticGit } from "./helpers/hermetic-git.js";
import { atLeastWin32 } from "./helpers/timeouts.js";

hermeticGit();
const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});
const git = (cwd: string, ...a: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...a], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
const SKILL = "---\nname: deploy\ndescription: Use when deploying\n---\nSteps.\n";
const exists = (p: string) => fs.access(p).then(() => true, () => false);

describe("a skill with many files the Forge's git ignores", () => {
  it("leaves every one out, with one warning, and never says git could not answer", { timeout: atLeastWin32(60_000) }, async () => {
    // Long names, 6000 files: three candidate paths per file come to about 6 MB, past the argument limit of
    // every platform's command line (Linux's whole-argument limit is commonly 2 MB; Windows' is far lower).
    const dir = `node_modules/${"acme-package-".repeat(12)}/${"acme-module-".repeat(12)}`;
    const N = 6000;
    const wsFiles: Record<string, string> = { ".claude/skills/deploy/SKILL.md": SKILL };
    for (let i = 0; i < N; i++) wsFiles[`.claude/skills/deploy/${dir}/module-${i}.js`] = "x\n";
    const s = await scenario(
      {
        ingredients: [{ meta: { type: "skill", name: "deploy", layout: "dir" }, files: { "SKILL.md": SKILL } }],
        recipes: [recipe("base", ["skill/deploy"])],
        profiles: [profile("acme", ["base"], ["claude-code"])],
      },
      { config: { profile: "acme" }, files: wsFiles },
    );
    cleanups.push(s.cleanup);
    await writeFiles(s.forgeRoot, { ".gitignore": "node_modules/\n" });
    git(s.forgeRoot, "init", "-q", "-b", "main");
    git(s.forgeRoot, "add", "-A");
    git(s.forgeRoot, "commit", "-qm", "init");
    const r = await importClaudeCode({ workspaceRoot: s.wsRoot, forgeRoot: s.forgeRoot, profileName: "acme" });
    expect(r.warnings.join("\n")).not.toMatch(/could not ask git/);
    expect(r.warnings.filter((w) => w.startsWith(`skill deploy: ${N} files the Forge's git ignores are not imported: `))).toHaveLength(1);
    expect(r.reused).toContain("skill/deploy");
    expect(await exists(path.join(s.forgeRoot, "ingredients/skills/deploy/node_modules"))).toBe(false);
  });
});

describe("a skill whose base tracks many files", () => {
  it("still leaves out the file git ignores: the tracked listing is read whole", { timeout: atLeastWin32(60_000) }, async () => {
    // 14000 tracked files: `ls-files -z` prints over 1 MB for the skill's folders, while every Forge path stays
    // under 100 characters, well within what git for Windows accepts without core.longpaths.
    const dir = "lib/acme-package-acme-package";
    const N = 14000;
    const files: Record<string, string> = { "SKILL.md": SKILL };
    for (let i = 0; i < N; i++) files[`${dir}/module-${String(i).padStart(5, "0")}-acme-acme-acme.js`] = "x\n";
    const s = await scenario(
      {
        ingredients: [{ meta: { type: "skill", name: "deploy", layout: "dir" }, files }],
        recipes: [recipe("base", ["skill/deploy"])],
        profiles: [profile("acme", ["base"], ["claude-code"])],
      },
      { config: { profile: "acme" }, files: { ".claude/skills/deploy/SKILL.md": SKILL, ".claude/skills/deploy/x.pyc": "\u0000\u0001" } },
    );
    cleanups.push(s.cleanup);
    await writeFiles(s.forgeRoot, { ".gitignore": "*.pyc\n" });
    git(s.forgeRoot, "init", "-q", "-b", "main");
    git(s.forgeRoot, "add", "-A");
    git(s.forgeRoot, "commit", "-qm", "init");
    expect(git(s.forgeRoot, "ls-files", "-z", "--", "ingredients/skills/deploy").length).toBeGreaterThan(1024 * 1024);
    const r = await importClaudeCode({ workspaceRoot: s.wsRoot, forgeRoot: s.forgeRoot, profileName: "acme" });
    expect(r.warnings.join("\n")).not.toMatch(/could not ask git/);
    expect(r.warnings).toContain("skill deploy: 1 file the Forge's git ignores is not imported: .claude/skills/deploy/x.pyc");
    expect(await exists(path.join(s.forgeRoot, "ingredients/skills/deploy--acme/x.pyc"))).toBe(false);
    expect(await exists(path.join(s.forgeRoot, "ingredients/skills/deploy/x.pyc"))).toBe(false);
  });
});

describe("a Forge folder that import creates, by its path in the repository", () => {
  async function newForge(gitignore: string) {
    const root = await tmpDir("craftar-new-forge-");
    cleanups.push(() => removeWithRetry(root));
    await writeFiles(root, { ".gitignore": gitignore });
    git(root, "init", "-q", "-b", "main");
    git(root, "add", "-A");
    git(root, "commit", "-qm", "init");
    const ws = path.join(root, "ws");
    await writeFiles(ws, { ".claude/skills/deploy/SKILL.md": SKILL, ".claude/skills/deploy/x.pyc": "\u0000\u0001" });
    const forge = path.join(root, "forges", "acme-forge");
    const r = await importClaudeCode({ workspaceRoot: ws, forgeRoot: forge, profileName: "acme" });
    return { r, written: await exists(path.join(forge, "ingredients/skills/deploy/x.pyc")) };
  }

  it("a rule anchored at the new Forge's path leaves the file out", async () => {
    const { r, written } = await newForge("/forges/acme-forge/ingredients/skills/*/x.pyc\n");
    expect(r.warnings).toContain("skill deploy: 1 file the Forge's git ignores is not imported: .claude/skills/deploy/x.pyc");
    expect(written).toBe(false);
  });

  it("a rule anchored at another folder does not", async () => {
    const { r, written } = await newForge("/ingredients/skills/*/x.pyc\n");
    expect(r.warnings.join("\n")).not.toMatch(/git ignores|could not ask git/);
    expect(written).toBe(true);
  });
});
