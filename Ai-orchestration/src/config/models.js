import { ChatGroq } from "@langchain/groq";

const apiKey = () => process.env.GROQ_API_KEY;

/**
 * Groq's free plan gives each model its own allowance (8,000 tokens a minute, 100 requests a day
 * when this was measured), so switching model on a limit really does buy more room.
 * maxTokens is reserved from that allowance up front, which is why it is modest.
 */
const groq = (model, options = {}) => () =>
  new ChatGroq({ model, apiKey: apiKey(), temperature: 0.2, maxTokens: 5000, maxRetries: 0, ...options });

const catalogue = [
  { id: "gpt-oss-120b", label: "GPT-OSS 120B", hint: "Best all-round", create: groq("openai/gpt-oss-120b", { reasoningEffort: "low" }) },
  { id: "qwen", label: "Qwen 3.8 27B", hint: "Good at interface code", create: groq("qwen/qwen3.8-27b") },
  // Not offered in the picker: a smaller spare for when both main models are at their limit.
  { id: "gpt-oss-20b", hidden: true, create: groq("openai/gpt-oss-20b", { reasoningEffort: "low" }) },
];

export const availableModels = () => (apiKey() ? catalogue.filter((model) => !model.hidden) : []);

/** The chosen model first, then the others as fallbacks. */
export function modelsFor(id) {
  const chosen = catalogue.find((model) => model.id === id && !model.hidden) || catalogue[0];
  return [chosen, ...catalogue.filter((model) => model !== chosen)];
}

/** Small jobs use the spare model, so they do not eat into the allowance for building. */
export const createHelper = () => groq("openai/gpt-oss-20b", { reasoningEffort: "low", maxTokens: 900, temperature: 0.6 })();
