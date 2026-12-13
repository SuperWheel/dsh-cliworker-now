import type { SubagentAddress } from '@deepseek-ai/dsh-subagent/client';
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { NS } from './locales.ts';
/** Business face of the subagent row's controls. */
export type SubagentRowActionsInjected = {
    /**
     * Open a subagent's Conversation in the right Sidebar, in its own pane while there is room.
     * @param address - the subagent to open.
     */
    readonly openChildAside: (address: SubagentAddress) => void;
};
/** Full props of the subagent row's controls. */
export type SubagentRowActionsProps = PropsRuntime<'conversation.session.panel.activity.item.actions'> & InjectFace<SubagentRowActionsInjected> & PropsLocale<typeof NS>;
/**
 * Offer to open a subagent row's Session in the right Sidebar, then close the
 * panel's overlay. An external task's row has no Session to open and shows no
 * control.
 * @param props - the row's item id, the Session list, the open callback, and copy.
 * @returns the control, or null for a row without a local Session.
 */
export declare function SubagentRowActions({ itemId, dismissOverlay, useSessions, openChildAside, t }: SubagentRowActionsProps): import("react").JSX.Element | null;
//# sourceMappingURL=SubagentRowActions.d.ts.map