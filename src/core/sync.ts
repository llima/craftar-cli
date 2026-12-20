import { filteredCitations, listParamFault, rendersListParams, undeclaredListWarning, undeclaredLists } from "./list-params.js";
import { promises as fs } from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { containRoot, escapeFileLine, escapeOf, escapeRefusal, escapingRows, readForgeFile, readForgeText, type Escape } from "./contain.js";
import YAML from "yaml";
import { loadForge, exists, listFiles, ingredientFiles, cleanTerminalUnsafe, FORGE_MANIFEST, type Forge } from "./forge.js";
import { lockSchemaFor } from "./native-targets.js";
import { resolve, substitute, type ParamLayer, type Resolution, type ResolvedIngredient, paramLayer, paramsFor, sectionKey, sectionsFor, listsOf } from "./resolve.js";
import { climbsOut, hashNormalized, isUtf8, legacyHash, stripBom, toLf } from "./text.js";
import { parseWorkspaceYaml } from "./workspace-yaml.js";
import { classifyForge, credentialFault, ensureTree, shownByRealPath, refHoldsCredentials, shownRef, ForgeFetchError, ForgeUnavailableError, NoCachedCopyError, fetchFailureText, type CachedTree, type GitRunner } from "./remote.js";
import { diskSource, type WorkspaceSource } from "./workspace-source.js";
import { resolveHome } from "./home-lock.js";
import { deepMerge } from "./merge.js";
import { canonicalValue, checkDeclaredOnce, expandSections, firstMarkerLine, markerLine, parseSections, projectSections, readsTargetSections, type ParsedSections } from "./sections.js";
import { placeholders, bodyFile, emittedFile, shellAtGate } from "./extract.js";
import { metadataCitations, metadataFileClash, renderedMeta } from "./metadata-params.js";
import { LOCK_SCHEMAS, LockSchema, WorkspaceConfigSchema, type Lock, type LockEntry, type LockEntryV3, type LockEntryV4, type LockEntryV5, type LockEntryV6, type LockEntryV7, type LockV2, type LockV3, type LockV4, type LockV5, type LockV6, type LockV7, type LockOwner, type Owner, type Target, type LegacyTarget, type WorkspaceConfig, isLegacyOwner, REMOVED_TARGET } from "../schema/index.js";
import { SchemaError, shownSchema } from "./schema-fault.js";
import { claudeCode } from "../emitters/claude-code.js";
import { kiro } from "../emitters/kiro.js";
import { AGENTS_MD_BUDGET_KEY, agentsMd } from "../emitters/agents-md.js";
import { cursor } from "../emitters/cursor.js";
import { copilot } from "../emitters/copilot.js";
import { agentSkills } from "../emitters/agent-skills.js";
import { codex } from "../emitters/codex.js";
import { antigravity } from "../emitters/antigravity.js";
import { opencode } from "../emitters/opencode.js";
import type { EmitBase, Emitter, PlannedFile } from "../emitters/types.js";
import { CAPABILITIES, written } from "./capabilities.js";
import { planServices } from "./services.js";
import { decodeForScan } from "./secrets.js";
import { INTEGRATIONS_PREFIX, readsIntegrations } from "./integrations.js";
import { appliesTo, carriedPath, carriedTo, carrierFile, effectiveTargets } from "../emitters/shared.js";
import { forgeFor, overriddenBase, readsLocalOverride, shownIngredientRef, shownLocalName } from "./profile-local.js";
import { familyOf } from "./profile-extends.js";
import { RULES_INDEX_KEY, RULES_INDEX_LINE, RULES_INDEX_TOKEN, belowGateLiteralWarning, ignoredValueWarning, undescribedRulesWarning, misplacedPlaceholderWarning, nonBodyPlaceholderWarning } from "./rules-index.js";

import { LOCK_FILE, WORKSPACE_FILE } from "./workspace-files.js";
export { LOCK_FILE, WORKSPACE_FILE };
export const LOCAL_FILE = "craftar.local.yaml";

export { AGENTS_MD_BUDGET_KEY };
/** The default AGENTS.md size budget in bytes. */
export const AGENTS_MD_DEFAULT_MAX_BYTES = 32768;

// Mapped, not Record<Target, Emitter>: an emitter in another target's slot does not compile (spec 18 §3.3).
const EMITTERS: { [T in Target]: Emitter<T> } = { "claude-code": claudeCode, kiro, "agents-md": agentsMd, cursor, copilot, "agent-skills": agentSkills, codex, antigravity, opencode };

/**
 * Runs one target's emitter on the walk of what the matrix says it writes. The walk warns about the
 * rest, so an emitter that returns before finishing it would lose warnings: that fails the plan.
 */
export async function emitFor<T extends Target>(t: T, emitter: Emitter<T>, base: EmitBase): Promise<PlannedFile[]> {
  const aimed = written(base.resolution, t, base.warn);
  const files = await emitter.emit({ ...base, aimed });
  if (!aimed.finished) throw new Error(`internal: the ${t} emitter returned before walking every ingredient aimed at it`);
  return files;
}

/** Where the Forge came from (spec 13 §5.3), for headers and `status --json`. Always set. */
export interface ForgeOrigin {
  kind: "path" | "remote";
  /** `forge:` as written (after the local merge). */
  source: string;
  /** The requested ref; null when none was given or the Forge is a path. */
  ref: string | null;
  /** The resolved branch when `ref` is null and the Forge is remote, else null. */
  defaultBranch: string | null;
  /** True only when this command fetched. */
  fetched: boolean;
  /** When the cached copy was last fetched (remote only). */
  fetchedAt?: string;
  /** `forge:` came from craftar.local.yaml. */
  fromLocalFile: boolean;
  /** A remote Forge's highest `vX.Y.Z` tag above a `vX.Y.Z` tag `ref`, as the fetch (or, without one, the cache) lists them; else null. */
  newerTag: string | null;
}

export interface Workspace {
  root: string;
  config: WorkspaceConfig;
  forge: Forge;
  origin: ForgeOrigin;
  /** Warnings from loading the workspace itself (spec 13 §4.2); `plan()` puts them first. */
  warnings: string[];
  /**
   * E40.1: the one warning of `warnings` that says a fetch failed and the cached copy was read, when it did — so a reader
   * asks this, never the warning's words. Present only then; no output carries the key.
   */
  fetchFallback?: string;
  /** Where its files are read; the disk when absent. A git source is for a check: `apply()` refuses it (spec 49 §5.2). */
  source?: WorkspaceSource;
}

const sourceOf = (ws: Workspace): WorkspaceSource => ws.source ?? diskSource(ws.root);

/**
 * How a command treats the network for a remote Forge (spec 13 §4.1, Ruling 6): `sync` fails when the
 * fetch fails; `read` warns and uses the cached copy; `no-fetch` never fetches (`targets`, spec 16 §7).
 */
export type FetchMode = "sync" | "read" | "no-fetch";

export interface LoadOptions {
  mode?: FetchMode;
  /** `--offline`: the cached copy, on purpose. No effect on a path Forge. */
  offline?: boolean;
  /** `$CRAFTAR_HOME`; defaults to `~/.craftar`. */
  home?: string;
  /** Refuse a remote Forge with this message before anything is fetched (`forge unify`, spec 13 §4.4). */
  refuseRemote?: (url: string) => string;
  /** Test seam: counts or fails the git calls of a remote load; absent, `defaultGit`. */
  git?: GitRunner;
  /**
   * When a sync-mode fetch fails and there is a cached copy, what the error's tail says (spec 37 §5.2):
   * - `"offline"` (default): "run with --offline to use the cached copy"
   * - `"fresh-copy"`: "repos clone reads the profile's repositories only from a fresh copy"
   * - `"mcp"`: "craftar mcp syncs a remote Forge only from a fresh fetch — run craftar sync --offline in a terminal to use the cached copy"
   */
  fetchHint?: "offline" | "fresh-copy" | "mcp";
}

/** The result of loading a Forge by its source before a profile is known (spec 28 §5.2). */
export interface LoadedForge {
  forge: Forge;
  origin: ForgeOrigin;
  /** Warnings of the load itself: the path Forge's ignored ref, the --offline / fetch-failure line. */
  warnings: string[];
  /** E40.1: the fetch-failure line of `warnings`, when a fetch failed and the cached copy was read. */
  fetchFallback?: string;
}


/** A workspace's configuration, merged and validated, before its Forge is loaded (spec 24 §5.1). */
export interface MergedConfig {
  config: WorkspaceConfig;
  /** `forge:` came from craftar.local.yaml. */
  fromLocalFile: boolean;
  /** Warnings of the merge itself (a local `forge:` override). */
  warnings: string[];
  /** The parsed base document exactly as `mergeWorkspaceConfig` received it (`{}` when empty). */
  base: unknown;
  /** The parsed local document exactly as `mergeWorkspaceConfig` received it (`null` when no file, `{}` when empty). */
  local: unknown | null;
}

export async function loadWorkspace(root: string, opts: LoadOptions = {}): Promise<Workspace> {
  root = path.resolve(root);
  return loadForgeFor(root, await readWorkspaceConfig(root), opts);
}

/**
 * The two workspace files read and merged, the Forge not loaded (spec 24 §5.1): what `doctor` needs to
 * know a Forge's kind and cache key even when the Forge does not load. The one reader of the files on disk; `readConfigFrom` reads a git source.
 */
export async function readWorkspaceConfig(root: string): Promise<MergedConfig> {
  root = path.resolve(root);
  const file = path.join(root, WORKSPACE_FILE);
  if (!(await exists(file)))
    throw new Error(
      `${WORKSPACE_FILE} not found in ${root} — run \`craftar init --workspace "${root}" --forge <dir> --profile <name>\` to start one, or \`craftar import --workspace "${root}" --from claude-code --forge <dir> --profile <name> --write-config\` to bring in an existing harness`,
    );
  const base = parseWorkspaceYaml(WORKSPACE_FILE, await fs.readFile(file, "utf8")) ?? {};
  const localFile = path.join(root, LOCAL_FILE);
  const local = (await exists(localFile)) ? parseWorkspaceYaml(LOCAL_FILE, await fs.readFile(localFile, "utf8")) ?? {} : null;
  return mergeWorkspaceConfig(base, local);
}

/**
 * The configuration a git source holds (spec 49 §5.2): `craftar.yaml` alone, as a clone reads it, so never
 * `craftar.local.yaml`; a line says so when that file is on disk. Null when the source holds no `craftar.yaml`.
 */
export async function readConfigFrom(root: string, source: WorkspaceSource): Promise<MergedConfig | null> {
  const bytes = await source.read(WORKSPACE_FILE);
  if (bytes === null) return null;
  const merged = mergeWorkspaceConfig(parseWorkspaceYaml(WORKSPACE_FILE, bytes.toString("utf8")) ?? {}, null);
  if (await exists(path.join(path.resolve(root), LOCAL_FILE))) merged.warnings.push(`${LOCAL_FILE} is not read: this checks what a clone would hold`);
  return merged;
}

/**
 * Everything `loadWorkspace` does after reading the two files (spec 23 §5.2): the credential check,
 * the merge, the schema, the Forge load and the warnings — for a configuration held in memory
 * (`craftar init`). `local` is null when there is no `craftar.local.yaml`.
 */
