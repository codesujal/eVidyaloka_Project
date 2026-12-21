import { GoogleGenAI } from "@google/genai";
import { validateLessonPayload } from "../validators/lessonValidator.js";

let client = null;

function getClient() {
  if (!client) {
    if (!process.env.GEMINI_API_KEY) {
      throw new Error("GEMINI_API_KEY is missing");
    }
    client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  }
  return client;
}

const LANGUAGE_NAMES = {
  en: "English",
  hi: "Use easy, natural, daily spoken Hindi (आसान बोलचाल की हिंदी) — NOT heavy, formal, or textbook Shudh Hindi (कठिन संस्कृतनिष्ठ या किताबी हिंदी का इस्तेमाल बिल्कुल न करें). Avoid regular English words (no Hinglish sentences). You MAY use standard English numbers (0-9) and common English short forms/acronyms (e.g., API, CPU, RAM, DNA, PDF, HTML) when needed.",
  bn: "Bengali (বাংলা script)",
  ta: "Tamil (தமிழ் script)",
  te: "Telugu (తెలుగు script)",
  mr: "Marathi (मराठी, Devanagari script)",
};

const LANGUAGE_RULES = {
  hi: "Use easy, natural, daily spoken Hindi (आसान बोलचाल की हिंदी) — NOT heavy, formal, or textbook Shudh Hindi (कठिन संस्कृतनिष्ठ या किताबी हिंदी का इस्तेमाल बिल्कुल न करें). Do NOT use any English words or Roman/Latin letters anywhere in your text values (no Hinglish, no English terms in brackets). Write everything naturally in simple Devanagari Hindi words that a student uses in everyday conversation.",
};

const LESSON_JSON_SCHEMA = {
  type: "object",
  properties: {
    prerequisites: {
      type: "array",
      description:
        "1 to 4 short prerequisite topics a student should know before learning this concept. If none are needed, include a gentle foundational idea.",
      items: { type: "string" },
    },
    explanation: {
      type: "string",
      description:
        "Warm, gentle, encouraging explanation tailored to the student's difficulty level, written in simple supportive language.",
    },
    realLifeExample: {
      type: "string",
      description:
        "One relatable, everyday real-life example or analogy that makes the concept click immediately.",
    },
    concepts: {
      type: "array",
      description:
        "2 to 4 closely related next-step concepts the student can click to branch out and explore.",
      items: {
        type: "object",
        properties: {
          name: { type: "string", description: "Short concept title." },
          whyItMatters: {
            type: "string",
            description: "One kind, clear sentence explaining why this concept matters.",
          },
        },
        required: ["name", "whyItMatters"],
        additionalProperties: false,
      },
    },
    practiceQuestions: {
      type: "array",
      description: "2 to 3 multiple-choice questions testing comprehension.",
      items: {
        type: "object",
        properties: {
          question: { type: "string" },
          options: {
            type: "array",
            description: "Exactly 3 distinct answer choices.",
            items: { type: "string" },
          },
          answerIndex: {
            type: "integer",
            description: "Zero-based index of the correct option (0, 1, or 2).",
          },
          hint: {
            type: "string",
            description: "Gentle, supportive nudge without revealing the answer.",
          },
        },
        required: ["question", "options", "answerIndex", "hint"],
        additionalProperties: false,
      },
    },
  },
  required: [
    "prerequisites",
    "explanation",
    "realLifeExample",
    "concepts",
    "practiceQuestions",
  ],
  additionalProperties: false,
};

function buildContents(prompt, level, history = [], language = "en", image = null) {
  const langLabel = LANGUAGE_NAMES[language] || "English";
  const contents = history
    .slice(-10)
    .map((m) => {
      if (m.role === "user" && m.input) {
        return { role: "user", parts: [{ text: m.input }] };
      }
      if (m.role === "assistant" && m.output) {
        return { role: "model", parts: [{ text: JSON.stringify(m.output) }] };
      }
      return null;
    })
    .filter(Boolean);

  const userParts = [
    {
      text: `At the "${level}" level, reply in ${langLabel} to: ${prompt}`,
    },
  ];

  if (image?.buffer && image?.mimeType) {
    userParts.push({
      inlineData: {
        mimeType: image.mimeType,
        data: image.buffer.toString("base64"),
      },
    });
  }

  contents.push({ role: "user", parts: userParts });
  return contents;
}

export class GeminiProvider {
  constructor({ model = "gemini-3.5-flash-lite", thinkingLevel = "LOW" } = {}) {
    this.name = "gemini-fallback";
    this.model = model;
    this.thinkingLevel = thinkingLevel;
  }

  async generate(prompt, level, history = [], language = "en", image = null) {
    const ai = getClient();
    const langLabel = LANGUAGE_NAMES[language] || "English";
    const extraLangRule = LANGUAGE_RULES[language] || "";
    const englishFallbackNote =
      language === "hi"
        ? "Avoid regular English words, but English numbers (0-9) and common acronyms/short forms are allowed."
        : "Keep standard code snippets or technical identifiers in English if needed for clarity.";

    const response = await ai.models.generateContent({
      model: this.model,
      contents: buildContents(prompt, level, history, language, image),
      config: {
        systemInstruction: `You are a warm, soft-spoken, patient, and encouraging tutor. Use gentle, supportive, reassuring language so the student feels safe learning at their own pace (e.g., acknowledge that new topics can feel tricky and cheer them on naturally without sounding over-the-top). Always write all text values (prerequisites, explanation, realLifeExample, concepts, practiceQuestions, options, hint) in ${langLabel}. ${extraLangRule} ${englishFallbackNote} Keep JSON keys in English. Always include the prerequisites needed before learning the concept, and always include a vivid, relatable real-life example or analogy. If an image is attached, read it carefully and gently guide the student through what is shown. Handle both new topics and follow-up questions in context.`,
        responseMimeType: "application/json",
        responseJsonSchema: LESSON_JSON_SCHEMA,
        thinkingConfig: { thinkingLevel: this.thinkingLevel },
      },
    });

    const finishReason = response.candidates?.[0]?.finishReason;
    if (finishReason === "MAX_TOKENS") {
      throw new Error("Gemini response truncated (MAX_TOKENS)");
    }

    const raw = response.text?.trim();
    if (!raw) {
      throw new Error("Gemini returned an empty response");
    }

    const parsed = JSON.parse(raw);
    return validateLessonPayload(parsed, this.name);
  }
}
