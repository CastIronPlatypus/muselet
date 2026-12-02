<!--stratified-action
{
  "created": 1796239923,
  "edges": [
    {
      "dst": "req-fail-loud",
      "reason": "no pretending",
      "type": "validated-by"
    },
    {
      "dst": "comp-turn-pipeline",
      "reason": "Turns raise TurnError and the server returns it as an error response",
      "type": "accomplished-by"
    }
  ],
  "is_bead": true,
  "name": "host-fail-loud",
  "node_type": "unclassified",
  "status": "drafting",
  "stratum": "host",
  "uid": "n0065",
  "version": 1
}
-->

Every prerequisite is checked at call start: say(1) present, ffmpeg present, STT worker present, ctx.llm available, camera/mic permission. A failure names the exact command or setting and refuses to pretend the call works.