export async function loadWorkspaceConfig(root: string, base: unknown, localDoc: unknown | null, opts: LoadOptions = {}): Promise<Workspace> {
  return loadForgeFor(path.resolve(root), mergeWorkspaceConfig(base, localDoc), opts);
}

/**
 * The credential check, the merge and the schema (spec 24 §5.1). `localDoc` is null when there is no
 * `craftar.local.yaml` (`{}` when it exists but is empty), so the schema error names the local file
 * exactly when it exists.
 */
export function mergeWorkspaceConfig(base: unknown, localDoc: unknown | null): MergedConfig {
  const hasLocal = localDoc !== null;
  const local = localDoc ?? {};
  // Before anything can print the value: a credential in either file is refused by file and field (spec 13 §4.3).
  for (const [name, raw] of [[WORKSPACE_FILE, base], [LOCAL_FILE, local]] as const) {
    const value: unknown = raw !== null && typeof raw === "object" ? (raw as Record<string, unknown>).forge : undefined;
    if (typeof value === "string" && credentialFault(value))
      throw new Error(`${name} › forge holds credentials in the URL — remove them and let git authenticate (credential helper, SSH agent; see README › Remote Forge)`);
  }
  const fromLocalFile = local !== null && typeof local === "object" && Object.hasOwn(local, "forge");
  const parsed = WorkspaceConfigSchema.safeParse(deepMerge(base, local));
  // Named, as a Forge file is: a wrong-shape `overrides.sections` key fails here (spec 11 §5.2).
  if (!parsed.success) throw new SchemaError(`invalid ${WORKSPACE_FILE}${hasLocal ? ` (merged with ${LOCAL_FILE})` : ""}`, parsed.error);
  const config = parsed.data;
  const warnings: string[] = [];
  if (fromLocalFile) warnings.push(`Forge overridden by ${LOCAL_FILE} (${config.forge}) — do not commit ${LOCK_FILE} or the generated files`);
  return { config, fromLocalFile, warnings, base: base ?? {}, local: localDoc };
}

/** The Forge of a merged configuration — from its path, or from the cache for a URL (spec 24 §5.1). */
export async function loadForgeFor(root: string, merged: MergedConfig, opts: LoadOptions = {}): Promise<Workspace> {
  root = path.resolve(root);
  const { config, fromLocalFile } = merged;
  const loaded = await loadForgeSource(root, config.forge, config.ref ?? null, { ...opts, fromLocalFile });
  return workspaceOf(root, merged, loaded);
}

/**
 * Builds a Workspace from an already-loaded Forge (spec 28 §5.2): the order of `Workspace.warnings`
 * is path → `[...loaded.warnings, ...merged.warnings]`, remote → `[...merged.warnings, ...loaded.warnings]`.
 */
export function workspaceOf(root: string, merged: MergedConfig, loaded: LoadedForge): Workspace {
  const warnings: string[] =
    loaded.origin.kind === "path"
      ? [...loaded.warnings, ...merged.warnings]
      : [...merged.warnings, ...loaded.warnings];
  return { root, config: merged.config, forge: loaded.forge, origin: loaded.origin, warnings, ...(loaded.fetchFallback !== undefined ? { fetchFallback: loaded.fetchFallback } : {}) };
}

/** `source` is the value `craftar.yaml › forge` holds: a URL, or a path relative to `root`. */
export async function loadForgeSource(
  root: string,
  source: string,
  ref: string | null,
  opts: LoadOptions & { fromLocalFile?: boolean } = {},
): Promise<LoadedForge> {
  root = path.resolve(root);
  const fromLocalFile = opts.fromLocalFile ?? false;
  const warnings: string[] = [];
  if (classifyForge(source) === "url") {
    if (opts.refuseRemote) throw new Error(opts.refuseRemote(source));
    const { tree, origin, warning, fetchFailed } = await remoteTree(source, ref, opts, fromLocalFile);
    if (warning) warnings.push(warning);
    return { forge: await loadForge(tree, { home: resolveHome(opts.home) }), origin, warnings, ...(fetchFailed && warning ? { fetchFallback: warning } : {}) };
  }
  const forgeRoot = path.resolve(root, source);
  if (!(await exists(forgeRoot))) throw new ForgeUnavailableError(`Forge not found at ${await shownByRealPath(forgeRoot, resolveHome(opts.home))}`);
  // A path means the working tree as it is; a ref beside it is ignored, said out loud (Ruling 9).
  if (ref !== null) warnings.push(`${shownRef(ref)} is ignored: the Forge is a path (${source}), read as its working tree`);
  const origin: ForgeOrigin = { kind: "path", source, ref: null, defaultBranch: null, fetched: false, fromLocalFile, newerTag: null };
  return { forge: await loadForge(forgeRoot, { home: resolveHome(opts.home) }), origin, warnings };
}

const short = (sha: string) => sha.slice(0, 8);

/** Fetch (or not) by the rule of `opts.mode`, and say what was used (spec 13 §4.1, §4.8). */
async function remoteTree(
  url: string,
  ref: string | null,
  opts: LoadOptions,
  fromLocalFile: boolean,
): Promise<{ tree: string; origin: ForgeOrigin; warning: string | null; fetchFailed?: boolean }> {
  const home = resolveHome(opts.home);
  const mode = opts.mode ?? "read";
  const offline = opts.offline || mode === "no-fetch";
  const git = opts.git;
  const fetchHint = opts.fetchHint ?? "offline";
  const origin = (t: CachedTree): ForgeOrigin => ({
    kind: "remote",
    source: url,
    ref,
    defaultBranch: t.defaultBranch,
    fetched: t.fetched,
    ...(t.fetchedAt ? { fetchedAt: t.fetchedAt } : {}),
    fromLocalFile,
    newerTag: t.newerTag,
  });
  const used = (t: CachedTree) => `the cached copy at ${short(t.commit)}, fetched ${t.fetchedAt ?? "never"}`;
  if (offline) {
    let t: CachedTree;
    try {
      t = await ensureTree(url, ref, { home, offline: true, git });
    } catch (e) {
      if (!(e instanceof NoCachedCopyError)) throw e;
      // `targets` (no-fetch) takes no --offline: point at a command that fetches.
      throw new ForgeUnavailableError(`${e.message} — ${opts.offline ? "run without --offline once to fetch it" : "run craftar status once to fetch it"}`);
    }
    return { tree: t.dir, origin: origin(t), warning: opts.offline ? `Forge ${url} not fetched (--offline) — using ${used(t)}` : null };
  }
  try {
    const t = await ensureTree(url, ref, { home, git });
    return { tree: t.dir, origin: origin(t), warning: null };
  } catch (e) {
    if (!(e instanceof ForgeFetchError)) throw e;
    if (!e.cached)
      throw new ForgeUnavailableError(
        `cannot fetch the Forge ${url}: ${fetchFailureText(e.gitMessage)} — ${e.haveCopy ? `and the cached copy cannot resolve ${ref === null ? "the default branch" : refHoldsCredentials(ref) ? shownRef(ref) : ref}` : "and there is no cached copy to fall back on"}`,
      );
    if (mode === "sync") {
      const tail = fetchHint === "fresh-copy"
        ? "repos clone reads the profile's repositories only from a fresh copy"
        : fetchHint === "mcp"
          ? `craftar mcp syncs a remote Forge only from a fresh fetch — run craftar sync --offline in a terminal to use the cached copy (${short(e.cached.commit)} fetched ${e.cached.fetchedAt ?? "never"})`
          : `run with --offline to use the cached copy (${short(e.cached.commit)} fetched ${e.cached.fetchedAt ?? "never"})`;
      throw new Error(`cannot fetch the Forge ${url}: ${fetchFailureText(e.gitMessage)} — ${tail}`);
    }
    const t = await ensureTree(url, ref, { home, offline: true, git });
    return { tree: t.dir, origin: origin(t), warning: `Forge ${url} not fetched (${fetchFailureText(e.gitMessage)}) — using ${used(t)}`, fetchFailed: true };
  }
}

/**
 * The Forge and (optionally) the workspace a command operates on.
 * `--forge` names the Forge directly, `workspace` is undefined.
 * Otherwise the workspace's craftar.yaml gives both.
 */
export async function resolveForgeSource(opts: { forge?: string; workspace?: string } & LoadOptions): Promise<{ forge: Forge; workspace?: Workspace }> {
  if (opts.forge !== undefined && opts.workspace !== undefined) {
    throw new Error("pass either --forge or --workspace, not both — two sources for one Forge");
  }
  if (opts.forge !== undefined) {
    // A URL is not a directory to load: a remote Forge is read through a workspace that names it (spec 13 §4.4).
    if (classifyForge(opts.forge) === "url") throw new Error("--forge takes a directory; to read a remote Forge, run inside a workspace that names it");
    return { forge: await loadForge(path.resolve(opts.forge), { home: resolveHome(opts.home) }) };
  }
  const root = path.resolve(opts.workspace ?? ".");
  if (!(await exists(path.join(root, WORKSPACE_FILE)))) {
    throw new Error(
      `no ${WORKSPACE_FILE} in ${root} — run this inside a workspace, pass --workspace <dir>, or point at the Forge with --forge <dir>`,
    );
  }
  const workspace = await loadWorkspace(root, opts);
  return { forge: workspace.forge, workspace };
}

/**
 * The Forge a `forge` command operates on (spec 04 §4.3). `--forge` names it directly;
 * otherwise the workspace's craftar.yaml does. Both at once is ambiguous, so it fails.
 */
export async function resolveForge(opts: { forge?: string; workspace?: string } & LoadOptions): Promise<Forge> {
  return (await resolveForgeSource(opts)).forge;
}

/**
 * Which layer set a section value. Below Forge schema 10 the string union, byte for byte; at it (spec 54 §4.5) a
 * profile's or a recipe's value names its owner, in `ParamLayer`'s shape.
 */
export type SectionLayer = "default" | "profile" | "workspace" | { recipe: string } | { profile: string };

