export function adviceBlocks(summary: string) {
  return summary.trim().split(/\r?\n+/).filter((line) => line.trim()).flatMap<{ text: string; marker: string | null }>((line) => {
    const text = line.trim();
    const item = /^(?:[-*•]|\d+[.)])\s+/.exec(text);
    if (item) return [{ text: text.slice(item[0].length), marker: /^\d/.test(item[0]) ? item[0].trim() : "•" }];
    if (text.length <= 260) return [{ text, marker: null }];
    const blocks: { text: string; marker: null }[] = [];
    let start = 0;
    for (const match of text.matchAll(/[.!?]\s+(?=[A-ZÆØÅ])/g)) {
      const end = match.index! + 1;
      if (end - start < 160 || /\b(?:bl\.a|f\.eks|ca|kl|nr)\.$/i.test(text.slice(start, end))) continue;
      blocks.push({ text: text.slice(start, end).trim(), marker: null });
      start = end;
    }
    const rest = text.slice(start).trim();
    if (rest) blocks.push({ text: rest, marker: null });
    return blocks;
  });
}
