/** Step-run grouping and localized titles for projected step-process activity. */
import type { ChatViewSlotProps } from '../contract/slots.ts';
import type { ProcessActivitySummary } from '../contract/process-groups.ts';
import type { ChatPresentationPolicy } from '../presentation-policy.ts';
/**
 * Decide whether a Turn shows its step runs behind group headers or flat.
 * Detailed keeps the open Turn, and the latest completed Turn until the next input, flat.
 * @param grouping - the work-details mode's step grouping.
 * @param turnOpen - whether the Turn is still running.
 * @param deferCollapse - whether the latest completed Turn stays flat until the next input.
 * @returns whether the step runs render as group headers.
 */
export declare function stepRunsGrouped(grouping: ChatPresentationPolicy['stepGrouping'], turnOpen: boolean, deferCollapse: boolean): boolean;
/**
 * Compose a closed group's localized title from its top three categories without counts.
 * @param summary - ranked work and phase evidence for this range.
 * @param t - Chat namespace translator.
 * @returns the secondary disclosure title.
 */
export declare function processTitle(summary: ProcessActivitySummary, t: ChatViewSlotProps['t']): string;
/**
 * Title an open group while no tool runs: the request analysis before any non-Context work, then the completed work and the next step.
 * @param summary - ranked work and phase evidence for this range.
 * @param t - Chat namespace translator.
 * @returns the live title without its detail.
 */
export declare function thinkingTitle(summary: ProcessActivitySummary, t: ChatViewSlotProps['t']): string;
//# sourceMappingURL=step-process.d.ts.map