export interface Plan {
  resolution: Resolution;
  files: PlannedFile[];
  warnings: string[];
  /** Per ingredient ref, each section it declares, with the layer that filled it (spec 11 §5.3, for `explain`). */
  sections: Map<string, Array<{ file: string; name: string; layer: SectionLayer; targets?: Target[] }>>;
  /** Per ingredient ref, each `{{key}}` a file rendered for it cites, sorted, with the layer that filled it (spec 29 §4.1, for `explain`). */
  params: Map<string, Array<{ key: string; layer: ParamLayer }>>;
  /**
   * Each cited `{{key}}` no layer fills, the refs citing it, and the warning that says so (spec 24 §4.2);
   * `declaredBy` names the resolved ingredients that declare the key with no value — empty for a key nobody
   * declares that way (spec 29 §4.1).
   */
  missingParams: Array<{ key: string; refs: string[]; warning: string; declaredBy: string[] }>;
  /**
   * AGENTS.md size budget info: present when the plan includes an AGENTS.md file; null otherwise.
   * `explicit` is true when the key is present in resolved params with a valid value.
   */
  agentsMd: {
    bytes: number;
    maxBytes: number;
    explicit: boolean;
    /** Rules sorted by bytes desc, then name asc. */
    rules: Array<{ name: string; bytes: number; scoped: boolean }>;
    /** The exact warning line pushed into Plan.warnings, or null if within budget. */
    warning: string | null;
  } | null;
  /** Paths of planned texts reworded because of agents-md.primary, sorted (spec 41 §4.4); [] with the mode off. */
  reworded: string[];
  /**
   * Files a skipping target does not write because a carried skip left their content to the carrier's file (spec 61 §6.1, §9),
   * sorted by path: what `explain` answers for such a path and what the orphan reason names. [] for a workspace with no new target.
   */
  carried: Array<{ path: string; ingredient: string; writtenTo: string; carrier: string }>;
  /**
   * Kiro agent resources check (spec 41 §4.5–§4.6): null when the mode is off; otherwise holds
   * the hand-written entries that name files the plan does not write.
   */
  kiroResources: {
    unplanned: Array<{ agent: string; path: string }>;
    present: Array<{ agent: string; path: string }>;
    warning: string | null;
    /** Planned entries Kiro does not load through resources: a manual rule's steering file, a command (tech-debt E27.8). */
    manual: Array<{ agent: string; path: string }>;
    manualWarning: string | null;
  } | null;
  /**
   * Files where `{{craftar.rules.index}}` was expanded, sorted by path (spec 44 §4.4). Empty below schema 7, and when no list was expanded.
   */
  indexed: Array<{ path: string; rules: number }>;
  /**
   * What keeps Claude Code from reading AGENTS.md (spec 41 §4.7, spec 50 §4.1), read once by `plan()`: null unless
   * agents-md.primary is on and claude-code is a target. `doctor` reads it rather than the files again.
   */
  claudeMd: Awaited<ReturnType<typeof claudeMdBlocks>> | null;
  /**
   * The profile's overrides it resolves beside a root variant of the same output name (spec 56 §4.3), sorted; `[]` below
   * the gate and with no override. What refuses the sync, as an unset declared parameter does.
   */
  overrideConflicts: OverrideConflict[];
  /**
   * Spec 55 §4.8: the ingredients whose body or metadata cites a list key, sorted — `drift show` gives their files the reason
   * `cites a list param` and `drift promote` refuses them (D25). Empty below the list-params gate.
   */
  listCiting: string[];
}

/** A profile resolving its override `override` and the root variant `variant` whose `as` names the same output (spec 56 §4.3). */
export interface OverrideConflict {
  profile: string;
  override: string;
  variant: string;
}

/** The pairs of spec 56 §4.3 in a resolution: an override of the profile beside a root variant of its output name. */
export function overrideConflictsOf(forge: Forge, resolution: Resolution): OverrideConflict[] {
  if (!readsLocalOverride(forge.manifest)) return [];
  const p = resolution.profile.name;
  // Spec 54 O6: a parent's override is the whole family's, so a child's resolution is checked against its family's locals.
  const family = familyOf(forge, p).map((q) => forge.locals.get(q)?.ingredients).filter((l) => l !== undefined);
  if (!family.length) return [];
  const isOverride = (ov: Resolution["ingredients"][number]) => overriddenBase(forge, ov.ref) !== undefined && family.some((l) => l.get(ov.ref)?.dir === ov.dir);
  const out: OverrideConflict[] = [];
  for (const ov of resolution.ingredients) {
    if (!isOverride(ov)) continue; // not an override
    for (const other of resolution.ingredients) {
      if (other === ov || other.meta.type !== ov.meta.type || other.meta.as !== ov.meta.name) continue;
      out.push({ profile: p, override: ov.ref, variant: other.ref });
    }
  }
  return out.sort((a, b) => a.override.localeCompare(b.override) || a.variant.localeCompare(b.variant));
}

/** The one line of the refusal, naming refs only (spec 56 §4.3). */
export function overrideConflictLine(c: OverrideConflict): string {
  const name = c.override.split("/")[1] ?? "";
  return `profile ${shownLocalName(c.profile, "profile")} resolves its override ${shownIngredientRef(c.override)} and the root variant ${shownIngredientRef(c.variant)} (as: ${shownLocalName(name, "name")}) — remove one from its recipes`;
}

/** The refusal block, without the `error: ` prefix; `thenSync` is `init`'s form, as `unsetRefusal`'s. */
export function overrideRefusal(conflicts: OverrideConflict[], opts: { thenSync?: boolean } = {}): string {
  return [
    `${conflicts.length} override(s) beside a root variant of the same output — ${opts.thenSync ? "craftar.yaml written, sync not run" : "nothing written"}`,
    ...conflicts.map((c) => `  ${overrideConflictLine(c)}`),
  ].join("\n");
}

/** What stands where a sync's file counts would (`next sync:`, `first sync:`). */
export function overrideRefused(conflicts: OverrideConflict[]): string {
  return `refused — ${overrideConflictLine(conflicts[0])}${conflicts.length > 1 ? ` (and ${conflicts.length - 1} more)` : ""}`;
}

/** The refusal in one line (`workspaces`, `forge impact`, `craftar ui`, `kiroReport`). */
export function overrideSummary(conflicts: OverrideConflict[]): string {
  return `sync refused: ${overrideConflictLine(conflicts[0])}${conflicts.length > 1 ? ` (and ${conflicts.length - 1} more)` : ""}`;
}

/** Declared keys with no default that no layer fills, with the ingredients declaring them (spec 24 §4.2) — cited or not. */
export function declaredWithoutValue(p: Pick<Plan, "resolution">): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const ing of p.resolution.ingredients) {
    const values = paramsFor(ing, p.resolution);
    // `paramsFor` already holds the ingredient's own default, so a key it lacks has neither default nor value.
    for (const key of Object.keys(ing.meta.params ?? {})) {
      // At the rules-index gate, skip the key (spec 44 §4.2)
      if (p.resolution.rulesIndex && key === RULES_INDEX_KEY) continue;
      if (Object.hasOwn(values, key)) continue;
      out.set(key, [...(out.get(key) ?? []), ing.ref]);
    }
  }
  return out;
}

/** A declared parameter with no value that a planned file cites: what refuses a sync (spec 29 §3). */
export interface UnsetParam {
  key: string;
  declaredBy: string[];
  citedBy: string[];
}

/** The unset declared parameters of a plan, in `missingParams` order (sorted by key). */
export function unsetDeclared(p: Plan): UnsetParam[] {
  return p.missingParams.filter((m) => m.declaredBy.length > 0).map((m) => ({ key: m.key, declaredBy: m.declaredBy, citedBy: m.refs }));
}

/**
 * The refusal block of spec 29 §4.1, without the `error: ` prefix. `thenSync` is `init`'s form: it has just written
 * `craftar.yaml`, so its first line says that instead of "nothing written", and its fix line ends with the sync to run.
 */
export function unsetRefusal(unset: UnsetParam[], opts: { thenSync?: boolean } = {}): string {
  const width = Math.max(...unset.map((u) => u.key.length));
  return [
    `${unset.length} declared parameter(s) have no value — ${opts.thenSync ? "craftar.yaml written, sync not run" : "nothing written"}`,
    ...unset.map((u) => `  ${u.key.padEnd(width)}  declared by ${u.declaredBy.join(", ")} · cited by ${u.citedBy.join(", ")}`),
    `  fix: set each under params in the profile, or under overrides.params in craftar.yaml${opts.thenSync ? ", then run craftar sync" : ""}`,
  ].join("\n");
}

/** What stands where a sync's file counts would: `next sync:` (`add recipe`, `init --no-sync`) and `first sync:` (the interactive `init`). */
export function unsetRefused(unset: UnsetParam[]): string {
  return `refused — ${unset.length} declared parameter(s) have no value (${unset.map((u) => u.key).join(", ")})`;
}

/** The refusal in one line, for a row that has no room for the block (`workspaces`, `forge impact`). */
export function unsetSummary(unset: UnsetParam[]): string {
  return `sync refused: declared parameter(s) with no value: ${unset.map((u) => u.key).join(", ")}`;
}

/**
 * Non-null when the plan has an AGENTS.md, the budget is explicit, maxBytes > 0, and bytes > maxBytes.
 * Used by CLI surfaces that fail on an explicit budget violation.
 */
export function agentsMdOverBudget(p: Plan): { bytes: number; maxBytes: number } | null {
  if (!p.agentsMd) return null;
  const { bytes, maxBytes, explicit } = p.agentsMd;
  if (!explicit) return null;
  if (maxBytes === 0) return null;
  if (bytes <= maxBytes) return null;
  return { bytes, maxBytes };
}

/** The message for an explicit AGENTS.md budget violation. */
export function agentsMdOverBudgetMessage(o: { bytes: number; maxBytes: number }): string {
  return `AGENTS.md is ${o.bytes} bytes, over the budget of ${o.maxBytes} set by ${AGENTS_MD_BUDGET_KEY}`;
}

/** The message for an AGENTS.md over the default budget (no budget set). */
export function agentsMdOverDefaultMessage(o: { bytes: number; maxBytes: number }): string {
  return `AGENTS.md is ${o.bytes} bytes, over the default budget of ${o.maxBytes}`;
}

/** What shrinks AGENTS.md: the two kinds of rule body it holds. */
export const AGENTS_MD_SHRINK = "move always-on rules to inclusion: fileMatch, write scoped rules to their own files (target claude-code or kiro)";
/** The fix for an explicit AGENTS.md budget violation. */
export const AGENTS_MD_BUDGET_FIX = `${AGENTS_MD_SHRINK}, or raise ${AGENTS_MD_BUDGET_KEY}`;

/**
 * The refusal block for an explicit AGENTS.md budget violation, without the `error: ` prefix.
 */
export function agentsMdRefusal(o: { bytes: number; maxBytes: number }): string {
  return `${agentsMdOverBudgetMessage(o)}\n  fix: ${AGENTS_MD_BUDGET_FIX}`;
}

/** A path as the Forge names it: relative to its root, POSIX separators. */
function forgeRel(forge: Forge, abs: string): string {
  return path.relative(forge.root, abs).split(path.sep).join("/");
}

/** The strongest layer that sets section `name` of `key` (Ruling 15); at schema 10 a profile or a recipe by name (spec 54 §4.5). */
function layerOf(resolution: Resolution, key: string, name: string): SectionLayer {
  const has = (m: Record<string, Record<string, string>>) => Object.hasOwn(m, key) && Object.hasOwn(m[key], name);
  const { recipes, parents, profile, workspace } = resolution.sectionLayers;
  if (has(workspace)) return "workspace";
  if (has(profile)) return resolution.recipeSections ? { profile: resolution.profile.name } : "profile";
  // Spec 54 §5.5: a value only a parent gives names that parent.
  const parent = parents.setBy.get(`${key}\0${name}`);
  if (parent !== undefined) return { profile: parent };
  const recipe = recipes.setBy.get(`${key}\0${name}`);
  if (recipe !== undefined) return { recipe };
  return "default";
}

/** A layer as a warning names it: `the workspace`, `profile <p>` or `recipe <r>`. */
function layerLabel(resolution: Resolution, layer: SectionLayer): string {
  if (layer === "workspace") return "the workspace";
  if (typeof layer === "object" && "recipe" in layer) return `recipe ${layer.recipe}`;
  if (typeof layer === "object") return `profile ${layer.profile}`;
  return `profile ${resolution.profile.name}`;
}

