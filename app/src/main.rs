//! 貓咪游標（macOS）：一層蓋住整個桌面的透明視窗，貓在上面追著系統滑鼠跑。
//! 滑鼠用 NSEvent 查位置；打字只看「系統累計按鍵次數」，不讀也讀不到按了什麼鍵，所以不需要任何授權。

use std::cell::{Cell, OnceCell};
use std::ffi::{c_char, c_void, CStr};
use std::hash::{DefaultHasher, Hash, Hasher};
use std::ptr::NonNull;

use block2::RcBlock;
use objc2::rc::Retained;
use objc2::runtime::{AnyObject, ProtocolObject};
use objc2::{define_class, msg_send, sel, AnyThread, DefinedClass, MainThreadMarker, MainThreadOnly};
use objc2_app_kit::*;
use objc2_foundation::*;
use objc2_web_kit::*;

const PAGE: &str = include_str!("../ui/overlay.html");
const ENGINE: &str = include_str!("../../cat-cursor.js");
const SOUNDS: &str = include_str!("../../cat-sounds.js");
const TOYS: &str = include_str!("../../cat-toys.js");
const PLAY: [(&str, &str); 3] = [("ball", "毛線球"), ("tower", "積木塔"), ("mouse", "老鼠車")]; // 選單 tag 20 起
const TRAY: &[u8] = include_bytes!("../ui/tray.png");
const CATS: [(&str, &str); 6] = [("black", "黑貓"), ("tuxedo", "賓士貓"), ("orange", "橘貓"), ("ermine", "白鼬"), ("ferret", "雪貂"), ("pangolin", "穿山甲")];

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGEventSourceCounterForEventType(state: i32, kind: u32) -> u32;
    fn CGMainDisplayID() -> u32;
    fn CGDisplayHideCursor(display: u32) -> i32;
    fn CGDisplayShowCursor(display: u32) -> i32;
}
#[link(name = "ServiceManagement", kind = "framework")]
extern "C" {}
extern "C" {
    fn dlsym(handle: *mut c_void, name: *const c_char) -> *mut c_void;
}

/// 藏起或還原系統滑鼠。背景程式要先開一個系統內部的權限才藏得起來；只在這一瞬間開，
/// 做完立刻關掉，才不會影響其他程式的滑鼠樣式。找不到這個功能就不藏，系統滑鼠照常顯示。
fn hide_cursor(hide: bool) -> bool {
    unsafe {
        let find = |n: &CStr| dlsym(-2isize as *mut c_void, n.as_ptr());
        let (a, b) = (find(c"CGSMainConnectionID"), find(c"CGSSetConnectionProperty"));
        if a.is_null() || b.is_null() { return false }
        let main: extern "C" fn() -> i32 = std::mem::transmute(a);
        let set: extern "C" fn(i32, i32, *const NSString, *const NSNumber) -> i32 = std::mem::transmute(b);
        let (id, name) = (main(), key("SetsCursorInBackground"));
        let allow = |on: bool| set(id, id, &*name, &*NSNumber::new_bool(on)) == 0;
        if !allow(true) { return false }
        let done = if hide { CGDisplayHideCursor(CGMainDisplayID()) } else { CGDisplayShowCursor(CGMainDisplayID()) } == 0;
        allow(false);
        done
    }
}

/// 其他程式是不是正在出聲。只問系統「誰開著聲音輸出」，不會錄音，也不需要授權
mod audio {
    use super::*;
    #[repr(C)]
    struct Address { selector: u32, scope: u32, element: u32 }
    #[link(name = "CoreAudio", kind = "framework")]
    extern "C" {
        fn AudioObjectGetPropertyDataSize(id: u32, a: *const Address, n: u32, q: *const c_void, size: *mut u32) -> i32;
        fn AudioObjectGetPropertyData(id: u32, a: *const Address, n: u32, q: *const c_void, size: *mut u32, out: *mut c_void) -> i32;
    }
    fn at(name: &[u8; 4]) -> Address { Address { selector: u32::from_be_bytes(*name), scope: u32::from_be_bytes(*b"glob"), element: 0 } }
    fn number(id: u32, name: &[u8; 4]) -> u32 {
        let (mut v, mut n) = (0u32, 4u32);
        let ok = unsafe { AudioObjectGetPropertyData(id, &at(name), 0, std::ptr::null(), &mut n, (&mut v as *mut u32).cast()) } == 0;
        if ok { v } else { 0 }
    }
    fn bundle(id: u32) -> String {
        let (mut p, mut n) = (std::ptr::null_mut::<NSString>(), 8u32);
        unsafe {
            AudioObjectGetPropertyData(id, &at(b"pbid"), 0, std::ptr::null(), &mut n, (&mut p as *mut *mut NSString).cast());
            Retained::from_raw(p).map(|s| s.to_string()).unwrap_or_default()
        }
    }
    /// 貓自己的聲音是由系統的網頁程序播的，要查出它是替誰工作
    fn owner(pid: i32) -> i32 {
        unsafe {
            let f = dlsym(-2isize as *mut c_void, c"responsibility_get_pid_responsible_for_pid".as_ptr());
            if f.is_null() { return pid }
            std::mem::transmute::<*mut c_void, extern "C" fn(i32) -> i32>(f)(pid)
        }
    }
    pub fn others_playing() -> bool {
        let (a, mut n) = (at(b"prs#"), 0u32);
        if unsafe { AudioObjectGetPropertyDataSize(1, &a, 0, std::ptr::null(), &mut n) } != 0 { return false }
        let mut ids = vec![0u32; n as usize / 4];
        if unsafe { AudioObjectGetPropertyData(1, &a, 0, std::ptr::null(), &mut n, ids.as_mut_ptr().cast()) } != 0 { return false }
        ids.truncate(n as usize / 4);
        let me = owner(std::process::id() as i32);
        ids.into_iter().any(|id| {
            if number(id, b"piro") == 0 { return false }
            let pid = number(id, b"ppid") as i32;
            if owner(pid) == me { return false }
            let name = bundle(id);
            // LINE 平常就一直開著聲音輸出，沒在播也一樣；連麥克風也在用（通話中）才算
            let on = !(name.starts_with("LINE.") || name.starts_with("jp.naver.line")) || number(id, b"piri") != 0;
            if debug() { eprintln!("audio {name} pid={pid} counts={on}"); }
            on
        })
    }
}

