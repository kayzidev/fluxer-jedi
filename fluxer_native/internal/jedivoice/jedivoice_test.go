// SPDX-License-Identifier: AGPL-3.0-or-later

package jedivoice

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestParticipantsSumsEveryRoomWithASignedRoomListToken(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.URL.Path != listRoomsPath {
			t.Errorf("unexpected request %s %s", r.Method, r.URL.Path)
		}
		body, _ := io.ReadAll(r.Body)
		if string(body) != "{}" {
			t.Errorf("body = %q", body)
		}
		token := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
		parts := strings.Split(token, ".")
		if len(parts) != 3 {
			t.Fatalf("token %q is not a JWT", token)
		}
		mac := hmac.New(sha256.New, []byte("secret"))
		mac.Write([]byte(parts[0] + "." + parts[1]))
		if base64.RawURLEncoding.EncodeToString(mac.Sum(nil)) != parts[2] {
			t.Error("token signature does not match the API secret")
		}
		raw, _ := base64.RawURLEncoding.DecodeString(parts[1])
		var claims struct {
			Iss   string          `json:"iss"`
			Exp   int64           `json:"exp"`
			Video map[string]bool `json:"video"`
		}
		if err := json.Unmarshal(raw, &claims); err != nil {
			t.Fatal(err)
		}
		if claims.Iss != "fluxer" || !claims.Video["roomList"] || len(claims.Video) != 1 || claims.Exp <= now.Unix() {
			t.Errorf("claims = %+v", claims)
		}
		_, _ = io.WriteString(w, `{"rooms":[{"name":"a","num_participants":2},{"name":"b","num_participants":0},{"name":"c","numParticipants":1}]}`)
	}))
	defer srv.Close()
	n, err := Participants(context.Background(), srv.Client(), srv.URL+"/", "fluxer", "secret", now)
	if err != nil {
		t.Fatal(err)
	}
	if n != 3 {
		t.Fatalf("participants = %d, want 3", n)
	}
}

func TestParticipantsIsZeroWithoutRooms(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = io.WriteString(w, `{"rooms":[]}`)
	}))
	defer srv.Close()
	n, err := Participants(context.Background(), srv.Client(), srv.URL, "fluxer", "secret", time.Now())
	if err != nil || n != 0 {
		t.Fatalf("participants = %d, %v", n, err)
	}
}

func TestParticipantsFailsWhenLiveKitRefuses(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
	}))
	defer srv.Close()
	if _, err := Participants(context.Background(), srv.Client(), srv.URL, "fluxer", "secret", time.Now()); err == nil {
		t.Fatal("expected an error")
	}
	if _, err := Participants(context.Background(), srv.Client(), srv.URL, "", "", time.Now()); err == nil {
		t.Fatal("expected an error without credentials")
	}
}
