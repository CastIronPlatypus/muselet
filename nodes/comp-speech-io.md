<!--stratified-action
{
  "bound_at": "0.15.0",
  "created": 1796239884,
  "edges": [
    {
      "dst": "req-voice-out",
      "reason": "synthesis and transcription",
      "type": "validated-by"
    },
    {
      "dst": "voice-system-tts",
      "reason": "reciprocal of voice-system-tts accomplished-by comp-speech-io",
      "type": "serves"
    },
    {
      "dst": "host-offline-guarantee",
      "reason": "reciprocal of host-offline-guarantee accomplished-by comp-speech-io",
      "type": "serves"
    },
    {
      "dst": "problem-voices-offline",
      "reason": "reciprocal of problem-voices-offline accomplished-by comp-speech-io",
      "type": "serves"
    },
    {
      "dst": "voice-voice-library",
      "reason": "reciprocal of voice-voice-library accomplished-by comp-speech-io",
      "type": "serves"
    }
  ],
  "impl_path": "muselet_core/voice.py",
  "is_bead": true,
  "name": "comp-speech-io",
  "node_type": "impl",
  "status": "drafting",
  "stratum": "components",
  "uid": "n0055",
  "version": 1
}
-->

Subprocess wrappers: say(1) synthesis with voice/rate, ffmpeg transcode, voice catalogue parsing, warm STT worker protocol with fail-loud diagnostics.
