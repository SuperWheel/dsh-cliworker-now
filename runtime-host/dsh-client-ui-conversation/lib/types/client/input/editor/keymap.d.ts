/**
 * Handles composer shortcuts before Lexical defaults. Let unclaimed keys fall through. Guard Enter and
 * Space through IME completion, including Safari's delayed keydown and legacy key code 229. Keep
 * placeholders hidden until text reconciliation finishes.
 * @see [Shell and standard props](../../../../README.md#shell-and-standard-props)
 */
import type { LexicalEditor } from 'lexical';
import type { ArbitrateKey, ArbitrateOutcome } from '../../contract/draft-editor.ts';
/** The bar-supplied behavior behind each intercepted gesture. */
export interface ComposerKeymapHandlers {
    /** Keyboard arbitration while the menu is open ('pass' when no pipeline). */
    arbitrate(key: ArbitrateKey, composing: boolean): ArbitrateOutcome;
    /** Space adjudication; true = a claim was applied — the keystroke is consumed. */
    space(): boolean;
    /** Dismiss the popupSelect shell (Escape layering: an open overlay closes first). */
    dismissPopup(): void;
    /** Replace the draft with an adjacent recalled prompt when recall applies; true = the arrow is consumed. */
    recallHistory(direction: 'older' | 'newer'): boolean;
    /** Whether Enter may submit right now (locked/busy states refuse). */
    canSubmit(): boolean;
    /** Plain Enter submits; exactly Ctrl+Enter or Cmd+Enter selects accelerated delivery. */
    submit(accelerated: boolean): void;
    /**
     * Pasted files with directory metadata supplied by the clipboard entry API.
     * @param files - browser files in clipboard order.
     * @param directories - known directory members; absent when no entry identifies a directory.
     */
    intakeFiles(files: readonly File[], directories?: ReadonlySet<File>): void;
    /** Pasted plain text (sanitized insertion through the shell). */
    pasteText(text: string): void;
}
/**
 * Register the composer keymap on one editor.
 * @param editor - the shell-owned editor.
 * @param handlers - bar-supplied behavior.
 * @returns the unregister disposer.
 */
export declare function registerComposerKeymap(editor: LexicalEditor, handlers: ComposerKeymapHandlers): () => void;
//# sourceMappingURL=keymap.d.ts.map