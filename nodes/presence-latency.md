<!--stratified-action
{
  "created": 1796239863,
  "edges": [
    {
      "dst": "req-latency-instrumentation",
      "reason": "measured, per stage",
      "type": "validated-by"
    },
    {
      "dst": "surface-live-avatar-call",
      "reason": "without this the call surface cannot behave as a live avatar conversation",
      "type": "serves"
    },
    {
      "dst": "comp-turn-pipeline",
      "reason": "stage timings are recorded by the pipeline",
      "type": "accomplished-by"
    }
  ],
  "is_bead": false,
  "name": "presence-latency",
  "node_type": "unclassified",
  "status": "drafting",
  "stratum": "presence",
  "uid": "n0036",
  "version": 1
}
-->

Timestamps at turn end, STT done, model first token/full text, synthesis done, first audio frame played, first painted speaking frame. The page shows the real numbers for the last turn and a rolling mean.
