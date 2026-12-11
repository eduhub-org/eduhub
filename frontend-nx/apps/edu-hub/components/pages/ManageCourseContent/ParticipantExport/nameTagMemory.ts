/**
 * Remembers the Organizer's Name Tag additions for a course in this browser,
 * so a multi-day event can be reprinted without typing them again. Extra
 * People live only here and are never sent to EduHub.
 */
import { isNameTagFormatId, NameTagExtraPerson, NameTagFormatId } from './nameTags';

export interface NameTagInstructorChange {
  roleLine: string;
  included: boolean;
}

export interface NameTagMemory {
  extraPeople: NameTagExtraPerson[];
  /** Changes to the defaults, by the instructor's user id. */
  instructors: Record<string, NameTagInstructorChange>;
}

const storageKey = (courseId: number) => `eduhub.nameTags.course.${courseId}`;

export const emptyNameTagMemory = (): NameTagMemory => ({ extraPeople: [], instructors: {} });
const empty = emptyNameTagMemory;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

const isExtraPerson = (value: unknown): value is NameTagExtraPerson =>
  isRecord(value) &&
  typeof value.firstName === 'string' &&
  typeof value.lastName === 'string' &&
  typeof value.roleLine === 'string';

const isInstructorChange = (value: unknown): value is NameTagInstructorChange =>
  isRecord(value) && typeof value.roleLine === 'string' && typeof value.included === 'boolean';

/** The browser's storage, or null where it is unavailable (server rendering, blocked storage). */
export const browserStorage = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

export const readNameTagMemory = (storage: Storage | null, courseId: number): NameTagMemory => {
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(storageKey(courseId)) ?? 'null');
    if (!isRecord(parsed)) return empty();
    const extraPeople = Array.isArray(parsed.extraPeople)
      ? parsed.extraPeople.filter(isExtraPerson).map(({ firstName, lastName, roleLine }) => ({
          firstName,
          lastName,
          roleLine,
        }))
      : [];
    const instructors = Object.fromEntries(
      Object.entries(isRecord(parsed.instructors) ? parsed.instructors : {})
        .filter(([, change]) => isInstructorChange(change))
        .map(([userId, change]) => {
          const { roleLine, included } = change as NameTagInstructorChange;
          return [userId, { roleLine, included }];
        })
    );
    return { extraPeople, instructors };
  } catch {
    return empty();
  }
};

export const writeNameTagMemory = (storage: Storage | null, courseId: number, memory: NameTagMemory) => {
  try {
    storage?.setItem(storageKey(courseId), JSON.stringify(memory));
  } catch {
    // Full or blocked storage: the additions just aren't remembered.
  }
};

export const clearNameTagMemory = (storage: Storage | null, courseId: number) => {
  try {
    storage?.removeItem(storageKey(courseId));
  } catch {
    // Nothing to clear.
  }
};

const FORMAT_STORAGE_KEY = 'eduhub.nameTags.format';
const DEFAULT_FORMAT: NameTagFormatId = 'L4785';

/** The format picked last, for every course alike. */
export const readNameTagFormat = (storage: Storage | null): NameTagFormatId => {
  try {
    const stored = storage?.getItem(FORMAT_STORAGE_KEY) ?? null;
    return isNameTagFormatId(stored) ? stored : DEFAULT_FORMAT;
  } catch {
    return DEFAULT_FORMAT;
  }
};

export const writeNameTagFormat = (storage: Storage | null, formatId: NameTagFormatId) => {
  try {
    storage?.setItem(FORMAT_STORAGE_KEY, formatId);
  } catch {
    // Full or blocked storage: the choice just isn't remembered.
  }
};
