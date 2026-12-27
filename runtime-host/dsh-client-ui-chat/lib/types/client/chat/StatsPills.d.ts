/** Composer activity and usage read independent whole-Session projections. */
import type { UseProjection } from '@deepseek-ai/dsh-api-session-controller/client';
import type { InjectFace } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { TokenUsageProjection } from '@deepseek-ai/dsh-token-meter/client';
import type { ChatViewSlotProps, PerformanceUsageInjected } from '../contract/slots.ts';
/**
 * Compact duration: 45.2s under a minute, 2m42s from there on.
 * @param ms - duration in milliseconds.
 * @param t - Composer translations for the active locale.
 * @returns display string.
 */
export declare function formatDuration(ms: number, t: ChatViewSlotProps['t']): string;
/**
 * Display-ready cache-hit share of prompt-side input over the whole durable log.
 * @param usage - the session's token-usage projection value.
 * @returns integer text when integer rounding stays below 100, otherwise the
 * minimum decimal precision that still rounds below 100; a full hit returns
 * 100, and no billed input returns null.
 */
export declare function cacheHitPercent(usage: TokenUsageProjection): string | null;
/**
 * Sum the three disjoint prompt-side billing buckets.
 * @param usage - the session's token-usage projection value.
 * @returns billed input tokens.
 */
export declare function billedInputTokens(usage: TokenUsageProjection): number;
type Translate = ChatViewSlotProps['t'];
/** Hooks and locale shared by composer statistics. */
export interface StatPillProps extends InjectFace<PerformanceUsageInjected> {
    useProjection: UseProjection;
    /** The owning dock's locale seat. */
    t: Translate;
}
/**
 * Turn and step counts with whole-session speed, opening the time and speed
 * dialog; Compact keeps only the speed reading.
 */
export declare const ActivityPill: import("react").MemoExoticComponent<({ useProjection, usePerformanceUsage, t }: StatPillProps) => import("react").JSX.Element | null>;
/** Whole-log token total and cache hit; Compact keeps only the cache hit. */
export declare const UsagePill: import("react").MemoExoticComponent<({ useProjection, usePerformanceUsage, t }: StatPillProps) => import("react").JSX.Element | null>;
export {};
//# sourceMappingURL=StatsPills.d.ts.map