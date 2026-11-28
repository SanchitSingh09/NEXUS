import hashlib
from dataclasses import dataclass
from typing import Any

from app.core.text import split_sentences
from app.embeddings.service import get_model_spec
from app.models.loader import load_all_models
from app.models.registry import registry
from app.retrieval.documents import SourceDocument


@dataclass
class TextChunk:
    text: str
    chunk_index: int
    char_start: int
    char_end: int
    token_count: int
    header: str = ""
    text_hash: str = ""

    def __post_init__(self) -> None:
        if not self.text_hash:
            self.text_hash = hashlib.sha256(self.text.encode("utf-8")).hexdigest()


def _get_embed_tokenizer():
    if not registry.loaded:
        load_all_models()
    return registry.embedding_model.tokenizer


def _count_tokens(text: str, tok: Any) -> int:
    return len(tok(text, add_special_tokens=True, truncation=False)["input_ids"])


def _truncate_to_max_tokens(text: str, tok: Any, max_tokens: int) -> str:
    ids = tok(text, add_special_tokens=False, truncation=True, max_length=max_tokens - 2)["input_ids"]
    return tok.decode(ids, skip_special_tokens=True).strip()


class BaseChunker:
    name: str = "base"
    version: str = "1.0"

    def chunk(self, doc: SourceDocument) -> list[TextChunk]:
        raise NotImplementedError


class FixedTokensChunker(BaseChunker):
    name = "fixed_tokens"
    version = "1.0"

    def __init__(self, window_tokens: int = 200, overlap_tokens: int = 40) -> None:
        self.window_tokens = window_tokens
        self.overlap_tokens = overlap_tokens

    def chunk(self, doc: SourceDocument) -> list[TextChunk]:
        text = doc.text.strip()
        if not text:
            return []
        tok = _get_embed_tokenizer()
        max_seq = get_model_spec().max_seq_length
        win = min(self.window_tokens, max_seq - 2)
        step = max(1, win - self.overlap_tokens)

        encoded = tok(text, add_special_tokens=False, return_offsets_mapping=True, truncation=False)
        offsets = encoded["offset_mapping"]
        if not offsets:
            return []

        chunks: list[TextChunk] = []
        idx = 0
        start_tok = 0
        while start_tok < len(offsets):
            end_tok = min(len(offsets), start_tok + win)
            char_start = offsets[start_tok][0]
            char_end = offsets[end_tok - 1][1]

            # Snap back to previous whitespace to avoid mid-word splits
            if end_tok < len(offsets) and char_end < len(text) and not text[char_end].isspace():
                ws = text.rfind(" ", char_start, char_end)
                if ws > char_start:
                    char_end = ws

            piece = text[char_start:char_end].strip()
            if piece:
                tc = _count_tokens(piece, tok)
                if tc > max_seq:
                    piece = _truncate_to_max_tokens(piece, tok, max_seq)
                    tc = _count_tokens(piece, tok)
                chunks.append(
                    TextChunk(
                        text=piece,
                        chunk_index=idx,
                        char_start=char_start,
                        char_end=char_end,
                        token_count=tc,
                    )
                )
                idx += 1
            if end_tok >= len(offsets):
                break
            start_tok += step
        return chunks


class SentenceWindowChunker(BaseChunker):
    name = "sentence_window"
    version = "1.0"

    def __init__(self, window_sentences: int = 3, overlap_sentences: int = 1) -> None:
        self.window_sentences = window_sentences
        self.overlap_sentences = overlap_sentences

    def chunk(self, doc: SourceDocument, header: str = "") -> list[TextChunk]:
        text = doc.text.strip()
        if not text:
            return []
        tok = _get_embed_tokenizer()
        max_seq = get_model_spec().max_seq_length
        sents = split_sentences(text)
        if not sents:
            sents = []

        if not sents:
            tc = _count_tokens(f"{header}{text}", tok)
            final = f"{header}{text}" if tc <= max_seq else _truncate_to_max_tokens(f"{header}{text}", tok, max_seq)
            return [TextChunk(text=final, chunk_index=0, char_start=0, char_end=len(text), token_count=_count_tokens(final, tok), header=header)]

        step = max(1, self.window_sentences - self.overlap_sentences)
        chunks: list[TextChunk] = []
        i = 0
        c_idx = 0
        while i < len(sents):
            group = sents[i : i + self.window_sentences]
            body = " ".join(s.text for s in group)
            full_text = f"{header}{body}".strip()
            tc = _count_tokens(full_text, tok)
            if tc > max_seq:
                full_text = _truncate_to_max_tokens(full_text, tok, max_seq)
                tc = _count_tokens(full_text, tok)
            if full_text:
                chunks.append(
                    TextChunk(
                        text=full_text,
                        chunk_index=c_idx,
                        char_start=group[0].start,
                        char_end=group[-1].end,
                        token_count=tc,
                        header=header,
                    )
                )
                c_idx += 1
            if i + self.window_sentences >= len(sents):
                break
            i += step
        return chunks


class StructureAwareChunker(BaseChunker):
    name = "structure_aware"
    version = "1.0"

    def __init__(self) -> None:
        self._sw = SentenceWindowChunker(window_sentences=3, overlap_sentences=1)

    def _make_header(self, doc: SourceDocument) -> str:
        st = doc.source_type
        yr = doc.metadata.get("year")
        title = doc.metadata.get("title")
        if st == "publication" and title:
            return f"Publication ({yr or 'n.d.'}): {title}. "
        if st == "project" and title:
            return f"Project ({yr or 'n.d.'}): {title}. "
        if st == "bio":
            ptype = doc.metadata.get("profile_type", "expert").capitalize()
            return f"{ptype} Profile: "
        return ""

    def chunk(self, doc: SourceDocument) -> list[TextChunk]:
        text = doc.text.strip()
        if not text:
            return []
        tok = _get_embed_tokenizer()
        max_seq = get_model_spec().max_seq_length
        header = self._make_header(doc)

        if doc.source_type in ("publication", "project", "problem"):
            tc = _count_tokens(text, tok)
            if tc <= max_seq:
                return [
                    TextChunk(
                        text=text,
                        chunk_index=0,
                        char_start=0,
                        char_end=len(text),
                        token_count=tc,
                        header=header,
                    )
                ]
            return self._sw.chunk(doc, header=header)

        # Bio: split by sentence_window with contextual header
        return self._sw.chunk(doc, header=header)


class WholeDocumentChunker(BaseChunker):
    name = "whole_document"
    version = "1.0"

    def chunk(self, doc: SourceDocument) -> list[TextChunk]:
        text = doc.text.strip()
        if not text:
            return []
        tok = _get_embed_tokenizer()
        max_seq = get_model_spec().max_seq_length
        tc = _count_tokens(text, tok)
        if tc > max_seq:
            text = _truncate_to_max_tokens(text, tok, max_seq)
            tc = _count_tokens(text, tok)
        return [
            TextChunk(
                text=text,
                chunk_index=0,
                char_start=0,
                char_end=len(doc.text),
                token_count=tc,
            )
        ]


def get_chunker(name: str, **kwargs: Any) -> BaseChunker:
    if name == "fixed_tokens":
        return FixedTokensChunker(**kwargs)
    if name == "sentence_window":
        return SentenceWindowChunker(**kwargs)
    if name == "structure_aware":
        return StructureAwareChunker()
    if name == "whole_document":
        return WholeDocumentChunker()
    raise ValueError(f"Unknown chunker: {name}")