/// 開機時自動打開（系統設定 → 一般 → 登入項目）
mod login {
    use super::*;
    fn service() -> Option<Retained<AnyObject>> {
        let class = objc2::runtime::AnyClass::get(c"SMAppService")?;
        unsafe { msg_send![class, mainAppService] }
    }
    pub fn status() -> isize { service().map_or(-1, |s| unsafe { msg_send![&*s, status] }) } // 1 已開啟、2 等使用者同意
    pub fn set(on: bool) -> bool {
        let Some(s) = service() else { return false };
        let none = std::ptr::null_mut::<*mut NSError>();
        unsafe { if on { msg_send![&*s, registerAndReturnError: none] } else { msg_send![&*s, unregisterAndReturnError: none] } }
    }
    pub fn open_settings() {
        if let Some(class) = objc2::runtime::AnyClass::get(c"SMAppService") { let _: () = unsafe { msg_send![class, openSystemSettingsLoginItems] }; }
    }
}
/// 這個視窗所在的螢幕，現在是不是停在全螢幕的 app（macOS 會替它開一個獨立的空間）
fn full_screen(window: isize) -> bool {
    use std::sync::OnceLock;
    type Fns = (extern "C" fn() -> i32, extern "C" fn(i32, u32) -> *mut NSString, extern "C" fn(i32, *const NSString) -> u64, extern "C" fn(i32, u64) -> i32);
    static FNS: OnceLock<Option<Fns>> = OnceLock::new();
    let find = |s: &std::ffi::CStr| unsafe { dlsym(-2isize as *mut c_void, s.as_ptr()) };
    let Some((conn, display, space, kind)) = FNS.get_or_init(|| {
        let (a, b, c, d) = (find(c"CGSMainConnectionID"), find(c"CGSCopyManagedDisplayForWindow"), find(c"CGSManagedDisplayGetCurrentSpace"), find(c"CGSSpaceGetType"));
        if a.is_null() || b.is_null() || c.is_null() || d.is_null() { if debug() { eprintln!("error: no space functions"); } return None }
        Some(unsafe { (std::mem::transmute::<*mut c_void, _>(a), std::mem::transmute::<*mut c_void, _>(b), std::mem::transmute::<*mut c_void, _>(c), std::mem::transmute::<*mut c_void, _>(d)) })
    }) else { return false };
    let cid = conn();
    let Some(id) = (unsafe { Retained::from_raw(display(cid, window as u32)) }) else { return false };
    kind(cid, space(cid, &*id)) == 4 // 0 是一般桌面，4 是全螢幕
}
/// 系統滑鼠現在看不看得到（不管是誰藏的）。查不到就當作看得到
fn cursor_visible() -> bool {
    use std::sync::OnceLock;
    static SEE: OnceLock<Option<extern "C" fn() -> i32>> = OnceLock::new();
    let f = SEE.get_or_init(|| { let p = unsafe { dlsym(-2isize as *mut c_void, c"CGCursorIsVisible".as_ptr()) }; (!p.is_null()).then(|| unsafe { std::mem::transmute::<*mut c_void, extern "C" fn() -> i32>(p) }) });
    f.is_none_or(|f| f() != 0)
}
/// 系統滑鼠圖的編號，換圖就會變；查編號比把整張圖拿來比便宜一千倍以上。沒有這個功能時傳回 None
fn cursor_seed() -> Option<i32> {
    use std::sync::OnceLock;
    static SEED: OnceLock<Option<extern "C" fn() -> i32>> = OnceLock::new();
    let f = SEED.get_or_init(|| { let p = unsafe { dlsym(-2isize as *mut c_void, c"CGSCurrentCursorSeed".as_ptr()) }; (!p.is_null()).then(|| unsafe { std::mem::transmute::<*mut c_void, extern "C" fn() -> i32>(p) }) });
    f.map(|f| f())
}
/// 登入後總共按了幾次鍵（只有次數）
fn key_count() -> u32 {
    unsafe { CGEventSourceCounterForEventType(0, 10) }
}

