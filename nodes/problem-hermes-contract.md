<!--stratified-action
{
  "created": 1796239816,
  "edges": [
    {
      "dst": "req-hermes-plugin",
      "reason": "must be a real plugin, not a script",
      "type": "validated-by"
    },
    {
      "dst": "comp-plugin-entry",
      "reason": "register() is the whole host contract",
      "type": "accomplished-by"
    }
  ],
  "is_bead": true,
  "name": "problem-hermes-contract",
  "node_type": "problem",
  "status": "drafting",
  "stratum": "problem",
  "uid": "n0030",
  "version": 1
}
-->

Anticipated via a real personas-DB consult (personas 0100 Interactive Real-Time Engine Architect, 0006 Apple Silicon ML Inference Performance Engineer, 0077 Speaker Diarization Systems Scientist, 0116 Motion/Micro-Interaction Designer, 0095 Front-End Craftsperson, 0134 Visual-Identity Director). The full /persona-council agent-mail debate was NOT run: this run has no subagent or agent-mail capacity, and faking a council is forbidden. Problems below are the merged view of those DB personas plus cited research. Problem: the plugin's model calls must go through the host (ctx.llm) so no second credential exists, the server has to live and die with the session, and the tool must be callable from any Hermes surface including one-shot runs. Every missing prerequisite must surface as an actionable error.
