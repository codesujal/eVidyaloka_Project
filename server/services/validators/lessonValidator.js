export function validateLessonPayload(payload, providerName) {
  if (!payload || typeof payload !== "object") {
    throw new Error(`${providerName} returned a non-object payload`);
  }

  const explanation = String(payload.explanation || "").trim();
  if (!explanation) {
    throw new Error(`${providerName} payload missing explanation`);
  }

  const prerequisites = Array.isArray(payload.prerequisites)
    ? payload.prerequisites
        .map((p) => String(p || "").trim())
        .filter(Boolean)
        .slice(0, 5)
    : [];

  const realLifeExample = String(payload.realLifeExample || "").trim();

  const concepts = Array.isArray(payload.concepts)
    ? payload.concepts
        .map((c) => ({
          name: String(c?.name || "").trim(),
          whyItMatters: String(c?.whyItMatters || "").trim(),
        }))
        .filter((c) => c.name)
        .slice(0, 5)
    : [];

  const practiceQuestions = Array.isArray(payload.practiceQuestions)
    ? payload.practiceQuestions
        .map((q) => {
          const question = String(q?.question || "").trim();
          const options = Array.isArray(q?.options)
            ? q.options.map((o) => String(o || "").trim()).filter(Boolean)
            : [];
          const answerIndex = Number(q?.answerIndex);
          const hint = String(q?.hint || "").trim();
          if (
            !question ||
            options.length < 2 ||
            !Number.isInteger(answerIndex) ||
            answerIndex < 0 ||
            answerIndex >= options.length
          ) {
            return null;
          }
          return { question, options, answerIndex, hint };
        })
        .filter(Boolean)
        .slice(0, 4)
    : [];

  return {
    explanation,
    prerequisites,
    realLifeExample,
    concepts,
    practiceQuestions,
    provider: providerName,
  };
}