#[derive(Default)]
struct Ivars {
    panel: OnceCell<Retained<NSPanel>>,
    web: OnceCell<Retained<WKWebView>>,
    status: OnceCell<Retained<NSStatusItem>>,
    menu: OnceCell<Retained<NSMenu>>,
    frame: Cell<NSRect>,
    ready: Cell<bool>,
    hidden: Cell<bool>,
    mouse: Cell<(f64, f64)>,
    held: Cell<usize>,
    keys: Cell<u32>,
    want_hide: Cell<u32>, // 還能藏幾格；網頁會一直續，斷了就自動還原
    is_hidden: Cell<bool>,
    again: Cell<u32>, // 還回去之後再補還幾格，避免某一次沒生效
    gone: Cell<u32>, // 滑鼠在動、我們沒藏，卻看不到，連續幾格了
    locked: Cell<bool>,
    cursor: Cell<u64>,
    seed: Cell<Option<i32>>,
    beat: Cell<u32>,
    flick: Cell<bool>,
    stay: Cell<bool>,
    timer: OnceCell<Retained<NSTimer>>,
    gap: Cell<u32>,   // 這次隔了幾格（一格 1/60 秒）才看一次
    quiet: Cell<u32>, // 滑鼠和鍵盤安靜了幾格
    look: Cell<u32>,
    hot: Cell<bool>,
    desk: Cell<bool>, // 網頁以為現在是不是桌面
    snoring: Cell<u32>, // 呼嚕還剩幾格；這段時間背景有聲音就停
}

define_class!(
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[name = "CatCursorApp"]
    #[ivars = Ivars]
    struct App;

    unsafe impl NSObjectProtocol for App {}

    unsafe impl NSApplicationDelegate for App {
        #[unsafe(method(applicationDidFinishLaunching:))]
        fn launched(&self, _: &NSNotification) {
            self.build();
        }
    }

    unsafe impl WKScriptMessageHandler for App {
        #[unsafe(method(userContentController:didReceiveScriptMessage:))]
        fn message(&self, _: &WKUserContentController, msg: &WKScriptMessage) {
            let body = unsafe { msg.body() };
            let Ok(text) = body.downcast::<NSString>() else { return };
            match text.to_string().as_str() {
                "ready" => { self.ivars().desk.set(true); self.ivars().ready.set(true) },
                "hide" => { self.ivars().want_hide.set(60); self.pointer(); }
                "show" => { self.ivars().want_hide.set(0); self.pointer(); }
                "snore" => if !self.ivars().hidden.get() && !self.ivars().locked.get() && !audio::others_playing() {
                    self.ivars().snoring.set(360);
                    self.js("I.snore()");
                },
                "stay" => self.ivars().stay.set(true), // 自由活動：滑鼠去別的螢幕時，動物留在原地
                "follow" => self.ivars().stay.set(false),
                "hot" => { self.ivars().hot.set(true); self.panel().setIgnoresMouseEvents(false) }, // 滑鼠在毛線球上：接住點擊
                "cold" => { self.ivars().hot.set(false); self.panel().setIgnoresMouseEvents(true) },
                other => if debug() { eprintln!("{other}") },
            }
        }
    }

    unsafe impl WKNavigationDelegate for App {
        #[unsafe(method(webViewWebContentProcessDidTerminate:))]
        fn crashed(&self, _: &WKWebView) { self.restart(); } // 貓那層掛了

        #[unsafe(method(webView:decidePolicyForNavigationAction:decisionHandler:))]
        fn navigate(&self, _: &WKWebView, action: &WKNavigationAction, answer: &block2::Block<dyn Fn(WKNavigationActionPolicy)>) {
            // 貓的頁面是直接塞進去的，沒有網址；一般的重新整理會變空白，所以改成自己重新載入
            let reload = unsafe { action.navigationType() } == WKNavigationType::Reload;
            answer.call((if reload { WKNavigationActionPolicy::Cancel } else { WKNavigationActionPolicy::Allow },));
            if reload { self.restart(); }
        }
    }

    impl App {
        #[unsafe(method(lock:))]
        fn lock(&self, _: &AnyObject) {
            self.ivars().locked.set(true);
            self.give_back();
        }
        #[unsafe(method(unlock:))]
        fn unlock(&self, _: &AnyObject) {
            self.ivars().locked.set(false);
            self.give_back();
        }
        /// 電腦睡醒、切換桌面、換螢幕：先把滑鼠還回去，貓還蓋著的話網頁馬上會再說
        #[unsafe(method(changed:))]
        fn changed(&self, _: &AnyObject) { self.give_back(); }
        #[unsafe(method(toggleLogin:))]
        fn toggle_login(&self, _: &AnyObject) {
            if login::status() == 2 { login::open_settings(); } else { login::set(login::status() != 1); }
            self.marks();
        }
        #[unsafe(method(tick:))]
        fn tick(&self, t: &NSTimer) {
            let iv = self.ivars();
            self.poll(iv.gap.get().max(1));
            // 沒人動滑鼠鍵盤就少看幾次；滑鼠一動 listen 會馬上叫醒
            let gap = if self.resting() { 15 } else if iv.quiet.get() > 60 && !iv.hot.get() { 6 } else { 1 }; // 正在接點擊時要盯緊，滑鼠一離開玩具就放行
            iv.gap.set(gap);
            if gap > 1 { t.setFireDate(&NSDate::dateWithTimeIntervalSinceNow(gap as f64 / 60.0)); }
        }
        #[unsafe(method(pickCat:))]
        fn pick_cat(&self, item: &NSMenuItem) {
            let id = CATS[item.tag().clamp(0, CATS.len() as isize - 1) as usize].0;
            set_text("cat", id);
            self.js(&format!("I.cat('{id}')"));
            self.marks();
        }
        #[unsafe(method(resize:))]
        fn resize(&self, slider: &NSSlider) {
            let v = slider.doubleValue();
            let v = if (v - 1.0).abs() < 0.04 { 1.0 } else { v }; // 靠近原本大小時吸住
            prefs().setDouble_forKey(v, &key("size"));
            self.js(&format!("I.size({v:.3})"));
        }
        #[unsafe(method(toggleLaser:))]
        fn toggle_laser(&self, _: &AnyObject) {
            let on = flip("laser");
            self.js(&format!("I.pointer('{}')", if on { "laser" } else { "mouse" }));
            self.marks();
        }
        #[unsafe(method(toggleFree:))]
        fn toggle_free(&self, _: &AnyObject) {
            let on = flip("free");
            self.js(&format!("I.free({on})"));
            self.marks();
        }
        #[unsafe(method(toggleHome:))]
        fn toggle_home(&self, _: &AnyObject) {
            flip("home");
            self.marks();
        }
        #[unsafe(method(togglePrivate:))]
        fn toggle_private(&self, _: &AnyObject) {
            flip("private");
            self.share();
            self.marks();
        }
        #[unsafe(method(toggleToy:))]
        fn toggle_toy(&self, item: &NSMenuItem) {
            let (k, _) = PLAY[(item.tag() - 20).clamp(0, PLAY.len() as isize - 1) as usize];
            self.toy(k, flip(k));
        }
        #[unsafe(method(allToys:))]
        fn all_toys(&self, _: &AnyObject) {
            let on = !PLAY.iter().any(|(k, _)| flag(k)); // 有任何一個在外面就全部收起來
            for (k, _) in PLAY { if flag(k) != on { flip(k); } self.toy(k, on); }
        }
        #[unsafe(method(toggleSound:))]
        fn toggle_sound(&self, _: &AnyObject) {
            let on = flip("sound");
            self.js(&format!("I.sound({on})"));
            self.marks();
        }
        #[unsafe(method(volume:))]
        fn volume(&self, slider: &NSSlider) {
            let (v, k) = (slider.doubleValue(), if slider.tag() == 0 { "hit" } else { "voice" });
            prefs().setDouble_forKey(v, &key(k));
            if !flag("sound") { flip("sound"); self.js("I.sound(true)"); self.marks(); } // 靜音時拉滑桿＝打開聲音
            self.js(&format!("I.volume('{k}',{v:.3})"));
        }
        #[unsafe(method(toggleHidden:))]
        fn toggle_hidden(&self, _: &AnyObject) {
            let hide = !self.ivars().hidden.get();
            self.ivars().hidden.set(hide);
            self.pointer();
            if hide { self.panel().orderOut(None) } else { self.panel().orderFrontRegardless() }
            self.marks();
        }
        #[unsafe(method(meow:))]
        fn meow(&self, _: &AnyObject) {
            self.js("I.meow()");
        }
    }
);

