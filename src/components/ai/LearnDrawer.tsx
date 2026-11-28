"use client";

import React from "react";

const CARDS = [
  {
    title: "1. What is a Token?",
    diagram: '"unbelievable" → ["un", "##believ", "##able"]',
    body: "Language models do not read raw characters or whole dictionaries; they split text into sub-word tokens. Common words stay intact, while rare, technical, or non-English words split into smaller pieces so the vocabulary stays compact.",
  },
  {
    title: "2. What is Attention?",
    diagram: '"flood" ──(0.42)──▶ "drainage"',
    body: "Self-attention lets every token weigh how relevant every other token in the sentence is when building its contextual representation. Multiple heads track different relationships—like syntax, coreference, or domain terms—in parallel.",
  },
  {
    title: "3. What is an Embedding?",
    diagram: '"clean water" → [0.14, -0.32, ..., 0.08] (384-d)',
    body: "An embedding compresses a passage into a fixed-length numeric vector. Texts with similar meaning land close together in vector space, enabling semantic search to match challenges with researchers even when exact keywords differ.",
  },
  {
    title: "4. Encoder vs Decoder Pre-Training",
    diagram: "Encoder: [MASK] LM | Decoder: Next-Token Prediction",
    body: "Encoder-only models (like DistilBERT and BGE) are pre-trained with Masked Language Modelling—reading left and right context to fill blanks—ideal for search and analysis. Decoder-only models (like GPT) predict the next token left-to-right for generation.",
  },
];

export function LearnDrawer() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {CARDS.map((card) => (
        <div
          key={card.title}
          className="p-4 rounded-xl bg-slate-900/60 border border-slate-700/50 space-y-2.5"
        >
          <h3 className="text-sm font-semibold text-white">{card.title}</h3>
          <div className="px-3 py-2 rounded-lg bg-slate-950/80 border border-indigo-500/30 font-mono text-xs text-cyan-300 overflow-x-auto">
            {card.diagram}
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">{card.body}</p>
        </div>
      ))}
    </div>
  );
}
