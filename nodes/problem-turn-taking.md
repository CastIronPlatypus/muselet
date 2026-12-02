<!--stratified-action
{
  "created": 1796239814,
  "edges": [
    {
      "dst": "req-voice-in",
      "reason": "must know when the user finished speaking",
      "type": "validated-by"
    },
    {
      "dst": "comp-turn-pipeline",
      "reason": "One turn is one model call and one performance",
      "type": "accomplished-by"
    }
  ],
  "is_bead": true,
  "name": "problem-turn-taking",
  "node_type": "problem",
  "status": "drafting",
  "stratum": "problem",
  "uid": "n0023",
  "version": 1
}
-->

Anticipated via a real personas-DB consult (personas 0100 Interactive Real-Time Engine Architect, 0006 Apple Silicon ML Inference Performance Engineer, 0077 Speaker Diarization Systems Scientist, 0116 Motion/Micro-Interaction Designer, 0095 Front-End Craftsperson, 0134 Visual-Identity Director). The full /persona-council agent-mail debate was NOT run: this run has no subagent or agent-mail capacity, and faking a council is forbidden. Problems below are the merged view of those DB personas plus cited research. Problem (0077): end-of-turn detection with no cloud VAD and no streaming ASR. A fixed timer either cuts the user off or adds dead air. Needs energy-based VAD with hangover, a minimum-speech gate, and a hard cap.
