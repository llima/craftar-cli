import { promises as fs, statSync } from "node:fs";
import path from "node:path";
import {
  ForgeManifestSchema,
  IngredientSchema,
  ProfileWrittenSchema,
  RecipeWrittenSchema,
  type ForgeManifest,
  type Ingredient,
  type IngredientRef,
  type Profile,
  type Recipe,
  type Target,
} from "../schema/index.js";
import { parseYamlText } from "./yaml-read.js";
import { SchemaError, schemaIssues } from "./schema-fault.js";
import { execProgram, streamProgram } from "./proc.js";
import { findSecrets } from "./secrets.js";
import { climbsOut } from "./text.js";
import { tempTarget } from "./forge-write.js";
import { CannotResolveError, shownByRealPath } from "./cache-label.js";
import { containRoot, containSubRoot, readForgeFile, readForgeText, type ContainRoot } from "./contain.js";
import type { DirReader } from "./fingerprint.js";
import { listDeclarationNearMiss, rendersListParams } from "./list-params.js";
import { readsSectionFiles, resolveSectionFiles, unnamedSectionFiles, type SectionFileMap } from "./section-files.js";
import { checkLocals, ProfileLocalLoadError, readsLocalOverride, readsProfileLocal, type IgnoredLocals, type LocalLayer, type LocalRecipe } from "./profile-local.js";
import { readsRecipeSections, recipeSectionsNearMiss } from "./recipe-sections.js";
import { checkFamilies, familyOf, profileExtendsNearMiss, readsProfileExtends } from "./profile-extends.js";
import { allowsTarget, nativeTargetNearMiss } from "./native-targets.js";

/** Whether the platform folds case for file paths (win32, darwin). */
const CASE_FOLD = process.platform === "win32" || process.platform === "darwin";

/** The regex flags for case-insensitive matching on CASE_FOLD platforms. */
const RE_FLAGS = CASE_FOLD ? "i" : "";

/** The pattern for a file inside a skill folder: `(profiles/<p>/)?ingredients/skills/<name>/<file>`. With `i` flag on CASE_FOLD platforms. */
const SKILL_FILE_PATTERN = new RegExp("^(profiles/[^/]+/)?ingredients/skills/[^/]+/(.+)$", RE_FLAGS);

/** Pattern to check if an entry is under a skills folder (or is a parent directory that could contain skills). */
const SKILL_FOLDER_PATTERN = new RegExp("^(profiles/[^/]+/)?ingredients/skills(/|$)", RE_FLAGS);

/** Pattern for profile-scoped parents of skills folders: `profiles/<p>/`, `profiles/<p>/ingredients/`, `profiles/<p>/ingredients/skills/`. */
const PROFILE_SKILLS_PARENT_PATTERN = new RegExp("^profiles/[^/]+/(ingredients/(skills/)?)?$", RE_FLAGS);

/** Pattern for the top-level roots: `ingredients/` or `profiles/`. */
const TOP_ROOTS_PATTERN = new RegExp("^(ingredients|profiles)/$", RE_FLAGS);

/** Whether `entry` (Forge-relative POSIX, possibly with trailing `/` for directories) lies under or is a parent of a skills folder. */
function isSkillRelated(entry: string): boolean {
  if (SKILL_FOLDER_PATTERN.test(entry)) return true;
  if (TOP_ROOTS_PATTERN.test(entry)) return true;
  if (PROFILE_SKILLS_PARENT_PATTERN.test(entry)) return true;
  return false;
}

export interface LoadedIngredient {
  ref: IngredientRef;
  dir: string;
  meta: Ingredient;
  /** The Forge it was loaded from: every read of its files is measured against this root (spec 48). */
  forgeRoot: ContainRoot;
  /** Ingredient-relative POSIX paths (sorted) of files inside the ingredient folder that git ignores; only when non-empty. */
  leftOut?: readonly string[];
}

export interface Forge {
  root: string;
  manifest: ForgeManifest;
  ingredients: Map<IngredientRef, LoadedIngredient>;
  recipes: Map<string, Recipe>;
  profiles: Map<string, Profile>;
  /** HEAD commit when the Forge is a git checkout, else null. */
  commit: string | null;
  /** Each profile's own ingredients and recipes (spec 51 §4.2), by profile name; empty below schema 8. Never in `ingredients` or `recipes`. */
  locals: Map<string, LocalLayer>;
  /** Below schema 8, the local folders a profile holds that nothing reads (spec 51 §4.1), by profile name. */
  ignoredLocals: IgnoredLocals;
  /**
   * The ingredient, ingredient-type and profile folders the loader skipped because each is a symbolic link to a directory
   * or leading nowhere (E39.2; a link to a file is not one), as Forge-relative POSIX paths, sorted — never what they point at. `resolve()` warns once per entry. Optional so a Forge
   * built by hand in a test needs none.
   */
  skippedLinks?: string[];
  /**
   * Spec 55 §5.4: which section values came from a file — declaring file (Forge-relative, POSIX) → key → section → path as written,
   * relative to the declaring folder. Empty below the section-files gate.
   */
  sectionFiles: Map<string, SectionFileMap>;
  /** Spec 55 §5.3: by profile name, the files under its folder's `sections/` that no value names (Forge-relative); empty below the gate. */
  unnamedSectionFiles: Map<string, string[]>;
  /** Each profile's `profile.yaml`, Forge-relative and POSIX, by profile name: the declaring file `sectionFiles` is keyed by. */
  profileFiles: Map<string, string>;
  /** The top-level keys each profile's `profile.yaml` holds (spec 54 §5.3); optional so a Forge built in memory needs none. */
  writtenKeys?: Map<string, ReadonlySet<string>>;
  /** Each root recipe's file, Forge-relative and POSIX, by recipe name (a local recipe carries its own `file`). Optional so a Forge built by hand in a test needs none. */
  recipeFiles?: Map<string, string>;
  /** True when `forgeIgnore` could not ask git which files are ignored; every file was read. */
  ignoreUnchecked?: boolean;
}

export const FORGE_MANIFEST = "craftar.forge.yaml";

export async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

/** Parse YAML `text` read from `file` through `schema`; a syntax or schema error names the file. */
export function parseYaml<T>(file: string, text: string, schema: { parse: (v: unknown) => T }, label?: string): T {
  const rel = label ?? path.relative(process.cwd(), file);
  const parsed = parseYamlText(rel, text) ?? {};
  try {
    return schema.parse(parsed);
  } catch (e) {
    if (schemaIssues(e).length) throw new SchemaError(`invalid ${rel}`, e);
    throw e;
  }
}

async function readYaml<T>(root: ContainRoot, file: string, schema: { parse: (v: unknown) => T }): Promise<T> {
  return (await readYamlKeyed(root, file, schema)).value;
}

/** `readYaml`, and the top-level keys the document holds (spec 54 §5.3: "written" is what the YAML holds, not a default). */
async function readYamlKeyed<T>(
  root: ContainRoot,
  file: string,
  schema: { parse: (v: unknown) => T },
  /** Run on the document's keys before the schema: a near miss is named before the schema refuses its value (spec 54 §5.2). */
  first?: (keys: ReadonlySet<string>) => void,
): Promise<{ value: T; keys: Set<string> }> {
  // A profile's folder (spec 51 §4.2) labels its files Forge-relative, so a tree in the cache never prints its entry's name.
  const label = root.label ? `${root.label.rel}/${path.relative(root.given, file).split(path.sep).join("/")}` : undefined;
  const text = await readForgeText(root, file);
  const raw = parseYamlText(label ?? path.relative(process.cwd(), file), text);
  const keys = new Set(raw !== null && typeof raw === "object" && !Array.isArray(raw) ? Object.keys(raw as object) : []);
  first?.(keys);
  const value = parseYaml(file, text, schema, label);
  return { value, keys };
}