// ---------- 設定（存在使用者自己的偏好設定裡） ----------
fn key(k: &str) -> Retained<NSString> { NSString::from_str(k) }
fn prefs() -> Retained<NSUserDefaults> { NSUserDefaults::standardUserDefaults() }
fn set_text(k: &str, v: &str) { unsafe { prefs().setObject_forKey(Some(&key(v)), &key(k)) } }
fn debug() -> bool { std::env::var_os("CAT_DEBUG").is_some() } // CAT_DEBUG=1 時每秒印出貓的狀態
fn flag(k: &str) -> bool { prefs().boolForKey(&key(k)) }
fn flip(k: &str) -> bool { let v = !flag(k); prefs().setBool_forKey(v, &key(k)); v }
fn cat() -> String {
    let c = prefs().stringForKey(&key("cat")).map(|s| s.to_string()).unwrap_or_default();
    if CATS.iter().any(|x| x.0 == c) { c } else { "tuxedo".into() }
}
fn size() -> f64 { let v = prefs().doubleForKey(&key("size")); if v > 0.0 { v.clamp(0.4, 2.5) } else { 1.0 } }

impl App {
    fn new(mtm: MainThreadMarker) -> Retained<Self> {
        let this = Self::alloc(mtm).set_ivars(Ivars::default());
        unsafe { msg_send![super(this), init] }
    }
    /// 截圖、錄影、分享螢幕時拍不拍得到貓那層（包括玩具）；自己的螢幕上看起來都一樣
    fn share(&self) { self.panel().setSharingType(if flag("private") { NSWindowSharingType::None } else { NSWindowSharingType::ReadOnly }); }
    fn panel(&self) -> &NSPanel { self.ivars().panel.get().expect("panel") }
    fn js(&self, code: &str) {
        let iv = self.ivars();
        if let (true, Some(web)) = (iv.ready.get(), iv.web.get()) {
            unsafe { web.evaluateJavaScript_completionHandler(&NSString::from_str(code), None) }
        }
    }

    /// 滑鼠所在的螢幕：整個範圍，以及扣掉選單列和 Dock 之後可用的範圍（換算成網頁座標）
    fn screen(&self, p: NSPoint) -> Option<(NSRect, [f64; 4])> {
        let mtm = self.mtm();
        let all = NSScreen::screens(mtm);
        let inside = |f: &NSRect| p.x >= f.origin.x && p.x <= f.origin.x + f.size.width && p.y >= f.origin.y && p.y <= f.origin.y + f.size.height;
        let s = all.iter().find(|s| inside(&s.frame())).or_else(|| NSScreen::mainScreen(mtm))?;
        let (f, v) = (s.frame(), s.visibleFrame());
        let (left, top) = (v.origin.x - f.origin.x, f.origin.y + f.size.height - v.origin.y - v.size.height);
        Some((f, [left, top, left + v.size.width, top + v.size.height]))
    }

