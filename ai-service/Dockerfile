FROM python:3.11-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    MODEL_CACHE_DIR=/app/model_cache \
    HF_HOME=/app/model_cache

RUN useradd -m -u 10001 appuser && mkdir -p /app/model_cache && chown -R appuser:appuser /app

COPY pyproject.toml .
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir fastapi==0.111.0 uvicorn==0.30.1 pydantic==2.13.5 \
    pydantic-settings==2.2.1 httpx==0.28.1 structlog torch transformers \
    sentence-transformers sentencepiece langdetect pysbd beautifulsoup4

COPY app ./app
RUN chown -R appuser:appuser /app

USER appuser

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
