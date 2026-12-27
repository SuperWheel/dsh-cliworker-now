/**
 * Plugins publish localized blockers into the Session's composer store. Disabling input is only a visual
 * cue. The Host must still reject unroutable prompts.
 * @see [Shell and standard props](../../../README.md#shell-and-standard-props)
 */
import { type SnapshotStore } from '@deepseek-ai/dsh-client-store';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { ComposerBlock, ComposerBlocks } from '../contract/composer-blocks.ts';
/** The per-session composer-block registry (one instance per plugin fiber). */
export declare class ComposerBlockRegistry implements ComposerBlocks {
    private readonly stores;
    /** @inheritdoc */
    set(sessionId: SessionId, block: ComposerBlock | undefined): void;
    /** @inheritdoc */
    storeFor(sessionId: SessionId): SnapshotStore<ComposerBlock | undefined>;
    /** @inheritdoc */
    forget(sessionId: SessionId): void;
}
//# sourceMappingURL=blocks.d.ts.map