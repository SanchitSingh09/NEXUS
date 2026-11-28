"""Programmatically generate docs/models.md from HuggingFace model configs and weights."""
import os
from pathlib import Path
from transformers import AutoConfig, AutoModel, AutoTokenizer

CACHE_DIR = os.environ.get("MODEL_CACHE_DIR", "./ai-service/.model_cache")

MODELS = [
    {
        "role": "Attention Explorer (Encoder)",
        "id": os.environ.get("ATTENTION_MODEL_NAME", "distilbert-base-uncased"),
        "has_weights": True,
        "licence": "Apache-2.0",
        "purpose": "Extracts layer/head self-attention weights for 'How NEXUS Reads Your Problem'.",
    },
    {
        "role": "Semantic Embedding Model",
        "id": os.environ.get("EMBEDDING_MODEL_NAME", "BAAI/bge-small-en-v1.5"),
        "has_weights": True,
        "licence": "MIT",
        "purpose": "Generates 384-d L2-normalised sentence embeddings for semantic search.",
    },
    {
        "role": "WordPiece Tokenizer",
        "id": os.environ.get("TOKENIZER_WORDPIECE", "bert-base-uncased"),
        "has_weights": False,
        "licence": "Apache-2.0",
        "purpose": "Demonstrates WordPiece (## continuation) sub-word tokenization.",
    },
    {
        "role": "Byte-level BPE Tokenizer",
        "id": os.environ.get("TOKENIZER_BPE", "gpt2"),
        "has_weights": False,
        "licence": "MIT",
        "purpose": "Demonstrates GPT-2 style Byte-level BPE tokenization.",
    },
    {
        "role": "SentencePiece Tokenizer",
        "id": os.environ.get("TOKENIZER_SENTENCEPIECE", "xlm-roberta-base"),
        "has_weights": False,
        "licence": "MIT",
        "purpose": "Demonstrates multilingual SentencePiece/Unigram tokenization.",
    },
]


def main() -> None:
    rows = []
    for entry in MODELS:
        mid = entry["id"]
        tok = AutoTokenizer.from_pretrained(mid, cache_dir=CACHE_DIR)
        cfg = AutoConfig.from_pretrained(mid, cache_dir=CACHE_DIR)
        max_len = getattr(cfg, "max_position_embeddings", getattr(tok, "model_max_length", "N/A"))
        vocab_size = getattr(tok, "vocab_size", getattr(cfg, "vocab_size", "N/A"))

        if entry["has_weights"]:
            mdl = AutoModel.from_pretrained(mid, cache_dir=CACHE_DIR)
            params = sum(p.numel() for p in mdl.parameters())
            param_str = f"{params / 1e6:.1f}M ({params:,})"
        else:
            param_str = "Tokenizer only"

        url = f"https://huggingface.co/{mid}"
        rows.append(
            f"| {entry['role']} | `{mid}` | {entry['purpose']} | {param_str} | {max_len} | {vocab_size:,} | {entry['licence']} | {url} |"
        )

    doc = "\n".join(
        [
            "# NEXUS Match — Models Overview",
            "",
            "*Generated programmatically from Hugging Face model configs and weights via `docs/gen_models_table.py`.*",
            "",
            "| Component | Model ID | Purpose | Parameters | Max Seq Len | Vocab Size | Licence | Source |",
            "| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |",
            *rows,
            "",
            "## How Popular LLMs Differ (2026 Overview)",
            "",
            "| Architecture Family | Pre-Training Objective | Examples | Where Used in NEXUS |",
            "| :--- | :--- | :--- | :--- |",
            "| **Encoder-only** | Masked Language Modelling (MLM) — bidirectional context | BERT (`bert-base-uncased`), DistilBERT (`distilbert-base-uncased`), BGE (`BAAI/bge-small-en-v1.5`) | **Attention Explorer** (`distilbert-base-uncased`) & **Embeddings** (`BAAI/bge-small-en-v1.5`) |",
            "| **Decoder-only** | Causal Next-Token Prediction (autoregressive) | GPT-2 (`gpt2`), Llama 3 | **Tokenizer Comparison** (`gpt2` BPE) — no generative LLM APIs called in Phase 1 |",
            "| **Encoder-Decoder** | Span Corruption / Seq2Seq Denoising | T5 (`t5-small`), BART | Not used in Phase 1 (referenced in educational Learn drawer) |",
            "",
        ]
    )

    out_path = Path(__file__).resolve().parent / "models.md"
    out_path.write_text(doc, encoding="utf-8")
    print(f"Wrote {out_path}")


if __name__ == "__main__":
    main()
