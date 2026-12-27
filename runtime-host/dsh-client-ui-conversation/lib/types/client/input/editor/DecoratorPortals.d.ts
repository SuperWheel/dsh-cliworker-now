import type { ReactNode } from 'react';
import type { LexicalEditor } from 'lexical';
import { type ReferenceChipProps } from './ReferenceChip.tsx';
/** Portal-loop props. */
export interface DecoratorPortalsProps {
    /** The bound editor; null (no-session) renders nothing. */
    readonly editor: LexicalEditor | null;
    readonly renderSlot: ReferenceChipProps['renderSlot'];
}
/**
 * Render every decorator's React face into its editor host element.
 * @param props - the editor to observe.
 * @returns the live portal set.
 */
export declare function DecoratorPortals({ editor, renderSlot }: DecoratorPortalsProps): ReactNode;
//# sourceMappingURL=DecoratorPortals.d.ts.map