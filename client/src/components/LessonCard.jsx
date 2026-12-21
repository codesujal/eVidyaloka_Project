import { useState } from "react";

export function LessonCard({ output, provider, onExploreConcept, disabled }) {
  const [selected, setSelected] = useState({});
  const [openHints, setOpenHints] = useState({});

  function pickOption(qIdx, optIdx) {
    setSelected((prev) => ({ ...prev, [qIdx]: optIdx }));
  }

  function toggleHint(qIdx) {
    setOpenHints((prev) => ({ ...prev, [qIdx]: !prev[qIdx] }));
  }

  return (
    <div className="lesson-card">
      <div className="lesson-meta">
        <span className={`provider-badge ${provider}`}>{provider}</span>
      </div>

      {output.prerequisites?.length > 0 && (
        <div className="section prereq-box">
          <h4>Helpful prerequisites</h4>
          <div className="prereq-list">
            {output.prerequisites.map((item, idx) => (
              <button
                key={`${item}-${idx}`}
                type="button"
                className="prereq-chip"
                disabled={disabled}
                onClick={() => onExploreConcept(item)}
                title="Tap to brush up on this prerequisite"
              >
                {item}
              </button>
            ))}
          </div>
        </div>
      )}

      <p className="explanation">{output.explanation}</p>
      {output.sources?.length > 0 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
          {output.sources.map((src) => (
            <span key={src} className="level-pill">{src}</span>
          ))}
        </div>
      )}

      {output.realLifeExample && (
        <div className="example-box">
          <span className="example-label">Real-life example</span>
          <p>{output.realLifeExample}</p>
        </div>
      )}

      {output.practiceQuestions?.length > 0 && (
        <div className="section">
          <h4>Practice questions</h4>
          <div className="quiz-list">
            {output.practiceQuestions.map((q, qIdx) => {
              const picked = selected[qIdx];
              const answered = picked !== undefined;
              const isCorrect = picked === q.answerIndex;

              return (
                <div key={qIdx} className="quiz-item">
                  <p className="quiz-q">
                    {qIdx + 1}. {q.question}
                  </p>
                  <div className="quiz-options">
                    {q.options.map((opt, optIdx) => {
                      let status = "";
                      if (answered) {
                        if (optIdx === q.answerIndex) status = "correct";
                        else if (optIdx === picked) status = "wrong";
                      }
                      return (
                        <button
                          key={optIdx}
                          type="button"
                          className={`quiz-opt ${status}`}
                          onClick={() => pickOption(qIdx, optIdx)}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                  <div className="quiz-footer">
                    {answered && (
                      <span className={`quiz-feedback ${isCorrect ? "correct" : "wrong"}`}>
                        {isCorrect ? "Nice work!" : "Almost there — try again"}
                      </span>
                    )}
                    {q.hint && (
                      <button
                        type="button"
                        className="hint-toggle"
                        onClick={() => toggleHint(qIdx)}
                      >
                        {openHints[qIdx] ? "Hide hint" : "Show hint"}
                      </button>
                    )}
                  </div>
                  {openHints[qIdx] && q.hint && (
                    <p className="hint-text">{q.hint}</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
