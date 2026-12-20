import path from "node:path";
import { forgeReader, readForgeFile } from "./contain.js";
import { classifyHunk, type ClassifiedHunk } from "./classify.js";
import { diffLines, splitLines, type Hunk } from "./diff.js";
import { fingerprintDir } from "./fingerprint.js";
import { ingredientFiles, type Forge, type LoadedIngredient } from "./forge.js";
import { isUtf8, hashNormalized } from "./text.js";
import type { HunkClass, IngredientRef } from "../schema/index.js";
import { metadataEntry, metadataFields, metadataFileClash, metadataText, rendersMetadata } from "./metadata-params.js";

export interface Distance {
  lines: number;
  hunks: number;
  /** The bodies are equal and the metadata differs — not "the metadata differs". */
  sameBodyDifferentMeta: boolean;
  identicalAfterNormalization: boolean;
}

export interface VariantEntry {
  ref: IngredientRef;
  profile: string;
  distance: Distance;
  /** Hunks by suggested class; a file present on one side only counts as one `block` (spec 08 §4.2). */
  classes: Record<HunkClass, number>;
}

export interface VariantGroup {
  base: IngredientRef;
  variants: VariantEntry[];
}

export interface OrphanVariant {
  ref: IngredientRef;
  profile: string;
  missingBase: IngredientRef;
}

export interface VariantReport {
  groups: VariantGroup[];
  orphans: OrphanVariant[];
}

export interface FileDiff {
  file: string;
  hunks: ClassifiedHunk[];
}

export interface IngredientDiff {
  files: FileDiff[];
  onlyInBase: string[];
  onlyInVariant: string[];
}

/**
 * The profile a variant belongs to. The importer writes `name = "<as>--<profile>"`,
 * so the profile is what follows the base name — never the text after the first `--`,
 * which would mangle a profile called `acme--eu`.
 */
export function profileOf(meta: { name: string; as?: string }): string | null {
  if (!meta.as) return null;
  const prefix = `${meta.as}--`;
  if (!meta.name.startsWith(prefix)) return null;
  const rest = meta.name.slice(prefix.length);
  return rest ? rest : null;
}

async function filesOf(ing: LoadedIngredient): Promise<Map<string, Buffer>> {
  const out = new Map<string, Buffer>();
  for (const rel of await ingredientFiles(ing)) {
    if (rel === "ingredient.yaml") continue;
    out.set(rel, await readForgeFile(ing.forgeRoot, path.join(ing.dir, rel)));
  }
  return out;
}

/**
 * The files of a base and its variant that differ, hunk by hunk, each hunk classified. At the metadata gate (`schema`,
 * spec 50 §5.5) each differing field of §5.2 follows, spelled `ingredient.yaml#<field>`, and a real file spelled so
 * is refused. The schema is required, so no caller diffs a Forge as if it were below the gate by omission.
 */
export async function diffIngredients(base: LoadedIngredient, variant: LoadedIngredient, schema: number): Promise<IngredientDiff> {
  const a = await filesOf(base);
  const b = await filesOf(variant);
  const atGate = rendersMetadata({ schema });
  if (atGate) {
    for (const [ing, files] of [[base, a], [variant, b]] as const) {
      const clash = metadataFileClash(ing.ref, files.keys());
      if (clash) throw new Error(clash);
    }
  }
  const files: FileDiff[] = [];
  for (const rel of [...a.keys()].sort()) {
    const otherBuf = b.get(rel);
    if (otherBuf === undefined) continue;
    const baseBuf = a.get(rel)!;
    // When the bytes are identical, no hunk — even if the content is not valid UTF-8.
    if (baseBuf.equals(otherBuf)) continue;
    // When bytes differ and either side is not valid UTF-8, report one binary hunk —
    // unless they hash the same after line-ending normalization (CRLF/LF differ only).
    if (!isUtf8(baseBuf) || !isUtf8(otherBuf)) {
      if (hashNormalized(baseBuf) === hashNormalized(otherBuf)) continue;
      const binaryHunk: ClassifiedHunk = {
        kind: "binary",
        a: { start: 1, lines: [] },
        b: { start: 1, lines: [] },
        suggestion: { class: "block", reason: `[binary] ${rel} differs` },
      };
      files.push({ file: rel, hunks: [binaryHunk] });
      continue;
    }
    // Both sides are valid UTF-8: decode and diff.
    const baseText = baseBuf.toString("utf8");
    const otherText = otherBuf.toString("utf8");
    // Classified here and nowhere else, so forge diff, forge variants and --save-plan agree (spec 08 §5.2).
    const hunks = diffLines(baseText, otherText).map((h) => ({ ...h, suggestion: classifyHunk(h) }));
    if (hunks.length) files.push({ file: rel, hunks });
  }
  if (atGate) {
    // A field on one side only is a hunk against nothing: never a one-sided entry, which unify would remove or copy.
    for (const field of metadataFields(base.meta)) {
      const baseText = metadataText(base.meta, field);
      const otherText = metadataText(variant.meta, field);
      if (baseText === otherText) continue;
      const hunks = diffLines(baseText, otherText).map((h) => ({ ...h, suggestion: classifyHunk(h) }));
      if (hunks.length) files.push({ file: metadataEntry(field), hunks });
    }
  }
  return {
    files,
    onlyInBase: [...a.keys()].filter((k) => !b.has(k)).sort(),
    onlyInVariant: [...b.keys()].filter((k) => !a.has(k)).sort(),
  };
}

