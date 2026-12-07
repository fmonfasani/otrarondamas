# Wapsell patch: React Router fs-routes 8.5.3

This vendored package is based on the published `@react-router/fs-routes@8.5.3`
distribution. The upstream package imports the deprecated `makeRe` export from
`minimatch`; that export is absent from minimatch 11, which is required to
consume the patched dependency line.

The only runtime change is in the ignored-route-pattern matcher:
- replace `makeRe(pattern)` regular-expression construction with
  `new Minimatch(pattern)`;
- replace `regex.test(relativePath)` with
  `matcher.match(relativePath)`.

The change preserves the existing pattern list and filtering locations while
allowing the package to resolve patched minimatch 11.0.10. The package version
is suffixed `8.5.3-wapsell.1` to distinguish it from the unmodified upstream
release. See the upstream license and changelog included alongside this file.
