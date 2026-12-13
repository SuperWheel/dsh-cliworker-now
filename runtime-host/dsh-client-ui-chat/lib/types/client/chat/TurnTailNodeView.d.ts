import type { InjectFace, PropsRenderSlots } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { ChatNodeViewProps, PerformanceUsageInjected } from '../contract/slots.ts';
type TurnTailNodeViewProps = ChatNodeViewProps<'turn-tail'> & PropsRenderSlots<'conversation.chat.turnTail' | 'conversation.chat.assistant-actions'> & InjectFace<PerformanceUsageInjected>;
/** Turn-local actions and feature tail over the Location index, independent of Assistant placement. */
export declare const TurnTailNodeView: import("react").MemoExoticComponent<({ node, openFile, forkAt, renderSlot, t, useAccess, useChat, usePerformanceUsage, }: TurnTailNodeViewProps) => import("react").JSX.Element | null>;
export {};
//# sourceMappingURL=TurnTailNodeView.d.ts.map