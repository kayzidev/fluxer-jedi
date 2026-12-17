// SPDX-License-Identifier: AGPL-3.0-or-later

// Package jedivoice tells whether someone is in a call on the bundled LiveKit,
// so a Fluxer Jedi deployment can wait instead of cutting the call.
package jedivoice

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

const listRoomsPath = "/twirp/livekit.RoomService/ListRooms"

// Participants returns how many people are connected to the LiveKit server at
// baseURL, summed over every room.
func Participants(ctx context.Context, client *http.Client, baseURL, apiKey, apiSecret string, now time.Time) (int, error) {
	if apiKey == "" || apiSecret == "" {
		return 0, errors.New("the LiveKit API key or secret is missing")
	}
	token, err := roomListToken(apiKey, apiSecret, now)
	if err != nil {
		return 0, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(baseURL, "/")+listRoomsPath, bytes.NewReader([]byte("{}")))
	if err != nil {
		return 0, err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Content-Type", "application/json")
	res, err := client.Do(req)
	if err != nil {
		return 0, err
	}
	defer res.Body.Close()
	body, err := io.ReadAll(io.LimitReader(res.Body, 8<<20))
	if err != nil {
		return 0, err
	}
	if res.StatusCode != http.StatusOK {
		return 0, fmt.Errorf("LiveKit refused the room list with %s", res.Status)
	}
	return countParticipants(body)
}

// Twirp emits proto field names by default; accept the camel-case form too.
type room struct {
	NumParticipants      *int `json:"num_participants"`
	NumParticipantsCamel *int `json:"numParticipants"`
}

func countParticipants(body []byte) (int, error) {
	var out struct {
		Rooms []room `json:"rooms"`
	}
	if err := json.Unmarshal(body, &out); err != nil {
		return 0, fmt.Errorf("LiveKit sent an unreadable room list: %w", err)
	}
	total := 0
	for _, r := range out.Rooms {
		switch {
		case r.NumParticipants != nil:
			total += *r.NumParticipants
		case r.NumParticipantsCamel != nil:
			total += *r.NumParticipantsCamel
		}
	}
	return total, nil
}

// roomListToken signs a short-lived LiveKit access token that may only list rooms.
func roomListToken(apiKey, apiSecret string, now time.Time) (string, error) {
	header, err := json.Marshal(map[string]string{"alg": "HS256", "typ": "JWT"})
	if err != nil {
		return "", err
	}
	claims, err := json.Marshal(map[string]any{
		"iss":   apiKey,
		"nbf":   now.Add(-10 * time.Second).Unix(),
		"exp":   now.Add(time.Minute).Unix(),
		"video": map[string]bool{"roomList": true},
	})
	if err != nil {
		return "", err
	}
	enc := base64.RawURLEncoding
	signed := enc.EncodeToString(header) + "." + enc.EncodeToString(claims)
	mac := hmac.New(sha256.New, []byte(apiSecret))
	mac.Write([]byte(signed))
	return signed + "." + enc.EncodeToString(mac.Sum(nil)), nil
}
