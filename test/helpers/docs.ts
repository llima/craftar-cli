import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "../..");
// A Windows checkout holds the pages with CRLF; every assertion reads them as LF.
const read = (rel: string): string => readFileSync(path.join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");

/** One page of docs/, by file name. */
export const docsPage = (name: string): string => read(path.join("docs", name));

/** The README and every page of docs/: for what no page may say, and for what is said once. */
export const ALL_DOCS = [read("README.md"), ...readdirSync(path.join(ROOT, "docs")).filter((f) => f.endsWith(".md")).sort().map(docsPage)].join("\n");

/** How many times the documentation says `needle`; 0 when `page`, where it belongs, does not say it. */
export const countIn = (page: string, needle: string): number => (page.includes(needle) ? ALL_DOCS.split(needle).length - 1 : 0);
