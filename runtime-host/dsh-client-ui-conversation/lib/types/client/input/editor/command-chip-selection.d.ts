/**
 * Select the adjacent command chip visually on the first deletion and remove it on the next matching
 * deletion. Keep the editor caret collapsed so typing and arrow keys retain text behavior.
 * @see [Shell and standard props](../../../../README.md#shell-and-standard-props)
 */
import type { LexicalEditor } from 'lexical';
/**
 * Register two-step deletion for the command chip.
 * @param editor - the shell-owned editor.
 * @returns the unregister disposer, which also clears a selected chip.
 */
export declare function registerCommandChipSelection(editor: LexicalEditor): () => void;
//# sourceMappingURL=command-chip-selection.d.ts.map