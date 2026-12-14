// Command nebula-api serves the Nebula API.
package main

import (
	"fmt"
)

var version = "development"

func main() {
	fmt.Println("nebula-api", version)
}
