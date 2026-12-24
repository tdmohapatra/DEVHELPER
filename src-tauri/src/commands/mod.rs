pub mod ports;
pub mod system;
pub mod docker;
pub mod process;
pub mod network;
pub mod sysprobe;
pub mod files;
pub mod redis;
pub mod db;
pub mod mssql;
pub mod toolchain;
pub mod ws;
pub mod credentials;
pub mod nginx;
pub mod security;
pub mod media;
pub mod mock_server;
pub mod ssh;
pub mod terminal;
pub mod workspace;
pub mod devtools;
pub mod proxy_otlp;
pub mod mcp_rag;
pub mod net_catcher;
pub mod agent_engine;
pub mod browser_auto;

/// Spawn a subprocess without flashing a console window on Windows release builds.
pub fn hidden_command<S: AsRef<std::ffi::OsStr>>(bin: S) -> std::process::Command {
    let mut cmd = std::process::Command::new(bin);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    cmd
}
