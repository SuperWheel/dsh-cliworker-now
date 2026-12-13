import type { Context } from '@deepseek-ai/cordis';
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store';
import type { PerformanceUsageMode } from '../../chat-settings.ts';
/**
 * Register this package's business renderers behind the keyed Chat Node seat.
 * @param ctx - owning UI Conversation context.
 * @param performanceUsage - live statistics detail preference.
 */
export declare function registerChatNodeRenderers(ctx: Context, performanceUsage: ObservableSnapshot<PerformanceUsageMode>): void;
//# sourceMappingURL=register-node-renderers.d.ts.map