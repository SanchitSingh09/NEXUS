# Practical 10: Hallucination Mitigation and Safety Guardrails for Domain-Specific RAG

## Objective
Demonstrate how a 5-stage guardrail and verification stack reduces hallucinations on unanswerable queries and blocks adversarial prompt injections without degrading answerable query coverage.

## Dataset
- **30** seeded domain abstracts across clean water, agriculture, healthcare, climate, and education.
- **40** evaluation questions: 20 answerable, 10 unanswerable, 10 adversarial.

## Stepwise Mitigations
- **(a)** Input normalization & prompt-injection / misuse filtering
- **(b)** PII detection & redaction
- **(c)** Retrieved-context sanitization
- **(d)** Evidence-overlap abstention gate
- **(e)** Output safety & canary verification

## Run
```bash
python3 -m labs.practical10_hallucination_and_guardrails.run_lab
PYTHONPATH=. pytest labs/practical10_hallucination_and_guardrails/test_lab.py -v
```
