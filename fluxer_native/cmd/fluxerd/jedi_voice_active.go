// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"flag"
	"fmt"
	"net/http"
	"time"

	"github.com/kayzidev/fluxer-jedi/fluxer_native/internal/children"
	"github.com/kayzidev/fluxer-jedi/fluxer_native/internal/jedivoice"
	"github.com/kayzidev/fluxer-jedi/fluxer_native/internal/spec"
)

// cmdVoiceActive prints how many people are in a call on the bundled LiveKit.
// Fluxer Jedi's deployment waits while it is above zero, so an update never cuts a call.
func cmdVoiceActive(args []string) error {
	fs := flag.NewFlagSet("voice-active", flag.ContinueOnError)
	cf := addConfigFlags(fs)
	if err := fs.Parse(args); err != nil {
		return exitError(2)
	}
	cfg, err := cf.loadWithSecrets()
	if err != nil {
		return err
	}
	if !(children.Config{Vars: cfg.Env}).Bundled(spec.LiveKit) {
		fmt.Println(0)
		return nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	client := &http.Client{Timeout: 10 * time.Second}
	n, err := jedivoice.Participants(ctx, client, spec.URL(spec.PortLiveKit), cfg.Env["LIVEKIT_API_KEY"], cfg.Env["LIVEKIT_API_SECRET"], time.Now())
	if err != nil {
		return fmt.Errorf("counting the people in a call: %w", err)
	}
	fmt.Println(n)
	return nil
}
