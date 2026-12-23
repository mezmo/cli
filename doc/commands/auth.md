# mzm auth

Sign in to Mezmo through the browser, instead of creating an access key and setting `MZM_ACCESS_KEY`.

```bash
mzm auth login
mzm auth status
mzm auth logout
```

## mzm auth login

Opens your browser to sign in, choose an account, and approve the CLI. The url is printed as well, in case the
browser does not open.

| Option         | Description                                                                                                           |
|----------------|-----------------------------------------------------------------------------------------------------------------------|
| `--host <url>` | Sign in host. Defaults to `MZM_AUTH_HOST`, then the `core.host.auth` setting (`https://id.mezmo.com` unless changed)  |
| `--no-browser` | Print the url instead of opening a browser                                                                            |

- **Another account:** a sign in is for one account. Run `mzm auth login` again to choose another.
- **How long it lasts:** the sign in is renewed as you use the CLI. After two weeks without use, sign in again.
- **More than one machine:** each has a sign in of its own. Signing in on one does not affect the others.
- **Machines without a browser:** the browser has to run on the same machine as `mzm`. Over SSH and in CI, set
  `MZM_ACCESS_KEY` instead.

## mzm auth status

Shows how commands authenticate, who is signed in, the account of the sign in, and when its token expires. It exits with code `2` when there is no credential, so a
script can check for one:

```bash
mzm auth status > /dev/null 2>&1 || echo "not signed in"
```

| Option                  | Description                                                                          |
|-------------------------|--------------------------------------------------------------------------------------|
| `-o, --output <format>` | `table` (default), `json` or `yaml`                                                  |
| `-q, --quiet`           | Print only the email of the signed in user, or the last characters of the access key |

In `json` and `yaml`, `method` is `sign_in` or `access_key`. The fields that do not apply to the method are `null`:

```bash
mzm auth status -o json | jq -r .method
mzm auth status -o json | jq -r .account.id
mzm auth status -o json | jq -r .token_expires
```

- **`account`:** the `id` and `name` of the account chosen while signing in. If it can not be read, a warning is
  printed to stderr and it is `null`.
- **`token_expires`:** when the current access token expires. The token is renewed as you use the CLI, so this is not
  when you have to sign in again.

An access key from `MZM_ACCESS_KEY` is reported, but not checked with the server.

## mzm auth logout

Removes the sign in from this machine and revokes it. If the server can not be reached, the sign in is still removed.

## Which credential is used

1. `MZM_ACCESS_KEY`, when it is set
2. The sign in from `mzm auth login`

`mzm set account`, `--account` and `MZM_ACCOUNT_ID` only work with an enterprise access key.

The account chosen with `mzm set account` is removed the first time a command runs with the sign in, or with an
access key that is not an enterprise key. When you switch back to an enterprise access key, run `mzm set account`
again.

## Where the sign in is kept

In the credential store of your system: Keychain on macOS, libsecret on linux, Credential Manager on windows. It is
never written to a file. When the credential store is unavailable or locked, `mzm auth login` fails; use
`MZM_ACCESS_KEY` on machines that do not have one.