/** Anything at the path, a dangling link included: `exists` would read that as absent and skip the file (spec 48 §15 item 27). */
const present = (p: string) => fs.lstat(p).then(() => true, () => false);

/**
 * @param opts.home `$CRAFTAR_HOME` as given: a root under its Forge cache is then named with the entry's name labelled, wherever
 * the path was typed from. The callers that load by a source pass it (`loadForgeSource`, `resolveForgeSource`); the others load
 * a root `assertNotCacheTree` or a manifest check has already passed, and print it as given.
 */
export async function loadForge(root: string, opts: { home?: string } = {}): Promise<Forge> {
  root = path.resolve(root);
  const manifestPath = path.join(root, FORGE_MANIFEST);
  if (!(await exists(manifestPath))) throw new Error(`not a Forge: ${opts.home === undefined ? manifestPath : await shownByRealPath(manifestPath, opts.home)} not found`);
  const contain = await containRoot(root);
  const manifest = await readYaml(contain, manifestPath, ForgeManifestSchema);
  const ignore = await forgeIgnore(root);

  const posixRel = (abs: string) => path.relative(root, abs).split(path.sep).join("/");

  /** Returns sorted ingredient-relative paths git ignores in `dir`, or undefined when none or when forgeIgnore found nothing. */
  const leftOutOf = async (dir: string): Promise<readonly string[] | undefined> => {
    if (!ignore.any) return undefined;
    const files = await listFiles(dir);
    const out: string[] = [];
    for (const f of files) {
      if (leftOutOfIngredient(`${posixRel(dir)}/${f}`, ignore.ignored)) out.push(f);
    }
    if (!out.length) return undefined;
    return out.sort();
  };

  const skippedLinks: string[] = [];
  const skip = (abs: string) => skippedLinks.push(posixRel(abs));
  const ingredients = new Map<IngredientRef, LoadedIngredient>();
  const ingredientPaths = new Map<IngredientRef, string>();
  // Spec 55 §4.1: below the list-params gate a `type: list` declaration is a near miss, naming its file.
  const lists = rendersListParams(manifest);
  const listNearMiss = (file: string, params: Record<string, { type?: string }> | undefined) => {
    const m = lists ? null : listDeclarationNearMiss(file, params);
    if (m) throw new Error(m);
  };
  // Spec 61 §7: a target below its schema gate (TARGET_SINCE) in an ingredient's or profile's `targets` is a near miss.
  const checkTargets = (file: string, targets: readonly Target[] | "*") => {
    if (targets === "*") return;
    for (const t of targets) {
      if (!allowsTarget(manifest.schema, t)) throw new Error(nativeTargetNearMiss(file, "targets", t));
    }
  };
  for (const { ref, dir, meta } of await readIngredientTree(contain, path.join(root, "ingredients"), skip)) {
    listNearMiss(`${posixRel(dir)}/ingredient.yaml`, meta.params);
    checkTargets(`${posixRel(dir)}/ingredient.yaml`, meta.targets);
    if (ingredients.has(ref)) throw new Error(`duplicate ingredient ${ref} (${dir})`);
    const leftOut = meta.type === "skill" ? await leftOutOf(dir) : undefined;
    ingredients.set(ref, { ref, dir, meta, forgeRoot: contain, ...(leftOut ? { leftOut } : {}) });
    ingredientPaths.set(ref, posixRel(dir));
  }

  // Spec 55 §5.4 and spec 54 §4.4: every `{ file: }` section value — a profile's or a recipe's — resolved here, once.
  const sectionGate = readsSectionFiles(manifest);
  const sectionFiles = new Map<string, SectionFileMap>();
  const sectionFindings: string[] = [];
  /** A recipe file read as written, its `{ file: }` values resolved against the folder that holds it (`folderRel`, Forge-relative). */
  const readRecipe = async (within: ContainRoot, abs: string, declaring: string, folderRel: string): Promise<Recipe> => {
    const r = await readYaml(within, abs, RecipeWrittenSchema);
    if (r.sections !== undefined && !readsRecipeSections(manifest)) throw new Error(recipeSectionsNearMiss(declaring));
    if (r.sections === undefined) return { ...r, sections: undefined };
    const res = await resolveSectionFiles(await containSubRoot(contain, folderRel, "the recipe's folder"), declaring, r.sections, sectionGate);
    sectionFindings.push(...res.findings);
    if (res.files.size) sectionFiles.set(declaring, res.files);
    return { ...r, sections: res.sections };
  };

  const recipes = new Map<string, Recipe>();
  const recipeFiles = new Map<string, string>();
  const recRoot = path.join(root, "recipes");
  if (await exists(recRoot)) {
    for (const f of await fs.readdir(recRoot)) {
      if (!/\.ya?ml$/.test(f)) continue;
      const r = await readRecipe(contain, path.join(recRoot, f), `recipes/${f}`, "recipes");
      listNearMiss(`recipes/${f}`, r.params);
      recipes.set(r.name, r);
      recipeFiles.set(r.name, `recipes/${f}`);
    }
  }

  const profiles = new Map<string, Profile>();
  const locals = new Map<string, LocalLayer>();
  const localPaths = new Map<string, Map<IngredientRef, string>>();
  const ignoredLocals: IgnoredLocals = new Map();
  const early: string[] = [];
  const reads = readsProfileLocal(manifest);
  const unnamed = new Map<string, string[]>();
  const profileFiles = new Map<string, string>();
  const writtenKeys = new Map<string, ReadonlySet<string>>();
  const profRoot = path.join(root, "profiles");
  if (await exists(profRoot)) {
    for (const d of await fs.readdir(profRoot, { withFileTypes: true })) {
      if (d.isSymbolicLink()) skip(path.join(profRoot, d.name));
      if (!d.isDirectory()) continue;
      const folder = path.join(profRoot, d.name);
      const f = path.join(folder, "profile.yaml");
      const hasProfile = await present(f);
      // Spec 54 §5.2: below the gate `extends` and `abstract` are a near miss, where an older craftar dropped them — named
      // before the schema, so a malformed value there still reads as the near miss.
      const nearMiss = (keys: ReadonlySet<string>) => {
        if (readsProfileExtends(manifest)) return;
        for (const key of ["extends", "abstract"] as const) if (keys.has(key)) throw new Error(profileExtendsNearMiss(`profiles/${d.name}/profile.yaml`, key));
      };
      const read = hasProfile ? await readYamlKeyed(contain, f, ProfileWrittenSchema, nearMiss) : null;
      const written = read?.value ?? null;
      let p: Profile | null = null;
      if (written) {
        // Spec 55 §5.4: every `{ file: }` value resolved here, once, against the folder that holds this profile.yaml.
        const declaring = `profiles/${d.name}/profile.yaml`;
        const folderRoot = await containSubRoot(contain, `profiles/${d.name}`, "the profile's folder");
        const r = await resolveSectionFiles(folderRoot, declaring, written.sections, sectionGate);
        early.push(...r.findings);
        p = { ...written, sections: r.sections };
        if (r.files.size) sectionFiles.set(declaring, r.files);
        if (sectionGate) {
          const left = await unnamedSectionFiles(folder, `profiles/${d.name}`, r.files);
          if (left.length) unnamed.set(p.name, left);
        }
        // Spec 61 §7: a target below its schema gate (TARGET_SINCE) in a profile's `targets` is a near miss.
        checkTargets(declaring, p.targets);
        profiles.set(p.name, p);
        profileFiles.set(p.name, declaring);
        writtenKeys.set(p.name, read!.keys);
      }
      const present2 = [] as Array<"ingredients" | "recipes">;
      for (const sub of ["ingredients", "recipes"] as const) if (await present(path.join(folder, sub))) present2.push(sub);
      if (!reads) {
        if (p && present2.length) ignoredLocals.set(p.name, { folder: d.name, subs: present2 });
        continue;
      }
      const label = `profiles/${d.name}`;
      // L8: the folders that hold locals are folders, never links (spec 51 §4.2).
      let linked = false;
      for (const sub of ["ingredients", "recipes", "sections"]) {
        const abs = path.join(folder, sub);
        if (await isLink(abs)) {
          early.push(`L8 ${label}/${sub}: a symbolic link — a profile's folder holds its own files; replace it with a directory`);
          linked = true;
          continue;
        }
        if (sub !== "ingredients" || !(await isDir(abs))) continue;
        for (const t of await fs.readdir(abs, { withFileTypes: true })) {
          if (t.isSymbolicLink()) {
            early.push(`L8 ${label}/${sub}/${t.name}: a symbolic link — a profile's folder holds its own files; replace it with a directory`);
            linked = true;
          }
        }
      }
      if (!present2.length || linked) continue;
      // L7: the folder binds the locals to the profile its profile.yaml names.
      if (!p) {
        early.push(`L7 ${label}: holds ingredients or recipes but no profile.yaml`);
        continue;
      }
      if (p.name !== d.name) {
        early.push(`L7 ${label}: holds ingredients or recipes, and its profile.yaml names another profile — rename the folder to the profile's name`);
        continue;
      }
      const sub = await containSubRoot(contain, label, "the profile's folder");
      const layer: LocalLayer = { ingredients: new Map(), recipes: new Map() };
      const pathsHere = new Map<IngredientRef, string>();
      const seenRefs = new Map<string, string>(); // lower-cased ref → path (L9)
      for (const { ref, dir, meta } of await readIngredientTree(sub, path.join(folder, "ingredients"), skip)) {
        listNearMiss(`${posixRel(dir)}/ingredient.yaml`, meta.params);
        checkTargets(`${posixRel(dir)}/ingredient.yaml`, meta.targets);
        const at = posixRel(dir);
        const prior = seenRefs.get(ref.toLowerCase());
        if (prior !== undefined) {
          early.push(`L9 ${prior} and ${at}: two local ingredients of one profile with one name`);
          continue;
        }
        seenRefs.set(ref.toLowerCase(), at);
        const leftOut = meta.type === "skill" ? await leftOutOf(dir) : undefined;
        layer.ingredients.set(ref, { ref, dir, meta, forgeRoot: sub, ...(leftOut ? { leftOut } : {}) });
        pathsHere.set(ref, at);
      }
      const localRecRoot = path.join(folder, "recipes");
      if (await isDir(localRecRoot)) {
        const seen = new Map<string, string>();
        for (const e of await fs.readdir(localRecRoot)) {
          if (!/\.ya?ml$/.test(e)) continue;
          const file = `${label}/recipes/${e}`;
          const r = await readRecipe(sub, path.join(localRecRoot, e), file, `${label}/recipes`);
          listNearMiss(file, r.params);
          const prior = seen.get(r.name.toLowerCase());
          if (prior !== undefined) {
            early.push(`L9 ${prior} and ${file}: two local recipes of one profile with one name`);
            continue;
          }
          seen.set(r.name.toLowerCase(), file);
          layer.recipes.set(r.name, { recipe: r, file } satisfies LocalRecipe);
        }
      }
      locals.set(p.name, layer);
      localPaths.set(p.name, pathsHere);
    }
  }

  // E1–E3 (spec 54 §5.2): a family's chain must be whole, abstract and acyclic, in the one load error.
  if (readsProfileExtends(manifest)) early.push(...checkFamilies({ profiles }, (n) => profileFiles.get(n) ?? `profiles/${n}/profile.yaml`));
  // A recipe's section-file findings join the profiles' in the one load error (spec 54 §4.4).
  early.push(...sectionFindings);
  if (reads) {
    const family = (p: string) => familyOf({ profiles }, p);
    const findings = checkLocals({ ingredients, ingredientPaths, recipes, recipeFiles }, locals, localPaths, early, readsLocalOverride(manifest), family);
    if (findings.length) throw new ProfileLocalLoadError(findings);
  } else if (early.length) {
    // Below schema 8 only a section file's near miss (spec 55 §5.1) can be here: one error listing every finding, as above.
    throw new ProfileLocalLoadError(early);
  }

  // A link that leads to a file is no folder skipped: only one to a directory, or leading nowhere, is said.
  const folders: string[] = [];
  for (const rel of skippedLinks) {
    const target = await fs.stat(path.join(root, rel)).catch(() => null);
    if (target === null || target.isDirectory()) folders.push(rel);
  }

  return { root, manifest, ingredients, recipes, profiles, commit: await gitHead(root), locals, ignoredLocals, skippedLinks: folders.sort(), sectionFiles, unnamedSectionFiles: unnamed, profileFiles, writtenKeys, recipeFiles, ...(ignore.unchecked ? { ignoreUnchecked: true } : {}) };
}

