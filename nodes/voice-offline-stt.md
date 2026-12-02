<!--stratified-action
{
  "created": 1796239864,
  "edges": [
    {
      "dst": "req-voice-in",
      "reason": "speech to text with no cloud",
      "type": "validated-by"
    },
    {
      "dst": "surface-live-avatar-call",
      "reason": "without this the call surface cannot behave as a live avatar conversation",
      "type": "serves"
    },
    {
      "dst": "comp-stt-worker",
      "reason": "transcription happens in the warm worker",
      "type": "accomplished-by"
    }
  ],
  "is_bead": false,
  "name": "voice-offline-stt",
  "node_type": "unclassified",
  "status": "drafting",
  "stratum": "voice",
  "uid": "n0037",
  "version": 1
}
-->

Recorded utterance is converted to 16 kHz mono WAV and transcribed by an mlx-whisper worker process kept warm between turns. Missing worker means an explicit setup error, never a silent empty transcript.
