import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { githubSlug } from "../src/core/docs-validate.js";

// docs/ is not in the npm package, so the README links to it by absolute URL (npm shows the README too) and
// the pages link to each other by relative path. Both are checked here against this checkout, without the network.
const ROOT = path.resolve(__dirname, "..");
const BLOB = "https://github.com/llima/craftar-cli/blob/main/";
const PAGES = ["README.md", ...readdirSync(path.join(ROOT, "docs")).filter((f) => f.endsWith(".md")).map((f) => `docs/${f}`)];
const read = (rel: string): string => readFileSync(path.join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");
/** The text without its fenced blocks. */
const unfenced = (text: string): string => text.replace(/^```[^\n]*\n[\s\S]*?^```$/gm, "");

function anchors(rel: string): Set<string> {
  const seen = new Map<string, number>();
  const out = new Set<string>();
  for (const m of unfenced(read(rel)).matchAll(/^#{1,6} (.+)$/gm)) {
    const slug = githubSlug(m[1]);
    const n = seen.get(slug) ?? 0;
    seen.set(slug, n + 1);
    out.add(n === 0 ? slug : `${slug}-${n}`);
  }
  // The anchors set by hand, before a paragraph that is no heading.
  for (const m of unfenced(read(rel)).matchAll(/<a id="([^"]+)"><\/a>/g)) out.add(m[1]);
  return out;
}

/** Every Markdown link destination outside fenced blocks and code spans. */
const links = (rel: string): string[] => [...unfenced(read(rel)).replace(/(`+)(?!`).*?(?<!`)\1(?!`)/g, "`").matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)].map((m) => m[1]);

describe("the README and docs/ link to files and headings that exist", () => {
  it.each(PAGES)("%s", (rel) => {
    const broken: string[] = [];
    for (const dest of links(rel)) {
      const own = dest.startsWith(BLOB);
      if (!own && /^[a-z][a-z0-9+.-]*:/i.test(dest)) continue;
      const [file, hash] = (own ? dest.slice(BLOB.length) : dest).split("#");
      const target = own ? path.normalize(file) : file === "" ? rel : path.join(path.dirname(rel), file);
      if (!existsSync(path.join(ROOT, target))) broken.push(dest);
      else if (hash !== undefined && !anchors(target).has(hash)) broken.push(dest);
    }
    expect(broken).toEqual([]);
  });

  it("the README has no relative link, and links to every page of docs/", () => {
    const dests = links("README.md");
    expect(dests.filter((d) => !d.startsWith("https://"))).toEqual([]);
    for (const p of PAGES.slice(1)) expect(dests.some((d) => d.split("#")[0] === BLOB + p), p).toBe(true);
  });

  it("the README keeps the headings that messages and published pages point to", () => {
    // "see README › Remote Forge" (src/), and the anchors used by plugins/craftar/README.md and craftar.dev.
    const a = anchors("README.md");
    for (const slug of ["remote-forge", "craftar-inside-the-ai-coder", "upgrading"]) expect(a.has(slug), slug).toBe(true);
  });
});
