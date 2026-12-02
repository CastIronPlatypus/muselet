<!--stratified-action
{
  "created": 1796239866,
  "edges": [
    {
      "dst": "req-host-brain",
      "reason": "the host model answers",
      "type": "validated-by"
    },
    {
      "dst": "surface-live-avatar-call",
      "reason": "without this the call surface cannot behave as a live avatar conversation",
      "type": "serves"
    },
    {
      "dst": "comp-turn-pipeline",
      "reason": "model call is in the pipeline",
      "type": "accomplished-by"
    }
  ],
  "is_bead": false,
  "name": "host-llm-bridge",
  "node_type": "unclassified",
  "status": "drafting",
  "stratum": "host",
  "uid": "n0047",
  "version": 1
}
-->

ctx.llm.complete with a persona system prompt that also asks for inline performance markup; the reply is parsed into clean spoken text plus directives, and provider/model attribution is returned to the page.
