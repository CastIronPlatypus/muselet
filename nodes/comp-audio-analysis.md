<!--stratified-action
{
  "bound_at": "0.15.0",
  "created": 1796239884,
  "edges": [
    {
      "dst": "req-latency-instrumentation",
      "reason": "audio facts",
      "type": "validated-by"
    },
    {
      "dst": "problem-lipsync-truth",
      "reason": "reciprocal of problem-lipsync-truth accomplished-by comp-audio-analysis",
      "type": "serves"
    }
  ],
  "impl_path": "muselet_core/audio.py",
  "is_bead": true,
  "name": "comp-audio-analysis",
  "node_type": "impl",
  "status": "drafting",
  "stratum": "components",
  "uid": "n0057",
  "version": 1
}
-->

Pure-python WAV reader: duration, sample rate, frame envelope, voiced ratio, speech onset offsets used to time gestures.
