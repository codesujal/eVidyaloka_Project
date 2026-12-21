import { LocalFlaskProvider } from "./providers/localFlaskProvider.js";
import { GeminiProvider } from "./providers/geminiProvider.js";

class AIOrchestrator {
  constructor(providers) {
    this.providers = providers;
  }

  async execute(prompt, level, history = [], language = "en", image = null, useRag = false, userId = "", chatId = "") {
    let lastErr = null;
    for (const provider of this.providers) {
      if (image && provider.name === "local-flask") {
        continue;
      }
      const startedAt = Date.now();
      try {
        const result = await provider.generate(prompt, level, history, language, image, useRag, userId, chatId);
        console.log(
          `[AI] ${provider.name} (${language}${image ? ", image" : ""}) ok in ${Date.now() - startedAt}ms`
        );
        return result;
      } catch (err) {
        lastErr = err;
        console.warn(
          `[AI] ${provider.name} failed in ${Date.now() - startedAt}ms: ${err.message}`
        );
      }
    }
    throw lastErr || new Error("No AI provider succeeded");
  }
}

let instance = null;

function getOrchestrator() {
  if (!instance) {
    const providers = [];

    if (process.env.ENABLE_LOCAL_FLASK === "true") {
      providers.push(
        new LocalFlaskProvider({
          url: process.env.FLASK_AI_URL || "http://127.0.0.1:5001/generate",
          timeoutMs: Number(process.env.FLASK_TIMEOUT_MS) || 4000,
        })
      );
    }

    providers.push(
      new GeminiProvider({
        model: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
        thinkingLevel: process.env.GEMINI_THINKING_LEVEL || "LOW",
      })
    );

    instance = new AIOrchestrator(providers);
  }
  return instance;
}

export const aiOrchestrator = {
  execute(prompt, level, history = [], language = "en", image = null, useRag = false, userId = "", chatId = "") {
    return getOrchestrator().execute(prompt, level, history, language, image, useRag, userId, chatId);
  },
};
