<!--stratified-action
{
  "created": 1796239864,
  "edges": [
    {
      "dst": "req-voice-out",
      "reason": "local voice, many characters",
      "type": "validated-by"
    },
    {
      "dst": "surface-live-avatar-call",
      "reason": "without this the call surface cannot behave as a live avatar conversation",
      "type": "serves"
    },
    {
      "dst": "comp-speech-io",
      "reason": "synthesis and measurement live in speech io",
      "type": "accomplished-by"
    }
  ],
  "is_bead": false,
  "name": "voice-system-tts",
  "node_type": "unclassified",
  "status": "drafting",
  "stratum": "voice",
  "uid": "n0038",
  "version": 1
}
-->

Reply text is spoken by a macOS system voice through say(1) into an AIFF, then transcoded to a browser-playable WAV whose real duration and sample rate are measured and returned with the timeline.
