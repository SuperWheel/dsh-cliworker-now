/** DOM selection validation and Markdown / detail-text extraction, independent of business actions. */
/** Serialize one selected slice using the mounted Markdown renderer. */
export type ReadMarkdown = (source: HTMLElement, range: Range) => string | null;
/**
 * Intersect a selection range with one participating source element.
 * @param range - full selection range across one or more sources.
 * @param source - participating `[data-text-interaction-source]` root.
 * @returns sub-range confined to `source`.
 */
export declare function sliceRangeToSource(range: Range, source: HTMLElement): Range;
/** Browser range within one User bubble or one Assistant Turn (prose Markdown or detail plain text). */
export interface TextSelection {
    readonly mode?: 'markdown' | 'detail';
    readonly source: HTMLElement;
    readonly sources?: readonly [HTMLElement, ...HTMLElement[]];
    readonly range: Range;
    readonly detailText?: string;
}
/**
 * Return the ordered non-empty tuple of participating source elements for a selection.
 * @param selection - validated single-source or same-Turn selection.
 * @returns ordered participating source roots.
 */
export declare function selectionSources(selection: TextSelection): readonly [HTMLElement, ...HTMLElement[]];
/**
 * Find a noncollapsed selection inside one User message bubble or one Assistant Turn:
 * - User message bubbles only admit selections confined to that single bubble.
 * - Within a single Assistant Turn (never crossing User rows or Turn boundaries):
 *   1. When touching ≥1 settled Assistant prose block, extract only Assistant prose Markdown (skipping details).
 *   2. When wholly inside settled detail blocks, extract layout-preserving plain text via `selection.toString()`.
 * @param root - mounted Chat interaction area.
 * @param selection - browser selection in that area's document.
 * @param readMarkdown - renderer for the current area.
 * @returns the validated selection descriptor, or null across roles, turns, or streaming rows.
 */
export declare function readTextSelection(root: HTMLElement, selection: Selection | null, readMarkdown: ReadMarkdown): TextSelection | null;
/**
 * Serialize selected DOM content: restored GFM + TeX Markdown for User bubbles and Assistant prose,
 * or layout-preserving `selection.toString()` plain text for pure detail-block selections.
 * @param selection - validated selection descriptor obtained through readTextSelection.
 * @param readMarkdown - renderer for the current area.
 * @returns serialized text; empty or excluded selections return null.
 */
export declare function selectedText(selection: TextSelection, readMarkdown: ReadMarkdown): string | null;
//# sourceMappingURL=text-selection.d.ts.map