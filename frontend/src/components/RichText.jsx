/** Renders the small part of Markdown the AI uses. Output is React nodes, never raw HTML. */
export default function RichText({ children }) {
  return children.split(/(```[\s\S]*?(?:```|$))/g).map((block, index) => {
    if (block.startsWith("```")) {
      const code = block.replace(/^```\w*\n?/, "").replace(/```$/, "");
      return <pre key={index} className="my-2 overflow-x-auto rounded-md bg-base p-3 font-mono text-xs">{code}</pre>;
    }
    return (
      <span key={index} className="break-words whitespace-pre-wrap">
        {block.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/g).map((part, i) => {
          if (/^`.+`$/.test(part)) return <code key={i} className="rounded bg-base px-1 font-mono text-[0.9em]">{part.slice(1, -1)}</code>;
          if (/^\*\*.+\*\*$/.test(part)) return <strong key={i} className="font-semibold text-ink">{part.slice(2, -2)}</strong>;
          return part;
        })}
      </span>
    );
  });
}
