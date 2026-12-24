import { ChatGroq } from "@langchain/groq";
import { catalogue } from "./models.js";

/**
 * Groq's free plan gives each model its own allowance (8,000 tokens a minute, 100 requests a day
 * when this was measured), so switching model on a limit really does buy more room.
 * maxTokens is reserved from that allowance up front, which is why it is modest.
 */
const settings = {
  "gpt-oss-120b": { model: "openai/gpt-oss-120b", reasoningEffort: "low" },
  qwen: { model: "qwen/qwen3.8-27b" },
  "gpt-oss-20b": { model: "openai/gpt-oss-20b", reasoningEffort: "low" },
};

const createModel = (id, options) =>
  new ChatGroq({ apiKey: process.env.GROQ_API_KEY, temperature: 0.2, maxTokens: 5000, maxRetries: 0, ...settings[id], ...options });

/** The chosen model first, then the others as fallbacks. */
export function createModels(id) {
  const chosen = catalogue.find((model) => model.id === id && !model.hidden) || catalogue[0];
  return [chosen, ...catalogue.filter((model) => model !== chosen)].map((model) => createModel(model.id));
}

/** Small jobs use the spare model, so they do not eat into the allowance for building. */
export const createHelper = () => createModel("gpt-oss-20b", { maxTokens: 900, temperature: 0.6 });
