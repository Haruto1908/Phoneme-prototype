import type { Role } from './auth'
import { t, type Lang, type StringKey } from './i18n'

export const GROUPS: readonly Role[] = ['student', 'manager']

/**
 * Students and teachers are evaluated apart, so every chart, figure and label is for one group. The words
 * that name the group have a teacher version; anything not listed here reads the same for both.
 */
const TEACHER_WORD: Partial<Record<StringKey, StringKey>> = {
  students: 'teachers',
  studentCol: 'teacherCol',
  noStudents: 'noTeachers',
  selectStudent: 'selectTeacher',
  insStudents: 'insTeachers',
  insStudent: 'insTeacher',
  chActiveTime: 'chActiveTimeT',
  chLanguages: 'chLanguagesT',
  chByStudent: 'chByTeacher',
  chStarsByStudent: 'chStarsByTeacher',
  chModesByStudent: 'chModesByTeacher',
  kActive: 'kActiveT',
  kPerActive: 'kPerActiveT',
  improvingHint: 'improvingHintT',
  improvingHintOne: 'improvingHintOneT',
}

/** `t`, with the group's own word where the text names students. */
export function gt(key: StringKey, lang: Lang, group: Role, vars?: Record<string, string | number>): string {
  return t((group === 'manager' && TEACHER_WORD[key]) || key, lang, vars)
}

