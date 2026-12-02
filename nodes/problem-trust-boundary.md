<!--stratified-action
{
  "created": 1796239815,
  "edges": [
    {
      "dst": "req-loopback-only",
      "reason": "no unauthorised access",
      "type": "validated-by"
    },
    {
      "dst": "comp-http-surface",
      "reason": "Token and Origin checks on every data route",
      "type": "accomplished-by"
    }
  ],
  "is_bead": true,
  "name": "problem-trust-boundary",
  "node_type": "problem",
  "status": "drafting",
  "stratum": "problem",
  "uid": "n0029",
  "version": 1
}
-->

Anticipated via a real personas-DB consult (personas 0100 Interactive Real-Time Engine Architect, 0006 Apple Silicon ML Inference Performance Engineer, 0077 Speaker Diarization Systems Scientist, 0116 Motion/Micro-Interaction Designer, 0095 Front-End Craftsperson, 0134 Visual-Identity Director). The full /persona-council agent-mail debate was NOT run: this run has no subagent or agent-mail capacity, and faking a council is forbidden. Problems below are the merged view of those DB personas plus cited research. Problem: a browser surface next to an agent that can run tools. The server must bind loopback on an ephemeral port, require a per-call token on every request, refuse foreign Origin, and never expose provider credentials or model internals to the page.
