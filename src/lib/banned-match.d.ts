/** Types for banned-match.js (shared with scripts/make-words.mjs). */
export function parseBanned(text: string): Set<string>
export function matchesBanned(banned: Set<string>, input: string): boolean
