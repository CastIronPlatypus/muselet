<!--stratified-action
{
  "created": 1796239813,
  "edges": [
    {
      "dst": "req-latency-instrumentation",
      "reason": "a slow rig makes presence fail regardless of reply quality",
      "type": "validated-by"
    },
    {
      "dst": "comp-rig",
      "reason": "The rig bounds its own draw list and runs at 60fps",
      "type": "accomplished-by"
    }
  ],
  "is_bead": true,
  "name": "problem-frame-budget",
  "node_type": "problem",
  "status": "drafting",
  "stratum": "problem",
  "uid": "n0021",
  "version": 1
}
-->

Anticipated via a real personas-DB consult (personas 0100 Interactive Real-Time Engine Architect, 0006 Apple Silicon ML Inference Performance Engineer, 0077 Speaker Diarization Systems Scientist, 0116 Motion/Micro-Interaction Designer, 0095 Front-End Craftsperson, 0134 Visual-Identity Director). The full /persona-council agent-mail debate was NOT run: this run has no subagent or agent-mail capacity, and faking a council is forbidden. Problems below are the merged view of those DB personas plus cited research. Problem: the render loop must hold frame rate while the page simultaneously decodes audio, polls the mic, runs VAD and paints a vector character with ~40 animated parts. 0100 and 0095 both insist the guarantee has to be visible: a frame-time readout and a budget, not a claim.
