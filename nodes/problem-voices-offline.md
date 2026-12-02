<!--stratified-action
{
  "created": 1796239815,
  "edges": [
    {
      "dst": "req-voice-out",
      "reason": "local voice with selectable character",
      "type": "validated-by"
    },
    {
      "dst": "comp-speech-io",
      "reason": "Voices are enumerated from the local speech engine",
      "type": "accomplished-by"
    }
  ],
  "is_bead": true,
  "name": "problem-voices-offline",
  "node_type": "problem",
  "status": "drafting",
  "stratum": "problem",
  "uid": "n0026",
  "version": 1
}
-->

Anticipated via a real personas-DB consult (personas 0100 Interactive Real-Time Engine Architect, 0006 Apple Silicon ML Inference Performance Engineer, 0077 Speaker Diarization Systems Scientist, 0116 Motion/Micro-Interaction Designer, 0095 Front-End Craftsperson, 0134 Visual-Identity Director). The full /persona-council agent-mail debate was NOT run: this run has no subagent or agent-mail capacity, and faking a council is forbidden. Problems below are the merged view of those DB personas plus cited research. Problem: offline TTS is the OS voice. Voices differ in rate and timbre, so the performance planner cannot hard-code durations; it must synthesize first, measure the real audio, and time the performance to that audio.
