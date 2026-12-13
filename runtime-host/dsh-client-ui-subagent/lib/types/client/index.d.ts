import type { Context as ClientContext } from '@deepseek-ai/cordis';
import { type SubagentKey } from './locales.ts';
declare module '@deepseek-ai/dsh-client-ui-slots/client' {
    interface LocaleNamespaceMap {
        /** Subagent catalog and read-only composer copy. */
        'subagent': SubagentKey;
    }
}
export type { SubagentCatalogInjected } from './SubagentCatalog.tsx';
export type { SubagentHeaderLineageProps } from './SubagentHeaderLineage.tsx';
export type { SubagentRowActionsInjected, SubagentRowActionsProps } from './SubagentRowActions.tsx';
export type { SubagentReadOnlyComposerProps, SubagentReadOnlyMatch, } from './SubagentReadOnlyComposer.tsx';
/**
 * Required services for subagent presentation and navigation. `uiSession.sessionStatus` provides the
 * `useSessionStatus` hook the lineage header and the activity source read from, so the plugin unloads and
 * reloads with it.
 */
export declare const inject: string[];
/**
 * Client plugin body: register the breadcrumb switcher, the flat subagents
 * activity source with its island icon and row controls, and the read-only
 * composer.
 * @param ctx - client root context.
 */
export declare function apply(ctx: ClientContext): void;
//# sourceMappingURL=index.d.ts.map