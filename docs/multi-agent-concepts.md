# Multi-Agent Concepts in NEXUS Match

- **Cooperative vs Competitive:** NEXUS agents are **cooperative** — Scouts, Analyst, Coordinator, and Reviewer share a common goal of forming a feasible, high-coverage team.
- **Centralised vs Decentralised:** NEXUS uses **centralised coordination with decentralised bidding** (Contract-Net): Scouts independently score candidates per sub-problem, while the Coordinator solves the global constrained allocation.
- **Communication & Task Allocation Strategies:** Typed Contract-Net envelopes (`TaskAnnouncement -> Bid -> Assignment`) combined with Greedy, Hungarian (`linear_sum_assignment`), MILP (`scipy.optimize.milp`), and Greedy+Repair allocators.
