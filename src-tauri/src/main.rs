// Stippla Trace. SPDX-License-Identifier: GPL-3.0-or-later
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{fs, io::Write, path::{Path, PathBuf}, sync::Mutex};
use serde::{Deserialize, Serialize};
use tauri::{ipc::{InvokeBody, Request, Response}, AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder, WindowEvent};

const READ: &[&str] = &["stptrace", "pdf", "png", "jpg", "jpeg", "webp", "gif", "bmp"];
const WRITE: &[&str] = &["stptrace", "pdf", "png", "dxf", "csv"];

struct App {
    /// Stippla Studio klasörü (theme.json burada); yoksa kendi başına çalışır.
    root: Option<PathBuf>,
    data: PathBuf,
    file: Mutex<Option<String>>,
    seen: Mutex<(Option<String>, Option<String>)>,
    test: bool,
    place: Mutex<Option<Place>>,
}
#[derive(Serialize)]
struct Startup { theme: Option<String>, language: Option<String>, file: Option<String>, recovery: bool, version: String, test: bool }
#[derive(Serialize, Deserialize, Clone, Copy)]
struct Place { x: i32, y: i32, w: u32, h: u32, max: bool }

fn ext_ok(p: &Path, list: &[&str]) -> bool {
    p.is_absolute() && p.extension().and_then(|e| e.to_str()).is_some_and(|e| list.contains(&e.to_ascii_lowercase().as_str()))
}
fn arg_file(args: impl IntoIterator<Item = String>) -> Option<String> {
    args.into_iter().skip(1).find(|a| ext_ok(Path::new(a), READ) && Path::new(a).is_file())
}
fn studio_root() -> Option<PathBuf> {
    std::env::current_exe().ok()?.ancestors().skip(1).take(6).find(|p| p.join("theme.json").is_file() || p.join("_toolchain").is_dir()).map(Path::to_path_buf)
}
fn field(root: &Option<PathBuf>, file: &str, key: &str, allowed: &[&str]) -> Option<String> {
    let s = fs::read_to_string(root.as_ref()?.join(file)).ok()?;
    let v: serde_json::Value = serde_json::from_str(s.trim_start_matches('\u{feff}')).ok()?;
    v.get(key)?.as_str().filter(|x| allowed.contains(x)).map(String::from)
}
fn studio(root: &Option<PathBuf>) -> (Option<String>, Option<String>) {
    (field(root, "theme.json", "mode", &["system", "light", "dark"]), field(root, "language.json", "language", &["en", "tr", "de"]))
}
/// Yarım dosya kalmasın: önce yanına yaz, sonra yerine koy.
fn put(path: &Path, data: &[u8]) -> Result<(), String> {
    let mut name = path.file_name().ok_or("path")?.to_os_string();
    name.push(".tmp");
    let tmp = path.with_file_name(name);
    let r = (|| { let mut f = fs::File::create(&tmp)?; f.write_all(data)?; f.sync_all()?; drop(f); fs::rename(&tmp, path) })();
    if r.is_err() { let _ = fs::remove_file(&tmp); }
    r.map_err(|e| e.to_string())
}
fn raw<'a>(r: &'a Request<'_>) -> Result<&'a [u8], String> {
    match r.body() { InvokeBody::Raw(b) => Ok(b), _ => Err("body".into()) }
}

