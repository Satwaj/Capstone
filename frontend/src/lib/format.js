const relative = new Intl.RelativeTimeFormat("en-GB", { numeric: "auto" });

export function timeAgo(value) {
  const seconds = (new Date(value) - Date.now()) / 1000;
  for (const [unit, size] of [["day", 86_400], ["hour", 3600], ["minute", 60]]) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
  }
  return "just now";
}

export const basename = (path) => path.split("/").pop();

/** A short project name from the first words of a prompt. */
export function titleFrom(prompt) {
  const words = prompt.trim().split("\n")[0].replace(/[*#_`]/g, "").replace(/^(please\s+)?(build|make|create|design)\s+(me\s+)?(an?\s+|the\s+)?/i, "").split(/\s+/).slice(0, 6).join(" ");
  const title = words.replace(/[.,:;!?]+$/, "").slice(0, 60);
  if (title.length < 3) return "New project";
  return title[0].toUpperCase() + title.slice(1);
}
