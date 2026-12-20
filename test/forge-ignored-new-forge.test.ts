/**
 * A Forge folder that `import` creates inside a repository gets the same rule as one that exists: a skill file the
 * repository's git would ignore there is not imported, with the import warning; a Forge folder the repository ignores
 * whole, or one with no repository around it, imports every file. Real `git`, temp dirs.
 */
import { execFileSync } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { importClaudeCode } from "../src/importers/claude-code.js";
import { tmpDir, writeFiles } from "./helpers/forge.js";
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
const exists = (p: string) => fs.access(p).then(() => true, () => false);

async function setup(gitignore: string | null) {
  const root = await tmpDir("craftar-new-forge-");
  cleanups.push(() => removeWithRetry(root));
  if (gitignore !== null) {
    await writeFiles(root, { ".gitignore": gitignore });
    git(root, "init", "-q", "-b", "main");
    git(root, "add", "-A");
    git(root, "commit", "-qm", "init");
  }
  const ws = path.join(root, "ws");
  await writeFiles(ws, { ".claude/skills/deploy/SKILL.md": SKILL, ".claude/skills/deploy/__pycache__/x.pyc": "\u0000\u0001" });
  // The Forge folder does not exist yet: import creates it.
  const forge = path.join(root, "forges", "acme-forge");
  const r = await importClaudeCode({ workspaceRoot: ws, forgeRoot: forge, profileName: "acme" });
  return { forge, r };
}

describe("a Forge folder that import creates", () => {
  it("inside a repository: a skill file its git ignores there is not imported, and said", async () => {
    const { forge, r } = await setup("__pycache__/\n");
    expect(r.warnings).toContain("skill deploy: 1 file the Forge's git ignores is not imported: .claude/skills/deploy/__pycache__/x.pyc");
    expect(await exists(path.join(forge, "ingredients/skills/deploy/__pycache__/x.pyc"))).toBe(false);
    expect(await exists(path.join(forge, "ingredients/skills/deploy/SKILL.md"))).toBe(true);
  });

  it("inside a repository that ignores the Forge folder whole: every file is imported", async () => {
    const { forge, r } = await setup("__pycache__/\nforges/\n");
    expect(r.warnings.join("\n")).not.toMatch(/git ignores|could not ask git/);
    expect(await exists(path.join(forge, "ingredients/skills/deploy/__pycache__/x.pyc"))).toBe(true);
  });

  it("with no repository around it: every file is imported", async () => {
    const { forge, r } = await setup(null);
    expect(r.warnings.join("\n")).not.toMatch(/git ignores|could not ask git/);
    expect(await exists(path.join(forge, "ingredients/skills/deploy/__pycache__/x.pyc"))).toBe(true);
  });
});