#[tauri::command]
fn startup(app: State<App>) -> Startup {
    let (theme, language) = studio(&app.root);
    Startup { theme, language, file: app.file.lock().unwrap().take(), recovery: app.data.join("recovery.stptrace").is_file(), version: env!("CARGO_PKG_VERSION").into(), test: app.test }
}
#[tauri::command(async)]
fn read_file(path: String) -> Result<Response, String> {
    let p = Path::new(&path);
    if !ext_ok(p, READ) { return Err("type".into()); }
    fs::read(p).map(Response::new).map_err(|e| e.to_string())
}
#[tauri::command(async)]
fn write_file(request: Request<'_>) -> Result<(), String> {
    let h = request.headers().get("path").and_then(|v| v.to_str().ok()).ok_or("path")?;
    let p = PathBuf::from(percent_encoding::percent_decode_str(h).decode_utf8().map_err(|e| e.to_string())?.into_owned());
    if !ext_ok(&p, WRITE) { return Err("type".into()); }
    put(&p, raw(&request)?)
}
#[tauri::command(async)]
fn write_recovery(app: State<App>, request: Request<'_>) -> Result<(), String> { put(&app.data.join("recovery.stptrace"), raw(&request)?) }
#[tauri::command(async)]
fn read_recovery(app: State<App>) -> Result<Response, String> { fs::read(app.data.join("recovery.stptrace")).map(Response::new).map_err(|e| e.to_string()) }
#[tauri::command(async)]
fn clear_recovery(app: State<App>) { let _ = fs::remove_file(app.data.join("recovery.stptrace")); }

fn open_window(app: &AppHandle) -> tauri::Result<()> {
    let st = app.state::<App>();
    let dark = match studio(&st.root).0.as_deref() { Some("dark") => true, Some("light") => false, _ => false };
    let mut b = WebviewWindowBuilder::new(app, "main", WebviewUrl::default()).title("Stippla Trace").decorations(false).visible(false)
        .inner_size(1360.0, 860.0).min_inner_size(900.0, 600.0).center().enable_clipboard_access().data_directory(st.data.join("WebView"));
    if dark { b = b.background_color(tauri::window::Color(28, 28, 30, 255)); }
    let w = b.build()?;
    let screens: Vec<Screen> = w.available_monitors()?.iter().map(Screen::from).collect();
    // Gölge çerçevesi: dış konum görünen köşeden bu kadar soldadır.
    let edge = w.outer_size()?.width.saturating_sub(w.inner_size()?.width) as i32 / 2;
    // Deneme için konum: STIPPLA_WINDOW="x,y,genişlik,yükseklik" (kaydedilmez, ekrana göre düzeltilmez).
    let test = std::env::var("STIPPLA_WINDOW").ok().and_then(|s| {
        let n: Vec<i32> = s.split(',').filter_map(|v| v.trim().parse().ok()).collect();
        (n.len() == 4).then(|| Place { x: n[0], y: n[1], w: n[2] as u32, h: n[3] as u32, max: false })
    });
    let place = test.or_else(|| {
        let saved = fs::read(st.data.join("window.json")).ok().and_then(|b| serde_json::from_slice(&b).ok());
        saved.and_then(|p| keep(p, &screens, edge)).or_else(|| first(&screens, edge))
    });
    if let Some(p) = place {
        if let Some(s) = screens.iter().find(|s| s.holds(&p)) {
            let (mw, mh) = s.min();
            w.set_min_size(Some(tauri::LogicalSize::new(mw, mh)))?;
        }
        w.set_position(tauri::PhysicalPosition::new(p.x, p.y))?;
        *st.place.lock().unwrap() = Some(p);
    }
    Ok(())
}
/// Bir ekranın görev çubuğu dışında kalan alanı (piksel) ve ölçeği.
struct Screen { x: i32, y: i32, w: u32, h: u32, k: f64 }
impl From<&tauri::Monitor> for Screen {
    fn from(m: &tauri::Monitor) -> Self {
        let a = m.work_area();
        Screen { x: a.position.x, y: a.position.y, w: a.size.width, h: a.size.height, k: m.scale_factor() }
    }
}
impl Screen {
    /// En küçük pencere boyutu; ekran daha küçükse ekran kadar.
    fn min(&self) -> (f64, f64) { ((self.w as f64 / self.k).min(900.0), (self.h as f64 / self.k).min(600.0)) }
    fn holds(&self, p: &Place) -> bool {
        let c = p.x + p.w as i32 / 2;
        c >= self.x && c < self.x + self.w as i32 && p.y >= self.y - 20 && p.y < self.y + self.h as i32 - 60
    }
}
/// İlk açılış: en soldaki ekranın ortası (ana ekran boş kalsın); sonra kapandığı yer hatırlanır.
fn first(l: &[Screen], edge: i32) -> Option<Place> {
    let s = l.iter().min_by_key(|s| s.x)?;
    let gap = (40.0 * s.k) as u32;
    let (w, h) = (((1360.0 * s.k) as u32).min(s.w.saturating_sub(gap)), ((860.0 * s.k) as u32).min(s.h.saturating_sub(gap)));
    let (mw, mh) = s.min();
    let (w, h) = (w.max((mw * s.k) as u32), h.max((mh * s.k) as u32));
    Some(Place { x: s.x + (s.w - w) as i32 / 2 - edge, y: s.y + (s.h - h) as i32 / 2, w, h, max: false })
}
/// Kayıtlı yer: ekranı artık yoksa geçersiz; değilse boyutu ve yeri ekranın içine alınır (ölçek de değişmiş olabilir).
fn keep(mut p: Place, l: &[Screen], edge: i32) -> Option<Place> {
    let s = l.iter().find(|s| s.holds(&p))?;
    let (mw, mh) = s.min();
    p.w = p.w.max((mw * s.k) as u32).min(s.w);
    p.h = p.h.max((mh * s.k) as u32).min(s.h);
    p.x = (p.x + edge).clamp(s.x, s.x + (s.w - p.w) as i32) - edge;
    p.y = p.y.clamp(s.y, s.y + (s.h - p.h) as i32);
    Some(p)
}
/// Ekranlar farklı ölçekteyse Windows, boyut verildikten az sonra DPI değişimini işler ve boyutu bozar.
/// Bu yüzden istenen boyut birkaç ölçüm boyunca yerinde kalana kadar yeniden verilir; pencere ancak ondan sonra görünür.
#[tauri::command(async)]
fn show_window(app: State<App>, w: tauri::WebviewWindow) -> Result<(), String> {
    let place = app.place.lock().unwrap().take();
    if let Some(p) = &place {
        let want = tauri::PhysicalSize::new(p.w, p.h);
        let mut steady = 0;
        for _ in 0..25 {
            if w.inner_size().map_err(|e| e.to_string())? == want { steady += 1; } else { steady = 0; w.set_size(want).map_err(|e| e.to_string())?; }
            if steady == 4 { break; }
            std::thread::sleep(std::time::Duration::from_millis(25));
        }
        // Çerçevenin gerçek kalınlığı ancak pencere kendi ekranının ölçeğine geçince bilinir: yer onunla düzeltilir.
        if !app.test {
            let edge = w.outer_size().map_err(|e| e.to_string())?.width.saturating_sub(want.width) as i32 / 2;
            let screens: Vec<Screen> = w.available_monitors().map_err(|e| e.to_string())?.iter().map(Screen::from).collect();
            if let Some(q) = keep(*p, &screens, edge) {
                if (q.x, q.y) != (p.x, p.y) { w.set_position(tauri::PhysicalPosition::new(q.x, q.y)).map_err(|e| e.to_string())?; }
            }
        }
        if p.max { w.maximize().map_err(|e| e.to_string())?; }
    }
    w.show().map_err(|e| e.to_string())
}
fn save_place(w: &tauri::Window) {
    let st = w.state::<App>();
    if st.test || w.is_minimized().unwrap_or(true) { return; }
    let scale = w.scale_factor().unwrap_or(1.0);
    let (mw, mh) = w.current_monitor().ok().flatten().map_or((900.0, 600.0), |m| Screen::from(&m).min());
    let max = w.is_maximized().unwrap_or(false);
    let file = st.data.join("window.json");
    if let (Ok(p), Ok(s)) = (w.outer_position(), w.inner_size()) {
        if (s.width as f64) < (mw - 10.0) * scale || (s.height as f64) < (mh - 10.0) * scale { return; } // bozuk boyutu saklama
        let mut n = Place { x: p.x, y: p.y, w: s.width, h: s.height, max };
        if max {
            // Büyütülmüşken eski boyutu koru; ekran bilgisi için konum yeterli.
            if let Some(o) = fs::read(&file).ok().and_then(|b| serde_json::from_slice::<Place>(&b).ok()) { n.w = o.w; n.h = o.h; } else { n.w = 1360; n.h = 860; }
            n.x += 40; n.y += 40;
        }
        if let Ok(b) = serde_json::to_vec(&n) { let _ = put(&file, &b); }
    }
}

fn main() {
    let test = std::env::var_os("STIPPLA_WINDOW").is_some();
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _| {
            if let Some(w) = app.get_webview_window("main") { let _ = w.unminimize(); let _ = w.set_focus(); }
            if let Some(f) = arg_file(args) { let _ = app.emit("open-file", f); }
        }))
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![startup, read_file, write_file, write_recovery, read_recovery, clear_recovery, show_window])
        .setup(move |app| {
            let root = studio_root();
            let mut data = match &root { Some(r) => r.join("Apps").join("Trace-data"), None => app.path().app_local_data_dir()? };
            if test { data = data.join("test"); }
            fs::create_dir_all(&data)?;
            let seen = Mutex::new(studio(&root));
            app.manage(App { root, data, file: Mutex::new(arg_file(std::env::args())), seen, test, place: Mutex::new(None) });
            open_window(app.handle())?;
            Ok(())
        })
        .on_window_event(|w, e| match e {
            WindowEvent::CloseRequested { .. } => save_place(w),
            // Studio'da tema ya da dil değiştiyse, pencereye dönünce uygula.
            WindowEvent::Focused(true) => {
                let st = w.state::<App>();
                let now = studio(&st.root);
                let mut old = st.seen.lock().unwrap();
                if *old != now { *old = now; let _ = w.emit("studio-settings", ()); }
            }
            _ => {}
        })
        .run(tauri::generate_context!())
        .expect("Stippla Trace");
}

