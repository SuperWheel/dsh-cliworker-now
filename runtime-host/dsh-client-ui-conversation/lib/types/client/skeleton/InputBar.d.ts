/**
 * Binds the shell's Lexical editor to composer state and commands. Keep the same editor element inert as
 * the workspace picker trigger when no Session exists.
 * @see [Shell and standard props](../../../README.md#shell-and-standard-props)
 */
import type { ComposerBarProps, inputBarChildren } from '../contract/slots.ts';
export type InputBarProps = ComposerBarProps<keyof typeof inputBarChildren>;
export declare const InputBar: import("react").MemoExoticComponent<({ useSession, useInput, inputActions, keyboard, addFiles, removeAttachment, resolveDraftAttachments, retryFileUpload, registerFileIntake, toggleCommandMenu, stop, retry, resumeQueue, t, renderSlot, renderSlotChain, useBusyEnter, useFileUploads, useNotices, useLexicon, useMenuLauncher, useStopShortcut, useAccess, useMobile, useDocumentPortal, useProjection, sessionId, variant, occurrence, disabled: inert, blocked, workspacePickerOpen, onRequestWorkspace, placeholder, accessory, }: InputBarProps) => import("react").JSX.Element>;
//# sourceMappingURL=InputBar.d.ts.map