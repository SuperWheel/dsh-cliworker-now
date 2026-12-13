/** The Composer model's private Lexical editor, projections, and node operations. */
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store';
import type { LexicalEditor } from 'lexical';
import type { QuoteSummary } from '@deepseek-ai/dsh-client-ui-primitives/client';
import type { DraftQuote, DraftReference, ReferenceInsert } from '../../contract/draft-editor.ts';
import type { CommandClaim } from '../../contract/input.ts';
import type { QuoteNodeLabels } from './QuoteNode.tsx';
import type { EditorProjection } from './projection.ts';
import type { DetectSpan } from './span-map.ts';
type Lexicon = ReadonlyMap<'/' | '@', readonly string[]>;
/** Model callbacks read at the same editor registration and update points. */
interface DraftEditorRuntimeDeps {
    readonly onUpdate: () => void;
    readonly quoteLabels: () => QuoteNodeLabels;
    readonly openReference: (source: string | undefined, reference: Pick<ReferenceInsert, 'ref' | 'appearance'>) => boolean;
    readonly lexicon: () => Lexicon;
    readonly resolveLexicon: () => ObservableSnapshot<Lexicon> | undefined;
}
/** Editor update that removes submitted content while retaining any newer draft suffix. */
export declare const DRAFT_SUBMITTED_TAG = "dsh-draft-submitted";
/** One model-owned editor; registration and disposal remain with its model. */
export declare class DraftEditorRuntime {
    private readonly deps;
    /** The editor bound by the Composer's contenteditable host. */
    readonly editor: LexicalEditor;
    private projected;
    /** Stable occurrence ids per chip NodeKey (undo restores keys, so ids survive it too). */
    private readonly occurrenceIds;
    private occurrenceSeq;
    /** Live lexicon subscription disposer; undefined until the controller resolves. */
    private lexiconOff;
    private lexiconSource;
    /** Undo and redo state owned by the registered history listener. */
    private readonly history;
    /** @param deps - model callbacks used by editor listeners and transforms. */
    constructor(deps: DraftEditorRuntimeDeps);
    /**
     * Install editor behavior after the model holds this runtime.
     * @returns unregister callback that also detaches the editor root.
     */
    register(): () => void;
    /** The latest committed editor projection. */
    get projection(): EditorProjection;
    /**
     * Run one editor edit whose result is observable on return. At the top
     * level this is a discrete update. Inside this editor's own update —
     * command handlers land here synchronously (space/enter picks, paste) —
     * $-functions are already legal, and wrapping them in update() would DEFER
     * them past the synchronous bail answer (and a nested discrete throws);
     * the body runs directly and the outer update commits it.
     * @param fn - the $-edit body.
     */
    private applyEdit;
    /**
     * Focus the editor and restore its stored selection. Edits made while the
     * editor is unfocused skip the DOM selection, and Lexical begins a focus made
     * inside a drop event or outside any event from that stale DOM selection, so
     * an editor that was unfocused has its stored selection applied again.
     * Called from inside an update of this editor, it focuses without restoring.
     */
    focus(): void;
    /**
     * Run a top-level edit now, or in a microtask when called from inside an
     * update of this editor (a key command handler). Nested edits and update
     * callbacks both run while the editor still counts as updating, so the
     * edit's revision would not be observable when it returns.
     * @param fn - the edit, run outside any update.
     */
    afterUpdate(fn: () => void): void;
    /**
     * Reconnect decorations when the optional trigger provider changes.
     * The rescan reads the current editor and does not replace its content.
     */
    refreshLexiconSubscription(): void;
    /**
     * Re-project inside the existing editor update callback.
     * @returns the projection preceding this read.
     */
    refreshProjection(): EditorProjection;
    private occurrenceIdOf;
    /**
     * Replace the whole draft (persisted-draft seed and programmatic writes).
     * Placeholder-sanitized; newlines split paragraphs; the caret lands at the
     * end. Merged into history so a seed is not an undoable step of its own,
     * unless `undoable` makes the replacement its own undo step.
     * @param text - the full next draft.
     * @param undoable - record the replacement as a separate undo step.
     */
    setDraft(text: string, undoable?: boolean): void;
    /**
     * Add plain text after the current draft as new paragraphs, keeping its text
     * and references; an empty draft takes the text as its whole content.
     * Placeholder-sanitized; the caret lands at the end; merged into history
     * like {@link setDraft}.
     * @param text - plain text to add.
     */
    appendDraft(text: string): void;
    /**
     * Insert pasted plain text over the current editor selection
     * (placeholder-sanitized). The paste event's own default is suppressed by
     * the caller; PASTE_TAG makes the paste its own history boundary, so one
     * undo never removes both the paste and typing inside the merge window.
     * @param text - pasted plain text.
     */
    paste(text: string): void;
    /**
     * The live selection as a detect-coordinate span (menu-launcher synthetic
     * hits replace it on pick); an absent selection answers a collapsed span at
     * the document end.
     * @returns the ordered [start, end) span in detect coordinates.
     */
    caretSpan(): {
        start: number;
        end: number;
    };
    /**
     * Replace a mapped span without applying the model's phase or revision guards.
     * @param span - detect-coordinate range.
     * @param text - inserted text.
     * @returns whether the range mapped and the edit applied.
     */
    replaceText(span: DetectSpan, text: string): boolean;
    /**
     * Insert an asynchronous text result as one independent undo operation.
     * @param span - owner-validated insertion range.
     * @param text - text sanitized with the same rules as paste.
     * @returns whether the range mapped and the edit applied.
     */
    insertAsyncText(span: DetectSpan, text: string): boolean;
    /**
     * Insert a reference chip with the existing trailing-space rule.
     * @param span - detect-coordinate range.
     * @param ref - reference fields.
     * @param tail - the character following the range before editing.
     * @returns whether the range mapped and the edit applied.
     */
    insertReference(span: DetectSpan, ref: ReferenceInsert, tail: string): boolean;
    /**
     * Replace a span with a command chip followed by the claim token's
     * argument separator, unless the separator already follows.
     * @param span - detect-coordinate range.
     * @param claim - the command claim the chip anchors.
     * @param tail - the character following the range before editing.
     * @param mergeHistory - merge into the previous history entry (a restored
     * draft's chip is part of its seed, not an undoable step).
     * @returns whether the range mapped and the edit applied.
     */
    insertCommand(span: DetectSpan, claim: CommandClaim, tail: string, mergeHistory?: boolean): boolean;
    /**
     * Insert an ordered file-reference batch after the live selection without deleting it.
     * @param references - validated references in source order.
     * @returns whether the live insertion position accepted the batch.
     */
    insertFileReferences(references: readonly ReferenceInsert[]): boolean;
    /**
     * Insert one quote after the retained draft selection as an independent undo edit.
     * @param text - nonblank selected transcript text.
     * @param labels - current localized editor controls.
     * @param summary - readable display shown instead of the text.
     * @returns whether the insertion position accepted the node.
     */
    insertQuote(text: string, labels: QuoteNodeLabels, summary?: QuoteSummary): boolean;
    /** Remove one quote node and leave the editor caret at its former position. */
    private removeQuote;
    /** Delete the QuoteNode immediately beside one collapsed caret. */
    private deleteAdjacentQuote;
    /**
     * Clear committed content using the model's suffix decision inside the editor update.
     * @param prefixLength - returns the clipboard-prefix length to remove, or null to clear the root.
     */
    clearCommittedDraft(prefixLength: (clipboardText: string) => number | null): void;
    /**
     * Import semantic content or a model-selected failure snapshot with fresh reference nodes.
     * @param draft - clipboard text.
     * @param occurrences - reference occurrences in clipboard order.
     * @param quotes - atomic quotes in clipboard order.
     * @param labels - localized quote controls.
     */
    restoreDraft(draft: string, occurrences: readonly DraftReference[], quotes?: readonly DraftQuote[], labels?: QuoteNodeLabels): void;
    /**
     * Make the current document the undo target of the next pushed step. A cut
     * history (after a submission) has no current entry to undo to, and Lexical
     * refuses to restore a root without a paragraph, so an empty root gains one first.
     */
    private keepUndoBaseline;
    /** Cut the editor's undo history after a committed clear or restoration. */
    clearHistory(): void;
}
export {};
//# sourceMappingURL=runtime.d.ts.map