#[cfg(test)]
mod tests {
    use super::*;
    const PRIMARY: Screen = Screen { x: 0, y: 0, w: 2560, h: 1528, k: 1.5 };
    fn inside(p: &Place, s: &Screen, edge: i32) {
        assert!(p.x + edge >= s.x && p.x + edge + p.w as i32 <= s.x + s.w as i32, "x {} w {}", p.x, p.w);
        assert!(p.y >= s.y && p.y + p.h as i32 <= s.y + s.h as i32, "y {} h {}", p.y, p.h);
    }
    #[test]
    fn first_window_fits_every_screen() {
        for (w, h, k) in [(1024, 768, 1.0), (1366, 768, 1.0), (1366, 768, 1.25), (1366, 768, 1.5), (1920, 1080, 1.0), (1920, 1080, 1.5), (1920, 1080, 2.0), (1280, 720, 1.5), (1080, 1920, 1.0)] {
            let s = Screen { x: 0, y: 0, w, h: h - (48.0 * k) as u32, k };
            let p = first(std::slice::from_ref(&s), (8.0 * k) as i32).unwrap();
            inside(&p, &s, (8.0 * k) as i32);
            assert!(p.w as f64 >= s.min().0 * k - 1.0 && p.h as f64 >= s.min().1 * k - 1.0);
        }
    }
    #[test]
    fn first_window_opens_on_the_left_screen() {
        let left = Screen { x: -1080, y: 0, w: 1080, h: 1872, k: 1.0 };
        let p = first(&[PRIMARY, Screen { ..left }], 8).unwrap();
        inside(&p, &left, 8);
    }
    #[test]
    fn saved_place() {
        let at = |x, y, w, h| Place { x, y, w, h, max: false };
        let p = keep(at(100, 80, 1400, 900), &[PRIMARY], 8).unwrap();
        assert_eq!((p.x, p.y, p.w, p.h), (100, 80, 1400, 900));
        let small = Screen { x: 0, y: 0, w: 1024, h: 720, k: 1.0 };
        inside(&keep(at(-100, 40, 1360, 860), &[Screen { ..small }], 8).unwrap(), &small, 8);
        assert!(keep(at(-1000, 80, 960, 860), &[small], 8).is_none());
        // Çerçeve ana ekranda 11, sol ekranda 8 piksel: ikinci geçiş yeri düzeltir ve sonraki açılışta kaymaz.
        let left = [Screen { x: -1080, y: 0, w: 1080, h: 1872, k: 1.0 }];
        let open = |p| keep(keep(p, &left, 11).unwrap(), &left, 8).unwrap();
        let p = open(at(-1200, 100, 1360, 2400));
        assert_eq!((p.x, p.y, p.w, p.h), (-1088, 0, 1080, 1872));
        assert_eq!(open(p).x, p.x);
        let p = open(at(-1000, 60, 900, 860));
        assert_eq!((p.x, open(p).x), (-1000, -1000));
        // Ölçek %100'den %150'ye çıktı: eski piksel boyutu artık en küçüğün altında.
        let p = keep(at(1700, 700, 900, 600), &[PRIMARY], 8).unwrap();
        inside(&p, &PRIMARY, 8);
        assert_eq!((p.w, p.h), (1350, 900));
    }
}
