//go:build windows

// ファイブ・オデッセイの Windows 版。ゲームの画面を、Windows に入っている WebView2 の窓に出す。
// ネットにつながるときは公開版を開くので、いつも新しい（EXE も update.go が自動で新しくする）。つながらないときは、前に保存された版か、
// この EXE の後ろに付いているゲーム一式（scripts/exe.ts が付ける zip）で遊べる。
package main

import (
	"archive/zip"
	"fmt"
	"hash/crc32"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"syscall"
	"unsafe"

	"github.com/wailsapp/go-webview2/pkg/edge"
	"github.com/wailsapp/go-webview2/webviewloader"
	"golang.org/x/sys/windows"
)

const (
	host  = "five-odyssey.qoootonic.workers.dev"
	home  = "https://" + host + "/"
	title = "ファイブ・オデッセイ"
	class = "FiveOdysseyWindow"

	wmDestroy, wmMove, wmSize, wmSetFocus, wmClose, wmTimer, wmMoving, wmDpiChanged = 0x2, 0x3, 0x5, 0x7, 0x10, 0x113, 0x216, 0x2E0

	timerQuit, timerSlow = 1, 2
	wmUpdated            = 0x8001 // 新しい EXE に入れ替わった
)

var (
	user32                        = windows.NewLazySystemDLL("user32.dll")
	gdi32                         = windows.NewLazySystemDLL("gdi32.dll")
	call                          = func(name string, a ...uintptr) uintptr { r, _, _ := user32.NewProc(name).Call(a...); return r }
	hwnd                          uintptr
	web                           *edge.Chromium
	ready, loaded, local, closing bool
	full                          bool
	oldStyle                      uintptr
	oldPlace                      placement
)

type point struct{ x, y int32 }
type rect struct{ l, t, r, b int32 }
type placement struct {
	size, flags, show uint32
	min, max          point
	normal            rect
}
type monitorInfo struct {
	size      uint32
	mon, work rect
	flags     uint32
}
type wndClass struct {
	size, style               uint32
	proc                      uintptr
	clsExtra, wndExtra        int32
	inst, icon, cursor, brush uintptr
	menu, name                *uint16
	iconSm                    uintptr
}
type message struct {
	hwnd    uintptr
	msg     uint32
	w, l    uintptr
	time    uint32
	pt      point
	private uint32
}

func w(s string) *uint16   { p, _ := windows.UTF16PtrFromString(s); return p }
func ptr(s string) uintptr { return uintptr(unsafe.Pointer(w(s))) }
func tell(s string)        { windows.MessageBox(windows.HWND(hwnd), w(s), w(title), windows.MB_ICONWARNING) }

func main() {
	runtime.LockOSThread()
	// 二つ目を開いたら、前の窓を出す
	if _, err := windows.CreateMutex(nil, false, w("FiveOdysseyRunning")); err == windows.ERROR_ALREADY_EXISTS {
		if h := call("FindWindowW", ptr(class), 0); h != 0 {
			if call("IsIconic", h) != 0 {
				call("ShowWindow", h, 9)
			}
			call("SetForegroundWindow", h)
			return
		}
	}
	if v, err := webviewloader.GetAvailableCoreWebView2BrowserVersionString(""); err != nil || v == "" {
		tell("このゲームを動かすには、Microsoft の「WebView2 ランタイム」が必要です。\n\nMicrosoft のサイトから入れて、もう一度開いてください。\nすぐに遊ぶなら、ブラウザで次のページを開いてください。\n" + home)
		return
	}
	data := filepath.Join(os.Getenv("LOCALAPPDATA"), "FiveOdyssey")
	window()
	web = edge.NewChromium()
	web.DataPath = data
	web.AdditionalBrowserArgs = []string{"--autoplay-policy=no-user-gesture-required"}
	if v := os.Getenv("FIVE_ODYSSEY_ARGS"); v != "" { // 自動の確認で使う（WebView2 の決まった名前は、部品が先に空にする）
		web.AdditionalBrowserArgs = append(web.AdditionalBrowserArgs, v)
	}
	web.SetErrorCallback(func(err error) { tell("画面を開けませんでした。\n" + err.Error()) })
	web.AcceleratorKeyCallback = key
	web.NavigationCompletedCallback = func(_ *edge.ICoreWebView2, a *edge.ICoreWebView2NavigationCompletedEventArgs) {
		if loaded {
			return
		}
		if succeeded(a) {
			show()
		} else {
			fallback(data)
		}
	}
	web.ProcessFailedCallback = func(_ *edge.ICoreWebView2, a *edge.ICoreWebView2ProcessFailedEventArgs) {
		if k, _ := a.GetProcessFailedKind(); k <= edge.COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED { // 画面の部品ごと止まった
			tell("ゲームが止まりました。もう一度開いてください。")
			os.Exit(1)
		}
	}
	if !web.Embed(hwnd) {
		return
	}
	ready = true
	if c := web.GetController().GetICoreWebView2Controller3(); c != nil {
		c.PutShouldDetectMonitorScaleChanges(true)
	}
	if s, err := web.GetSettings(); err == nil {
		s.PutIsBuiltInErrorPageEnabled(false)
		s.PutAreDefaultContextMenusEnabled(false)
		s.PutAreBrowserAcceleratorKeysEnabled(false)
		s.PutIsStatusBarEnabled(false)
		s.PutIsZoomControlEnabled(false)
	}
	web.SetBackgroundColour(10, 23, 64, 255)
	web.Init("window.fiveExe=true")
	web.Resize()
	web.Hide()
	call("SetTimer", hwnd, timerSlow, 10000, 0)
	web.Navigate(home)
	go keepUpdated(data, func() { call("PostMessageW", hwnd, wmUpdated, 0, 0) })
	var m message
	for int32(call("GetMessageW", uintptr(unsafe.Pointer(&m)), 0, 0, 0)) > 0 {
		call("TranslateMessage", uintptr(unsafe.Pointer(&m)))
		call("DispatchMessageW", uintptr(unsafe.Pointer(&m)))
	}
	swapping.Lock()
}

