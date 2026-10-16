/**
 * /export-session: export the current session as Agent-Trajectory
 * supplier-format JSONL trajectories, split at compaction boundaries.
 *
 * @module
 */
import type { Context } from '@deepseek-ai/cordis';
import Schema from '@deepseek-ai/schemastery';
import type { ExportSessionConfig } from './types.ts';
export type { ExportSessionConfig } from './types.ts';
export declare const name = "export-session-plugin";
export declare const inject: string[];
/** Default whitelist from the supplier contract; statistics hint only. */
export declare const DEFAULT_ALLOWED_MODELS: readonly string[];
/** Validated output shape of {@link Config} (defaults applied). */
export interface Config extends ExportSessionConfig {
}
/** Schemastery schema: validated Config fields with the bundle row's runtime defaults. */
export declare const Config: Schema<Config>;
/**
 * Register the /export-session host command.
 *
 * @param ctx - Host context carrying the human-command registry.
 * @param config - resolved export configuration.
 */
export declare function apply(ctx: Context, config: Config): void;
