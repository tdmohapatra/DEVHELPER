mod commands;

use commands::{
    credentials, db, docker, files, media, mock_server, mssql, network, nginx, ports, process,
    redis, security, ssh, sysprobe, system, toolchain, workspace, ws,
};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::Manager;
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

fn show_main(app: &tauri::AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.set_focus();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Ctrl+Shift+Space brings DevHelper to the front from anywhere.
    let toggle = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::Space);

    tauri::Builder::default()
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, shortcut, event| {
                    if event.state() == ShortcutState::Pressed && shortcut == &toggle {
                        show_main(app);
                    }
                })
                .build(),
        )
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_http::init())
        // Live WebSocket connections, owned by the Rust side and addressed by id.
        .manage(ws::WsRegistry::default())
        // Token-authenticated local HTTP range server for Multimedia Studio.
        .manage(media::MediaServerState::default())
        // Local Webhook Receiver & Mock HTTP Server.
        .manage(mock_server::MockServerState::default())
        // Active SSH tunnel processes.
        .manage(ssh::SshTunnelRegistry::default())
        .setup(move |app| {
            // System tray with a quick-actions menu.
            let open = MenuItem::with_id(app, "open", "Open DevHelper", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open, &quit])?;
            let _tray = TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("DevHelper")
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => show_main(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .build(app)?;

            // Register the global hotkey.
            let _ = app.global_shortcut().register(toggle);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            ports::check_port,
            ports::kill_process,
            system::app_info,
            docker::docker_ps,
            docker::docker_images,
            docker::docker_volumes,
            docker::docker_networks,
            docker::docker_version_info,
            docker::docker_action,
            docker::docker_logs,
            docker::docker_exec,
            docker::docker_run,
            docker::docker_build,
            docker::docker_compose,
            docker::docker_prune,
            process::list_processes,
            process::kill_pid,
            network::tcp_check,
            network::dns_lookup,
            network::ping,
            sysprobe::check_environment,
            files::read_text_file,
            redis::redis_exec,
            db::db_test,
            db::db_query,
            db::db_objects,
            mssql::mssql_instances,
            mssql::mssql_instance_port,
            ws::ws_connect,
            ws::ws_send,
            ws::ws_ping,
            ws::ws_close,
            ws::ws_list,
            toolchain::toolchain_probe,
            toolchain::toolchain_install,
            toolchain::toolchain_winget_available,
            credentials::vault_set_secret,
            credentials::vault_get_secret,
            credentials::vault_delete_secret,
            credentials::vault_list_keys,
            credentials::vault_clear,
            nginx::nginx_detect,
            nginx::nginx_test_config,
            nginx::nginx_write_config,
            nginx::nginx_control,
            security::file_checksum,
            security::inspect_tls,
            media::pick_media_folder,
            media::scan_media_dir,
            mock_server::start_mock_server,
            mock_server::stop_mock_server,
            mock_server::mock_server_status,
            mock_server::list_mock_routes,
            mock_server::upsert_mock_route,
            mock_server::delete_mock_route,
            mock_server::list_captured_webhooks,
            mock_server::clear_captured_webhooks,
            ssh::ssh_test_connection,
            ssh::ssh_run_command,
            ssh::ssh_start_tunnel,
            ssh::ssh_stop_tunnel,
            ssh::ssh_list_tunnels,
            workspace::list_dir_entries,
            workspace::fs_create_dir,
            workspace::fs_rename_path,
            workspace::fs_write_text_file,
            workspace::fs_delete_path,
            workspace::scan_build_artifacts,
            workspace::delete_artifact_dirs,
            workspace::search_workspace,
            workspace::detect_project_meta,
            workspace::git_exec,
            workspace::list_windows_services,
            workspace::control_windows_service,
            workspace::read_hosts_file,
            workspace::write_hosts_file,
        ])
        .run(tauri::generate_context!())
        .expect("error while running DevHelper");
}
