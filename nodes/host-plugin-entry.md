<!--stratified-action
{
  "created": 1796239865,
  "edges": [
    {
      "dst": "req-hermes-plugin",
      "reason": "real plugin surface",
      "type": "validated-by"
    },
    {
      "dst": "surface-live-avatar-call",
      "reason": "without this the call surface cannot behave as a live avatar conversation",
      "type": "serves"
    },
    {
      "dst": "comp-plugin-entry",
      "reason": "entry point",
      "type": "accomplished-by"
    },
    {
      "dst": "comp-plugin-manifest",
      "reason": "manifest declares the surface",
      "type": "accomplished-by"
    }
  ],
  "is_bead": false,
  "name": "host-plugin-entry",
  "node_type": "unclassified",
  "status": "drafting",
  "stratum": "host",
  "uid": "n0045",
  "version": 1
}
-->

plugin.yaml declares the tool and command; register(ctx) wires muselet_call and /muselet, starts one loopback server per session, and reports the URL plus a tokenised link.
