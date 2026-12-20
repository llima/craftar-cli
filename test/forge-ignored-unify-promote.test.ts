/**
 * Unify's cites (param-writes) and forge promote: both readers handle files git ignores in
 * a skill folder correctly. Real `git`, temp dirs.
 */
import { execFileSync } from "node:child_process";
import { afterEach, describe, expect, it } from "vitest";
import { loadForge } from "../src/core/forge.js";
import { checkParamWrites } from "../src/core/param-writes.js";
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

/** A base skill (profile globex) and its acme variant, `__pycache__/` ignored, committed. */
async function pair() {
  const s = await scenario(
    {
      ingredients: [
        { meta: { type: "skill", name: "deploy", layout: "dir" }, files: { "SKILL.md": SKILL("base") } },
        { meta: { type: "skill", name: "deploy--acme", as: "deploy", layout: "dir" }, files: { "SKILL.md": SKILL("acme") } },
      ],
      recipes: [recipe("base", ["skill/deploy"]), recipe("base--acme", ["skill/deploy--acme"])],
      profiles: [profile("acme", ["base--acme"]), profile("globex", ["base"])],
    },
    { config: { profile: "acme" } },
  );
  cleanups.push(s.cleanup);
  await writeFiles(s.forgeRoot, { ".gitignore": "__pycache__/\n" });
  git(s.forgeRoot, "init", "-q", "-b", "main");
  git(s.forgeRoot, "add", "-A");
  git(s.forgeRoot, "commit", "-qm", "init");
  return s;
}

describe("unify's cites reads what the loader reads", () => {
  it("a {{key}} cited only in a file git ignores does not count as the base already using it", async () => {
    const s = await pair();
    await writeFiles(s.forgeRoot, { "ingredients/skills/deploy/__pycache__/extra.md": "Uses {{acme_key}}.\n" });
    const f = await loadForge(s.forgeRoot);
    const outcome = await checkParamWrites(f, f.ingredients.get("skill/deploy")!, f.ingredients.get("skill/deploy--acme")!, "acme", [
      { key: "acme_key", default: "a", value: "b", sites: [{ file: "SKILL.md", hunk: 0 }], reused: false },
    ]).then(
      () => "no refusal",
      (e: Error) => e.message,
    );
    expect(outcome).not.toContain("already uses {{acme_key}}");
  });
});

describe("forge promote with a file git ignores in the skill it moves", () => {
  it("refuses before the proof, naming the ignored path, as 1.10.1 did", async () => {
    const s = await pair();
    await writeFiles(s.forgeRoot, { "ingredients/skills/deploy/__pycache__/x.pyc": Buffer.from([1, 2]) });
    const home = await tmpDir("craftar-home-");
    cleanups.push(() => removeWithRetry(home));
    const r = runCli(["forge", "promote", "skill/deploy", "--profile", "acme", "--forge", s.forgeRoot, "--dry-run"], { env: { CRAFTAR_HOME: home } });
    expect(r.code).not.toBe(0);
    expect(r.stderr).toContain("ingredients/skills/deploy/__pycache__/x.pyc is not held by git (ignored)");
    expect(r.stderr).not.toContain("scratch copy");
  }, CLI_SPAWN_TIMEOUT);
});
