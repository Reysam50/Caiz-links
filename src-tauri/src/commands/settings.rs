use tauri::State;

use crate::extras::Prefs;

// set_autostart, get_autostart and send_notification are implemented in polish.rs.
// lib.rs registers them from there; defining them here too would duplicate the commands.

#[tauri::command]
pub fn set_desktop_prefs(
    prefs: State<'_, Prefs>,
    minimize_to_tray: bool,
    clipboard: bool,
) -> Result<(), String> {
    prefs.set(minimize_to_tray, clipboard);
    Ok(())
}
