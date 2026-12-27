import type { ReactNode } from 'react';
import type { PropsRenderSlots } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { ReferenceIconKind } from '@deepseek-ai/dsh-client-ui-primitives/client';
/** Display inputs of one chip (the node's cached owner projections). */
export interface ReferenceChipData {
    readonly source: string;
    readonly reference: string;
    readonly label: string;
    /** Domain glyph; absent renders the trigger marker instead of an icon. */
    readonly appearance?: ReferenceIconKind | undefined;
    /** Owner-resolution failure styling bit. */
    readonly invalid: boolean;
}
/** The composer supplies its Session's icon renderer when mounting the portal. */
export interface ReferenceChipProps extends ReferenceChipData {
    readonly renderSlot: PropsRenderSlots<'conversation.input.reference.icon'>['renderSlot'];
}
/**
 * Render one inline reference chip.
 * @param props - label, optional domain glyph, and the invalid bit.
 * @returns the chip body (icon + truncating label).
 */
export declare function ReferenceChip({ source, reference, label, appearance, invalid, renderSlot }: ReferenceChipProps): ReactNode;
//# sourceMappingURL=ReferenceChip.d.ts.map