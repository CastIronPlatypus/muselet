<!--stratified-action
{
  "bound_at": "0.15.0",
  "created": 1796239883,
  "edges": [
    {
      "dst": "req-continuity",
      "reason": "state that survives a turn",
      "type": "validated-by"
    },
    {
      "dst": "presence-turn-loop",
      "reason": "reciprocal of presence-turn-loop accomplished-by comp-session-state",
      "type": "serves"
    },
    {
      "dst": "presence-continuity",
      "reason": "reciprocal of presence-continuity accomplished-by comp-session-state",
      "type": "serves"
    },
    {
      "dst": "problem-continuity",
      "reason": "reciprocal of problem-continuity accomplished-by comp-session-state",
      "type": "serves"
    },
    {
      "dst": "problem-demo-honesty",
      "reason": "reciprocal of problem-demo-honesty accomplished-by comp-session-state",
      "type": "serves"
    }
  ],
  "impl_path": "muselet_core/session.py",
  "is_bead": true,
  "name": "comp-session-state",
  "node_type": "impl",
  "status": "drafting",
  "stratum": "components",
  "uid": "n0052",
  "version": 1
}
-->

Call session object: transcript, rolling model messages, persona and voice selection, recorded timings, server handle and token.
