#!/bin/sh

set -eu

. ./scripts/use-project-npm.sh
/bin/sh build.sh "$@"
