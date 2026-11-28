# NEXUS Match — Models Overview

*Generated programmatically from Hugging Face model configs and weights via `docs/gen_models_table.py`.*

| Component | Model ID | Purpose | Parameters | Max Seq Len | Vocab Size | Licence | Source |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Attention Explorer (Encoder) | `distilbert-base-uncased` | Extracts layer/head self-attention weights for 'How NEXUS Reads Your Problem'. | 66.4M (66,362,880) | 512 | 30,522 | Apache-2.0 | https://huggingface.co/distilbert-base-uncased |
| Semantic Embedding Model | `BAAI/bge-small-en-v1.5` | Generates 384-d L2-normalised sentence embeddings for semantic search. | 33.4M (33,360,000) | 512 | 30,522 | MIT | https://huggingface.co/BAAI/bge-small-en-v1.5 |
| WordPiece Tokenizer | `bert-base-uncased` | Demonstrates WordPiece (## continuation) sub-word tokenization. | Tokenizer only | 512 | 30,522 | Apache-2.0 | https://huggingface.co/bert-base-uncased |
| Byte-level BPE Tokenizer | `gpt2` | Demonstrates GPT-2 style Byte-level BPE tokenization. | Tokenizer only | 1024 | 50,257 | MIT | https://huggingface.co/gpt2 |
| SentencePiece Tokenizer | `xlm-roberta-base` | Demonstrates multilingual SentencePiece/Unigram tokenization. | Tokenizer only | 514 | 250,002 | MIT | https://huggingface.co/xlm-roberta-base |

## How Popular LLMs Differ (2026 Overview)

| Architecture Family | Pre-Training Objective | Examples | Where Used in NEXUS |
| :--- | :--- | :--- | :--- |
| **Encoder-only** | Masked Language Modelling (MLM) — bidirectional context | BERT (`bert-base-uncased`), DistilBERT (`distilbert-base-uncased`), BGE (`BAAI/bge-small-en-v1.5`) | **Attention Explorer** (`distilbert-base-uncased`) & **Embeddings** (`BAAI/bge-small-en-v1.5`) |
| **Decoder-only** | Causal Next-Token Prediction (autoregressive) | GPT-2 (`gpt2`), Llama 3 | **Tokenizer Comparison** (`gpt2` BPE) — no generative LLM APIs called in Phase 1 |
| **Encoder-Decoder** | Span Corruption / Seq2Seq Denoising | T5 (`t5-small`), BART | Not used in Phase 1 (referenced in educational Learn drawer) |