    fn build(&self) {
        let (mtm, iv) = (self.mtm(), self.ivars());
        let p = NSEvent::mouseLocation();
        let Some((frame, _)) = self.screen(p) else { return };

        let panel = NSPanel::initWithContentRect_styleMask_backing_defer(
            NSPanel::alloc(mtm), frame, NSWindowStyleMask::Borderless | NSWindowStyleMask::NonactivatingPanel, NSBackingStoreType::Buffered, false);
        unsafe { panel.setReleasedWhenClosed(false) };
        panel.setOpaque(false);
        panel.setBackgroundColor(Some(&NSColor::clearColor()));
        panel.setHasShadow(false);
        panel.setHidesOnDeactivate(false);
        panel.setIgnoresMouseEvents(true);
        panel.setLevel(1000); // 在選單和提示之上，貓畫的滑鼠才不會被它們蓋住
        panel.setCollectionBehavior(NSWindowCollectionBehavior::CanJoinAllSpaces | NSWindowCollectionBehavior::Stationary | NSWindowCollectionBehavior::FullScreenAuxiliary | NSWindowCollectionBehavior::IgnoresCycle);

        let config = unsafe { WKWebViewConfiguration::new(mtm) };
        unsafe {
            config.setMediaTypesRequiringUserActionForPlayback(WKAudiovisualMediaTypes::None);
            config.userContentController().addScriptMessageHandler_name(ProtocolObject::from_ref(self), &key("cat"));
        }
        let bounds = NSRect::new(NSPoint::new(0.0, 0.0), frame.size);
        let web = unsafe { WKWebView::initWithFrame_configuration(WKWebView::alloc(mtm), bounds, &config) };
        web.setAutoresizingMask(NSAutoresizingMaskOptions::ViewWidthSizable | NSAutoresizingMaskOptions::ViewHeightSizable);
        let _: () = unsafe { msg_send![&*web, setValue: &*NSNumber::new_bool(false), forKey: &*key("drawsBackground")] };
        unsafe { web.setNavigationDelegate(Some(ProtocolObject::from_ref(self))) };
        panel.setContentView(Some(&web));

        panel.orderFrontRegardless();

        iv.frame.set(frame);
        iv.keys.set(key_count());
        iv.panel.set(panel).ok();
        self.share();
        iv.web.set(web).ok();
        self.load();
        self.build_menu();
        self.listen();
        let center = NSDistributedNotificationCenter::defaultCenter();
        unsafe {
            center.addObserver_selector_name_object(self, sel!(lock:), Some(&key("com.apple.screenIsLocked")), None);
            center.addObserver_selector_name_object(self, sel!(unlock:), Some(&key("com.apple.screenIsUnlocked")), None);
            let space = NSWorkspace::sharedWorkspace().notificationCenter();
            space.addObserver_selector_name_object(self, sel!(changed:), Some(NSWorkspaceDidWakeNotification), None);
            space.addObserver_selector_name_object(self, sel!(changed:), Some(NSWorkspaceActiveSpaceDidChangeNotification), None);
            NSNotificationCenter::defaultCenter().addObserver_selector_name_object(self, sel!(changed:), Some(NSApplicationDidChangeScreenParametersNotification), None);
        }
        unsafe {
            let t = NSTimer::timerWithTimeInterval_target_selector_userInfo_repeats(1.0 / 60.0, self, sel!(tick:), None, true);
            t.setTolerance(0.002);
            NSRunLoop::mainRunLoop().addTimer_forMode(&t, NSRunLoopCommonModes); // 選單打開時貓也會動
            self.ivars().timer.set(t).ok();
        }
    }

    /// 先把滑鼠還給系統，再重新載入貓
    fn restart(&self) {
        self.ivars().ready.set(false);
        self.ivars().stay.set(false);
        self.ivars().want_hide.set(0);
        self.pointer();
        self.load();
    }

    fn load(&self) {
        let p = NSEvent::mouseLocation();
        let Some((frame, area)) = self.screen(p) else { return };
        let (x, y) = (p.x - frame.origin.x, frame.origin.y + frame.size.height - p.y);
        let conf = format!("{{cat:'{}',size:{:.3},sound:{},volume:{{hit:{:.3},voice:{:.3}}},pointer:'{}',free:{},ball:{},tower:{},mouse:{},x:{x:.1},y:{y:.1},area:{area:?},eco:true,debug:{}}}", cat(), size(), flag("sound"), prefs().doubleForKey(&key("hit")), prefs().doubleForKey(&key("voice")), if flag("laser") { "laser" } else { "mouse" }, flag("free"), flag("ball"), flag("tower"), flag("mouse"), debug());
        let page = PAGE.replace("/*{{CONFIG}}*/{}", &conf).replace("/*{{SOUNDS}}*/", SOUNDS).replace("/*{{TOYS}}*/", &TOYS.replace("</script", "<\\/script")).replace("/*{{ENGINE}}*/", &ENGINE.replace("</script", "<\\/script"));
        unsafe { self.ivars().web.get().expect("web").loadHTMLString_baseURL(&NSString::from_str(&page), None) };
        self.ivars().cursor.set(0);
        self.ivars().seed.set(None);
    }

