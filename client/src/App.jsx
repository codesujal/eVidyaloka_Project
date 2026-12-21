import { useCallback, useEffect, useRef, useState } from "react";
import { api, clearSession, getStoredSession, saveSession } from "./api.js";
import { getLanguageMeta, LANGUAGES } from "./languages.js";
import { AuthForm } from "./components/AuthForm.jsx";
import { Sidebar } from "./components/Sidebar.jsx";
import { ConceptGraph } from "./components/ConceptGraph.jsx";
import { LessonCard } from "./components/LessonCard.jsx";

const STARTER_TOPICS = [
  "Photosynthesis",
  "Pythagorean Theorem",
  "Water Cycle",
  "Newton's Laws of Motion",
];

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export default function App() {
  const [session, setSession] = useState(() => getStoredSession());
  const [chats, setChats] = useState([]);
  const [activeChat, setActiveChat] = useState(null);
  const [level, setLevel] = useState("beginner");
const [language, setLanguage] = useState("en");
  const [prompt, setPrompt] = useState("");
  const [selectedImage, setSelectedImage] = useState(null);
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [mobileLeftOpen, setMobileLeftOpen] = useState(false);
  const [mobileRightOpen, setMobileRightOpen] = useState(false);
  const [loadingChat, setLoadingChat] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const bottomRef = useRef(null);
  const fileInputRef = useRef(null);
  const ragInputRef = useRef(null);
  const [useRag, setUseRag] = useState(false);
  const [ragDocs, setRagDocs] = useState([]);
  const [ragBusy, setRagBusy] = useState(false);
  const [ragAvailable, setRagAvailable] = useState(false);

  useEffect(() => {
    api.getRagStatus()
      .then((res) => {
        const up = Boolean(res?.available);
        setRagAvailable(up);
        if (!up) {
          setRagDocs([]);
          setUseRag(false);
        }
      })
      .catch(() => {
        setRagAvailable(false);
        setRagDocs([]);
        setUseRag(false);
      });
  }, [activeChat?._id]);

  async function handleRagUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (ragInputRef.current) ragInputRef.current.value = "";
    try {
      setRagBusy(true);
      const cid = activeChat?._id || "pending";
      await api.uploadRagDoc(file, cid);
      const d = await api.getRagDocs(cid);
      setRagDocs(d.docs || []);
      setUseRag(true);
    } catch (err) {
      setRagAvailable(false);
      setUseRag(false);
      alert(err.message || "Notes service is offline");
    } finally {
      setRagBusy(false);
    }
  }

  async function handleRagDelete(docId) {
    try {
      await api.deleteRagDoc(docId);
      setRagDocs((prev) => prev.filter((doc) => doc.doc_id !== docId));
    } catch (err) {
      alert(err.message || "Failed to delete document");
    }
  }
  const requestSeqRef = useRef(0);

  const closeMobileDrawers = useCallback(() => {
    setMobileLeftOpen(false);
    setMobileRightOpen(false);
  }, []);

  const handleLogout = useCallback(() => {
    closeMobileDrawers();
    clearSession();
    setSession(null);
    setChats([]);
    setActiveChat(null);
    setPrompt("");
    setSelectedImage(null);
    setError("");
  }, [closeMobileDrawers]);

  useEffect(() => {
    if (!session) return;
    let ignore = false;
    api
      .listChats(handleLogout)
      .then((list) => {
        if (!ignore) setChats(list);
      })
      .catch((err) => {
        if (!ignore) setError(err.message);
      });
    return () => {
      ignore = true;
    };
  }, [session, handleLogout]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeChat?.messages?.length, sending]);


  function handleAuth(token, user) {
    saveSession(token, user);
    setSession({ token, user });
    setError("");
  }

  function clearSelectedImage() {
    setSelectedImage(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setError("Please choose a JPG, PNG, or WEBP photo.");
      e.target.value = "";
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError("Photo must be 5 MB or smaller.");
      e.target.value = "";
      return;
    }
    setError("");
    setSelectedImage(file);
  }

  function handleNewChat() {
    requestSeqRef.current += 1;
    setActiveChat(null);
    setPrompt("");
    clearSelectedImage();
    setError("");
    setLoadingChat(false);
    closeMobileDrawers();
  }

  async function handleSelectChat(id) {
    const seq = ++requestSeqRef.current;
    setError("");
    clearSelectedImage();
    setLoadingChat(true);
    closeMobileDrawers();
    try {
      const fullChat = await api.getChat(id, handleLogout);
      if (seq === requestSeqRef.current) {
        setActiveChat(fullChat);
      }
    } catch (err) {
      if (seq === requestSeqRef.current) setError(err.message);
    } finally {
      if (seq === requestSeqRef.current) setLoadingChat(false);
    }
  }

  async function submitPrompt(rawText, overrideImage = undefined) {
    const text = rawText.trim();
    const imageFile = overrideImage === undefined ? selectedImage : overrideImage;
    if ((!text && !imageFile) || sending) return;

    closeMobileDrawers();
    setError("");
    setSending(true);
    setPrompt("");
    clearSelectedImage();

    try {
      if (!activeChat) {
        const created = await api.createChat(text,
          level,
          language,
          imageFile,
          handleLogout, useRag);
        const summary = {
          _id: created._id,
          title: created.title,
          level: created.level,
          language: created.language,
          createdAt: created.createdAt,
          updatedAt: created.updatedAt,
        };
        setActiveChat(created);
        setChats((prev) => [summary, ...prev]);
      } else {
        const updated = await api.sendMessage(activeChat._id,
          text,
          imageFile,
          handleLogout, useRag);
        setActiveChat(updated);
        setChats((prev) => {
          const rest = prev.filter((c) => c._id !== updated._id);
          return [
            {
              _id: updated._id,
              title: updated.title,
              level: updated.level,
              language: updated.language,
              createdAt: updated.createdAt,
              updatedAt: updated.updatedAt,
            },
            ...rest,
          ];
        });
      }
    } catch (err) {
      setError(err.message);
      setPrompt(text);
      if (imageFile) setSelectedImage(imageFile);
    } finally {
      setSending(false);
    }
  }

  async function handleDeleteChat(id) {
    setError("");
    try {
      await api.deleteChat(id, handleLogout);
      setChats((prev) => prev.filter((c) => c._id !== id));
      if (activeChat?._id === id) {
        setActiveChat(null);
      }
    } catch (err) {
      setError(err.message);
    }
  }

  function handleFormSubmit(e) {
    e.preventDefault();
    submitPrompt(prompt);
  }

  function handleKeyDown(e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submitPrompt(prompt);
    }
  }
