<!--stratified-action
{
  "bound_at": "0.15.0",
  "created": 1796239883,
  "edges": [
    {
      "dst": "req-loopback-only",
      "reason": "the only network surface",
      "type": "validated-by"
    },
    {
      "dst": "presence-turn-loop",
      "reason": "reciprocal of presence-turn-loop accomplished-by comp-http-surface",
      "type": "serves"
    },
    {
      "dst": "host-loopback-server",
      "reason": "reciprocal of host-loopback-server accomplished-by comp-http-surface",
      "type": "serves"
    },
    {
      "dst": "problem-trust-boundary",
      "reason": "reciprocal of problem-trust-boundary accomplished-by comp-http-surface",
      "type": "serves"
    }
  ],
  "impl_path": "muselet_core/server.py",
  "is_bead": true,
  "name": "comp-http-surface",
  "node_type": "impl",
  "status": "drafting",
  "stratum": "components",
  "uid": "n0051",
  "version": 1
}
-->

Loopback HTTP server: static web files, JSON API (health, voices, personas, turn, transcript, interrupt, metrics), token and Origin enforcement.