    /// 藏起或還原系統滑鼠：只有「貓正蓋著滑鼠、貓看得到、滑鼠在貓這個螢幕、沒鎖定、網頁還在畫」時才藏
    fn pointer(&self) {
        let iv = self.ivars();
        let hide = iv.want_hide.get() > 0 && !iv.hidden.get() && !iv.locked.get() && self.drawn();
        if hide != iv.is_hidden.get() && hide_cursor(hide) {
            iv.is_hidden.set(hide);
            iv.again.set(if hide { 0 } else { 40 });
            if debug() { eprintln!("cursor hidden={hide}"); }
        }
    }
    /// 貓那層現在真的看得到，而且滑鼠在它的範圍裡
    fn drawn(&self) -> bool {
        let (Some(panel), f, p) = (self.ivars().panel.get(), self.ivars().frame.get(), NSEvent::mouseLocation()) else { return false };
        panel.occlusionState().contains(NSWindowOcclusionState::Visible)
            && p.x >= f.origin.x - 1.0 && p.x <= f.origin.x + f.size.width + 1.0 && p.y >= f.origin.y - 1.0 && p.y <= f.origin.y + f.size.height + 1.0
    }
    /// 不管之前記得什麼，把滑鼠還給系統（多還幾次沒有副作用）
    fn give_back(&self) {
        self.ivars().want_hide.set(0);
        if hide_cursor(false) { self.ivars().is_hidden.set(false); self.ivars().again.set(40); }
    }
    /// 保險：還回去後再補一次；滑鼠在動卻一直看不到，也還一次。n：離上次隔了幾格
    fn guard(&self, n: u32, moving: bool) {
        let iv = self.ivars();
        if iv.is_hidden.get() { iv.gone.set(0); return }
        let left = iv.again.get();
        if left > 0 { iv.again.set(left.saturating_sub(n)); if left / 20 != left.saturating_sub(n) / 20 { hide_cursor(false); } }
        if !moving { return }
        iv.gone.set(iv.gone.get() + n);
        if iv.gone.get() < 20 { return } // 每動 1/3 秒看一次
        iv.gone.set(0);
        if !cursor_visible() { hide_cursor(false); if debug() { eprintln!("cursor was missing, visible now={}", cursor_visible()); } }
    }

    /// 系統現在用的滑鼠圖（箭頭、手指、打字游標…），換了才通知網頁
    fn shape(&self) {
        let iv = self.ivars();
        if !iv.ready.get() || iv.hidden.get() || iv.beat.get() < 6 { return }
        let seed = cursor_seed();
        if iv.beat.get() < if seed.is_none() { if iv.quiet.get() < 30 { 6 } else { 30 } } else if seed == iv.seed.get() { 120 } else { 6 } { return } // 編號沒變就不抓圖，隔 2 秒再確認一次
        iv.beat.set(0);
        #[allow(deprecated)]
        let Some(now) = NSCursor::currentSystemCursor() else { return };
        let (img, hot) = (now.image(), now.hotSpot());
        if img.size().width < 2.0 { return } // 其他程式暫時把滑鼠設成空白
        iv.seed.set(seed);
        let Some(tiff) = img.TIFFRepresentation() else { return };
        let mut h = DefaultHasher::new();
        tiff.to_vec().hash(&mut h);
        (hot.x.to_bits(), hot.y.to_bits()).hash(&mut h);
        let id = h.finish();
        if iv.cursor.replace(id) == id { return }
        let arrow = NSCursor::arrowCursor().image().TIFFRepresentation().is_some_and(|t| t.to_vec() == tiff.to_vec());
        // 取解析度最高的那張
        let reps = NSBitmapImageRep::imageRepsWithData(&tiff);
        let Some(best) = reps.iter().filter_map(|r| r.downcast::<NSBitmapImageRep>().ok()).max_by_key(|r| r.pixelsWide()) else { return };
        let Some(png) = (unsafe { best.representationUsingType_properties(NSBitmapImageFileType::PNG, &NSDictionary::new()) }) else { return };
        let (size, data) = (img.size(), png.base64EncodedStringWithOptions(NSDataBase64EncodingOptions(0)));
        if debug() { eprintln!("cursor image {}x{} arrow={arrow}", size.width, size.height); }
        self.js(&format!("I.cursor({{src:'data:image/png;base64,{data}',w:{},h:{},x:{},y:{},arrow:{arrow}}})", size.width, size.height, hot.x, hot.y));
    }

    /// 點擊和滾輪：只收其他程式的滑鼠事件，這類監聽不需要授權
    fn listen(&self) {
        let me = self as *const App;
        let block = RcBlock::new(move |e: NonNull<NSEvent>| {
            let (e, me) = unsafe { (e.as_ref(), &*me) }; // App 活到程式結束
            if matches!(e.r#type(), NSEventType::MouseMoved | NSEventType::LeftMouseDragged) { return me.wake() }
            if e.r#type() == NSEventType::ScrollWheel {
                let k = if e.hasPreciseScrollingDeltas() { 1.0 } else { 12.0 };
                let (dx, dy) = (-e.scrollingDeltaX() * k, -e.scrollingDeltaY() * k);
                // 觸控板：手指每次重新開始滾算一次；放開後的慣性不算。一般滑鼠滾輪沒有這個資訊
                let (touch, glide) = (e.phase(), e.momentumPhase());
                if touch == NSEventPhase::Began { me.ivars().flick.set(true); }
                if dx != 0.0 || dy != 0.0 {
                    let push = if touch.is_empty() && glide.is_empty() { "null" } else if me.ivars().flick.replace(false) { "true" } else { "false" };
                    me.js(&format!("I.scroll({dx:.1},{dy:.1},{push})"));
                }
            } else {
                me.wake();
                me.poll(0);
                me.js(&format!("I.click({})", match e.buttonNumber() { 0 => 0, 1 => 2, _ => 1 }));
            }
        });
        let mask = NSEventMask::LeftMouseDown | NSEventMask::RightMouseDown | NSEventMask::OtherMouseDown | NSEventMask::ScrollWheel | NSEventMask::MouseMoved | NSEventMask::LeftMouseDragged;
        if let Some(m) = NSEvent::addGlobalMonitorForEventsMatchingMask_handler(mask, &block) { std::mem::forget(m); }
    }

