#!/bin/sh
# Start or stop one dedicated pilot service with private native and tool state.
set -eu
umask 077
action=${1:?expected serve or stop}
case "$action" in serve|stop) ;; *) exit 2 ;; esac
team=${2:?expected payments or search}
case "$team" in payments|search) ;; *) exit 2 ;; esac
project=$(pwd -P)
root=${ABRA_PILOT_ROOT:-"$project/.abracode/team-pilot"}
mkdir -p "$root"
root=$(cd "$root" && pwd -P)
controller="$root/$team"
if mkdir "$controller" 2>/dev/null; then
  mkdir -p "$controller/.abracode/team-web" "$controller/.opencode/plugins" "$controller/account"
  ln -s "$project/node_modules" "$controller/node_modules"
  ln -s "$project/.opencode/plugins/abracode" "$controller/.opencode/plugins/abracode"
  cp "$project/abracode.example.yaml" "$controller/abracode.yaml"
fi
test -d "$controller/.abracode/team-web"
cd "$controller"
exec env -i PATH="$PATH" HOME="$controller/account" XDG_DATA_HOME="$controller/account/data" \
  XDG_CONFIG_HOME="$controller/account/config" XDG_CACHE_HOME="$controller/account/cache" \
  XDG_STATE_HOME="$controller/.abracode/state" ABRACODE_HOME="$controller" \
  ABRACODE_CONFIG="$controller/abracode.yaml" \
  "$project/node_modules/.bin/tsx" "$project/scripts/cli.ts" "$action"
