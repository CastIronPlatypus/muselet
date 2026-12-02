<!--stratified-action
{
  "bound_at": "0.15.0",
  "created": 1796239885,
  "edges": [
    {
      "dst": "req-video-chat",
      "reason": "the layout",
      "type": "validated-by"
    },
    {
      "dst": "comp-web-app",
      "reason": "reciprocal of comp-web-app accomplished-by comp-page-shell",
      "type": "serves"
    },
    {
      "dst": "comp-theme",
      "reason": "layout styled by theme",
      "type": "accomplished-by"
    },
    {
      "dst": "surface-live-avatar-call",
      "reason": "reciprocal of surface-live-avatar-call accomplished-by comp-page-shell",
      "type": "serves"
    }
  ],
  "impl_path": "web/index.html",
  "is_bead": true,
  "name": "comp-page-shell",
  "node_type": "impl",
  "status": "drafting",
  "stratum": "components",
  "uid": "n0060",
  "version": 1
}
-->

index.html: call stage, self-view, avatar canvas, caption band, control bar, side panel (transcript, voices, personas, stats), setup gate for permissions.
