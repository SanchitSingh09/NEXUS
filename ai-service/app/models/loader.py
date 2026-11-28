import os
import time

import torch
from sentence_transformers import SentenceTransformer
from transformers import AutoModel, AutoTokenizer

from app.config import get_settings
from app.core.logging import get_logger
from app.models.registry import registry

logger = get_logger("models.loader")


def load_all_models() -> None:
    if registry.loaded:
        return

    settings = get_settings()
    os.makedirs(settings.MODEL_CACHE_DIR, exist_ok=True)
    os.environ.setdefault("HF_HOME", settings.MODEL_CACHE_DIR)
    torch.set_num_threads(settings.TORCH_NUM_THREADS)

    start = time.perf_counter()
    try:
        logger.info("loading_models_start", attention=settings.ATTENTION_MODEL_NAME, embedding=settings.EMBEDDING_MODEL_NAME)

        # 1. Tokenizers (3 families)
        wp_tok = AutoTokenizer.from_pretrained(settings.TOKENIZER_WORDPIECE, cache_dir=settings.MODEL_CACHE_DIR, use_fast=True)
        bpe_tok = AutoTokenizer.from_pretrained(settings.TOKENIZER_BPE, cache_dir=settings.MODEL_CACHE_DIR, use_fast=True)
        sp_tok = AutoTokenizer.from_pretrained(settings.TOKENIZER_SENTENCEPIECE, cache_dir=settings.MODEL_CACHE_DIR, use_fast=True)

        registry.tokenizers = {
            "wordpiece": (settings.TOKENIZER_WORDPIECE, wp_tok),
            "bpe": (settings.TOKENIZER_BPE, bpe_tok),
            "sentencepiece": (settings.TOKENIZER_SENTENCEPIECE, sp_tok),
        }

        # 2. Attention Explorer encoder (IMPORTANT: attn_implementation="eager" so attentions are returned)
        att_tok = AutoTokenizer.from_pretrained(settings.ATTENTION_MODEL_NAME, cache_dir=settings.MODEL_CACHE_DIR, use_fast=True)
        att_model = AutoModel.from_pretrained(
            settings.ATTENTION_MODEL_NAME,
            cache_dir=settings.MODEL_CACHE_DIR,
            attn_implementation="eager",
        )
        att_model.eval()
        registry.attention_tokenizer = att_tok
        registry.attention_model = att_model
        registry.attention_model_name = settings.ATTENTION_MODEL_NAME

        # 3. Embedding model
        emb_model = SentenceTransformer(
            settings.EMBEDDING_MODEL_NAME,
            cache_folder=settings.MODEL_CACHE_DIR,
            device="cpu",
        )
        registry.embedding_model = emb_model
        registry.embedding_model_name = settings.EMBEDDING_MODEL_NAME

        # 4. Warm-up inference
        with torch.inference_mode():
            warmup_inputs = att_tok("Clean water access in rural communities.", return_tensors="pt", truncation=True, max_length=32)
            _ = att_model(**warmup_inputs, output_attentions=True)
            _ = emb_model.encode(["Clean water access in rural communities."], normalize_embeddings=True)

        registry.load_time_seconds = round(time.perf_counter() - start, 3)
        registry.loaded = True
        registry.load_error = None
        logger.info("loading_models_complete", load_time_seconds=registry.load_time_seconds)
    except Exception as exc:
        registry.load_error = str(exc)
        logger.error("loading_models_failed", error=str(exc))
        raise
