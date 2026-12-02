<!--stratified-action
{
  "bound_at": "0.15.0",
  "created": 1796239883,
  "edges": [
    {
      "dst": "req-host-brain",
      "reason": "one place a turn happens",
      "type": "validated-by"
    },
    {
      "dst": "presence-turn-loop",
      "reason": "reciprocal of presence-turn-loop accomplished-by comp-turn-pipeline",
      "type": "serves"
    },
    {
      "dst": "presence-latency",
      "reason": "reciprocal of presence-latency accomplished-by comp-turn-pipeline",
      "type": "serves"
    },
    {
      "dst": "host-llm-bridge",
      "reason": "reciprocal of host-llm-bridge accomplished-by comp-turn-pipeline",
      "type": "serves"
    },
    {
      "dst": "host-fail-loud",
      "reason": "reciprocal of host-fail-loud accomplished-by comp-turn-pipeline",
      "type": "serves"
    },
    {
      "dst": "problem-turn-taking",
      "reason": "reciprocal of problem-turn-taking accomplished-by comp-turn-pipeline",
      "type": "serves"
    }
  ],
  "impl_path": "muselet_core/presence.py",
  "is_bead": true,
  "name": "comp-turn-pipeline",
  "node_type": "impl",
  "status": "drafting",
  "stratum": "components",
  "uid": "n0053",
  "version": 1
}
-->

The turn: transcribe -> compose persona prompt -> call ctx.llm -> parse markup -> synthesize speech -> measure audio -> plan performance -> return payload.
