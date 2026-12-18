// Shared Server-Sent Events reader.
// Yields parsed `data:` payloads as strings. Handles chunk boundaries
// that split an event across reads, which is the usual source of bugs.

export async function* readSSE(response) {
  if (!response.body) throw new Error("response has no body");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      // Events are separated by a blank line. \r\n\r\n also occurs.
      let sep;
      while ((sep = findSeparator(buffer)) !== -1) {
        const rawEvent = buffer.slice(0, sep.index);
        buffer = buffer.slice(sep.index + sep.length);

        const data = extractData(rawEvent);
        if (data !== null) yield data;
      }
    }

    // Flush any trailing event without a final blank line.
    const data = extractData(buffer);
    if (data !== null) yield data;
  } finally {
    reader.releaseLock();
  }
}

function findSeparator(buf) {
  const a = buf.indexOf("\n\n");
  const b = buf.indexOf("\r\n\r\n");
  if (a === -1 && b === -1) return -1;
  if (a === -1) return { index: b, length: 4 };
  if (b === -1) return { index: a, length: 2 };
  return a < b ? { index: a, length: 2 } : { index: b, length: 4 };
}

function extractData(rawEvent) {
  const lines = rawEvent.split(/\r?\n/);
  const dataLines = [];
  for (const line of lines) {
    if (line.startsWith("data:")) {
      dataLines.push(line.slice(5).replace(/^ /, ""));
    }
  }
  if (dataLines.length === 0) return null;
  const joined = dataLines.join("\n");
  if (joined.trim() === "[DONE]") return null;
  return joined;
}
