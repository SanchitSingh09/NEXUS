# Practical 7: Two-Agent Collaborative Task Allocation Simulation

Standalone, dependency-light simulation demonstrating contract-net bidding (`Bid` -> `Assignment`) between two collaborative agents (`Agent_A`, `Agent_B`) on a shared 10-task board, compared against FCFS and Random allocation across 50 randomised scenarios.

## Run
```bash
python3 -m labs.practical7_two_agents.simulation
pytest labs/practical7_two_agents/test_simulation.py -v
```

## Outputs
- `labs/practical7_two_agents/outputs/gantt_scenario0.png`
- `labs/practical7_two_agents/outputs/comparison_imbalance.png`
- `labs/practical7_two_agents/outputs/message_sequence_scenario0.txt`
