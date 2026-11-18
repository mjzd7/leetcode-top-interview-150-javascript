/**
 * Clean and repair a Mermaid diagram source.
 */
export function repairMermaidSource(raw) {
  if (typeof raw !== 'string') return raw;
  let text = raw.trim();

  // Strip wrapping fence if passed with fence
  if (text.startsWith('```') || text.startsWith('~~~')) {
    text = text.replace(/^[`~]{3,}(?:mermaid)?\s*/i, '').replace(/\s*[`~]{3,}$/, '').trim();
  }

  // 1. Strip dangerous / security-sensitive directives
  text = text
    .replace(/^\s*click\s+.*$/gim, '')
    .replace(/^\s*callback\s+.*$/gim, '')
    .replace(/^\s*linkStyle\s+.*href.*$/gim, '');

  const lines = text.split('\n');
  const repairedLines = lines.map((line) => {
    let result = '';
    let i = 0;
    const len = line.length;

    while (i < len) {
      // Check if we are at an identifier followed by [, {, or (
      const prevChar = i === 0 ? ' ' : line[i - 1];
      const isStartOfToken = /[\s;&|\->~=]/.test(prevChar);

      if (isStartOfToken && /[a-zA-Z0-9_$\-]/.test(line[i])) {
        // Collect identifier
        const idStart = i;
        while (i < len && /[a-zA-Z0-9_$\-]/.test(line[i])) {
          i++;
        }
        const id = line.slice(idStart, i);

        // Skip optional whitespace before opening bracket
        const spaceStart = i;
        while (i < len && (line[i] === ' ' || line[i] === '\t')) {
          i++;
        }
        const spaces = line.slice(spaceStart, i);

        const openChar = line[i];
        if (openChar === '[' || openChar === '{' || openChar === '(') {
          const closeChar = openChar === '[' ? ']' : openChar === '{' ? '}' : ')';
          let depth = 1;
          const labelStart = i + 1;
          let j = labelStart;
          let inQuote = false;

          while (j < len && depth > 0) {
            const ch = line[j];
            if (ch === '"' && line[j - 1] !== '\\') {
              inQuote = !inQuote;
            } else if (!inQuote) {
              if (ch === openChar) depth++;
              else if (ch === closeChar) depth--;
            }
            if (depth > 0) j++;
          }

          if (depth === 0) {
            // Found matched closing bracket at j
            const rawLabel = line.slice(labelStart, j);
            const trimmed = rawLabel.trim();
            i = j + 1; // Move cursor past closeChar

            let formattedLabel = rawLabel;
            if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
              // Already quoted
              formattedLabel = rawLabel;
            } else if (/[\(\):,><={}\[\]]/.test(rawLabel)) {
              // Special characters present - quote it
              const sanitized = rawLabel.replace(/"/g, '#quot;');
              formattedLabel = `"${sanitized}"`;
            }

            result += `${id}${spaces}${openChar}${formattedLabel}${closeChar}`;
            continue;
          } else {
            // Unmatched bracket, restore identifier and spaces
            result += id + spaces;
          }
        } else {
          result += id + spaces;
          continue;
        }
      }

      result += line[i];
      i++;
    }

    return result;
  });

  return repairedLines.filter((l) => l.trim() !== '').join('\n');
}

/**
 * Clean and repair a viz-array JSON block payload.
 */
export function repairVizArrayJson(raw) {
  if (typeof raw !== 'string') return raw;
  let text = raw.trim();

  // Strip wrapping fence if passed with fence
  if (text.startsWith('```') || text.startsWith('~~~')) {
    text = text.replace(/^[`~]{3,}(?:viz-array)?\s*/i, '').replace(/\s*[`~]{3,}$/, '').trim();
  }

  // 1. Normalize smart quotes
  text = text
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'");

  // 2. Strip single-line and multi-line comments
  text = text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');

  // 3. Strip trailing commas before closing braces/brackets
  text = text.replace(/,\s*([}\]])/g, '$1');

  // 4. Try parsing JSON
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    // Attempt single-quote replacement for keys and values
    try {
      const fixedQuotes = text.replace(/'([^'\\]*(?:\\.[^'\\]*)*)'/g, '"$1"');
      data = JSON.parse(fixedQuotes);
    } catch {
      // Return cleaned text as fallback
      return text;
    }
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return text;
  }

  // 5. Schema validation and normalization
  if (Array.isArray(data.cells)) {
    // Cap at 40 cells
    if (data.cells.length > 40) {
      data.cells = data.cells.slice(0, 40);
    }
    data.cells = data.cells.map((c) => {
      if (c && typeof c === 'object' && !Array.isArray(c)) {
        const out = { v: c.v !== undefined ? c.v : '' };
        if (c.state != null) {
          const stateStr = String(c.state).toLowerCase().trim();
          if (/^[a-z-]{1,12}$/.test(stateStr)) {
            out.state = stateStr;
          }
        }
        return out;
      }
      return c;
    });

    // Pointers clamping
    if (Array.isArray(data.pointers)) {
      data.pointers = data.pointers
        .filter((p) => p && typeof p === 'object')
        .map((p) => {
          let i = Number(p.i);
          if (!Number.isFinite(i)) i = 0;
          i = Math.max(0, Math.min(Math.floor(i), data.cells.length - 1));
          return {
            i,
            label: p.label !== undefined ? p.label : i,
          };
        });
    }
  }

  return JSON.stringify(data, null, 2);
}

