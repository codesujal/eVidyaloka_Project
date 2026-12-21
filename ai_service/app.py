import rag_store
import json
import os
import requests
from dotenv import load_dotenv
from flask import Flask, jsonify, request


load_dotenv()

app = Flask(__name__)

OLLAMA_CHAT_URL = os.getenv("OLLAMA_URL", "http://127.0.0.1:11434/api/chat").replace(
    "/api/generate", "/api/chat"
)
MODEL_NAME = os.getenv("OLLAMA_MODEL", "qwen3:4b")
PORT = int(os.getenv("PORT", "5001"))

LANGUAGE_NAMES = {
    "en": "English",
    "hi": "simple, everyday spoken Hindi (Devanagari script)",
    "bn": "Bengali (বাংলা script)",
    "ta": "Tamil (தமிழ் script)",
    "te": "Telugu (తెలుగు script)",
    "mr": "Marathi (मराठी, Devanagari script)",
}

LANGUAGE_RULES = {
    "hi": (
        "Use easy, natural, daily spoken Hindi (आसान बोलचाल की हिंदी) — NOT heavy, "
        "formal, or textbook Shudh Hindi. Avoid regular English words (no Hinglish sentences). "
        "You MAY use standard English numbers (0-9) and common English short forms/acronyms "
        "(e.g., API, CPU, RAM, DNA, PDF, HTML) when needed."
    )
}

LESSON_JSON_SCHEMA = {
    "type": "object",
    "properties": {
        "prerequisites": {"type": "array", "items": {"type": "string"}},
        "explanation": {"type": "string"},
        "realLifeExample": {"type": "string"},
        "concepts": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "name": {"type": "string"},
                    "whyItMatters": {"type": "string"},
                },
                "required": ["name", "whyItMatters"],
                "additionalProperties": False,
            },
        },
        "practiceQuestions": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "question": {"type": "string"},
                    "options": {
                        "type": "array",
                        "items": {"type": "string"},
                        "minItems": 3,
                        "maxItems": 3,
                    },
                    "answerIndex": {"type": "integer", "minimum": 0, "maximum": 2},
                    "hint": {"type": "string"},
                },
                "required": ["question", "options", "answerIndex", "hint"],
                "additionalProperties": False,
            },
        },
    },
    "required": [
        "explanation",
        "concepts",
    ],
    "additionalProperties": False,
}


def build_messages(topic: str, level: str, history: list, language: str, rag_context: str = "") -> list:
    lang_label = LANGUAGE_NAMES.get(language, "English")
    extra_rule = LANGUAGE_RULES.get(language, "")

    system_prompt = (
        "You are a warm, patient, encouraging tutor for Grade 5 to 8 students. Explain simply and clearly using everyday examples. "
        "Write the actual answer inside explanation. "
        "NEVER write meta-commentary such as 'The user is asking', 'I need to provide', 'I notice', or 'I will focus'. "
        f"Always write all text values in {lang_label}. {extra_rule} "
        "Keep JSON keys in English. Always use the previous conversation history to stay "
        "anchored to the exact subject being studied (for example, if the earlier topic is "
        "Always include explanation and 2 to 4 concepts. "
        "Never narrate your own instructions or mention prior study notes. "
        "For summaries, chapter lists, overviews, definitions, or follow-up questions, "
        "return [] for prerequisites and practiceQuestions, and empty string \"\" for realLifeExample. "
        "Only include 1 to 4 prerequisites, 1 realLifeExample, and 2 to 3 practiceQuestions "
        "(with exactly 3 options each) when teaching a brand new topic from scratch."
        "Never use LaTeX delimiters like $...$, $$...$$, \\(...\\), or \\[...\\]. "
        "Write math in plain text using Unicode symbols (e.g., a² + b² = c², ×, ÷, √, π)."
    )

    if rag_context:
        system_prompt += (
            "\n\nGround your explanation in these facts and include exact numbers, names, and values from them. "
            "Write the final answer directly for the student. "
            "NEVER say 'The question asks', 'I need to provide', or mention excerpts, context, or documents:\n"
            f"{rag_context}"
        )
    messages = [{"role": "system", "content": system_prompt}]

    for item in (history or [])[-6:]:
        role = item.get("role")
        if role == "user":
            text = item.get("input") or item.get("content") or item.get("topic")
            if text:
                messages.append({"role": "user", "content": str(text)})
        elif role == "assistant":
            out = item.get("output") or item.get("content")
            if isinstance(out, dict):
                # Keep assistant history compact so CPU inference stays fast
                compact = {
                    "explanation": out.get("explanation", ""),
                    "concepts": [c.get("name", "") for c in (out.get("concepts") or [])],
                }
                messages.append({"role": "assistant", "content": json.dumps(compact, ensure_ascii=False)})
            elif out:
                messages.append({"role": "assistant", "content": str(out)})

    messages.append(
        {
            "role": "user",
            "content": f'At the "{level}" level, reply in {lang_label} about: {topic}',
        }
    )
    return messages


