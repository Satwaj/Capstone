/**
 * The models people can choose. The code that talks to them is in providers.js, which is only
 * loaded when the AI is used.
 */
export const catalogue = [
  { id: "gpt-oss-120b", label: "GPT-OSS 120B", hint: "Best all-round" },
  { id: "qwen", label: "Qwen 3.8 27B", hint: "Good at interface code" },
  // Not offered in the picker: a smaller spare for when both main models are at their limit.
  { id: "gpt-oss-20b", hidden: true },
];

export const availableModels = () => (process.env.GROQ_API_KEY ? catalogue.filter((model) => !model.hidden) : []);
