import type { ReactNode, Ref } from 'react';
import type { ConversationContentProps } from '../contract/slots.ts';
/** The owner's locale seat type, passed to hero chrome as a plain prop. */
type HeroTranslate = ConversationContentProps['t'];
/**
 * Basename label for the workspace chip (the shared derivation);
 * separator-only paths echo the raw cwd.
 * @param cwd - workspace directory path (non-empty).
 * @returns chip label.
 */
export declare function workspaceLabel(cwd: string): string;
/**
 * The workspace chip (folder + label + chevron), always interactive: before
 * the first message the workspace stays switchable — picking another one
 * moves the New Session flow to that workspace's blank session. Without a
 * label the chip renders its placeholder state: closed folder + the
 * "Choose workspace" call to action. Marks sit before the folder, inside the
 * same button, and their text starts the button's accessible name; without
 * marks the button is the same element it is without them.
 * @param props.label - chip label (see {@link workspaceLabel}); omitted → placeholder.
 * @param props.renderSlot - authorized renderer, which renders the marks inside the button.
 * @param props.marked - true while a mark is registered, which the caller derives; the button renders the list then.
 * @param props.menuOpen - menu expansion echo.
 * @param props.onClick - menu toggle.
 * @returns the chip button element.
 */
export declare function WorkspaceChip({ buttonRef, label, renderSlot, marked, menuOpen, onClick, t }: {
    buttonRef?: Ref<HTMLButtonElement>;
    label?: string | undefined;
    renderSlot: ConversationContentProps['renderSlot'];
    marked?: boolean;
    menuOpen?: boolean;
    onClick?: () => void;
    t: HeroTranslate;
}): import("react").JSX.Element;
/** Hero chrome props. The workspace row rides the InputBar accessory hole, not here. */
export interface HeroShellProps {
    /** The owner's locale seat, passed down as a plain prop. */
    t: HeroTranslate;
    /** Authorized renderer for the hero brand-mark and headline slots. */
    renderSlot: ConversationContentProps['renderSlot'];
    /** Text shown instead of the default headline and preview badge. */
    headline?: string | undefined;
    /**
     * True for the standalone, non-embedded home, whose default headline text passes through the headline slot while
     * the preview badge stays outside it; omitted, the text renders directly.
     */
    standalone?: boolean;
    /** Overlay content after the stack (modals). */
    children?: ReactNode;
}
/**
 * Render the hero chrome (headline only; no composer, no workspace row).
 * @param props - see {@link HeroShellProps}.
 * @returns the centered hero element tree.
 */
export declare function HeroShell({ t, renderSlot, headline, standalone, children }: HeroShellProps): import("react").JSX.Element;
export {};
//# sourceMappingURL=EmptyHero.d.ts.map