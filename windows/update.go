//go:build windows

package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"golang.org/x/sys/windows"
)

// 自動アップデート。公開版に置いた version.json と、いま動いている EXE の中身を比べ、違えば取り込む。
// 動いている EXE は上書きできないが、名前は変えられるので、どかしてから新しい方を同じ場所に置く。
// 使われるのは次に開いたときから。どこかで失敗したら、何も変えずに次の機会を待つ。

const maxExe = 64 << 20

// 入れ替えの途中で終わらないようにする
var swapping sync.Mutex

func source() string {
	if v := os.Getenv("FIVE_ODYSSEY_UPDATE"); strings.HasPrefix(v, "http://127.0.0.1:") { // 自動の確認で使う。このパソコンの中だけ
		return v
	}
	return home + "download/"
}

// keepUpdated は、開いた少し後と、開いたままなら3時間ごとに確かめる
func keepUpdated(data string, done func()) {
	exe, err := os.Executable()
	if err != nil {
		return
	}
	old := filepath.Join(data, "old")
	os.RemoveAll(old)
	os.Remove(exe + ".old")
	os.Remove(exe + ".new")
	have := ""
	if b, err := os.ReadFile(exe); err == nil {
		have = sum(b)
	}
	for wait := 5 * time.Second; ; wait = 3 * time.Hour {
		time.Sleep(wait)
		if got, err := update(exe, old, have); err == nil && got != have {
			have = got
			done()
		}
	}
}

func sum(b []byte) string { h := sha256.Sum256(b); return hex.EncodeToString(h[:]) }

func fetch(url string, max int64) ([]byte, error) {
	c := http.Client{Timeout: 10 * time.Minute}
	q, err := http.NewRequest("GET", url, nil)
	if err != nil {
		return nil, err
	}
	q.Header.Set("Cache-Control", "no-cache")
	r, err := c.Do(q)
	if err != nil {
		return nil, err
	}
	defer r.Body.Close()
	if r.StatusCode != 200 {
		return nil, errors.New(r.Status)
	}
	b, err := io.ReadAll(io.LimitReader(r.Body, max+1))
	if err == nil && int64(len(b)) > max {
		err = errors.New("大きすぎます")
	}
	return b, err
}

func update(exe, old, have string) (string, error) {
	b, err := fetch(source()+"version.json", 4096)
	if err != nil {
		return have, err
	}
	var v struct {
		SHA256 string `json:"sha256"`
	}
	if err := json.Unmarshal(b, &v); err != nil || len(v.SHA256) != 64 {
		return have, errors.New("version.json が読めません")
	}
	if v.SHA256 == have {
		return have, nil
	}
	if b, err = fetch(source()+"FiveOdyssey.exe", maxExe); err != nil {
		return have, err
	}
	if sum(b) != v.SHA256 || !bytes.HasPrefix(b, []byte("MZ")) { // 途中で切れた、または公開の入れ替え中
		return have, errors.New("中身が合いません")
	}
	next := exe + ".new"
	if err := os.WriteFile(next, b, 0o755); err != nil {
		os.Remove(next)
		return have, err
	}
	swapping.Lock()
	defer swapping.Unlock()
	os.MkdirAll(old, 0o755)
	away := filepath.Join(old, v.SHA256[:12]+".exe")
	if err := os.Rename(exe, away); err != nil { // 別のドライブなら、となりに置いて隠す
		away = exe + ".old"
		os.Remove(away)
		if err := os.Rename(exe, away); err != nil {
			os.Remove(next)
			return have, err
		}
		windows.SetFileAttributes(w(away), windows.FILE_ATTRIBUTE_HIDDEN)
	}
	if err := os.Rename(next, exe); err != nil {
		os.Rename(away, exe)
		os.Remove(next)
		return have, err
	}
	return v.SHA256, nil
}
