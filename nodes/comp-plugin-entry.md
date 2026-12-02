<!--stratified-action
{
  "bound_at": "0.15.0",
  "created": 1796239882,
  "edges": [
    {
      "dst": "req-hermes-plugin",
      "reason": "entry point",
      "type": "validated-by"
    },
    {
      "dst": "host-plugin-entry",
      "reason": "reciprocal of host-plugin-entry accomplished-by comp-plugin-entry",
      "type": "serves"
    },
    {
      "dst": "host-release",
      "reason": "reciprocal of host-release accomplished-by comp-plugin-entry",
      "type": "serves"
    },
    {
      "dst": "problem-hermes-contract",
      "reason": "reciprocal of problem-hermes-contract accomplished-by comp-plugin-entry",
      "type": "serves"
    }
  ],
  "impl_path": "__init__.py",
  "is_bead": true,
  "name": "comp-plugin-entry",
  "node_type": "impl",
  "status": "drafting",
  "stratum": "components",
  "uid": "n0049",
  "version": 1
}
-->

register(ctx) entry point: manifest declaration, tool + slash command, server singleton per Hermes home, actionable errors when prerequisites are missing.
