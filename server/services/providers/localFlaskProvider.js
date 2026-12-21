export class LocalFlaskProvider {
  constructor({ url, timeoutMs = 120000 } = {}) {
    this.name = "local-flask";
    this.url = url || "http://127.0.0.1:5001/generate";
    this.timeoutMs = Number(timeoutMs) || 120000;
  }

  async generate(prompt, level = "beginner", history = [], language = "en", _image = null, useRag = false, userId = "", chatId = "") {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const res = await fetch(this.url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          topic: prompt,
          prompt,
          level,
          language,
          history: (history || []).slice(-6),
          useRag: Boolean(useRag),
          userId: String(userId || ""),
          chatId: String(chatId || ""),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Flask HTTP ${res.status}`);
      }

      return {
        prerequisites: Array.isArray(data.prerequisites) ? data.prerequisites : [],
        explanation: data.explanation || "",
        realLifeExample: data.realLifeExample || "",
        concepts: Array.isArray(data.concepts) ? data.concepts : [],
        practiceQuestions: Array.isArray(data.practiceQuestions) ? data.practiceQuestions : [],
        sources: Array.isArray(data.sources) ? data.sources : [],
        provider: this.name,
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
