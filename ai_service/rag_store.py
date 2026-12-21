import json
import os
import re
import uuid
import numpy as np
import requests
from pypdf import PdfReader

INDEX_DIR = os.path.join(os.path.dirname(__file__), "rag_indexes")
OLLAMA_EMBED_URL = os.getenv("OLLAMA_EMBED_URL", "http://127.0.0.1:11434/api/embed")
EMBED_MODEL = os.getenv("EMBED_MODEL", "nomic-embed-text")


def _safe_id(value: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_-]", "", str(value or ""))
    if not cleaned:
        raise ValueError("Invalid user_id.")
    return cleaned


def _index_path(user_id: str) -> str:
    os.makedirs(INDEX_DIR, exist_ok=True)
    return os.path.join(INDEX_DIR, f"{_safe_id(user_id)}.json")


import threading
import tempfile

_INDEX_LOCK = threading.Lock()


def _load_index(user_id: str) -> list:
    path = _index_path(user_id)
    with _INDEX_LOCK:
        if not os.path.exists(path):
            return []
        try:
            with open(path, "r", encoding="utf-8") as f:
                return json.load(f)
        except json.JSONDecodeError:
            return []


def _save_index(user_id: str, records: list) -> None:
    path = _index_path(user_id)
    with _INDEX_LOCK:
        if not records:
            if os.path.exists(path):
                os.remove(path)
            return
        fd, tmp_path = tempfile.mkstemp(dir=os.path.dirname(path), suffix=".tmp")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                json.dump(records, f)
            os.replace(tmp_path, path)
        except Exception:
            if os.path.exists(tmp_path):
                os.remove(tmp_path)
            raise


def _embed(texts: list[str]) -> list[list[float]]:
    resp = requests.post(
        OLLAMA_EMBED_URL,
        json={"model": EMBED_MODEL, "input": texts},
        timeout=60,
    )
    resp.raise_for_status()
    return resp.json()["embeddings"]


def _chunk_text(text: str, size: int = 700, overlap: int = 120) -> list[str]:
    clean = " ".join(text.split())
    if not clean:
        return []
    chunks, start = [], 0
    while start < len(clean):
        end = start + size
        chunks.append(clean[start:end])
        if end >= len(clean):
            break
        start = end - overlap
    return chunks


def add_document(file_stream, filename: str, user_id: str, chat_id: str = "pending") -> dict:
    ext = os.path.splitext(filename)[1].lower()
    pages = []
    if ext == ".pdf":
        reader = PdfReader(file_stream)
        for i, page in enumerate(reader.pages, start=1):
            text = page.extract_text() or ""
            if text.strip():
                pages.append((i, text))
    else:
        raw = file_stream.read().decode("utf-8", errors="ignore")
        if raw.strip():
            pages.append((1, raw))

    doc_id = str(uuid.uuid4())[:8]
    new_chunks = [
        {"page": page_num, "text": chunk}
        for page_num, text in pages
        for chunk in _chunk_text(text)
    ]
    if not new_chunks:
        raise ValueError("No readable text found in document.")

    embeddings = _embed([c["text"] for c in new_chunks])
    records = _load_index(user_id)
    for c, emb in zip(new_chunks, embeddings):
        records.append({
            "doc_id": doc_id,
            "user_id": str(user_id),
            "chat_id": str(chat_id or "pending"),
            "filename": filename,
            "page": c["page"],
            "text": c["text"],
            "embedding": emb,
        })
    _save_index(user_id, records)
    return {"doc_id": doc_id, "chat_id": str(chat_id or "pending"), "filename": filename, "chunks": len(new_chunks)}


def list_documents(user_id: str, chat_id: str = "") -> list[dict]:
    docs = {}
    for r in _load_index(user_id):
        if chat_id and r.get("chat_id") != str(chat_id):
            continue
        did = r["doc_id"]
        if did not in docs:
            docs[did] = {"doc_id": did, "chat_id": r.get("chat_id", ""), "filename": r["filename"], "chunks": 0}
        docs[did]["chunks"] += 1
    return list(docs.values())


def delete_document(doc_id: str, user_id: str) -> int:
    records = _load_index(user_id)
    kept = [r for r in records if r["doc_id"] != doc_id]
    _save_index(user_id, kept)
    return len(records) - len(kept)


def delete_chat_documents(chat_id: str, user_id: str) -> int:
    records = _load_index(user_id)
    kept = [r for r in records if r.get("chat_id") != str(chat_id)]
    _save_index(user_id, kept)
    return len(records) - len(kept)


def attach_pending_to_chat(user_id: str, chat_id: str) -> int:
    records = _load_index(user_id)
    count = 0
    for r in records:
        if r.get("chat_id") == "pending":
            r["chat_id"] = str(chat_id)
            count += 1
    if count:
        _save_index(user_id, records)
    return count


def search(query: str, user_id: str, chat_id: str = "", top_k: int = 3, min_score: float = 0.20) -> list[dict]:
    records = _load_index(user_id)
    if chat_id:
        records = [r for r in records if r.get("chat_id") == str(chat_id)]
    if not records:
        return []
    q_vec = np.array(_embed([query])[0], dtype=np.float32)
    q_norm = np.linalg.norm(q_vec) + 1e-10
    scored = []
    for r in records:
        v = np.array(r["embedding"], dtype=np.float32)
        score = float(np.dot(q_vec, v) / (q_norm * (np.linalg.norm(v) + 1e-10)))
        if score >= min_score:
            scored.append((score, r))
    scored.sort(key=lambda x: x[0], reverse=True)
    return [
        {
            "filename": r["filename"],
            "page": r["page"],
            "text": r["text"],
            "score": round(score, 3),
        }
        for score, r in scored[:top_k]
    ]
