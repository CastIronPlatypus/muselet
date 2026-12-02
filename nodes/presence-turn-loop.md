<!--stratified-action
{
  "created": 1796239863,
  "edges": [
    {
      "dst": "req-video-chat",
      "reason": "a call is repeated turns",
      "type": "validated-by"
    },
    {
      "dst": "surface-live-avatar-call",
      "reason": "without this the call surface cannot behave as a live avatar conversation",
      "type": "serves"
    },
    {
      "dst": "comp-http-surface",
      "reason": "the turn loop is carried by this module",
      "type": "accomplished-by"
    },
    {
      "dst": "comp-session-state",
      "reason": "the turn loop is carried by this module",
      "type": "accomplished-by"
    },
    {
      "dst": "comp-turn-pipeline",
      "reason": "the turn loop is carried by this module",
      "type": "accomplished-by"
    }
  ],
  "is_bead": false,
  "name": "presence-turn-loop",
  "node_type": "unclassified",
  "status": "drafting",
  "stratum": "presence",
  "uid": "n0033",
  "version": 1
}
-->

A five-state machine per call: idle -> listening -> thinking -> speaking -> listening, with an interrupt edge from anywhere to listening. State changes drive both the page UI and the avatar's body language.