/**
 * The section pass of `plan()` (spec 11 §6.6 steps 1–5): parse every body file of every resolved
 * ingredient (a malformed marker throws, whichever targets resolve), warn on marker lines in files
 * not every target renders, fail a `schema: 1` Forge that holds a marker (Ruling 7/21), and warn on
 * section values that apply to nothing.
 */
async function sectionPass(forge: Forge, resolution: Resolution, warnings: string[]) {
  const parsed = new Map<string, ParsedSections>(); // abs path → parse
  const declared = new Map<string, Set<string>>(); // section key → names declared by resolved ingredients
  const byRef: Plan["sections"] = new Map();
  let firstMarker: string | null = null;
  const parseOpts = { targets: readsTargetSections(forge.manifest), targetSchema: forge.manifest.schema };
  for (const ing of resolution.ingredients) {
    const key = sectionKey(ing.meta);
    const names = declared.get(key) ?? new Set<string>();
    declared.set(key, names);
    // Spec 50 §15 item 11: at the metadata gate a file may not be spelled as forge diff names a metadata field — for
    // every type, as forge diff checks.
    if (ing.meta.type === "mcp" && !resolution.metadataParams) continue; // no file, so no marker: a value keyed mcp/<name> is warned below
    const rels = await ingredientFiles(ing);
    const clash = resolution.metadataParams ? metadataFileClash(ing.ref, rels) : null;
    if (clash) throw new Error(clash);
    if (ing.meta.type === "mcp") continue;
    const files: Array<{ rel: string; p: ParsedSections }> = [];
    for (const rel of rels) {
      if (rel === "ingredient.yaml") continue;
      const abs = path.join(ing.dir, rel);
      if (bodyFile(ing.meta, rel, ing.dir, forge.manifest.schema)) {
        const p = parseSections(await readForgeText(ing.forgeRoot, abs), forgeRel(forge, abs), ing.ref, parseOpts);
        parsed.set(abs, p);
        files.push({ rel, p });
        if (p.sections.length && firstMarker === null) firstMarker = `${p.file}:${p.sections[0].line}`;
        // Edge case: a service file with a targeted section fails the plan
        if (ing.meta.type === "service") {
          for (const s of p.sections) {
            if (s.targets) {
              throw new Error(`${ing.ref} ${rel}: section ${s.name} names targets, but a service file is written for no target — remove targets=`);
            }
          }
        }
        // Edge case 14: warn if a targeted section reaches no target that writes the ingredient
        const effTargets = effectiveTargets(ing.meta, resolution);
        // Spec 51 §4.6: Kiro copies a skill's shell file as bytes, so what claude-code renders there reaches Kiro raw.
        if (shellAtGate(ing.meta, rel, forge.manifest.schema) && resolution.targets.includes("kiro") && appliesTo(effTargets, "kiro") && CAPABILITIES.kiro[ing.meta.type].state !== "unsupported") {
          const keys = new Set([...Object.keys(ing.meta.params ?? {}), ...Object.keys(resolution.params)]);
          const text = await readForgeText(ing.forgeRoot, abs);
          if (p.sections.length || [...placeholders(text), ...filteredCitations(text, listsOf(resolution))].some((k) => keys.has(k))) warnings.push(`${ing.ref} ${rel}: kiro copies it as bytes — its sections and params are not rendered there`);
        }
        for (const s of p.sections) {
          if (s.targets) {
            const reaches = s.targets.some((t) =>
              appliesTo(effTargets, t) && CAPABILITIES[t][ing.meta.type].state !== "unsupported"
            );
            if (!reaches) {
              warnings.push(`${ing.ref} ${rel}: section ${s.name} reaches no target that writes ${ing.ref} (targets=${s.targets.join(",")})`);
            }
          }
        }
      } else if (emittedFile(ing.meta, rel, ing.dir)) {
        // A file emitted but not every target renders as text keeps its markers; one, whatever its extension, is warned, never dropped
        // silently. Every marker form contains "craftar:section", so a file without it is not decoded.
        const bytes = await readForgeFile(ing.forgeRoot, abs);
        if (bytes.includes("craftar:section") && toLf(stripBom(bytes.toString("utf8"))).split("\n").some((l) => markerLine(l) !== null)) {
          warnings.push(`${ing.ref} ${rel}: section markers are read only in files every target renders as text — copied with them`);
        }
      }
      // A file no target emits is skipped silently (0.8.2) — not read for sections, not warned
    }
    checkDeclaredOnce(ing.ref, files.map((f) => f.p));
    const list: Plan["sections"] extends Map<string, infer V> ? V : never = [];
    for (const { rel, p } of files) {
      for (const s of p.sections) {
        names.add(s.name);
        list.push({ file: rel, name: s.name, layer: layerOf(resolution, key, s.name), ...(s.targets ? { targets: s.targets } : {}) });
      }
    }
    if (list.length) byRef.set(ing.ref, list);
  }

  // The schema gate (Ruling 7, §6.14): only the bodies this workspace resolves, after every parse error.
  if (firstMarker !== null && forge.manifest.schema === 1) {
    throw new Error(
      `${FORGE_MANIFEST} declares schema: 1, but ${firstMarker} holds a section marker — set schema: 2 in ${FORGE_MANIFEST}, ` +
        `so that craftar 0.6.2 and older refuse this Forge instead of emitting the markers`,
    );
  }

  // Values that apply to nothing (Ruling 12): an unknown key always; an unknown name only on a resolved key.
  const forgeKeys = new Set([...forgeFor(forge, resolution.profile.name).ingredients.values()].map((i) => sectionKey(i.meta)));
  const said = new Set<string>();
  const say = (w: string) => {
    if (!said.has(w)) warnings.push(w);
    said.add(w);
  };
  for (const [key, values] of Object.entries(resolution.sections)) {
    for (const name of Object.keys(values)) {
      const layer = layerLabel(resolution, layerOf(resolution, key, name));
      if (!forgeKeys.has(key)) say(`section key ${key} in ${layer} names no ingredient in the Forge`);
      else if (declared.has(key) && !declared.get(key)!.has(name)) say(`${layer} sets section ${name} of ${key}, which has no such marker`);
    }
  }
  return { parsed, byRef };
}

/**
 * The output guard (spec 11 §6.6 step 6, Ruling 19): a rendered body file never holds a marker
 * line. When one does, it came from a value; name the first value that carries one.
 */
function guardOutput(ing: ResolvedIngredient, file: string, out: string, p: ParsedSections, resolution: Resolution, params: Record<string, unknown>, owner: Owner): void {
  const line = firstMarkerLine(out);
  if (line === null) return;
  const key = sectionKey(ing.meta);
  const values = sectionsFor(ing, resolution);
  let from = "a section or param value";
  const q = projectSections(p, owner);
  const section = q.sections.find((s) => Object.hasOwn(values, s.name) && firstMarkerLine(substitute(canonicalValue(values[s.name]), params, listsOf(resolution))) !== null);
  if (section) from = `${layerLabel(resolution, layerOf(resolution, key, section.name))}, section ${section.name}`;
  else {
    const k = placeholders(expandSections(q, values)).find((x) => Object.hasOwn(params, x) && /<!--[ \t]*\/?[ \t]*craftar:section/.test(String(params[x])));
    if (k !== undefined) from = `param ${k}`;
  }
  throw new Error(`${ing.ref} ${file}: the rendered text holds a section marker on line ${line} (from ${from}) — a value cannot open or close a section`);
}

/** A workspace-relative path that resolves above the workspace root once joined under it (`path.join`, never `path.resolve`). */
const outsideWorkspace = climbsOut;

/**
 * Fails a plan holding a path outside the workspace (0.17.3). It catches what leaves the workspace, whatever built
 * the path; a path that leaves its own folder and stays inside (`.claude/scripts/../x`) is the schema's to refuse.
 */
export function assertInsideWorkspace(files: PlannedFile[]): void {
  const f = files.find((x) => outsideWorkspace(x.path));
  if (f) throw new Error(`${f.ingredient} would write ${f.path}, outside the workspace — refused`);
}

