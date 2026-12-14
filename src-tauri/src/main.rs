// Без окна консоли на Windows в релизе.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // WebKitGTK 2.52 падает (SIGSEGV в libatk-bridge: spi_register_object_to_path), когда шина доступности
    // в сессии не отвечает (так на niri). Отключаем мост до инициализации GTK; GROVE_A11Y=1 оставляет его.
    #[cfg(target_os = "linux")]
    if std::env::var_os("NO_AT_BRIDGE").is_none() && std::env::var_os("GROVE_A11Y").is_none() {
        // SAFETY: в начале main потоков ещё нет.
        unsafe { std::env::set_var("NO_AT_BRIDGE", "1") };
    }
    grove_lib::run()
}
