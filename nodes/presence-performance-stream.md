<!--stratified-action
{
  "created": 1796239863,
  "edges": [
    {
      "dst": "req-performance-stream",
      "reason": "audio and visuals must share one timing source",
      "type": "validated-by"
    },
    {
      "dst": "surface-live-avatar-call",
      "reason": "without this the call surface cannot behave as a live avatar conversation",
      "type": "serves"
    },
    {
      "dst": "comp-performance-plan",
      "reason": "timeline is computed here",
      "type": "accomplished-by"
    }
  ],
  "is_bead": false,
  "name": "presence-performance-stream",
  "node_type": "unclassified",
  "status": "drafting",
  "stratum": "presence",
  "uid": "n0034",
  "version": 1
}
-->

One timeline per reply: ordered visemes with times, prosody beats (emphasis, pauses), gesture cue points, and expression targets, all expressed against the measured duration of the synthesized audio. The page plays audio and consumes the same timeline, so mouth, hands and emphasis cannot disagree.
