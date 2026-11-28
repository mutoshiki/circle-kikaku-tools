import { formParser } from '../domain/index.js';

export function parseRegistrationSheet(raw, displayNames = {}) {
  const original = formParser.parseSpreadsheetImport(raw);
  if (!original.columns.name) return { ...original, duplicates: [] };
  const rows = formParser.parseTable(raw);
  const nameIndex = original.columns.name.index;
  const studentIndex = original.columns.studentId?.index;
  const counts = new Map();
  for (const row of rows.slice(1)) {
    const key = formParser.normalizeNameForCompare(row[nameIndex]);
    if (key) counts.set(key, (counts.get(key) || 0) + 1);
  }
  const duplicates = [];
  const names = new Set();
  let ambiguous = false;
  rows.slice(1).forEach((row, index) => {
    const rowNumber = index + 2;
    const name = String(row[nameIndex] || '').trim();
    const key = formParser.normalizeNameForCompare(name);
    if (!key) return;
    if (counts.get(key) > 1) {
      duplicates.push({ rowNumber, name, studentId: String(row[studentIndex] || '').trim() });
      row[nameIndex] = Object.hasOwn(displayNames, rowNumber) ? displayNames[rowNumber].trim() : name;
    }
    const resolved = formParser.normalizeNameForCompare(row[nameIndex]);
    if (!resolved || names.has(resolved)) ambiguous = true;
    names.add(resolved);
  });
  const csv = rows.map(row => row.map(value => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\n');
  const result = formParser.parseSpreadsheetImport(csv);
  return {
    ...result,
    ok: result.ok && !ambiguous,
    errors: ambiguous ? [...result.errors, '同じ名前の回答があります。別人は区別できる表示名に変更し、同じ人の重複行は回答表から削除してください。'] : result.errors,
    duplicates,
  };
}

export function parseManualNames(text) {
  const names = new Map();
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const name = line.trim();
    const key = formParser.normalizeNameForCompare(name);
    if (key && !names.has(key)) names.set(key, { key, name });
  }
  return [...names.values()];
}

export function buildManualPeople(names, attributesByKey = {}) {
  return names.map(({ key, name }) => {
    const attributes = attributesByKey[key] || {};
    return {
      name,
      grade: Math.max(0, Math.min(4, Number.parseInt(attributes.grade, 10) || 0)),
      driver: attributes.driver === true,
    };
  });
}

export function summarizePeople(people) {
  return {
    total: people.length,
    drivers: people.filter(person => person.driver === true).length,
    unknownGrades: people.filter(person => !(Number(person.grade) > 0)).length,
  };
}