const isLink = (p: string) => fs.lstat(p).then((st) => st.isSymbolicLink(), () => false);
const isDir = (p: string) => fs.stat(p).then((st) => st.isDirectory(), () => false);

/**
 * `ingredients/<type-plural>/<name>/ingredient.yaml` under `dir`, read against `contain`: the root's tree, or a profile's
 * (spec 51 §4.2). A type or ingredient folder that is a symbolic link is not read through and is handed to `skipped`.
 */
async function readIngredientTree(contain: ContainRoot, ingRoot: string, skipped: (abs: string) => void): Promise<Array<{ ref: IngredientRef; dir: string; meta: Ingredient }>> {
  const out: Array<{ ref: IngredientRef; dir: string; meta: Ingredient }> = [];
  if (!(await exists(ingRoot))) return out;
  for (const typeDir of await fs.readdir(ingRoot, { withFileTypes: true })) {
    if (typeDir.isSymbolicLink()) skipped(path.join(ingRoot, typeDir.name));
    if (!typeDir.isDirectory()) continue;
    const typeName = typeDir.name; // plural folder: rules, agents, …
    for (const ingDir of await fs.readdir(path.join(ingRoot, typeName), { withFileTypes: true })) {
      if (ingDir.isSymbolicLink()) skipped(path.join(ingRoot, typeName, ingDir.name));
      if (!ingDir.isDirectory()) continue;
      const dir = path.join(ingRoot, typeName, ingDir.name);
      const metaFile = path.join(dir, "ingredient.yaml");
      if (!(await present(metaFile))) continue;
      const meta = await readYaml(contain, metaFile, IngredientSchema);
      out.push({ ref: `${meta.type}/${meta.name}` as IngredientRef, dir, meta });
    }
  }
  return out;
}

