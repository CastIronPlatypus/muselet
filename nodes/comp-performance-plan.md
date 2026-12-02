<!--stratified-action
{
  "bound_at": "0.15.0",
  "created": 1796239884,
  "edges": [
    {
      "dst": "req-performance-stream",
      "reason": "the timeline builder",
      "type": "validated-by"
    },
    {
      "dst": "presence-performance-stream",
      "reason": "reciprocal of presence-performance-stream accomplished-by comp-performance-plan",
      "type": "serves"
    },
    {
      "dst": "problem-lipsync-truth",
      "reason": "reciprocal of problem-lipsync-truth accomplished-by comp-performance-plan",
      "type": "serves"
    }
  ],
  "impl_path": "muselet_core/performance.py",
  "is_bead": true,
  "name": "comp-performance-plan",
  "node_type": "impl",
  "status": "drafting",
  "stratum": "components",
  "uid": "n0054",
  "version": 1
}
-->

Pure functions: text to viseme sequence, viseme sequence to timed timeline against real audio duration, emphasis and pause detection, gesture cue selection, expression choice.
