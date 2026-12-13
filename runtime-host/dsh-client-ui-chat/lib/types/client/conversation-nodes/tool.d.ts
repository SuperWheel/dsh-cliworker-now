import type { Context } from '@deepseek-ai/cordis';
import type { ConversationNodeDefinition, ToolCallBlock } from '@deepseek-ai/dsh-client-ui-conversation/client';
declare module '../contract/chat-nodes.ts' {
    interface ChatNodeDataMap {
        /** Root Tool lifecycle with recursively nested subcalls. */
        'tool-call': ToolChatData;
    }
}
/**
 * Fold State of one root Tool call. Dispatch updates mutate it in place and return the same object, as the
 * [Assembler update rule](../../../../../../.agents/notes/implemented/architecture/2026-08-09-client-conversation-node-assembly.md)
 * permits.
 */
interface ToolState {
    /** Absent until a named delta or `tool/call` identifies the call. */
    root: ToolCallBlock | undefined;
    /** Dispatch edges accumulated by incremental updates. */
    calls: DispatchTree;
}
/**
 * Nested dispatch edges, keyed by parent then child call id and mutated in place
 * ([rationale](../../../../../../.agents/notes/implemented/bug-fix/2026-11-27-ptc-dispatch-fold-quadratic.md)).
 * Published Tool call blocks carry their own arrays and never alias this tree.
 */
interface DispatchTree {
    /** Children of each parent, in dispatch order. */
    children: Map<string, Map<string, ToolCallBlock>>;
    parents: Map<string, string>;
}
/** Root Tool preparation, dispatch, result, and nested PTC calls. */
export declare const toolDefinition: ConversationNodeDefinition<ToolState>;
/**
 * Register the root Tool lifecycle and nested-subcall contribution.
 * @param ctx - owning UI Conversation context.
 */
export declare function registerToolConversationNode(ctx: Context): void;
export {};
//# sourceMappingURL=tool.d.ts.map