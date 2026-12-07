# Security policy

## Reporting a vulnerability

Please do **not** report a security problem in a public issue, pull request or
forum post.

Report it privately through GitHub instead: open the **Security** tab of this
repository, then **Report a vulnerability**.

No such button? Private reporting is not enabled yet: open an issue that only
asks the maintainers for a private contact, without any detail of the problem,
and send the report there.

Include, when you can:

- the version of the integration and of Gladys;
- what an attacker can do, and the steps to reproduce it;
- the log lines that help (remove tokens, passwords and addresses first).

The fix ships as a new version of the integration, and the advisory is
published once users can update.

## Supported versions

Only the latest release receives security fixes: update the integration from
Gladys before reporting a problem.

## Scope

In scope: the code of this repository and the Docker image it publishes.

What the integration handles:

- **Secrets**: the application token of the Efergy Engage account. It is
  stored by Gladys in the configuration of the integration (a `secret`
  field), sent only to `https://engage.efergy.com` in the query string Engage
  requires, and never written to the logs, to an error message or to disk.
  Revoke it in the Engage portal (Settings, App tokens) to cut the access.
- **`/data`**: nothing. The integration keeps no state on disk.
- **Network**: outgoing HTTPS to `engage.efergy.com` only (read-only
  requests: status, power, energy, cost, forecast, budget). No listening port,
  no local network access.

Out of scope: Gladys Assistant itself (see its
[security policy](https://github.com/GladysAssistant/Gladys/security/policy)),
the Efergy cloud and the Efergy hubs.
