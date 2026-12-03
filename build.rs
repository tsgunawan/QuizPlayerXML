use std::{env, fs, path::PathBuf};

fn main() {
    let root = PathBuf::from(env::var_os("CARGO_MANIFEST_DIR").unwrap()).join("web");
    println!("cargo:rerun-if-changed=web");
    let mut files = vec![
        "index.html".to_owned(),
        "app.css".to_owned(),
        "app.js".to_owned(),
        "katex/katex.js".to_owned(),
        "katex/katex.css".to_owned(),
        "katex/LICENSE".to_owned(),
    ];
    let mut fonts: Vec<_> = fs::read_dir(root.join("katex/fonts"))
        .unwrap()
        .map(|entry| entry.unwrap())
        .filter(|entry| entry.path().extension().is_some_and(|ext| ext == "woff2"))
        .map(|entry| format!("katex/fonts/{}", entry.file_name().to_string_lossy()))
        .collect();
    fonts.sort();
    files.extend(fonts);
    let mut contents = String::from(
        "fn asset(path: &str) -> Option<(&'static str, &'static [u8])> { match path {\n",
    );
    for file in files {
        let mime = match file.rsplit('.').next().unwrap() {
            "html" => "text/html; charset=utf-8",
            "css" => "text/css; charset=utf-8",
            "js" => "application/javascript; charset=utf-8",
            "woff2" => "font/woff2",
            _ => "text/plain; charset=utf-8",
        };
        contents.push_str(&format!(
            "{:?} => Some(({mime:?}, include_bytes!({:?}))),\n",
            format!("/{file}"),
            root.join(&file).to_string_lossy(),
        ));
    }
    contents.push_str("_ => None, } }");
    fs::write(
        PathBuf::from(env::var_os("OUT_DIR").unwrap()).join("assets.rs"),
        contents,
    )
    .unwrap();
}
