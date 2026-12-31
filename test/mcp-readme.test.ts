import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { runCli } from "./helpers/cli.js";

// Spec 35 §9 and Ruling 2: what the docs must say where they tell a team how to register the server.

const page = (name: string) => readFileSync(path.resolve(__dirname, "../docs", name), "utf8").replace(/\r\n/g, "\n");
const COMMANDS = page("commands.md");
const AI_CODER = page("ai-coder.md");
const ROADMAP = page("development.md");
const count = (text: string, needle: string) => text.split(needle).length - 1;

describe("craftar mcp — docs/ and --help", () => {
  it("--help names the command's contract and its options", () => {
    const help = runCli(["mcp", "--help"]).stdout.replace(/\s+/g, " ");
    expect(help).toContain(
      "Serve this workspace to an AI coder over the Model Context Protocol, on stdin and stdout: seven reading tools — status, diff, explain, recipes, ingredients, targets, doctor — with the data those commands print. Started by the AI coder, not typed. Reads only unless --allow-writes (doctor's dotnet probe aside, in a temporary directory it removes); reads without the network unless --fetch",
    );
    expect(help).toContain("--workspace <dir>");
    expect(help).toContain("--fetch");
    expect(help).toContain("--allow-writes");
  });

  it("the Commands row, the section, the registration snippet and the warning of Ruling 2 are there, once each", () => {
    expect(count(COMMANDS, "| `craftar mcp [--workspace <dir>] [--fetch] [--allow-writes]` |")).toBe(1);
    expect(count(AI_CODER, "# Craftar inside the AI coder\n")).toBe(1);
    expect(count(AI_CODER, '{ "mcpServers": { "craftar": { "command": "craftar", "args": ["mcp"] } } }')).toBe(1);
    expect(count(AI_CODER, "**the names of every profile of the Forge and the workspace an ingredient was imported from**")).toBe(1);
    expect(count(COMMANDS, "unless `ref` is a full commit SHA")).toBe(1);
  });

  it("craftar mcp is no longer listed as not built, nor as a later item", () => {
    expect(ROADMAP).not.toContain("`craftar ui`, `craftar mcp`) is not built yet");
    expect(ROADMAP).not.toContain("`craftar mcp` + Claude Code");
    // `craftar ui` left both lists when it was built (spec 36): `test/ui-readme.test.ts` holds that half.
    // the roadmap still names the shipped command, and the results paragraph says what is left out
    expect(count(ROADMAP, "`craftar mcp` (a read-only MCP server: seven reading tools for an AI coder, over stdin and stdout);")).toBe(1);
    expect(count(AI_CODER, "with three things left out")).toBe(1);
  });

  it("spec 40: the writing half is documented once", () => {
    expect(count(COMMANDS, "| `craftar mcp allow-writes [--workspace <dir>]` |")).toBe(1);
    expect(count(COMMANDS, "| `craftar mcp revoke-writes [--workspace <dir>]` |")).toBe(1);
    expect(count(AI_CODER, "**Letting it write.**")).toBe(1);
    expect(count(page("upgrading.md"), "## to 0.35.0\n")).toBe(1);
    expect(ROADMAP).not.toContain("writing tools for `craftar mcp` (`sync`, `add recipe`)");
    expect(COMMANDS + AI_CODER).not.toContain("; it reads only.");
  });
});
