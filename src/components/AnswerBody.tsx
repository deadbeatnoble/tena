type Block =
  | { type: "p"; text: string }
  | { type: "h"; text: string }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[] };

export function parseAnswerBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  let bullets: string[] = [];
  let numbers: string[] = [];

  const flushLists = () => {
    if (bullets.length > 0) {
      blocks.push({ type: "ul", items: bullets });
      bullets = [];
    }
    if (numbers.length > 0) {
      blocks.push({ type: "ol", items: numbers });
      numbers = [];
    }
  };

  for (const line of text.split("\n")) {
    const heading = line.match(/^\s{0,3}#{1,3}\s+(.*)$/);
    if (heading) {
      flushLists();
      blocks.push({ type: "h", text: heading[1] });
      continue;
    }
    const bullet = line.match(/^\s*[-*]\s+(.*)$/);
    if (bullet) {
      if (numbers.length > 0) flushLists();
      bullets.push(bullet[1]);
      continue;
    }
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (numbered) {
      if (bullets.length > 0) flushLists();
      numbers.push(numbered[1]);
      continue;
    }
    flushLists();
    if (line.trim()) blocks.push({ type: "p", text: line });
  }
  flushLists();
  return blocks;
}

export function AnswerBody({ text }: { text: string }) {
  const blocks = parseAnswerBlocks(text);
  if (blocks.length === 0) return null;

  return (
    <div className="answer-body">
      {blocks.map((block, index) => {
        if (block.type === "ul") {
          return (
            <ul key={`ul-${index}`}>
              {block.items.map((item, itemIndex) => (
                <li key={`${index}-${itemIndex}`}>{item}</li>
              ))}
            </ul>
          );
        }
        if (block.type === "ol") {
          return (
            <ol key={`ol-${index}`}>
              {block.items.map((item, itemIndex) => (
                <li key={`${index}-${itemIndex}`}>{item}</li>
              ))}
            </ol>
          );
        }
        if (block.type === "h") {
          return <h3 key={`h-${index}`}>{block.text}</h3>;
        }
        return <p key={`p-${index}`}>{block.text}</p>;
      })}
    </div>
  );
}
