import {
  clearNameTagMemory,
  readNameTagFormat,
  readNameTagMemory,
  writeNameTagFormat,
  writeNameTagMemory,
} from '../nameTagMemory';

const memoryStorage = (): Storage => {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => void items.delete(key),
    setItem: (key, value) => void items.set(key, String(value)),
  };
};

describe('name tag memory', () => {
  const memory = {
    extraPeople: [{ firstName: 'Tim', lastName: 'Technik', roleLine: 'Technik' }],
    instructors: { u1: { roleLine: 'Moderation', included: false } },
  };

  it('remembers Extra People and instructor changes per course', () => {
    const storage = memoryStorage();
    writeNameTagMemory(storage, 7, memory);

    expect(readNameTagMemory(storage, 7)).toEqual(memory);
    expect(readNameTagMemory(storage, 8)).toEqual({ extraPeople: [], instructors: {} });
  });

  it('forgets a course on clear', () => {
    const storage = memoryStorage();
    writeNameTagMemory(storage, 7, memory);
    writeNameTagMemory(storage, 8, memory);
    clearNameTagMemory(storage, 7);

    expect(readNameTagMemory(storage, 7)).toEqual({ extraPeople: [], instructors: {} });
    expect(readNameTagMemory(storage, 8)).toEqual(memory);
  });

  it('drops stored data it does not understand', () => {
    const storage = memoryStorage();
    storage.setItem('eduhub.nameTags.course.7', 'not json');
    expect(readNameTagMemory(storage, 7)).toEqual({ extraPeople: [], instructors: {} });

    storage.setItem(
      'eduhub.nameTags.course.7',
      JSON.stringify({
        extraPeople: [{ firstName: 'Tim' }, 42, { firstName: 'Ada', lastName: 'L', roleLine: 'x' }],
        instructors: { u1: { roleLine: 3 }, u2: { roleLine: 'Team', included: true } },
      })
    );
    expect(readNameTagMemory(storage, 7)).toEqual({
      extraPeople: [{ firstName: 'Ada', lastName: 'L', roleLine: 'x' }],
      instructors: { u2: { roleLine: 'Team', included: true } },
    });
  });

  it('works without storage', () => {
    expect(readNameTagMemory(null, 7)).toEqual({ extraPeople: [], instructors: {} });
    expect(() => writeNameTagMemory(null, 7, memory)).not.toThrow();
    expect(() => clearNameTagMemory(null, 7)).not.toThrow();
  });
});

describe('name tag format memory', () => {
  it('remembers the last format and falls back to the label sheet', () => {
    const storage = memoryStorage();
    expect(readNameTagFormat(storage)).toBe('L4785');

    writeNameTagFormat(storage, 'PLAIN_A4');
    expect(readNameTagFormat(storage)).toBe('PLAIN_A4');
  });

  it('ignores an unknown stored format and works without storage', () => {
    const storage = memoryStorage();
    storage.setItem('eduhub.nameTags.format', 'LETTER');
    expect(readNameTagFormat(storage)).toBe('L4785');
    expect(readNameTagFormat(null)).toBe('L4785');
    expect(() => writeNameTagFormat(null, 'PLAIN_A4')).not.toThrow();
  });
});
