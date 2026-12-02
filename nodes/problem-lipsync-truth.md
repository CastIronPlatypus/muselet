<!--stratified-action
{
  "created": 1796239814,
  "edges": [
    {
      "dst": "req-muse-style",
      "reason": "mouth must match its own voice",
      "type": "validated-by"
    },
    {
      "dst": "comp-performance-plan",
      "reason": "Visemes are fitted to the measured duration of the audio",
      "type": "accomplished-by"
    },
    {
      "dst": "comp-audio-analysis",
      "reason": "The envelope and duration measured from the WAV are what the timeline is fitted to",
      "type": "accomplished-by"
    }
  ],
  "is_bead": true,
  "name": "problem-lipsync-truth",
  "node_type": "problem",
  "status": "drafting",
  "stratum": "problem",
  "uid": "n0022",
  "version": 1
}
-->

Anticipated via a real personas-DB consult (personas 0100 Interactive Real-Time Engine Architect, 0006 Apple Silicon ML Inference Performance Engineer, 0077 Speaker Diarization Systems Scientist, 0116 Motion/Micro-Interaction Designer, 0095 Front-End Craftsperson, 0134 Visual-Identity Director). The full /persona-council agent-mail debate was NOT run: this run has no subagent or agent-mail capacity, and faking a council is forbidden. Problems below are the merged view of those DB personas plus cited research. Problem: text-derived visemes alone drift against prosody; Meta avoids this by conditioning video on the same speech-token stream that makes audio. Offline we have no shared tokens, so the mouth must be driven by the real audio energy envelope plus a text-informed viseme timeline, and the two must be reconciled at playback time.