export async function plan(ws: Workspace): Promise<Plan> {
  const resolution = resolve(ws.forge, ws.config);
  // The workspace's own warnings first, always: drift show prints the plan's own by slicing them off (E9.14).
  const warnings = [...ws.warnings, ...resolution.warnings];
  const hasService = resolution.ingredients.some((ing) => ing.meta.type === "service");
  if (resolution.targets.length === 0) {
    warnings.push(
      hasService
        ? "no target resolved — only the service files under .craftar/ are written"
        : "no targets resolved — nothing will be emitted and every file in craftar.lock becomes an orphan (an empty list in craftar.local.yaml replaces the workspace's)",
    );
  }
  // Spec 55 §4.2: a list key's declarations and values fail the plan before anything renders; a YAML list for a key nobody
  // declares a list renders as before and warns, at the gate only.
  // The profile layer is the family merged (spec 54 §5.3): each value is named by the profile that gives it.
  const profileLayers = (() => {
    const by = new Map<string, Record<string, unknown>>();
    for (const [k, v] of Object.entries(resolution.paramLayers.profile)) {
      const owner = resolution.paramLayers.profileOf?.get(k) ?? resolution.profile.name;
      if (!by.has(owner)) by.set(owner, {});
      by.get(owner)![k] = v;
    }
    return [...by].map(([owner, values]) => ({ name: `profile ${owner}`, values }));
  })();
  const listFault = listParamFault(
    resolution.listKeys,
    resolution.ingredients,
    resolution.recipes.map((n) => forgeFor(ws.forge, ws.config.profile).recipes.get(n)!).filter(Boolean),
    [
      ...profileLayers,
      { name: "the workspace", values: resolution.paramLayers.workspace },
    ],
  );
  if (listFault) throw new Error(listFault);
  if (rendersListParams(ws.forge.manifest)) {
    const layers = [
      ...resolution.recipes.flatMap((n) => {
        const r = forgeFor(ws.forge, ws.config.profile).recipes.get(n);
        return r ? [{ name: `recipe ${n}`, values: Object.fromEntries(Object.entries(r.params).map(([k, v]) => [k, v.default])) }] : [];
      }),
      ...profileLayers,
      { name: "the workspace", values: resolution.paramLayers.workspace },
    ];
    for (const u of undeclaredLists(resolution.listKeys, layers)) warnings.push(undeclaredListWarning(u.key, u.layer));
  }
  const sections = await sectionPass(ws.forge, resolution, warnings);

  if (ws.forge.ignoreUnchecked) {
    warnings.push("could not ask git which Forge files it ignores; every file is read");
  }

  /** Unresolved placeholder → refs of the ingredients citing it. */
  const missingParams = new Map<string, Set<string>>();
  /** Ingredient ref → the placeholders the files rendered for it cite, after section expansion. */
  const cited = new Map<string, { ing: ResolvedIngredient; keys: Set<string> }>();
  /** Warnings said once per plan, for warnOnce (spec 34 §5.2). */
  const warnedOnce = new Set<string>();
  /** Per-rule byte sizes for AGENTS.md budget, collected by the agents-md emitter. */
  const agentsMdRules: Array<{ name: string; bytes: number; scoped: boolean }> = [];
  /** Paths reworded by agents-md.primary (spec 41 §4.4). */
  const rewordedPaths = new Set<string>();
  /** Kiro agent resources recorded for the check (spec 41 §4.5). */
  const kiroResourceRecords: Array<{ agent: string; path: string }> = [];
  /** Rules index expansion results (spec 44 §4.4). */
  const indexRecords: Array<{ path: string; rules: number; undescribed: string[]; misplaced?: number[]; expanded?: boolean }> = [];
  /** Ingredients whose body or metadata cites a list key (spec 55 §4.8). */
  const listCiting = new Set<string>();
  /** Below-gate literals: `ref (file)` for each rendered text that holds `{{craftar.rules.index}}` alone on a line (spec 44 §4.2). */
  const belowGateLiterals = new Set<string>();
  const source = sourceOf(ws);
  const ctx: EmitBase = {
    forge: ws.forge,
    resolution,
    workspaceRoot: ws.root,
    async readExisting(rel: string) {
      // A planned path that escapes is never read: to the emitters it is a new file (spec 48 §4.3).
      if (await source.escape(rel)) return null;
      return source.read(rel);
    },
    async text(ing: ResolvedIngredient, file: string, owner: Owner) {
      const abs = path.join(ing.dir, file);
      const missing = new Set<string>();
      const params = paramsFor(ing, resolution);
      // Sections first, then params (spec 11 §6.4), in body files only (§6.5, 0.8.2).
      const parsed = bodyFile(ing.meta, file, ing.dir, ws.forge.manifest.schema) ? sections.parsed.get(abs) : null;
      // Every body file of a resolved ingredient was parsed and gated in the section pass; a miss here means the file is
      // outside the ingredient directory, behind a symlinked directory that listFiles did not descend into, or spelled
      // with different letter case on a case-insensitive file system.
      // Tested before the read, so what lies behind such a path is not read; a path that is plainly missing stays its ENOENT.
      if (parsed === undefined && (await exists(abs)))
        throw new Error(
          `${forgeRel(ws.forge, abs)}: ${ing.ref} declares a file outside its directory, behind a symlinked directory, or spelled differently from the file on disk — keep the file inside ${forgeRel(ws.forge, ing.dir)} and spell the declared path as it is on disk`,
        );
      const raw = await readForgeText(ing.forgeRoot, abs);
      const expanded = parsed ? expandSections(parsed, sectionsFor(ing, resolution), owner) : toLf(stripBom(raw));
      const out = substitute(expanded, params, listsOf(resolution, `${ing.ref} ${file}`), missing);
      if (parsed) guardOutput(ing, file, out, parsed, resolution, params, owner);
      // Every file rendered here, body file or not: `explain` names each key the refusal can name (spec 29 §4.1).
      const c = cited.get(ing.ref) ?? { ing, keys: new Set<string>() };
      const filtered = filteredCitations(expanded, listsOf(resolution));
      if (filtered.length) listCiting.add(ing.ref);
      for (const key of [...placeholders(expanded), ...filtered]) {
        // At the gate, drop the key from cited (spec 44 §4.2)
        if (resolution.rulesIndex && key === RULES_INDEX_KEY) continue;
        c.keys.add(key);
      }
      if (c.keys.size) cited.set(ing.ref, c);
      for (const key of missing) {
        // At the gate, drop the key from missing (spec 44 §4.2)
        if (resolution.rulesIndex && key === RULES_INDEX_KEY) continue;
        missingParams.set(key, (missingParams.get(key) ?? new Set<string>()).add(ing.ref));
      }
      // Below the gate, track literals for the warning (spec 44 §4.2)
      if (!resolution.rulesIndex && RULES_INDEX_LINE.test(out)) {
        belowGateLiterals.add(`${ing.ref} (${file})`);
      }
      return out;
    },
    meta<I extends ResolvedIngredient>(ing: I): I["meta"] {
      if (!resolution.metadataParams) return ing.meta;
      const missing = new Set<string>();
      const out = renderedMeta(ing.meta, paramsFor(ing, resolution), ing.ref, listsOf(resolution), missing);
      // Counted wherever a body's citation is (spec 50 §5.3); the rules index's token is never a parameter.
      const c = cited.get(ing.ref) ?? { ing, keys: new Set<string>() };
      for (const key of metadataCitations(ing.meta, listsOf(resolution))) {
        if (key === RULES_INDEX_KEY) continue;
        c.keys.add(key);
        if (listsOf(resolution).keys.has(key)) listCiting.add(ing.ref);
      }
      if (c.keys.size) cited.set(ing.ref, c);
      for (const key of missing) {
        if (key === RULES_INDEX_KEY) continue;
        missingParams.set(key, (missingParams.get(key) ?? new Set<string>()).add(ing.ref));
      }
      return out;
    },
    bytes(ing: ResolvedIngredient, file: string) {
      return readForgeFile(ing.forgeRoot, path.join(ing.dir, file));
    },
    warn(msg: string) {
      warnings.push(msg);
    },
    missing(key: string, ref: string) {
      // At the gate, drop the key (spec 44 §4.2)
      if (resolution.rulesIndex && key === RULES_INDEX_KEY) return;
      missingParams.set(key, (missingParams.get(key) ?? new Set<string>()).add(ref));
    },
    warnOnce(msg: string) {
      if (!warnedOnce.has(msg)) {
        warnedOnce.add(msg);
        warnings.push(msg);
      }
    },
    reportAgentsMdRule(name: string, bytes: number, scoped: boolean) {
      agentsMdRules.push({ name, bytes, scoped });
    },
    reportReworded(path: string) {
      rewordedPaths.add(path);
    },
    reportKiroResource(agent: string, path: string) {
      kiroResourceRecords.push({ agent, path });
    },
    reportIndex(entry: { path: string; rules: number; undescribed: string[]; expanded?: boolean }) {
      indexRecords.push(entry);
    },
  };
  const files: PlannedFile[] = [];
  for (const t of resolution.targets) {
    const em = EMITTERS[t];
    if (!em) {
      warnings.push(`target "${t}" has no emitter yet`);
      continue;
    }
    files.push(...(await emitFor(t, em, ctx)));
  }
  // Service files are planned after the target loop (spec 31 §5.3, choice 24) and before the
  // containment check, so assertInsideWorkspace, the missing-param collection and the duplicate-path
  // guard all cover the service files.
  files.push(...(await planServices(ctx)));
  assertInsideWorkspace(files);

  // Warn about files git ignores in the Forge (once per dir skill with leftOut that the plan writes).
  // The warning names the ref in its own words, only when a file would have been written for that skill.
  const plannedRefs = new Set(files.map((f) => f.ingredient));
  for (const ing of resolution.ingredients) {
    if (!ing.leftOut?.length) continue;
    if (ing.meta.type !== "skill" || ing.meta.layout !== "dir") continue;
    if (!plannedRefs.has(ing.ref)) continue;
    const forgeRelDir = path.relative(ws.forge.root, ing.dir).split(path.sep).join("/");
    const paths = ing.leftOut.map((f) => cleanTerminalUnsafe(`${forgeRelDir}/${f}`));
    const shown = paths.slice(0, 3);
    const more = paths.length > 3 ? `, and ${paths.length - 3} more` : "";
    const word = paths.length === 1 ? "file" : "files";
    const verb = paths.length === 1 ? "is" : "are";
    warnings.push(`${ing.ref}: ${paths.length} ${word} git ignores in the Forge ${verb} not read: ${shown.join(", ")}${more}`);
  }

  const missing: Plan["missingParams"] = [];
  const declared = declaredWithoutValue({ resolution });
  // Keys declared by ANY resolved ingredient (with or without default) — for the warning condition
  const declaredByAny = new Set<string>();
  for (const ing of resolution.ingredients) {
    for (const key of Object.keys(ing.meta.params ?? {})) {
      declaredByAny.add(key);
    }
  }
  for (const [key, refs] of [...missingParams].sort(([a], [b]) => a.localeCompare(b))) {
    const warning = `param "${key}" has no value in any layer — left verbatim (${[...refs].sort().join(", ")})`;
    const declaredBy = [...(declared.get(key) ?? [])].sort();
    // Warn when the key is declared by ANY resolved ingredient (with or without default), or when it
    // is under `integrations.` in a Forge at schema 3+. An undeclared key is left silently.
    if (declaredByAny.has(key) || (readsIntegrations(ws.forge.manifest) && key.startsWith(INTEGRATIONS_PREFIX))) {
      warnings.push(warning);
    }
    missing.push({ key, refs: [...refs].sort(), warning, declaredBy });
  }
  const params: Plan["params"] = new Map();
  for (const [ref, { ing, keys }] of cited) {
    params.set(ref, [...keys].sort((a, b) => a.localeCompare(b)).map((key) => ({ key, layer: paramLayer(key, ing, resolution) })));
  }
  // Duplicate path guard
  const seen = new Map<string, string>();
  for (const f of files) {
    const prev = seen.get(f.path);
    if (prev) warnings.push(`two ingredients write ${f.path}: ${prev} and ${f.ingredient} (last wins)`);
    seen.set(f.path, f.ingredient);
  }

  // AGENTS.md size budget: computed after the target loop, warning pushed by plan() (spec 15 §4.5 reserves
  // the single agents-md warning for references).
  const planned = dedupeLastWins(files);
  const agentsMd = computeAgentsMdBudget(planned, resolution, agentsMdRules, warnings);

  // Collect reworded paths (spec 41 §4.4)
  const reworded = [...rewordedPaths].sort();

  // Kiro agent resources check (spec 41 §4.5–§4.6): null when the mode is off
  // Existence only (lstat): a hand-written entry's file is never read.
  const onDisk = (rel: string) => sourceOf(ws).exists(rel);
  const kiroResources = await computeKiroResources(planned, kiroResourceRecords, onDisk, warnings, resolution.primary, resolution);

  // CLAUDE.md blocking check (spec 41 §4.7): only when the mode is on and claude-code is a target
  let claudeMd: Plan["claudeMd"] = null;
  if (resolution.primary && resolution.targets.includes("claude-code")) {
    claudeMd = await claudeMdBlocks((rel) => source.read(rel)); // not planned paths: read as they are (spec 48 §5 edge 5)
    if (claudeMd.blocking.length > 0) {
      warnings.push(claudeMdBlockedMessage(claudeMd.blocking[0]));
    }
  }

  // Rules-index warnings (spec 44 §4.2):
  // - Below the gate: one line for all literals
  // - At the gate: one line per layer that holds a value for the key
  if (!resolution.rulesIndex) {
    // Below the gate: warn about literals
    if (belowGateLiterals.size > 0) {
      const sorted = [...belowGateLiterals].sort();
      warnings.push(belowGateLiteralWarning(sorted));
    }
  } else {
    // At the gate: warn about values in layers (order: recipe, profile, workspace, then ingredient refs sorted)
    const { recipes, profile, workspace } = resolution.paramLayers;
    // Recipe that provides a default for the key
    const recipeWithKey = recipes.get(RULES_INDEX_KEY);
    if (recipeWithKey !== undefined) {
      warnings.push(ignoredValueWarning(`recipe ${recipeWithKey}`));
    }
    // Profile params
    if (Object.hasOwn(profile, RULES_INDEX_KEY)) {
      warnings.push(ignoredValueWarning(`profile ${resolution.profile.name}`));
    }
    // Workspace overrides.params
    if (Object.hasOwn(workspace, RULES_INDEX_KEY)) {
      warnings.push(ignoredValueWarning("workspace"));
    }
    // Ingredient's own params default (sorted by ref)
    const ingRefs: string[] = [];
    for (const ing of resolution.ingredients) {
      const decl = ing.meta.params?.[RULES_INDEX_KEY];
      if (decl && decl.default !== undefined) {
        ingRefs.push(ing.ref);
      }
    }
    for (const ref of ingRefs.sort()) {
      warnings.push(ignoredValueWarning(ref));
    }

    // Rules-index warnings at the gate (spec 44 §4.4): undescribed rules and misplaced placeholders
    // Collect all undescribed names across all indices
    const allUndescribed = new Set<string>();
    for (const r of indexRecords) {
      for (const name of r.undescribed) allUndescribed.add(name);
    }
    // One warning for all undescribed rules (spec 44 §4.4)
    if (allUndescribed.size > 0) {
      warnings.push(undescribedRulesWarning([...allUndescribed].sort()));
    }

    // Scan the planned files for misplaced placeholders (not alone on line).
    // This detects lines in the PLANNED content, not the ingredient body.
    // Applies to rule bodies (.claude/rules/<name>.md, .kiro/steering/<name>.md, and since spec 61 .cursor/rules/<name>.mdc,
    // .github/instructions/<name>.instructions.md, .github/copilot-instructions.md, .agents/rules/<name>.md) and AGENTS.md.
    const misplacedLocations: string[] = [];
    const isRuleOrSteeringOrAgentsMd = (p: string) =>
      p === "AGENTS.md" ||
      p === ".github/copilot-instructions.md" ||
      /^\.claude\/rules\/[^/]+\.md$/.test(p) ||
      /^\.kiro\/steering\/[^/]+\.md$/.test(p) ||
      /^\.cursor\/rules\/[^/]+\.mdc$/.test(p) ||
      /^\.github\/instructions\/[^/]+\.instructions\.md$/.test(p) ||
      /^\.agents\/rules\/[^/]+\.md$/.test(p);

    for (const f of planned) {
      if (!isRuleOrSteeringOrAgentsMd(f.path)) continue;
      const content = f.content.toString("utf8");
      // Split on \n, stripping trailing \r from each line (for CRLF files)
      const lines = content.split("\n").map((l) => l.replace(/\r$/, ""));
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        // Check if the line has the token but NOT alone (i.e., doesn't match RULES_INDEX_LINE)
        if (RULES_INDEX_TOKEN.test(line) && !RULES_INDEX_LINE.test(line)) {
          misplacedLocations.push(`${f.path}:${i + 1}`); // 1-based line number
        }
      }
    }

    if (misplacedLocations.length > 0) {
      // Sort numerically by line number, not string sort
      // Format: "path:line" - sort by path first (code-point), then by line number (numeric)
      const sortedLocations = misplacedLocations.sort((a, b) => {
        const [pathA, lineA] = a.split(/:(?=\d+$)/);
        const [pathB, lineB] = b.split(/:(?=\d+$)/);
        const pathCmp = pathA < pathB ? -1 : pathA > pathB ? 1 : 0;
        if (pathCmp !== 0) return pathCmp;
        return parseInt(lineA, 10) - parseInt(lineB, 10);
      });
      warnings.push(misplacedPlaceholderWarning(sortedLocations));
    }
    // Every planned file that keeps the placeholder as written outside a rule or steering body (spec 44 §9, tech-debt
    // E32.4): an agent's, a command's or a skill's text, a description or raw frontmatter, a script, a hook, a service, a
    // file copied as bytes. A rule or steering body was expanded, so a line holding it alone there is in its frontmatter.
    // An MCP file is left out by design (spec 44 §7 item 16), and with it the example settings a hook's registration
    // reaches (open, spec 43 §8). Binary content is not scanned. A CRLF line needs no fold: `$` under `m` matches before `\r`.
    const leftPaths: string[] = [];
    for (const f of planned) {
      // The MCP files and the example settings (mcp/*) and the new targets' hooks files (hook/*, the same registration text) are
      // rendered as data, never as a body: a placeholder there is the server's or the registration's to say.
      if (f.ingredient === "mcp/*" || f.ingredient === "hook/*") continue;
      const text = decodeForScan(f.content);
      if (text === null || !RULES_INDEX_TOKEN.test(text)) continue;
      if (isRuleOrSteeringOrAgentsMd(f.path) && !RULES_INDEX_LINE.test(text)) continue;
      leftPaths.push(f.path);
    }
    if (leftPaths.length > 0) {
      warnings.push(nonBodyPlaceholderWarning(leftPaths.sort()));
    }
  }

  // Build indexed (spec 44 §4.4): sorted by path in code-point order, only at the gate
  // Build only from expanded entries (expanded: true), deduplicated by path
  const indexed: Plan["indexed"] = [];
  if (resolution.rulesIndex) {
    const seenPaths = new Map<string, number>();
    for (const r of indexRecords) {
      // Only include entries where something was actually expanded (expanded !== false)
      if (r.expanded === false) continue;
      // Dedupe by path: two indexed bodies give ONE entry, rules from first
      if (!seenPaths.has(r.path)) {
        seenPaths.set(r.path, r.rules);
      }
    }
    for (const [path, rules] of seenPaths) {
      indexed.push({ path, rules });
    }
    indexed.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  }

  const overrideConflicts = overrideConflictsOf(ws.forge, resolution);
  const carried = carriedFiles(resolution, planned);
  return { resolution, files: planned, warnings, sections: sections.byRef, params, missingParams: missing, agentsMd, reworded, kiroResources, indexed, overrideConflicts, claudeMd, listCiting: [...listCiting].sort(), carried };
}

