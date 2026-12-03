use std::env;
use std::io::{self, BufRead, BufReader, Read, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::process::Command;
use std::time::Duration;

include!(concat!(env!("OUT_DIR"), "/assets.rs"));

fn main() -> io::Result<()> {
    let mut open = true;
    for arg in env::args().skip(1) {
        match arg.as_str() {
            "--no-open" => open = false,
            "--help" | "-h" => {
                println!("QuizPlayerXML [--no-open]\nOpens a local quiz player in your browser.");
                return Ok(());
            }
            _ => {
                return Err(io::Error::new(
                    io::ErrorKind::InvalidInput,
                    format!("Unknown argument: {arg}"),
                ))
            }
        }
    }
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0))?;
    let host = listener.local_addr()?.to_string();
    let url = format!("http://{host}/");
    println!("QuizPlayerXML is running at {url}\nClose this window or press Ctrl+C to stop.");
    io::stdout().flush()?;
    if open && !launch_browser(&url) {
        eprintln!("Open {url} in your browser.");
    }
    for socket in listener.incoming().flatten() {
        let host = host.clone();
        std::thread::spawn(move || {
            let _ = serve(socket, &host);
        });
    }
    Ok(())
}

fn launch_browser(url: &str) -> bool {
    #[cfg(windows)]
    let result = Command::new("rundll32.exe")
        .args(["url.dll,FileProtocolHandler", url])
        .spawn();
    #[cfg(not(windows))]
    let result = Command::new("xdg-open").arg(url).spawn();
    result.is_ok()
}

fn serve(mut stream: TcpStream, host: &str) -> io::Result<()> {
    stream.set_read_timeout(Some(Duration::from_secs(5)))?;
    stream.set_write_timeout(Some(Duration::from_secs(5)))?;
    let mut head = BufReader::new(&mut stream).take(16_384);
    let mut request = String::new();
    head.read_line(&mut request)?;
    let mut words = request.split_ascii_whitespace();
    let method = words.next().unwrap_or_default().to_owned();
    let route = words.next().unwrap_or_default();
    let route = route.split('?').next().unwrap_or_default().to_owned();
    let mut peer_host = String::new();
    loop {
        let mut line = String::new();
        if head.read_line(&mut line)? == 0 {
            return Ok(());
        }
        if line.trim().is_empty() {
            break;
        }
        if let Some((key, value)) = line.split_once(':') {
            if key.eq_ignore_ascii_case("host") {
                peer_host = value.trim().to_owned();
            }
        }
    }
    let plain = "text/plain; charset=utf-8";
    // Rejecting other Host names stops DNS-rebinding pages from reading the app.
    if peer_host != host {
        return reply(&mut stream, "403 Forbidden", plain, b"Local requests only.");
    }
    if method == "GET" {
        let path = if route == "/" { "/index.html" } else { &route };
        if let Some((mime, bytes)) = asset(path) {
            return reply(&mut stream, "200 OK", mime, bytes);
        }
    }
    reply(&mut stream, "404 Not Found", plain, b"Not found.")
}

fn reply(stream: &mut TcpStream, status: &str, mime: &str, body: &[u8]) -> io::Result<()> {
    write!(stream, "HTTP/1.1 {status}\r\nContent-Type: {mime}\r\nContent-Length: {}\r\nConnection: close\r\nX-Content-Type-Options: nosniff\r\nCache-Control: no-store\r\nContent-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src data:; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'\r\n\r\n", body.len())?;
    stream.write_all(body)
}
