import { MatchRange } from '../types/clip';

interface HighlightedTextProps {
  text: string;
  ranges: MatchRange[];
}

export function HighlightedText({ text, ranges }: HighlightedTextProps) {
  if (!ranges.length) {
    return <>{text}</>;
  }

  const parts: Array<{ str: string; hit: boolean }> = [];
  let cursor = 0;

  for (const r of ranges) {
    if (r.start > cursor) {
      parts.push({ str: text.slice(cursor, r.start), hit: false });
    }
    parts.push({ str: text.slice(r.start, r.end), hit: true });
    cursor = r.end;
  }

  if (cursor < text.length) {
    parts.push({ str: text.slice(cursor), hit: false });
  }

  return (
    <>
      {parts.map((part, idx) =>
        part.hit ? (
          <mark
            key={idx}
            className="rounded-[2px] bg-blue-500/20 px-0.5 text-blue-900 dark:bg-blue-400/25 dark:text-blue-100"
          >
            {part.str}
          </mark>
        ) : (
          <span key={idx}>{part.str}</span>
        )
      )}
    </>
  );
}