    /// 什麼都看不到：貓被隱藏，或自由活動的動物留在桌面、眼前是全螢幕的 app
    fn resting(&self) -> bool {
        let iv = self.ivars();
        iv.hidden.get() || (iv.ready.get() && !iv.desk.get() && flag("free"))
    }
    /// 滑鼠動了：馬上恢復每秒 60 次
    fn wake(&self) {
        let iv = self.ivars();
        if iv.gap.get() <= 1 || self.resting() { return }
        iv.gap.set(1);
        iv.quiet.set(0);
        if let Some(t) = iv.timer.get() { t.setFireDate(&NSDate::now()); }
    }

    /// 平常每秒 60 次，安靜時 10 次：有變化才通知網頁。n：離上次隔了幾格
    fn poll(&self, n: u32) {
        let iv = self.ivars();
        iv.want_hide.set(iv.want_hide.get().saturating_sub(n));
        iv.beat.set(iv.beat.get().saturating_add(n));
        iv.look.set(iv.look.get().saturating_add(n));
        iv.quiet.set(iv.quiet.get().saturating_add(n));
        self.pointer();
        let at = NSEvent::mouseLocation();
        self.guard(n, (at.x, at.y) != iv.mouse.get()); // 貓隱藏時也要補還
        self.shape();
        let left = self.ivars().snoring.get();
        if left > 0 {
            let now = left.saturating_sub(n);
            self.ivars().snoring.set(now);
            if left / 30 != now / 30 && audio::others_playing() { self.ivars().snoring.set(0); self.js("I.hush()"); }
        }
        let keys = key_count();
        let typed = keys.wrapping_sub(iv.keys.replace(keys));
        if !iv.ready.get() || iv.hidden.get() { return }
        if iv.look.get() >= 12 {
            iv.look.set(0);
            let on = !flag("home") || !full_screen(self.panel().windowNumber());
            if iv.desk.replace(on) != on {
                if debug() { eprintln!("home={on}"); }
                if !on { iv.hot.set(false); self.panel().setIgnoresMouseEvents(true); } // 全螢幕裡一律不接點擊
                self.js(&format!("I.home({on})"));
            }
        }
        let p = NSEvent::mouseLocation();
        let mut code = String::new();
        if (p.x, p.y) != iv.mouse.get() {
            iv.mouse.set((p.x, p.y));
            iv.quiet.set(0);
            let old = iv.frame.get();
            if let Some((frame, area)) = self.screen(p) {
                if frame != old && !iv.stay.get() { // 滑鼠到了另一個螢幕：整層跟過去
                    iv.frame.set(frame);
                    self.panel().setFrame_display(frame, true);
                    code += &format!("I.area({area:?});");
                }
            }
            let f = iv.frame.get();
            code += &format!("I.move({:.1},{:.1});", p.x - f.origin.x, f.origin.y + f.size.height - p.y);
        }
        let held = NSEvent::pressedMouseButtons() as usize;
        if iv.held.replace(held) != held { iv.quiet.set(0); code += &format!("I.held({held});"); }
        if typed > 0 && typed < 100 { iv.quiet.set(0); code += &format!("I.typed({typed});"); }
        if !code.is_empty() { self.js(&code); }
    }