/** Plan.carried (spec 61 §6.1, §9): for each target the workspace names, the files a carried skip kept it from writing. */
function carriedFiles(resolution: Resolution, planned: readonly PlannedFile[]): Plan["carried"] {
  const plannedPaths = new Set(planned.map((f) => f.path));
  const byPath = new Map<string, Plan["carried"][number]>();
  for (const ing of resolution.ingredients) {
    for (const t of resolution.targets) {
      // carriedTo already requires the default targets, so the ingredient is aimed at t
      const carrier = carriedTo(ing.meta, t, resolution);
      if (carrier === null) continue;
      const at = carriedPath(t, ing.meta, ing.ref);
      if (at === null || plannedPaths.has(at.path) || byPath.has(at.path)) continue;
      // An aggregate (several rules) is held by the carrier as a whole: AGENTS.md
      const writtenTo = at.ingredient === ing.ref ? carrierFile(carrier, ing.meta) : carrier;
      byPath.set(at.path, { path: at.path, ingredient: at.ingredient, writtenTo, carrier });
    }
  }
  return [...byPath.values()].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

/**
 * Compute the AGENTS.md budget info. Returns null when no AGENTS.md is planned.
 * Parses and validates the budget param, adds warnings, and builds the budget object.
 */
function computeAgentsMdBudget(
  files: PlannedFile[],
  resolution: Resolution,
  agentsMdRules: Array<{ name: string; bytes: number; scoped: boolean }>,
  warnings: string[],
): Plan["agentsMd"] {
  // Find the AGENTS.md file
  const agentsMdFile = files.find((f) => f.path === "AGENTS.md");
  if (!agentsMdFile) return null;

  const bytes = agentsMdFile.content.length;

  // Parse the budget param
  const rawValue = resolution.params[AGENTS_MD_BUDGET_KEY];
  const hasKey = Object.hasOwn(resolution.params, AGENTS_MD_BUDGET_KEY);
  let maxBytes: number;
  let explicit: boolean;

  if (!hasKey) {
    maxBytes = AGENTS_MD_DEFAULT_MAX_BYTES;
    explicit = false;
  } else {
    // Validate: must be a whole number >= 0 (given as number or string of digits)
    const parsed = parseAgentsMdBudget(rawValue);
    if (parsed === null) {
      warnings.push(`${AGENTS_MD_BUDGET_KEY} must be a whole number of bytes (0 turns the budget off) — the default ${AGENTS_MD_DEFAULT_MAX_BYTES} is used`);
      maxBytes = AGENTS_MD_DEFAULT_MAX_BYTES;
      explicit = false;
    } else {
      maxBytes = parsed;
      explicit = true;
    }
  }

  // Sort rules by bytes desc, then name asc
  const sortedRules = [...agentsMdRules].sort((a, b) => {
    if (b.bytes !== a.bytes) return b.bytes - a.bytes;
    return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
  });

  // Add budget warning if over budget and maxBytes > 0
  let warning: string | null = null;
  if (maxBytes > 0 && bytes > maxBytes) {
    const top5 = sortedRules.slice(0, 5);
    const rulesText = top5.length > 0 ? ` — largest rules: ${top5.map((r) => `${r.name} (${r.scoped ? "scoped, " : ""}${r.bytes} bytes)`).join(", ")}` : "";
    // Under the mode, add the clause (spec 41 §4.9)
    const primaryClause = resolution.primary ? "; these rules are in no other file" : "";
    // Two forms, each led by the wording the error block and doctor use
    warning = explicit
      ? `${agentsMdOverBudgetMessage({ bytes, maxBytes })}; sync --check fails${primaryClause}${rulesText}`
      : `${agentsMdOverDefaultMessage({ bytes, maxBytes })} (${AGENTS_MD_BUDGET_KEY})${primaryClause}${rulesText}`;
    warnings.push(warning);
  }

  return { bytes, maxBytes, explicit, rules: sortedRules, warning };
}

/**
 * Parse the agents-md.maxBytes value. Returns the number if valid, null otherwise.
 * Valid: a whole number >= 0, as a number or a string of digits.
 */
function parseAgentsMdBudget(value: unknown): number | null {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0 || !Number.isInteger(value)) return null;
    return value;
  }
  if (typeof value === "string") {
    if (!/^\d+$/.test(value)) return null;
    const n = Number(value);
    if (!Number.isFinite(n)) return null;
    return n;
  }
  return null;
}

/**
 * Compute the Kiro agent resources check (spec 41 §4.5–§4.6).
 * Returns null when the mode is off; otherwise holds the entries that name files the plan does not write.
 */
