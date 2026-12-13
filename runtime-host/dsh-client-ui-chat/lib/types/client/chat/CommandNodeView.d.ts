import type { CompactionRowInjected } from './CompactionItem.tsx';
import type { InjectFace, PropsRenderSlots } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { ChatNodeViewProps } from '../contract/slots.ts';
type CommandNodeViewProps = ChatNodeViewProps<'command'> & PropsRenderSlots<'conversation.chat.commandview'>;
/** Ordinary command lifecycle renderer with command-name keyed specialization. */
export declare const CommandNodeView: import("react").MemoExoticComponent<({ node, renderSlot, t }: CommandNodeViewProps) => import("react").JSX.Element>;
/** One integrated `/compact` command and compaction transaction renderer. */
export declare const ManualCompactionNodeView: import("react").MemoExoticComponent<({ node, openCompaction, useCompactionPreview, t, }: ChatNodeViewProps<"manual-compaction"> & InjectFace<CompactionRowInjected>) => import("react").JSX.Element>;
export {};
//# sourceMappingURL=CommandNodeView.d.ts.map