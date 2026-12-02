<!--stratified-action
{
  "created": 1796239924,
  "edges": [
    {
      "dst": "req-offline",
      "reason": "local audio paths only",
      "type": "validated-by"
    },
    {
      "dst": "comp-speech-io",
      "reason": "Local synthesis and the offline recogniser are the guarantee",
      "type": "accomplished-by"
    }
  ],
  "is_bead": true,
  "name": "host-offline-guarantee",
  "node_type": "unclassified",
  "status": "drafting",
  "stratum": "host",
  "uid": "n0066",
  "version": 1
}
-->

Audio, transcription, rendering and analysis make no network calls; only the model reply leaves the machine, through the provider Hermes already uses.