async function gitHead(dir: string): Promise<string | null> {
  try {
    const { stdout } = await execProgram("git", ["-C", dir, "rev-parse", "HEAD"]);
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

/**
 * Whether `dir` sits inside a git working tree at all — true even for a freshly `git init`-ed
 * repository with no commits yet, unlike `gitHead`/`Forge.commit`, which is `null` in both that
 * case and the no-`.git`-at-all case. A caller that needs to tell the two apart (a refusal whose
 * wording depends on which is true) calls this in addition to checking `commit === null`.
 */
export async function gitIsRepo(dir: string): Promise<boolean> {
  try {
    const { stdout } = await execProgram("git", ["-C", dir, "rev-parse", "--is-inside-work-tree"]);
    return stdout.trim() === "true";
  } catch {
    return false;
  }
}

/**
 * Whether `dir` is a git repository with at least one commit — `gitIsRepo(dir)` can be true even
 * for a freshly `git init`-ed repository, but this needs HEAD to resolve.
 */
export async function gitHasCommit(dir: string): Promise<boolean> {
  try {
    const { stdout } = await execProgram("git", ["-C", dir, "rev-parse", "HEAD"]);
    return stdout.trim().length > 0;
  } catch {
    return false;
  }
}

/**
 * Ask git once per Forge which files it ignores; `ignored(rel)` is true when `rel` (Forge-relative POSIX)
 * equals an ignored entry or sits inside an ignored directory. Fails OPEN: when git cannot answer, nothing
 * is left out and `unchecked` is true. `any` is true only when the `ls-files` listing returned at least one entry
 * under a skills folder or a parent directory of one. `active` is true only when the Forge is a repository,
 * its root is not ignored, and git answered (not `unchecked`).
 *
 * When `root` does not exist, the check runs at `base` (the nearest existing ancestor), and `prefix` holds the
 * relative path from `base` to `root` with a trailing `/`. A caller that asks about a path `p` under `root`
 * passes `prefix + p` to git and maps the answer back to `p`. When `root` exists, `base === root` and `prefix`
 * is empty.
 *
 * The loader needs every ignored file under the skills at once; import asks per path through `ignoredPaths`
 * because the file it decides about may not exist in the Forge.
 */
export async function forgeIgnore(root: string): Promise<{ ignored: (rel: string) => boolean; unchecked: boolean; any: boolean; active: boolean; base: string; prefix: string }> {
  // When root does not exist, walk up to the nearest existing ancestor.
  let base = root;
  while (!(await exists(base))) {
    const parent = path.dirname(base);
    if (parent === base) {
      // Reached filesystem root with nothing existing: nothing is ignored.
      return { ignored: () => false, unchecked: false, any: false, active: false, base: root, prefix: "" };
    }
    base = parent;
  }
  const rel = base === root ? "" : path.relative(base, root).split(path.sep).join("/");
  const prefix = rel ? rel + "/" : "";

  // Not a repository: nothing is ignored.
  if (!(await gitIsRepo(base))) return { ignored: () => false, unchecked: false, any: false, active: false, base, prefix };
  // The Forge root itself is ignored by an enclosing repository: treat as not a repository for this purpose.
  // When root does not exist, check whether it would be ignored at base.
  const checkTarget = rel || ".";
  try {
    await execProgram("git", [...gitRead(base), "check-ignore", "-q", "--", checkTarget]);
    // exit 0: the root is ignored; nothing is left out
    return { ignored: () => false, unchecked: false, any: false, active: false, base, prefix };
  } catch (e) {
    const code = (e as { code?: number }).code;
    // exit 1: the root is not ignored; go on
    if (code !== 1) {
      // any other error: fail open
      return { ignored: () => false, unchecked: true, any: false, active: false, base, prefix };
    }
  }
  // When root does not exist, there is no ls-files to run: nothing exists there yet.
  // The rule asked at base for prefix + p is the same rule git applies once the folder exists,
  // so one cached answer per ForgeStage is fine.
  if (base !== root) {
    return {
      ignored: () => false,
      unchecked: false,
      any: false,
      active: true,
      base,
      prefix,
    };
  }
  // List ignored files and directories with ls-files, restricted to the trees that hold ingredients.
  // A Forge read by URL is a fresh `git worktree add` checkout, so it holds no ignored file and `any` is false there.
  let stdout: string;
  try {
    ({ stdout } = await execProgram("git", [...gitRead(root), "ls-files", "-z", "--others", "--ignored", "--exclude-standard", "--directory", "--", "ingredients", "profiles"], { maxBuffer: 64 * 1024 * 1024 }));
  } catch {
    // git failure: fail open
    return { ignored: () => false, unchecked: true, any: false, active: false, base, prefix };
  }
  // Parse NUL-separated output: entries ending in `/` are directories
  const entries = stdout.split("\0").filter(Boolean);
  const files = new Set<string>(CASE_FOLD ? entries.filter((e) => !e.endsWith("/")).map((e) => e.toLowerCase()) : entries.filter((e) => !e.endsWith("/")));
  const dirs: string[] = CASE_FOLD ? entries.filter((e) => e.endsWith("/")).map((e) => e.toLowerCase()) : entries.filter((e) => e.endsWith("/"));
  // `any` is true only when at least one entry lies under a skills folder or is a parent of one.
  const hasSkillEntry = entries.some(isSkillRelated);
  return {
    ignored: (rel: string) => {
      const q = CASE_FOLD ? rel.toLowerCase() : rel;
      if (files.has(q)) return true;
      for (const d of dirs) {
        if (q.startsWith(d)) return true;
      }
      return false;
    },
    unchecked: false,
    any: hasSkillEntry,
    active: true,
    base,
    prefix,
  };
}

/** Pattern for the two files never left out of a skill: ingredient.yaml and SKILL.md. */
const DECLARED_NAMES_PATTERN = new RegExp("^(ingredient\\.yaml|SKILL\\.md)$", RE_FLAGS);

/**
 * Whether `rel` (Forge-relative POSIX) lies inside a skill folder and git ignores it, while the skill's
 * `ingredient.yaml` is not ignored (a whole ignored skill folder is out of scope). Only skills have files
 * left out; other ingredient types read their named files by name, so nothing is left out. Used by the loader
 * and by `copyForgeForProof` so they agree on which files to leave out.
 */
export function leftOutOfIngredient(rel: string, ignored: (rel: string) => boolean): boolean {
  const m = SKILL_FILE_PATTERN.exec(rel);
  if (!m) return false;
  const file = m[2];
  // ingredient.yaml and SKILL.md are never left out
  if (DECLARED_NAMES_PATTERN.test(file)) return false;
  // If the file is not ignored, it is not left out
  if (!ignored(rel)) return false;
  // If the whole skill folder (its ingredient.yaml) is ignored, we do not leave files out
  const prefix = rel.slice(0, rel.length - file.length); // includes trailing /
  const yamlRel = prefix + "ingredient.yaml";
  if (ignored(yamlRel)) return false;
  return true;
}

/**
 * The files of a `LoadedIngredient`, minus its `leftOut`: the files `ingredientFiles` returns.
 */
export async function ingredientFiles(ing: LoadedIngredient): Promise<string[]> {
  const all = await listFiles(ing.dir);
  if (!ing.leftOut?.length) return all;
  const leftOut = new Set(ing.leftOut);
  return all.filter((f) => !leftOut.has(f));
}

/** A `DirReader` bound to a loaded ingredient: reads through containment, lists with `ingredientFiles` for the ingredient's own directory. */
export function ingredientReader(ing: LoadedIngredient): DirReader {
  return {
    readText: (abs) => readForgeText(ing.forgeRoot, abs),
    readBytes: (abs) => readForgeFile(ing.forgeRoot, abs),
    list: (dir) => dir === ing.dir ? ingredientFiles(ing) : listFiles(dir),
  };
}

/**
 * Whether `rel` (a Forge-relative POSIX path) is ignored by git. Fails closed: when git cannot
 * answer, the path counts as ignored.
 */
export async function gitIgnored(dir: string, rel: string): Promise<boolean> {
  try {
    await execProgram("git", [...(await gateRead(dir)), "check-ignore", "-q", "--", rel]);
    return true; // exit 0 means ignored
  } catch (e) {
    // exit 1 means not ignored; any other error fails closed
    if ((e as { code?: number }).code === 1) return false;
    return true; // fail closed
  }
}

/**
 * Whether `rel` (a workspace-relative POSIX path) is tracked by git. Fails closed: when git cannot
 * answer, the path counts as tracked (spec 52 §6.3). Exit 0 → tracked; exit 1 → not tracked; error → tracked.
 */
export async function gitTracked(dir: string, rel: string): Promise<boolean> {
  try {
    await execProgram("git", [...gitRead(dir), "ls-files", "--error-unmatch", "--", rel]);
    return true; // exit 0 means tracked
  } catch (e) {
    // exit 1 means not tracked; any other error fails closed (counts as tracked)
    if ((e as { code?: number }).code === 1) return false;
    return true; // fail closed
  }
}

/**
 * The git arguments for a read-only command that must not run hooks or take locks.
 * These keep `git` from running a `core.fsmonitor` command and a `post-index-change` hook
 * of the Forge's own `.git`; a `filter.<x>.clean` still runs, except under the gate's own commands (`gateRead`).
 */
export function gitRead(dir: string): string[] {
  return ["--no-optional-locks", "-C", dir, "-c", "core.fsmonitor=false"];
}

/** A filter key git reads, `filter.<name>.<clean|process|required>`; `<name>` may hold dots. */
const FILTER_KEY = /^filter\.(.+)\.(clean|process|required)$/;

/**
 * `gitRead`'s arguments for the gate's own commands (`gitDirty`, `gitUnheld`, `gitIgnored`), with every filter the
 * repository's own configuration names — its `config` and, with `extensions.worktreeConfig`, its worktree's, an included
 * file counting as the file that includes it — blanked: `filter.<x>.clean=` and `filter.<x>.process=` keep git from
 * running it, and `filter.<x>.required=false` keeps git from dying on the blanked filter. A `git status` over a stale
 * index otherwise re-reads a file through `filter.<x>.clean`, a command the Forge directory names (E11.2). A filter
 * whose name the repository's own configuration does not set — global, system or on the command line — still runs.
 * Read with `--local` (and `--worktree` under `extensions.worktreeConfig`) rather than `--show-scope`, which needs git 2.26. Throws when git cannot list the
 * keys or a name cannot be passed as `-c name=` — the callers fail closed.
 */
async function gateRead(dir: string): Promise<string[]> {
  const names = new Set<string>();
  // `--worktree` is read only where git keeps a worktree's own configuration: with a linked worktree and
  // `extensions.worktreeConfig` off, git refuses it (exit 128), and without the extension it reads the same file as `--local`.
  // `--local`: git honours an extension only from the repository's own `config`, never a global or system one.
  const perWorktree = await execProgram("git", [...gitRead(dir), "config", "--local", "--bool", "--get", "extensions.worktreeConfig"]).then(
    ({ stdout }) => stdout.trim() === "true",
    (e: { code?: number }) => {
      if (e.code === 1) return false; // not set
      throw e;
    },
  );
  for (const scope of perWorktree ? ["--local", "--worktree"] : ["--local"]) {
    let listed = "";
    try {
      ({ stdout: listed } = await execProgram("git", [...gitRead(dir), "config", scope, "--includes", "--name-only", "--get-regexp", FILTER_KEY.source]));
    } catch (e) {
      const code = (e as { code?: number }).code;
      // Exit 1: no such key. Exit 129 for --worktree: a git before 2.20, which reads no worktree configuration.
      if (code !== 1 && !(scope === "--worktree" && code === 129)) throw e;
    }
    for (const line of listed.split("\n")) {
      const m = FILTER_KEY.exec(line.trim());
      if (!m) continue;
      if (/[=\u0000-\u001f]/.test(m[1])) throw new Error("a filter name git cannot be handed");
      names.add(m[1]);
    }
  }
  const args = gitRead(dir);
  for (const x of [...names].sort()) args.push("-c", `filter.${x}.clean=`, "-c", `filter.${x}.process=`, "-c", `filter.${x}.required=false`);
  return args;
}

/**
 * True when the Forge has uncommitted changes — and also when `git status` cannot be run at all.
 * By the time this is called the directory is known to be a git repository (`forge.commit !== null`
 * is checked first), so a failure here is anomalous, and an anomaly is not evidence of a clean
 * tree. Failing closed costs a confusing refusal; failing open costs a deletion from a Forge with
 * no lock.
 */
export async function gitDirty(dir: string): Promise<boolean> {
  try {
    const { stdout } = await execProgram("git", [...(await gateRead(dir)), "status", "--porcelain"]);
    return stdout.trim().length > 0;
  } catch {
    return true;
  }
}

/** What must not reach a terminal from a file: C0, C1 and the bidirectional embeddings, overrides and isolates. */
export const TERMINAL_UNSAFE = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/;
const TERMINAL_UNSAFE_ALL = new RegExp(TERMINAL_UNSAFE.source, "g");

/** Strip TERMINAL_UNSAFE characters from a string, for display. */
export function cleanTerminalUnsafe(text: string): string {
  return text.replace(TERMINAL_UNSAFE_ALL, "");
}

/**
 * Format a list of file paths for display: "N file(s), first three, and K more" wording.
 * Returns `count` as "N file" or "N files" and `list` as the first three paths joined with ", "
 * plus ", and K more" if there are more than three.
 */
export function namedFiles(paths: string[]): { count: string; list: string; verb: "is" | "are" } {
  const word = paths.length === 1 ? "file" : "files";
  const verb: "is" | "are" = paths.length === 1 ? "is" : "are";
  const shown = paths.slice(0, 3);
  const more = paths.length > 3 ? `, and ${paths.length - 3} more` : "";
  return { count: `${paths.length} ${word}`, list: `${shown.join(", ")}${more}`, verb };
}

/** How one ignore rule is named in a message (spec 49 §4.2, Ruling 3): no path outside the tree, no control character. */
export function shownRule(source: string, line: string, pattern: string, commonDir: string | null): string {
  const slashed = (t: string) => {
    const p = t.replace(/\\/g, "/");
    return process.platform === "win32" ? p.toLowerCase() : p;
  };
  const absolute = path.isAbsolute(source) || /^[A-Za-z]:[\\/]/.test(source);
  let where: string;
  if (absolute) where = commonDir !== null && slashed(source) === `${slashed(commonDir)}/info/exclude` ? ".git/info/exclude" : "core.excludesFile";
  // In the tree a source is a .gitignore or the exclude file, reported from the top; a core.excludesFile can be spelled relative.
  else where = !climbsOut(source) && (source === ".git/info/exclude" || path.posix.basename(source) === ".gitignore") ? cleanTerminalUnsafe(source) : "core.excludesFile";
  const at = `${where}:${/^\d+$/.test(line) ? line : "?"}`;
  const shown = cleanTerminalUnsafe(pattern);
  return findSecrets(shown).length > 0 ? at : `${at} ${shown}`;
}

export interface IgnoredPath {
  /** The path as the caller spelled it. */
  path: string;
  /** `shownRule`'s words. */
  rule: string;
}

/**
 * The paths under `paths` git ignores at `root` (spec 49 §4.1). Fails open, unlike `gitIgnored`: that one protects a Forge
 * write, this one only informs. `-v` lists a negated rule too and exits 0 for it, so a path is ignored when its pattern is
 * not empty and does not start with `!`; the exit code decides nothing. A tracked file is never listed.
 */
export async function ignoredPaths(root: string, paths: string[], opts: { knownRepo?: boolean } = {}): Promise<{ ignored: IgnoredPath[]; unchecked: boolean }> {
  // First: a directory that is no repository and a path beyond a symbolic link both exit 128. A caller that has just
  // asked `gitIsRepo` itself passes `knownRepo` (E36.3, E36.4) — `docs validate` asks once per walk, not per level.
  if (!opts.knownRepo && !(await gitIsRepo(root))) return { ignored: [], unchecked: false };
  // Git refuses `/x` and answers for the spelling it is given: one query per normalized path, each named as the caller spells it.
  const spelled = new Map<string, string[]>();
  for (const p of paths) {
    const query = path.posix.normalize(p).replace(/^\/+/, "");
    spelled.set(query, [...(spelled.get(query) ?? []), p]);
  }
  let run: { code: number | null; stdout: string };
  try {
    run = await streamProgram("git", [...gitRead(root), "check-ignore", "--stdin", "-z", "-v", "-n"], {
      input: [...spelled.keys()].map((q) => `${q}\0`).join(""),
    });
  } catch (e) {
    if ((e as { code?: unknown }).code === "ENOENT") return { ignored: [], unchecked: false };
    return { ignored: [], unchecked: true };
  }
  const fields = run.stdout.split("\0");
  const records: Array<{ source: string; line: string; pattern: string; query: string }> = [];
  for (let i = 0; i + 3 < fields.length; i += 4) {
    const [source, line, pattern, query] = fields.slice(i, i + 4);
    if (pattern !== "" && !pattern.startsWith("!")) records.push({ source, line, pattern, query });
  }
  // Only a source spelled absolute needs it: in a linked worktree that is the common directory's exclude file.
  let commonDir: string | null = null;
  if (records.some((r) => path.isAbsolute(r.source) || /^[A-Za-z]:[\\/]/.test(r.source))) {
    try {
      const { stdout } = await execProgram("git", [...gitRead(root), "rev-parse", "--path-format=absolute", "--git-common-dir"]);
      commonDir = stdout.trim() || null;
    } catch {
      commonDir = null;
    }
  }
  const ignored: IgnoredPath[] = [];
  for (const r of records) {
    for (const p of spelled.get(r.query) ?? []) ignored.push({ path: p, rule: shownRule(r.source, r.line, r.pattern, commonDir) });
  }
  return { ignored, unchecked: run.code !== 0 && run.code !== 1 };
}

/**
 * Every file git tracks under `folders` (root-relative POSIX paths), as root-relative POSIX paths.
 * Fails open, unlike `gitTracked`, which answers for one path and fails closed.
 */
export async function trackedPaths(root: string, folders: string[]): Promise<{ tracked: Set<string>; unchecked: boolean }> {
  if (folders.length === 0) return { tracked: new Set(), unchecked: false };
  try {
    const { stdout } = await execProgram("git", [...gitRead(root), "--literal-pathspecs", "ls-files", "-z", "--", ...folders], { maxBuffer: 64 * 1024 * 1024 });
    const paths = stdout.split("\0").filter(Boolean);
    return { tracked: new Set(paths), unchecked: false };
  } catch {
    return { tracked: new Set(), unchecked: true };
  }
}

export interface UnheldPath {
  /** Forge-relative POSIX path (the path asked about, when git itself failed). */
  path: string;
  reason: "ignored" | "untracked" | "modified" | "skip-worktree" | "assume-unchanged" | "git failed";
}

/**
 * Ruling 37: the entries under `paths` (absolute, all inside the Forge `root`) that git does not
 * fully hold — ignored, untracked, modified, or index-flagged — where an overwrite or a deletion could not be
 * undone. `gitDirty` alone is not enough: plain `git status --porcelain` omits ignored files and
 * obeys `status.showUntrackedFiles=no`, so a Forge ignored by its enclosing repo, or an ignored
 * file inside a variant, passes it. `--ignored --untracked-files=all` surfaces both. Fails closed
 * like `gitDirty`: when git cannot answer, every path counts as not held.
 */
export async function gitUnheld(root: string, paths: string[]): Promise<UnheldPath[]> {
  if (paths.length === 0) return [];
  const rel = paths.map((p) => path.relative(root, p).split(path.sep).join("/") || ".");
  try {
    const gate = await gateRead(root);
    const { stdout } = await execProgram(
      "git",
      [...gate, "status", "--porcelain", "-z", "--ignored", "--untracked-files=all", "--", ...rel],
      { maxBuffer: 64 * 1024 * 1024 },
    );
    // `status --porcelain` names paths from the repository root, which is not the Forge root when
    // the Forge sits inside a larger repo; strip the Forge's prefix so every path unify prints —
    // here and in the late-failure message — is Forge-relative. `ls-files` below already is.
    const { stdout: prefixOut } = await execProgram("git", [...gate, "rev-parse", "--show-prefix"]);
    const prefix = prefixOut.trim();
    const forgeRel = (p: string) => (prefix && p.startsWith(prefix) ? p.slice(prefix.length) : p) || ".";
    const out: UnheldPath[] = [];
    const entries = stdout.split("\0");
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (e.length < 4) continue;
      const xy = e.slice(0, 2);
      out.push({ path: forgeRel(e.slice(3)), reason: xy === "!!" ? "ignored" : xy === "??" ? "untracked" : "modified" });
      // A rename or copy carries its original path as the next NUL-separated field.
      if (xy[0] === "R" || xy[0] === "C") i++;
    }
    // Ruling 39: `git status` trusts the index flags, so an entry marked skip-worktree or
    // assume-unchanged reports clean however much its file was edited — and that edit exists
    // nowhere git can restore it from. `ls-files -v` shows the flag: `S` for skip-worktree, a
    // lowercase tag for assume-unchanged.
    const { stdout: listed } = await execProgram("git", [...gate, "ls-files", "-v", "-z", "--", ...rel], {
      maxBuffer: 64 * 1024 * 1024,
    });
    for (const e of listed.split("\0")) {
      if (e.length < 3) continue;
      const tag = e[0];
      if (tag === "S" || tag === "s") out.push({ path: e.slice(2), reason: "skip-worktree" });
      else if (tag !== tag.toUpperCase()) out.push({ path: e.slice(2), reason: "assume-unchanged" });
    }
    return out;
  } catch {
    return rel.map((p) => ({ path: p, reason: "git failed" as const }));
  }
}

/** The refusal of a gated Forge writer when `gitUnheld` names paths: at most ten of them, then a count. */
export function unheldMessage(command: string, root: string, unheld: UnheldPath[]): string {
  const SHOWN = 10;
  const lines = unheld.slice(0, SHOWN).map((u) => `  ${u.path} is not held by git (${u.reason})`);
  if (unheld.length > SHOWN) lines.push(`  … and ${unheld.length - SHOWN} more`);
  return `${command} can only change files git can restore — ${unheld.length} path(s) under ${root} are not:\n${lines.join("\n")}`;
}

/** Plural folder name for an ingredient type (rules/, agents/, …). */
export function typeFolder(type: Ingredient["type"]): string {
  return type === "mcp" ? "mcp" : `${type}s`;
}

export async function readIngredientText(ing: LoadedIngredient, file: string): Promise<string> {
  return readForgeText(ing.forgeRoot, path.join(ing.dir, file));
}

/** Recursively list files under a directory, relative to it, sorted. */
export async function listFiles(dir: string, rel = ""): Promise<string[]> {
  const out: string[] = [];
  for (const e of await fs.readdir(path.join(dir, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...(await listFiles(dir, r)));
    else out.push(r);
  }
  return out.sort();
}

/* ---- the scratch copy a Forge proof runs on, and the link check its writes share (spec 30 `drift promote`, spec 29 `forge promote`) ---- */

const SYMLINK_REFUSAL = (rel: string, command: string) =>
  `${rel} is a symbolic link in the Forge — ${command} does not write through a link; replace it with the file and commit`;
const SYMLINK_DIR_REFUSAL = (rel: string, command: string) =>
  `${rel} is a symbolic link in the Forge — ${command} does not read a linked recipes, ingredients or profiles directory; replace it with the directory and commit`;
const NON_REGULAR_FILE_REFUSAL = (rel: string, command: string) =>
  `${rel} is not a regular file — ${command} cannot copy the Forge to prove its edit; remove it`;

/** The root directories loadForge reads; a link there causes the scratch to differ from the real Forge. */
const ROOT_DIRS = new Set(["ingredients", "recipes", "profiles"]);
/**
 * A root name as loadForge's `path.join(root, "recipes")` finds it: without case where the disk folds case by default
 * (Windows, macOS), as written elsewhere — so a `Recipes` on Linux, which loadForge never opens, is neither copied nor refused.
 */
const rootName = (name: string): string => (CASE_FOLD ? name.toLowerCase() : name);

/**
 * Copy what `loadForge` reads to a scratch directory, for the proof: `craftar.forge.yaml` and the `ingredients`,
 * `recipes` and `profiles` trees — nothing else at the root (`.git`, `node_modules`, loose files), since nothing the
 * proof plans reads it. A file the load leaves out (`leftOutOfIngredient`) is left out of the copy too, so the scratch
 * (which has no `.git`) loads the same files.
 * - A regular file: copied (its mode with it).
 * - A directory: recursed, then given the source directory's mode (off win32), so a write the real Forge would refuse
 *   for a directory's permissions is refused on the copy first; `removeProofCopy` gives the write permission back.
 * - A symbolic link to a FILE whose real path is inside the Forge: copied as a regular file (dereferenced).
 * - A symbolic link to a DIRECTORY (inside or outside): skipped — except a root directory link
 *   (ingredients, recipes, profiles), which is refused because loadForge follows it and the scratch would not.
 * - A symbolic link that is dangling, or whose target is a file OUTSIDE the Forge: left out; nothing can read it (spec 48 §4.2).
 * - A non-regular file (FIFO, socket, device): refused.
 * Exported so tests can verify the copy behaviour directly.
 */
export async function copyForgeForProof(forgeDir: string, scratchDir: string, command = "promote"): Promise<void> {
  const forgeReal = await fs.realpath(forgeDir);
  // Ask git which files are ignored, so we can leave them out of the copy
  const { ignored } = await forgeIgnore(forgeDir);

  async function walk(rel: string): Promise<void> {
    const src = path.join(forgeDir, rel);
    const dest = path.join(scratchDir, rel);

    const entries = await fs.readdir(src, { withFileTypes: true });
    for (const ent of entries) {
      const entRel = rel ? `${rel}/${ent.name}` : ent.name;
      const entSrc = path.join(src, ent.name);
      const entDest = path.join(dest, ent.name);

      // At the root, only what loadForge reads — on a disk that folds case (Windows, macOS) loadForge's `recipes` opens a
      // `Recipes` folder, so the copy keeps it too, under the name it has.
      if (rel === "" && rootName(ent.name) !== FORGE_MANIFEST && !ROOT_DIRS.has(rootName(ent.name))) continue;

      if (ent.isSymbolicLink()) {
        // First, check if we can resolve the symlink at all
        let targetReal: string;
        let targetStat;
        try {
          targetReal = await fs.realpath(entSrc);
          targetStat = await fs.stat(targetReal);
        } catch (e) {
          // Dangling or unresolvable: nothing can read it, since the real Forge's readers refuse it first (spec 48 §4.2).
          continue;
        }

        // If it's a directory (inside or outside Forge)
        if (targetStat.isDirectory()) {
          // A root directory link (ingredients, recipes, profiles) is refused: loadForge follows it
          // but the scratch would skip it, so the scratch would not load the same as the real Forge.
          if (rel === "" && ROOT_DIRS.has(rootName(ent.name))) {
            throw new Error(SYMLINK_DIR_REFUSAL(ent.name, command));
          }
          // Other directory links are skipped entirely — loadForge doesn't traverse them
          continue;
        }

        // Target is neither a directory nor a regular file (FIFO, socket, etc.) — refuse
        // Check this BEFORE the "inside Forge" check so the message is clear
        if (!targetStat.isFile()) {
          throw new Error(NON_REGULAR_FILE_REFUSAL(entRel, command));
        }

        // It's a file link — check if target is inside the Forge
        const relToForge = path.relative(forgeReal, targetReal);
        // A name starting with ".." but not a ".." segment is valid (e.g. "..notes")
        const isOutside = relToForge === ".." || relToForge.startsWith(".." + path.sep) || path.isAbsolute(relToForge);
        if (isOutside) {
          // Left out, for the same reason as a dangling link.
          continue;
        }

        // Skip files the load leaves out (leftOutOfIngredient)
        if (leftOutOfIngredient(entRel, ignored)) continue;

        // File link to inside the Forge — copy the target's bytes as a regular file (dereferenced)
        await fs.copyFile(targetReal, entDest);
      } else if (ent.isDirectory()) {
        await fs.mkdir(entDest, { recursive: true });
        await walk(entRel);
        // After the children, so the copy itself is not refused by a directory the Forge cannot write.
        if (process.platform !== "win32") await fs.chmod(entDest, (await fs.stat(entSrc)).mode & 0o7777);
      } else if (ent.isFile()) {
        // Skip files the load leaves out (leftOutOfIngredient)
        if (leftOutOfIngredient(entRel, ignored)) continue;
        // Regular file
        await fs.copyFile(entSrc, entDest);
      } else {
        // Non-regular file (FIFO, socket, device, etc.) — refuse
        throw new Error(NON_REGULAR_FILE_REFUSAL(entRel, command));
      }
    }
  }

  // Create the scratch root
  await fs.mkdir(scratchDir, { recursive: true });
  await walk("");
  // The root too carries the Forge root's owner permissions (a Forge root it cannot write into, say), never more than
  // the owner's: the copy stays private to this user.
  if (process.platform !== "win32") await fs.chmod(scratchDir, (await fs.stat(forgeDir)).mode & 0o700);
}

/**
 * The refusal for a write the scratch copy refused: the copy carries the Forge's file and directory modes, so what
 * cannot be written there cannot be written in the Forge either. Names the path relative to the copy, never the copy.
 */
export function scratchWriteRefusal(
  command: string,
  scratch: string,
  e: unknown,
  proved: "edit" | "move" = "edit",
  platform: NodeJS.Platform = process.platform,
): Error {
  // Not a write's refusal at all (a guard of the caller's): it is its own message.
  if (typeof (e as NodeJS.ErrnoException).code !== "string") return e instanceof Error ? e : new Error(String(e));
  const raw = (e as NodeJS.ErrnoException).path;
  // writeForgeFile's temporary sibling is an implementation detail: name the file it was writing.
  const at = raw ? path.join(path.dirname(raw), tempTarget(path.basename(raw))) : raw;
  const code = (e as NodeJS.ErrnoException).code as string;
  const shown = at ? path.relative(scratch, at).split(path.sep).join("/") : "a file";
  // Only a refusal the copied modes explain says anything of the Forge; a full or read-only temporary directory, or a
  // scanner holding a file there, is the temporary directory's.
  // On win32 the copy carries no directory mode (no chmod there) but does carry a file's read-only attribute, which
  // copyFile keeps: EACCES / EPERM there is the Forge's only for a read-only file, else a file held in the temporary
  // directory. A tree-shape code (ENOTDIR, EISDIR, ENOENT) comes from the tree the copy mirrors, as a mode does.
  const forgeCaused = TREE_REFUSALS.has(code) || (MODE_REFUSALS.has(code) && (platform !== "win32" || readOnlyFile(at)));
  if (!forgeCaused) return new Error(`${command}: the scratch copy in the temporary directory refused a write (${code}) — nothing written; free or fix the temporary directory and run again`);
  return new Error(`${command}: ${shown} could not be written on the scratch copy the ${proved} is proved on (${code}) — it cannot be written in the Forge either; nothing written`);
}
/** The codes a write gets from a file's or a directory's mode — what the copy carries from the Forge. */
const MODE_REFUSALS = new Set(["EACCES", "EPERM"]);
/** The codes a write gets from the tree's shape — which the copy mirrors from the Forge too. */
const TREE_REFUSALS = new Set(["ENOTDIR", "EISDIR", "ENOENT"]);
const readOnlyFile = (abs: string | undefined): boolean => {
  if (!abs) return false;
  try {
    const st = statSync(abs);
    return st.isFile() && (st.mode & 0o200) === 0;
  } catch {
    return false;
  }
};

/**
 * `copyForgeForProof` for a proof whose messages never name the copy (E38.1: unify, init): a copy refusal in words is
 * its own message; an I/O error (a full temporary directory, a file it cannot read) says the copy could not be made.
 */
export async function copyForProof(forgeDir: string, scratchDir: string, command: string): Promise<void> {
  try {
    await copyForgeForProof(forgeDir, scratchDir, command);
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (typeof code !== "string") throw e;
    throw new Error(`${command}: the Forge could not be copied to the temporary directory to prove the edit (${code}) — nothing written`);
  }
}

/**
 * A message from a load or a plan of the scratch copy names the copy; this puts the Forge's root in its place, whichever
 * spelling of the copy's path (as made, or its real path) the message holds.
 */
export async function proofPathsBack(copy: string, root: string): Promise<(text: string) => string> {
  const real = await fs.realpath(copy).catch(() => copy);
  return (t: string) => t.split(real).join(root).split(copy).join(root);
}

/**
 * Remove a scratch directory `copyForgeForProof` filled. The copy carries the Forge's directory modes, so a directory
 * without the write permission is given it back first (off win32) — otherwise its entries could not be removed and the
 * copy would be left behind. Never throws for a directory already gone.
 */
export async function removeProofCopy(dir: string): Promise<void> {
  if (process.platform !== "win32") {
    async function writable(d: string): Promise<void> {
      let st;
      try {
        st = await fs.lstat(d);
      } catch {
        return;
      }
      if (!st.isDirectory()) return;
      if ((st.mode & 0o700) !== 0o700) await fs.chmod(d, (st.mode & 0o7777) | 0o700).catch(() => undefined);
      let ents;
      try {
        ents = await fs.readdir(d, { withFileTypes: true });
      } catch {
        return;
      }
      for (const ent of ents) if (ent.isDirectory()) await writable(path.join(d, ent.name));
    }
    await writable(dir);
  }
  // Windows can hold a file a git child just read (EBUSY): retry as the suite's removeWithRetry does.
  await fs.rm(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 200 });
}

/**
 * Refuse a write through a symbolic link: every path, and every ancestor between it and `forgeDir`, that exists must
 * not be one. A path that does not exist yet is fine — it will be created.
 */
export async function assertNoLinkOnPath(forgeDir: string, paths: string[], command = "promote"): Promise<void> {
  const checked = new Set<string>();
  for (const abs of paths) {
    // The path and every ancestor up to but not including forgeDir
    let current = abs;
    while (path.relative(forgeDir, current) !== "") {
      if (checked.has(current)) break;
      checked.add(current);
      try {
        const stat = await fs.lstat(current);
        if (stat.isSymbolicLink()) {
          const rel = path.relative(forgeDir, current).split(path.sep).join("/");
          // The directory-specific message for a root directory (ingredients, recipes, profiles)
          if (ROOT_DIRS.has(rel)) {
            throw new Error(SYMLINK_DIR_REFUSAL(rel, command));
          }
          throw new Error(SYMLINK_REFUSAL(rel, command));
        }
      } catch (e) {
        // ENOENT means the path doesn't exist yet (it will be created) — that's fine
        if ((e as NodeJS.ErrnoException).code !== "ENOENT") {
          throw e;
        }
      }
      current = path.dirname(current);
    }
  }
}

/** Refuse a symbolic link to a directory anywhere inside `dir`: `listFiles` lists it as a file, and reading it fails with a raw `EISDIR`. Links to files and dangling links are left to the other checks. */
export async function assertNoDirLinkIn(forgeDir: string, dir: string, command: string): Promise<void> {
  let files: string[];
  try {
    files = await listFiles(dir);
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code ?? "unreadable";
    throw new Error(`${command}: cannot read ${path.relative(forgeDir, dir).split(path.sep).join("/")} (${code})`);
  }
  for (const rel of files) {
    const abs = path.join(dir, rel);
    // A file listed and gone before this lstat (a narrow race) holds no link: skip it rather than throw a raw ENOENT (E34.2d).
    const st = await fs.lstat(abs).catch((e: NodeJS.ErrnoException) => {
      if (e.code === "ENOENT") return null;
      throw e;
    });
    if (!st?.isSymbolicLink()) continue;
    const target = await fs.stat(abs).catch(() => null);
    if (target?.isDirectory()) {
      throw new Error(`${path.relative(forgeDir, abs).split(path.sep).join("/")} is a symbolic link to a directory in the Forge — ${command} does not read through it; replace it with the files and commit`);
    }
  }
}

/**
 * Refuse any symbolic link at or inside `dir` — to a file, to a directory (a junction on Windows) or leading nowhere —
 * for a command that moves `dir` whole (spec 51 §5): the scratch copy a proof runs on turns a file link into a plain
 * file, so the proof would pass and the moved link would then fail every plan. Names the link's Forge-relative path,
 * never its target; `readlink` is not called.
 */
export async function assertNoLinkIn(forgeDir: string, dir: string, command: string): Promise<void> {
  const rel = (abs: string) => path.relative(forgeDir, abs).split(path.sep).join("/");
  const refusal = (abs: string) => new Error(`${rel(abs)} is a symbolic link in the Forge — ${command} does not move a link; replace the link with what it points to, and commit`);
  const walk = async (at: string): Promise<void> => {
    let st;
    try {
      st = await fs.lstat(at);
    } catch (e) {
      throw new Error(`${command}: cannot read ${rel(at)} (${(e as NodeJS.ErrnoException).code ?? "unreadable"})`);
    }
    if (st.isSymbolicLink()) throw refusal(at);
    if (!st.isDirectory()) return;
    let entries;
    try {
      entries = await fs.readdir(at);
    } catch (e) {
      throw new Error(`${command}: cannot read ${rel(at)} (${(e as NodeJS.ErrnoException).code ?? "unreadable"})`);
    }
    for (const name of entries.sort()) await walk(path.join(at, name));
  };
  await walk(dir);
}

/**
 * The real path of `abs`, resolved through its nearest existing ancestor: `fs.realpath` needs the
 * path to exist, and a plan target usually does not yet — so the part that exists is resolved
 * (symlinks and all) and the part that does not is appended as written.
 *
 * It walks up only past a component that truly does not exist (`lstat` says ENOENT/ENOTDIR). Any
 * other outcome throws instead. A component `lstat` cannot inspect (a symlink loop or a permission
 * error on Linux) "cannot be inspected"; one it can inspect but `realpath` cannot follow (a
 * dangling symlink or junction, a loop on Windows) "exists but cannot be resolved". Resolving the
 * rest lexically would let a link that points into the Forge pass the containment check, so the gate
 * fails closed rather than guess where the target lands.
 */
export async function realpathOfNearest(abs: string): Promise<string> {
  let head = abs;
  const tail: string[] = [];
  for (;;) {
    try {
      return path.join(await fs.realpath(head), ...tail);
    } catch (realpathError) {
      try {
        await fs.lstat(head);
      } catch (lstatError) {
        const code = (lstatError as NodeJS.ErrnoException).code;
        if (code === "ENOENT" || code === "ENOTDIR") {
          const parent = path.dirname(head);
          if (parent === head) return abs;
          tail.unshift(path.basename(head));
          head = parent;
          continue;
        }
        throw cannotResolve(head, lstatError, "cannot be inspected");
      }
      throw cannotResolve(head, realpathError, "exists but cannot be resolved");
    }
  }
}

/**
 * The refusal for a target that cannot be resolved; the caller adds which command cannot prove it. `what` is
 * "cannot be inspected" when `lstat` itself failed, so the path is not known to exist, and "exists but cannot be
 * resolved" when `lstat` succeeded and `realpath` did not.
 */
export function cannotResolve(p: string, e: unknown, what: "cannot be inspected" | "exists but cannot be resolved"): CannotResolveError {
  const code = (e as NodeJS.ErrnoException | null)?.code ?? (e instanceof Error ? e.message : String(e));
  // Typed, so a refusal can show `p` by where it lands (`shownCannotResolve`); the message is unchanged.
  return new CannotResolveError(p, what, code);
}