async function computeKiroResources(
  planned: PlannedFile[],
  recorded: Array<{ agent: string; path: string }>,
  onDisk: (rel: string) => Promise<boolean>,
  warnings: string[],
  primary: boolean,
  resolution: Resolution,
): Promise<Plan["kiroResources"]> {
  if (!primary) return null;
  if (recorded.length === 0) return { unplanned: [], present: [], warning: null, manual: [], manualWarning: null };

  const plannedPaths = new Set(planned.map((f) => f.path));
  // A planned path is manual by what wrote it, read from the resolution, never from its bytes: every kiro command is
  // `inclusion: manual` steering, and so is a rule declared `inclusion: manual`.
  const byRef = new Map<string, ResolvedIngredient["meta"]>(resolution.ingredients.map((i) => [i.ref, i.meta]));
  const manualPaths = new Set<string>();
  for (const f of planned) {
    if (f.target !== "kiro" || !f.path.startsWith(".kiro/steering/")) continue;
    const m = byRef.get(f.ingredient);
    if (m?.type === "command" || (m?.type === "rule" && m.inclusion === "manual")) manualPaths.add(f.path);
  }

  // Dedupe by agent+path, sort by agent then path
  const seen = new Set<string>();
  const deduped: Array<{ agent: string; path: string }> = [];
  for (const r of recorded) {
    const key = `${r.agent}\0${r.path}`;
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(r);
    }
  }
  deduped.sort((a, b) => a.agent.localeCompare(b.agent) || a.path.localeCompare(b.path));

  const unplanned: Array<{ agent: string; path: string }> = [];
  const present: Array<{ agent: string; path: string }> = [];

  const manual: Array<{ agent: string; path: string }> = [];

  for (const r of deduped) {
    if (manualPaths.has(r.path)) {
      manual.push(r);
      continue;
    }
    if (plannedPaths.has(r.path)) continue; // fine
    // Not planned: check if present on disk
    const exists = await onDisk(r.path);
    if (exists) present.push(r);
    else unplanned.push(r);
  }

  let warning: string | null = null;
  if (unplanned.length > 0 || present.length > 0) {
    const parts: string[] = [];
    if (unplanned.length > 0) {
      parts.push(`unplanned: ${unplanned.map((r) => `${r.agent} → ${r.path}`).join(", ")}`);
    }
    if (present.length > 0) {
      parts.push(`on disk only: ${present.map((r) => `${r.agent} → ${r.path}`).join(", ")}`);
    }
    warning = `kiro: agent resources name files the plan does not write — ${parts.join("; ")}`;
    warnings.push(warning);
  }

  let manualWarning: string | null = null;
  if (manual.length > 0) {
    manualWarning = `kiro: agent resources name manual steering files, which Kiro does not load through resources — ${manual.map((r) => `${r.agent} → ${r.path}`).join(", ")}`;
    warnings.push(manualWarning);
  }

  return { unplanned, present, warning, manual, manualWarning };
}

/** The unplanned entries from kiroResources, or null when there are none (spec 41 §4.6). */
export function kiroResourcesUnplanned(p: Plan): Array<{ agent: string; path: string }> | null {
  if (!p.kiroResources) return null;
  if (p.kiroResources.unplanned.length === 0) return null;
  return p.kiroResources.unplanned;
}

/** The refusal message for unplanned Kiro agent resources (spec 41 §4.6). */
export function kiroResourcesRefusal(u: Array<{ agent: string; path: string }>): string {
  const entries = u.map((r) => `${r.agent} → ${r.path}`).join(", ");
  return `${u.length} Kiro agent resource(s) name a file the plan does not write: ${entries}\n  fix: edit the agent's resources in the Forge, or list the rule's targets so kiro writes it`;
}

/**
 * Check whether a CLAUDE.md imports AGENTS.md or blocks Claude Code from reading it (spec 41 §4.7).
 * @param readExisting - Function to read workspace files
 * @returns imports (true when an import line is found), importedBy (the first file holding one, else null) and blocking
 * (the files that block when not importing)
 */
export async function claudeMdBlocks(
  readExisting: (rel: string) => Promise<Buffer | null>,
): Promise<{ imports: boolean; importedBy: string | null; blocking: string[] }> {
  // An import is relative to the file that holds it (measured, Claude Code 2.1.310): from .claude/CLAUDE.md only
  // `@../AGENTS.md` reaches the root's AGENTS.md; CLAUDE.local.md, beside CLAUDE.md, imports as it does (spec 50 §4.1,
  // measured with Claude Code 2.1.316). What decides is whether the file holds the line, not whether it holds only that.
  const IMPORT_LINES: Array<[string, string[]]> = [
    ["CLAUDE.md", ["@AGENTS.md", "@./AGENTS.md"]],
    [".claude/CLAUDE.md", ["@../AGENTS.md"]],
    ["CLAUDE.local.md", ["@AGENTS.md", "@./AGENTS.md"]],
  ];

  const blocking: string[] = [];
  for (const [file, lines] of IMPORT_LINES) {
    const content = await readExisting(file);
    if (content === null) continue;
    const text = stripBom(content.toString("utf8"));
    // Strip a trailing CR first, then trailing spaces and tabs.
    if (text.split("\n").some((line) => lines.includes(line.replace(/\r$/, "").replace(/[ \t]+$/, "")))) {
      return { imports: true, importedBy: file, blocking: [] };
    }
    blocking.push(file);
  }
  return { imports: false, importedBy: null, blocking };
}

/** The warning message for a CLAUDE.md that blocks AGENTS.md (spec 41 §4.7). */
export function claudeMdBlockedMessage(file: string): string {
  return `agents-md.primary: ${file} keeps Claude Code from reading AGENTS.md — add a line @AGENTS.md to CLAUDE.md, or set Project instructions to claude-md-and-agents-md`;
}

/** Why a file a 1.3.x lock records for `gemini` is an orphan (1.4.0 removed the target): the one wording, read by `diff`'s header too. */
export const GEMINI_ORPHAN_WHY = "the gemini target was removed in craftar 1.4.0";
/** The orphan reason of such a file: one spelling for `sync` and the `sync` tool. */
export const GEMINI_ORPHAN = `orphan: ${GEMINI_ORPHAN_WHY}`;

/**
 * Why `apply()` removed `path`: the orphan wording of `craftar sync` and of the `sync` tool of `craftar mcp`, one copy
 * (spec 41 §4.8).
 */
export function orphanReason(p: Plan, statuses: readonly FileStatus[], path: string): string {
  const s = statuses.find((x) => x.path === path);
  if (s !== undefined && primaryOrphan(p, s)) return "orphan: written to AGENTS.md only (agents-md.primary)";
  if (s?.target === REMOVED_TARGET) return GEMINI_ORPHAN;
  const carried = p.carried.find((c) => c.path === path);
  return carried ? `orphan: written to ${carried.carrier} only` : "orphan: no longer produced by the Forge";
}

/** Returns true when the orphan is due to agents-md.primary (spec 41 §4.8). */
export function primaryOrphan(p: Plan, s: Pick<FileStatus, "state" | "target" | "ingredient">): boolean {
  if (!p.resolution.primary) return false;
  if (s.state !== "orphan") return false;
  if (s.target !== "claude-code" && s.target !== "kiro") return false;
  // Find the ingredient in the resolution
  const ing = p.resolution.ingredients.find((i) => i.ref === s.ingredient);
  if (!ing) return false;
  // The orphan is primary iff effectiveTargets does NOT admit s.target while meta.targets DOES
  const eff = effectiveTargets(ing.meta, p.resolution);
  const effAdmits = appliesTo(eff, s.target);
  const declaredAdmits = appliesTo(ing.meta.targets, s.target);
  return !effAdmits && declaredAdmits;
}

function dedupeLastWins(files: PlannedFile[]): PlannedFile[] {
  const m = new Map<string, PlannedFile>();
  for (const f of files) m.set(f.path, f);
  return [...m.values()].sort((a, b) => a.path.localeCompare(b.path));
}

/* ------------------------------------------------------------------ */
/* Lock                                                                 */
/* ------------------------------------------------------------------ */

export async function readLock(root: string, source: WorkspaceSource = diskSource(root)): Promise<Lock | null> {
  // Asked first, with lstat: a dangling link is not read as no lock, and the outside file decides nothing (spec 48 §4.3).
  const lockEscape = await source.escape(LOCK_FILE);
  if (lockEscape) throw new Error(escapeFileLine(LOCK_FILE, lockEscape));
  // On disk a lock that exists and cannot be read is an error, not an absent lock; `read` answers null for both.
  if (source.kind === "disk" && !(await exists(path.join(root, LOCK_FILE)))) return null;
  const bytes = source.kind === "disk" ? await fs.readFile(path.join(root, LOCK_FILE)) : await source.read(LOCK_FILE);
  if (bytes === null) return null;
  const text = bytes.toString("utf8");
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error(`${LOCK_FILE} is not valid JSON`);
  }
  // A lock a later craftar wrote is refused by name, not with a zod dump (spec 13 §4.6).
  if (raw !== null && typeof raw === "object" && Object.hasOwn(raw, "schema") && !LOCK_SCHEMAS.includes((raw as { schema: unknown }).schema))
    throw new Error(`${LOCK_FILE} declares schema ${shownSchema((raw as { schema: unknown }).schema)}, which this craftar does not read — upgrade craftar`);
  const r = LockSchema.safeParse(raw);
  if (!r.success) throw new SchemaError(`${LOCK_FILE} is not a valid lock`, r.error);
  // The orphan pass removes what the lock names: an entry outside the workspace would delete there (0.17.3).
  const outside = r.data.files.find((e) => outsideWorkspace(e.path));
  if (outside) throw new Error(`${LOCK_FILE}: entry ${outside.path} is outside the workspace`);
  return r.data;
}

export async function writeLock(root: string, lock: Lock): Promise<void> {
  await fs.writeFile(path.join(root, LOCK_FILE), JSON.stringify(lock, null, 2) + "\n", "utf8");
}

/* ------------------------------------------------------------------ */
/* Status                                                               */
/* ------------------------------------------------------------------ */

export type FileState =
  | "unchanged" // on disk == plan == lock
  | "new" // not on disk
  | "update" // on disk == lock, plan differs
  | "drift" // on disk != lock (hand-edited) — never overwritten silently
  | "adopt" // on disk, not in lock, content == plan → becomes managed
  | "collision" // on disk, not in lock, content != plan → user file, skipped
  | "orphan" // in lock, not in plan → to be removed
  | "orphan-drift"; // in lock, not in plan, but hand-edited → kept, reported

export interface FileStatus {
  path: string;
  state: FileState;
  target?: LockOwner;
  ingredient?: string;
  planned?: PlannedFile;
  lock?: LockEntry | LockEntryV3 | LockEntryV4 | LockEntryV5 | LockEntryV6 | LockEntryV7;
  /** Set only on a row whose path escapes the workspace (spec 48 §4.3); `statusReport` drops it, so it reaches no `--json`. */
  escapes?: Escape;
  /** `hashNormalized` of the bytes `status()` read at this path; null when nothing was read (absent, not a regular file, or a path that escapes). */
  diskHash: string | null;
  /** Set by `apply()` only, on a skipped row whose file changed after `status()` read it. */
  changedSinceStatus?: true;
}

/** Does the disk content match the lock entry? Recognises both current and pre-0.17.4 hashes for non-UTF-8 files. */
function matchesLock(disk: Buffer, entry: LockEntry | LockEntryV3 | LockEntryV4 | LockEntryV5 | LockEntryV6 | LockEntryV7): boolean {
  return hashNormalized(disk) === entry.hash || (!isUtf8(disk) && legacyHash(disk) === entry.hash);
}