func show() {
	loaded = true
	call("KillTimer", hwnd, timerSlow)
	web.Show()
	web.Focus()
}

// succeeded はページを開けたか（部品に読む関数がないので、COM の表の4番目を直接呼ぶ）
func succeeded(a *edge.ICoreWebView2NavigationCompletedEventArgs) bool {
	var ok int32
	table := *(**[6]uintptr)(unsafe.Pointer(a))
	syscall.SyscallN(table[3], uintptr(unsafe.Pointer(a)), uintptr(unsafe.Pointer(&ok)))
	return ok != 0
}

// fallback は、ネットにつながらないときに、中に入っているゲームを同じ住所で開く（記録も同じ場所に残る）
func fallback(data string) {
	call("KillTimer", hwnd, timerSlow)
	if local {
		tell("ゲームを開けませんでした。もう一度開いてください。")
		os.Exit(1)
	}
	local = true
	dir, err := unpack(data)
	if err == nil {
		if v := web.GetICoreWebView2_3(); v == nil {
			err = fmt.Errorf("WebView2 が古すぎます")
		} else {
			err = v.SetVirtualHostNameToFolderMapping(host, dir, edge.COREWEBVIEW2_HOST_RESOURCE_ACCESS_KIND_DENY_CORS)
		}
	}
	if err != nil {
		tell("ゲームを開けませんでした。ネットにつないで、もう一度開いてください。\n" + err.Error())
		os.Exit(1)
	}
	web.Navigate(home + "index.html")
}

// unpack は、EXE の後ろのゲーム一式を取り出す。同じ中身がもうあれば、そのまま使う
func unpack(data string) (string, error) {
	exe, err := os.Executable()
	if err != nil {
		return "", err
	}
	z, err := zip.OpenReader(exe)
	if err != nil {
		return "", err
	}
	defer z.Close()
	sum := crc32.NewIEEE()
	for _, f := range z.File {
		fmt.Fprintln(sum, f.Name, f.CRC32)
	}
	root := filepath.Join(data, "game")
	dir := filepath.Join(root, fmt.Sprintf("%08x", sum.Sum32()))
	if _, err := os.Stat(filepath.Join(dir, "index.html")); err == nil {
		return dir, nil
	}
	os.RemoveAll(root) // 前の版の写し
	tmp := dir + ".part"
	for _, f := range z.File {
		if !filepath.IsLocal(f.Name) {
			return "", fmt.Errorf("中身が壊れています")
		}
		if err := extract(f, filepath.Join(tmp, f.Name)); err != nil {
			return "", err
		}
	}
	return dir, os.Rename(tmp, dir)
}

func extract(f *zip.File, to string) error {
	if err := os.MkdirAll(filepath.Dir(to), 0o755); err != nil {
		return err
	}
	r, err := f.Open()
	if err != nil {
		return err
	}
	defer r.Close()
	o, err := os.Create(to)
	if err != nil {
		return err
	}
	if _, err = io.Copy(o, r); err != nil {
		o.Close()
		return err
	}
	return o.Close()
}

