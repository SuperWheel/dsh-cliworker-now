/** Gesture-time path and host resolution for Chat-owned file references. */
import type { Context } from '@deepseek-ai/cordis';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { WorkingDirectoryHost } from '@deepseek-ai/dsh-working-directory/types';
/**
 * Read the active non-local execution host of one Session from its open binding.
 * @param ctx - Chat plugin context.
 * @param sessionId - Session identity to inspect.
 * @returns Active execution host id and working directory, or `undefined` when local.
 */
export declare function sessionExecutionHost(ctx: Context, sessionId: SessionId): WorkingDirectoryHost | undefined;
/**
 * Bind path resolution to the originating Session without capturing its current directory.
 * @param ctx - Chat plugin context.
 * @param sessionId - Original Session identity.
 * @returns Resolver that reads the Session's active execution or local working directory at each call.
 */
export declare function sessionFilePath(ctx: Context, sessionId: SessionId): (path: string) => string;
//# sourceMappingURL=file-path.d.ts.map