export async function status(ws: Workspace, p: Plan, lock: Lock | null): Promise<FileStatus[]> {
  const source = sourceOf(ws);
  const out: FileStatus[] = [];
  const lockByPath = new Map((lock?.files ?? []).map((e) => [e.path, e]));
  for (const f of p.files) {
    const entry = lockByPath.get(f.path);
    // The first branch of the order below (spec 48 §4.3): such a path is never read, so nothing of the file behind it decides anything.
    const escapes = await source.escape(f.path);
    if (escapes) {
      out.push({ path: f.path, state: entry ? "drift" : "collision", target: f.target, ingredient: f.ingredient, planned: f, lock: entry, escapes, diskHash: null });
      continue;
    }
    const disk = await source.read(f.path);
    const diskHash = disk === null ? null : hashNormalized(disk);
    const planHash = hashNormalized(f.content);
    let state: FileState;
    if (disk === null) state = "new";
    else if (entry) {
      if (diskHash === planHash) state = "unchanged";
      // The lock records this very plan — under the current hash (a valid UTF-8 plan hashes the same in both) or under
      // the pre-0.17.4 one, which did not record invalid bytes. The Forge did not change in any way the lock can show, so
      // whatever the disk holds instead is not ours to overwrite: a hand edit, a re-save in another encoding, or a Forge
      // change confined to invalid bytes all look the same here, and drift is never overwritten silently.
      else if (legacyHash(f.content) === entry.hash) state = "drift";
      else if (matchesLock(disk, entry)) state = "update";
      else state = "drift";
    } else state = diskHash === planHash || sameJson(f.path, disk, f.content) ? "adopt" : "collision";
    out.push({ path: f.path, state, target: f.target, ingredient: f.ingredient, planned: f, lock: entry, diskHash });
  }
  const planned = new Set(p.files.map((f) => f.path));
  for (const e of lock?.files ?? []) {
    if (planned.has(e.path)) continue;
    // Nothing behind it (a dangling link, a file gone under a parent that now leaves): the `already gone` it always was.
    if (!(await source.reaches(e.path))) continue;
    const escapes = await source.escape(e.path);
    if (escapes) {
      out.push({ path: e.path, state: "orphan-drift", target: e.target, ingredient: e.ingredient, lock: e, escapes, diskHash: null });
      continue;
    }
    const disk = await source.read(e.path);
    if (disk === null) continue; // already gone
    out.push({ path: e.path, state: matchesLock(disk, e) ? "orphan" : "orphan-drift", target: e.target, ingredient: e.ingredient, lock: e, diskHash: hashNormalized(disk) });
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

/** Formatting-insensitive equality for JSON files (e.g. a hand-formatted .mcp.json). */
function sameJson(rel: string, a: Buffer, b: Buffer): boolean {
  if (!rel.endsWith(".json")) return false;
  try {
    return JSON.stringify(JSON.parse(stripBom(a.toString("utf8")))) === JSON.stringify(JSON.parse(stripBom(b.toString("utf8"))));
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Apply                                                                */
/* ------------------------------------------------------------------ */

export interface ApplyOptions {
  overwriteDrift?: boolean;
  dryRun?: boolean;
  /** Hand-edited paths to regenerate (`drift`) or remove (`orphan-drift`), one by one (spec 30 §4.3). A path in another state is left to its own case. */
  overwritePaths?: ReadonlySet<string>;
}

export interface ApplyResult {
  written: string[];
  removed: string[];
  skipped: FileStatus[];
  lock: Lock;
}

export async function apply(ws: Workspace, p: Plan, statuses: FileStatus[], opts: ApplyOptions = {}): Promise<ApplyResult> {
  // A plan compared with a commit or the index never reaches the disk (spec 49 §5.2).
  if (sourceOf(ws).kind !== "disk") throw new Error("a workspace read from git cannot be written");
  // A backstop, before the first write: `plan()` and `readLock()` already refuse such a path.
  const outside = statuses.find((s) => outsideWorkspace(s.path));
  if (outside) throw new Error(`${outside.path} is outside the workspace — refused`);
  // The gate of spec 29 §4.1, `dryRun` included: a declared parameter nobody set never reaches a file. `src/cli.ts`
  // asks first and prints the block itself; this is what no writer can go around.
  const unset = unsetDeclared(p);
  if (unset.length) throw new Error(unsetRefusal(unset));
  // Spec 56 §4.3: an override beside a root variant of its output would be decided by recipe order.
  if (p.overrideConflicts.length) throw new Error(overrideRefusal(p.overrideConflicts));
  // The whole run is refused: a path skipped on its own would leave a half-written plan and a lock that describes it (spec 48 §4.3).
  const escaping = escapingRows(statuses);
  if (escaping.length) throw new Error(escapeRefusal(escaping));
  const written: string[] = [];
  const removed: string[] = [];
  const skipped: FileStatus[] = [];
  const entries: LockEntryV7[] = [];

  // Compute once, used per row for escape checks with a fresh cache each time.
  const root = await containRoot(ws.root);

  /**
   * Check if the file at s.path has changed since status() read it.
   * Returns true if the file has changed or cannot be read, false otherwise.
   */
  const changedSince = async (s: FileStatus): Promise<boolean> => {
    // Never read through a path that escapes — a fresh cache per row (spec 48 §4.3)
    if (await escapeOf(root, path.join(root.given, s.path), new Map())) return true;
    let bytes: Buffer | null;
    try {
      bytes = await fs.readFile(path.join(ws.root, s.path));
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      // ENOENT or ENOTDIR → null (file absent)
      if (code === "ENOENT" || code === "ENOTDIR") bytes = null;
      // Any other error (EBUSY, EPERM, EISDIR, …) → treat as changed
      else return true;
    }
    return (bytes === null ? null : hashNormalized(bytes)) !== s.diskHash;
  };

  for (const s of statuses) {
    switch (s.state) {
      case "new":
      case "update":
      case "adopt":
        if (!opts.dryRun) {
          if (await changedSince(s)) {
            // File changed in the window: skip it
            const kept: FileState = s.lock ? "drift" : "collision";
            skipped.push({ ...s, state: kept, changedSinceStatus: true });
            if (s.lock) entries.push(s.lock);
            break;
          }
          await writeFile(ws.root, s.planned!);
        }
        written.push(s.path);
        entries.push(entry(s.planned!));
        break;
      case "unchanged":
        entries.push(entry(s.planned!));
        break;
      case "drift":
        if (opts.overwriteDrift || opts.overwritePaths?.has(s.path)) {
          if (!opts.dryRun) {
            if (await changedSince(s)) {
              // File changed in the window: skip it as drift
              skipped.push({ ...s, state: "drift", changedSinceStatus: true });
              entries.push(s.lock!);
              break;
            }
            await writeFile(ws.root, s.planned!);
          }
          written.push(s.path);
          entries.push(entry(s.planned!));
        } else {
          skipped.push(s);
          entries.push(s.lock!); // keep the old hash so the drift stays visible
        }
        break;
      case "collision":
        skipped.push(s);
        break;
      case "orphan":
        if (!opts.dryRun) {
          if (await changedSince(s)) {
            // File changed in the window: skip it as orphan-drift
            skipped.push({ ...s, state: "orphan-drift", changedSinceStatus: true });
            if (s.lock) entries.push(s.lock);
            break;
          }
          await fs.rm(path.join(ws.root, s.path), { force: true });
        }
        removed.push(s.path);
        break;
      case "orphan-drift":
        // Only a path named one by one is discarded: `overwriteDrift` regenerates, and there is nothing to regenerate here.
        if (opts.overwritePaths?.has(s.path)) {
          if (!opts.dryRun) {
            if (await changedSince(s)) {
              // File changed in the window: skip it as orphan-drift
              skipped.push({ ...s, state: "orphan-drift", changedSinceStatus: true });
              if (s.lock) entries.push(s.lock);
              break;
            }
            await fs.rm(path.join(ws.root, s.path), { force: true });
          }
          removed.push(s.path);
        } else {
          skipped.push(s);
          entries.push(s.lock!); // keep the old entry so the hand-edited orphan stays visible until deleted
        }
        break;
    }
  }

  // Lock schema selection (spec 31 §5.2, spec 61 §7, slice 2's G1): the highest schema the lock's targets and its entries need
  // (`lockSchemaFor`) — kept entries from a previous lock included, even when no file is emitted for them:
  // - 7 when one names opencode (spec 63);
  // - 6 when a kept entry of a 1.3.x lock names gemini (removed in 1.4.0);
  // - 5 when one names a slice-2 target (codex, antigravity);
  // - 4 when one names a slice-1 target (cursor, copilot, agent-skills);
  // - 3 when an entry has target `services`;
  // - 2 otherwise.
  const sortedEntries = entries.sort((a, b) => a.path.localeCompare(b.path));
  const schema = Math.max(2, ...p.resolution.targets.map(lockSchemaFor), ...entries.map((e) => lockSchemaFor(e.target)));
  // Build the shared part once; the branches differ only in `schema` and in the entry type.
  const base = {
    forge: { source: ws.config.forge, ref: ws.origin.ref, commit: ws.forge.commit },
    profile: ws.config.profile,
    recipes: p.resolution.recipes,
    targets: p.resolution.targets,
    generatedAt: new Date().toISOString(),
  };
  // The narrowing casts are sound: `schema` is the highest lockSchemaFor of every target and entry target, so below 7 none is
  // `opencode` (6: 1.5.0's owners and the removed gemini), below 5 none is a
  // later target (4: slice-1 owners only), below 4 none is a slice-1 target (3: legacy owners and services), and at 2 none is
  // `services` either.
  const built: LockV2 | LockV3 | LockV4 | LockV5 | LockV6 | LockV7 =
    schema === 7
      ? { schema: 7, ...base, files: sortedEntries }
      : schema === 6
      ? { schema: 6, ...base, targets: base.targets as LockV6["targets"], files: sortedEntries as LockEntryV6[] }
      : schema === 5
      ? { schema: 5, ...base, targets: base.targets as LockV5["targets"], files: sortedEntries as LockEntryV5[] }
      : schema === 4
        ? { schema: 4, ...base, targets: base.targets as LockV4["targets"], files: sortedEntries as LockEntryV4[] }
        : schema === 3
          ? { schema: 3, ...base, targets: base.targets as LegacyTarget[], files: sortedEntries as LockEntryV3[] }
          : { schema: 2, ...base, targets: base.targets as LegacyTarget[], files: sortedEntries as LockEntry[] };
  // Rewritten only when its content changes: generatedAt is when it last did (Ruling 10). A schema 1
  // lock always differs, so the first sync with this craftar upgrades it.
  const onDisk = opts.dryRun ? null : await readLock(ws.root);
  const unchanged = onDisk !== null && isDeepStrictEqual({ ...onDisk, generatedAt: null }, { ...built, generatedAt: null });
  const lock = unchanged ? onDisk : built;
  if (!opts.dryRun && !unchanged) await writeLock(ws.root, lock);
  return { written, removed, skipped, lock };
}

function entry(f: PlannedFile): LockEntryV7 {
  return { path: f.path, hash: hashNormalized(f.content), target: f.target, ingredient: f.ingredient };
}

async function writeFile(root: string, f: PlannedFile): Promise<void> {
  const abs = path.join(root, f.path);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, f.content);
  // Set mode after writing (fs.writeFile's mode applies only on creation, so chmod is needed for updates).
  if (f.mode !== undefined && process.platform !== "win32") {
    await fs.chmod(abs, f.mode);
  }
}
