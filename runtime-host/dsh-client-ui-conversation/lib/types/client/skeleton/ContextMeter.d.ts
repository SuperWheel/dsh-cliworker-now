/** Composer context-occupancy meter: a ring and percentage below the card fed by the
 * `contextPressure` projection, with a click-open panel of the heuristic
 * `contextBreakdown` composition (system prompt, tools, conversation).
 * Renders nothing until a provider reports both pressure and a route
 * capacity. */
import type { UseProjection } from '@deepseek-ai/dsh-api-session-controller/client';
import type { ComposerBarProps } from '../contract/slots.ts';
export interface ContextMeterProps {
    useProjection: UseProjection;
    /** The owning bar's locale seat, passed down as a plain prop. */
    t: ComposerBarProps['t'];
    /** The owning bar's application-document portal, which holds the breakdown panel. */
    Portal: ReturnType<ComposerBarProps['useDocumentPortal']>;
}
export declare function ContextMeter({ useProjection, t, Portal }: ContextMeterProps): import("react").JSX.Element | null;
//# sourceMappingURL=ContextMeter.d.ts.map