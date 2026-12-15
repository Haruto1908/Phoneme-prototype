/**
 * The banned word list (src/data/banned-words.txt): words the app must never show, say or explain to a child.
 * Every word a user types is checked here first. The same file and the same matching rule (banned-match.js) keep
 * these words, and their simple forms, out of the Word Builder's dictionary (scripts/make-words.mjs); the
 * "type any word" AI helper will check it before sending a request.
 */
import LIST from '../data/banned-words.txt?raw'
import { matchesBanned, parseBanned } from './banned-match.js'

const BANNED = parseBanned(LIST)

/** True when any word in the input is banned or a simple form of one (guns, gunned, killing…). */
export function isBanned(input: string): boolean {
  return matchesBanned(BANNED, input)
}