func window() {
	var inst windows.Handle
	windows.GetModuleHandleEx(0, nil, &inst)
	brush, _, _ := gdi32.NewProc("CreateSolidBrush").Call(0x40170A)
	icon := call("LoadImageW", uintptr(inst), 1, 1, 0, 0, 0x8040)
	c := wndClass{proc: windows.NewCallback(proc), inst: uintptr(inst), icon: icon, iconSm: icon, cursor: call("LoadCursorW", 0, 32512), brush: brush, name: w(class)}
	c.size = uint32(unsafe.Sizeof(c))
	call("RegisterClassExW", uintptr(unsafe.Pointer(&c)))
	// 画面の8割ほどの、16:9 の窓を真ん中に出す
	var a rect
	call("SystemParametersInfoW", 0x30, 0, uintptr(unsafe.Pointer(&a)), 0)
	aw, ah := a.r-a.l, a.b-a.t
	ww, wh := aw*8/10, aw*8/10*9/16
	if wh > ah*85/100 {
		wh = ah * 85 / 100
		ww = wh * 16 / 9
	}
	hwnd = call("CreateWindowExW", 0, ptr(class), ptr(title), 0x00CF0000, uintptr(a.l+(aw-ww)/2), uintptr(a.t+(ah-wh)/2), uintptr(ww), uintptr(wh), 0, 0, uintptr(inst), 0)
	call("ShowWindow", hwnd, 1)
	call("UpdateWindow", hwnd)
}

func proc(h, m, wp, lp uintptr) uintptr {
	switch m {
	case wmSize:
		if ready && wp != 1 {
			web.Resize()
		}
		if ready && loaded && !closing {
			if wp == 1 { // 小さくしたら、ゲームを一時停止にして音も止める
				web.Hide()
			} else {
				web.Show()
			}
		}
	case wmMove, wmMoving:
		if ready {
			web.NotifyParentWindowPositionChanged()
		}
	case wmSetFocus:
		if ready && loaded {
			web.Focus()
		}
	case wmDpiChanged:
		r := *(**rect)(unsafe.Pointer(&lp))
		call("SetWindowPos", h, 0, uintptr(r.l), uintptr(r.t), uintptr(r.r-r.l), uintptr(r.b-r.t), 0x14)
		return 0
	case wmUpdated:
		if loaded {
			web.Eval("window.fiveUpdated=true;window.dispatchEvent(new Event('five-updated'))")
		}
		return 0
	case wmClose:
		// 途中の試合を保存する間を取ってから閉じる
		if !closing && ready {
			closing = true
			web.Hide()
			call("ShowWindow", h, 0)
			call("SetTimer", h, timerQuit, 600, 0)
		} else if !ready {
			os.Exit(0)
		}
		return 0
	case wmTimer:
		if wp == timerQuit {
			call("DestroyWindow", h)
		} else if wp == timerSlow && !loaded && !local {
			fallback(web.DataPath)
		}
		return 0
	case wmDestroy:
		call("PostQuitMessage", 0)
		return 0
	}
	return call("DefWindowProcW", h, m, wp, lp)
}

// key は F11 と Alt+Enter で全画面にする
func key(vk uint) bool {
	if vk == 0x7A || (vk == 0x0D && int16(call("GetKeyState", 0x12)) < 0) {
		fullscreen()
		return true
	}
	return false
}

var styleIndex = ^uintptr(15) // GWL_STYLE = -16

func fullscreen() {
	if !full {
		oldStyle = call("GetWindowLongPtrW", hwnd, styleIndex)
		oldPlace.size = uint32(unsafe.Sizeof(oldPlace))
		call("GetWindowPlacement", hwnd, uintptr(unsafe.Pointer(&oldPlace)))
		mi := monitorInfo{}
		mi.size = uint32(unsafe.Sizeof(mi))
		call("GetMonitorInfoW", call("MonitorFromWindow", hwnd, 2), uintptr(unsafe.Pointer(&mi)))
		full = true
		call("SetWindowLongPtrW", hwnd, styleIndex, oldStyle&^0x00CF0000)
		call("SetWindowPos", hwnd, 0, uintptr(mi.mon.l), uintptr(mi.mon.t), uintptr(mi.mon.r-mi.mon.l), uintptr(mi.mon.b-mi.mon.t), 0x220)
	} else {
		full = false
		call("SetWindowLongPtrW", hwnd, styleIndex, oldStyle)
		call("SetWindowPlacement", hwnd, uintptr(unsafe.Pointer(&oldPlace)))
		call("SetWindowPos", hwnd, 0, 0, 0, 0, 0, 0x227)
	}
}