if (!session) {
    return <AuthForm onAuth={handleAuth} />;
  }

  return (
    <div
      className={`app-shell ${leftCollapsed ? "left-collapsed" : ""} ${
        rightCollapsed ? "right-collapsed" : ""
      }`}
    >
      {(mobileLeftOpen || mobileRightOpen) && (
        <div
          className="mobile-backdrop"
          onClick={closeMobileDrawers}
          aria-hidden="true"
        />
      )}

      <Sidebar
        user={session.user}
        chats={chats}
        activeChatId={activeChat?._id}
        collapsed={leftCollapsed}
        mobileOpen={mobileLeftOpen}
        onToggleCollapse={() => setLeftCollapsed((v) => !v)}
        onCloseMobile={() => setMobileLeftOpen(false)}
        onSelectChat={handleSelectChat}
        onNewChat={handleNewChat}
        onDeleteChat={handleDeleteChat}
        onLogout={handleLogout}
      />

      <main className="main-pane">
        <header className="main-header">
          <div className="header-left">
            <button
              type="button"
              className="mobile-icon-btn mobile-only"
              onClick={() => {
                setMobileRightOpen(false);
                setMobileLeftOpen(true);
              }}
              aria-label="Open chats menu"
            >
              ☰
            </button>
            <h2 className="header-title">
              {activeChat ? activeChat.title : "New concept thread"}
            </h2>
          </div>

          <div className="header-controls">
            {activeChat ? (
              <>
                <span className="level-pill hide-xs">
                  {getLanguageMeta(activeChat.language).label}
                </span>
                <span className="level-pill hide-xs">{activeChat.level}</span>
              </>
            ) : (
              <>
                <select
                  className="level-select"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  aria-label="Language"
                >
                  {LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.label}
                    </option>
                  ))}
                </select>
                <select
                  className="level-select"
                  value={level}
                  onChange={(e) => setLevel(e.target.value)}
                  aria-label="Difficulty level"
                >
                  <option value="beginner">Beginner</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced</option>
                </select>
              </>
            )}

