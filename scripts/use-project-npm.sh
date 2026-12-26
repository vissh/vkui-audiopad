#!/bin/sh

# Source from the host and Docker build scripts so the selected npm stays on PATH.
package_manager=$(node -p 'require("./package.json").packageManager')
if ! printf '%s\n' "$package_manager" | grep -Eq '^npm@[0-9]+\.[0-9]+\.[0-9]+$'; then
  echo 'Expected an exact npm@x.y.z in package.json packageManager' >&2
  exit 1
fi

# An enclosing npm command may point doctor at a different CLI.
unset npm_execpath
if [ "$(npm --version)" != "${package_manager#npm@}" ]; then
  echo "Using $package_manager for this build..."
  npm_toolchain=$(mktemp -d "${TMPDIR:-/tmp}/vk-audiopad-npm.XXXXXXXX")
  trap 'rm -rf "$npm_toolchain"' EXIT
  npm install --prefix "$npm_toolchain" --prefer-offline --no-package-lock --ignore-scripts --no-fund --no-audit "$package_manager"
  export PATH="$npm_toolchain/node_modules/.bin:$PATH"
fi