async function measure(base: LoadedIngredient, variant: LoadedIngredient): Promise<{ distance: Distance; classes: Record<HunkClass, number> }> {
  // Below the metadata gate on purpose: the distance, its classes and "meta only" leave metadata entries out (spec 50 §5.5).
  const d = await diffIngredients(base, variant, 1);
  const baseFiles = await filesOf(base);
  const variantFiles = await filesOf(variant);
  // A file present on one side only counts as one hunk carrying all of its lines (spec 04,
  // Ruling 9). Counted directly: diffing against "" mismatches a file with no final newline.
  // For non-UTF-8 files, decode as latin1 (round-trips every byte) and use splitLines.
  const countLines = (buf: Buffer) => {
    if (isUtf8(buf)) return splitLines(buf.toString("utf8")).lines.length;
    return splitLines(buf.toString("latin1")).lines.length;
  };
  const oneSidedLines =
    d.onlyInBase.reduce((n, f) => n + countLines(baseFiles.get(f)!), 0) +
    d.onlyInVariant.reduce((n, f) => n + countLines(variantFiles.get(f)!), 0);
  // A hunk whose two sides carry the same lines exists only to carry the final-newline fact
  // (diff.ts' forceTrailingHunk): no line content changed, so it costs 0 lines. It still counts
  // as one hunk — it is a real difference — which keeps a newline-only variant nearer than any
  // variant with a changed line instead of tied with it. A binary hunk has no lines to compare.
  const sameLines = (h: Hunk) =>
    h.kind !== "binary" && h.a.lines.length === h.b.lines.length && h.a.lines.every((line, k) => line === h.b.lines[k]);
  const lineCount = (hunks: Hunk[]) =>
    hunks.reduce((k, h) => (h.kind === "binary" || sameLines(h) ? k : k + h.a.lines.length + h.b.lines.length), 0);
  const hunks = d.files.reduce((n, f) => n + f.hunks.length, 0) + d.onlyInBase.length + d.onlyInVariant.length;
  const lines = d.files.reduce((n, f) => n + lineCount(f.hunks), 0) + oneSidedLines;
  const bodyDiffers = hunks > 0;
  const sameFingerprint = (await fingerprintDir(base.dir, forgeReader(base.forgeRoot))) === (await fingerprintDir(variant.dir, forgeReader(variant.forgeRoot)));
  const classes: Record<HunkClass, number> = { evolution: 0, value: 0, block: d.onlyInBase.length + d.onlyInVariant.length };
  for (const f of d.files) for (const h of f.hunks) classes[h.suggestion.class]++;
  return {
    distance: {
      lines,
      hunks,
      sameBodyDifferentMeta: !bodyDiffers && !sameFingerprint,
      identicalAfterNormalization: !bodyDiffers && sameFingerprint,
    },
    classes,
  };
}

const nearest = (x: Distance, y: Distance) => x.lines - y.lines || x.hunks - y.hunks;

/** Bases that have at least one variant, nearest first, plus variants whose base is missing. */
export async function listVariants(forge: Forge): Promise<VariantReport> {
  const groups = new Map<IngredientRef, VariantEntry[]>();
  const orphans: OrphanVariant[] = [];
  for (const ing of forge.ingredients.values()) {
    const profile = profileOf(ing.meta);
    if (!profile || !ing.meta.as) continue;
    const baseRef = `${ing.meta.type}/${ing.meta.as}` as IngredientRef;
    const base = forge.ingredients.get(baseRef);
    if (!base) {
      // A recipe including this still emits it under the base name, so silence would hide a
      // broken Forge — the listing is where that state becomes visible.
      orphans.push({ ref: ing.ref, profile, missingBase: baseRef });
      continue;
    }
    const entry: VariantEntry = { ref: ing.ref, profile, ...(await measure(base, ing)) };
    groups.set(baseRef, [...(groups.get(baseRef) ?? []), entry]);
  }
  return {
    groups: [...groups]
      .map(([base, variants]) => ({
        base,
        variants: variants.sort((x, y) => nearest(x.distance, y.distance) || x.ref.localeCompare(y.ref)),
      }))
      .sort((x, y) => nearest(x.variants[0].distance, y.variants[0].distance) || x.base.localeCompare(y.base)),
    orphans: orphans.sort((x, y) => x.ref.localeCompare(y.ref)),
  };
}
