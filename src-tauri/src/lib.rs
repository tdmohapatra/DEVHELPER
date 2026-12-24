mod commands;

use commands::{
    agent_engine, browser_auto, credentials, db, devtools, docker, files, mcp_rag, media, mock_server, mssql,
    net_catcher, network, nginx, ports, process, proxy_otlp, redis, security, ssh, sysprobe,
    system, terminal, toolchain, workspace, ws,
};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{Emitter, Manager};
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
        // Local HTTP Traffic Proxy & OTLP Telemetry Collector.
        .manage(proxy_otlp::ProxyOtlpState::default())
        // Browser Automation & Background Collector Engine.
        .manage(agent_engine::AgentEngineState::default())
        .manage(browser_auto::BrowserAutoState::default())
        // Local SMTP Catcher & Raw TCP Workbench.
        .manage(net_catcher::NetCatcherState::default())
        // Local Codebase RAG Indexer & MCP Server.
        .manage(mcp_rag::McpRagState::default())
        // Active SSH tunnel processes.
        .manage(ssh::SshTunnelRegistry::default())
        .setup(move |app| {
            // System tray with a quick-actions menu.
            let open = MenuItem::with_id(app, "open", "Open DevHelper", true, None::<&str>)?;
            let term = MenuItem::with_id(app, "tool:terminal", "Open Terminal", true, None::<&str>)?;
            let ports_item = MenuItem::with_id(app, "tool:port-checker", "Port Checker", true, None::<&str>)?;
            let pad = MenuItem::with_id(app, "tool:scratchpad", "Scratchpad & Clipboard", true, None::<&str>)?;
            let git = MenuItem::with_id(app, "tool:git-workbench", "Git Workbench", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open, &term, &ports_item, &git, &pad, &quit])?;
            let _tray = TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("DevHelper")
                .menu(&menu)
                .on_menu_event(|app, event| {
                    let id = event.id.as_ref();
                    if id == "open" {
                        show_main(app);
                    } else if id == "quit" {
                        app.exit(0);
                    } else if let Some(tool_id) = id.strip_prefix("tool:") {
                        show_main(app);
                        let _ = app.emit("devhelper://open-tool", tool_id);
                    }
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
            files::pick_file,
            files::pick_folder,
            files::list_log_files,
            terminal::terminal_info,
            terminal::terminal_exec,
            redis::redis_exec,
            db::db_test,
            db::db_query,
            db::db_tx_run,
            db::db_ssh_tunnel,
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
            workspace::git_apply_patch,
            workspace::list_windows_services,
            workspace::control_windows_service,
            workspace::read_hosts_file,
            workspace::write_hosts_file,
            devtools::workspace_grep,
            devtools::workspace_replace,
            devtools::scan_project_tasks,
            devtools::run_project_task,
            devtools::audit_project_dependencies,
            devtools::scan_env_files,
            devtools::analyze_folder_sizes,
            devtools::live_system_metrics,
            devtools::exec_cli_tool,
            proxy_otlp::start_http_proxy,
            proxy_otlp::stop_http_proxy,
            proxy_otlp::http_proxy_status,
            proxy_otlp::list_proxy_traffic,
            proxy_otlp::clear_proxy_traffic,
            proxy_otlp::start_otlp_collector,
            proxy_otlp::stop_otlp_collector,
            proxy_otlp::otlp_collector_status,
            proxy_otlp::list_otlp_spans,
            proxy_otlp::clear_otlp_spans,
            proxy_otlp::ingest_otlp_json,
            browser_auto::detect_cdp_browsers,
            browser_auto::list_open_browser_tabs,
            browser_auto::launch_debug_browser,
            browser_auto::start_browser_recorder,
            browser_auto::set_recorder_extract_mode,
            browser_auto::stop_browser_recorder,
            browser_auto::recorder_status,
            browser_auto::run_browser_flow,
            browser_auto::save_automation_flow,
            browser_auto::list_automation_flows,
            browser_auto::delete_automation_flow,
            browser_auto::list_automation_runs,
            browser_auto::clear_automation_runs,
            browser_auto::start_automation_scheduler,
            browser_auto::stop_automation_scheduler,
            browser_auto::automation_scheduler_status,
            browser_auto::start_automation_api_server,
            browser_auto::stop_automation_api_server,
            browser_auto::automation_api_status,
            browser_auto::audit_webpage,
            browser_auto::inspect_live_elements,
            browser_auto::scan_page_data,
            agent_engine::validate_agent_action,
            agent_engine::record_agent_audit,
            agent_engine::list_agent_audit,
            agent_engine::clear_agent_audit,
            agent_engine::listen_voice_command,
            agent_engine::stop_voice_command,
            agent_engine::speak_response,
            net_catcher::start_smtp_catcher,
            net_catcher::stop_smtp_catcher,
            net_catcher::smtp_catcher_status,
            net_catcher::list_captured_emails,
            net_catcher::clear_captured_emails,
            net_catcher::send_test_smtp_email,
            net_catcher::raw_tcp_exchange,
            net_catcher::start_tcp_echo_listener,
            net_catcher::stop_tcp_echo_listener,
            net_catcher::tcp_echo_status,
            net_catcher::list_tcp_captures,
            net_catcher::clear_tcp_captures,
            net_catcher::start_webhook_mock,
            net_catcher::stop_webhook_mock,
            net_catcher::list_webhook_captures,
            net_catcher::clear_webhook_captures,
            mcp_rag::rag_index_workspace,
            mcp_rag::rag_index_star_chunks,
            mcp_rag::rag_query_workspace,
            mcp_rag::rag_index_stats,
            mcp_rag::rag_clear_index,
            mcp_rag::start_mcp_server,
            mcp_rag::stop_mcp_server,
            mcp_rag::mcp_server_status,
        ])
        .run(tauri::generate_context!())
        .expect("error while running DevHelper");
}
