<!--stratified-action
{
  "created": 1796239864,
  "edges": [
    {
      "dst": "req-barge-in",
      "reason": "user can interrupt",
      "type": "validated-by"
    },
    {
      "dst": "surface-live-avatar-call",
      "reason": "without this the call surface cannot behave as a live avatar conversation",
      "type": "serves"
    },
    {
      "dst": "comp-web-app",
      "reason": "VAD and barge-in run on the client",
      "type": "accomplished-by"
    }
  ],
  "is_bead": false,
  "name": "voice-turn-detection",
  "node_type": "unclassified",
  "status": "drafting",
  "stratum": "voice",
  "uid": "n0039",
  "version": 1
}
-->

Energy-based voice activity detection in the page with a speech gate, a silence hangover to end the turn and a hard cap; while the avatar speaks, sustained user speech aborts playback and returns to listening.