/**
 * Create a stateful fence-scoped output guard for streaming SSE chunks.
 */
export function createOutputGuard({ maxBufferSize = 2048 } = {}) {
  let mode = 'PROSE'; // 'PROSE' | 'VIZ_ARRAY' | 'MERMAID'
  let fenceBuffer = '';
  let fenceTag = '';
  let rawAccumulator = '';

  function processText(text, isFinal = false) {
    rawAccumulator += text;
    let out = '';

    while (rawAccumulator.length > 0) {
      if (mode === 'PROSE') {
        // Look for fence opening
        const vizMatch = rawAccumulator.match(/(?:^|\n)([`~]{3,})viz-array[ \t]*(?:\n|$)/i);
        const mermaidMatch = rawAccumulator.match(/(?:^|\n)([`~]{3,})mermaid[ \t]*(?:\n|$)/i);

        let nextFence = null;
        if (vizMatch && mermaidMatch) {
          nextFence = (vizMatch.index ?? 0) <= (mermaidMatch.index ?? 0)
            ? { type: 'VIZ_ARRAY', match: vizMatch }
            : { type: 'MERMAID', match: mermaidMatch };
        } else if (vizMatch) {
          nextFence = { type: 'VIZ_ARRAY', match: vizMatch };
        } else if (mermaidMatch) {
          nextFence = { type: 'MERMAID', match: mermaidMatch };
        }

        if (nextFence) {
          const idx = nextFence.match.index ?? 0;
          // Emit prose before fence
          out += rawAccumulator.slice(0, idx);
          mode = nextFence.type;
          fenceTag = nextFence.match[1]; // ``` or ~~~
          const fullMatchLen = nextFence.match[0].length;
          rawAccumulator = rawAccumulator.slice(idx + fullMatchLen);
          fenceBuffer = '';
        } else {
          // If not final, only hold back trailing backticks/tildes that might be an incomplete fence opener
          if (!isFinal) {
            const possibleIncomplete = rawAccumulator.search(/[`~]{1,3}[a-zA-Z0-9_-]*$/);
            if (possibleIncomplete !== -1 && rawAccumulator.length - possibleIncomplete <= 16) {
              out += rawAccumulator.slice(0, possibleIncomplete);
              rawAccumulator = rawAccumulator.slice(possibleIncomplete);
            } else {
              out += rawAccumulator;
              rawAccumulator = '';
            }
          } else {
            out += rawAccumulator;
            rawAccumulator = '';
          }
          break;
        }
      } else if (mode === 'VIZ_ARRAY' || mode === 'MERMAID') {
        // Look for closing fence tag (e.g. ``` or ~~~)
        const closePattern = new RegExp(`(?:^|\\n)${fenceTag}[ \\t]*(?:\\n|$)`);
        const closeMatch = rawAccumulator.match(closePattern);

        if (closeMatch) {
          const idx = closeMatch.index ?? 0;
          fenceBuffer += rawAccumulator.slice(0, idx);
          const fullMatchLen = closeMatch[0].length;
          rawAccumulator = rawAccumulator.slice(idx + fullMatchLen);

          // Perform repair
          let repaired = '';
          if (mode === 'VIZ_ARRAY') {
            repaired = repairVizArrayJson(fenceBuffer);
            out += `\n${fenceTag}viz-array\n${repaired}\n${fenceTag}\n`;
          } else {
            repaired = repairMermaidSource(fenceBuffer);
            out += `\n${fenceTag}mermaid\n${repaired}\n${fenceTag}\n`;
          }

          mode = 'PROSE';
          fenceBuffer = '';
          fenceTag = '';
        } else {
          // Accumulate inside fence buffer
          if (fenceBuffer.length + rawAccumulator.length > maxBufferSize) {
            // Buffer overflow: flush as raw fallback
            const lang = mode === 'VIZ_ARRAY' ? 'viz-array' : 'mermaid';
            out += `\n${fenceTag}${lang}\n${fenceBuffer}${rawAccumulator}`;
            rawAccumulator = '';
            fenceBuffer = '';
            mode = 'PROSE';
          } else {
            fenceBuffer += rawAccumulator;
            rawAccumulator = '';
          }
          break;
        }
      }
    }

    if (isFinal && (mode === 'VIZ_ARRAY' || mode === 'MERMAID')) {
      const lang = mode === 'VIZ_ARRAY' ? 'viz-array' : 'mermaid';
      let repaired = mode === 'VIZ_ARRAY'
        ? repairVizArrayJson(fenceBuffer)
        : repairMermaidSource(fenceBuffer);
      out += `\n${fenceTag}${lang}\n${repaired}\n${fenceTag}\n`;
      mode = 'PROSE';
      fenceBuffer = '';
    }

    return out;
  }

  return {
    push(chunk) {
      if (!chunk) return '';
      return processText(chunk, false);
    },
    flush() {
      return processText('', true);
    },
    repairFullText(fullText) {
      const guard = createOutputGuard({ maxBufferSize });
      return guard.push(fullText) + guard.flush();
    },
  };
}
