<!--stratified-action
{
  "created": 1796239866,
  "edges": [
    {
      "dst": "req-loopback-only",
      "reason": "private by construction",
      "type": "validated-by"
    },
    {
      "dst": "surface-live-avatar-call",
      "reason": "without this the call surface cannot behave as a live avatar conversation",
      "type": "serves"
    },
    {
      "dst": "comp-http-surface",
      "reason": "the server is the surface",
      "type": "accomplished-by"
    }
  ],
  "is_bead": false,
  "name": "host-loopback-server",
  "node_type": "unclassified",
  "status": "drafting",
  "stratum": "host",
  "uid": "n0046",
  "version": 1
}
-->

ThreadingHTTPServer bound to 127.0.0.1 on port 0, every request requires the per-call token in a header or query, foreign Origin is refused, and static files are served from the plugin's web directory with no directory traversal.
