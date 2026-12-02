<!--stratified-action
{
  "accept": "Requests without the token get 403; the socket is bound to loopback only.",
  "created": 1796239776,
  "edges": [],
  "is_bead": false,
  "kind": "constraint",
  "name": "req-loopback-only",
  "node_type": "requirement",
  "status": "drafting",
  "stratum": "intent",
  "uid": "n0017",
  "version": 1
}
-->

The web surface binds 127.0.0.1 on an ephemeral port and requires a per-call random token on every request.
