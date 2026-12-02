<!--stratified-action
{
  "created": 1796239863,
  "edges": [
    {
      "dst": "req-continuity",
      "reason": "no reset to a default pose between turns",
      "type": "validated-by"
    },
    {
      "dst": "surface-live-avatar-call",
      "reason": "without this the call surface cannot behave as a live avatar conversation",
      "type": "serves"
    },
    {
      "dst": "comp-session-state",
      "reason": "rolling state lives in the session object",
      "type": "accomplished-by"
    }
  ],
  "is_bead": false,
  "name": "presence-continuity",
  "node_type": "unclassified",
  "status": "drafting",
  "stratum": "presence",
  "uid": "n0035",
  "version": 1
}
-->

Rolling state: the last N turns of dialogue, the avatar's current expression and pose targets, mannerism weights and the last gesture used. Each new turn starts from that state instead of from a canonical rest pose.
