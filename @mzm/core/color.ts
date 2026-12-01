/**
 * Decides whether ANSI color formatting should be written to the output.
 *
 * `@cliffy/ansi` delegates to `@std/fmt/colors`, which only consults `Deno.noColor`.
 * Under bun that is never defined, so colors are always on unless they are switched off here.
 * @module
 */
import {colors} from '@cliffy/ansi/colors'

/**
 * Determines if color output should be enabled
 * @param env - the environment variables of the process
 * @param is_tty - whether stdout is attached to a terminal
 * @returns true when stdout is a terminal and NO_COLOR is not set (https://no-color.org)
 */
export function shouldColor(
  env: Record<string, string | undefined> = process.env
, is_tty: boolean = Boolean(process.stdout.isTTY)
): boolean {
  if (env.NO_COLOR) return false
  return is_tty
}

/**
 * Enables or disables color output for the whole process
 * @param enabled - defaults to the result of {@link shouldColor}
 * @returns whether color output is enabled
 */
export function configureColor(enabled: boolean = shouldColor()): boolean {
  colors.setColorEnabled(enabled)
  return colors.getColorEnabled()
}
