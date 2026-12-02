<!--stratified-action
{
  "created": 1796239814,
  "edges": [
    {
      "dst": "req-latency-instrumentation",
      "reason": "real measurements",
      "type": "validated-by"
    },
    {
      "dst": "comp-web-app",
      "reason": "First sound and first frame are measured in the client",
      "type": "accomplished-by"
    }
  ],
  "is_bead": true,
  "name": "problem-latency-budget",
  "node_type": "problem",
  "status": "drafting",
  "stratum": "problem",
  "uid": "n0024",
  "version": 1
}
-->

Anticipated via a real personas-DB consult (personas 0100 Interactive Real-Time Engine Architect, 0006 Apple Silicon ML Inference Performance Engineer, 0077 Speaker Diarization Systems Scientist, 0116 Motion/Micro-Interaction Designer, 0095 Front-End Craftsperson, 0134 Visual-Identity Director). The full /persona-council agent-mail debate was NOT run: this run has no subagent or agent-mail capacity, and faking a council is forbidden. Problems below are the merged view of those DB personas plus cited research. Problem (0100, 0006): the turn cost is STT + model + TTS synthesis + first audio decode. Each is measurable and each can dominate. Muse advertises 870 ms turn-end to first byte; we must publish our own measured number honestly, per stage.
