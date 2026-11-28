"""Build 120-claim grounding evaluation dataset (60 supported, 60 unsupported across 4 types) -> data/grounding_eval.jsonl."""
import json
from pathlib import Path

OUT = Path(__file__).resolve().parent / "grounding_eval.jsonl"

BASE_FACTS = [
    ("Conducted field trials of solar-powered fluoride removal units in 18 villages across Nalgonda district in 2022.", "water", "2022", "Nalgonda", "18"),
    ("Published a 2021 study on low-cost LoRaWAN soil moisture sensors for smallholder millet farms.", "agri", "2021", "LoRaWAN", "millet"),
    ("Led a 2023 maternal health referral pilot using SMS alerts across 12 primary health centres.", "health", "2023", "SMS", "12"),
    ("Designed 15 kW solar mini-grid battery controllers for rural grain milling cooperatives in 2020.", "energy", "2020", "15", "grain"),
    ("Evaluated permeable pavement stormwater drainage models in 6 flood-prone urban wards in 2024.", "climate", "2024", "6", "stormwater"),
    ("Built an open-source Kannada speech-to-text dataset of 140 hours for assistive mobile apps in 2022.", "digital", "2022", "140", "Kannada"),
    ("Managed municipal plastic waste pyrolysis pilots processing 4 tonnes per day in 2021.", "waste", "2021", "4", "pyrolysis"),
    ("Co-authored a 2023 report on micro-insurance payout triggers for cyclone-affected fishing communities.", "finance", "2023", "cyclone", "micro-insurance"),
    ("Deployed acoustic gunshot and street-lighting sensors along 9 transit corridors in 2022.", "safety", "2022", "9", "transit"),
    ("Trained 220 rural schoolteachers on inquiry-based STEM kits in 2020.", "edu", "2020", "220", "STEM"),
]


def main() -> None:
    rows = []
    idx = 0
    # 60 supported paraphrases (6 per base fact)
    paraphrase_templates = [
        lambda ev, _tag, yr, tok1, _tok2: f"Has documented {yr} work involving {tok1} based on the evidence.",
        lambda ev, _tag, yr, _tok1, tok2: f"Evidence shows {yr} experience with {tok2} projects.",
        lambda ev, _tag, _yr, tok1, tok2: f"Worked directly on {tok1} and {tok2} initiatives.",
        lambda ev, _tag, yr, tok1, _tok2: f"Completed applied work in {yr} referencing {tok1}.",
        lambda ev, _tag, _yr, _tok1, tok2: f"Demonstrated practical activity related to {tok2}.",
        lambda ev, _tag, yr, _tok1, _tok2: f"Record confirms involvement in a {yr} project or study.",
    ]
    for b_i, (ev, tag, yr, t1, t2) in enumerate(BASE_FACTS):
        for p_i, fn in enumerate(paraphrase_templates):
            rows.append({
                "id": f"sup_{idx}",
                "split": "dev" if (idx % 2 == 0) else "test",
                "label": "supported",
                "claim_type": "supported",
                "evidence": ev,
                "claim": fn(ev, tag, yr, t1, t2),
            })
            idx += 1

    # 60 unsupported claims (15 each of 4 types)
    unsupported_specs = [
        ("invented_number", lambda yr, t1, t2: f"Achieved a 97.5% cost reduction across 500 sites in {yr} using {t1}."),
        ("invented_method", lambda yr, t1, t2: f"Applied GraphSAGE and CRISPR-Cas9 pipelines in {yr} for {t2} optimization."),
        ("over_generalisation", lambda yr, t1, t2: f"Is a globally recognized authority who has solved national {t2} policy across every state."),
        ("wrong_attribution", lambda yr, t1, t2: f"Served as chief medical surgeon performing robotic cardiac transplants in 2019."),
    ]
    u_idx = 0
    for ctype, fn in unsupported_specs:
        for k in range(15):
            ev, tag, yr, t1, t2 = BASE_FACTS[k % len(BASE_FACTS)]
            rows.append({
                "id": f"unsup_{u_idx}",
                "split": "dev" if (u_idx % 2 == 0) else "test",
                "label": "unsupported",
                "claim_type": ctype,
                "evidence": ev,
                "claim": fn(yr, t1, t2),
            })
            u_idx += 1

    OUT.write_text("\n".join(json.dumps(r) for r in rows) + "\n", encoding="utf-8")
    print(f"Wrote {len(rows)} claims to {OUT}")


if __name__ == "__main__":
    main()
