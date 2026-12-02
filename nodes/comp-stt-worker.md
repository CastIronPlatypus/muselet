<!--stratified-action
{
  "bound_at": "0.15.0",
  "created": 1796239884,
  "edges": [
    {
      "dst": "req-voice-in",
      "reason": "the offline recogniser",
      "type": "validated-by"
    },
    {
      "dst": "voice-offline-stt",
      "reason": "reciprocal of voice-offline-stt accomplished-by comp-stt-worker",
      "type": "serves"
    }
  ],
  "impl_path": "tools/stt_worker.py",
  "is_bead": true,
  "name": "comp-stt-worker",
  "node_type": "impl",
  "status": "drafting",
  "stratum": "components",
  "uid": "n0056",
  "version": 1
}
-->

Long-lived mlx-whisper worker: reads JSON line request with a wav path, prints the transcript; model loaded once.
