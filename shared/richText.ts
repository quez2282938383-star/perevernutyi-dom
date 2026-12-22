export interface TextSegment {
  text: string;
  bold: boolean;
  italic: boolean;
  match: boolean;
}

/** Разбор `**жирного**` и `*курсива*`. */
export function parseRich(source: string): TextSegment[] {
  return source
    .split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g)
    .filter((part) => part !== '')
    .map((part) => {
      if (part.startsWith('**')) return { text: part.slice(2, -2), bold: true, italic: false, match: false };
      if (part.startsWith('*')) return { text: part.slice(1, -1), bold: false, italic: true, match: false };
      return { text: part, bold: false, italic: false, match: false };
    });
}

export function plainText(source: string): string {
  return parseRich(source)
    .map((s) => s.text)
    .join('');
}

/** Нормализация для поиска: регистр и «ё» не важны. Длина строки сохраняется. */
export function normalizeSearch(value: string): string {
  return value.toLowerCase().replace(/ё/g, 'е').replace(/\u00A0/g, ' ');
}

/** Помечает совпадения с запросом, сохраняя жирный и курсив. */
export function highlightRich(source: string, query: string): TextSegment[] {
  const segments = parseRich(source);
  const needle = normalizeSearch(query.trim());
  if (needle === '') return segments;

  const hay = normalizeSearch(segments.map((s) => s.text).join(''));
  const marks: boolean[] = new Array<boolean>(hay.length).fill(false);
  for (let at = hay.indexOf(needle); at !== -1; at = hay.indexOf(needle, at + needle.length)) {
    marks.fill(true, at, at + needle.length);
  }

  const out: TextSegment[] = [];
  let offset = 0;
  for (const segment of segments) {
    let start = 0;
    for (let i = 1; i <= segment.text.length; i++) {
      const changed = i === segment.text.length || marks[offset + i] !== marks[offset + start];
      if (changed) {
        out.push({ ...segment, text: segment.text.slice(start, i), match: marks[offset + start] ?? false });
        start = i;
      }
    }
    offset += segment.text.length;
  }
  return out;
}

export function matchesSearch(query: string, ...fields: string[]): boolean {
  const needle = normalizeSearch(query.trim());
  return needle === '' || fields.some((field) => normalizeSearch(plainText(field)).includes(needle));
}
