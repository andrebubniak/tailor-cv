/**
 * Progress tracker for a JSON object that arrives as text deltas: reports each
 * top-level key as soon as its value is complete.
 *
 * It only drives progress. The caller parses and validates the full text
 * afterwards, so a section that fails to `JSON.parse` here is silently skipped
 * instead of making `push` throw.
 */
export function createSectionTracker(
  onSection: (key: string, value: unknown) => void,
): { push(chunk: string): void } {
  const emitted = new Set<string>();

  // Only the unprocessed tail: the key or value that is still being read.
  let buffer = "";
  let position = 0;

  let depth = 0;
  let inString = false;
  let escaped = false;
  let done = false;

  let keyStart = -1;
  let rawKey: string | undefined;
  let valueStart = -1;

  function emit(keyJson: string, valueJson: string): void {
    let key: string;
    let value: unknown;
    try {
      key = JSON.parse(keyJson) as string;
      value = JSON.parse(valueJson);
    } catch {
      return;
    }
    if (emitted.has(key)) return;
    emitted.add(key);
    onSection(key, value);
  }

  function scan(char: string): void {
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
        if (keyStart !== -1) {
          rawKey = buffer.slice(keyStart, position + 1);
          keyStart = -1;
        }
      }
      return;
    }

    // Anything before the opening brace is ignored.
    if (depth === 0) {
      if (char === "{") depth = 1;
      return;
    }

    if (depth === 1) {
      if (char === "," || char === "}") {
        if (rawKey !== undefined && valueStart !== -1) {
          emit(rawKey, buffer.slice(valueStart, position));
        }
        rawKey = undefined;
        valueStart = -1;
        done = char === "}";
        return;
      }
      if (rawKey === undefined) {
        if (char === '"') {
          keyStart = position;
          inString = true;
          return;
        }
      } else if (valueStart === -1 && !": \n\r\t".includes(char)) {
        valueStart = position;
      }
    }

    if (char === '"') inString = true;
    else if (char === "{" || char === "[") depth += 1;
    else if (char === "}" || char === "]") depth -= 1;
  }

  return {
    push(chunk) {
      if (done) return;
      buffer += chunk;
      while (!done && position < buffer.length) {
        scan(buffer.charAt(position));
        position += 1;
      }

      const pending = keyStart !== -1 ? keyStart : valueStart;
      const consumed = done || pending === -1 ? buffer.length : pending;
      buffer = buffer.slice(consumed);
      position = buffer.length;
      if (keyStart !== -1) keyStart -= consumed;
      if (valueStart !== -1) valueStart -= consumed;
    },
  };
}