<button
              type="button"
              className="mobile-icon-btn mobile-only"
              onClick={() => {
                setMobileLeftOpen(false);
                setMobileRightOpen(true);
              }}
              aria-label="Open concept map"
              title="Concept Map"
            >
              ◎
            </button>
          </div>
        </header>

        <div className="thread-area">
          {error && <div className="error-banner">{error}</div>}

          {loadingChat ? (
            <p className="status-text">Loading chat...</p>
          ) : !activeChat ? (
            <div className="welcome-box">
              <h3>What do you want to learn?</h3>
              <p>
                Ask any concept—or upload a photo of a question—to get a clear
                explanation, concept map, and practice questions.
              </p>
              <div className="starter-grid">
                {STARTER_TOPICS.map((topic) => (
                  <button
                    key={topic}
                    type="button"
                    className="starter-chip"
                    disabled={sending}
                    onClick={() => submitPrompt(topic, null)}
                  >
                    {topic}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="messages">
              {activeChat.messages.map((msg, idx) =>
                msg.role === "user" ? (
                  <div key={idx} className="msg-user">
                    {msg.attachment && (
                      <div className="msg-attachment">
                        Photo: {msg.attachment.name}
                      </div>
                    )}
                    {msg.input}
                  </div>
                ) : (
                  <LessonCard
                    key={`${activeChat._id}-${idx}`}
                    output={msg.output}
                    provider={msg.provider}
                    disabled={sending}
                    onExploreConcept={(conceptName) =>
                      submitPrompt(`Explain "${conceptName}" in this context`, null)
                    }
                  />
                )
              )}
            </div>
          )}

          {sending && <p className="status-text">Generating lesson...</p>}
          <div ref={bottomRef} />
        </div>

                {ragAvailable && (
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "6px 12px", fontSize: 13 }}>
          <input
            ref={ragInputRef}
            type="file"
            accept=".pdf,.txt,.md"
            style={{ display: "none" }}
            onChange={handleRagUpload}
          />
          <button
            type="button"
            className="level-pill"
            disabled={ragBusy}
            onClick={() => ragInputRef.current?.click()}
            style={{ cursor: "pointer" }}
          >
            {ragBusy ? "Indexing..." : "+ Upload Notes"}
          </button>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 5, cursor: "pointer", userSelect: "none" }}>
            <input
              type="checkbox"
              checked={useRag}
              onChange={(e) => setUseRag(e.target.checked)}
            />
            Use Notes
          </label>
        </div>
        )}
        <form className="composer-wrap" onSubmit={handleFormSubmit}>
          {selectedImage && (
            <div className="attachment-bar">
              <span className="attachment-chip">
                {selectedImage.name} ({Math.max(1, Math.round(selectedImage.size / 1024))} KB)
              </span>
              <button
                type="button"
                className="attachment-remove"
                onClick={clearSelectedImage}
                aria-label="Remove attached photo"
              >
                ×
              </button>
            </div>
          )}
          <div className="composer">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              hidden
            />
            <button
              type="button"
              className="attach-btn"
              onClick={() => fileInputRef.current?.click()}
              disabled={sending}
              title="Upload photo (JPG, PNG, WEBP up to 5 MB)"
              aria-label="Upload photo"
            >
              Photo
            </button>
            <textarea
              rows={2}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                selectedImage
                  ? "Optional question about this photo..."
                  : activeChat
                  ? "Ask a follow-up question..."
                  : "Enter a topic or attach a photo..."
              }
              maxLength={1000}
              disabled={sending}
            />
            <button
              type="submit"
              className="btn-primary send-btn"
              disabled={sending || (!prompt.trim() && !selectedImage)}
            >
              {sending ? "..." : "Send"}
            </button>
          </div>
        </form>
      </main>

      <ConceptGraph
        topic={activeChat?.title}
        messages={activeChat?.messages || []}
        collapsed={rightCollapsed}
        mobileOpen={mobileRightOpen}
        onToggleCollapse={() => setRightCollapsed((v) => !v)}
        onCloseMobile={() => setMobileRightOpen(false)}
        disabled={sending}
        onExploreConcept={(conceptName) =>
          submitPrompt(`Explain "${conceptName}" in this context`, null)
        }
      />
    </div>
  );
}
