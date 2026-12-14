#!/usr/bin/env bash
# CI only: fetches .mvn/wrapper/maven-wrapper.jar before the first ./mvnw, with retries. mvnw
# downloads it with a single `curl -f` and silently deletes it when that fails, so a hiccup at
# Maven Central ended whole runs in "Could not find or load main class
# org.apache.maven.wrapper.MavenWrapperMain". The jar is checked here and again by mvnw against
# wrapperSha256Sum in maven-wrapper.properties.
set -euo pipefail

props=.mvn/wrapper/maven-wrapper.properties
jar=.mvn/wrapper/maven-wrapper.jar
prop() { sed -n "s/^$1=//p" "$props" | tr -d '\r'; }
url="$(prop wrapperUrl)"
sum="$(prop wrapperSha256Sum)"
[ -n "$url" ] && [ -n "$sum" ] || { echo "wrapperUrl or wrapperSha256Sum missing in $props" >&2; exit 1; }

curl -fsSL --retry 5 --retry-all-errors --retry-delay 5 --connect-timeout 20 -o "$jar" "$url"
echo "$sum  $jar" | sha256sum -c -