    // ---------- 選單列 ----------
    fn item(&self, title: &str, action: Option<objc2::runtime::Sel>, tag: isize) -> Retained<NSMenuItem> {
        let it = unsafe { NSMenuItem::initWithTitle_action_keyEquivalent(NSMenuItem::alloc(self.mtm()), &key(title), action, &key("")) };
        unsafe { it.setTarget(Some(self)) };
        it.setTag(tag);
        it
    }
    /// 選單裡的一列滑桿：左邊名稱、右邊滑桿
    fn slider(&self, title: &str, now: f64, min: f64, max: f64, action: objc2::runtime::Sel, tag: isize) -> Retained<NSMenuItem> {
        let mtm = self.mtm();
        let row = NSView::initWithFrame(NSView::alloc(mtm), NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(240.0, 28.0)));
        let label = NSTextField::labelWithString(&key(title), mtm);
        label.setFrame(NSRect::new(NSPoint::new(22.0, 5.0), NSSize::new(52.0, 18.0)));
        let bar = unsafe { NSSlider::sliderWithValue_minValue_maxValue_target_action(now, min, max, Some(self), Some(action), mtm) };
        bar.setFrame(NSRect::new(NSPoint::new(76.0, 4.0), NSSize::new(148.0, 20.0)));
        bar.setContinuous(true);
        bar.setTag(tag);
        bar.setAccessibilityLabel(Some(&key(title)));
        row.addSubview(&label);
        row.addSubview(&bar);
        let item = self.item(title, None, -1);
        item.setView(Some(&row));
        item
    }
    fn build_menu(&self) {
        let (mtm, iv) = (self.mtm(), self.ivars());
        let menu = NSMenu::new(mtm);
        for (i, (_, name)) in CATS.iter().enumerate() { menu.addItem(&self.item(name, Some(sel!(pickCat:)), i as isize)); }
        menu.addItem(&NSMenuItem::separatorItem(mtm));

        menu.addItem(&self.slider("大小", size(), 0.5, 2.0, sel!(resize:), 0));
        menu.addItem(&NSMenuItem::separatorItem(mtm));

        menu.addItem(&self.item("自由活動（不跟滑鼠）", Some(sel!(toggleFree:)), 15));
        let toys = NSMenu::new(mtm);
        for (i, (_, name)) in PLAY.iter().enumerate() { toys.addItem(&self.item(name, Some(sel!(toggleToy:)), 20 + i as isize)); }
        toys.addItem(&NSMenuItem::separatorItem(mtm));
        toys.addItem(&self.item("全部收起來", Some(sel!(allToys:)), 29));
        let holder = self.item("玩具", None, 10);
        holder.setSubmenu(Some(&toys));
        menu.addItem(&holder);
        menu.addItem(&self.item("全螢幕時收起玩具", Some(sel!(toggleHome:)), 16));
        menu.addItem(&self.item("截圖和錄影時隱藏", Some(sel!(togglePrivate:)), 17));
        menu.addItem(&self.item("雷射點", Some(sel!(toggleLaser:)), 11));
        menu.addItem(&NSMenuItem::separatorItem(mtm));
        menu.addItem(&self.item("聲音", Some(sel!(toggleSound:)), 12));
        menu.addItem(&self.slider("打擊聲", prefs().doubleForKey(&key("hit")), 0.0, 1.0, sel!(volume:), 0));
        menu.addItem(&self.slider("叫聲", prefs().doubleForKey(&key("voice")), 0.0, 1.0, sel!(volume:), 1));
        menu.addItem(&self.item("叫一聲", Some(sel!(meow:)), -1));
        menu.addItem(&NSMenuItem::separatorItem(mtm));
        menu.addItem(&self.item("開機時自動打開", Some(sel!(toggleLogin:)), 14));
        menu.addItem(&self.item("隱藏貓咪", Some(sel!(toggleHidden:)), 13));
        let quit = self.item("結束貓咪游標", Some(sel!(terminate:)), -1);
        unsafe { quit.setTarget(Some(&NSApplication::sharedApplication(mtm))) };
        menu.addItem(&quit);

        let status = NSStatusBar::systemStatusBar().statusItemWithLength(NSSquareStatusItemLength);
        if let Some(b) = status.button(mtm) {
            if let Some(img) = NSImage::initWithData(NSImage::alloc(), &NSData::with_bytes(TRAY)) {
                img.setSize(NSSize::new(18.0, 18.0));
                img.setTemplate(true);
                b.setImage(Some(&img));
            }
            b.setToolTip(Some(&key("貓咪游標")));
        }
        status.setMenu(Some(&menu));
        iv.status.set(status).ok();
        iv.menu.set(menu).ok();
        self.marks();
    }
    fn toy(&self, k: &str, on: bool) {
        self.js(&if k == "ball" { format!("I.ball({on})") } else { format!("I.toy('{k}',{on})") });
        self.marks();
    }
    /// 更新選單上的打勾
    fn marks(&self) {
        let Some(menu) = self.ivars().menu.get() else { return };
        let now = cat();
        let set = |tag: isize, on: bool| if let Some(i) = menu.itemWithTag(tag) { i.setState(if on { NSControlStateValueOn } else { NSControlStateValueOff }) };
        for (i, (id, _)) in CATS.iter().enumerate() { set(i as isize, *id == now); }
        if let Some(toys) = menu.itemWithTag(10).and_then(|i| i.submenu()) {
            for (i, (k, _)) in PLAY.iter().enumerate() { if let Some(t) = toys.itemWithTag(20 + i as isize) { t.setState(if flag(k) { NSControlStateValueOn } else { NSControlStateValueOff }); } }
            if let Some(t) = toys.itemWithTag(29) { t.setTitle(&NSString::from_str(if PLAY.iter().any(|(k, _)| flag(k)) { "全部收起來" } else { "全部拿出來" })); }
        }
        set(11, flag("laser"));
        set(15, flag("free"));
        set(17, flag("private"));
        set(16, flag("home"));
        set(12, flag("sound"));
        set(13, self.ivars().hidden.get());
        set(14, login::status() == 1);
    }
}

fn main() {
    let mtm = MainThreadMarker::new().expect("main thread");
    if let Some(v) = std::env::args().find_map(|a| a.strip_prefix("--login=").map(|v| v == "on")) { // 只設定開機自動打開，不啟動貓
        println!("ok={} status={}", login::set(v), login::status());
        return;
    }
    let d = prefs();
    for (k, v) in [("hit", 0.5), ("voice", 0.7)] { // 打擊聲、叫聲的音量
        if d.objectForKey(&key(k)).is_none() { d.setDouble_forKey(v, &key(k)); }
    }
    for k in ["ball", "tower", "mouse", "sound", "home", "private"] { // 第一次打開時預設開啟
        if d.objectForKey(&key(k)).is_none() { d.setBool_forKey(true, &key(k)); }
    }
    let app = NSApplication::sharedApplication(mtm);
    app.setActivationPolicy(NSApplicationActivationPolicy::Accessory); // 不出現在 Dock
    let delegate = App::new(mtm);
    app.setDelegate(Some(ProtocolObject::from_ref(&*delegate)));
    app.run();
}
