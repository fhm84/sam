// Caddy with its standard modules, the same as the official build. Built here so that fixes in Go
// and in Caddy's libraries don't wait for the next Caddy release (see the Dockerfile).
package main

import (
	caddycmd "github.com/caddyserver/caddy/v2/cmd"

	_ "github.com/caddyserver/caddy/v2/modules/standard"
)

func main() {
	caddycmd.Main()
}