@app.get("/health")
def health():
    return jsonify({"status": "ok", "model": MODEL_NAME})


@app.post("/generate")
def generate():
    data = request.get_json(silent=True) or {}
    topic = str(data.get("topic") or data.get("prompt") or "").strip()
    level = str(data.get("level", "beginner")).strip().lower()
    language = str(data.get("language", "en")).strip().lower()
    history = data.get("history") or []

    if not topic:
        return jsonify({"error": "Valid 'topic' (or 'prompt') and 'level' are required."}), 400

    user_id = str(data.get("userId") or "").strip()
    chat_id = str(data.get("chatId") or "").strip()
    use_rag = bool(data.get("useRag", False)) and bool(user_id)
    matches = rag_store.search(topic, user_id=user_id, chat_id=chat_id, top_k=3, min_score=0.15) if use_rag else []
    print(f"[RAG] useRag={use_rag} topic={topic!r} matches={len(matches)} scores={[m['score'] for m in matches]}", flush=True)
    rag_context = "\n\n".join(
        f"[{m['filename']} p.{m['page']}] {m['text']}" for m in matches
    )

    payload = {
        "model": MODEL_NAME,
        "messages": build_messages(topic, level, history, language, rag_context),
        "format": LESSON_JSON_SCHEMA,
        "stream": False,
        "think": False,
        "keep_alive": "30m",
        "options": {
            "temperature": 0.4,
            "num_predict": 2048,
        },
    }

    try:
        resp = requests.post(OLLAMA_CHAT_URL, json=payload, timeout=120)
        resp.raise_for_status()
        raw_content = resp.json().get("message", {}).get("content", "").strip()
        if not raw_content:
            return jsonify({"error": "Empty response from Ollama"}), 502

        lesson = json.loads(raw_content)

        lesson["provider"] = "local-flask"
        lesson["sources"] = list({f"{m['filename']} · p.{m['page']}" for m in matches})
        return jsonify(lesson)
    except requests.exceptions.ConnectionError:
        return jsonify({"error": "Ollama is not running on port 11434"}), 503
    except requests.exceptions.Timeout:
        return jsonify({"error": "Local model request timed out"}), 504
    except (ValueError, json.JSONDecodeError) as exc:
        return jsonify({"error": f"Invalid JSON from model: {exc}"}), 502
    except requests.RequestException as exc:
        return jsonify({"error": f"Local inference failed: {exc}"}), 502







@app.post("/rag/upload")
def rag_upload():
    user_id = str(request.form.get("user_id") or "").strip()
    chat_id = str(request.form.get("chat_id") or "pending").strip()
    if not user_id:
        return jsonify({"error": "user_id is required"}), 400
    if "file" not in request.files:
        return jsonify({"error": "No file uploaded"}), 400
    f = request.files["file"]
    if not f.filename:
        return jsonify({"error": "Empty filename"}), 400
    try:
        return jsonify(rag_store.add_document(f.stream, f.filename, user_id=user_id, chat_id=chat_id)), 201
    except Exception as exc:
        return jsonify({"error": str(exc)}), 400


@app.get("/rag/docs")
def rag_docs():
    user_id = str(request.args.get("user_id") or "").strip()
    chat_id = str(request.args.get("chat_id") or "").strip()
    if not user_id:
        return jsonify({"error": "user_id is required"}), 400
    return jsonify({"docs": rag_store.list_documents(user_id=user_id, chat_id=chat_id)})


@app.delete("/rag/docs/<doc_id>")
def rag_delete(doc_id):
    user_id = str(request.args.get("user_id") or "").strip()
    if not user_id:
        return jsonify({"error": "user_id is required"}), 400
    return jsonify({"deletedChunks": rag_store.delete_document(doc_id, user_id=user_id)})


@app.delete("/rag/chats/<chat_id>")
def rag_delete_chat(chat_id):
    user_id = str(request.args.get("user_id") or "").strip()
    if not user_id:
        return jsonify({"error": "user_id is required"}), 400
    return jsonify({"deletedChunks": rag_store.delete_chat_documents(chat_id, user_id=user_id)})


@app.post("/rag/chats/<chat_id>/attach")
def rag_attach_pending(chat_id):
    data = request.get_json(silent=True) or {}
    user_id = str(data.get("user_id") or "").strip()
    if not user_id:
        return jsonify({"error": "user_id is required"}), 400
    return jsonify({"attached": rag_store.attach_pending_to_chat(user_id=user_id, chat_id=chat_id)})


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=PORT, debug=True)
