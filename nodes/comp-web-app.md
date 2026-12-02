<!--stratified-action
{
  "bound_at": "0.15.0",
  "created": 1796239885,
  "edges": [
    {
      "dst": "req-video-chat",
      "reason": "the call surface",
      "type": "validated-by"
    },
    {
      "dst": "voice-turn-detection",
      "reason": "reciprocal of voice-turn-detection accomplished-by comp-web-app",
      "type": "serves"
    },
    {
      "dst": "comp-rig",
      "reason": "the app schedules the rig",
      "type": "accomplished-by"
    },
    {
      "dst": "comp-page-shell",
      "reason": "app mounts into the shell",
      "type": "accomplished-by"
    },
    {
      "dst": "comp-ui-assets",
      "reason": "app plays cue assets",
      "type": "accomplished-by"
    },
    {
      "dst": "host-walkthrough-proof",
      "reason": "reciprocal of host-walkthrough-proof accomplished-by comp-web-app",
      "type": "serves"
    },
    {
      "dst": "presence-barge-in",
      "reason": "reciprocal of presence-barge-in accomplished-by comp-web-app",
      "type": "serves"
    },
    {
      "dst": "problem-latency-budget",
      "reason": "reciprocal of problem-latency-budget accomplished-by comp-web-app",
      "type": "serves"
    }
  ],
  "impl_path": "web/app.js",
  "is_bead": true,
  "name": "comp-web-app",
  "node_type": "impl",
  "status": "drafting",
  "stratum": "components",
  "uid": "n0059",
  "version": 1
}
-->

Page controller: capture, VAD, state machine, turn request, audio playback, analyser-driven mouth, timeline scheduling, captions, stats, presence modes, keyboard, hang-up.
